/**
 * 半屏面板共用页头：标题与右上角垃圾桶 / 关闭 × 几何位置、尺寸与色值全站统一，
 * 与 RecordSheet / FreeSheet / SequenceSheet 保持完全一致（图标视觉右缘与正文右缘齐平）。
 */
import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { Icon, ICON_CLOSE, ICON_TRASH } from '../Icon';
import { FS_SECTION, MIN_TOUCH, SPACE_S } from '../Theme';

@ComponentV2
export struct SheetHeader {
  @Local fonts: FontSignal = fontSignal;
  @Require @Param title: string;
  @Param titleId: string = '';
  @Param showDelete: boolean = false;
  @Param deleteId: string = '';
  @Param deleteLabel: string = '删除';
  @Param closeId: string = '';
  @Param busy: boolean = false;
  @Param bottomGap: number = SPACE_S;
  @Event onDelete: () => void = (): void => {};
  @Event onClose: () => void = (): void => {};

  build() {
    Row() {
      Text(this.title)
        .id(this.titleId === '' ? undefined : this.titleId)
        .fontFamily(this.fonts.title)
        .fontSize(FS_SECTION)
        .fontColor($r('app.color.text'))
        .layoutWeight(1)
      Row() {
        if (this.showDelete) {
          Button({ type: ButtonType.Circle }) {
            Icon({ fixed: true, path: ICON_TRASH, color: $r('app.color.muted') })
          }
          .id(this.deleteId === '' ? undefined : this.deleteId)
          .width(MIN_TOUCH)
          .height(MIN_TOUCH)
          .backgroundColor(Color.Transparent)
          .accessibilityText(this.deleteLabel)
          .enabled(!this.busy)
          .onClick((): void => this.onDelete())
        }
        Button({ type: ButtonType.Circle }) {
          Icon({ fixed: true, path: ICON_CLOSE, color: $r('app.color.text') })
        }
        .id(this.closeId === '' ? undefined : this.closeId)
        .width(MIN_TOUCH)
        .height(MIN_TOUCH)
        .backgroundColor(Color.Transparent)
        .accessibilityText('关闭')
        .enabled(!this.busy)
        .onClick((): void => this.onClose())
      }
      .margin({ top: -12, right: -12 })
      .flexShrink(0)
    }
    .width('100%')
    .alignItems(VerticalAlign.Top)
    .margin({ bottom: this.bottomGap })
  }
}
