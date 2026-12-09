/**
 * 今日页与历史页共用的每日回向与备注宣纸落款块：
 * 上方「回向与备注」眉标静置在宣纸上（与全站分组眉标一致，不参与按压态）；
 * 下方「2vp 细竖线 + 正文 + 垂直居中轻右箭头」作为独立可点行，采用外扩热区保证按压底色不贴字。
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
        Row() {
          Text(this.content)
            .fontSize(FS_BODY)
            .fontColor($r('app.color.text'))
            .lineHeight(FS_BODY * 1.6)
            .width('100%')
        }
        .layoutWeight(1)
        .padding({ left: SPACE_S })
        .border({ width: { left: 2 }, color: $r('app.color.rule') })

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
