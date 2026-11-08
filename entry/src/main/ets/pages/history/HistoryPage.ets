import { DayTask, DayView, FreeDayLine } from '../../application/DayQueryService';
import { appServices, appSignals, AppSignals } from '../../infrastructure/AppServices';
import { FrameCallback } from '@kit.ArkUI';
import { motionReduced, saveVibration } from '../../infrastructure/Feedback';
import { tabBarGlass } from '../../infrastructure/TabBarGlass';
import { barStates } from '../../presentation/BarStates';
import { errorMessage } from '../../presentation/Errors';
import { freeSummaryLine } from '../../presentation/FreePanel';
import {
  dayTitle, historyBody, historyRow, historyTasks, HistoryRead, HistoryReadPort, HistoryRowModel, maxNavigableDate, shiftMonth, shiftWeek, weekRange, weekStrip
} from '../../presentation/HistoryView';
import { daySummary } from '../../presentation/TodayView';
import { LoadFailure, OutlineWideButton } from '../form/FormParts';
import { pillPressFeedback, PressFeedback, pressFeedback } from '../PressFeedback';
import { Icon, ICON_BACK, ICON_CHEVRON, ICON_COLLAPSE, ICON_EXPAND } from '../Icon';
import { DaySheetHost, SheetRequest } from '../record/DaySheetHost';
import { BAR_GLASS_MS, FONT_KAI, FS_BODY, FS_NOTE, FS_SECTION, FS_TITLE, GUTTER, MIN_TOUCH, TABBAR_HEIGHT } from '../Theme';
import { HistoryRow } from './HistoryRow';
import { DateStrip } from './DateStrip';

const circlePressFeedback: PressFeedback = new PressFeedback(MIN_TOUCH / 2);

/** 数据替换后等布局落定，再读取滚动器的真实边界。 */
class HistoryBarsFrame extends FrameCallback {
  private refresh: () => void;

  constructor(refresh: () => void) {
    super();
    this.refresh = refresh;
  }

  onIdle(timeLeftInNano: number): void { this.refresh(); }
}

/** 历史只负责选择日期与展示投影；三种记录仍由共用宿主走规范用例。 */
@ComponentV2
export struct HistoryPage {
  @Param stack: NavPathStack = new NavPathStack();
  @Param active: boolean = false;
  @Local signals: AppSignals = appSignals;
  @Local selected: string = '';
  @Local today: string = '';
  @Local expanded: boolean = false;
  @Local recordedDates: string[] = [];
  @Local view: DayView | null = null;
  @Local tasks: DayTask[] = [];
  @Local rows: HistoryRowModel[] = [];
  @Local loading: boolean = true;
  @Local loadError: string | null = null;
  @Local busy: boolean = false;
  @Local sheetRequest: SheetRequest | null = null;
  @Local headerHeight: number = 0;
  @Local headerGlass: boolean = false;
  private scroller: Scroller = new Scroller();
  private reader: HistoryRead = new HistoryRead();
  private requestId: number = 0;

  aboutToAppear(): void {
    this.reload();
  }

  @Monitor('signals.foregrounds', 'signals.dataVersion')
  onForeground(): void {
    this.reload();
  }

  @Monitor('active')
  onActive(): void {
    if (this.active) {
      this.updateBars();
      this.refreshBarsAfterLayout();
      this.reload();
    }
  }

  private updateBars(): void {
    const state = barStates(this.scroller.currentOffset().yOffset, this.scroller.isAtEnd());
    this.headerGlass = state.headerGlass;
    // 隐藏标签页的数据刷新不能覆盖当前页上报的标签栏外观。
    if (this.active) tabBarGlass.glass = state.tabGlass;
  }

  private refreshBarsAfterLayout(): void {
    this.getUIContext().postFrameCallback(new HistoryBarsFrame((): void => this.updateBars()));
  }

  private async reload(): Promise<void> {
    const selected = this.selected;
    this.loading = true;
    this.loadError = null;
    try {
      const result = await this.reader.read(selected, this.expanded, async (): Promise<HistoryReadPort> => {
        const services = await appServices();
        const port: HistoryReadPort = {
          today: (): Promise<string> => services.settings.today(),
          recordedDates: (from: string, to: string): Promise<string[]> => services.days.recordedDates(from, to),
          dayView: (date: string): Promise<DayView> => services.days.dayView(date),
        };
        return port;
      });
      // 编号挡住同日旧刷新，日期核对挡住选日后仍在队列里的旧结果。
      if (result === null || selected !== this.selected) return;
      this.selected = result.date;
      this.today = result.today;
      this.recordedDates = result.recordedDates;
      this.view = result.view;
      this.tasks = historyTasks(result.view, result.today);
      this.rows = this.tasks.map((task: DayTask): HistoryRowModel => historyRow(task));
      this.loading = false;
      this.refreshBarsAfterLayout();
    } catch (error) {
      if (selected !== this.selected) return;
      this.loadError = errorMessage(error as Error, 'LOAD');
      this.loading = false;
      this.refreshBarsAfterLayout();
    }
  }

  private select(date: string): void {
    if (this.busy) return;
    this.selected = date;
    this.expanded = false;
    this.reload();
  }

  private nextEnabled(): boolean {
    if (this.selected === '' || this.today === '' || this.busy) return false;
    const max = maxNavigableDate(this.today, this.recordedDates);
    return this.expanded ? this.selected.slice(0, 7) < max.slice(0, 7)
      : weekRange(this.selected).from < weekRange(max).from;
  }

  private shift(steps: number): void {
    if (this.selected === '' || this.today === '' || this.busy) return;
    if (steps > 0 && !this.nextEnabled()) return;
    // 导航保留当前模式；只有点击具体日期才收起整月。
    this.selected = this.expanded ? shiftMonth(this.selected, steps, this.today, this.recordedDates)
      : shiftWeek(this.selected, steps, this.today, this.recordedDates);
    this.reload();
  }

  private openTask(index: number): void {
    const view = this.view;
    if (view === null || view.date !== this.selected || this.loading || this.busy || this.loadError !== null) return;
    const task = this.tasks[index];
    if (view.date > this.today && task.actual === null) return;
    const request: SheetRequest = {
      id: ++this.requestId, kind: 'TASK', date: view.date, task: task, scriptureId: null,
      dayScriptureIds: view.freeDays.map((line: FreeDayLine): string => line.scriptureId),
    };
    this.busy = true;
    this.sheetRequest = request;
  }

  private openFree(scriptureId: string | null): void {
    const view = this.view;
    if (view === null || view.date !== this.selected || this.loading || this.busy || this.loadError !== null) return;
    if (view.date > this.today && (scriptureId === null || !view.freeDays.some((line: FreeDayLine): boolean => line.scriptureId === scriptureId))) return;
    const request: SheetRequest = {
      id: ++this.requestId, kind: 'FREE', date: view.date, task: null, scriptureId: scriptureId,
      dayScriptureIds: view.freeDays.map((line: FreeDayLine): string => line.scriptureId),
    };
    this.busy = true;
    this.sheetRequest = request;
  }

  @Builder
  pageHead(): void {
    Row() {
      Text('历史').fontFamily(FONT_KAI).fontSize(FS_TITLE).fontColor($r('app.color.text')).layoutWeight(1)
        .maxLines(1).minFontSize(FS_SECTION).maxFontSize(FS_TITLE)
        .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)
      Button({ type: ButtonType.Circle }) { Icon({ path: ICON_BACK }) }
        .id(this.expanded ? 'history-prev-month' : 'history-prev-week').width(MIN_TOUCH).height(MIN_TOUCH)
        .stateEffect(false).attributeModifier(circlePressFeedback)
        .enabled(this.selected !== '' && this.today !== '' && !this.busy)
        .accessibilityText(this.expanded ? '上一月' : '上一周').onClick((): void => this.shift(-1))
      Button({ type: ButtonType.Capsule }) {
        Row({ space: 4 }) {
          Text(this.selected === '' ? '月份' : weekStrip(this.selected, this.today, this.recordedDates).monthTitle)
            .id('history-month-title').fontSize(FS_BODY).fontColor($r('app.color.text')).flexShrink(1)
            .maxLines(1).minFontSize(FS_NOTE).maxFontSize(FS_BODY)
            .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)
          Icon({ path: this.expanded ? ICON_COLLAPSE : ICON_EXPAND, iconSize: 18 })
        }
      }
      .id('history-month').constraintSize({ minHeight: MIN_TOUCH }).flexShrink(1)
      .padding({ left: 12, right: 12 }).stateEffect(false).attributeModifier(pillPressFeedback)
      .accessibilityText(this.expanded ? '收起整月' : '展开整月')
      .enabled(this.selected !== '' && !this.busy)
      .onClick((): void => { this.expanded = !this.expanded; this.reload(); })
      Button({ type: ButtonType.Circle }) { Icon({ path: ICON_CHEVRON }) }
        .id(this.expanded ? 'history-next-month' : 'history-next-week').width(MIN_TOUCH).height(MIN_TOUCH)
        .stateEffect(false).attributeModifier(circlePressFeedback)
        .enabled(this.nextEnabled()).opacity(this.nextEnabled() ? 1 : 0.35)
        .accessibilityText(this.expanded ? '下一月' : '下一周').onClick((): void => this.shift(1))
    }
    .width('100%').padding({ left: GUTTER, right: GUTTER, top: 12, bottom: 12 })
  }

  @Builder
  dayContent(): void {
    if (this.view !== null) {
      Text(dayTitle(this.view.date, this.today)).fontFamily(FONT_KAI).fontSize(FS_SECTION)
        .id('history-day-title').fontColor($r('app.color.text')).margin({ top: 18, bottom: 8 })
      if (daySummary(this.view).line !== null) {
        Text(daySummary(this.view).line ?? '').fontSize(FS_BODY).fontColor($r('app.color.muted')).margin({ bottom: 14 })
      }
      if (this.tasks.length === 0) {
        Text('这一天还没有日课。').fontSize(FS_BODY).fontColor($r('app.color.muted')).margin({ top: 12, bottom: 12 })
      } else {
        Column() {
          ForEach(this.rows, (row: HistoryRowModel, index: number): void => {
            HistoryRow({
              row: this.rows[index], rowId: `history-row-${index}`,
              onOpen: (): void => this.openTask(index),
            })
          }, (row: HistoryRowModel): string => row.taskId)
        }.width('100%').border({ width: { top: 1 }, color: $r('app.color.rule') })
      }
      // 自由选品不依赖日课列表，只有自由选品的旧日子仍能查看与更正。
      Column({ space: 8 }) {
        Text('这一天的自由选品').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        ForEach(this.view.freeDays, (line: FreeDayLine, index: number): void => {
          Text(freeSummaryLine(line)).id(`history-free-${index}`).fontSize(FS_BODY).fontColor($r('app.color.text'))
            .width('calc(100% + 20vp)').margin({ left: -10, right: -10 })
            .constraintSize({ minHeight: MIN_TOUCH }).padding({ left: 10, right: 10, top: 10, bottom: 10 })
            .accessibilityText(freeSummaryLine(line)).onClick((): void => this.openFree(line.scriptureId))
            .attributeModifier(pressFeedback)
        }, (line: FreeDayLine): string => freeSummaryLine(line) + line.scriptureId)
        if (this.view.date <= this.today) {
          OutlineWideButton({
            label: '＋ 补记自由选品', buttonId: 'history-free-add', canTap: !this.busy,
            onTap: (): void => this.openFree(null),
          })
        }
      }.width('100%').alignItems(HorizontalAlign.Start).margin({ top: 24 })
    }
  }

  @Builder
  pageContent(): void {
    Stack({ alignContent: Alignment.Top }) {
      // 声明在前保证读屏先读页头；zIndex 保证滚动内容从页头下面穿过。
      Column() {
        this.pageHead()
        DateStrip({
          selected: this.selected, today: this.today, recordedDates: this.recordedDates, expanded: this.expanded,
          onSelect: (date: string): void => this.select(date),
          onShift: (weeks: number): void => this.shift(weeks),
        }).padding({ left: GUTTER, right: GUTTER })
      }.width('100%').zIndex(1)
      .backgroundColor(this.headerGlass ? $r('app.color.bar_glass') : $r('app.color.paper'))
      .backgroundBlurStyle(this.headerGlass ? BlurStyle.COMPONENT_THIN : BlurStyle.NONE)
      // 透明时仍保留边线尺寸，避免切换玻璃时改变实测高度与滚动边界。
      .border({ width: { bottom: 1 }, color: this.headerGlass ? $r('app.color.rule') : Color.Transparent })
      .animation({ duration: motionReduced() ? 0 : BAR_GLASS_MS })
      .onAreaChange((oldArea: Area, newArea: Area): void => {
        this.headerHeight = Number(newArea.height);
        this.refreshBarsAfterLayout();
      })
      Scroll(this.scroller) {
        Column() {
          if (historyBody(this.loadError, this.view) === 'ERROR') {
            LoadFailure({ message: this.loadError ?? '', onRetry: (): void => { this.reload(); } })
          } else if (historyBody(this.loadError, this.view) === 'LOADING') {
            Text('正在读取…').fontSize(FS_BODY).fontColor($r('app.color.muted'))
          } else {
            this.dayContent()
          }
        }.width('100%').alignItems(HorizontalAlign.Start)
        .padding({ left: GUTTER, right: GUTTER, top: this.headerHeight, bottom: 24 + TABBAR_HEIGHT })
        .onAreaChange((): void => this.refreshBarsAfterLayout())
      }.width('100%').height('100%').scrollBar(BarState.Off).align(Alignment.Top)
      .onDidScroll((): void => this.updateBars())
      .onAreaChange((): void => this.refreshBarsAfterLayout())
    }.width('100%').height('100%').backgroundColor($r('app.color.paper')).expandSafeArea([SafeAreaType.KEYBOARD])
  }

  build() {
    DaySheetHost({
      request: this.sheetRequest, stack: this.stack, today: this.today,
      onSaved: (taskId: string | null): void => { saveVibration(); this.reload(); },
      onBusyChange: (busy: boolean): void => { this.busy = busy; },
    }) {
      this.pageContent()
    }
  }
}
