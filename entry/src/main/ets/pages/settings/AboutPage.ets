import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { openPrivacyPolicyPage } from '../../infrastructure/FeedbackLink';
import { SafeAreaSignal, safeAreaSignal } from '../../infrastructure/SafeAreaSignal';
import { bundleManager, common } from '@kit.AbilityKit';
import { FEEDBACK_OPEN_FAILED, VERSION_READ_FAILED } from '../../presentation/Errors';
import { FieldNote, LinkRow, LoadFailure } from '../form/FormParts';
import { PageHeader } from '../form/PageHeader';
import { LotusMark } from '../today/LotusMark';
import {
  FS_NOTE, FS_TITLE, GUTTER, RADIUS_CARD, SPACE_L, SPACE_M, SPACE_S, SPACE_XS, TAB_GUTTER
} from '../Theme';

const ABOUT_LOTUS_SIZE: number = 88;

/** 关于与隐私：扉页与隐私说明印于宣纸保持书页呼吸感，底部“隐私政策”与“字体许可”收进润玉轻卡。 */
@ComponentV2
export struct AboutPage {
  @Local fonts: FontSignal = fontSignal;
  @Local safeArea: SafeAreaSignal = safeAreaSignal;
  @Param stack: NavPathStack = new NavPathStack();
  @Local version: string = '';
  @Local failure: string | null = null;
  @Local openFailed: boolean = false;
  @Local headerHeight: number = 60 + safeAreaSignal.top;
  @Local topFog: boolean = false;
  private scroller: Scroller = new Scroller();

  private updateFog(): void {
    const offset = this.scroller.currentOffset();
    if (offset === undefined) return;
    const next = offset.yOffset > 2;
    if (next !== this.topFog) this.topFog = next;
  }

  private load(): void {
    this.failure = null;
    this.openFailed = false;
    try {
      this.version = bundleManager.getBundleInfoForSelfSync(bundleManager.BundleFlag.GET_BUNDLE_INFO_DEFAULT).versionName;
    } catch (_) { this.failure = VERSION_READ_FAILED; }
  }

  private async openPrivacyPolicy(): Promise<void> {
    this.openFailed = false;
    try {
      await openPrivacyPolicyPage(this.getUIContext().getHostContext() as common.UIAbilityContext);
    } catch (_) {
      this.openFailed = true;
    }
  }

  build() {
    NavDestination() {
      Stack({ alignContent: Alignment.Top }) {
        Scroll(this.scroller) {
          Column() {
            Column().width('100%').height(this.headerHeight).accessibilityLevel('no')
            Column({ space: SPACE_M }) {
              // 扉页：竖版组合（莲花、名称、口号）居中，下面是版本号。莲花用应用内同一组花瓣与主色。
              Column({ space: SPACE_XS }) {
                LotusMark({ state: 'PARTIAL', markSize: ABOUT_LOTUS_SIZE, label: '' }).accessibilityLevel('no')
                Text('念迹').fontFamily(this.fonts.title).fontSize(FS_TITLE).fontColor($r('app.color.ink'))
                  .margin({ top: SPACE_S })
                Text('念念有迹，久久成章').fontFamily(this.fonts.title).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
                  .letterSpacing(2)
                Text(this.version === '' ? '' : `版本 ${this.version}`).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
                  .margin({ top: SPACE_M })
              }
              .id('about-brand').width('100%').alignItems(HorizontalAlign.Center).padding({ top: SPACE_M, bottom: SPACE_S })
              .accessibilityGroup(true).accessibilityText(this.version === '' ? '念迹，念念有迹，久久成章' : `念迹，念念有迹，久久成章，版本 ${this.version}`)

              // 居中极淡短细线，替代生硬的通宽横线。
              Row() {
                Row().width(40).height(1).backgroundColor($r('app.color.rule'))
              }.width('100%').justifyContent(FlexAlign.Center).padding({ top: SPACE_XS, bottom: SPACE_XS })

              if (this.failure !== null) {
                LoadFailure({ message: this.failure, onRetry: (): void => this.load() })
              }
              Text('无需账号 · App 本身不联网 · 记录仅存本机')
                .fontSize(FS_NOTE)
                .lineHeight(FS_NOTE * 1.6)
                .fontColor($r('app.color.muted'))
                .textAlign(TextAlign.Center)
                .width('100%')
                .padding({ left: GUTTER - TAB_GUTTER, right: GUTTER - TAB_GUTTER, bottom: SPACE_XS })

              // 底部“隐私政策”与“字体许可”收进同一张润玉轻卡，行间用 1vp 矩形细线（禁用隐式动画防闪蓝）。
              Column() {
                LinkRow({ rowId: 'about-privacy', title: '隐私政策', note: '在浏览器中查看完整声明',
                  inCard: true, onOpen: (): void => { this.openPrivacyPolicy(); } })
                Row() {
                  Row().width('100%').height(1).backgroundColor($r('app.color.rule')).animation(null)
                }.width('100%').padding({ left: SPACE_M, right: SPACE_M })
                LinkRow({ rowId: 'about-license', title: '字体许可', note: '霞鹜文楷 · SIL OFL 1.1',
                  inCard: true, onOpen: (): void => { this.stack.pushPathByName('license', ''); } })
              }
              .width('100%')
              .margin({ top: SPACE_S })
              .backgroundColor($r('app.color.surface'))
              .borderRadius(RADIUS_CARD)
              .border({ width: 1, color: $r('app.color.card_border'), radius: RADIUS_CARD })
              .clip(true)

              FieldNote({ text: this.openFailed ? FEEDBACK_OPEN_FAILED : null, tone: 'ERROR' })
                .width('100%')
                .padding({ left: GUTTER - TAB_GUTTER, right: GUTTER - TAB_GUTTER })
            }
            .width('100%').alignItems(HorizontalAlign.Start)
            .padding({ left: TAB_GUTTER, right: TAB_GUTTER, top: SPACE_S, bottom: this.safeArea.bottom + SPACE_L })
          }.width('100%').alignItems(HorizontalAlign.Start)
        }
        .id('about-list').width('100%').height('100%').align(Alignment.Top).scrollBar(BarState.Off)
        .edgeEffect(EdgeEffect.Spring, { alwaysEnabled: true })
        .onDidScroll((): void => this.updateFog())

        PageHeader({
          title: '关于与隐私',
          fog: true,
          topFog: this.topFog,
          onHeaderHeight: (height: number): void => { this.headerHeight = height; },
          onBack: (): void => { this.stack.pop('back'); },
        })
      }.width('100%').height('100%')
    }.hideTitleBar(true).backgroundColor($r('app.color.paper'))
      .onReady((): void => { this.headerHeight = 60 + this.safeArea.top; })
      .onShown((): void => this.load())
      .onBackPressed((): boolean => { this.stack.pop('back'); return true; })
  }
}
