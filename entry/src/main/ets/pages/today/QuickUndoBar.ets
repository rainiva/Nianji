import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import { quickUndoText, type QuickUndo } from '../../presentation/TodayView';
import { FS_NOTE, MIN_TOUCH, RADIUS_CARD, RADIUS_PILL, SPACE_S, SPACE_XS } from '../Theme';

/**
 * 今日页“按目标记录”之后浮在底栏上方的撤销条（产品规划“今日页”）：润玉小笺，左说明刚记下的一项，右“撤销”。
 * 常规字号只截日课名、不截数量；大字号整句最多折两行。停留与收起由今日页负责。
 */
@ComponentV2
export struct QuickUndoBar {
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Require @Param undo: QuickUndo;
  @Event onUndo: () => void = (): void => {};

  build() {
    Row({ space: SPACE_S }) {
      if (stackedAt(this.textScale.fontScale)) {
        Text(quickUndoText(this.undo))
          .fontSize(FS_NOTE).fontColor($r('app.color.text'))
          .maxLines(2).textOverflow({ overflow: TextOverflow.Ellipsis })
          .layoutWeight(1)
      } else {
        Row({ space: SPACE_XS }) {
          Text('已记').fontSize(FS_NOTE).fontColor($r('app.color.muted')).maxLines(1).flexShrink(0)
          Text(this.undo.name).fontSize(FS_NOTE).fontColor($r('app.color.text'))
            .maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).flexShrink(1)
          Text(this.undo.amountText).fontSize(FS_NOTE).fontColor($r('app.color.text')).maxLines(1).flexShrink(0)
        }
        .layoutWeight(1)
        .accessibilityGroup(true)
        .accessibilityText(quickUndoText(this.undo))
      }
      Row().width(1).height(14).backgroundColor($r('app.color.rule')).flexShrink(0)
      Button('撤销')
        .id('today-undo-button')
        .fontSize(FS_NOTE)
        .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_NOTE })
        .fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.ink'))
        .backgroundColor(Color.Transparent)
        .constraintSize({ minWidth: MIN_TOUCH, minHeight: MIN_TOUCH })
        .flexShrink(0)
        .onClick((): void => this.onUndo())
    }
    .id('today-undo-bar')
    .width('100%')
    .padding({ left: 16, right: SPACE_XS })
    .alignItems(VerticalAlign.Center)
    .backgroundColor($r('app.color.surface'))
    .border({
      width: 1, color: $r('app.color.ink_border_soft'),
      radius: stackedAt(this.textScale.fontScale) ? RADIUS_CARD : RADIUS_PILL,
    })
    .borderRadius(stackedAt(this.textScale.fontScale) ? RADIUS_CARD : RADIUS_PILL)
    .shadow({ radius: 16, color: $r('app.color.shadow'), offsetX: 0, offsetY: 4 })
  }
}
