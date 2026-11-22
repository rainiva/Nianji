import { common } from '@kit.AbilityKit';
import { util } from '@kit.ArkTS';
import { LICENSE_READ_FAILED } from '../../presentation/Errors';
import { LoadFailure } from '../form/FormParts';
import { PageHeader } from '../form/PageHeader';
import {
  FS_BODY, GUTTER
} from '../Theme';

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
    } catch (_) { this.failure = LICENSE_READ_FAILED; }
  }

  build() {
    NavDestination() {
      Column() {
        PageHeader({
          title: '字体许可',
          onBack: (): void => { this.stack.pop('back'); },
        })
        if (this.failure !== null) {
          LoadFailure({ message: this.failure, onRetry: (): void => this.load() })
            .padding({ left: GUTTER, right: GUTTER })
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
