import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { LengthMetrics } from '@kit.ArkUI';
import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import { dotSegments } from '../../presentation/Format';
import { SegmentLine } from '../form/FormParts';
import type { HistoryRowModel } from '../../presentation/HistoryView';
import { Icon, ICON_CHEVRON, ICON_PLUS } from '../Icon';
import { pressFeedback } from '../PressFeedback';
import {
  FS_BODY, FS_META, FS_NAME, FS_NOTE, MIN_TOUCH, RADIUS_PILL, SPACE_S, SPACE_XS
} from '../Theme';

/**
 * 历史页单行：
 * - 已记录行放在润玉圆角大卡内，左侧配 2vp 宽、14vp 统一定高圆头细竖签对齐首行楷体中线；长经名配大数字时“已达标”下沉第 2 行右侧。
 * - 未记录行退回宣纸面平铺，降灰去框配“＋ 记录／补记”轻入口。
 * 整行始终是唯一交互与读屏焦点。
 */
@ComponentV2
export struct HistoryRow {
  @Local fonts: FontSignal = fontSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Require @Param row: HistoryRowModel;
  @Param rowId: string = '';
  @Param showTopDivider: boolean = false;
  @Event onOpen: () => void = (): void => {};

  private valueColor(): ResourceColor {
    if (this.row.valueTone === 'MUTED') return $r('app.color.muted');
    return $r('app.color.text');
  }

  private accentScale(): number {
    return Math.min(2, Math.max(1, this.textScale.fontScale));
  }

  private accentBarHeight(): number {
    return Math.round(14 * this.accentScale());
  }

  private accentBarWidth(): number {
    // 随字号极克制微增并封顶 3vp：避免死锁 2vp 变细针，也避免等比变 4vp 显得笨重。
    return Math.round(Math.min(3, 2 + (this.accentScale() - 1) * 0.8) * 10) / 10;
  }

  private accentBarTopOffset(): number {
    // 精准对齐首行 FS_NAME 汉字中线，折多行时仍稳居中线。
    return Math.round(4 * this.accentScale());
  }

  @Builder
  recordedRow(): void {
    Column() {
      if (this.showTopDivider) {
        Row() {
          Row().width('100%').height(1).backgroundColor($r('app.color.rule')).animation(null)
        }.width('100%').padding({ left: SPACE_S, right: SPACE_S })
      }
      Row({ space: SPACE_S }) {
        // 左侧圆头细竖签：高度随字号平滑放大对齐首行中线，粗细光学微阻尼封顶。
        Column() {
          Column()
            .width(this.accentBarWidth())
            .height(this.accentBarHeight())
            .borderRadius(RADIUS_PILL)
            .backgroundColor(this.row.reached ? $r('app.color.gold_fill') : $r('app.color.ink'))
        }
        .padding({ top: this.accentBarTopOffset() })
        .flexShrink(0)
        .accessibilityLevel('no')

        Column() {
          Flex({
            direction: stackedAt(this.textScale.fontScale) ? FlexDirection.Column : FlexDirection.Row,
            alignItems: ItemAlign.Start,
            space: { main: LengthMetrics.vp(SPACE_S) },
          }) {
            Row({ space: SPACE_XS }) {
              Text(this.row.name)
                .id(`${this.rowId}-name`)
                .fontFamily(this.fonts.name).fontSize(FS_NAME)
                .fontColor($r('app.color.text'))
                .maxLines(stackedAt(this.textScale.fontScale) ? 3 : 2)
                .textOverflow({ overflow: TextOverflow.Ellipsis })
                .flexShrink(1)
              if (this.row.archivedTag !== null) {
                Text(this.row.archivedTag).fontSize(FS_NOTE).fontColor($r('app.color.muted')).flexShrink(0)
              }
            }
            .layoutWeight(stackedAt(this.textScale.fontScale) ? 0 : 1)
            .width(stackedAt(this.textScale.fontScale) ? '100%' : undefined)
            .alignItems(VerticalAlign.Top)

            Row({ space: SPACE_XS }) {
              Text(this.row.valueText)
                .fontSize(FS_BODY).fontColor(this.valueColor()).fontWeight(FontWeight.Medium)
                .id(`${this.rowId}-value`)
                .maxLines(1)
                .minFontSize(FS_NOTE)
                .maxFontSize(FS_BODY)
                .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)
                .flexShrink(1)
              if (!this.row.dropReachedTag && this.row.valueTag !== null) {
                Text(this.row.valueTag).fontSize(FS_NOTE).fontColor($r('app.color.gold_text')).maxLines(1).flexShrink(0)
              }
              Icon({ path: ICON_CHEVRON, iconSize: 16, color: $r('app.color.muted') })
                .accessibilityLevel('no').flexShrink(0)
            }
            .alignItems(VerticalAlign.Center)
            .padding({ top: stackedAt(this.textScale.fontScale) ? 0 : 2 })
            .flexShrink(0)
            .width(stackedAt(this.textScale.fontScale) ? '100%' : undefined)
          }.width('100%')

          if (this.row.subNote !== null || this.row.subTrail !== null || (this.row.dropReachedTag && this.row.valueTag !== null)) {
            if (stackedAt(this.textScale.fontScale)) {
              if (this.row.subHighlight !== null) {
                Flex({
                  wrap: FlexWrap.Wrap,
                  alignItems: ItemAlign.Center,
                  space: { main: LengthMetrics.vp(SPACE_XS), cross: LengthMetrics.vp(SPACE_XS) },
                }) {
                  if (this.row.subNote !== null) {
                    Text(`${this.row.subNote} ·`).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
                  }
                  Text(this.row.subHighlight)
                    .fontSize(FS_NOTE).fontWeight(FontWeight.Medium).fontColor($r('app.color.ink'))
                }
                .width('100%')
                .margin({ top: SPACE_XS })
              } else if (this.row.subNote !== null) {
                SegmentLine({ segments: dotSegments(this.row.subNote), fontSize: FS_NOTE, fontColor: $r('app.color.muted') })
                  .margin({ top: SPACE_XS })
              }
              if (this.row.subTrail !== null) {
                Text(this.row.subTrail).fontSize(FS_META).fontColor($r('app.color.muted')).margin({ top: SPACE_XS })
              }
              if (this.row.dropReachedTag && this.row.valueTag !== null) {
                Text('已达标').fontSize(FS_NOTE).fontColor($r('app.color.gold_text')).margin({ top: SPACE_XS })
              }
            } else if (this.row.dropReachedTag && this.row.valueTag !== null) {
              Row({ space: SPACE_S }) {
                Text(this.row.note ?? this.row.subNote ?? '')
                  .fontSize(FS_NOTE).fontColor($r('app.color.muted'))
                  .maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis })
                  .layoutWeight(1)
                Text('已达标').fontSize(FS_NOTE).fontColor($r('app.color.gold_text')).flexShrink(0)
              }
              .width('100%')
              .alignItems(VerticalAlign.Center)
              .margin({ top: SPACE_XS })
            } else {
              Row({ space: SPACE_S }) {
                if (this.row.subHighlight !== null) {
                  Row({ space: SPACE_XS }) {
                    if (this.row.subNote !== null) {
                      Text(this.row.subNote)
                        .fontSize(FS_NOTE).fontColor($r('app.color.muted'))
                        .maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis })
                        .flexShrink(1)
                      Text('·').fontSize(FS_NOTE).fontColor($r('app.color.muted')).flexShrink(0)
                    }
                    Text(this.row.subHighlight)
                      .fontSize(FS_NOTE).fontWeight(FontWeight.Medium).fontColor($r('app.color.ink'))
                      .maxLines(1).flexShrink(0)
                  }
                  .alignItems(VerticalAlign.Center)
                  .layoutWeight(1)
                } else {
                  Text(this.row.subNote ?? '')
                    .fontSize(FS_NOTE).fontColor($r('app.color.muted'))
                    .maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis })
                    .layoutWeight(1)
                }
                if (this.row.subTrail !== null) {
                  Text(this.row.subTrail)
                    .fontSize(FS_META).fontColor($r('app.color.muted'))
                    .maxLines(1).flexShrink(0)
                }
              }
              .width('100%')
              .alignItems(VerticalAlign.Center)
              .margin({ top: SPACE_XS })
            }
          }
        }
        .layoutWeight(1)
        .alignItems(HorizontalAlign.Start)
      }
      .id(this.rowId)
      .width('100%')
      .alignItems(VerticalAlign.Top)
      .constraintSize({ minHeight: MIN_TOUCH })
      .padding({ left: 14, right: 14, top: 12, bottom: 12 })
      .accessibilityGroup(true)
      .accessibilityText(this.row.accessibilityText)
      .attributeModifier(pressFeedback)
      .onClick((): void => this.onOpen())
    }.width('100%')
  }

  @Builder
  unrecordedRow(): void {
    Column() {
      Column() {
        Flex({
          direction: stackedAt(this.textScale.fontScale) ? FlexDirection.Column : FlexDirection.Row,
          alignItems: ItemAlign.Start,
          space: { main: LengthMetrics.vp(SPACE_S) },
        }) {
          Column({ space: SPACE_XS }) {
            Row({ space: SPACE_XS }) {
              Text(this.row.name)
                .id(`${this.rowId}-name`)
                .fontFamily(this.fonts.name).fontSize(FS_BODY)
                .fontColor($r('app.color.muted'))
                .maxLines(stackedAt(this.textScale.fontScale) ? 3 : 2)
                .textOverflow({ overflow: TextOverflow.Ellipsis })
                .flexShrink(1)
              if (this.row.archivedTag !== null) {
                Text(this.row.archivedTag).fontSize(FS_NOTE).fontColor($r('app.color.muted')).flexShrink(0)
              }
            }.alignItems(VerticalAlign.Top)
            if (this.row.subNote !== null) {
              if (stackedAt(this.textScale.fontScale)) {
                SegmentLine({ segments: dotSegments(this.row.subNote), fontSize: FS_NOTE, fontColor: $r('app.color.muted') })
              } else {
                Text(this.row.subNote)
                  .fontSize(FS_NOTE).fontColor($r('app.color.muted')).opacity(0.8)
                  .maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis })
              }
            }
          }
          .layoutWeight(stackedAt(this.textScale.fontScale) ? 0 : 1)
          .width(stackedAt(this.textScale.fontScale) ? '100%' : undefined)
          .alignItems(HorizontalAlign.Start)

          Row({ space: SPACE_XS }) {
            Icon({ path: ICON_PLUS, iconSize: 13, color: $r('app.color.ink') }).accessibilityLevel('no')
            Text(this.row.valueText)
              .id(`${this.rowId}-pill`)
              .fontSize(FS_NOTE).fontColor($r('app.color.ink')).fontWeight(FontWeight.Medium)
              .maxLines(1)
          }
          .alignItems(VerticalAlign.Center)
          .padding({ top: stackedAt(this.textScale.fontScale) ? 0 : 2 })
          .flexShrink(0)
        }.width('100%')
      }
      .id(this.rowId)
      .width('calc(100% + 20vp)').margin({ left: -10, right: -10 })
      .constraintSize({ minHeight: MIN_TOUCH })
      .padding({ left: 10, right: 10, top: 12, bottom: 12 })
      .accessibilityGroup(true)
      .accessibilityText(this.row.accessibilityText)
      .attributeModifier(pressFeedback)
      .onClick((): void => this.onOpen())
    }.width('100%').border({ width: { bottom: 1 }, color: $r('app.color.rule') })
  }

  build() {
    if (this.row.backfill) {
      this.unrecordedRow()
    } else {
      this.recordedRow()
    }
  }
}
