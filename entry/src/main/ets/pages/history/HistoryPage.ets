import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { CHROME_MAX_FONT_SCALE, stackedAt } from '../../presentation/TextScale';
import { DayTask, DayView, FreeDayLine } from '../../application/DayQueryService';
import { appServices, appSignals, AppSignals } from '../../infrastructure/AppServices';
import { saveVibration } from '../../infrastructure/Feedback';
import { lunarDayOf } from '../../infrastructure/LunarCalendar';
import { withLunar } from '../../presentation/LunarText';
import type { LunarLines } from '../../presentation/LunarText';
import { errorMessage } from '../../presentation/Errors';
import { freeSummaryLine } from '../../presentation/FreePanel';
import {
  dayTitle, dayTitleSegments, historyBody, historyRow, historyTasks, HistoryRead, HistoryReadPort, HistoryRowModel, maxNavigableDate, shiftMonth, shiftWeek, weekRange, weekStrip
} from '../../presentation/HistoryView';
import { daySummary } from '../../presentation/TodayView';
import { LoadFailure, OutlineWideButton, SegmentLine } from '../form/FormParts';
import { pillPressFeedback, PressFeedback, pressFeedback } from '../PressFeedback';
import { Icon, ICON_BACK, ICON_CHEVRON, ICON_PLUS } from '../Icon';
import { expandAnimation, ExpandChevron, expandEffect, unfoldAnimation } from '../Motion';
import { DaySheetHost, SheetRequest } from '../record/DaySheetHost';
import {
  FS_BODY, FS_NOTE, FS_SECTION, FS_TITLE, GUTTER, MIN_TOUCH, SPACE_L, SPACE_M, SPACE_S, SPACE_XS
} from '../Theme';
import { HistoryRow } from './HistoryRow';
import { DateStrip } from './DateStrip';

const circlePressFeedback: PressFeedback = new PressFeedback(MIN_TOUCH / 2);

/** 历史只负责选择日期与展示投影；三种记录仍由共用宿主走规范用例。 */
@ComponentV2
export struct HistoryPage {
  @Local fonts: FontSignal = fontSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Param stack: NavPathStack = new NavPathStack();
  @Param active: boolean = false;
  @Local signals: AppSignals = appSignals;
  @Local selected: string = '';
  @Local today: string = '';
  @Local expanded: boolean = false;
  @Local recordedDates: string[] = [];
  @Local view: DayView | null = null;
  @Local dateLines: LunarLines | null = null; // 农历与斋日开关关掉时为 null
  @Local tasks: DayTask[] = [];
  @Local rows: HistoryRowModel[] = [];
  @Local loading: boolean = true;
  @Local loadError: string | null = null;
  @Local busy: boolean = false;
  @Local sheetRequest: SheetRequest | null = null;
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
    if (this.active) this.reload();
  }

  private async reload(): Promise<void> {
    const selected = this.selected;
    this.loading = true;
    this.loadError = null;
    try {
      const result = await this.reader.read(selected, async (): Promise<HistoryReadPort> => {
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
      const lunarShown = (await (await appServices()).settings.getSettings()).lunarMarks;
      if (selected !== this.selected) return;
      const dateLines = lunarShown
        ? withLunar(dayTitleSegments(result.view.date, result.today), lunarDayOf(result.view.date)) : null;
      const apply = (): void => {
        this.selected = result.date;
        this.today = result.today;
        this.recordedDates = result.recordedDates;
        this.view = result.view;
        this.dateLines = dateLines;
        this.tasks = historyTasks(result.view, result.today);
        this.rows = this.tasks.map((task: DayTask): HistoryRowModel => historyRow(task));
        this.loading = false;
      };
      // 首次读取直接显示；之后换周、换天与补记保存都在同一个动画里换，日子内容淡入淡出。
      if (this.view !== null) this.getUIContext().animateTo(expandAnimation(), apply);
      else apply();
    } catch (error) {
      if (selected !== this.selected) return;
      this.loadError = errorMessage(error as Error, 'LOAD');
      this.loading = false;
    }
  }

  private select(date: string): void {
    if (this.busy) return;
    this.selected = date;
    // 整月里选日只换下方内容，整月留着方便接着翻；收回靠点月份或上滑内容。
    this.reload();
  }

  /** 整月与周条：读取已覆盖整月与选中周，点下去直接动，不等读取。 */
  private unfold(open: boolean): void {
    if (this.expanded === open || this.busy) return;
    this.getUIContext().animateTo(unfoldAnimation(), (): void => { this.expanded = open; });
  }

  /** 在下方内容上往上滑：整月收回成周条，把空间让给这一天的内容。 */
  private foldMonth(): void {
    this.unfold(false);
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
    // 导航保留当前模式；整月只在点月份或上滑内容时收起。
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
      Text('历史').fontFamily(this.fonts.title).fontSize(FS_TITLE).fontColor($r('app.color.text')).flexShrink(0)
        .maxFontScale(CHROME_MAX_FONT_SCALE)
        .maxLines(1).minFontSize(FS_SECTION).maxFontSize(FS_TITLE)
        .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)
      Blank()
      Button({ type: ButtonType.Circle }) { Icon({ fixed: true, path: ICON_BACK }) }
        .id(this.expanded ? 'history-prev-month' : 'history-prev-week').width(MIN_TOUCH).height(MIN_TOUCH)
        .flexShrink(0)
        .stateEffect(false).attributeModifier(circlePressFeedback)
        .enabled(this.selected !== '' && this.today !== '' && !this.busy)
        .accessibilityText(this.expanded ? '上一月' : '上一周').onClick((): void => this.shift(-1))
      Button({ type: ButtonType.Capsule }) {
        Row({ space: SPACE_XS }) {
          Text(this.selected === '' ? '月份' : weekStrip(this.selected, this.today, this.recordedDates).monthTitle)
            .id('history-month-title').fontSize(FS_BODY).fontColor($r('app.color.text')).flexShrink(1)
            .maxFontScale(CHROME_MAX_FONT_SCALE)
            .maxLines(1).minFontSize(FS_NOTE).maxFontSize(FS_BODY)
            .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)
          ExpandChevron({ fixed: true, expanded: this.expanded })
        }
      }
      .id('history-month').constraintSize({ minHeight: MIN_TOUCH }).flexShrink(1)
      .padding({ left: 12, right: 12 }).stateEffect(false).attributeModifier(pillPressFeedback)
      .accessibilityText(this.expanded ? '收起整月' : '展开整月')
      .enabled(this.selected !== '' && !this.busy)
      .onClick((): void => this.unfold(!this.expanded))
      Button({ type: ButtonType.Circle }) { Icon({ fixed: true, path: ICON_CHEVRON }) }
        .id(this.expanded ? 'history-next-month' : 'history-next-week').width(MIN_TOUCH).height(MIN_TOUCH)
        .flexShrink(0)
        .stateEffect(false).attributeModifier(circlePressFeedback)
        .enabled(this.nextEnabled()).opacity(this.nextEnabled() ? 1 : 0.35)
        .accessibilityText(this.expanded ? '下一月' : '下一周').onClick((): void => this.shift(1))
    }
    .width('100%').padding({ left: GUTTER, right: GUTTER, top: 12, bottom: 12 })
    .backgroundColor($r('app.color.paper'))
  }

  @Builder
  dayContent(): void {
    if (this.view !== null) {
      // 开关打开时标题接农历；设备用例按编号与“以月日开头”的文字找标题，所以不并成读屏组，整句读在标题上。
      // 接了农历后默认字号也放不下一行，同样按段换行，免得把“十月十四”拆开（2026-11-22 真机截图）。
      if (stackedAt(this.textScale.fontScale) || this.dateLines !== null) {
        SegmentLine({ segments: dayTitleSegments(this.view.date, this.today, this.dateLines),
          fontSize: FS_SECTION, fontColor: $r('app.color.text'), fontFamily: this.fonts.title,
          containerId: 'history-day-header', firstSegmentId: 'history-day-title' })
          .margin({ top: SPACE_M, bottom: this.dateLines !== null && this.dateLines.marks !== null ? SPACE_XS : SPACE_S })
          .accessibilityText(this.dateLines !== null ? this.dateLines.spoken : '')
      } else {
        Text(dayTitle(this.view.date, this.today, this.dateLines))
          .fontFamily(this.fonts.title).fontSize(FS_SECTION).id('history-day-title').fontColor($r('app.color.text'))
          .margin({ top: SPACE_M, bottom: SPACE_S }) // 这一支只在开关关掉时出现
      }
      if (this.dateLines !== null && this.dateLines.marks !== null) {
        Text(this.dateLines.marks).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
          .margin({ bottom: SPACE_S }).accessibilityLevel('no')
      }
      if (daySummary(this.view).line !== null) {
        Text(daySummary(this.view).line ?? '').fontSize(FS_BODY).fontColor($r('app.color.muted')).margin({ bottom: SPACE_M })
      }
      if (this.tasks.length === 0) {
        Text('这一天还没有日课').fontSize(FS_BODY).fontColor($r('app.color.muted')).margin({ top: SPACE_M, bottom: SPACE_M })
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
      // 自由选品不依赖日课列表，只有自由选品的旧日子仍能查看与更正；未来日既无记录也不能补记时不留空标题。
      if (this.view.freeDays.length > 0 || this.view.date <= this.today) {
      Column({ space: SPACE_S }) {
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
            label: '补记自由选品', icon: ICON_PLUS, buttonId: 'history-free-add', canTap: !this.busy,
            onTap: (): void => this.openFree(null),
          })
        }
      }.width('100%').alignItems(HorizontalAlign.Start).margin({ top: SPACE_L })
      }
    }
  }

  @Builder
  pageContent(): void {
    Column() {
      this.pageHead()
      DateStrip({
        selected: this.selected, today: this.today, recordedDates: this.recordedDates, expanded: this.expanded,
        onSelect: (date: string): void => this.select(date),
        onShift: (weeks: number): void => this.shift(weeks),
      }).padding({ left: GUTTER, right: GUTTER }).backgroundColor($r('app.color.paper'))
      Scroll() {
        Column() {
          if (historyBody(this.loadError, this.view) === 'ERROR') {
            LoadFailure({ message: this.loadError ?? '', onRetry: (): void => { this.reload(); } })
          } else if (historyBody(this.loadError, this.view) === 'LOADING') {
            Text('正在读取…').fontSize(FS_BODY).fontColor($r('app.color.muted'))
          } else {
            // 以日期为键：换到另一天时旧内容淡出、新内容淡入；同一天补记后只更新数值并补位。
            ForEach([this.view?.date ?? ''], (date: string): void => {
              Column() { this.dayContent() }.width('100%').alignItems(HorizontalAlign.Start).transition(expandEffect())
            }, (date: string): string => date)
          }
        }.width('100%').alignItems(HorizontalAlign.Start).padding({ left: GUTTER, right: GUTTER, bottom: 24 })
      }.id('history-day-scroll').width('100%').layoutWeight(1).scrollBar(BarState.Off).align(Alignment.Top)
      // 与滚动并行识别：内容不够一屏、滚不动时上滑也能收回整月。
      .parallelGesture(PanGesture({ direction: PanDirection.Up, distance: 24 })
        .onActionStart((): void => this.foldMonth()))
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
