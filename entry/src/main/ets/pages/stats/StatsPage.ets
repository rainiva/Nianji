import { StatsView } from '../../application/StatsService';
import { FrameCallback } from '@kit.ArkUI';
import { appServices, appSignals, AppSignals } from '../../infrastructure/AppServices';
import { motionReduced } from '../../infrastructure/Feedback';
import { tabBarGlass } from '../../infrastructure/TabBarGlass';
import { barStates } from '../../presentation/BarStates';
import { errorMessage } from '../../presentation/Errors';
import { LoadFailure } from '../form/FormParts';
import { grouped } from '../../presentation/Format';
import { LatestRead } from '../../presentation/LatestRead';
import {
  ArchivedLine, ChapterRow, ChapterTable, CompletionLine, StatsPageModel, statsPage, TaskSection
} from '../../presentation/StatsSections';
import { TextPart } from '../../presentation/TodayView';
import { Icon, ICON_COLLAPSE, ICON_EXPAND } from '../Icon';
import { PressFeedback, pressFeedback } from '../PressFeedback';
import type { TaskEditParam } from '../task/TaskEditPage';
import { BAR_GLASS_MS, FONT_KAI, FS_BODY, FS_INPUT, FS_META, FS_NAME, FS_NOTE, FS_SECTION, FS_TITLE,
  FS_VALUE, GUTTER, MIN_TOUCH, TABBAR_HEIGHT } from '../Theme';
import { LotusMark } from '../today/LotusMark';
import { GoalCircles } from './GoalCircles';
import { LotusChart } from './LotusChart';

const INFO: string = 'M3 12 A9 9 0 1 0 21 12 A9 9 0 1 0 3 12 M12 7 L12 7.5 M12 11 L12 17';
const circlePressFeedback: PressFeedback = new PressFeedback(MIN_TOUCH / 2);

/** 等数据替换后的布局落定，内容等高时也重新读取真实滚动边界。 */
class StatsBarsFrame extends FrameCallback {
  private refresh: () => void;

  constructor(refresh: () => void) {
    super();
    this.refresh = refresh;
  }

  onIdle(timeLeftInNano: number): void { this.refresh(); }
}

/** 四列数字固定同宽，长品名换行，避免挤压三种来源与合计。 */
@ComponentV2
struct StatsChapterRow {
  @Require @Param row: ChapterRow;
  @Require @Param scriptureId: string;
  @Require @Param ordinalNumber: number;

  build() {
    Row() {
      Column({ space: 3 }) {
        Text(this.row.ordinal).fontSize(FS_META).fontColor($r('app.color.muted'))
        Text(this.row.title).fontFamily(FONT_KAI).fontSize(FS_NAME).fontColor($r('app.color.text'))
      }.alignItems(HorizontalAlign.Start).width('48%').padding({ right: 8 })
      Text(grouped(this.row.sequential)).width('13%').textAlign(TextAlign.End)
        .fontSize(FS_BODY).fontColor($r('app.color.text'))
      Text(grouped(this.row.fixed)).width('13%').textAlign(TextAlign.End)
        .fontSize(FS_BODY).fontColor($r('app.color.text'))
      Text(grouped(this.row.free)).width('13%').textAlign(TextAlign.End)
        .fontSize(FS_BODY).fontColor($r('app.color.text'))
      Text(grouped(this.row.total)).width('13%').textAlign(TextAlign.End).fontWeight(FontWeight.Bold)
        .fontSize(FS_BODY).fontColor($r('app.color.text'))
    }.id(`stats-chapter-${this.scriptureId}-${this.ordinalNumber}`).width('100%').padding({ top: 9, bottom: 9 })
      .border({ width: { bottom: 1 }, color: $r('app.color.rule') })
  }
}

@ComponentV2
struct StatsChapterTable {
  @Require @Param table: ChapterTable;
  @Param expanded: boolean = false;
  @Event onToggle: () => void = (): void => {};

  build() {
    Column() {
      Row({ space: 8 }) {
        Text(this.table.title).fontFamily(FONT_KAI).fontSize(FS_NAME).fontColor($r('app.color.text'))
          .layoutWeight(1).textAlign(TextAlign.Start)
        Icon({ path: this.expanded ? ICON_COLLAPSE : ICON_EXPAND, iconSize: 18 })
      }.id(`stats-fold-${this.table.scriptureId}`).width('calc(100% + 20vp)').margin({ left: -10, right: -10 })
        .constraintSize({ minHeight: MIN_TOUCH })
        // 显式加宽后补回内边距，文字位置不变；仅负外边距不会扩大按下底色。
        .padding({ left: 10, right: 10, top: 8, bottom: 8 })
        .attributeModifier(pressFeedback)
        .accessibilityText(`${this.expanded ? '收起' : '展开'}${this.table.title}`)
        .onClick((): void => this.onToggle())
      if (this.expanded) {
        Text(this.table.note).fontSize(FS_NOTE).fontColor($r('app.color.muted')).margin({ top: 8, bottom: 8 })
        Row() {
          Text(this.table.unit).width('48%').fontSize(FS_META).fontColor($r('app.color.muted'))
          Text('顺序').width('13%').textAlign(TextAlign.End).fontSize(FS_META).fontColor($r('app.color.muted'))
          Text('固定').width('13%').textAlign(TextAlign.End).fontSize(FS_META).fontColor($r('app.color.muted'))
          Text('自由').width('13%').textAlign(TextAlign.End).fontSize(FS_META).fontColor($r('app.color.muted'))
          Text('合计').width('13%').textAlign(TextAlign.End).fontSize(FS_META).fontColor($r('app.color.muted'))
        }.width('100%').padding({ top: 6, bottom: 6 })
          .border({ width: { bottom: 1 }, color: $r('app.color.rule') })
        ForEach(this.table.rows, (row: ChapterRow, index: number): void => {
          StatsChapterRow({ row: this.table.rows[index], scriptureId: this.table.scriptureId, ordinalNumber: index + 1 })
        }, (row: ChapterRow): string => row.ordinal)
      }
    }.width('100%').alignItems(HorizontalAlign.Start).margin({ top: 12 })
  }
}

/** 用 @Param 子组件绑定会刷新的节模型，避免带参数 Builder 的按值状态。 */
@ComponentV2
struct StatsTaskSection {
  @Require @Param section: TaskSection;
  @Param completionsOpen: boolean = false;
  @Param tablesOpen: string[] = [];
  @Event onCompletions: () => void = (): void => {};
  @Event onTable: (id: string) => void = (id: string): void => {};
  @Event onNewGoal: () => void = (): void => {};

  @Builder
  newGoalButton(): void {
    if (this.section.newGoalAction) {
      Button('设定新目标').id(`stats-new-goal-${this.section.taskId}`).height(MIN_TOUCH)
        .padding({ left: 0, right: 8 }).fontSize(FS_BODY).fontColor($r('app.color.ink'))
        .backgroundColor(Color.Transparent).onClick((): void => this.onNewGoal())
    }
  }

  @Builder
  value(): void {
    Row({ space: 6 }) {
      Text(this.section.value).fontSize(FS_INPUT).fontWeight(FontWeight.Medium)
        .fontColor(this.section.sequence !== null && this.section.sequence.reached
          ? $r('app.color.gold_text') : $r('app.color.text')).flexShrink(1)
      Text(this.section.unit).fontSize(FS_BODY).fontColor($r('app.color.muted'))
    }.alignItems(VerticalAlign.Bottom)
  }

  @Builder
  facts(): void {
    if (this.section.goal !== null) {
      ForEach(this.section.goal.facts, (fact: string): void => {
        Text(fact).fontSize(FS_NOTE).fontColor($r('app.color.muted')).margin({ top: 4 })
      }, (fact: string): string => fact)
    }
    if (this.section.reachedText !== '') {
      Text(this.section.reachedText).fontSize(FS_NOTE).fontColor($r('app.color.gold_text')).margin({ top: 6 })
    }
    this.newGoalButton()
  }

  @Builder
  quantity(): void {
    if (this.section.goal !== null) {
      if (this.section.goal.figure === 'LOTUS') {
        Row({ space: 14 }) {
          LotusChart({ filled: this.section.goal.filled, reached: this.section.goal.reached,
            label: this.section.goal.accessibility }).id(`stats-lotus-${this.section.taskId}`)
          Column() {
            this.value()
            this.facts()
          }.alignItems(HorizontalAlign.Start).layoutWeight(1)
        }.width('100%').margin({ top: 8 })
      } else {
        Column() {
          this.value()
          if (this.section.goal.figure === 'ROW') {
            GoalCircles({ circles: this.section.goal.circles, filled: this.section.goal.filled,
              reached: this.section.goal.reached, label: this.section.goal.accessibility })
              .id(`stats-round-${this.section.taskId}`).margin({ top: 10 })
          }
          this.facts()
        }.width('100%').alignItems(HorizontalAlign.Start).margin({ top: 8 })
      }
    }
  }

  @Builder
  sequence(): void {
    if (this.section.sequence !== null) {
      Column({ space: 6 }) {
        this.value()
        Text(this.section.sequence.split).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        if (this.section.sequence.goalText !== '') {
          Text(this.section.sequence.goalText).fontSize(FS_BODY).fontColor($r('app.color.muted'))
        }
        if (this.section.reachedText !== '') {
          Text(this.section.reachedText).fontSize(FS_NOTE).fontColor($r('app.color.gold_text'))
        }
        this.newGoalButton()
        GoalCircles({ circles: this.section.sequence.circles, filled: this.section.sequence.filled,
          reached: false, label: this.section.sequence.accessibility })
          .id(`stats-round-${this.section.taskId}`).margin({ top: 6, bottom: 4 })
        if (this.section.sequence.windowText !== '') {
          Text(this.section.sequence.windowText).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        }
        Text(this.section.sequence.roundText).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        ForEach(this.completionsOpen ? this.section.sequence.completions
          : this.section.sequence.completions.slice(0, this.section.sequence.foldedCount), (line: CompletionLine): void => {
          Row({ space: 8 }) {
            Text(line.book).layoutWeight(1).fontSize(FS_BODY).fontColor($r('app.color.text'))
            Text(line.date).fontSize(FS_BODY).fontColor($r('app.color.muted'))
          }.width('100%').padding({ top: 8, bottom: 8 })
            .border({ width: { bottom: 1 }, color: $r('app.color.rule') })
        }, (line: CompletionLine): string => `${line.book}-${line.date}`)
        if (this.section.sequence.expandText !== '') {
          Button(this.completionsOpen ? '收起' : this.section.sequence.expandText)
            .id(`stats-expand-${this.section.taskId}`).constraintSize({ minHeight: MIN_TOUCH })
            .fontSize(FS_BODY).fontColor($r('app.color.ink')).backgroundColor(Color.Transparent)
            .onClick((): void => this.onCompletions())
        }
      }.width('100%').alignItems(HorizontalAlign.Start).margin({ top: 8 })
    }
  }

  build() {
    Column() {
      Row({ space: 8 }) {
        Text(this.section.name).fontFamily(FONT_KAI).fontSize(FS_SECTION).fontColor($r('app.color.text')).layoutWeight(1)
        if (this.section.headNote !== '') {
          Text(this.section.headNote).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
            .textAlign(TextAlign.End).constraintSize({ maxWidth: '60%' }).flexShrink(1)
        }
      }.width('100%').alignItems(VerticalAlign.Bottom)
      this.quantity()
      this.sequence()
      if (this.section.chapters !== null) {
        StatsChapterTable({ table: this.section.chapters,
          expanded: this.tablesOpen.includes(this.section.chapters.scriptureId),
          onToggle: (): void => {
            if (this.section.chapters !== null) this.onTable(this.section.chapters.scriptureId);
          } })
      }
    }.id(`stats-section-${this.section.taskId}`).width('100%').alignItems(HorizontalAlign.Start)
      .margin({ top: 10 }).padding({ top: 14, bottom: 8 })
      .border({ width: { top: 1 }, color: $r('app.color.rule') })
  }
}

/** 统计页只读服务投影；展开状态按业务 id 保留，不随前台或标签刷新重置。 */
@ComponentV2
export struct StatsPage {
  @Param stack: NavPathStack = new NavPathStack();
  @Param active: boolean = false;
  @Local signals: AppSignals = appSignals;
  @Local model: StatsPageModel | null = null;
  @Local loadError: string | null = null;
  @Local showExplanation: boolean = false;
  @Local openCompletions: string[] = [];
  @Local openTables: string[] = [];
  @Local headerHeight: number = 0;
  @Local headerGlass: boolean = false;
  private scroller: Scroller = new Scroller();
  private reader: LatestRead<StatsView> = new LatestRead<StatsView>();

  aboutToAppear(): void {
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
    // 缓存中的非当前标签页也会重读数据，但不能覆盖当前页的标签栏外观。
    if (this.active) tabBarGlass.glass = state.tabGlass;
  }

  private refreshBarsAfterLayout(): void {
    this.getUIContext().postFrameCallback(new StatsBarsFrame((): void => this.updateBars()));
  }

  @Monitor('signals.foregrounds', 'signals.dataVersion')
  onForeground(): void {
    this.reload();
  }

  private async reload(): Promise<void> {
    this.loadError = null;
    try {
      const view = await this.reader.read(async (current: () => boolean): Promise<StatsView | null> => {
        const services = await appServices();
        return current() ? services.stats.overview() : null;
      });
      // LatestRead 同时挡住旧成功与旧错误；重读期间保留已有模型。
      if (view === null) return;
      this.model = statsPage(view);
      this.refreshBarsAfterLayout();
    } catch (error) {
      this.loadError = errorMessage(error as Error, 'LOAD');
      this.refreshBarsAfterLayout();
    }
  }

  private toggleCompletions(id: string): void {
    this.openCompletions = this.openCompletions.includes(id)
      ? this.openCompletions.filter((open: string): boolean => open !== id) : this.openCompletions.concat(id);
  }

  private toggleTable(id: string): void {
    this.openTables = this.openTables.includes(id)
      ? this.openTables.filter((open: string): boolean => open !== id) : this.openTables.concat(id);
  }

  private newGoal(taskId: string): void {
    const param: TaskEditParam = { taskId: taskId, expandMore: true };
    this.stack.pushPathByName('task-edit', param, (info: PopInfo): void => {
      this.reload();
    });
  }

  @Builder
  content(): void {
    if (this.model !== null) {
      Row() {
        Row() {
          ForEach(this.model.daysText, (part: TextPart): void => {
            Text(part.text).fontSize(FS_VALUE).fontColor($r('app.color.text'))
              .fontWeight(part.strong ? FontWeight.Bold : FontWeight.Normal)
          }, (part: TextPart, index: number): string => `${index}-${part.text}`)
        }.id('stats-days').accessibilityGroup(true).flexShrink(1)
        Button({ type: ButtonType.Circle }) {
          Icon({ path: INFO, iconSize: 18, color: $r('app.color.muted') })
        }.width(MIN_TOUCH).height(MIN_TOUCH).stateEffect(false).attributeModifier(circlePressFeedback)
          .accessibilityText('口径说明')
          .onClick((): void => { this.showExplanation = !this.showExplanation; })
          .bindPopup(this.showExplanation, { message: this.model.explanation,
            onStateChange: (event: PopupStateChangeParam): void => { this.showExplanation = event.isVisible; } })
      }.width('100%')
      if (this.model.empty) {
        Column({ space: 20 }) {
          LotusMark({ state: 'EMPTY', markSize: 72, label: '' }).accessibilityLevel('no')
          Text('记录几天后，这里会出现每项日课的累计、长期目标和通读部数。')
            .fontSize(FS_BODY).fontColor($r('app.color.muted')).textAlign(TextAlign.Center)
        }.id('stats-empty').width('100%').padding({ top: 80, bottom: 80, left: 24, right: 24 })
      } else {
        ForEach(this.model.sections, (section: TaskSection, index: number): void => {
          StatsTaskSection({ section: this.model!.sections[index],
            completionsOpen: this.openCompletions.includes(section.taskId), tablesOpen: this.openTables,
            onCompletions: (): void => this.toggleCompletions(section.taskId),
            onTable: (id: string): void => this.toggleTable(id),
            onNewGoal: (): void => this.newGoal(section.taskId) })
        }, (section: TaskSection): string => section.taskId)
        ForEach(this.model.tables, (table: ChapterTable, index: number): void => {
          StatsChapterTable({ table: this.model!.tables[index], expanded: this.openTables.includes(table.scriptureId),
            onToggle: (): void => this.toggleTable(table.scriptureId) })
        }, (table: ChapterTable): string => table.scriptureId)
        if (this.model.archived.length > 0) {
          Column({ space: 12 }) {
            Text('已归档').fontFamily(FONT_KAI).fontSize(FS_SECTION).fontColor($r('app.color.text'))
            ForEach(this.model.archived, (line: ArchivedLine): void => {
              Column({ space: 6 }) {
                Row({ space: 12 }) {
                  Text(line.name).fontFamily(FONT_KAI).fontSize(FS_NAME).layoutWeight(1).fontColor($r('app.color.muted'))
                  Text(line.value).fontSize(FS_VALUE).fontColor($r('app.color.muted'))
                }.width('100%')
                Text(line.note).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
              }.width('100%').alignItems(HorizontalAlign.Start)
            }, (line: ArchivedLine): string => `${line.taskId}-${line.value}-${line.note}-${line.name}`)
          }.width('100%').alignItems(HorizontalAlign.Start).margin({ top: 18 }).padding({ top: 14 })
            .border({ width: { top: 1 }, color: $r('app.color.rule') })
        }
      }
    }
  }

  build() {
    Stack({ alignContent: Alignment.Top }) {
      // 页头在声明顺序中先于内容，保留读屏顺序；zIndex 让内容从页头下方穿过。
      Row() {
        Text('统计').fontFamily(FONT_KAI).fontSize(FS_TITLE).fontColor($r('app.color.text')).layoutWeight(1)
          .maxLines(1).minFontSize(FS_SECTION).maxFontSize(FS_TITLE)
          .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)
      }.width('100%').padding({ left: GUTTER, right: GUTTER, top: 12, bottom: 12 }).zIndex(1)
        .backgroundColor(this.headerGlass ? $r('app.color.bar_glass') : $r('app.color.paper'))
        .backgroundBlurStyle(this.headerGlass ? BlurStyle.COMPONENT_THIN : BlurStyle.NONE)
        .border({ width: { bottom: 1 }, color: this.headerGlass ? $r('app.color.rule') : Color.Transparent })
        .animation({ duration: motionReduced() ? 0 : BAR_GLASS_MS, curve: Curve.EaseOut })
        .onAreaChange((_old: Area, area: Area): void => {
          this.headerHeight = Number(area.height);
          this.refreshBarsAfterLayout();
        })
      Scroll(this.scroller) {
        Column() {
          if (this.loadError !== null) {
            LoadFailure({ message: this.loadError, onRetry: (): void => { this.reload(); } })
          }
          this.content()
        }.width('100%').alignItems(HorizontalAlign.Start)
          .padding({ left: GUTTER, right: GUTTER, top: this.headerHeight, bottom: TABBAR_HEIGHT + 24 })
          // 首次布局、数据重读和展开收起都会改变可滚动范围，须按布局后的范围重算。
          .onAreaChange((): void => this.refreshBarsAfterLayout())
      }.width('100%').height('100%').scrollBar(BarState.Off).align(Alignment.Top)
        .onDidScroll((): void => this.updateBars())
        .onAreaChange((): void => this.refreshBarsAfterLayout())
    }.width('100%').height('100%').backgroundColor($r('app.color.paper'))
  }
}
