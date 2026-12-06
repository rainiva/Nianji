import { common } from '@kit.AbilityKit';
import { util } from '@kit.ArkTS';
import { SafeAreaSignal, safeAreaSignal } from '../../infrastructure/SafeAreaSignal';
import { LICENSE_READ_FAILED } from '../../presentation/Errors';
import { LoadFailure } from '../form/FormParts';
import { PageHeader } from '../form/PageHeader';
import {
  FS_BODY, GUTTER
} from '../Theme';

@ComponentV2
export struct LicensePage {
  @Local safeArea: SafeAreaSignal = safeAreaSignal;
  @Param stack: NavPathStack = new NavPathStack();
  @Local license: string = '';
  @Local failure: string | null = null;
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
    try {
      const context = this.getUIContext().getHostContext() as common.Context;
      const bytes = context.resourceManager.getRawFileContentSync('fonts/OFL.txt');
      this.license = new util.TextDecoder('utf-8').decodeToString(bytes);
    } catch (_) { this.failure = LICENSE_READ_FAILED; }
  }

  build() {
    NavDestination() {
      Stack({ alignContent: Alignment.Top }) {
        Scroll(this.scroller) {
          Column() {
            Column().width('100%').height(this.headerHeight).accessibilityLevel('no')
            if (this.failure !== null) {
              LoadFailure({ message: this.failure, onRetry: (): void => this.load() })
                .padding({ left: GUTTER, right: GUTTER })
            }
            Text(this.license).id('license-text').fontSize(FS_BODY).fontColor($r('app.color.text'))
              .width('100%').padding({ left: GUTTER, right: GUTTER, top: 16, bottom: this.safeArea.bottom + 28 })
          }.width('100%').alignItems(HorizontalAlign.Start)
        }
        .id('license-scroll').width('100%').height('100%').align(Alignment.Top).scrollBar(BarState.Off)
        .edgeEffect(EdgeEffect.Spring, { alwaysEnabled: true })
        .onDidScroll((): void => this.updateFog())

        PageHeader({
          title: '字体许可',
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
