import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { bundleManager } from '@kit.AbilityKit';
import { VERSION_READ_FAILED } from '../../presentation/Errors';
import { LinkRow, LoadFailure } from '../form/FormParts';
import { PageHeader } from '../form/PageHeader';
import { LotusMark } from '../today/LotusMark';
import {
  FS_BODY, FS_NOTE, FS_TITLE, GUTTER, SPACE_M, SPACE_S, SPACE_XS
} from '../Theme';

const ABOUT_LOTUS_SIZE: number = 88;

@ComponentV2
export struct AboutPage {
  @Local fonts: FontSignal = fontSignal;
  @Param stack: NavPathStack = new NavPathStack();
  @Local version: string = '';
  @Local failure: string | null = null;

  private load(): void {
    this.failure = null;
    try {
      this.version = bundleManager.getBundleInfoForSelfSync(bundleManager.BundleFlag.GET_BUNDLE_INFO_DEFAULT).versionName;
    } catch (_) { this.failure = VERSION_READ_FAILED; }
  }

  build() {
    NavDestination() {
      Column() {
        PageHeader({
          title: '关于与隐私',
          onBack: (): void => { this.stack.pop('back'); },
        })
        Scroll() {
          Column({ space: SPACE_M }) {
            // 扉页：竖版组合（莲花、名称、口号）居中，下面是版本号。莲花用应用内同一组花瓣与主色。
            Column({ space: SPACE_XS }) {
              LotusMark({ state: 'PARTIAL', markSize: ABOUT_LOTUS_SIZE, label: '', brandSeam: true }).accessibilityLevel('no')
              Text('念迹').fontFamily(this.fonts.title).fontSize(FS_TITLE).fontColor($r('app.color.ink'))
                .margin({ top: SPACE_S })
              Text('念念有迹，久久成章').fontFamily(this.fonts.title).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
                .letterSpacing(2)
              Text(this.version === '' ? '' : `版本 ${this.version}`).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
                .margin({ top: SPACE_M })
            }
            .id('about-brand').width('100%').alignItems(HorizontalAlign.Center).padding({ top: SPACE_M, bottom: SPACE_M })
            .accessibilityGroup(true).accessibilityText(this.version === '' ? '念迹，念念有迹，久久成章' : `念迹，念念有迹，久久成章，版本 ${this.version}`)
            Divider().strokeWidth(1).color($r('app.color.rule'))
            if (this.failure !== null) {
              LoadFailure({ message: this.failure, onRetry: (): void => this.load() })
            }
            Text('记录只保存在本机，不需要账号，念迹不收集数据。')
              .fontSize(FS_BODY).fontColor($r('app.color.text')).width('100%')
            Text('“问题反馈”会联网，把你填写的内容、所选截图和版本号发到念迹的服务器，再以邮件转给开发者，不附带任何设备标识。')
              .fontSize(FS_BODY).fontColor($r('app.color.text')).width('100%').padding({ bottom: 12 })
            Divider().strokeWidth(1).color($r('app.color.rule'))
            LinkRow({ rowId: 'about-license', title: '字体许可', note: '霞鹜文楷 · SIL OFL 1.1',
              onOpen: (): void => { this.stack.pushPathByName('license', ''); } })
          }.width('100%').alignItems(HorizontalAlign.Start)
            .padding({ left: GUTTER, right: GUTTER, top: 24, bottom: 28 })
        }.id('about-list').width('100%').layoutWeight(1).align(Alignment.Top).scrollBar(BarState.Off)
      }.width('100%').height('100%')
    }.hideTitleBar(true).backgroundColor($r('app.color.paper'))
      .onShown((): void => this.load())
      .onBackPressed((): boolean => { this.stack.pop('back'); return true; })
  }
}
