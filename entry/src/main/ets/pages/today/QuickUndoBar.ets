import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import { quickUndoText, type QuickUndo } from '../../presentation/TodayView';
import { FS_NOTE, MIN_TOUCH, RADIUS_CARD, RADIUS_PILL, SPACE_XS } from '../Theme';

const UNDO_BAR_HEIGHT: number = 40;
const UNDO_TOUCH_REGION: Rectangle = { x: 0, y: -4, width: '100%', height: MIN_TOUCH };

/**
 * 今日页“按目标记录”之后浮在底栏上方的撤销浮签（产品规划“今日页”）：
 * 素宣白玉紧凑浮签（C2），常规字号随内容居中收紧、高 40vp（撤销热区外扩到 48vp），超长日课名撑满留白后只截名称；
 * 大字号撑宽并切 12vp 圆角、左侧整句最多折两行。停留与收起由今日页负责。
 */
@ComponentV2
export struct QuickUndoBar {
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Require @Param undo: QuickUndo;
  @Event onUndo: () => void = (): void => {};

  build() {
    Row() {
      if (stackedAt(this.textScale.fontScale)) {
        Text(quickUndoText(this.undo))
          .fontSize(FS_NOTE).fontColor($r('app.color.text'))
          .maxLines(2).textOverflow({ overflow: TextOverflow.Ellipsis })
          .padding({ top: 10, bottom: 10, right: 12 })
          .layoutWeight(1)
      } else {
        Row({ space: SPACE_XS }) {
          Text('已记').fontSize(FS_NOTE).fontColor($r('app.color.muted')).maxLines(1).flexShrink(0)
          Text(this.undo.name).fontSize(FS_NOTE).fontColor($r('app.color.text'))
            .maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).flexShrink(1)
          Text(this.undo.amountText).fontSize(FS_NOTE).fontColor($r('app.color.text')).maxLines(1).flexShrink(0)
        }
        .padding({ right: 12 })
        .flexShrink(1)
        .accessibilityGroup(true)
        .accessibilityText(quickUndoText(this.undo))
      }
      Row().width(1).height(stackedAt(this.textScale.fontScale) ? 16 : 12)
        .backgroundColor($r('app.color.undo_border')).flexShrink(0)
      Button('撤销')
        .id('today-undo-button')
        .fontSize(FS_NOTE)
        .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_NOTE })
        .fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.ink'))
        .backgroundColor(Color.Transparent)
        .padding({ left: 12, right: 16 })
        .height(stackedAt(this.textScale.fontScale) ? undefined : UNDO_BAR_HEIGHT)
        .constraintSize({ minHeight: stackedAt(this.textScale.fontScale) ? MIN_TOUCH : UNDO_BAR_HEIGHT })
        .responseRegion(stackedAt(this.textScale.fontScale) ? undefined : UNDO_TOUCH_REGION)
        .flexShrink(0)
        .onClick((): void => this.onUndo())
    }
    .id('today-undo-bar')
    .width(stackedAt(this.textScale.fontScale) ? '100%' : undefined)
    .constraintSize({ maxWidth: '100%', minHeight: UNDO_BAR_HEIGHT })
    .padding({ left: 16, right: 0 })
    .alignItems(VerticalAlign.Center)
    .backgroundColor($r('app.color.undo_surface'))
    .border({
      width: 0.75, color: $r('app.color.undo_border'),
      radius: stackedAt(this.textScale.fontScale) ? RADIUS_CARD : RADIUS_PILL,
    })
    .borderRadius(stackedAt(this.textScale.fontScale) ? RADIUS_CARD : RADIUS_PILL)
    .shadow({ radius: 14, color: $r('app.color.undo_shadow'), offsetX: 0, offsetY: 5 })
  }
}
