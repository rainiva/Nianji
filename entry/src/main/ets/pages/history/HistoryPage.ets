import { LengthMetrics } from '@kit.ArkUI';
import { SafeAreaSignal, safeAreaSignal } from '../../infrastructure/SafeAreaSignal';
import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { CHROME_MAX_FONT_SCALE, stackedAt, tabBarHeight } from '../../presentation/TextScale';
import { DayTask, DayView, FreeDayLine } from '../../application/DayQueryService';
import { appServices, appSignals, AppSignals } from '../../infrastructure/AppServices';
import { motionReduced, saveVibration } from '../../infrastructure/Feedback';
import { lunarDayOf } from '../../infrastructure/LunarCalendar';
import { SystemClock } from '../../infrastructure/SystemClock';
import { withLunar } from '../../presentation/LunarText';
import type { LunarLines } from '../../presentation/LunarText';
import { errorMessage } from '../../presentation/Errors';
import { freeSummaryLine, freeSummaryRows } from '../../presentation/FreePanel';
import {
  dateStrip, dayMainTitle, daySubTitle, dayTitleSegments, historyBody, historyDayGroups, HistoryDayGroups,
  historyLunarText, historyTasks, historyTopChromeEstimate, HistoryRead, HistoryReadPort, HistoryRowModel,
  initialHistoryDate, maxNavigableDate, shiftMonth, shiftWeek, visibleRecordedRows, weekRange, weekStrip
} from '../../presentation/HistoryView';
import { EdgeFog } from '../EdgeFog';
import { LoadFailure, SegmentLine } from '../form/FormParts';
import { cardRestFeedback, circlePressFeedback, pillPressFeedback, pressFeedback } from '../PressFeedback';
import { Icon, ICON_BACK, ICON_CHEVRON, ICON_PLUS } from '../Icon';
import { expandAnimation, ExpandChevron, expandEffect, unfoldAnimation } from '../Motion';
import { DailyNoteStrip } from '../record/DailyNoteStrip';
import { DaySheetHost, SheetRequest } from '../record/DaySheetHost';
import { OffPlanGroup } from '../record/OffPlanGroup';
import {
  FOG_FADE_MS, FOG_TAIL, FS_BODY, FS_DAY_TITLE, FS_META, FS_NAME, FS_NOTE, FS_SECTION, FS_TAB_TITLE,
  MIN_TOUCH, RADIUS_CARD, RADIUS_PILL, SPACE_L, SPACE_M, SPACE_S, SPACE_XS, TABBAR_HEIGHT, TAB_GUTTER
} from '../Theme';
import { HistoryRow } from './HistoryRow';
import { DateStrip } from './DateStrip';

const EMPTY_GROUPS: HistoryDayGroups = {
  recorded: [], unrecorded: [], offPlan: [], offPlanTitle: '', recordedCount: 0, reachedCount: 0, allReached: false,
  collapsible: false, hiddenCount: 0, defaultUnrecordedOpen: false,
};

/** 历史页：双档轻跟手周/月日历 + 方案 A 黄金双行抬头 + 已记录润玉大卡（默认 4 条折叠）+ 未记录纸面平铺。 */
@ComponentV2
export struct HistoryPage {
  @Local fonts: FontSignal = fontSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Local safeArea: SafeAreaSignal = safeAreaSignal;
  @Param stack: NavPathStack = new NavPathStack();
  @Param active: boolean = false;
  @Local signals: AppSignals = appSignals;
  @Local previewDate: string = initialHistoryDate(new SystemClock().localNow());
  @Local selected: string = '';
  @Local today: string = '';
  @Local expanded: boolean = false;
  @Local dragProgress: number | null = null; // 轻跟手两档拖拽时的实时比例 0..1
  @Local recordedDates: string[] = [];
  @Local view: DayView | null = null;
  @Local dateLines: LunarLines | null = null; // 农历与斋日开关关掉时为 null
  @Local tasks: DayTask[] = [];
  @Local groups: HistoryDayGroups = EMPTY_GROUPS;
  @Local recExpanded: boolean = false;   // 已记录组超过 5 条时是否展开其余项，换天自动复位
  @Local unrecExpanded: boolean = false; // 未记录组是否展开：有已记默认收起，0 已记自动展开
  @Local loading: boolean = true;
  @Local loadError: string | null = null;
  @Local busy: boolean = false;
  @Local sheetRequest: SheetRequest | null = null;
  @Local topChromeHeight: number = historyTopChromeEstimate(safeAreaSignal.top, textScaleSignal.fontScale);
  @Local calRowHeight: number = 56;
  @Local topFog: boolean = false;
  @Local bottomFog: boolean = false;
  private dayScroller: Scroller = new Scroller();
  private reader: HistoryRead = new HistoryRead();
  private requestId: number = 0;
  private scrollViewportHeight: number = 0;
  private scrollContentHeight: number = 0;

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

  private updateFog(): void {
    if (!this.active) return;
    const offset = this.dayScroller.currentOffset();
    if (offset === undefined) return;
    const y = offset.yOffset;
    const nextTop = y > 2;
    const overflow = this.scrollViewportHeight > 0 && this.scrollContentHeight > this.scrollViewportHeight + 4;
    const nextBottom = overflow ? (y < this.scrollContentHeight - this.scrollViewportHeight - 4)
      : !this.dayScroller.isAtEnd();
    if (nextTop !== this.topFog) this.topFog = nextTop;
    if (nextBottom !== this.bottomFog) this.bottomFog = nextBottom;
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
      const dayChanged = this.view === null || this.view.date !== result.view.date;
      const nextGroups = historyDayGroups(result.view, result.today);
      const apply = (): void => {
        this.selected = result.date;
        this.today = result.today;
        this.recordedDates = result.recordedDates;
        this.view = result.view;
        this.dateLines = dateLines;
        this.tasks = historyTasks(result.view, result.today);
        this.groups = nextGroups;
        if (dayChanged) {
          this.recExpanded = false;
          this.unrecExpanded = nextGroups.defaultUnrecordedOpen;
        }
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

  private displayDate(): string {
    return this.selected !== '' ? this.selected : this.previewDate;
  }

  private displayToday(): string {
    return this.today !== '' ? this.today : this.previewDate;
  }

  private select(date: string): void {
    if (this.busy) return;
    this.selected = date;
    // 整月里选日只换下方内容，整月留着方便接着翻；收回靠点月份、上拉把手或上滑内容。
    this.reload();
  }

  /** 整月与周条：读取已覆盖整月与选中周，点下去或松手吸附直接动，不等读取。 */
  private unfold(open: boolean): void {
    if (this.busy) return;
    if (this.expanded === open && this.dragProgress === null) return;
    this.getUIContext().animateTo(unfoldAnimation(), (): void => {
      this.dragProgress = null;
      this.expanded = open;
    });
  }

  private extraMonthRows(): number {
    if (this.selected === '' || this.today === '') return 0;
    return Math.max(0, dateStrip(this.selected, this.today, this.recordedDates).rows.length - 1);
  }

  /** 与 DateStrip 行高展开使用同一份 expanded/dragProgress 状态，保证下方内容与日历在同一次 animateTo 中帧级同步。 */
  private currentChromeHeight(): number {
    const ratio = this.dragProgress !== null ? Math.max(0, Math.min(1, this.dragProgress)) : (this.expanded ? 1 : 0);
    return this.topChromeHeight + this.extraMonthRows() * this.calRowHeight * ratio;
  }

  private dragSpan(): number {
    return Math.max(96, this.calRowHeight * Math.max(1, this.extraMonthRows()));
  }

  private onCalendarDragUpdate(offsetY: number): void {
    if (this.busy || this.selected === '') return;
    const base = this.expanded ? 1 : 0;
    const next = Math.max(0, Math.min(1, base + offsetY / this.dragSpan()));
    this.dragProgress = next;
  }

  private onCalendarDragEnd(offsetY: number): void {
    if (this.busy || this.dragProgress === null) return;
    // 轻跟手两档吸附：顺方向拖过约 24vp 或超过中线即切换目标档位，否则弹回原档。
    const target = this.expanded ? (offsetY > -28 && this.dragProgress > 0.65)
      : (offsetY > 28 || this.dragProgress > 0.35);
    this.unfold(target);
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
    if (task === undefined) return;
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

  private openNote(): void {
    const view = this.view;
    if (view === null || view.date !== this.selected || this.loading || this.busy || this.loadError !== null) return;
    const hasNote = view.note !== undefined && view.note !== null;
    if (view.date > this.today && !hasNote) return;
    const request: SheetRequest = {
      id: ++this.requestId, kind: 'NOTE', date: view.date, task: null, scriptureId: null,
      dayScriptureIds: view.freeDays.map((line: FreeDayLine): string => line.scriptureId),
    };
    this.busy = true;
    this.sheetRequest = request;
  }

  private openMemorials(): void {
    if (this.view === null || this.busy) return;
    this.stack.pushPathByName('memorials', this.view.date);
  }

  @Builder
  pageHead(): void {
    Row() {
      Text('历史').fontFamily(this.fonts.title).fontSize(FS_TAB_TITLE).fontColor($r('app.color.text')).flexShrink(0)
        .maxFontScale(CHROME_MAX_FONT_SCALE)
        .maxLines(1).minFontSize(FS_SECTION).maxFontSize(FS_TAB_TITLE)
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
          Text(this.displayDate() === '' ? '月份' : weekStrip(this.displayDate(), this.displayToday(), this.recordedDates).monthTitle)
            .id('history-month-title').fontSize(FS_BODY).fontColor($r('app.color.text')).flexShrink(1)
            .maxFontScale(CHROME_MAX_FONT_SCALE)
            .maxLines(1).minFontSize(FS_NOTE).maxFontSize(FS_BODY)
            .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)
          ExpandChevron({ fixed: true, expanded: this.expanded })
        }
      }
      .id('history-month').constraintSize({ minHeight: MIN_TOUCH }).flexShrink(1)
      .padding({ left: 6, right: 6 }).stateEffect(false).attributeModifier(pillPressFeedback)
      .accessibilityText(this.expanded ? '收起整月' : '展开整月')
      .enabled(this.selected !== '' && !this.busy)
      .onClick((): void => this.unfold(!this.expanded))
      Button({ type: ButtonType.Circle }) { Icon({ fixed: true, path: ICON_CHEVRON }) }
        .id(this.expanded ? 'history-next-month' : 'history-next-week').width(MIN_TOUCH).height(MIN_TOUCH)
        .margin({ right: -12 })
        .flexShrink(0)
        .stateEffect(false).attributeModifier(circlePressFeedback)
        .enabled(this.nextEnabled()).opacity(this.nextEnabled() ? 1 : 0.45)
        .accessibilityText(this.expanded ? '下一月' : '下一周').onClick((): void => this.shift(1))
    }
    .width('100%').padding({ left: TAB_GUTTER, right: TAB_GUTTER, top: 12, bottom: 4 })
  }

  @Builder
  recordedSummaryLine(): void {
    Row({ space: SPACE_XS }) {
      Text('已记录').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
      Text(`${this.groups.recordedCount}`).fontSize(FS_NOTE).fontWeight(FontWeight.Medium).fontColor($r('app.color.text'))
      if (this.groups.allReached) {
        Text('·').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        Text('全部达标').fontSize(FS_NOTE).fontWeight(FontWeight.Medium).fontColor($r('app.color.gold_text'))
      } else if (this.groups.reachedCount > 0) {
        Text('·').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        Text('达标').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        Text(`${this.groups.reachedCount}`).fontSize(FS_NOTE).fontWeight(FontWeight.Medium).fontColor($r('app.color.gold_text'))
      }
    }
    .width('100%')
    .alignItems(VerticalAlign.Center)
    .margin({ bottom: SPACE_S })
    .accessibilityGroup(true)
    .accessibilityText(this.groups.allReached
      ? `已记录 ${this.groups.recordedCount} 项，全部达标`
      : (this.groups.reachedCount > 0 ? `已记录 ${this.groups.recordedCount} 项，达标 ${this.groups.reachedCount} 项`
        : `已记录 ${this.groups.recordedCount} 项`))
  }

  @Builder
  dayContent(): void {
    if (this.view !== null) {
      // 方案 A 黄金双行抬头：左 20vp 楷体日期 + 13vp 星期，右 ink 农历配细线右箭头，底部严密对齐，超长纪念日折行。
      Flex({
        wrap: FlexWrap.Wrap,
        justifyContent: FlexAlign.SpaceBetween,
        alignItems: ItemAlign.End,
        space: { main: LengthMetrics.vp(SPACE_S), cross: LengthMetrics.vp(SPACE_XS) },
      }) {
        if (stackedAt(this.textScale.fontScale)) {
          SegmentLine({ segments: dayTitleSegments(this.view.date, this.today),
            fontSize: FS_DAY_TITLE, fontColor: $r('app.color.text'), fontFamily: this.fonts.title,
            containerId: 'history-day-header', firstSegmentId: 'history-day-title' })
        } else {
          Row({ space: SPACE_XS }) {
            Text(dayMainTitle(this.view.date))
              .id('history-day-title')
              .fontFamily(this.fonts.title).fontSize(FS_DAY_TITLE).fontColor($r('app.color.text'))
            Text(daySubTitle(this.view.date, this.today))
              .fontSize(FS_NOTE).fontColor($r('app.color.muted'))
          }
          .id('history-day-header')
          .alignItems(VerticalAlign.Bottom)
          .flexShrink(0)
        }
        if (this.dateLines !== null) {
          Row({ space: SPACE_XS }) {
            Text(historyLunarText(this.dateLines))
              .fontSize(FS_NOTE).fontColor($r('app.color.ink')).fontWeight(FontWeight.Medium)
              .flexShrink(1)
            Icon({ fixed: true, path: ICON_CHEVRON, iconSize: 14, color: $r('app.color.ink') })
              .flexShrink(0).accessibilityLevel('no')
          }
          .id('history-lunar')
          .alignItems(VerticalAlign.Center)
          .padding({ left: 8, right: 6, top: 6, bottom: 6 })
          .margin({ left: -8, right: -6, top: -6, bottom: -6 })
          .responseRegion([{ x: 0, y: -9, width: '100%', height: MIN_TOUCH }, { x: 0, y: 0, width: '100%', height: '100%' }])
          .attributeModifier(pressFeedback)
          .accessibilityGroup(true)
          .accessibilityText(historyLunarText(this.dateLines))
          .accessibilityDescription('打开佛菩萨纪念日')
          .onClick((): void => this.openMemorials())
        }
      }
      .width('100%')
      .margin({ bottom: SPACE_L })

      if (this.tasks.length === 0) {
        Text('这一天还没有日课').fontSize(FS_BODY).fontColor($r('app.color.muted')).margin({ bottom: SPACE_M })
      } else {
        // H2 日课闭环：已记录润玉大卡紧接未记录折叠行，计划内日课视觉合拢，与今日页阅读顺序镜像同构。
        if (this.groups.recordedCount > 0) {
          Column() {
            this.recordedSummaryLine()
            Column() {
              ForEach(visibleRecordedRows(this.groups.recorded, this.recExpanded), (row: HistoryRowModel, index: number): void => {
                HistoryRow({
                  row: row,
                  rowId: `history-row-${row.taskIndex}`,
                  showTopDivider: index > 0,
                  onOpen: (): void => this.openTask(row.taskIndex),
                })
              }, (row: HistoryRowModel): string => `${row.taskId}-${row.valueText}-${row.valueTag ?? ''}`)
              if (this.groups.collapsible) {
                Row().width('100%').height(1).backgroundColor($r('app.color.rule')).animation(null)
                Row({ space: SPACE_XS }) {
                  Text(this.recExpanded ? '收起' : `展开其余 ${this.groups.hiddenCount} 项`)
                    .fontSize(FS_NOTE).fontWeight(FontWeight.Medium).fontColor($r('app.color.ink'))
                  ExpandChevron({ expanded: this.recExpanded, color: $r('app.color.ink') })
                }
                .id('history-recorded-toggle')
                .width('100%')
                .constraintSize({ minHeight: MIN_TOUCH })
                .justifyContent(FlexAlign.Center)
                .alignItems(VerticalAlign.Center)
                .attributeModifier(pressFeedback)
                .accessibilityGroup(true)
                .accessibilityText(this.recExpanded ? '收起已记录日课' : `展开其余 ${this.groups.hiddenCount} 项已记录日课`)
                .onClick((): void => {
                  this.getUIContext().animateTo(expandAnimation(), (): void => {
                    this.recExpanded = !this.recExpanded;
                  });
                })
              }
            }
            .width('100%')
            .backgroundColor($r('app.color.surface'))
            .borderRadius(RADIUS_CARD)
            .border({ width: 1, color: $r('app.color.card_border'), radius: RADIUS_CARD })
            .clip(true)
          }
          .width('100%')
          .alignItems(HorizontalAlign.Start)
          .margin({ bottom: this.groups.unrecorded.length > 0 ? SPACE_S : SPACE_L })
        } else {
          Text(this.view.date === this.today ? '今天还没有日课记录' : '这一天还没有日课记录，可直接在下方补记')
            .fontSize(FS_NOTE).fontColor($r('app.color.muted')).margin({ bottom: SPACE_S })
        }
      }

      // 未记录紧随已记录下方退回宣纸面平铺（去孤立底横线），有已记默认收起、0 已记自动展开。
      if (this.groups.unrecorded.length > 0) {
        Column() {
          Row() {
            Text(`未记录 ${this.groups.unrecorded.length}`)
              .fontSize(FS_NOTE).fontColor($r('app.color.muted')).layoutWeight(1)
            Row({ space: SPACE_XS }) {
              Text(this.unrecExpanded ? '收起' : '展开').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
              ExpandChevron({ expanded: this.unrecExpanded, color: $r('app.color.muted') })
            }.alignItems(VerticalAlign.Center)
          }
          .id('history-unrecorded-toggle')
          .width('calc(100% + 20vp)')
          .margin({ left: -10, right: -10 })
          .padding({ left: 10, right: 10 })
          .constraintSize({ minHeight: MIN_TOUCH })
          .alignItems(VerticalAlign.Center)
          .attributeModifier(pressFeedback)
          .accessibilityGroup(true)
          .accessibilityText(`未记录 ${this.groups.unrecorded.length} 项，${this.unrecExpanded ? '已展开' : '已收起'}`)
          .onClick((): void => {
            this.getUIContext().animateTo(expandAnimation(), (): void => {
              this.unrecExpanded = !this.unrecExpanded;
            });
          })

          if (this.unrecExpanded) {
            Column() {
              ForEach(this.groups.unrecorded, (row: HistoryRowModel): void => {
                HistoryRow({
                  row: row,
                  rowId: `history-row-${row.taskIndex}`,
                  onOpen: (): void => this.openTask(row.taskIndex),
                })
              }, (row: HistoryRowModel): string => row.taskId)
            }
            .width('100%')
            .transition(expandEffect())
          }
        }
        .width('100%')
        .alignItems(HorizontalAlign.Start)
        .margin({ bottom: SPACE_L })
      }

      if (this.groups.offPlan.length > 0) {
        OffPlanGroup({
          tasks: this.tasks.filter((task: DayTask): boolean => task.actual === null && task.planned === false),
          allowResume: false,
          busy: this.busy,
          groupId: 'history-off-plan-toggle',
          onOpenTask: (taskId: string): void => {
            const idx = this.tasks.findIndex((item: DayTask): boolean => item.taskId === taskId);
            if (idx >= 0) this.openTask(idx);
          },
        })
      }

      // 自由选品：就近在眉标右侧提供无框深灰绿“＋ 记录／补记”，0 条时静置轻入口一行、不画多余通栏大胶囊。
      if (this.view.freeDays.length > 0 || this.view.date <= this.today) {
        Column({ space: SPACE_S }) {
          Flex({
            wrap: FlexWrap.Wrap,
            justifyContent: FlexAlign.SpaceBetween,
            alignItems: ItemAlign.Center,
            space: { main: LengthMetrics.vp(SPACE_S), cross: LengthMetrics.vp(SPACE_XS) },
          }) {
            Text(this.view.freeDays.length > 0 ? `自由选品 ${this.view.freeDays.length}` : '自由选品')
              .fontSize(FS_NOTE).fontColor($r('app.color.muted'))
            if (this.view.date <= this.today) {
              Row({ space: SPACE_XS }) {
                Icon({ fixed: true, path: ICON_PLUS, iconSize: 14, color: $r('app.color.ink') })
                  .accessibilityLevel('no').flexShrink(0)
                Text(this.view.date === this.today ? '记录' : '补记')
                  .fontSize(FS_NOTE).fontWeight(FontWeight.Medium).fontColor($r('app.color.ink'))
                  .maxLines(1)
              }
              .id('history-free-add')
              .alignItems(VerticalAlign.Center)
              .padding({ left: SPACE_S, right: SPACE_XS, top: SPACE_XS, bottom: SPACE_XS })
              .margin({ top: -SPACE_XS, bottom: -SPACE_XS, right: -SPACE_XS })
              .borderRadius(RADIUS_PILL)
              .responseRegion([{ x: 0, y: -9, width: '100%', height: MIN_TOUCH }, { x: 0, y: 0, width: '100%', height: '100%' }])
              .attributeModifier(pressFeedback)
              .accessibilityGroup(true)
              .accessibilityText(this.view.date === this.today ? '记录自由选品' : '补记自由选品')
              .enabled(!this.busy)
              .onClick((): void => this.openFree(null))
            }
          }
          .width('100%')

          if (this.view.freeDays.length > 0) {
            Column() {
              ForEach(this.view.freeDays, (line: FreeDayLine, index: number): void => {
                Column() {
                  if (index > 0) {
                    Row() {
                      Row().width('100%').height(1).backgroundColor($r('app.color.rule')).animation(null)
                    }.width('100%').padding({ left: SPACE_S, right: SPACE_S })
                  }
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
                        Icon({ fixed: true, path: ICON_CHEVRON, iconSize: 16, color: $r('app.color.muted') }).flexShrink(0)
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
                  .id(`history-free-${index}`)
                  .width('100%')
                  .constraintSize({ minHeight: MIN_TOUCH })
                  .alignItems(HorizontalAlign.Start)
                  .padding({ left: 14, right: 14, top: 12, bottom: 12 })
                  .accessibilityGroup(true)
                  .accessibilityText(freeSummaryLine(line))
                  .attributeModifier(cardRestFeedback)
                  .onClick((): void => this.openFree(line.scriptureId))
                }.width('100%')
              }, (line: FreeDayLine): string => freeSummaryLine(line) + line.scriptureId)
            }
            .width('100%')
            .backgroundColor($r('app.color.surface'))
            .borderRadius(RADIUS_CARD)
            .border({ width: 1, color: $r('app.color.card_border'), radius: RADIUS_CARD })
            .clip(true)
          }
        }
        .width('100%')
        .alignItems(HorizontalAlign.Start)
        .margin({ bottom: SPACE_L })
      }

      // 回向与备注：有内容时走共用宣纸落款块（去左侧竖线）；无内容且允许补记时同构提供眉标右侧“＋ 添加”。
      if (this.view.note !== undefined && this.view.note !== null) {
        Column() {
          DailyNoteStrip({
            content: this.view.note,
            stripId: 'history-daily-note',
            busy: this.busy,
            onOpen: (): void => this.openNote(),
          })
        }
        .width('100%')
        .margin({ bottom: SPACE_M })
      } else if (this.view.date <= this.today) {
        Flex({
          wrap: FlexWrap.Wrap,
          justifyContent: FlexAlign.SpaceBetween,
          alignItems: ItemAlign.Center,
          space: { main: LengthMetrics.vp(SPACE_S), cross: LengthMetrics.vp(SPACE_XS) },
        }) {
          Text('回向与备注')
            .fontSize(FS_NOTE).fontColor($r('app.color.muted'))
          Row({ space: SPACE_XS }) {
            Icon({ fixed: true, path: ICON_PLUS, iconSize: 14, color: $r('app.color.ink') })
              .accessibilityLevel('no').flexShrink(0)
            Text('添加')
              .fontSize(FS_NOTE).fontWeight(FontWeight.Medium).fontColor($r('app.color.ink'))
              .maxLines(1)
          }
          .id('history-note-add')
          .alignItems(VerticalAlign.Center)
          .padding({ left: SPACE_S, right: SPACE_XS, top: SPACE_XS, bottom: SPACE_XS })
          .margin({ top: -SPACE_XS, bottom: -SPACE_XS, right: -SPACE_XS })
          .borderRadius(RADIUS_PILL)
          .responseRegion([{ x: 0, y: -9, width: '100%', height: MIN_TOUCH }, { x: 0, y: 0, width: '100%', height: '100%' }])
          .attributeModifier(pressFeedback)
          .accessibilityGroup(true)
          .accessibilityText('添加回向与备注')
          .enabled(!this.busy)
          .onClick((): void => this.openNote())
        }
        .width('100%')
        .margin({ bottom: SPACE_M })
      }
    }
  }

  @Builder
  pageContent(): void {
    Stack({ alignContent: Alignment.Top }) {
      // 底层内容滚动区铺满 100% 高度，穿透进顶/底渐进羽化毛玻璃下方，整页回归温润宣纸 paper 通底。
      Scroll(this.dayScroller) {
        Column() {
          // 高度占位与 DateStrip 绑定同一状态，在 unfoldAnimation 内与日历逐帧同步让位/回升，避免内容先跳回原位。
          Column().width('100%').height(this.currentChromeHeight() + SPACE_M).accessibilityLevel('no')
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
        }
        .width('100%')
        .alignItems(HorizontalAlign.Start)
        .padding({
          left: TAB_GUTTER,
          right: TAB_GUTTER,
          bottom: tabBarHeight(TABBAR_HEIGHT, FS_META, this.textScale.fontScale) + this.safeArea.bottom + SPACE_L,
        })
        .onAreaChange((oldArea: Area, newArea: Area): void => {
          this.scrollContentHeight = Number(newArea.height);
          this.updateFog();
        })
      }
      .id('history-day-scroll')
      .width('100%')
      .height('100%')
      .scrollBar(BarState.Off)
      .edgeEffect(EdgeEffect.Spring, { alwaysEnabled: true })
      .align(Alignment.Top)
      .backgroundColor($r('app.color.paper'))
      .onDidScroll((): void => this.updateFog())
      .onAreaChange((oldArea: Area, newArea: Area): void => {
        this.scrollViewportHeight = Number(newArea.height);
        this.updateFog();
      })
      // 与滚动并行识别：内容不够一屏、滚不动时上滑也能收回整月。
      .parallelGesture(PanGesture({ direction: PanDirection.Up, distance: 24 })
        .onActionStart((): void => this.foldMonth()))

      // 顶部渐进羽化毛玻璃（独立于页头且不拦截触摸，避免 FOG_TAIL 羽化尾盖住列表顶部点击）。
      Column() {
        EdgeFog({ edge: 'TOP', active: this.topFog })
      }
      .width('100%')
      .height(this.currentChromeHeight() + FOG_TAIL)
      .hitTestBehavior(HitTestMode.None)

      // 历史页头 + 轻跟手两档拖拽周/月日历 + 静止 0.5vp 发丝底线（高度严格限于页头与日历本身）。
      Column() {
        this.pageHead()
        Column() {
          DateStrip({
            selected: this.displayDate(),
            today: this.displayToday(),
            recordedDates: this.recordedDates,
            expanded: this.expanded,
            dragProgress: this.dragProgress,
            onSelect: (date: string): void => this.select(date),
            onShift: (weeks: number): void => this.shift(weeks),
            onRowHeightChange: (height: number, extraRows: number): void => {
              if (height > 0) this.calRowHeight = height;
            },
          }).padding({ left: TAB_GUTTER, right: TAB_GUTTER })
          Row() {
            Row().width(28).height(3).borderRadius(RADIUS_PILL).backgroundColor($r('app.color.control')).opacity(0.45)
          }
          .width('100%').justifyContent(FlexAlign.Center)
          .padding({ top: 12, bottom: 8 })
          .accessibilityLevel('no')
          .onClick((): void => this.unfold(!this.expanded))
        }
        .width('100%')
        // 轻跟手两档垂直拖拽：拉住日历或把手上下轻拖实时展开/收起，松手吸附至周条或整月两态。
        .parallelGesture(
          PanGesture({ direction: PanDirection.Vertical, distance: 8 })
            .onActionUpdate((event: GestureEvent): void => this.onCalendarDragUpdate(event.offsetY))
            .onActionEnd((event: GestureEvent): void => this.onCalendarDragEnd(event.offsetY))
            .onActionCancel((): void => this.unfold(this.expanded))
        )
        // 静止时 0.5vp 极淡发丝线轻托日历，滚动起雾时平滑消融进宣纸雾。
        Row()
          .width('100%')
          .height(0.5)
          .backgroundColor($r('app.color.hairline'))
          .opacity(this.topFog ? 0 : 1)
          .animation({ duration: motionReduced() ? 0 : FOG_FADE_MS, curve: Curve.EaseOut })
          .accessibilityLevel('no')
      }
      .width('100%')
      .padding({ top: this.safeArea.top })
      .onAreaChange((oldArea: Area, newArea: Area): void => {
        // 仅在周条静止态校准基础高度，避免动画中 onAreaChange 提前按终态覆盖导致下方内容瞬移。
        if (!this.expanded && this.dragProgress === null) {
          const next = Number(newArea.height);
          if (next > 0 && Math.abs(next - this.topChromeHeight) > 0.5) this.topChromeHeight = next;
        }
      })

      // 底部渐进羽化雾：内容压在透明底栏下方时起雾，滚到底退散；底雾直抵底部手势条最底像素。
      Column() {
        EdgeFog({ edge: 'BOTTOM', active: this.bottomFog })
      }
      .width('100%')
      .height(tabBarHeight(TABBAR_HEIGHT, FS_META, this.textScale.fontScale) + this.safeArea.bottom + FOG_TAIL)
      .position({ left: 0, bottom: 0 })
      .hitTestBehavior(HitTestMode.None)
    }
    .width('100%')
    .height('100%')
    .backgroundColor($r('app.color.paper'))
    .expandSafeArea([SafeAreaType.KEYBOARD])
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
