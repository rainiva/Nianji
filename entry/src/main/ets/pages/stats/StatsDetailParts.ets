import { grouped } from '../../presentation/Format';
import {
  ArchivedLine, ChapterRow, ChapterTable, CompletionLine, TaskSection
} from '../../presentation/StatsSections';
import { Icon, ICON_COLLAPSE, ICON_EXPAND } from '../Icon';
import { pressFeedback } from '../PressFeedback';
import { FONT_KAI, FS_BODY, FS_INPUT, FS_META, FS_NAME, FS_NOTE, FS_SECTION, FS_VALUE, MIN_TOUCH } from '../Theme';
import { GoalCircles } from './GoalCircles';
import { LotusChart } from './LotusChart';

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
export struct StatsChapterTable {
  @Require @Param table: ChapterTable;
  @Param expanded: boolean = false;
  @Param detail: boolean = false;
  @Param showTitle: boolean = true;
  @Event onToggle: () => void = (): void => {};

  build() {
    Column() {
      if (this.detail) {
        if (this.showTitle) {
          Text(this.table.title).fontFamily(FONT_KAI).fontSize(FS_NAME).fontColor($r('app.color.text'))
        }
      } else {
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
      }
      if (this.detail || this.expanded) {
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
export struct StatsTaskSection {
  @Require @Param section: TaskSection;
  @Param detail: boolean = false;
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
        if (this.detail) {
          Text(this.section.sequence.detailHeading).fontFamily(FONT_KAI).fontSize(FS_NAME)
            .fontColor($r('app.color.text')).margin({ top: 18 })
        }
        GoalCircles({ circles: this.section.sequence.circles, filled: this.section.sequence.filled,
          reached: false, label: this.section.sequence.accessibility })
          .id(`stats-round-${this.section.taskId}`).margin({ top: 6, bottom: 4 })
        if (this.section.sequence.windowText !== '') {
          Text(this.section.sequence.windowText).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        }
        Text(this.detail ? this.section.sequence.detailProgressText : this.section.sequence.roundText)
          .fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        if (this.detail && this.section.sequence.completions.length > 0) {
          Text('各部完成日期').fontFamily(FONT_KAI).fontSize(FS_NAME)
            .fontColor($r('app.color.text')).margin({ top: 18 })
        }
        ForEach(this.detail || this.completionsOpen ? this.section.sequence.completions
          : this.section.sequence.completions.slice(0, this.section.sequence.foldedCount), (line: CompletionLine): void => {
          Row({ space: 8 }) {
            Text(line.book).layoutWeight(1).fontSize(FS_BODY).fontColor($r('app.color.text'))
            Text(line.date).fontSize(FS_BODY).fontColor($r('app.color.muted'))
          }.width('100%').padding({ top: 8, bottom: 8 })
            .border({ width: { bottom: 1 }, color: $r('app.color.rule') })
        }, (line: CompletionLine): string => `${line.book}-${line.date}`)
        if (!this.detail && this.section.sequence.expandText !== '') {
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
        if (!this.detail) {
          Text(this.section.name).fontFamily(FONT_KAI).fontSize(FS_SECTION).fontColor($r('app.color.text')).layoutWeight(1)
        }
        if (this.section.headNote !== '') {
          Text(this.section.headNote).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
            .textAlign(this.detail ? TextAlign.Start : TextAlign.End)
            .constraintSize({ maxWidth: this.detail ? '100%' : '60%' }).flexShrink(1)
        }
      }.width('100%').alignItems(VerticalAlign.Bottom)
      this.quantity()
      this.sequence()
      if (this.section.chapters !== null) {
        StatsChapterTable({ table: this.section.chapters, detail: this.detail,
          expanded: this.tablesOpen.includes(this.section.chapters.scriptureId),
          onToggle: (): void => {
            if (this.section.chapters !== null) this.onTable(this.section.chapters.scriptureId);
          } })
      }
    }.id(`stats-section-${this.section.taskId}`).width('100%').alignItems(HorizontalAlign.Start)
      .margin({ top: 10 }).padding({ top: 14, bottom: 8 })
      .border({ width: { top: this.detail ? 0 : 1 }, color: $r('app.color.rule') })
  }
}

/** 已归档行只有这一处渲染，概览与详情共用同一口径。 */
@ComponentV2
export struct StatsArchivedLines {
  @Require @Param lines: ArchivedLine[];
  build() {
    Column({ space: 12 }) {
      ForEach(this.lines, (line: ArchivedLine): void => {
        Column({ space: 6 }) {
          Row({ space: 12 }) {
            Text(line.name).fontFamily(FONT_KAI).fontSize(FS_NAME).layoutWeight(1).fontColor($r('app.color.muted'))
            Text(line.value).fontSize(FS_VALUE).fontColor($r('app.color.muted'))
          }.width('100%')
          Text(line.note).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        }.width('100%').alignItems(HorizontalAlign.Start)
      }, (line: ArchivedLine): string => `${line.taskId}-${line.value}-${line.note}-${line.name}`)
    }.width('100%').alignItems(HorizontalAlign.Start)
  }
}
