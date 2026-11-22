import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { CHROME_MAX_FONT_SCALE, stackedAt } from '../../presentation/TextScale';
import type { common } from '@kit.AbilityKit';
import type { DayTask, DayView, FreeDayLine } from '../../application/DayQueryService';
import { defaultArchiveDate } from '../../domain/TaskRules';
import { appServices, appSignals, AppSignals } from '../../infrastructure/AppServices';
import { motionReduced, saveVibration } from '../../infrastructure/Feedback';
import { clockReading } from '../../infrastructure/SystemClock';
import { lunarDayOf } from '../../infrastructure/LunarCalendar';
import { withLunar } from '../../presentation/LunarText';
import type { LunarLines } from '../../presentation/LunarText';
import { gripSideAdapter } from '../../infrastructure/GripSideAdapter';
import { errorMessage } from '../../presentation/Errors';
import { freeSummaryLine, freeSummaryRows } from '../../presentation/FreePanel';
import { archiveConfirm } from '../../presentation/TaskEditForm';
import { rowSetChanged } from '../../presentation/RowSetChanged';
import { moveItem, todayReorder } from '../../presentation/TaskManage';
import { taskRow, TaskRowModel, TextPart, todayHeader, TodayHeader, TodayRead, TodayReadPort } from '../../presentation/TodayView';
import { Icon, ICON_CHEVRON, ICON_PLUS, ICON_SETTINGS } from '../Icon';
import {
  FS_BODY, FS_NOTE, FS_SECTION, FS_TITLE, FS_VALUE, GUTTER, MIN_TOUCH, RADIUS_PILL, ROW_ENTER_EXIT_MS,
  ROW_SETTLE_MS, SPACE_L, SPACE_M, SPACE_S, SPACE_XS, WIDE_BUTTON_HEIGHT
} from '../Theme';
import { appearEffect, expandAnimation, expandEffect, rowEnterExitEffect } from '../Motion';
import { LotusMark } from './LotusMark';
import { DaySheetHost, SheetRequest } from '../record/DaySheetHost';
import { TaskRow } from './TaskRow';
import type { TaskEditParam } from '../task/TaskEditPage';
import { openBackupRestore } from '../settings/BackupFlow';
import { LIFTED_CARD, LoadFailure, OutlineWideButton, RESTING_ITEM, SegmentLine } from '../form/FormParts';
import { pressFeedback } from '../PressFeedback';

interface RowHeight {
  taskId: string;
  height: number;
}

/** 滑动菜单的高度与序号由当前状态传入，避免 Builder 首次捕获排序前的值。 */
@ComponentV2
struct TodaySwipeActions {
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Param index: number = 0;
  @Param rowHeight: number = MIN_TOUCH;
  @Param busy: boolean = false;
  @Event onEdit: () => void = (): void => {};
  @Event onArchive: () => void = (): void => {};

  build() {
    Row() {
      Button('编辑', { type: ButtonType.Normal }).id(`today-swipe-edit-${this.index}`)
        .width(stackedAt(this.textScale.fontScale) ? 96 : 72).height(this.rowHeight).borderRadius(0).fontSize(FS_BODY)
        .maxFontScale(CHROME_MAX_FONT_SCALE)
        .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
        .fontColor($r('app.color.text')).backgroundColor($r('app.color.surface'))
        .enabled(!this.busy).onClick((): void => this.onEdit())
      Button('归档', { type: ButtonType.Normal }).id(`today-swipe-archive-${this.index}`)
        .width(stackedAt(this.textScale.fontScale) ? 96 : 72).height(this.rowHeight).borderRadius(0).fontSize(FS_BODY)
        .maxFontScale(CHROME_MAX_FONT_SCALE)
        .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
        .fontColor($r('app.color.on_ink')).backgroundColor($r('app.color.ink_fill'))
        .enabled(!this.busy).onClick((): void => this.onArchive())
    // 菜单绘制在内容上方；不加负边距，确保收起后完整退到屏外。
    }.height(this.rowHeight)
  }
}

/**
 * 今日页：页头（标题、日期、日界提示，右上角“＋”与设置）、概览与莲花、记数台账。
 * 保存成功后重读当天视图，刚保存的那一行的记数圈依次填实并轻微震动。
 * 记录请求固定打开时的日课与日期；宿主中的面板不随前台跨日重读改变写入日期。
 */
@ComponentV2
export struct TodayPage {
  @Local fonts: FontSignal = fontSignal;
  @Param stack: NavPathStack = new NavPathStack();
  @Param createRoute: string = '';
  @Param active: boolean = true;
  @Local signals: AppSignals = appSignals;
  private widgetLaunchesHandled: number = 0;
  @Local view: DayView | null = null;
  @Local header: TodayHeader | null = null;
  @Local dateLines: LunarLines | null = null; // 农历与斋日开关关掉时为 null
  @Local rows: TaskRowModel[] = [];
  @Local loadError: string | null = null;
  @Local busy: boolean = false;
  @Local restoreFailure: string | null = null;
  @Local systemRestoreNotice: string | null = null;
  @Local dismissingNotice: boolean = false;
  @Local animateTaskId: string = '';
  @Local menuShown: boolean = false;
  @Local sheetRequest: SheetRequest | null = null;
  @Local draggingId: string = '';
  @Local rowHeights: RowHeight[] = [];
  // 长按拿起后原地松手不会触发 onDragStart／onDrop／onMove（2026-11-16 真机实测），由抬手收回拿起状态。
  private dragStarted: boolean = false;
  private listScroller: ListScroller = new ListScroller();
  private requestId: number = 0;
  private reader: TodayRead = new TodayRead();
  private scrollToken: number | null = null;
  private noticeRead: number = 0;

  private rowIndex(taskId: string): number {
    return this.rows.findIndex((row: TaskRowModel): boolean => row.taskId === taskId);
  }

  private currentRow(taskId: string): TaskRowModel {
    return this.rows[this.rowIndex(taskId)];
  }

  private rowHeight(taskId: string): number {
    const measured = this.rowHeights.find((row: RowHeight): boolean => row.taskId === taskId);
    return measured === undefined ? MIN_TOUCH : measured.height;
  }

  private measureRow(taskId: string, height: number): void {
    if (this.rowHeight(taskId) === height) return;
    const measured: RowHeight = { taskId: taskId, height: height };
    this.rowHeights = this.rowHeights.filter((row: RowHeight): boolean => row.taskId !== taskId)
      .concat([measured]);
  }

  private async reorder(from: number, to: number): Promise<void> {
    this.dragStarted = false;
    this.draggingId = '';
    if (this.busy) return;
    const order = moveItem(this.rows.map((row: TaskRowModel): string => row.taskId), from, to);
    const rows = this.rows;
    // 只移动原有对象，保留 ForEach 的落位动画；业务动作另按 id 查当天任务。
    this.rows = order.map((id: string): TaskRowModel => rows.find((row: TaskRowModel): boolean => row.taskId === id) as TaskRowModel);
    this.busy = true;
    try {
      const services = await appServices();
      const tasks = await services.tasks.listTasks();
      const today = await services.settings.today();
      await services.tasks.reorderTasks(todayReorder(tasks, order, today));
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

  private releaseScroll(): void {
    if (this.scrollToken === null) return;
    gripSideAdapter.release(this.scrollToken);
    this.scrollToken = null;
  }

  aboutToDisappear(): void {
    this.releaseScroll();
  }

  aboutToAppear(): void {
    this.reload();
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
    if (!this.active) this.releaseScroll();
    if (this.active) this.reload();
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
      const rows = view.tasks.map((task: DayTask): TaskRowModel => taskRow(task));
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

  private async recordTarget(task: DayTask, date: string): Promise<void> {
    this.busy = true;
    try {
      await (await appServices()).recordTarget(task, date);
      await this.saved(task.taskId);
    } catch (error) {
      this.toast(errorMessage(error as Error, 'RECORD'));
    } finally {
      this.busy = false;
    }
  }

  private openSheet(task: DayTask, date: string): void {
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
    this.busy = true;
    const request: SheetRequest = {
      id: ++this.requestId, kind: 'FREE', date: view.date, task: null, scriptureId: scriptureId,
      dayScriptureIds: view.freeDays.map((line: FreeDayLine): string => line.scriptureId),
    };
    this.sheetRequest = request;
  }

  private createTask(): void {
    this.listScroller.closeAllSwipeActions();
    this.menuShown = false;
    // 第二个参数是传给目的页的参数（类型 Object），新建页不需要，传空字符串。
    this.stack.pushPathByName(this.createRoute, '', (info: PopInfo): void => {
      this.reload();
    });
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
    this.listScroller.closeAllSwipeActions();
    const param: TaskEditParam = { taskId: taskId, expandMore: false };
    this.stack.pushPathByName('task-edit', param, (info: PopInfo): void => {
      this.reload();
    });
  }

  private openMemorials(): void {
    if (this.view === null) return;
    this.stack.pushPathByName('memorials', this.view.date);
  }

  private manageTasks(): void {
    this.listScroller.closeAllSwipeActions();
    this.stack.pushPathByName('task-manage', '', (info: PopInfo): void => {
      this.reload();
    });
  }

  private async requestArchive(taskId: string): Promise<void> {
    if (this.busy) return;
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
    }
    .alignItems(HorizontalAlign.Start)
    .padding({ top: 6, bottom: 6 })
  }

  @Builder
  pageHead(): void {
    Row() {
      Column({ space: SPACE_XS }) {
        Text(this.header === null ? '今日日课' : this.header.title)
          .fontFamily(this.fonts.title).fontSize(FS_TITLE).fontColor($r('app.color.text'))
          .maxFontScale(CHROME_MAX_FONT_SCALE)
          .maxLines(1).minFontSize(FS_SECTION).maxFontSize(FS_TITLE)
          .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)
        if (this.header !== null) {
          if (this.dateLines !== null) {
            // 农历一段用主色，提示可点进纪念日列表（2026-11-22 用户选定，不用箭头：大字号下箭头会挤断日期）
            Column() {
              if (stackedAt(textScaleSignal.fontScale)) {
                SegmentLine({ segments: this.dateLines.segments, fontSize: FS_BODY, fontColor: $r('app.color.muted'),
                  lastColor: $r('app.color.ink') })
              } else {
                Text() {
                  Span(this.dateLines.line.slice(0, this.dateLines.line.length - this.dateLines.lunar.length))
                  Span(this.dateLines.lunar).fontColor($r('app.color.ink'))
                }.fontSize(FS_BODY).fontColor($r('app.color.muted'))
              }
              if (this.dateLines.marks !== null) {
                Text(this.dateLines.marks).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
              }
            }
            .id('today-lunar')
            .width(stackedAt(textScaleSignal.fontScale) ? 'calc(100% + 20vp)' : 'auto')
            .alignItems(HorizontalAlign.Start)
            // 按压底色四周留白，再用负外边距抵消，字的位置不动（同设置页链接行的 10vp 外扩）
            .padding({ left: 10, right: 10, top: 4, bottom: 4 })
            .margin({ left: -10, right: -10, top: -4, bottom: -4 })
            // 日期行只有一两行字高，上下外扩到最小可点高度，不改排版
            .responseRegion([{ x: 0, y: -14, width: '100%', height: MIN_TOUCH }, { x: 0, y: 0, width: '100%', height: '100%' }])
            .attributeModifier(pressFeedback)
            .accessibilityGroup(true).accessibilityText(this.dateLines.spoken)
            .accessibilityDescription('打开佛菩萨纪念日')
            .onClick((): void => { this.openMemorials(); })
          } else {
            Text(this.header.dateText).fontSize(FS_BODY).fontColor($r('app.color.muted'))
          }
          if (this.header.hint !== null) {
            Text(this.header.hint).fontSize(FS_NOTE).fontColor($r('app.color.muted')).transition(appearEffect())
          }
        }
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
      Button({ type: ButtonType.Circle }) {
        Icon({ fixed: true, path: ICON_PLUS })
      }
      .id('today-add')
      .width(MIN_TOUCH)
      .flexShrink(0)
      .height(MIN_TOUCH)
      .margin({ top: -6 })
      .backgroundColor(Color.Transparent)
      .accessibilityText('新建')
      .enabled(!this.busy)
      .onClick((): void => {
        this.listScroller.closeAllSwipeActions();
        this.menuShown = true;
      })
      .bindMenu(this.menuShown, this.addMenu(), {
        backgroundColor: $r('app.color.surface'),
        backgroundBlurStyle: BlurStyle.NONE,
        onDisappear: (): void => {
          this.menuShown = false;
        },
      })
      Button({ type: ButtonType.Circle }) {
        Icon({ fixed: true, path: ICON_SETTINGS })
      }
      .id('today-settings').width(MIN_TOUCH).height(MIN_TOUCH)
      .flexShrink(0)
      // 齿轮的齿尖离图标格右边约 2vp，多外移 2vp，与返回箭头离屏幕边的距离一致。
      .margin({ top: -6, right: -14 }).backgroundColor(Color.Transparent)
      .accessibilityText('设置')
      .enabled(!this.busy)
      .onClick((): void => {
        this.listScroller.closeAllSwipeActions();
        this.stack.pushPathByName('settings', '', (info: PopInfo): void => { this.reload(); });
      })
    }
    .width('100%')
    .alignItems(VerticalAlign.Top)
    .padding({ left: GUTTER, right: GUTTER, top: 12, bottom: 12 })
    .backgroundColor($r('app.color.paper'))
  }

  @Builder
  emptyToday(): void {
    Column() {
      LotusMark({ state: 'EMPTY', label: '还没有日课', markSize: 64, brandSeam: true })
      Text('从一项日课开始')
        .fontFamily(this.fonts.title).fontSize(FS_SECTION).fontColor($r('app.color.text'))
        .margin({ top: SPACE_L, bottom: SPACE_M })
      Text('把每天要做的功课建成日课，比如念佛三千声、大悲咒七遍。做完回来记下实际数量，念迹替你累计。')
        .fontSize(FS_VALUE).lineHeight(FS_VALUE * 1.7).fontColor($r('app.color.text'))
        .margin({ bottom: SPACE_L })
      Button('新建日课')
        .id('today-create-first')
        .width('100%')
        .height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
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
    .padding({ top: 72 })
  }

  @Builder
  pageContent(): void {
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
          .padding({ left: GUTTER, right: GUTTER, bottom: 10 })
          .backgroundColor($r('app.color.paper'))
          .transition(expandEffect())
      }
      if (this.header !== null && this.header.lotus !== null && this.header.summaryLine !== null) {
        Row({ space: SPACE_S }) {
          LotusMark({ state: this.header.lotus, label: this.header.lotusLabel ?? '' })
          if (stackedAt(textScaleSignal.fontScale)) {
            SegmentLine({ styledSegments: this.header.summarySegments, fontSize: FS_BODY,
              fontColor: $r('app.color.text') }).layoutWeight(1)
          } else {
            Row() {
              ForEach(this.header.summaryParts, (part: TextPart): void => {
                Text(part.text)
                  .fontSize(FS_BODY)
                  .fontColor($r('app.color.text'))
                  .fontWeight(part.strong ? FontWeight.Medium : FontWeight.Normal)
              }, (part: TextPart, index: number): string => `${index}-${part.text}`)
            }
            .accessibilityGroup(true)
            .accessibilityText(this.header.summaryLine)
          }
        }
        .width('100%')
        .padding({ left: GUTTER, right: GUTTER, top: SPACE_S, bottom: 14 })
        .backgroundColor($r('app.color.paper'))
      }
      // 页头与概览固定，只让台账及其空态、错误提示占用剩余空间滚动。
      List({ scroller: this.listScroller }) {
          if (this.loadError !== null) {
            ListItem() {
              Column() {
                LoadFailure({ message: this.loadError, onRetry: (): void => { this.reload(); } })
              }.width('100%').padding({ left: GUTTER, right: GUTTER })
            }
          } else if (this.view !== null && this.view.tasks.length === 0) {
            ListItem() {
              Column() { this.emptyToday() }.width('100%').padding({ left: GUTTER, right: GUTTER })
            }.transition(rowEnterExitEffect())
          } else {
              ForEach(this.rows, (row: TaskRowModel): void => {
                ListItem() {
                  // 外层承接页面留白，提起框保持原宽度；内层保留 10vp，避免被 modifier 的 padding 覆盖。
                  Column() {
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
                          .border({ width: { top: this.rowIndex(row.taskId) === 0 && this.draggingId !== row.taskId ? 1 : 0 }, color: $r('app.color.rule') })
                          .onAreaChange((oldArea: Area, newArea: Area): void => {
                            this.measureRow(row.taskId, Number(newArea.height));
                          })
                      }.width('100%').padding({ left: 10, right: 10 })
                    }.width('100%')
                      .attributeModifier(this.draggingId === row.taskId ? LIFTED_CARD : RESTING_ITEM)
                  }.width('100%').padding({ left: GUTTER - 10, right: GUTTER - 10 })
                }
                .transition(rowEnterExitEffect())
                .swipeAction({ end: this.rowActions(row.taskId), edgeEffect: SwipeEdgeEffect.None })
                .onTouch((event: TouchEvent): void => { this.releaseUnmovedLift(event); })
              }, (row: TaskRowModel): string => row.taskId)
                .onMove(this.busy ? undefined : (from: number, to: number): void => { this.reorder(from, to); }, this.dragEvents())
          }
          // 独立于日课/空态分支：仅有自由选品的日子也显示小结。
          if (this.loadError === null && this.view !== null && this.view.freeDays.length > 0) {
            ListItem() {
            Column({ space: SPACE_S }) {
              Text('今天的自由选品').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
              ForEach(this.view.freeDays, (line: FreeDayLine, index: number): void => {
                // 分隔线独立于圆角按压底色，边界与日课行同在 GUTTER。
                Column() {
                  Row({ space: SPACE_S }) {
                    Column({ space: SPACE_XS }) {
                      Text(freeSummaryRows(line).title).fontSize(FS_BODY).fontColor($r('app.color.text'))
                      Text(freeSummaryRows(line).detail).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
                    }.layoutWeight(1).alignItems(HorizontalAlign.Start)
                    Icon({ path: ICON_CHEVRON, iconSize: 20, color: $r('app.color.muted') }).flexShrink(0)
                  }.id(`today-free-${index}`)
                    // 与日课行相同：按下底色左右各外扩 10vp，文字不贴底色边缘；分隔线仍在 GUTTER。
                    .width('calc(100% + 20vp)').margin({ left: -10, right: -10 }).constraintSize({ minHeight: MIN_TOUCH })
                    .padding({ left: 10, right: 10, top: 12, bottom: 12 })
                    .accessibilityGroup(true).accessibilityText(freeSummaryLine(line))
                    .onClick((): void => { this.openFree(line.scriptureId); })
                    .attributeModifier(pressFeedback)
                }.width('100%')
                  .border({ width: { top: index === 0 ? 1 : 0, bottom: 1 }, color: $r('app.color.rule') })
              }, (line: FreeDayLine): string => freeSummaryLine(line) + line.scriptureId)
            }.width('100%').alignItems(HorizontalAlign.Start)
              .padding({ left: GUTTER, right: GUTTER, top: 24 })
            }.transition(rowEnterExitEffect())
          }
      }
      .id('today-list').width('100%')
      .layoutWeight(1)
      // 侧滑菜单以 ListItem 右缘定位；横向留白归内容，列表只在屏幕边缘裁剪。
      .padding({ bottom: 24 })
      .clipContent(ContentClipMode.BOUNDARY)
      .scrollBar(BarState.Off)
      .onScrollStart((): void => {
        if (this.scrollToken === null) this.scrollToken = gripSideAdapter.hold();
      })
      .onScrollStop((): void => this.releaseScroll())
      .onTouch((event: TouchEvent): void => {
        if (event.type === TouchType.Down) this.menuShown = false;
      })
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
