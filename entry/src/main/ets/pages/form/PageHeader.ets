import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { SafeAreaSignal, safeAreaSignal } from '../../infrastructure/SafeAreaSignal';
import { CHROME_MAX_FONT_SCALE } from '../../presentation/TextScale';
import { EdgeFog } from '../EdgeFog';
import { Icon, ICON_BACK } from '../Icon';
import { FOG_TAIL, FS_BODY, FS_SECTION, MIN_TOUCH, SPACE_XS } from '../Theme';

@Builder
function emptyTrailing(): void {}

/** 带返回箭头的整页共用页头：箭头笔画与正文左缘对齐，页名按页头上限放大、单行放不下时缩小；开启 fog 后叠接顶部渐进羽化雾。 */
@ComponentV2
export struct PageHeader {
  @Local fonts: FontSignal = fontSignal;
  @Local safeArea: SafeAreaSignal = safeAreaSignal;
  @Require @Param title: string;
  @Param titleAsName: boolean = false;
  @Param backId: string = '';
  @Param titleId: string = '';
  @Param canBack: boolean = true;
  @Param fog: boolean = false;
  @Param topFog: boolean = false;
  @Event onBack: () => void = (): void => {};
  @Event onHeaderHeight: (height: number) => void = (): void => {};
  @BuilderParam trailing: () => void = emptyTrailing;
  @Local measuredHeight: number = 60 + safeAreaSignal.top;

  @Builder
  headerRow(): void {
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
    .padding({ left: 0, right: 12, top: 4 + this.safeArea.top, bottom: 8 })
    .backgroundColor(this.fog ? Color.Transparent : $r('app.color.paper'))
    .onAreaChange((oldArea: Area, newArea: Area): void => {
      const next = Number(newArea.height);
      if (next > 0 && Math.abs(next - this.measuredHeight) > 0.5) {
        this.measuredHeight = next;
        this.onHeaderHeight(next);
      }
    })
  }

  build() {
    if (this.fog) {
      Stack({ alignContent: Alignment.Top }) {
        Column() {
          EdgeFog({ edge: 'TOP', active: this.topFog })
        }
        .width('100%')
        .height(this.measuredHeight + FOG_TAIL)
        .hitTestBehavior(HitTestMode.None)
        this.headerRow()
      }
      .width('100%')
      .hitTestBehavior(HitTestMode.Transparent)
    } else {
      this.headerRow()
    }
  }
}
