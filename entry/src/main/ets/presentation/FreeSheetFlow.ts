/** 自由选品面板的会话与异步流程；页面只绑定状态，通过注入的规范用例读写。 */
import type { FreeDayTarget, FreeDayView, FreeItemInput } from '../application/FreeChapterService';
import { RuleViolation } from '../domain/DailyRecord';
import { errorMessage, retryable } from './Errors';
import {
  type ChapterChoice, type ScriptureChoice, FREE_STALE_RECORD, FREE_FUTURE_MISSING, freeItems, freeSaveAction,
  freeTotalText, orderScriptures, prefillCounts, stepCount, toggleChapter
} from './FreePanel';
import { busyText, type SaveAction } from './RecordPanel';

export type FreeSheetView = 'EDIT' | 'CONFIRM_DELETE';
type Operation = 'START' | 'READ' | 'SAVE' | 'DELETE';

export interface ScriptureChoiceWithChapters extends ScriptureChoice {
  segmentUnit: string;
  chapters: ChapterChoice[];
}

export interface FreeSheetServices {
  listScriptures(): Promise<ScriptureChoiceWithChapters[]>;
  scripturesByRecentUse(): Promise<string[]>;
  getFreeChapterDay(scriptureId: string, date: string): Promise<FreeDayView | null>;
  replaceFreeChapterDay(target: FreeDayTarget, items: FreeItemInput[]): Promise<void>;
  deleteFreeChapterDay(target: FreeDayTarget): Promise<void>;
}

export interface FreeSheetContext {
  date: string;
  today: string;
  dayScriptureIds: string[];
  initialScriptureId: string | null;
  session: number;
}

export interface FreeSheetState {
  view: FreeSheetView;
  scriptures: ScriptureChoice[];
  scriptureId: string | null;
  segmentUnit: string;
  chapters: ChapterChoice[];
  maxChapters: number;
  counts: Map<string, number>;
  existing: FreeDayView | null;
  existingInstances: number;
  totalText: string;
  action: SaveAction;
  busy: boolean;
  busyText: string;
  failure: string | null;
  canRetry: boolean;
  empty: boolean;
}

export class FreeSheetFlow {
  private context: FreeSheetContext;
  private services: FreeSheetServices;
  private onDone: (saved: boolean, session: number) => void;
  private onChange: (state: FreeSheetState) => void;
  private alive: boolean = true;
  private request: number = 0;
  private writing: boolean = false;
  private ready: boolean = false;
  private loaded: boolean = false;
  private stale: boolean = false;
  private operation: Operation = 'START';
  private all: ScriptureChoiceWithChapters[] = [];
  private scriptures: ScriptureChoice[] = [];
  private scriptureId: string | null = null;
  private chapters: ChapterChoice[] = [];
  private counts: Map<string, number> = new Map<string, number>();
  private existing: FreeDayView | null = null;
  private view: FreeSheetView = 'EDIT';
  private busy: boolean = false;
  private failure: string | null = null;
  private canRetry: boolean = false;

  constructor(context: FreeSheetContext, services: FreeSheetServices,
    onDone: (saved: boolean, session: number) => void, onChange: (state: FreeSheetState) => void) {
    this.context = context;
    this.services = services;
    this.onDone = onDone;
    this.onChange = onChange;
  }

  get state(): FreeSheetState {
    const action = freeSaveAction(this.context.date, this.context.today, this.counts.size, this.existing !== null);
    action.enabled = action.enabled && this.ready && !this.busy;
    const maxChapters = this.scriptures.reduce((max: number, choice: ScriptureChoice): number => {
      const found = this.all.find((item: ScriptureChoiceWithChapters): boolean => item.id === choice.id);
      return found !== undefined && found.chapters.length > max ? found.chapters.length : max;
    }, this.chapters.length);
    const state: FreeSheetState = {
      view: this.view, scriptures: this.scriptures, scriptureId: this.scriptureId, chapters: this.chapters,
      maxChapters: maxChapters,
      segmentUnit: this.all.find((item: ScriptureChoiceWithChapters): boolean => item.id === this.scriptureId)?.segmentUnit ?? '',
      // ArkUI 接收替换对象；旧发布状态的 Map 不随后续编辑改变。
      counts: new Map<string, number>(this.counts), existing: this.existing,
      existingInstances: this.existing === null ? 0
        : this.existing.items.reduce((sum: number, item: FreeItemInput): number => sum + item.repeatCount, 0),
      totalText: freeTotalText(this.counts), action: action, busy: this.busy,
      busyText: busyText(this.operation === 'DELETE' ? 'DELETE' : (this.operation === 'SAVE' ? 'SAVE' : 'READ')),
      failure: this.failure, canRetry: this.canRetry, empty: this.loaded && this.all.length === 0,
    };
    return state;
  }

  private changed(): void {
    if (this.alive) this.onChange(this.state);
  }

  private current(request: number): boolean {
    return this.alive && this.request === request;
  }

  dispose(): void {
    this.alive = false;
    this.request++;
  }

  close(): void {
    if (!this.alive) return;
    this.dispose();
    this.onDone(false, this.context.session);
  }

  private failed(error: Error): void {
    this.failure = errorMessage(error, 'RECORD');
    this.canRetry = retryable(error);
  }

  async start(): Promise<void> {
    if (!this.alive || this.writing) return;
    const request = ++this.request;
    this.operation = 'START';
    this.busy = true;
    this.ready = false;
    this.failure = null;
    this.canRetry = false;
    this.changed();
    try {
      const all = await this.services.listScriptures();
      if (!this.current(request)) return;
      const recent = await this.services.scripturesByRecentUse();
      if (!this.current(request)) return;
      this.all = all;
      this.loaded = true;
      const available = this.context.date > this.context.today
        ? all.filter((item: ScriptureChoiceWithChapters): boolean => this.context.dayScriptureIds.includes(item.id)) : all;
      this.scriptures = orderScriptures(available, recent, this.context.dayScriptureIds);
      this.busy = false;
      const initial = this.scriptures.find((item: ScriptureChoice): boolean => item.id === this.context.initialScriptureId);
      const chosen = initial === undefined ? this.scriptures[0] : initial;
      if (chosen !== undefined) await this.selectScripture(chosen.id);
    } catch (error) {
      if (this.current(request)) this.failed(error as Error);
    } finally {
      if (this.current(request)) {
        this.busy = false;
        this.changed();
      }
    }
  }

  async selectScripture(id: string): Promise<void> {
    if (!this.alive || this.writing) return;
    const chosen = this.all.find((item: ScriptureChoiceWithChapters): boolean => item.id === id
      && this.scriptures.some((choice: ScriptureChoice): boolean => choice.id === id));
    if (chosen === undefined) return;
    this.scriptureId = id;
    this.chapters = chosen.chapters;
    this.stale = false;
    await this.readDay();
  }

  private async readDay(): Promise<void> {
    const id = this.scriptureId;
    if (!this.alive || id === null) return;
    const request = ++this.request;
    this.operation = 'READ';
    this.view = 'EDIT';
    this.ready = false;
    this.existing = null;
    this.counts = new Map<string, number>();
    this.busy = true;
    this.failure = null;
    this.canRetry = false;
    this.changed();
    try {
      const day = await this.services.getFreeChapterDay(id, this.context.date);
      if (!this.current(request)) return;
      this.existing = day;
      this.counts = prefillCounts(day);
      this.ready = !(this.context.date > this.context.today && day === null);
      if (!this.ready) this.failure = FREE_FUTURE_MISSING;
      else if (this.stale) this.failure = FREE_STALE_RECORD;
    } catch (error) {
      if (this.current(request)) this.failed(error as Error);
    } finally {
      if (this.current(request)) {
        this.busy = false;
        this.changed();
      }
    }
  }

  toggle(chapterId: string): void {
    if (!this.alive || this.busy || !this.ready || this.view !== 'EDIT') return;
    this.counts = toggleChapter(this.counts, chapterId);
    this.failure = null;
    this.canRetry = false;
    this.changed();
  }

  step(chapterId: string, delta: number): void {
    if (!this.alive || this.busy || !this.ready || this.view !== 'EDIT') return;
    this.counts = stepCount(this.counts, chapterId, delta);
    this.failure = null;
    this.canRetry = false;
    this.changed();
  }

  async primary(): Promise<void> {
    if (!this.alive || this.view !== 'EDIT' || !this.state.action.enabled) return;
    await this.write(false);
  }

  requestDelete(): void {
    if (!this.alive || this.busy || !this.ready || this.view !== 'EDIT' || this.existing === null) return;
    this.view = 'CONFIRM_DELETE';
    this.failure = null;
    this.canRetry = false;
    this.changed();
  }

  cancelDelete(): void {
    if (!this.alive || this.busy || this.view !== 'CONFIRM_DELETE') return;
    this.view = 'EDIT';
    this.failure = null;
    this.canRetry = false;
    this.changed();
  }

  async confirmDelete(): Promise<void> {
    if (this.view === 'CONFIRM_DELETE') await this.write(true);
  }

  async retry(): Promise<void> {
    if (!this.alive || this.busy || !this.canRetry) return;
    if (this.operation === 'START') await this.start();
    else if (this.operation === 'READ') await this.readDay();
    else await this.write(this.operation === 'DELETE');
  }

  private async write(deleting: boolean): Promise<void> {
    if (!this.alive || this.busy || !this.ready || this.scriptureId === null) return;
    const request = ++this.request;
    const target: FreeDayTarget = {
      scriptureId: this.scriptureId, date: this.context.date, expected: this.existing === null ? null : this.existing.version,
    };
    const items = freeItems(this.chapters, this.counts);
    this.operation = deleting ? 'DELETE' : 'SAVE';
    this.writing = true;
    this.busy = true;
    this.failure = null;
    this.canRetry = false;
    this.changed();
    try {
      if (deleting) await this.services.deleteFreeChapterDay(target);
      else await this.services.replaceFreeChapterDay(target, items);
      // 已发出的写入不随关闭撤销；原 session 让宿主重读但不关闭后来打开的面板。
      this.onDone(true, this.context.session);
    } catch (error) {
      if (!this.current(request)) return;
      if (error instanceof RuleViolation && error.code === 'STALE_RECORD') {
        // 旧版本与草稿均不可重放；补读失败时“重试”也只补读。
        this.stale = true;
        await this.readDay();
      } else this.failed(error as Error);
    } finally {
      this.writing = false;
      if (this.current(request)) {
        this.busy = false;
        this.changed();
      }
    }
  }
}
