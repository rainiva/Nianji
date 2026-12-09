import { LengthMetrics } from '@kit.ArkUI';
import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { SafeAreaSignal, safeAreaSignal } from '../../infrastructure/SafeAreaSignal';
import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { CHROME_MAX_FONT_SCALE, stackedAt, tabBarHeight } from '../../presentation/TextScale';
import type { common } from '@kit.AbilityKit';
import type { DayTask, DayView, FreeDayLine } from '../../application/DayQueryService';
import { defaultArchiveDate } from '../../domain/TaskRules';
import { appServices, appSignals, AppSignals } from '../../infrastructure/AppServices';
import { motionReduced, saveVibration, screenReaderOn } from '../../infrastructure/Feedback';
import { clockReading } from '../../infrastructure/SystemClock';
import { lunarDayOf } from '../../infrastructure/LunarCalendar';
import { withLunar } from '../../presentation/LunarText';
import type { LunarLines } from '../../presentation/LunarText';
import { errorMessage, quickUndoFailure } from '../../presentation/Errors';
import { freeSummaryLine, freeSummaryRows } from '../../presentation/FreePanel';
import { archiveConfirm } from '../../presentation/TaskEditForm';
import { rowSetChanged } from '../../presentation/RowSetChanged';
import { moveItem, todayReorder } from '../../presentation/TaskManage';
import {
  QUICK_UNDO_ACCESSIBLE_MS, QUICK_UNDO_MS, quickUndoOf, taskRow, TaskRowModel, TextPart, todayHeader,
  todayHeaderEstimate, TodayHeader, todayLunarText, todayPreviewHead, TodayPreviewHead, TodayRead, TodayReadPort,
  type QuickUndo
} from '../../presentation/TodayView';
import { EdgeFog } from '../EdgeFog';
import { Icon, ICON_ARCHIVE, ICON_CHEVRON, ICON_EDIT, ICON_PLUS, ICON_SETTINGS } from '../Icon';
import {
  FOG_TAIL, FS_BODY, FS_META, FS_NAME, FS_NOTE, FS_SECTION, FS_TAB_TITLE, FS_VALUE, MIN_TOUCH, RADIUS_CARD,
  RADIUS_PILL, ROW_ENTER_EXIT_MS, ROW_SETTLE_MS, SPACE_L, SPACE_M, SPACE_S, SPACE_XS, TABBAR_HEIGHT, TAB_GUTTER,
  TODAY_CARD_MIN_HEIGHT, WIDE_BUTTON_HEIGHT
} from '../Theme';
import { appearEffect, expandAnimation, expandEffect, rowEnterExitEffect } from '../Motion';
import { LotusMark } from './LotusMark';
import { DailyNoteStrip } from '../record/DailyNoteStrip';
import { DaySheetHost, SheetRequest } from '../record/DaySheetHost';
import { OffPlanGroup } from '../record/OffPlanGroup';
import { QuickUndoBar } from './QuickUndoBar';
import { TaskRow } from './TaskRow';
import type { TaskEditParam } from '../task/TaskEditPage';
import { openBackupRestore } from '../settings/BackupFlow';
import { LIFTED_SURFACE_CARD, LoadFailure, OutlineWideButton, RESTING_SURFACE_CARD, SegmentLine } from '../form/FormParts';
import { cardRestFeedback, circlePressFeedback, pressFeedback } from '../PressFeedback';

interface RowHeight {
  taskId: string;
  height: number;
}

/** 宣纸通底上的双圆钮左滑操作（方案 A）：方卡推开后垂直居中浮现编辑与归档圆钮，热区覆满整卡高度且无负外边距。 */
@ComponentV2
struct TodaySwipeActions {
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Param index: number = 0;
  @Param rowHeight: number = TODAY_CARD_MIN_HEIGHT;
  @Param busy: boolean = false;
  @Event onEdit: () => void = (): void => {};
  @Event onArchive: () => void = (): void => {};

  build() {
    Row({ space: SPACE_S }) {
      Column({ space: SPACE_XS }) {
        Button({ type: ButtonType.Circle }) {
          Icon({ path: ICON_EDIT, iconSize: 17, color: $r('app.color.ink') })
        }
        .id(`today-swipe-edit-${this.index}`)
        .width(stackedAt(this.textScale.fontScale) ? 44 : 40)
        .height(stackedAt(this.textScale.fontScale) ? 44 : 40)
        .borderRadius(RADIUS_PILL)
        .backgroundColor($r('app.color.ink_soft'))
        .border({ width: 1, color: $r('app.color.ink_border_soft'), radius: RADIUS_PILL })
        // 视觉按压底色只锁在正圆按钮本体，触控热区通过 responseRegion 向下兼容文字与 48vp 最小点按面。
        .responseRegion({
          x: -4,
          y: -4,
          width: stackedAt(this.textScale.fontScale) ? 52 : MIN_TOUCH,
          height: stackedAt(this.textScale.fontScale) ? 72 : 66,
        })
        .accessibilityGroup(true)
        .accessibilityText('编辑')
        .enabled(!this.busy)
        .onClick((): void => this.onEdit())

        Text('编辑')
          .fontSize(FS_META)
          .maxFontScale(CHROME_MAX_FONT_SCALE)
          .maxLines(1)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.ink'))
          .hitTestBehavior(HitTestMode.None)
          .accessibilityLevel('no')
      }
      .width(stackedAt(this.textScale.fontScale) ? 64 : MIN_TOUCH)
      .height(this.rowHeight)
      .justifyContent(FlexAlign.Center)
      .alignItems(HorizontalAlign.Center)

      Column({ space: SPACE_XS }) {
        Button({ type: ButtonType.Circle }) {
          Icon({ path: ICON_ARCHIVE, iconSize: 17, color: $r('app.color.muted') })
        }
        .id(`today-swipe-archive-${this.index}`)
        .width(stackedAt(this.textScale.fontScale) ? 44 : 40)
        .height(stackedAt(this.textScale.fontScale) ? 44 : 40)
        .borderRadius(RADIUS_PILL)
        .backgroundColor($r('app.color.surface'))
        .border({ width: 1, color: $r('app.color.card_border'), radius: RADIUS_PILL })
        .responseRegion({
          x: -4,
          y: -4,
          width: stackedAt(this.textScale.fontScale) ? 52 : MIN_TOUCH,
          height: stackedAt(this.textScale.fontScale) ? 72 : 66,
        })
        .accessibilityGroup(true)
        .accessibilityText('归档')
        .enabled(!this.busy)
        .onClick((): void => this.onArchive())

        Text('归档')
          .fontSize(FS_META)
          .maxFontScale(CHROME_MAX_FONT_SCALE)
          .maxLines(1)
          .fontColor($r('app.color.muted'))
          .hitTestBehavior(HitTestMode.None)
          .accessibilityLevel('no')
      }
      .width(stackedAt(this.textScale.fontScale) ? 64 : MIN_TOUCH)
      .height(this.rowHeight)
      .justifyContent(FlexAlign.Center)
      .alignItems(HorizontalAlign.Center)
    }
    .height(this.rowHeight)
    .padding({ right: 12 })
    .alignItems(VerticalAlign.Center)
  }
}

/**
 * 今日页：方案 B 无框双行页头（日期主标题、农历入口与去双分母概览）+ 润玉浅宣独立轻卡流 + 顶底渐进羽化毛玻璃。
 * 保存成功后重读当天视图，刚保存的那一行的记数圈依次填实并轻微震动。
 * 记录请求固定打开时的日课与日期；宿主中的面板不随前台跨日重读改变写入日期。
 */
@ComponentV2
export struct TodayPage {
  @Local fonts: FontSignal = fontSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Local safeArea: SafeAreaSignal = safeAreaSignal;
  @Param stack: NavPathStack = new NavPathStack();
  @Param createRoute: string = '';
  @Param active: boolean = true;
  @Local signals: AppSignals = appSignals;
  private widgetLaunchesHandled: number = 0;
  @Local view: DayView | null = null;
  @Local previewHead: TodayPreviewHead = todayPreviewHead(clockReading());
  @Local header: TodayHeader | null = null;
  @Local dateLines: LunarLines | null = null; // 农历与斋日开关关掉时为 null
  @Local rows: TaskRowModel[] = [];
  @Local loadError: string | null = null;
  @Local busy: boolean = false;
  @Local restoreFailure: string | null = null;
  @Local systemRestoreNotice: string | null = null;
  @Local dismissingNotice: boolean = false;
  @Local animateTaskId: string = '';
  @Local undoNotice: QuickUndo | null = null; // 刚按目标记下、还能撤销的那一项
  @Local menuShown: boolean = false;
  @Local sheetRequest: SheetRequest | null = null;
  @Local draggingId: string = '';
  @Local rowHeights: RowHeight[] = [];
  @Local headerHeight: number = todayHeaderEstimate(safeAreaSignal.top, textScaleSignal.fontScale);
  @Local topFog: boolean = false;
  @Local bottomFog: boolean = false;
  // 长按拿起后原地松手不会触发 onDragStart／onDrop／onMove（2026-11-16 真机实测），由抬手收回拿起状态。
  private dragStarted: boolean = false;
  private listScroller: ListScroller = new ListScroller();
  private listViewportHeight: number = 0;
  private freeSectionHeight: number = 0;
  private firstVisibleIndex: number = 0;
  private requestId: number = 0;
  private reader: TodayRead = new TodayRead();
  private noticeRead: number = 0;
  private undoTimer: number | null = null;

  private rowIndex(taskId: string): number {
    return this.rows.findIndex((row: TaskRowModel): boolean => row.taskId === taskId);
  }

  private currentRow(taskId: string): TaskRowModel {
    return this.rows[this.rowIndex(taskId)];
  }

  private rowHeight(taskId: string): number {
    const measured = this.rowHeights.find((row: RowHeight): boolean => row.taskId === taskId);
    return measured === undefined ? TODAY_CARD_MIN_HEIGHT : measured.height;
  }

  private measureRow(taskId: string, height: number): void {
    if (this.rowHeight(taskId) === height) return;
    const measured: RowHeight = { taskId: taskId, height: height };
    this.rowHeights = this.rowHeights.filter((row: RowHeight): boolean => row.taskId !== taskId)
      .concat([measured]);
  }

  private updateFog(): void {
    // 离屏或 Tab 刚切回但滚动偏移尚未就绪时不重置雾态，避免切回瞬间顶雾误闪灭露出底层文字。
    if (!this.active) return;
    const offset = this.listScroller.currentOffset();
    if (offset === undefined) return;
    const y = offset.yOffset;
    const nextTop = y > 2 || this.firstVisibleIndex > 0;
    let contentHeight = this.headerHeight + SPACE_XS
      + tabBarHeight(TABBAR_HEIGHT, FS_META, this.textScale.fontScale) + this.safeArea.bottom + SPACE_L;
    this.rows.forEach((row: TaskRowModel, index: number): void => {
      if (index > 0) contentHeight += SPACE_S;
      contentHeight += this.rowHeight(row.taskId);
    });
    if (this.view !== null && this.view.freeDays.length > 0) {
      contentHeight += SPACE_S + this.freeSectionHeight;
    }
    const overflow = this.listViewportHeight > 0 && contentHeight > this.listViewportHeight + 4;
    const nextBottom = overflow ? (y < contentHeight - this.listViewportHeight - 4)
      : !this.listScroller.isAtEnd();
    if (nextTop !== this.topFog) this.topFog = nextTop;
    if (nextBottom !== this.bottomFog) this.bottomFog = nextBottom;
  }

  private async reorder(from: number, to: number): Promise<void> {
    this.dragStarted = false;
    this.draggingId = '';
    if (this.busy) return;
    const currentIds = this.rows.map((row: TaskRowModel): string => row.taskId);
    const order = moveItem(currentIds, from, to);
    const rows = this.rows;
    // 只移动原有对象，保留 ForEach 的落位动画；业务动作另按 id 查当天任务。
    this.rows = order.map((id: string): TaskRowModel => rows.find((row: TaskRowModel): boolean => row.taskId === id) as TaskRowModel);
    this.busy = true;
    try {
      const services = await appServices();
      const tasks = await services.tasks.listTasks();
      const today = await services.settings.today();
      await services.tasks.reorderTasks(todayReorder(tasks, order, today, currentIds));
    } catch (error) {
      this.toast(errorMessage(error as Error, 'TASK_EDIT'));
      await this.reload();
    } finally { this.busy = false; }
  }

  private releaseUnmovedLift(event: TouchEvent): void {
    if ((event.type === TouchType.Up || event.type === TouchType.Cancel) && !this.dragStarted) this.draggingId = '';
  }

  private dragEvents(): ItemDragEventHandler {
    const events: ItemDragEventHandler = {
      onLongPress: (index: number): void => {
        if (this.busy) return;
        this.clearUndo();
        this.menuShown = false;
        this.listScroller.closeAllSwipeActions();
        this.draggingId = this.rows[index].taskId;
        saveVibration();
      },
      onDragStart: (index: number): void => { if (!this.busy) { this.dragStarted = true; this.draggingId = this.rows[index].taskId; } },
      onDrop: (index: number): void => { this.dragStarted = false; this.draggingId = ''; },
    };
    return events;
  }

  @Builder
  rowActions(taskId: string): void {
    TodaySwipeActions({ index: this.rowIndex(taskId), rowHeight: this.rowHeight(taskId), busy: this.busy,
      onEdit: (): void => this.editTask(taskId),
      onArchive: (): void => { this.requestArchive(taskId); } })
  }

  aboutToAppear(): void {
    this.reload();
  }

  aboutToDisappear(): void {
    if (this.undoTimer !== null) { clearTimeout(this.undoTimer); this.undoTimer = null; }
  }

  @Monitor('signals.foregrounds', 'signals.dataVersion', 'signals.widgetLaunches')
  onForeground(): void {
    this.reload();
  }

  // 点中卡的某一行：今日页读完当天后弹出那项的记录面板；那项今天已不在（归档、换天）时只停在今日页。
  private openWidgetTask(): void {
    const launches = this.signals.widgetLaunches;
    if (launches === this.widgetLaunchesHandled) return;
    this.widgetLaunchesHandled = launches;
    const taskId = this.signals.widgetTaskId;
    if (taskId !== null) this.open(taskId);
  }

  @Monitor('active')
  onActive(): void {
    if (this.active) this.reload();
    else this.clearUndo();
  }

  private async reload(): Promise<void> {
    this.readSystemRestoreNotice();
    try {
      const view = await this.reader.read(async (): Promise<TodayReadPort> => {
        const services = await appServices();
        const port: TodayReadPort = {
          today: (): Promise<string> => services.settings.today(),
          dayView: (date: string): Promise<DayView> => services.days.dayView(date),
        };
        return port;
      });
      if (view === null) return;
      const lunarShown = (await (await appServices()).settings.getSettings()).lunarMarks;
      // 空态与列表互换、自由选品小结出现或消失时，整段淡入淡出并补位，与行增减同一参数。
      const sectionsChanged = this.view !== null && !motionReduced()
        && ((this.view.tasks.length === 0) !== (view.tasks.length === 0)
          || (this.view.freeDays.length === 0) !== (view.freeDays.length === 0));
      if (sectionsChanged) {
        this.getUIContext().animateTo({ duration: ROW_ENTER_EXIT_MS, curve: Curve.EaseOut }, (): void => { this.view = view; });
      } else {
        this.view = view;
      }
      this.header = todayHeader(view, clockReading());
      this.dateLines = lunarShown ? withLunar([this.header.dateText], lunarDayOf(view.date)) : null;
      const rows = view.tasks
        .filter((task: DayTask): boolean => task.planned !== false)
        .map((task: DayTask): TaskRowModel => taskRow(task));
      const membershipChanged = rowSetChanged(this.rows.map((row: TaskRowModel): string => row.taskId),
        rows.map((row: TaskRowModel): string => row.taskId));
      // 保存收紧优先沿用 D1 的参数；同时发生行增减时也只提交一次列表动画。
      if (motionReduced()) {
        this.rows = rows;
      } else if (this.animateTaskId !== '') {
        this.getUIContext().animateTo({ duration: ROW_SETTLE_MS, curve: Curve.EaseInOut }, (): void => {
          this.rows = rows;
        });
      } else if (membershipChanged) {
        this.getUIContext().animateTo({ duration: ROW_ENTER_EXIT_MS, curve: Curve.EaseOut }, (): void => {
          this.rows = rows;
        });
      } else {
        this.rows = rows;
      }
      this.loadError = null;
      this.openWidgetTask();
    } catch (error) {
      this.loadError = errorMessage(error as Error, 'LOAD');
    }
  }

  private async readSystemRestoreNotice(): Promise<void> {
    if (this.dismissingNotice) return;
    const request = ++this.noticeRead;
    try {
      const services = await appServices();
      const notice = await services.backups.readSystemRestoreNotice();
      // 关闭动作使在途读取失效，避免旧结果把已关闭的提示重新显示。
      if (request === this.noticeRead) this.systemRestoreNotice = notice === null ? null : notice.text;
    } catch (error) { this.toast(errorMessage(error as Error, 'LOAD')); }
  }

  private async dismissSystemRestoreNotice(): Promise<void> {
    if (this.dismissingNotice) return;
    this.dismissingNotice = true;
    ++this.noticeRead;
    try {
      const services = await appServices();
      await services.backups.clearSystemRestoreNotice();
      this.getUIContext().animateTo(expandAnimation(), (): void => { this.systemRestoreNotice = null; });
    } catch (error) { this.toast(errorMessage(error as Error, 'BACKUP')); }
    finally { this.dismissingNotice = false; }
  }

  private toast(message: string): void {
    this.getUIContext().getPromptAction().showToast({ message: message });
  }

  private async saved(taskId: string | null): Promise<void> {
    this.animateTaskId = motionReduced() ? '' : (taskId ?? '');
    saveVibration();
    await this.reload();
  }

  // 只有这一下新建了记录才给撤销；连续记另一项时撤销条原地换成最新一项、重新计时。
  private async recordTarget(task: DayTask, date: string): Promise<void> {
    this.busy = true;
    let undo: QuickUndo | null = null;
    try {
      const version = await (await appServices()).recordTarget(task, date);
      if (version !== null) undo = quickUndoOf(task, date, version);
      await this.saved(task.taskId);
    } catch (error) {
      this.toast(errorMessage(error as Error, 'RECORD'));
    } finally {
      this.busy = false;
    }
    if (undo !== null) this.showUndo(undo);
  }

  private showUndo(undo: QuickUndo): void {
    if (this.undoTimer !== null) clearTimeout(this.undoTimer);
    this.undoNotice = undo;
    this.undoTimer = setTimeout((): void => {
      this.undoTimer = null;
      this.undoNotice = null;
    }, screenReaderOn() ? QUICK_UNDO_ACCESSIBLE_MS : QUICK_UNDO_MS);
  }

  /** 切走、打开面板或做别的操作时静默收起撤销条；已记下的记录不变。 */
  private clearUndo(): void {
    if (this.undoTimer !== null) { clearTimeout(this.undoTimer); this.undoTimer = null; }
    this.undoNotice = null;
  }

  // 带回这一下新建那一行的版本经规范用例删除；期间在别处改过时版本对不上，不删，提示后重读。
  private async undoQuickRecord(): Promise<void> {
    const undo = this.undoNotice;
    if (undo === null || this.busy) return;
    this.clearUndo();
    this.busy = true;
    try {
      await (await appServices()).records.deleteDailyRecord({ taskId: undo.taskId, date: undo.date, expected: undo.version });
    } catch (error) {
      this.toast(quickUndoFailure(error as Error));
    }
    this.animateTaskId = '';
    await this.reload();
    this.busy = false;
  }

  private openSheet(task: DayTask, date: string): void {
    this.clearUndo();
    this.busy = true;
    const request: SheetRequest = {
      id: ++this.requestId, kind: 'TASK', date: date, task: task, scriptureId: null,
      dayScriptureIds: this.view === null ? [] : this.view.freeDays.map((line: FreeDayLine): string => line.scriptureId),
    };
    this.sheetRequest = request;
  }

  // 一直停在前台跨过日界时，页面上仍是前一天：发起新记录或打开面板前核对当前修习日，
  // 变了就换到新的一天并提示，不把新记录写进前一天。已打开的面板不受影响（它记的是打开时那天）。
  private async stillToday(view: DayView): Promise<boolean> {
    const services = await appServices();
    if (await services.settings.today() === view.date) return true;
    await this.reload();
    this.toast('已到新的一天，今日页已更新，请再点一次');
    return false;
  }

  private async primary(taskId: string): Promise<void> {
    const view = this.view;
    if (view === null || this.busy) return;
    const task = view.tasks.find((item: DayTask): boolean => item.taskId === taskId);
    if (task === undefined) return;
    this.listScroller.closeAllSwipeActions();
    const action = this.currentRow(taskId).primaryAction;
    if (!(await this.stillToday(view))) return;
    if (action === 'RECORD_TARGET') await this.recordTarget(task, view.date);
    else this.openSheet(task, view.date);
  }

  private async open(taskId: string): Promise<void> {
    const view = this.view;
    if (view === null || this.busy) return;
    const task = view.tasks.find((item: DayTask): boolean => item.taskId === taskId);
    if (task === undefined) return;
    this.listScroller.closeAllSwipeActions();
    if (!(await this.stillToday(view))) return;
    this.openSheet(task, view.date);
  }

  private async openFree(scriptureId: string | null): Promise<void> {
    this.listScroller.closeAllSwipeActions();
    this.menuShown = false;
    const view = this.view;
    if (view === null || this.busy) return;
    if (!(await this.stillToday(view))) return;
    this.clearUndo();
    this.busy = true;
    const request: SheetRequest = {
      id: ++this.requestId, kind: 'FREE', date: view.date, task: null, scriptureId: scriptureId,
      dayScriptureIds: view.freeDays.map((line: FreeDayLine): string => line.scriptureId),
    };
    this.sheetRequest = request;
  }

  private async openNote(): Promise<void> {
    this.listScroller.closeAllSwipeActions();
    this.menuShown = false;
    const view = this.view;
    if (view === null || this.busy) return;
    if (!(await this.stillToday(view))) return;
    this.clearUndo();
    this.busy = true;
    const request: SheetRequest = {
      id: ++this.requestId, kind: 'NOTE', date: view.date, task: null, scriptureId: null,
      dayScriptureIds: view.freeDays.map((line: FreeDayLine): string => line.scriptureId),
    };
    this.sheetRequest = request;
  }

  /** 跳页时等新页转场完全盖住今日页后再静默收起左滑卡片，避免推页同时卡片反向回弹晃眼。 */
  private deferCloseSwipes(): void {
    setTimeout((): void => {
      this.listScroller.closeAllSwipeActions();
    }, 350);
  }

  private createTask(): void {
    this.clearUndo();
    this.menuShown = false;
    // 第二个参数是传给目的页的参数（类型 Object），新建页不需要，传空字符串。
    this.stack.pushPathByName(this.createRoute, '', (info: PopInfo): void => {
      this.listScroller.closeAllSwipeActions();
      this.reload();
    });
    this.deferCloseSwipes();
  }

  private async restoreBackup(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.restoreFailure = null;
    try {
      await openBackupRestore(this.getUIContext().getHostContext() as common.Context, this.stack,
        (note: string): void => { this.stack.pushPathByName('settings', note); }, false,
        (): boolean => this.active);
    } catch (error) { this.restoreFailure = errorMessage(error as Error, 'BACKUP'); }
    finally { this.busy = false; }
  }

  private editTask(taskId: string): void {
    if (this.busy) return;
    this.clearUndo();
    const param: TaskEditParam = { taskId: taskId, expandMore: false };
    this.stack.pushPathByName('task-edit', param, (info: PopInfo): void => {
      this.listScroller.closeAllSwipeActions();
      this.reload();
    });
    this.deferCloseSwipes();
  }

  private openMemorials(): void {
    if (this.view === null) return;
    this.clearUndo();
    this.stack.pushPathByName('memorials', this.view.date);
  }

  private manageTasks(): void {
    this.clearUndo();
    this.stack.pushPathByName('task-manage', '', (info: PopInfo): void => {
      this.listScroller.closeAllSwipeActions();
      this.reload();
    });
    this.deferCloseSwipes();
  }

  private offPlanTasks(): DayTask[] {
    if (this.view === null) return [];
    return this.view.tasks.filter((task: DayTask): boolean => task.planned === false);
  }

  private async resumePausedTask(taskId: string): Promise<void> {
    if (this.busy) return;
    this.clearUndo();
    this.busy = true;
    try {
      const services = await appServices();
      await services.tasks.resumeTask(taskId);
      saveVibration();
      await this.reload();
    } catch (error) {
      this.toast(errorMessage(error as Error, 'TASK_EDIT'));
    } finally { this.busy = false; }
  }

  private async requestArchive(taskId: string): Promise<void> {
    if (this.busy) return;
    this.clearUndo();
    this.listScroller.closeAllSwipeActions();
    this.busy = true;
    try {
      const services = await appServices();
      const view = await services.tasks.getTask(taskId);
      const today = await services.settings.today();
      const date = defaultArchiveDate(view.lastRecordDate, today, view.task.activeFrom);
      const message = archiveConfirm(view.task.definition.name, date, today, view.lastRecordDate);
      // 菜单已关闭；等待弹窗结果期间也保持忙碌。Promise 只结算一次，连点确认不会重复写入。
      const confirmed = await new Promise<boolean>((resolve: (confirmed: boolean) => void): void => {
        this.getUIContext().showAlertDialog({
          message: message,
          primaryButton: {
            value: '取消', fontColor: $r('app.color.muted'),
            action: (): void => resolve(false),
          },
          secondaryButton: {
            value: '归档', fontColor: $r('app.color.ink'),
            action: (): void => resolve(true),
          },
          cancel: (): void => resolve(false),
        });
      });
      if (!confirmed) return;
      await services.tasks.archiveTask(taskId, date);
      await this.reload();
    } catch (error) {
      this.toast(errorMessage(error as Error, 'TASK_EDIT'));
    } finally {
      this.busy = false;
    }
  }

  // 记录从统一宿主打开，建日课仍导航到统一的新建入口。
  @Builder
  addMenu(): void {
    Column() {
      Column({ space: SPACE_XS }) {
        Text('自由选品').fontSize(FS_BODY).fontWeight(FontWeight.Medium).fontColor($r('app.color.text'))
        Text('临时诵读的品目，各填次数').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
      }
      .id('today-add-free')
      .constraintSize({ minHeight: 56 })
      .padding({ left: 16, right: 16, top: 8, bottom: 8 })
      .alignItems(HorizontalAlign.Start)
      .justifyContent(FlexAlign.Center)
      .onClick((): void => { this.openFree(null); })
      Column({ space: SPACE_XS }) {
        Text('新建日课').fontSize(FS_BODY).fontWeight(FontWeight.Medium).fontColor($r('app.color.text'))
        Text('普通日课、顺序通读或固定品').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
      }
      .id('today-add-task')
      .constraintSize({ minHeight: 56 })
      .padding({ left: 16, right: 16, top: 8, bottom: 8 })
      .alignItems(HorizontalAlign.Start)
      .justifyContent(FlexAlign.Center)
      .onClick((): void => this.createTask())
      Column({ space: SPACE_XS }) {
        Text('回向与备注').fontSize(FS_BODY).fontWeight(FontWeight.Medium).fontColor($r('app.color.text'))
        Text('记一句今日回向或简短备忘').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
      }
      .id('today-add-note')
      .constraintSize({ minHeight: 56 })
      .padding({ left: 16, right: 16, top: 8, bottom: 8 })
      .alignItems(HorizontalAlign.Start)
      .justifyContent(FlexAlign.Center)
      .onClick((): void => { this.openNote(); })
    }
    .alignItems(HorizontalAlign.Start)
    .padding({ top: 6, bottom: 6 })
  }

  @Builder
  progressBadge(): void {
    if (this.header !== null && this.header.lotus !== null && this.header.summaryLine !== null) {
      Row({ space: SPACE_XS }) {
        LotusMark({ state: this.header.lotus, label: this.header.lotusLabel ?? '', markSize: 18 })
        if (stackedAt(this.textScale.fontScale)) {
          SegmentLine({ styledSegments: this.header.summarySegments, fontSize: FS_NOTE,
            fontColor: $r('app.color.muted') }).layoutWeight(1)
        } else {
          Row() {
            ForEach(this.header.summaryParts, (part: TextPart): void => {
              Text(part.text)
                .fontSize(FS_NOTE)
                .fontColor(part.gold ? $r('app.color.gold_text')
                  : (part.strong ? $r('app.color.text') : $r('app.color.muted')))
                .fontWeight(part.strong ? FontWeight.Medium : FontWeight.Normal)
            }, (part: TextPart, index: number): string => `${index}-${part.text}`)
          }
          .accessibilityGroup(true)
          .accessibilityText(this.header.summaryLine)
        }
      }
      .alignItems(VerticalAlign.Center)
      .flexShrink(0)
    }
  }

  @Builder
  pageHead(): void {
    Column({ space: SPACE_XS }) {
      // 第 1 行：日期升格为 26vp 楷体主标题 + 星期/日界标签；右侧“＋”与设置。
      Row() {
        Row({ space: SPACE_S }) {
          Text(this.header === null ? this.previewHead.title : this.header.title)
            .fontFamily(this.fonts.title).fontSize(FS_TAB_TITLE).fontColor($r('app.color.text'))
            .maxFontScale(CHROME_MAX_FONT_SCALE)
            .maxLines(1).minFontSize(FS_SECTION).maxFontSize(FS_TAB_TITLE)
            .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)
          Text(this.header === null ? this.previewHead.weekLabel : this.header.weekLabel)
            .fontSize(FS_NOTE).fontColor($r('app.color.muted'))
            .maxFontScale(CHROME_MAX_FONT_SCALE)
            .maxLines(1).flexShrink(1)
        }
        .alignItems(VerticalAlign.Bottom)
        .layoutWeight(1)
        Button({ type: ButtonType.Circle }) {
          // 菜单锚定在 24vp 图标盒上（而非 48vp 外框按钮），避免系统避让 48vp 底边导致菜单卡在下方概览行腰部。
          Row() {
            Icon({ fixed: true, path: ICON_PLUS })
          }
          .width(24)
          .height(24)
          .justifyContent(FlexAlign.Center)
          .alignItems(VerticalAlign.Center)
          .bindMenu(this.menuShown, this.addMenu(), {
            placement: Placement.BottomRight,
            offset: { x: 24, y: 6 },
            backgroundColor: $r('app.color.surface'),
            backgroundBlurStyle: BlurStyle.NONE,
            onDisappear: (): void => {
              this.menuShown = false;
            },
          })
        }
        .id('today-add')
        .width(MIN_TOUCH)
        .flexShrink(0)
        .height(MIN_TOUCH)
        .margin({ top: -6 })
        .stateEffect(false)
        .attributeModifier(circlePressFeedback)
        .accessibilityText('新建')
        .enabled(!this.busy)
        .onClick((): void => {
          this.listScroller.closeAllSwipeActions();
          this.menuShown = true;
        })
        Button({ type: ButtonType.Circle }) {
          Icon({ fixed: true, path: ICON_SETTINGS })
        }
        .id('today-settings').width(MIN_TOUCH).height(MIN_TOUCH)
        .flexShrink(0)
        .margin({ top: -6, right: -TAB_GUTTER })
        .stateEffect(false).attributeModifier(circlePressFeedback)
        .accessibilityText('设置')
        .enabled(!this.busy)
        .onClick((): void => {
          this.clearUndo();
          this.stack.pushPathByName('settings', '', (info: PopInfo): void => {
            this.listScroller.closeAllSwipeActions();
            this.reload();
          });
          this.deferCloseSwipes();
        })
      }
      .width('100%')
      .alignItems(VerticalAlign.Top)

      // 第 2 行：左农历与斋日入口（按压底色仅贴合文字本身，长文案仍可折行），右去双分母进度；关闭农历时进度自动左落。
      if (this.header !== null && (this.dateLines !== null || this.header.summaryLine !== null)) {
        if (stackedAt(this.textScale.fontScale)) {
          Column({ space: SPACE_XS }) {
            if (this.dateLines !== null) {
              Row({ space: SPACE_XS }) {
                Text(todayLunarText(this.dateLines))
                  .fontSize(FS_NOTE).fontColor($r('app.color.ink')).layoutWeight(1)
                Icon({ path: ICON_CHEVRON, iconSize: 14, color: $r('app.color.ink') }).flexShrink(0)
              }
              .id('today-lunar')
              .width('calc(100% + 20vp)').padding({ left: 10, right: 10, top: 6, bottom: 6 })
              .margin({ left: -10, right: -10, top: -6, bottom: -6 })
              .responseRegion([{ x: 0, y: -9, width: '100%', height: MIN_TOUCH }, { x: 0, y: 0, width: '100%', height: '100%' }])
              .attributeModifier(pressFeedback)
              .accessibilityGroup(true).accessibilityText(this.dateLines.spoken)
              .accessibilityDescription('打开佛菩萨纪念日')
              .onClick((): void => { this.openMemorials(); })
            }
            this.progressBadge()
          }.width('100%').alignItems(HorizontalAlign.Start)
        } else if (this.dateLines !== null) {
          Row({ space: SPACE_S }) {
            Row() {
              Row({ space: SPACE_XS }) {
                Text(todayLunarText(this.dateLines))
                  .fontSize(FS_NOTE).fontColor($r('app.color.ink')).flexShrink(1)
                Icon({ path: ICON_CHEVRON, iconSize: 13, color: $r('app.color.ink') }).flexShrink(0)
              }
              .id('today-lunar')
              .alignItems(VerticalAlign.Center)
              .flexShrink(1)
              .padding({ left: 8, right: 6, top: 6, bottom: 6 })
              .margin({ left: -8, right: -6, top: -6, bottom: -6 })
              .responseRegion([{ x: 0, y: -9, width: '100%', height: MIN_TOUCH }, { x: 0, y: 0, width: '100%', height: '100%' }])
              .attributeModifier(pressFeedback)
              .accessibilityGroup(true).accessibilityText(this.dateLines.spoken)
              .accessibilityDescription('打开佛菩萨纪念日')
              .onClick((): void => { this.openMemorials(); })
            }
            .layoutWeight(1)
            .alignItems(VerticalAlign.Top)
            this.progressBadge()
          }
          .width('100%')
          .alignItems(VerticalAlign.Top)
        } else {
          Row() {
            this.progressBadge()
          }
          .width('100%')
          .justifyContent(FlexAlign.Start)
        }
      } else if (this.header === null) {
        // 首次读取尚未返回时保留与第二行等高的隐形占位，避免读完后顶栏增高把首张卡片推跳。
        if (stackedAt(this.textScale.fontScale)) {
          Column({ space: SPACE_XS }) {
            Text('日').fontSize(FS_NOTE)
            Text('日').fontSize(FS_NOTE)
          }.width('100%').alignItems(HorizontalAlign.Start).opacity(0).accessibilityLevel('no-hide-descendants')
        } else {
          Text('日').fontSize(FS_NOTE).opacity(0).accessibilityLevel('no')
        }
      }
      if (this.header !== null && this.header.hint !== null) {
        Text(this.header.hint).fontSize(FS_NOTE).fontColor($r('app.color.muted')).transition(appearEffect())
      }
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
    .padding({ left: TAB_GUTTER, right: TAB_GUTTER, top: 12, bottom: SPACE_S })
  }

  @Builder
  emptyToday(): void {
    Column() {
      LotusMark({ state: 'EMPTY', label: '还没有日课', markSize: 64, seamColor: $r('app.color.paper') })
      Text('从一项日课开始')
        .fontFamily(this.fonts.title).fontSize(FS_SECTION).fontColor($r('app.color.text'))
        .margin({ top: SPACE_L, bottom: SPACE_M })
      Text('建好每日功课，做完回来记一笔。')
        .fontSize(FS_VALUE).lineHeight(FS_VALUE * 1.7).fontColor($r('app.color.text'))
        .margin({ bottom: SPACE_L })
      Button('新建日课')
        .id('today-create-first')
        .width('100%')
        .height(stackedAt(this.textScale.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
        .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
        .borderRadius(RADIUS_PILL)
        .fontSize(FS_VALUE)
        .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_VALUE })
        .fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.on_ink'))
        .backgroundColor($r('app.color.ink_fill'))
        .enabled(!this.busy)
        .onClick((): void => this.createTask())
      OutlineWideButton({ label: '从备份恢复', buttonId: 'today-restore', canTap: !this.busy,
        onTap: (): void => { this.restoreBackup(); } }).margin({ top: SPACE_M })
      if (this.restoreFailure !== null) {
        Text(this.restoreFailure).fontSize(FS_BODY).fontColor($r('app.color.danger')).width('100%')
          .transition(appearEffect())
      }
    }
    .alignItems(HorizontalAlign.Start)
    .padding({ top: 56 })
  }

  @Builder
  pageContent(): void {
    Stack({ alignContent: Alignment.Top }) {
      // 列表铺满全高并透入顶/底渐进羽化毛玻璃下方（首尾留白用占位项而非 List.padding，防 SAFE_AREA 裁剪栏缘卡片）。
      List({ space: SPACE_S, scroller: this.listScroller }) {
        ListItem() {
          Column().width('100%').height(Math.max(0, this.headerHeight + SPACE_XS - SPACE_S)).accessibilityLevel('no')
        }
        if (this.loadError !== null) {
          ListItem() {
            Column() {
              LoadFailure({ message: this.loadError, onRetry: (): void => { this.reload(); } })
            }.width('100%').padding({ left: TAB_GUTTER, right: TAB_GUTTER })
          }
        } else if (this.view !== null && this.view.tasks.length === 0) {
          ListItem() {
            Column() { this.emptyToday() }.width('100%').padding({ left: TAB_GUTTER, right: TAB_GUTTER })
          }.transition(rowEnterExitEffect())
        } else {
          if (this.header !== null && this.header.allOffPlan) {
            ListItem() {
              Column({ space: SPACE_XS }) {
                Text('今天没有安排计划内日课')
                  .fontSize(FS_BODY).fontWeight(FontWeight.Medium).fontColor($r('app.color.text'))
                Text('展开下方分组可随时临时补记或恢复日课。')
                  .fontSize(FS_NOTE).fontColor($r('app.color.muted'))
              }
              .id('today-all-off-plan')
              .width('100%')
              .alignItems(HorizontalAlign.Start)
              .padding({ left: TAB_GUTTER, right: TAB_GUTTER, top: SPACE_M, bottom: SPACE_S })
            }
          }
          ForEach(this.rows, (row: TaskRowModel): void => {
            ListItem() {
              Column() {
                Column() {
                  TaskRow({
                      row: this.currentRow(row.taskId),
                      rowId: `today-row-${this.rowIndex(row.taskId)}`,
                      animate: row.taskId === this.animateTaskId,
                      busy: this.busy,
                      lifted: this.draggingId === row.taskId,
                      onPrimary: (): void => {
                        this.primary(row.taskId);
                      },
                      onOpen: (): void => {
                        this.open(row.taskId);
                      },
                      onEdit: (): void => this.editTask(row.taskId),
                      onOrder: (): void => this.manageTasks(),
                      onArchiveRequest: (): void => { this.requestArchive(row.taskId); },
                    })
                      .onAreaChange((oldArea: Area, newArea: Area): void => {
                        this.measureRow(row.taskId, Number(newArea.height));
                        this.updateFog();
                      })
                  }.width('100%')
                    .borderRadius(RADIUS_CARD)
                    .clip(true)
                    .attributeModifier(this.draggingId === row.taskId ? LIFTED_SURFACE_CARD : RESTING_SURFACE_CARD)
              }
              .width('100%')
              .padding({ left: TAB_GUTTER, right: TAB_GUTTER })
            }
            .transition(rowEnterExitEffect())
            .swipeAction({ end: this.rowActions(row.taskId), edgeEffect: SwipeEdgeEffect.None })
            .onTouch((event: TouchEvent): void => { this.releaseUnmovedLift(event); })
          }, (row: TaskRowModel): string => row.taskId)
            .onMove(this.busy ? undefined : (from: number, to: number): void => { this.reorder(from, to); }, this.dragEvents())
        }
        if (this.loadError === null && this.offPlanTasks().length > 0) {
          ListItem() {
            Column() {
              OffPlanGroup({
                tasks: this.offPlanTasks(),
                allowResume: true,
                busy: this.busy,
                groupId: 'today-off-plan-toggle',
                onOpenTask: (taskId: string): void => { this.open(taskId); },
                onResumeTask: (taskId: string): void => { this.resumePausedTask(taskId); },
              })
            }.width('100%').padding({ left: TAB_GUTTER, right: TAB_GUTTER })
          }.transition(rowEnterExitEffect())
        }
        // 独立于日课/空态分支：仅有自由选品的日子也显示小结（润玉轻卡）。
        if (this.loadError === null && this.view !== null && this.view.freeDays.length > 0) {
          ListItem() {
            Column({ space: SPACE_S }) {
              Text('今天的自由选品').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
              ForEach(this.view.freeDays, (line: FreeDayLine, index: number): void => {
                Column({ space: SPACE_XS }) {
                  Flex({
                    direction: stackedAt(this.textScale.fontScale) ? FlexDirection.Column : FlexDirection.Row,
                    alignItems: ItemAlign.Start,
                    justifyContent: FlexAlign.SpaceBetween,
                    space: { main: LengthMetrics.vp(SPACE_S) },
                  }) {
                    Text(freeSummaryRows(line).scriptureTitle)
                      .fontFamily(this.fonts.name).fontSize(FS_NAME).fontColor($r('app.color.text'))
                      .maxLines(stackedAt(this.textScale.fontScale) ? 3 : 2)
                      .textOverflow({ overflow: TextOverflow.Ellipsis })
                      .layoutWeight(stackedAt(this.textScale.fontScale) ? 0 : 1)
                      .width(stackedAt(this.textScale.fontScale) ? '100%' : undefined)
                    Row({ space: SPACE_XS }) {
                      Text(freeSummaryRows(line).countText)
                        .fontSize(FS_BODY).fontWeight(FontWeight.Medium).fontColor($r('app.color.text'))
                        .maxLines(1)
                      Icon({ path: ICON_CHEVRON, iconSize: 15, color: $r('app.color.muted') }).flexShrink(0)
                    }
                    .alignItems(VerticalAlign.Center)
                    .padding({ top: stackedAt(this.textScale.fontScale) ? 0 : 2 })
                    .flexShrink(0)
                  }
                  .width('100%')
                  if (freeSummaryRows(line).detail !== '') {
                    Text(freeSummaryRows(line).detail)
                      .fontSize(FS_NOTE).fontColor($r('app.color.muted'))
                      .maxLines(stackedAt(this.textScale.fontScale) ? undefined : 2)
                      .textOverflow({ overflow: TextOverflow.Ellipsis })
                      .width('100%')
                  }
                }
                .id(`today-free-${index}`)
                .width('100%')
                .constraintSize({ minHeight: TODAY_CARD_MIN_HEIGHT })
                .justifyContent(FlexAlign.Center)
                .alignItems(HorizontalAlign.Start)
                .padding({ left: 14, right: 14, top: 12, bottom: 12 })
                .borderRadius(RADIUS_CARD)
                .border({ width: 1, color: $r('app.color.card_border'), radius: RADIUS_CARD })
                .attributeModifier(cardRestFeedback)
                .accessibilityGroup(true).accessibilityText(freeSummaryLine(line))
                .onClick((): void => { this.openFree(line.scriptureId); })
              }, (line: FreeDayLine): string => freeSummaryLine(line) + line.scriptureId)
            }.width('100%').alignItems(HorizontalAlign.Start)
              .padding({ left: TAB_GUTTER, right: TAB_GUTTER, top: SPACE_M })
              .onAreaChange((oldArea: Area, newArea: Area): void => {
                this.freeSectionHeight = Number(newArea.height);
                this.updateFog();
              })
          }.transition(rowEnterExitEffect())
        }
        if (this.loadError === null && this.view !== null && this.view.note !== undefined && this.view.note !== null) {
          ListItem() {
            Column() {
              DailyNoteStrip({
                content: this.view.note,
                stripId: 'today-daily-note',
                busy: this.busy,
                onOpen: (): void => { this.openNote(); },
              })
            }.width('100%').padding({ left: TAB_GUTTER, right: TAB_GUTTER, top: SPACE_S })
          }.transition(rowEnterExitEffect())
        }
        ListItem() {
          Column().width('100%')
            .height(Math.max(0, tabBarHeight(TABBAR_HEIGHT, FS_META, this.textScale.fontScale) + this.safeArea.bottom + SPACE_L - SPACE_S))
            .accessibilityLevel('no')
        }
      }
      .id('today-list')
      .width('100%')
      .height('100%')
      .backgroundColor($r('app.color.paper'))
      .clipContent(ContentClipMode.BOUNDARY)
      .scrollBar(BarState.Off)
      .edgeEffect(EdgeEffect.Spring, { alwaysEnabled: true })
      .onDidScroll((): void => this.updateFog())
      .onScrollIndex((start: number): void => {
        this.firstVisibleIndex = start;
        this.updateFog();
      })
      .onAreaChange((oldArea: Area, newArea: Area): void => {
        this.listViewportHeight = Number(newArea.height);
        this.updateFog();
      })
      .onTouch((event: TouchEvent): void => {
        if (event.type === TouchType.Down) this.menuShown = false;
      })

      // 顶部渐进羽化雾 + 无框双行页头（静止清透，滚动起雾；顶雾从状态栏最顶像素起覆盖）。
      Stack({ alignContent: Alignment.Top }) {
        Column() {
          EdgeFog({ edge: 'TOP', active: this.topFog })
        }
        .width('100%')
        .height(this.headerHeight + FOG_TAIL)
        .hitTestBehavior(HitTestMode.None)

        Column() {
          this.pageHead()
          if (this.systemRestoreNotice !== null) {
            Row({ space: SPACE_S }) {
              Text(this.systemRestoreNotice).id('today-system-restore-notice')
                .fontSize(FS_NOTE).fontColor($r('app.color.muted')).layoutWeight(1)
              Button('关闭').id('today-system-restore-dismiss')
                .fontSize(FS_NOTE)
                .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_NOTE }).fontColor($r('app.color.ink')).backgroundColor(Color.Transparent)
                .constraintSize({ minWidth: MIN_TOUCH, minHeight: MIN_TOUCH })
                .enabled(!this.dismissingNotice).onClick((): void => { this.dismissSystemRestoreNotice(); })
            }.width('100%').alignItems(VerticalAlign.Top)
              .padding({ left: TAB_GUTTER, right: TAB_GUTTER, bottom: 10 })
              .transition(expandEffect())
          }
        }
        .width('100%')
        .padding({ top: this.safeArea.top })
        .onAreaChange((oldArea: Area, newArea: Area): void => {
          const next = Number(newArea.height);
          if (next > 0 && Math.abs(next - this.headerHeight) > 0.5) this.headerHeight = next;
        })
      }
      .width('100%')

      // 底部渐进羽化雾：内容压在透明底栏下方时自然起雾，滚到底退散；底雾直抵底部手势条最底像素。
      Column() {
        EdgeFog({ edge: 'BOTTOM', active: this.bottomFog })
      }
      .width('100%')
      .height(tabBarHeight(TABBAR_HEIGHT, FS_META, this.textScale.fontScale) + this.safeArea.bottom + FOG_TAIL)
      .position({ left: 0, bottom: 0 })
      .hitTestBehavior(HitTestMode.None)

      // 按目标记录后的撤销条：浮在底栏上方，不占列表高度、不打断记数圈动画；两侧留白不拦截列表点击。
      if (this.undoNotice !== null) {
        Column() {
          QuickUndoBar({ undo: this.undoNotice, onUndo: (): void => { this.undoQuickRecord(); } })
        }
        .width('100%')
        .alignItems(HorizontalAlign.Center)
        .padding({ left: TAB_GUTTER, right: TAB_GUTTER })
        .position({ left: 0, bottom: tabBarHeight(TABBAR_HEIGHT, FS_META, this.textScale.fontScale) + this.safeArea.bottom + SPACE_S })
        .hitTestBehavior(HitTestMode.Transparent)
        .transition(appearEffect())
      }
    }
    .width('100%')
    .height('100%')
    .expandSafeArea([SafeAreaType.KEYBOARD])
    .backgroundColor($r('app.color.paper'))
    .onClick((): void => this.listScroller.closeAllSwipeActions())
  }

  build() {
    DaySheetHost({
      request: this.sheetRequest,
      stack: this.stack,
      today: this.view === null ? '' : this.view.date,
      onSaved: (taskId: string | null): void => { this.saved(taskId); },
      onBusyChange: (busy: boolean): void => { this.busy = busy; },
    }) {
      this.pageContent()
    }
  }
}
