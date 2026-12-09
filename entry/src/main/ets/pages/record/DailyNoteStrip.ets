/**
 * 今日页与历史页共用的每日回向与备注宣纸落款块（B3 定稿）：
 * 上方「回向与备注」眉标静置在宣纸上（与全站分组眉标一致，不参与按压态）；
 * 下方正文与眉标严格左对齐（不叠左侧装饰竖线，避免与历史状态竖签撞义），配垂直居中轻右箭头与外扩按压热区。
 */
import { Icon, ICON_CHEVRON } from '../Icon';
import { pressFeedback } from '../PressFeedback';
import { FS_BODY, FS_META, MIN_TOUCH, SPACE_S, SPACE_XS } from '../Theme';

@ComponentV2
export struct DailyNoteStrip {
  @Require @Param content: string;
  @Param stripId: string = 'daily-note-strip';
  @Param busy: boolean = false;
  @Event onOpen: () => void = (): void => {};

  build() {
    Column({ space: SPACE_XS }) {
      Text('回向与备注')
        .fontSize(FS_META)
        .fontColor($r('app.color.muted'))
        .width('100%')

      Row({ space: SPACE_S }) {
        Text(this.content)
          .fontSize(FS_BODY)
          .fontColor($r('app.color.text'))
          .lineHeight(FS_BODY * 1.6)
          .layoutWeight(1)

        Icon({ path: ICON_CHEVRON, iconSize: 16, color: $r('app.color.muted') })
          .flexShrink(0)
          .accessibilityLevel('no')
      }
      .id(this.stripId)
      .width('calc(100% + 20vp)')
      .margin({ left: -10, right: -10 })
      .constraintSize({ minHeight: MIN_TOUCH })
      .alignItems(VerticalAlign.Center)
      .padding({ left: 10, right: 10, top: SPACE_S, bottom: SPACE_S })
      .attributeModifier(pressFeedback)
      .accessibilityGroup(true)
      .accessibilityText(`回向与备注，${this.content}`)
      .onClick((): void => { if (!this.busy) this.onOpen(); })
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }
}
