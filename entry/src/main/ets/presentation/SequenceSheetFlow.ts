/** 顺序面板的会话与异步状态机；页面只绑定状态，服务与调度器由入口注入。 */
import type { DayTask, DayView } from '../application/DayQueryService';
import type { SequencePreview } from '../application/SequenceService';
import { RuleViolation } from '../domain/DailyRecord';
import type { DayProjection } from '../domain/Sequential';
import { errorMessage, retryable } from './Errors';
import type { SaveAction } from './RecordPanel';
import {
  CONFLICT_READ_FAILURE, conflictLines, impactView, type ImpactView, parseChapters, previewFits, readingLines, type ReadingLines,
  sequencePrefill, sequenceSaveAction, showsBookChange, stepChapters
} from './SequencePanel';

export type SheetView = 'EDIT' | 'CONFIRM_DELETE' | 'IMPACT' | 'STALE' | 'CONFLICT';
type Operation = 'SAVE' | 'DELETE' | 'CONFIRM' | 'REFRESH' | 'PREVIEW';

export interface SequenceSheetServices {
  previewDay(taskId: string, date: string, quantity: number): Promise<SequencePreview>;
  confirmEdit(preview: SequencePreview, reaffirmed: boolean): Promise<void>;
  dayView(date: string): Promise<DayView>;
  schedule(callback: () => void, delay: number): number;
  cancel(timer: number): void;
}

export interface SequenceSheetContext {
  task: DayTask;
  date: string;
  today: string;
  titles: string[];
  scriptureTitle: string;
  session: number;
}

export interface SequenceSheetState {
  view: SheetView;
  quantityText: string;
  preview: SequencePreview | null;
  snapshot: SequencePreview | null;
  conflicts: string[];
  busy: boolean;
  failure: string | null;
  canRetry: boolean;
  value: number | null;
  action: SaveAction;
  reading: ReadingLines | null;
  impact: ImpactView | null;
}

export class SequenceSheetFlow {
  view: SheetView = 'EDIT';
  quantityText: string = '';
  preview: SequencePreview | null = null;
  snapshot: SequencePreview | null = null;
  conflicts: string[] = [];
  busy: boolean = false;
  failure: string | null = null;
  canRetry: boolean = false;
  private alive: boolean = true;
  private request: number = 0;
  private timer: number = -1;
  private lastOperation: Operation = 'PREVIEW';
  private context: SequenceSheetContext;
  private services: SequenceSheetServices;
  private onDone: (saved: boolean, session: number, taskId: string) => void;
  private onChange: (state: SequenceSheetState) => void;
  private onSwitchToFree: (date: string, scriptureId: string) => void;

  constructor(
    context: SequenceSheetContext,
    services: SequenceSheetServices,
    onDone: (saved: boolean, session: number, taskId: string) => void,
    onChange: (state: SequenceSheetState) => void,
    onSwitchToFree: (date: string, scriptureId: string) => void
  ) {
    this.context = context;
    this.services = services;
    this.onDone = onDone;
    this.onChange = onChange;
    this.onSwitchToFree = onSwitchToFree;
  }

  // 每次发布新对象供 ArkUI @Local 接收；纯展示层不依赖平台装饰器。
  get state(): SequenceSheetState {
    return {
      view: this.view, quantityText: this.quantityText, preview: this.preview, snapshot: this.snapshot,
      conflicts: this.conflicts, busy: this.busy, failure: this.failure, canRetry: this.canRetry,
      value: this.value(), action: this.saveAction(), reading: this.reading(), impact: this.impact(),
    };
  }

  private changed(): void {
    if (this.alive) this.onChange(this.state);
  }

  start(): void {
    this.quantityText = sequencePrefill(this.context.task);
    this.previewCurrent();
  }

  dispose(): void {
    this.alive = false;
    this.invalidate();
  }

  private invalidate(): number {
    if (this.timer !== -1) this.services.cancel(this.timer);
    this.timer = -1;
    this.preview = null;
    return ++this.request;
  }

  private current(request: number): boolean {
    return this.alive && request === this.request;
  }

  close(): void {
    this.alive = false;
    this.invalidate();
    this.onDone(false, this.context.session, this.context.task.taskId);
  }

  /** 切换只带回日期与经典；丢弃顺序草稿和迟到读取，不提交锁定的预览。 */
  switchToFree(): void {
    const scriptureId = this.context.task.scriptureId;
    if (!this.alive || this.busy || this.view !== 'IMPACT' || !this.impact()?.needsReaffirmation || scriptureId === null) return;
    this.dispose();
    this.onSwitchToFree(this.context.date, scriptureId);
  }

  private value(): number | null {
    return parseChapters(this.quantityText, this.context.task.actual !== null).value;
  }

  private saveAction(): SaveAction {
    return sequenceSaveAction(this.context.date, this.context.today, this.value(), this.context.task.unit, this.context.task.actual !== null);
  }

  changeQuantity(text: string, debounce: boolean = true): void {
    if (this.busy || this.view !== 'EDIT') return;
    this.quantityText = text;
    this.failure = null;
    const request = this.invalidate();
    const value = this.value();
    this.changed();
    if (value === null || value === 0) return;
    if (debounce) {
      this.timer = this.services.schedule((): void => {
        this.timer = -1;
        this.loadPreview(value, request);
      }, 300);
    } else this.loadPreview(value, request);
  }

  step(delta: number): void {
    this.changeQuantity(String(stepChapters(this.value() ?? 0, delta)), false);
  }

  previewCurrent(): void {
    const request = this.invalidate();
    const value = this.value();
    this.changed();
    if (value !== null && value > 0) this.loadPreview(value, request);
  }

  private async loadPreview(value: number, request: number): Promise<void> {
    try {
      if (!this.current(request)) return;
      const preview = await this.services.previewDay(this.context.task.taskId, this.context.date, value);
      if (this.current(request)) {
        this.preview = preview;
        this.changed();
      }
    } catch (error) {
      if (this.current(request)) {
        this.lastOperation = 'PREVIEW';
        await this.handleError(error as Error, request);
      }
    }
  }

  private async handleError(error: Error, request: number): Promise<void> {
    if (!this.current(request)) return;
    if (error instanceof RuleViolation && error.code === 'ANCHOR_CONFLICT') {
      this.view = 'CONFLICT';
      this.failure = null;
      this.conflicts = [];
      this.canRetry = false;
      this.changed();
      await this.readConflict(request);
    } else if (error instanceof RuleViolation && error.code === 'STALE_PREVIEW') {
      this.view = 'STALE';
      this.failure = null;
    } else {
      this.failure = errorMessage(error, 'RECORD');
      this.canRetry = retryable(error);
    }
    this.changed();
  }

  private async readConflict(request: number): Promise<void> {
    try {
      const day = await this.services.dayView(this.context.date);
      if (!this.current(request)) return;
      const task = day.tasks.find((item: DayTask): boolean => item.taskId === this.context.task.taskId);
      if (task !== undefined && task.sequence !== null) {
        this.conflicts = conflictLines(task.sequence.conflicts, this.context.titles, this.context.task.unit);
      }
    } catch (error) {
      // 补读失败仍保留冲突结论；重试只能补读，不能重放原写入。
      if (!this.current(request)) return;
      this.conflicts = [];
      this.failure = CONFLICT_READ_FAILURE;
    }
    this.changed();
  }

  async retryConflict(): Promise<void> {
    if (!this.alive || this.busy || this.view !== 'CONFLICT') return;
    const request = this.invalidate();
    this.busy = true;
    this.failure = null;
    this.changed();
    await this.readConflict(request);
    if (this.current(request)) {
      this.busy = false;
      this.changed();
    }
  }

  async save(): Promise<void> {
    if (this.busy || this.view !== 'EDIT' || !this.saveAction().enabled) return;
    if (this.saveAction().danger) {
      this.invalidate();
      this.view = 'CONFIRM_DELETE';
      this.changed();
    } else await this.run('SAVE');
  }

  async remove(): Promise<void> {
    if (this.view === 'CONFIRM_DELETE') await this.run('DELETE');
  }

  async confirmImpact(): Promise<void> {
    if (this.view === 'IMPACT') await this.run('CONFIRM');
  }

  async refresh(): Promise<void> {
    if (this.view === 'STALE') await this.run('REFRESH');
  }

  back(): void {
    if (this.busy) return;
    this.snapshot = null;
    this.failure = null;
    this.view = 'EDIT';
    this.previewCurrent();
  }

  retry(): void {
    if (this.busy) return;
    if (this.lastOperation === 'PREVIEW') {
      this.failure = null;
      this.previewCurrent();
    } else this.run(this.lastOperation);
  }

  private async run(operation: Operation): Promise<void> {
    if (this.busy || !this.alive) return;
    const cached = this.preview;
    const request = this.invalidate();
    this.busy = true;
    this.failure = null;
    this.lastOperation = operation;
    this.changed();
    try {
      if (!this.current(request)) return;
      let chosen = this.snapshot;
      if (operation !== 'CONFIRM') {
        const value = operation === 'DELETE' ? 0
          : (operation === 'REFRESH' && chosen !== null ? chosen.edit.quantity : this.value());
        if (value === null) return;
        chosen = operation === 'SAVE' && previewFits(cached, this.context.task.taskId, this.context.date, value)
          ? cached : await this.services.previewDay(this.context.task.taskId, this.context.date, value);
        if (!this.current(request) || chosen === null) return;
        this.preview = chosen;
        // 删除也会改变后续完成部次，即使起始品不变也须先展示影响。
        if (chosen.impact.requiresReaffirmation || showsBookChange(chosen)) {
          this.snapshot = chosen;
          this.view = 'IMPACT';
          return;
        }
        if (operation === 'REFRESH') {
          this.snapshot = null;
          this.view = 'EDIT';
          return;
        }
      }
      if (chosen === null) return;
      // 即使直接保存过期，也保留该份预览供 STALE 展示与重新查看；不自动重试写入。
      this.snapshot = chosen;
      await this.services.confirmEdit(chosen, operation === 'CONFIRM' && chosen.impact.requiresReaffirmation);
      // 已发出的写入无法撤销，关闭后成功仍通知今日页重读；session 防止关闭后来打开的面板。
      this.onDone(true, this.context.session, this.context.task.taskId);
    } catch (error) {
      await this.handleError(error as Error, request);
    } finally {
      if (this.current(request)) {
        this.busy = false;
        this.changed();
      }
    }
  }

  private reading(): ReadingLines | null {
    if (this.preview === null) return null;
    const day = this.preview.impact.after.days.find((item: DayProjection): boolean => item.date === this.context.date);
    return day === undefined ? null : readingLines(day, this.context.titles, this.context.titles.length, this.context.task.unit);
  }

  private impact(): ImpactView | null {
    return this.snapshot === null ? null : impactView(this.snapshot, this.context.scriptureTitle, this.context.titles, this.context.task.unit);
  }
}
