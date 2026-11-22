import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { CHROME_MAX_FONT_SCALE } from '../../presentation/TextScale';
import { Icon, ICON_BACK } from '../Icon';
import { FS_BODY, FS_SECTION, MIN_TOUCH, SPACE_XS } from '../Theme';

@Builder
function emptyTrailing(): void {}

/** 带返回箭头的整页共用页头：箭头笔画与正文左缘对齐，页名按页头上限放大、单行放不下时缩小。 */
@ComponentV2
export struct PageHeader {
  @Local fonts: FontSignal = fontSignal;
  @Require @Param title: string;
  @Param titleAsName: boolean = false;
  @Param backId: string = '';
  @Param titleId: string = '';
  @Param canBack: boolean = true;
  @Event onBack: () => void = (): void => {};
  @BuilderParam trailing: () => void = emptyTrailing;

  build() {
    Row({ space: SPACE_XS }) {
      Button({ type: ButtonType.Circle }) {
        Icon({ fixed: true, path: ICON_BACK })
      }
      .id(this.backId === '' ? undefined : this.backId)
      .flexShrink(0)
      .width(MIN_TOUCH)
      .height(MIN_TOUCH)
      .backgroundColor(Color.Transparent)
      .accessibilityText('返回')
      .enabled(this.canBack)
      .onClick((): void => this.onBack())
      Text(this.title)
        .id(this.titleId === '' ? undefined : this.titleId)
        .fontFamily(this.titleAsName ? this.fonts.name : this.fonts.title)
        .fontSize(FS_SECTION)
        .fontColor($r('app.color.text'))
        .layoutWeight(1)
        .maxFontScale(CHROME_MAX_FONT_SCALE)
        .maxLines(1)
        .minFontSize(FS_BODY)
        .maxFontSize(FS_SECTION)
        .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)
      this.trailing()
    }
    .width('100%')
    .padding({ left: 0, right: 12, top: 4, bottom: 8 })
    .backgroundColor($r('app.color.paper'))
  }
}
