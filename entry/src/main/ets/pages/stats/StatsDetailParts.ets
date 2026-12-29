import { LengthMetrics } from '@kit.ArkUI';
import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import { grouped } from '../../presentation/Format';
import {
  ArchivedLine, ChapterRow, ChapterTable, chapterRowKey, CompletionLine, TaskSection, YearRow
} from '../../presentation/StatsSections';
import {
  FS_BODY, FS_INPUT, FS_META, FS_NAME, FS_NOTE, FS_VALUE, MIN_TOUCH, RADIUS_CARD, RADIUS_PILL, SPACE_L, SPACE_M,
  SPACE_S, SPACE_XS
} from '../Theme';
import { SegmentLine } from '../form/FormParts';
import { expandAnimation } from '../Motion';
import { LotusDetailHero } from './LotusDetailHero';

/** 各品次数行：默认精简为“品名 + N 次”两列（无表头直读）；展开详情后展示四列同宽（大字号改为一条一块）。 */
@ComponentV2
struct StatsChapterRow {
  @Local fonts: FontSignal = fontSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Require @Param row: ChapterRow;
  @Require @Param scriptureId: string;
  @Require @Param ordinalNumber: number;
  @Param expanded: boolean = false;

  build() {
    if (!this.expanded) {
      Row({ space: SPACE_S }) {
        Column({ space: SPACE_XS }) {
          if (this.row.ordinal !== '') {
            Text(this.row.ordinal).fontSize(FS_META).fontColor($r('app.color.muted'))
          }
          Text(this.row.title).fontFamily(this.fonts.name).fontSize(FS_NAME).fontColor($r('app.color.text'))
        }.alignItems(HorizontalAlign.Start).layoutWeight(1)
        Text(`${grouped(this.row.total)} 次`).textAlign(TextAlign.End).fontWeight(FontWeight.Medium)
          .fontSize(FS_BODY).fontColor($r('app.color.text')).flexShrink(0)
      }
      .id(`stats-chapter-${this.scriptureId}-${this.ordinalNumber}`)
      .width('100%')
      .padding({ top: 10, bottom: 10 })
      .alignItems(VerticalAlign.Center)
      .border({ width: { bottom: 0.5 }, color: $r('app.color.rule') })
    } else if (stackedAt(this.textScale.fontScale)) {
      Column({ space: SPACE_XS }) {
        if (this.row.ordinal !== '') {
          Text(this.row.ordinal).fontSize(FS_META).fontColor($r('app.color.muted'))
        }
        Text(this.row.title).fontFamily(this.fonts.name).fontSize(FS_NAME).fontColor($r('app.color.text'))
        SegmentLine({ segments: this.row.sourceSegments, fontSize: FS_BODY, fontColor: $r('app.color.text') })
      }.id(`stats-chapter-${this.scriptureId}-${this.ordinalNumber}`).width('100%')
        .alignItems(HorizontalAlign.Start).padding({ top: 9, bottom: 9 })
        .border({ width: { bottom: 0.5 }, color: $r('app.color.rule') })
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
        .border({ width: { bottom: 0.5 }, color: $r('app.color.rule') })
    }
  }
}

@ComponentV2
export struct StatsChapterTable {
  @Local fonts: FontSignal = fontSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Require @Param table: ChapterTable;
  @Param showTitle: boolean = true;
  @Local showSources: boolean = false;

  private toggleSources(): void {
    this.getUIContext().animateTo(expandAnimation(), (): void => {
      this.showSources = !this.showSources;
    });
  }

  build() {
    Column() {
      Row({ space: SPACE_S }) {
        if (this.showTitle) {
          Text(this.table.sectionHeading).fontFamily(this.fonts.title).fontSize(FS_NAME).fontColor($r('app.color.text'))
            .layoutWeight(1)
        } else {
          Text('按品统计').fontSize(FS_NOTE).fontColor($r('app.color.muted')).layoutWeight(1)
        }
        Button(this.showSources ? '收起详情' : '展开详情')
          .id(`stats-sources-toggle-${this.table.scriptureId}`)
          .constraintSize({ minHeight: MIN_TOUCH })
          .padding({ left: 8, right: 0 })
          .fontSize(FS_NOTE)
          .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_NOTE })
          .fontColor($r('app.color.ink'))
          .backgroundColor(Color.Transparent)
          .flexShrink(0)
          .onClick((): void => this.toggleSources())
      }.width('100%').alignItems(VerticalAlign.Center).margin({ bottom: this.showSources ? 0 : SPACE_XS })

      if (this.showSources) {
        Text(this.table.note).fontSize(FS_NOTE).fontColor($r('app.color.muted')).margin({ top: SPACE_XS, bottom: SPACE_S })
        if (!stackedAt(this.textScale.fontScale)) {
          Row() {
            Text(this.table.unit).width('48%').fontSize(FS_META).fontColor($r('app.color.muted'))
            Text('顺序').width('13%').textAlign(TextAlign.End).fontSize(FS_META).fontColor($r('app.color.muted'))
            Text('固定').width('13%').textAlign(TextAlign.End).fontSize(FS_META).fontColor($r('app.color.muted'))
            Text('自由').width('13%').textAlign(TextAlign.End).fontSize(FS_META).fontColor($r('app.color.muted'))
            Text('合计').width('13%').textAlign(TextAlign.End).fontSize(FS_META).fontColor($r('app.color.muted'))
          }.width('100%').padding({ top: 6, bottom: 6 })
            .border({ width: { bottom: 0.5 }, color: $r('app.color.rule') })
        }
      }

      ForEach(this.table.rows, (row: ChapterRow, index: number): void => {
        StatsChapterRow({
          row: this.table.rows[index],
          scriptureId: this.table.scriptureId,
          ordinalNumber: index + 1,
          expanded: this.showSources,
        })
      }, (row: ChapterRow, index: number): string => `${chapterRowKey(row, index)}|${this.showSources}`)
    }.width('100%').alignItems(HorizontalAlign.Start).margin({ top: SPACE_L })
  }
}

/** 日课统计详情主体：顶部居中宋画单莲 + 2 行居中主数据 + 纯净润玉卡 + 宣纸平铺明细。 */
@ComponentV2
export struct StatsTaskSection {
  @Local fonts: FontSignal = fontSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Require @Param section: TaskSection;
  @Event onNewGoal: () => void = (): void => {};

  @Builder
  newGoalButton(): void {
    if (this.section.newGoalAction) {
      Button('设定新目标').id(`stats-new-goal-${this.section.taskId}`)
        .height(stackedAt(this.textScale.fontScale) ? undefined : MIN_TOUCH)
        .constraintSize({ minHeight: MIN_TOUCH })
        .padding({ left: 12, right: 12 }).fontSize(FS_BODY)
        .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY }).fontColor($r('app.color.ink'))
        .backgroundColor(Color.Transparent).onClick((): void => this.onNewGoal())
    }
  }

  @Builder
  value(): void {
    Row({ space: SPACE_XS }) {
      Text(this.section.value).id(`stats-value-${this.section.taskId}`).fontSize(FS_INPUT).fontWeight(FontWeight.Medium)
        .maxLines(1)
        .minFontSize(FS_NOTE)
        .maxFontSize(FS_INPUT)
        .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)
        .fontColor($r('app.color.text')).flexShrink(1)
      Text(this.section.unit).id(`stats-unit-${this.section.taskId}`).fontSize(FS_BODY).fontColor($r('app.color.muted'))
        .maxLines(1)
        .flexShrink(0)
    }.id(`stats-detail-number-${this.section.taskId}`)
      .width('100%')
      .justifyContent(FlexAlign.Center)
      .alignItems(VerticalAlign.Bottom)
  }

  @Builder
  quantity(): void {
    if (this.section.goal !== null) {
      Column() {
        // 顶部中轴总览区：严格最多 2 行（主数字 + 精简目标/状态短副注）
        Column({ space: SPACE_XS }) {
          this.value()
          if (this.section.goal.heroSubText !== '') {
            Text(this.section.goal.heroSubText)
              .fontSize(FS_NOTE)
              .fontColor(this.section.goal.reached ? $r('app.color.gold_text') : $r('app.color.muted'))
              .textAlign(TextAlign.Center)
              .width('100%')
          }
          this.newGoalButton()
        }
        .width('100%')
        .alignItems(HorizontalAlign.Center)

        // 中间纯粹两列对称润玉卡「本年 ｜ 本月」（宽裕单行抗大数值，大字号自动转上下两行）
        if (stackedAt(this.textScale.fontScale)) {
          Column({ space: SPACE_M }) {
            Column({ space: SPACE_XS }) {
              Text('本年').fontSize(FS_META).fontColor($r('app.color.muted'))
              Text(this.section.goal.thisYearValue).id(`stats-year-${this.section.taskId}`)
                .fontSize(FS_VALUE).fontWeight(FontWeight.Medium).fontColor($r('app.color.text'))
            }.width('100%').alignItems(HorizontalAlign.Start)

            Row().width('100%').height(0.5).backgroundColor($r('app.color.rule'))

            Column({ space: SPACE_XS }) {
              Text('本月').fontSize(FS_META).fontColor($r('app.color.muted'))
              Text(this.section.goal.thisMonthValue).id(`stats-month-${this.section.taskId}`)
                .fontSize(FS_VALUE).fontWeight(FontWeight.Medium).fontColor($r('app.color.text'))
            }.width('100%').alignItems(HorizontalAlign.Start)
          }
          .width('100%')
          .padding(16)
          .margin({ top: SPACE_M })
          .alignItems(HorizontalAlign.Start)
          .backgroundColor($r('app.color.surface'))
          .borderRadius(RADIUS_CARD)
          .border({ width: 0.75, color: $r('app.color.card_border') })
        } else {
          Row() {
            Column({ space: SPACE_XS }) {
              Text('本年').fontSize(FS_META).fontColor($r('app.color.muted'))
              Text(this.section.goal.thisYearValue).id(`stats-year-${this.section.taskId}`)
                .fontSize(FS_VALUE).fontWeight(FontWeight.Medium).fontColor($r('app.color.text'))
                .maxLines(1).minFontSize(FS_NOTE).maxFontSize(FS_VALUE)
                .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)
            }.layoutWeight(1).alignItems(HorizontalAlign.Center).padding({ left: 4, right: 8 })

            Row().width(0.5).height(36).backgroundColor($r('app.color.rule')).flexShrink(0)

            Column({ space: SPACE_XS }) {
              Text('本月').fontSize(FS_META).fontColor($r('app.color.muted'))
              Text(this.section.goal.thisMonthValue).id(`stats-month-${this.section.taskId}`)
                .fontSize(FS_VALUE).fontWeight(FontWeight.Medium).fontColor($r('app.color.text'))
                .maxLines(1).minFontSize(FS_NOTE).maxFontSize(FS_VALUE)
                .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)
            }.layoutWeight(1).alignItems(HorizontalAlign.Center).padding({ left: 8, right: 4 })
          }
          .width('100%')
          .padding({ left: 12, right: 12, top: 16, bottom: 16 })
          .margin({ top: SPACE_M })
          .alignItems(VerticalAlign.Center)
          .backgroundColor($r('app.color.surface'))
          .borderRadius(RADIUS_CARD)
          .border({ width: 0.75, color: $r('app.color.card_border') })
        }

        // 下方宣纸「年度累计」条列，右侧轻置「已记录 N 天」时间总注
        if (this.section.goal.yearRows.length > 0) {
          Flex({
            direction: stackedAt(this.textScale.fontScale) ? FlexDirection.Column : FlexDirection.Row,
            justifyContent: FlexAlign.SpaceBetween,
            alignItems: stackedAt(this.textScale.fontScale) ? ItemAlign.Start : ItemAlign.Center,
            space: { main: LengthMetrics.vp(SPACE_XS) },
          }) {
            Text('年度累计').fontFamily(this.fonts.title).fontSize(FS_NAME).fontColor($r('app.color.text'))
            Text(this.section.goal.recordedDaysText)
              .id(`stats-period-${this.section.taskId}`)
              .fontSize(FS_NOTE)
              .fontColor($r('app.color.muted'))
          }
          .width('100%')
          .margin({ top: SPACE_L, bottom: SPACE_S })

          ForEach(this.section.goal.yearRows, (row: YearRow): void => {
            Row({ space: SPACE_S }) {
              Text(row.label).layoutWeight(1).fontSize(FS_BODY).fontColor($r('app.color.muted'))
              Text(row.value).fontSize(FS_BODY).fontWeight(FontWeight.Medium).fontColor($r('app.color.text'))
            }
            .width('100%')
            .padding({ top: 10, bottom: 10 })
            .border({ width: { bottom: 0.5 }, color: $r('app.color.rule') })
          }, (row: YearRow): string => `${row.year}-${row.value}`)

          if (this.section.goal.baselineFooterText !== '') {
            Text(this.section.goal.baselineFooterText)
              .fontSize(FS_META)
              .fontColor($r('app.color.muted'))
              .margin({ top: SPACE_S })
          }
        }
      }.width('100%').alignItems(HorizontalAlign.Start).margin({ top: SPACE_S })
    }
  }

  @Builder
  sequence(): void {
    if (this.section.sequence !== null) {
      Column() {
        // 顶部中轴主数据（与数量详情页骨架完全对称）
        Column({ space: SPACE_XS }) {
          this.value()
          Text(this.section.sequence.split)
            .fontSize(FS_NOTE).fontColor($r('app.color.muted')).textAlign(TextAlign.Center).width('100%')
          if (this.section.sequence.goalText !== '') {
            Text(this.section.sequence.goalText)
              .fontSize(FS_NOTE)
              .fontColor(this.section.sequence.reached ? $r('app.color.gold_text') : $r('app.color.muted'))
              .textAlign(TextAlign.Center).width('100%')
          }
          if (this.section.reachedText !== '') {
            Text(this.section.reachedText)
              .fontSize(FS_NOTE).fontColor($r('app.color.gold_text')).textAlign(TextAlign.Center).width('100%')
          }
          this.newGoalButton()
        }
        .width('100%')
        .alignItems(HorizontalAlign.Center)

        // 润玉本轮进度卡：全应用统一的 3.5vp 极细墨青经卷推进线（替代旧圆圈）
        Column({ space: SPACE_S }) {
          Flex({
            direction: stackedAt(this.textScale.fontScale) ? FlexDirection.Column : FlexDirection.Row,
            justifyContent: FlexAlign.SpaceBetween,
            alignItems: stackedAt(this.textScale.fontScale) ? ItemAlign.Start : ItemAlign.Center,
            space: { main: LengthMetrics.vp(SPACE_XS) },
          }) {
            Text(this.section.sequence.detailHeading)
              .fontFamily(this.fonts.title).fontSize(FS_NAME).fontColor($r('app.color.text'))
            Text(this.section.sequence.roundCountText)
              .fontSize(FS_NOTE).fontColor($r('app.color.muted')).flexShrink(0)
          }.width('100%')

          Stack({ alignContent: Alignment.Start }) {
            Row()
              .width('100%')
              .height(3.5)
              .borderRadius(RADIUS_PILL)
              .backgroundColor($r('app.color.rule'))
            if (this.section.sequence.roundRatio > 0) {
              Row()
                .width(`${Math.max(2, Math.round(this.section.sequence.roundRatio * 1000) / 10)}%`)
                .height(3.5)
                .borderRadius(RADIUS_PILL)
                .backgroundColor($r('app.color.ink_fill'))
            }
          }
          .id(`stats-round-${this.section.taskId}`)
          .width('100%')
          .height(3.5)
          .accessibilityGroup(true)
          .accessibilityText(this.section.sequence.accessibility)

          Text(this.section.sequence.nextText)
            .fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        }
        .width('100%')
        .padding(16)
        .margin({ top: SPACE_M })
        .alignItems(HorizontalAlign.Start)
        .backgroundColor($r('app.color.surface'))
        .borderRadius(RADIUS_CARD)
        .border({ width: 0.75, color: $r('app.color.card_border') })

        if (this.section.sequence.completions.length > 0) {
          Text('各部完成日期').fontFamily(this.fonts.title).fontSize(FS_NAME)
            .fontColor($r('app.color.text')).margin({ top: SPACE_L, bottom: SPACE_S })
        }
        ForEach(this.section.sequence.completions, (line: CompletionLine): void => {
          Row({ space: SPACE_S }) {
            Text(line.book).layoutWeight(1).fontSize(FS_BODY).fontColor($r('app.color.text'))
            Text(line.date).fontSize(FS_BODY).fontColor($r('app.color.muted'))
          }.width('100%').padding({ top: 9, bottom: 9 })
            .border({ width: { bottom: 0.5 }, color: $r('app.color.rule') })
        }, (line: CompletionLine): string => `${line.book}-${line.date}`)
      }.width('100%').alignItems(HorizontalAlign.Start).margin({ top: SPACE_S })
    }
  }

  build() {
    Column() {
      if (this.section.headNote !== '') {
        Text(this.section.headNote).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
          .textAlign(TextAlign.Start)
          .width('100%')
      }
      // 顶部居中宋画单朵大莲（方案 1 · 亭亭一枝，按 taskId 匹配不同荷叶小品构图），读屏只读文字。
      Row() {
        LotusDetailHero({
          stage: this.section.lotus.stage,
          seed: this.section.taskId,
          subProgress: this.section.lotus.subProgress,
          totalGrowth: this.section.lotus.totalGrowth,
        })
      }
      .id(`stats-lotus-${this.section.taskId}`)
      .width('100%')
      .justifyContent(FlexAlign.Center)
      .margin({ top: SPACE_XS })

      this.quantity()
      this.sequence()
      if (this.section.chapters !== null) {
        StatsChapterTable({ table: this.section.chapters })
      }
    }
    .id(`stats-section-${this.section.taskId}`)
    .width('100%')
    .alignItems(HorizontalAlign.Start)
    .padding({ top: 4, bottom: 8 })
  }
}

/** 已归档详情沿用只读投影：宣纸通底发丝账册，项间 0.5vp 横线引导，右侧数值相对双行居中，次墨阶梯区分主次。 */
@ComponentV2
export struct StatsArchivedLines {
  @Local fonts: FontSignal = fontSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Require @Param lines: ArchivedLine[];
  build() {
    Column() {
      ForEach(this.lines, (line: ArchivedLine, index: number): void => {
        Column() {
          if (index > 0) {
            Row().width('100%').height(0.5).backgroundColor($r('app.color.rule'))
          }
          if (stackedAt(this.textScale.fontScale)) {
            Column({ space: SPACE_XS }) {
              Text(line.name)
                .fontFamily(this.fonts.name)
                .fontSize(FS_NAME)
                .fontColor($r('app.color.label'))
                .maxLines(3)
                .textOverflow({ overflow: TextOverflow.Ellipsis })
                .width('100%')
              Text(line.value)
                .fontSize(FS_VALUE)
                .fontColor($r('app.color.label'))
              ForEach(line.note.split(' · '), (part: string): void => {
                Text(part)
                  .fontSize(FS_NOTE)
                  .fontColor($r('app.color.muted'))
                  .width('100%')
              }, (part: string, partIndex: number): string => `${partIndex}-${part}`)
            }
            .width('100%')
            .alignItems(HorizontalAlign.Start)
            .padding({ top: 14, bottom: 14 })
            .accessibilityGroup(true)
            .accessibilityText(`${line.name}，${line.value}，${line.note}`)
          } else {
            Row({ space: SPACE_M }) {
              Column({ space: SPACE_XS }) {
                Text(line.name)
                  .fontFamily(this.fonts.name)
                  .fontSize(FS_NAME)
                  .fontColor($r('app.color.label'))
                  .maxLines(2)
                  .textOverflow({ overflow: TextOverflow.Ellipsis })
                  .width('100%')
                Text(line.note)
                  .fontSize(FS_NOTE)
                  .fontColor($r('app.color.muted'))
                  .width('100%')
              }
              .layoutWeight(1)
              .alignItems(HorizontalAlign.Start)
              Text(line.value)
                .fontSize(FS_VALUE)
                .fontColor($r('app.color.label'))
                .maxLines(1)
                .flexShrink(0)
            }
            .width('100%')
            .alignItems(VerticalAlign.Center)
            .padding({ top: 14, bottom: 14 })
            .accessibilityGroup(true)
            .accessibilityText(`${line.name}，${line.value}，${line.note}`)
          }
        }.width('100%').alignItems(HorizontalAlign.Start)
      }, (line: ArchivedLine, index: number): string =>
        `${index > 0 ? 1 : 0}-${line.taskId}-${line.value}-${line.note}-${line.name}`)
    }.width('100%').alignItems(HorizontalAlign.Start).padding({ top: SPACE_XS })
  }
}
