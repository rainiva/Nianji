import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import type { HistoryRowModel } from '../../presentation/HistoryView';
import { pressFeedback } from '../PressFeedback';
import { FS_BODY, FS_NAME, FS_NOTE, FS_VALUE, MIN_TOUCH, RADIUS_PILL } from '../Theme';

/** 历史行只有一个交互与读屏焦点；补记文字与已记录数值都通过整行打开同一面板。 */
@ComponentV2
export struct HistoryRow {
  @Local fonts: FontSignal = fontSignal;
  @Require @Param row: HistoryRowModel;
  @Param rowId: string = '';
  @Event onOpen: () => void = (): void => {};

  private valueColor(): ResourceColor {
    if (this.row.valueTone === 'GOLD') return $r('app.color.gold_text');
    if (this.row.valueTone === 'MUTED') return $r('app.color.muted');
    return $r('app.color.text');
  }

  build() {
    // 分隔线留在原宽度的外层，不随按下区域向两侧延长。
    Column() {
      Column() {
        Row({ space: 12 }) {
          Row({ space: 8 }) {
            Text(this.row.name)
              .fontFamily(this.fonts.name).fontSize(FS_NAME).fontColor($r('app.color.text')).maxLines(2).flexShrink(1)
            if (this.row.archivedTag !== null) {
              Text(this.row.archivedTag).fontSize(FS_NOTE).fontColor($r('app.color.muted')).flexShrink(1)
            }
          }.layoutWeight(1).alignItems(VerticalAlign.Bottom)
          if (this.row.backfill) {
            // 只是入口标记：不单独可点、不单独朗读，点击与读屏都在整行上。
            Text(this.row.valueText)
              .fontSize(FS_BODY).fontColor($r('app.color.ink'))
              .height(30).padding({ left: 14, right: 14 })
              .border({ width: 1, color: $r('app.color.ink'), radius: RADIUS_PILL })
          } else {
            Text(this.row.valueText).fontSize(FS_VALUE).fontColor(this.valueColor())
              .fontWeight(this.row.valueTone === 'MUTED' ? FontWeight.Normal : FontWeight.Medium).flexShrink(1)
          }
        }.width('100%').alignItems(VerticalAlign.Center)
        if (this.row.note !== null) {
          Text(this.row.note).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
            .width('100%').margin({ top: 6 })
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
