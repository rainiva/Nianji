/** 顺序面板的会话与异步状态机；页面只绑定状态，服务与调度器由入口注入。 */
import type { DayTask, DayView } from '../application/DayQueryService';
import type { SequencePreview } from '../application/SequenceService';
import { RuleViolation } from '../domain/DailyRecord';
import type { DayProjection, SequenceStart } from '../domain/Sequential';
import { errorMessage, retryable } from './Errors';
import { busyText, type BusyKind, type SaveAction } from './RecordPanel';
import {
  CONFLICT_READ_FAILURE, conflictLines, impactView, type ImpactView, parseChapters, previewFits,
  sequenceDeleteNote, sequencePrefill, sequenceSaveAction, showsBookChange, sequencePicker, stepChapters,
  type SequencePicker, type SequenceChapterChip
} from './SequencePanel';

export type SheetView = 'EDIT' | 'CONFIRM_DELETE' | 'IMPACT' | 'STALE' | 'CONFLICT';
type Operation = 'SAVE' | 'DELETE' | 'CONFIRM' | 'REFRESH' | 'PREVIEW';

export interface SequenceSheetServices {
  previewDay(taskId: string, date: string, quantity: number): Promise<SequencePreview>;
  confirmEdit(preview: SequencePreview, reaffirmed: boolean): Promise<void>;
  dayView(date: string): Promise<DayView>;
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
  busyText: string;
  failure: string | null;
  canRetry: boolean;
  value: number | null;
  action: SaveAction;
  impact: ImpactView | null;
  picker: SequencePicker | null;
  deleteNote: string;
}

export class SequenceSheetFlow {
  view: SheetView = 'EDIT';
  quantityText: string = '';
  preview: SequencePreview | null = null;
  snapshot: SequencePreview | null = null;
  conflicts: string[] = [];
  busy: boolean = false;
  private busyKind: BusyKind = 'SAVE';
  failure: string | null = null;
  canRetry: boolean = false;
  private alive: boolean = true;
  private request: number = 0;
  private startPoint: SequenceStart | null = null;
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
      conflicts: this.conflicts, busy: this.busy, busyText: busyText(this.busyKind), failure: this.failure, canRetry: this.canRetry,
      value: this.value(), action: this.saveAction(), impact: this.impact(),
      picker: this.picker(),
      deleteNote: sequenceDeleteNote(this.startPoint, this.context.task.actual ?? 0, this.context.titles.length, this.context.task.unit),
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

  changeQuantity(text: string): void {
    if (this.busy || this.view !== 'EDIT') return;
    this.quantityText = text;
    this.failure = null;
    // 初次读取仍须返回当天起点，输入不能使它失效；保存预览只与原品数匹配。
    this.preview = null;
    this.changed();
  }

  selectChapter(chip: SequenceChapterChip): void {
    if (chip.state !== 'READ') this.changeQuantity(String(chip.quantity));
  }

  step(delta: number): void {
    if (this.busy || this.view !== 'EDIT') return;
    const current = this.value() ?? 0;
    const next = current === 0 ? (delta > 0 ? 1 : 1) : stepChapters(current, delta);
    this.changeQuantity(String(next));
  }

  requestDelete(): void {
    if (this.busy || this.view !== 'EDIT' || this.context.task.actual === null) return;
    this.invalidate();
    this.failure = null;
    this.canRetry = false;
    this.view = 'CONFIRM_DELETE';
    this.changed();
  }

  previewCurrent(): void {
    const request = this.invalidate();
    this.startPoint = null;
    const value = this.value();
    this.changed();
    this.loadPreview(value !== null && value > 0 ? value : 1, request);
  }

  private async loadPreview(value: number, request: number): Promise<void> {
    try {
      if (!this.current(request)) return;
      const preview = await this.services.previewDay(this.context.task.taskId, this.context.date, value);
      if (this.current(request)) {
        this.captureStart(preview);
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
    this.busyKind = 'READ';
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
    await this.run('SAVE');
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
    // 初次读取未返回就进入删除确认时，请求已作废；取消后补读，不能永久停在推算中。
    if (this.startPoint === null) this.previewCurrent();
    else this.changed();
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
    this.busyKind = operation === 'DELETE' || (operation === 'CONFIRM' && this.snapshot?.edit.quantity === 0) ? 'DELETE'
      : (operation === 'REFRESH' ? 'READ' : 'SAVE');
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
        this.captureStart(chosen);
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

  private captureStart(preview: SequencePreview): void {
    // 删除预览没有当天结果；保留此前起点，返回编辑时仍能直接选择。
    const day = preview.impact.after.days.find((item: DayProjection): boolean => item.date === this.context.date);
    if (day !== undefined) this.startPoint = {
      book: day.booksAfterDay - day.booksCompletedOnDay + 1, chapter: day.startChapter,
    };
  }

  private picker(): SequencePicker | null {
    return this.startPoint === null ? null
      : sequencePicker(this.startPoint, this.value() ?? 0, this.context.titles, this.context.task.unit);
  }

  private impact(): ImpactView | null {
    return this.snapshot === null ? null : impactView(this.snapshot, this.context.titles, this.context.task.unit);
  }
}
