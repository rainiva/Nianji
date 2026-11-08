import { bundleManager } from '@kit.AbilityKit';
import { errorMessage } from '../../presentation/Errors';
import { Icon, ICON_BACK, ICON_CHEVRON } from '../Icon';
import { FONT_KAI, FS_BODY, FS_NAME, FS_NOTE, FS_SECTION, FS_TITLE, GUTTER, MIN_TOUCH } from '../Theme';

@ComponentV2
export struct AboutPage {
  @Param stack: NavPathStack = new NavPathStack();
  @Local version: string = '';
  @Local failure: string | null = null;

  private load(): void {
    this.failure = null;
    try {
      this.version = bundleManager.getBundleInfoForSelfSync(bundleManager.BundleFlag.GET_BUNDLE_INFO_DEFAULT).versionName;
    } catch (error) { this.failure = errorMessage(error as Error, 'LOAD'); }
  }

  build() {
    NavDestination() {
      Column() {
        Row({ space: 4 }) {
          Button({ type: ButtonType.Circle }) { Icon({ path: ICON_BACK }) }
            .width(MIN_TOUCH).height(MIN_TOUCH).backgroundColor(Color.Transparent).accessibilityText('返回')
            .onClick((): void => { this.stack.pop('back'); })
          Text('关于与隐私').fontFamily(FONT_KAI).fontSize(FS_SECTION).fontColor($r('app.color.text')).layoutWeight(1)
        }.width('100%').padding({ left: 12, right: 12, top: 4, bottom: 8 })
        Scroll() {
          Column({ space: 16 }) {
            Text('念迹').fontFamily(FONT_KAI).fontSize(FS_TITLE).fontColor($r('app.color.text')).width('100%')
            Text(this.version).fontSize(FS_NOTE).fontColor($r('app.color.muted')).width('100%')
            if (this.failure !== null) {
              Text(this.failure).fontSize(FS_BODY).fontColor($r('app.color.danger')).width('100%')
              Button('重试').height(MIN_TOUCH).backgroundColor(Color.Transparent).fontColor($r('app.color.ink'))
                .onClick((): void => this.load())
            }
            Text('念迹只在本机保存记录，不联网、不需要账号，不收集任何数据。')
              .fontSize(FS_BODY).fontColor($r('app.color.text')).width('100%').padding({ top: 12, bottom: 24 })
            Row({ space: 8 }) {
              Column({ space: 6 }) {
                Text('字体许可').fontFamily(FONT_KAI).fontSize(FS_NAME).fontColor($r('app.color.text'))
                Text('霞鹜文楷 · SIL OFL 1.1').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
              }.layoutWeight(1).alignItems(HorizontalAlign.Start)
              Icon({ path: ICON_CHEVRON, iconSize: 20, color: $r('app.color.muted') })
            }.id('about-license').width('100%').constraintSize({ minHeight: MIN_TOUCH })
              .padding({ top: 12, bottom: 12 }).onClick((): void => { this.stack.pushPathByName('license', ''); })
          }.width('100%').alignItems(HorizontalAlign.Start)
            .padding({ left: GUTTER, right: GUTTER, top: 24, bottom: 28 })
        }.id('about-list').width('100%').layoutWeight(1).align(Alignment.Top).scrollBar(BarState.Off)
      }.width('100%').height('100%')
    }.hideTitleBar(true).backgroundColor($r('app.color.paper'))
      .onShown((): void => this.load())
      .onBackPressed((): boolean => { this.stack.pop('back'); return true; })
  }
}
