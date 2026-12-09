import { LengthMetrics } from '@kit.ArkUI';
import type { ChapterRecord } from '../../application/ScriptureRepository';
import type { ScriptureView } from '../../application/ScriptureService';
import type { FreeDayTarget, FreeDayView, FreeItemInput } from '../../application/FreeChapterService';
import { appServices, AppServices } from '../../infrastructure/AppServices';
import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import { errorMessage } from '../../presentation/Errors';
import { FreeSheetFlow, FreeSheetState, ScriptureChoiceWithChapters } from '../../presentation/FreeSheetFlow';
import { reopenAfterCreate, SheetRequest, SheetSessions } from '../../presentation/SheetSessions';
import type { ScriptureEditParam } from '../scripture/ScriptureEditPage';
import { FreeSheet } from '../today/FreeSheet';
import { NoteSheet } from '../today/NoteSheet';
import { RecordSheet } from '../today/RecordSheet';
import { SequenceSheet } from '../today/SequenceSheet';
import { RADIUS_SHEET } from '../Theme';

export type { SheetKind, SheetRequest } from '../../presentation/SheetSessions';

/** 三种记录面板的唯一宿主；业务写入由面板调用规范用例，页面负责保存后的反馈。 */
@ComponentV2
export struct DaySheetHost {
  @Param request: SheetRequest | null = null;
  @Param today: string = '';
  @Param stack: NavPathStack = new NavPathStack();
  @BuilderParam content: () => void;
  @Event onSaved: (taskId: string | null) => void = (taskId: string | null): void => {};
  // 保留今日页读取面板数据期间禁用台账操作的行为。
  @Event onBusyChange: (busy: boolean) => void = (busy: boolean): void => {};
  @Local sheetShown: boolean = false;
  @Local active: SheetRequest | null = null;
  @Local sheetDate: string = '';
  @Local sheetTotal: number = 0;
  @Local sheetTitles: string[] = [];
  @Local sheetScriptureTitle: string = '';
  @Local sheetNote: string | null = null;
  @Local sheetSession: number = 0;
  @Local options: SheetOptions = {};
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Local freeState: FreeSheetState | null = null;
  @Local freeFlow: FreeSheetFlow | null = null;
  private sessions: SheetSessions = new SheetSessions();
  private presentedSession: number | null = null;
  private alive: boolean = true;
  private lastRequest: SheetRequest | null = null;
  private createAfterClose: number | null = null;

  aboutToAppear(): void {
    this.alive = true;
    this.requestChanged();
  }

  aboutToDisappear(): void {
    this.alive = false;
    this.freeFlow?.dispose();
  }

  @Monitor('request')
  requestChanged(): void {
    const request = this.request;
    if (request !== null && request !== this.lastRequest) {
      this.lastRequest = request;
      this.open(request);
    }
  }

  @Monitor('textScale.fontScale')
  fontScaleChanged(): void {
    if (this.sheetShown && this.presentedSession !== null) {
      this.options = this.optionsFor(this.presentedSession);
    }
  }

  private async open(request: SheetRequest): Promise<void> {
    // 在 appServices、经名、累计等任何异步读取前固定要写入的日期。
    const date = request.date;
    const session = this.sessions.open(request);
    if (session === null) {
      this.sheetShown = this.sessions.shown;
      // 读取尚未结束时还没有系统面板，不会收到 onDisappear，直接完成旧会话清理。
      if (this.presentedSession === null && this.sessions.current !== null) this.disappeared(this.sessions.current);
      return;
    }
    this.onBusyChange(true);
    try {
      const services = await appServices();
      if (!this.alive || this.sessions.current !== session) return;
      let total = 0;
      let titles: string[] = [];
      let scriptureTitle = '';
      let note: string | null = null;
      if (request.kind === 'NOTE') {
        note = await services.notes.getNote(date);
      } else if (request.kind === 'FREE') {
        const flow = this.makeFreeFlow(request, date, session, services);
        this.freeFlow = flow;
        this.freeState = flow.state;
        // 流程先读取经典与原记录，再挂载面板；读取失败也是可重试的面板状态。
        await flow.start();
      } else if (request.task !== null) {
        if (request.task.kind === 'SEQUENTIAL') {
          const scripture = await services.scriptures.getScripture(request.task.scriptureId as string);
          titles = scripture.scripture.chapters.map((chapter: ChapterRecord): string => chapter.title);
          scriptureTitle = scripture.scripture.title;
        } else total = await services.stats.savedTotal(request.task.taskId);
      }
      if (!this.alive || this.sessions.current !== session) return;
      this.active = request;
      this.sheetDate = date;
      this.sheetTotal = total;
      this.sheetTitles = titles;
      this.sheetScriptureTitle = scriptureTitle;
      this.sheetNote = note;
      this.sheetSession = session;
      this.options = this.optionsFor(session);
      this.presentedSession = session;
      this.sheetShown = this.sessions.shown;
    } catch (error) {
      if (!this.alive || this.sessions.current !== session) return;
      this.getUIContext().getPromptAction().showToast({ message: errorMessage(error as Error, 'LOAD') });
      this.disappeared(session);
    } finally {
      if (this.alive && (this.sessions.current === session || this.sessions.current === null)) this.onBusyChange(false);
    }
  }

  private done(saved: boolean, session: number, taskId: string | null): void {
    if (!this.alive) return;
    if (this.sessions.close(session)) this.sheetShown = this.sessions.shown;
    // 已经发出的写入可以晚于关闭完成；仍重读，但不关闭后来打开的面板。
    if (saved) this.onSaved(taskId);
  }

  private makeFreeFlow(request: SheetRequest, date: string, session: number, services: AppServices): FreeSheetFlow {
    return new FreeSheetFlow({
      date: date, today: this.today, session: session,
      initialScriptureId: request.scriptureId, dayScriptureIds: request.dayScriptureIds,
    }, {
      listScriptures: async (): Promise<ScriptureChoiceWithChapters[]> => {
        const all = await services.scriptures.listScriptures();
        return all.map((view: ScriptureView): ScriptureChoiceWithChapters => {
          const choice: ScriptureChoiceWithChapters = {
            id: view.scripture.id, title: view.scripture.title,
            segmentUnit: view.scripture.segmentUnit, chapters: view.scripture.chapters,
          };
          return choice;
        });
      },
      scripturesByRecentUse: (): Promise<string[]> => services.freeDays.scripturesByRecentUse(),
      getFreeChapterDay: (scriptureId: string, date: string): Promise<FreeDayView | null> =>
        services.freeDays.getFreeChapterDay(scriptureId, date),
      replaceFreeChapterDay: (target: FreeDayTarget, items: FreeItemInput[]): Promise<void> =>
        services.freeDays.replaceFreeChapterDay(target, items),
      deleteFreeChapterDay: (target: FreeDayTarget): Promise<void> => services.freeDays.deleteFreeChapterDay(target),
    }, (saved: boolean, session: number): void => this.done(saved, session, null),
    (state: FreeSheetState): void => {
      if (this.alive && this.sessions.current === session) this.freeState = state;
    });
  }

  private disappeared(session: number): void {
    const decision = this.sessions.finishClose(session, this.alive, this.createAfterClose, this.active, (): void => {
      this.sheetShown = false;
      this.active = null;
      this.sheetTitles = [];
      this.sheetScriptureTitle = '';
      this.sheetNote = null;
      this.sheetTotal = 0;
      this.presentedSession = null;
      this.createAfterClose = null;
      this.freeFlow?.dispose();
      this.freeFlow = null;
      this.freeState = null;
    });
    if (decision === null) return;
    const origin = decision.create;
    if (decision.open !== null) this.open(decision.open);
    else if (origin !== null) {
      // 先等系统面板清理完成，再进入经典页，避免两个模态层叠在一起。
      const param: ScriptureEditParam = { scriptureId: null };
      this.stack.pushPathByName('scripture-edit', param, (info: PopInfo): void => {
        // 沿用打开面板时的日期，即使新建期间跨过日界也不换日。
        const request = reopenAfterCreate(origin, info.result, this.alive);
        if (request !== null) this.open(request);
      });
    }
  }

  private switchToFree(date: string, scriptureId: string, session: number): void {
    const active = this.active;
    if (active === null || this.sessions.current !== session) return;
    const request: SheetRequest = {
      id: active.id + 1, kind: 'FREE', date: date, task: null,
      scriptureId: scriptureId, dayScriptureIds: active.dayScriptureIds,
    };
    // open 只写 pending 并关闭当前面板；下一面板由 onDisappear 清理之后打开。
    this.open(request);
  }

  private createScripture(session: number): void {
    if (this.sessions.current !== session) return;
    this.createAfterClose = session;
    this.done(false, session, null);
  }

  private optionsFor(session: number): SheetOptions {
    // 回调捕获本次会话，不能在回调执行时再读取可能已经更新的 sheetSession。
    const paperSheet = this.active !== null
      && (this.active.kind === 'FREE' || (this.active.task !== null && this.active.task.kind === 'SEQUENTIAL'));
    const options: SheetOptions = {
      // 大字号以系统面板的实际高度约束正文，避免 FIT_CONTENT 封顶后裁掉保存按钮。
      height: stackedAt(textScaleSignal.fontScale) ? SheetSize.LARGE : SheetSize.FIT_CONTENT,
      dragBar: true,
      showClose: false,
      // 面板自行按键盘高度留白，保留今日页原有避让方式。
      keyboardAvoidMode: SheetKeyboardAvoidMode.NONE,
      // 自由选品与顺序通读均采用宣纸通底托起 5 列均分润玉品目浮牌，数量与分项面板沿用润玉底。
      backgroundColor: paperSheet ? $r('app.color.paper') : $r('app.color.surface'),
      radius: LengthMetrics.vp(RADIUS_SHEET),
      maskColor: $r('app.color.scrim'),
      onDisappear: (): void => this.disappeared(session),
    };
    return options;
  }

  @Builder
  sheetContent(): void {
    if (this.active !== null) {
      if (this.active.kind === 'NOTE') {
        NoteSheet({
          date: this.sheetDate,
          today: this.today,
          initialNote: this.sheetNote,
          session: this.sheetSession,
          onDone: (saved: boolean, session: number): void => this.done(saved, session, null),
        })
      } else if (this.active.kind === 'FREE' && this.freeFlow !== null && this.freeState !== null) {
        FreeSheet({
          date: this.sheetDate, today: this.today, session: this.sheetSession,
          flow: this.freeFlow, state: this.freeState,
          onCreateScripture: (session: number): void => this.createScripture(session),
        })
      } else if (this.active.task !== null && this.active.task.kind === 'SEQUENTIAL') {
        SequenceSheet({
          task: this.active.task, date: this.sheetDate, today: this.today,
          titles: this.sheetTitles, scriptureTitle: this.sheetScriptureTitle, session: this.sheetSession,
          onDone: (saved: boolean, session: number, taskId: string): void => this.done(saved, session, taskId),
          onSwitchToFree: (date: string, scriptureId: string, session: number): void =>
            this.switchToFree(date, scriptureId, session),
        })
      } else if (this.active.task !== null) {
        RecordSheet({
          task: this.active.task, date: this.sheetDate, today: this.today,
          savedTotal: this.sheetTotal, session: this.sheetSession,
          onDone: (saved: boolean, session: number, taskId: string): void => this.done(saved, session, taskId),
        })
      }
    }
  }

  build() {
    Column() {
      this.content()
    }
    .width('100%').height('100%')
    .bindSheet(this.sheetShown, this.sheetContent(), this.options)
  }
}
