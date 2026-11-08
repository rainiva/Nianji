import { common } from '@kit.AbilityKit';
import { util } from '@kit.ArkTS';
import { errorMessage } from '../../presentation/Errors';
import { Icon, ICON_BACK } from '../Icon';
import { FONT_KAI, FS_BODY, FS_SECTION, GUTTER, MIN_TOUCH } from '../Theme';

@ComponentV2
export struct LicensePage {
  @Param stack: NavPathStack = new NavPathStack();
  @Local license: string = '';
  @Local failure: string | null = null;

  private load(): void {
    this.failure = null;
    try {
      const context = this.getUIContext().getHostContext() as common.Context;
      const bytes = context.resourceManager.getRawFileContentSync('fonts/OFL.txt');
      this.license = new util.TextDecoder('utf-8').decodeToString(bytes);
    } catch (error) { this.failure = errorMessage(error as Error, 'LOAD'); }
  }

  build() {
    NavDestination() {
      Column() {
        Row({ space: 4 }) {
          Button({ type: ButtonType.Circle }) { Icon({ path: ICON_BACK }) }
            .width(MIN_TOUCH).height(MIN_TOUCH).backgroundColor(Color.Transparent).accessibilityText('返回')
            .onClick((): void => { this.stack.pop('back'); })
          Text('字体许可').fontFamily(FONT_KAI).fontSize(FS_SECTION).fontColor($r('app.color.text')).layoutWeight(1)
        }.width('100%').padding({ left: 12, right: 12, top: 4, bottom: 8 })
        if (this.failure !== null) {
          Row({ space: 8 }) {
            Text(this.failure).fontSize(FS_BODY).fontColor($r('app.color.danger')).layoutWeight(1)
            Button('重试').height(MIN_TOUCH).backgroundColor(Color.Transparent).fontColor($r('app.color.ink'))
              .onClick((): void => this.load())
          }.padding({ left: GUTTER, right: GUTTER })
        }
        Scroll() {
          Text(this.license).id('license-text').fontSize(FS_BODY).fontColor($r('app.color.text'))
            .width('100%').padding({ left: GUTTER, right: GUTTER, top: 16, bottom: 28 })
        }.id('license-scroll').width('100%').layoutWeight(1).align(Alignment.Top).scrollBar(BarState.Off)
      }.width('100%').height('100%')
    }.hideTitleBar(true).backgroundColor($r('app.color.paper'))
      .onShown((): void => this.load())
      .onBackPressed((): boolean => { this.stack.pop('back'); return true; })
  }
}
