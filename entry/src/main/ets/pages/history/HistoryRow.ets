import type { HistoryRowModel } from '../../presentation/HistoryView';
import { FONT_KAI, FS_NAME, FS_NOTE, FS_VALUE, MIN_TOUCH } from '../Theme';

/** 历史行只有一个交互与读屏焦点；补记文字与已记录数值都通过整行打开同一面板。 */
@ComponentV2
export struct HistoryRow {
  @Require @Param row: HistoryRowModel;
  @Param rowId: string = '';
  @Event onOpen: () => void = (): void => {};

  private valueColor(): ResourceColor {
    if (this.row.valueTone === 'GOLD') return $r('app.color.gold_text');
    if (this.row.valueTone === 'MUTED') return $r('app.color.muted');
    return $r('app.color.text');
  }

  build() {
    Column() {
      Row({ space: 12 }) {
        Row({ space: 8 }) {
          Text(this.row.name)
            .fontFamily(FONT_KAI).fontSize(FS_NAME).fontColor($r('app.color.text')).maxLines(2).flexShrink(1)
          if (this.row.nameNote !== null) {
            Text(this.row.nameNote).fontSize(FS_NOTE).fontColor($r('app.color.muted')).flexShrink(1)
          }
          if (this.row.archivedTag !== null) {
            Text(this.row.archivedTag).fontSize(FS_NOTE).fontColor($r('app.color.muted')).flexShrink(1)
          }
        }.layoutWeight(1).alignItems(VerticalAlign.Bottom)
        Text(this.row.valueText).fontSize(FS_VALUE).fontColor(this.valueColor())
          .fontWeight(this.row.valueTone === 'MUTED' ? FontWeight.Normal : FontWeight.Medium).flexShrink(1)
      }.width('100%').alignItems(VerticalAlign.Bottom)
      if (this.row.note !== null) {
        Text(this.row.note).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
          .width('100%').margin({ top: 6 })
      }
    }
    .id(this.rowId)
    .width('100%')
    .constraintSize({ minHeight: MIN_TOUCH })
    .padding({ top: 12, bottom: 12 })
    .border({ width: { bottom: 1 }, color: $r('app.color.rule') })
    .accessibilityGroup(true)
    .accessibilityText(this.row.accessibilityText)
    .onClick((): void => this.onOpen())
  }
}
