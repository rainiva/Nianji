import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import { grouped } from '../../presentation/Format';
import {
  ArchivedLine, ChapterRow, ChapterTable, chapterRowKey, CompletionLine, TaskSection
} from '../../presentation/StatsSections';
import {
  FS_BODY, FS_INPUT, FS_META, FS_NAME, FS_NOTE, FS_VALUE, MIN_TOUCH, SPACE_L, SPACE_M, SPACE_S, SPACE_XS
} from '../Theme';
import { SegmentLine } from '../form/FormParts';
import { GoalCircles } from './GoalCircles';
import { PagodaCanvas } from './PagodaCanvas';

/** 四列数字固定同宽，长品名换行，避免挤压三种来源与合计；大字号改为一条一块。 */
@ComponentV2
struct StatsChapterRow {
  @Local fonts: FontSignal = fontSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Require @Param row: ChapterRow;
  @Require @Param scriptureId: string;
  @Require @Param ordinalNumber: number;

  build() {
    if (stackedAt(this.textScale.fontScale)) {
      Column({ space: SPACE_XS }) {
        if (this.row.ordinal !== '') {
          Text(this.row.ordinal).fontSize(FS_META).fontColor($r('app.color.muted'))
        }
        Text(this.row.title).fontFamily(this.fonts.name).fontSize(FS_NAME).fontColor($r('app.color.text'))
        SegmentLine({ segments: this.row.sourceSegments, fontSize: FS_BODY, fontColor: $r('app.color.text') })
      }.id(`stats-chapter-${this.scriptureId}-${this.ordinalNumber}`).width('100%')
        .alignItems(HorizontalAlign.Start).padding({ top: 9, bottom: 9 })
        .border({ width: { bottom: 1 }, color: $r('app.color.rule') })
    } else {
      Row() {
        Column({ space: SPACE_XS }) {
          if (this.row.ordinal !== '') {
            Text(this.row.ordinal).fontSize(FS_META).fontColor($r('app.color.muted'))
          }
          Text(this.row.title).fontFamily(this.fonts.name).fontSize(FS_NAME).fontColor($r('app.color.text'))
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
}

@ComponentV2
export struct StatsChapterTable {
  @Local fonts: FontSignal = fontSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Require @Param table: ChapterTable;
  @Param showTitle: boolean = true;

  build() {
    Column() {
      if (this.showTitle) {
        Text(this.table.title).fontFamily(this.fonts.title).fontSize(FS_NAME).fontColor($r('app.color.text'))
      }
      Text(this.table.note).fontSize(FS_NOTE).fontColor($r('app.color.muted')).margin({ top: SPACE_S, bottom: SPACE_S })
      if (!stackedAt(this.textScale.fontScale)) {
        Row() {
          Text(this.table.unit).width('48%').fontSize(FS_META).fontColor($r('app.color.muted'))
          Text('顺序').width('13%').textAlign(TextAlign.End).fontSize(FS_META).fontColor($r('app.color.muted'))
          Text('固定').width('13%').textAlign(TextAlign.End).fontSize(FS_META).fontColor($r('app.color.muted'))
          Text('自由').width('13%').textAlign(TextAlign.End).fontSize(FS_META).fontColor($r('app.color.muted'))
          Text('合计').width('13%').textAlign(TextAlign.End).fontSize(FS_META).fontColor($r('app.color.muted'))
        }.width('100%').padding({ top: 6, bottom: 6 })
          .border({ width: { bottom: 1 }, color: $r('app.color.rule') })
      }
      ForEach(this.table.rows, (row: ChapterRow, index: number): void => {
        StatsChapterRow({ row: this.table.rows[index], scriptureId: this.table.scriptureId, ordinalNumber: index + 1 })
      }, (row: ChapterRow, index: number): string => chapterRowKey(row, index))
    }.width('100%').alignItems(HorizontalAlign.Start).margin({ top: SPACE_L })
  }
}

/** 用 @Param 子组件绑定会刷新的节模型，避免带参数 Builder 的按值状态。 */
@ComponentV2
export struct StatsTaskSection {
  @Local fonts: FontSignal = fontSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Require @Param section: TaskSection;
  @Event onNewGoal: () => void = (): void => {};

  @Builder
  newGoalButton(): void {
    if (this.section.newGoalAction) {
      Button('设定新目标').id(`stats-new-goal-${this.section.taskId}`).height(stackedAt(textScaleSignal.fontScale) ? undefined : MIN_TOUCH).constraintSize({ minHeight: MIN_TOUCH })
        .padding({ left: 0, right: 8 }).fontSize(FS_BODY)
        .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY }).fontColor($r('app.color.ink'))
        .backgroundColor(Color.Transparent).onClick((): void => this.onNewGoal())
    }
  }

  @Builder
  value(): void {
    Row({ space: SPACE_XS }) {
      Text(this.section.value).id(`stats-value-${this.section.taskId}`).fontSize(FS_INPUT).fontWeight(FontWeight.Medium)
        .maxLines(stackedAt(this.textScale.fontScale) ? 1 : undefined)
        .minFontSize(stackedAt(this.textScale.fontScale) ? FS_NOTE : undefined)
        .maxFontSize(stackedAt(this.textScale.fontScale) ? FS_INPUT : undefined)
        .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)
        .fontColor($r('app.color.text')).flexShrink(1)
      Text(this.section.unit).id(`stats-unit-${this.section.taskId}`).fontSize(FS_BODY).fontColor($r('app.color.muted'))
        .maxLines(stackedAt(this.textScale.fontScale) ? 1 : undefined)
        .flexShrink(0)
    }.id(`stats-detail-number-${this.section.taskId}`).alignItems(VerticalAlign.Bottom)
      .width(stackedAt(this.textScale.fontScale) ? '100%' : undefined)
  }

  @Builder
  facts(): void {
    if (this.section.goal !== null) {
      ForEach(this.section.goal.facts, (fact: string): void => {
        Text(fact).fontSize(FS_NOTE).fontColor($r('app.color.muted')).margin({ top: SPACE_XS })
      }, (fact: string): string => fact)
      Text(this.section.goal.periodText).id(`stats-period-${this.section.taskId}`)
        .fontSize(FS_NOTE).fontColor($r('app.color.muted')).margin({ top: SPACE_XS })
    }
    if (this.section.reachedText !== '') {
      Text(this.section.reachedText).fontSize(FS_NOTE).fontColor($r('app.color.gold_text')).margin({ top: SPACE_XS })
    }
    this.newGoalButton()
  }

  @Builder
  quantity(): void {
    if (this.section.goal !== null) {
      Column() {
        this.value()
        this.facts()
      }.width('100%').alignItems(HorizontalAlign.Start).margin({ top: SPACE_S })
    }
  }

  @Builder
  sequence(): void {
    if (this.section.sequence !== null) {
      Column({ space: SPACE_S }) {
        this.value()
        Text(this.section.sequence.split).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        if (this.section.sequence.goalText !== '') {
          Text(this.section.sequence.goalText).fontSize(FS_BODY).fontColor($r('app.color.muted'))
        }
        if (this.section.reachedText !== '') {
          Text(this.section.reachedText).fontSize(FS_NOTE).fontColor($r('app.color.gold_text'))
        }
        this.newGoalButton()
        Text(this.section.sequence.detailHeading).fontFamily(this.fonts.title).fontSize(FS_NAME)
          .fontColor($r('app.color.text')).margin({ top: SPACE_L - SPACE_S })
        GoalCircles({ circles: this.section.sequence.circles, filled: this.section.sequence.filled,
          reached: false, label: this.section.sequence.accessibility })
          .id(`stats-round-${this.section.taskId}`)
        if (this.section.sequence.windowText !== '') {
          Text(this.section.sequence.windowText).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        }
        Text(this.section.sequence.detailProgressText)
          .fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        if (this.section.sequence.completions.length > 0) {
          Text('各部完成日期').fontFamily(this.fonts.title).fontSize(FS_NAME)
            .fontColor($r('app.color.text')).margin({ top: SPACE_L - SPACE_S })
        }
        ForEach(this.section.sequence.completions, (line: CompletionLine): void => {
          Row({ space: SPACE_S }) {
            Text(line.book).layoutWeight(1).fontSize(FS_BODY).fontColor($r('app.color.text'))
            Text(line.date).fontSize(FS_BODY).fontColor($r('app.color.muted'))
          }.width('100%').padding({ top: 8, bottom: 8 })
            .border({ width: { bottom: 1 }, color: $r('app.color.rule') })
        }, (line: CompletionLine): string => `${line.book}-${line.date}`)
      }.width('100%').alignItems(HorizontalAlign.Start).margin({ top: SPACE_S })
    }
  }

  build() {
    Column() {
      Row({ space: SPACE_S }) {
        if (this.section.headNote !== '') {
          Text(this.section.headNote).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
            .textAlign(TextAlign.Start)
            .constraintSize({ maxWidth: '100%' }).flexShrink(1)
        }
      }.width('100%').alignItems(VerticalAlign.Bottom)
      // 大号莲座塔或沙堆在最上面，准确数字写在下面；读屏只读文字。
      Row() {
        PagodaCanvas({ figure: this.section.pagoda, seed: this.section.taskId })
      }.id(`stats-pagoda-${this.section.taskId}`).width('100%').justifyContent(FlexAlign.Center)
        .margin({ top: SPACE_S })
      if (this.section.heapNote !== null) {
        Text(this.section.heapNote).id(`stats-heap-note-${this.section.taskId}`)
          .fontSize(FS_NOTE).fontColor($r('app.color.muted')).textAlign(TextAlign.Center)
          .width('100%').margin({ top: SPACE_S })
      }
      this.quantity()
      this.sequence()
      if (this.section.chapters !== null) {
        StatsChapterTable({ table: this.section.chapters })
      }
    }.id(`stats-section-${this.section.taskId}`).width('100%').alignItems(HorizontalAlign.Start)
      .margin({ top: SPACE_S }).padding({ top: 14, bottom: 8 })
  }
}

/** 已归档详情沿用只读投影，不单独计算统计口径。 */
@ComponentV2
export struct StatsArchivedLines {
  @Local fonts: FontSignal = fontSignal;
  @Require @Param lines: ArchivedLine[];
  build() {
    Column({ space: SPACE_M }) {
      ForEach(this.lines, (line: ArchivedLine): void => {
        Column({ space: SPACE_XS }) {
          Row({ space: SPACE_S }) {
            Text(line.name).fontFamily(this.fonts.name).fontSize(FS_NAME).layoutWeight(1).fontColor($r('app.color.muted'))
            Text(line.value).fontSize(FS_VALUE).fontColor($r('app.color.muted'))
          }.width('100%')
          Text(line.note).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        }.width('100%').alignItems(HorizontalAlign.Start)
      }, (line: ArchivedLine): string => `${line.taskId}-${line.value}-${line.note}-${line.name}`)
    }.width('100%').alignItems(HorizontalAlign.Start)
  }
}
