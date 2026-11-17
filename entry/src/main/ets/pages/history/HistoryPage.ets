import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { CHROME_MAX_FONT_SCALE, stackedAt } from '../../presentation/TextScale';
import { DayTask, DayView, FreeDayLine } from '../../application/DayQueryService';
import { appServices, appSignals, AppSignals } from '../../infrastructure/AppServices';
import { saveVibration } from '../../infrastructure/Feedback';
import { errorMessage } from '../../presentation/Errors';
import { freeSummaryLine } from '../../presentation/FreePanel';
import {
  dayTitle, dayTitleSegments, historyBody, historyRow, historyTasks, HistoryRead, HistoryReadPort, HistoryRowModel, maxNavigableDate, shiftMonth, shiftWeek, weekRange, weekStrip
} from '../../presentation/HistoryView';
import { daySummary } from '../../presentation/TodayView';
import { LoadFailure, OutlineWideButton, SegmentLine } from '../form/FormParts';
import { pillPressFeedback, PressFeedback, pressFeedback } from '../PressFeedback';
import { Icon, ICON_BACK, ICON_CHEVRON, ICON_PLUS } from '../Icon';
import { expandAnimation, ExpandChevron, expandEffect } from '../Motion';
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
  @Local tasks: DayTask[] = [];
  @Local rows: HistoryRowModel[] = [];
  @Local loading: boolean = true;
  @Local loadError: string | null = null;
  @Local busy: boolean = false;
  @Local sheetRequest: SheetRequest | null = null;
  private reader: HistoryRead = new HistoryRead();
  private requestId: number = 0;
  // 要切到的周/月模式；先按它读好数据，再在同一个动画里展开或收起，小绿点与格子一起出现。
  private targetExpanded: boolean = false;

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
      const expanded = this.targetExpanded;
      const result = await this.reader.read(selected, expanded, async (): Promise<HistoryReadPort> => {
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
      const apply = (): void => {
        this.expanded = expanded;
        this.selected = result.date;
        this.today = result.today;
        this.recordedDates = result.recordedDates;
        this.view = result.view;
        this.tasks = historyTasks(result.view, result.today);
        this.rows = this.tasks.map((task: DayTask): HistoryRowModel => historyRow(task));
        this.loading = false;
      };
      // 首次读取直接显示；之后换周、换天、展开收起与补记保存都在同一个动画里换，日子内容淡入淡出。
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
    this.targetExpanded = this.expanded;
    this.reload();
  }

  /** 在下方内容上往上滑：整月收回成周条，把空间让给这一天的内容。 */
  private foldMonth(): void {
    if (!this.expanded || !this.targetExpanded || this.busy) return;
    this.targetExpanded = false;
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
      .onClick((): void => { this.targetExpanded = !this.expanded; this.reload(); })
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
      if (stackedAt(this.textScale.fontScale)) {
        SegmentLine({ segments: dayTitleSegments(this.view.date, this.today), fontSize: FS_SECTION,
          fontColor: $r('app.color.text'), fontFamily: this.fonts.title, firstSegmentId: 'history-day-title' })
          .margin({ top: SPACE_M, bottom: SPACE_S })
      } else {
        Text(dayTitle(this.view.date, this.today)).fontFamily(this.fonts.title).fontSize(FS_SECTION)
          .id('history-day-title').fontColor($r('app.color.text')).margin({ top: SPACE_M, bottom: SPACE_S })
      }
      if (daySummary(this.view).line !== null) {
        Text(daySummary(this.view).line ?? '').fontSize(FS_BODY).fontColor($r('app.color.muted')).margin({ bottom: SPACE_M })
      }
      if (this.tasks.length === 0) {
        Text('这一天还没有日课。').fontSize(FS_BODY).fontColor($r('app.color.muted')).margin({ top: SPACE_M, bottom: SPACE_M })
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
