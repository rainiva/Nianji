import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { LengthMetrics } from '@kit.ArkUI';
import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import { dotSegments } from '../../presentation/Format';
import { SegmentLine } from '../form/FormParts';
import type { HistoryRowModel } from '../../presentation/HistoryView';
import { pressFeedback } from '../PressFeedback';
import {
  FS_BODY, FS_NAME, FS_NOTE, MIN_TOUCH, RADIUS_PILL, SPACE_S, SPACE_XS
} from '../Theme';

/** 历史行只有一个交互与读屏焦点；补记文字与已记录数值都通过整行打开同一面板。 */
@ComponentV2
export struct HistoryRow {
  @Local fonts: FontSignal = fontSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Require @Param row: HistoryRowModel;
  @Param rowId: string = '';
  @Event onOpen: () => void = (): void => {};

  // 金色只给“· 已达标”小字；数值保持正文色。
  private valueColor(): ResourceColor {
    if (this.row.valueTone === 'MUTED') return $r('app.color.muted');
    return $r('app.color.text');
  }

  build() {
    // 分隔线留在原宽度的外层，不随按下区域向两侧延长。
    Column() {
      Column() {
        Flex({ direction: stackedAt(this.textScale.fontScale) ? FlexDirection.Column : FlexDirection.Row,
          alignItems: stackedAt(this.textScale.fontScale) ? ItemAlign.Start : ItemAlign.Center,
          space: { main: LengthMetrics.vp(SPACE_S) } }) {
          Row({ space: SPACE_S }) {
            Text(this.row.name)
              .id(`${this.rowId}-name`)
              .fontFamily(this.fonts.name).fontSize(FS_NAME).fontColor($r('app.color.text')).maxLines(2).flexShrink(1)
            if (this.row.archivedTag !== null) {
              Text(this.row.archivedTag).fontSize(FS_NOTE).fontColor($r('app.color.muted')).flexShrink(1)
            }
          }.layoutWeight(stackedAt(this.textScale.fontScale) ? 0 : 1)
            .width(stackedAt(this.textScale.fontScale) ? '100%' : undefined).alignItems(VerticalAlign.Bottom)
          if (this.row.backfill) {
            // 只是入口标记：不单独可点、不单独朗读，点击与读屏都在整行上。
            Text(this.row.valueText)
              .id(`${this.rowId}-pill`)
              .fontSize(FS_BODY).fontColor($r('app.color.ink'))
              .height(stackedAt(this.textScale.fontScale) ? undefined : 30)
              .constraintSize({ minHeight: 30 }).padding({ left: 14, right: 14 })
              .maxLines(stackedAt(this.textScale.fontScale) ? 1 : undefined)
              .border({ width: 1, color: $r('app.color.ink'), radius: RADIUS_PILL })
          } else {
            Row({ space: SPACE_XS }) {
              Text(this.row.valueText).fontSize(FS_BODY).fontColor(this.valueColor())
                .id(`${this.rowId}-value`)
                .maxLines(stackedAt(this.textScale.fontScale) ? 1 : undefined)
                .minFontSize(stackedAt(this.textScale.fontScale) ? FS_NOTE : undefined)
                .maxFontSize(stackedAt(this.textScale.fontScale) ? FS_BODY : undefined)
                .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST).flexShrink(1)
              if (this.row.valueTag !== null) {
                Text(this.row.valueTag).fontSize(FS_NOTE).fontColor($r('app.color.gold_text')).maxLines(1).flexShrink(0)
              }
            }.alignItems(VerticalAlign.Bottom).flexShrink(1)
              .width(stackedAt(this.textScale.fontScale) ? '100%' : undefined)
          }
        }.width('100%')
        if (this.row.note !== null) {
          if (stackedAt(this.textScale.fontScale)) {
            SegmentLine({ segments: dotSegments(this.row.note), fontSize: FS_NOTE, fontColor: $r('app.color.muted') })
              .margin({ top: SPACE_XS })
          } else {
            Text(this.row.note).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
              .width('100%').margin({ top: SPACE_XS })
          }
        }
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
}
