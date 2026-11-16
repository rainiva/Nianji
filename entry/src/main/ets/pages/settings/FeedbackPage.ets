import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { bundleManager } from '@kit.AbilityKit';
import webview from '@ohos.web.webview';
import { feedbackUrl, isFeedbackHost } from '../../presentation/Feedback';
import { errorMessage } from '../../presentation/Errors';
import { LoadFailure } from '../form/FormParts';
import { Icon, ICON_BACK } from '../Icon';
import {
  FS_NOTE, FS_SECTION, GUTTER, MIN_TOUCH, SPACE_XS
} from '../Theme';

@ComponentV2
export struct FeedbackPage {
  @Local fonts: FontSignal = fontSignal;
  @Param stack: NavPathStack = new NavPathStack();
  @Local url: string = '';
  @Local loading: boolean = true;
  @Local failure: string | null = null;
  private controller: webview.WebviewController = new webview.WebviewController();
  private attached: boolean = false;

  aboutToAppear(): void {
    this.prepare();
  }

  private prepare(): void {
    this.failure = null;
    this.loading = true;
    try {
      const version = bundleManager.getBundleInfoForSelfSync(bundleManager.BundleFlag.GET_BUNDLE_INFO_DEFAULT).versionName;
      this.url = feedbackUrl(version);
    } catch (error) {
      this.loading = false;
      this.failure = errorMessage(error as Error, 'LOAD');
    }
  }

  private loadFailed(): void {
    this.loading = false;
    this.failure = '没有打开表单，请检查网络后重试';
  }

  private retry(): void {
    if (this.url === '') {
      this.prepare();
    } else if (this.attached) {
      this.failure = null;
      this.loading = true;
      this.controller.refresh();
    }
  }

  private back(): void {
    // The controller cannot be queried before ArkWeb attaches it; early back still exits.
    if (this.attached && this.controller.accessBackward()) {
      this.failure = null;
      this.controller.backward();
    } else {
      this.stack.pop('back');
    }
  }

  build() {
    NavDestination() {
      Column() {
        Row({ space: SPACE_XS }) {
          Button({ type: ButtonType.Circle }) { Icon({ fixed: true, path: ICON_BACK }) }
            .id('feedback-back').width(MIN_TOUCH).height(MIN_TOUCH)
            .backgroundColor(Color.Transparent).accessibilityText('返回')
            .onClick((): void => this.back())
          Text('问题反馈').id('feedback-title').fontFamily(this.fonts.title).fontSize(FS_SECTION)
            .fontColor($r('app.color.text')).layoutWeight(1)
        }.width('100%').padding({ left: 12, right: 12, top: 4, bottom: 8 })
        if (this.loading) {
          Text('正在打开飞书表单…').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
            .width('100%').padding({ left: GUTTER, right: GUTTER, bottom: 8 })
        }
        if (this.failure !== null) {
          LoadFailure({ message: this.failure, retryId: 'feedback-retry', onRetry: (): void => this.retry() })
            .padding({ left: GUTTER, right: GUTTER })
        }
        if (this.url !== '') {
          // Keep Web mounted on failure so retry and back retain the same controller/history.
          Web({ src: this.url, controller: this.controller })
            .width('100%').layoutWeight(1)
            .visibility(this.failure === null ? Visibility.Visible : Visibility.Hidden)
            .fileAccess(false).geolocationAccess(false).multiWindowAccess(false)
            .onControllerAttached((): void => { this.attached = true; })
            .onLoadIntercept((event): boolean => {
              return event.data.isMainFrame() && !isFeedbackHost(event.data.getRequestUrl());
            })
            .onPageBegin((): void => { this.loading = true; this.failure = null; })
            .onPageEnd((): void => { this.loading = false; })
            .onErrorReceive((event): void => {
              if (event.request.isMainFrame()) this.loadFailed();
            })
            .onHttpErrorReceive((event): void => {
              if (event.request.isMainFrame()) this.loadFailed();
            })
        }
      }.width('100%').height('100%')
    }.hideTitleBar(true).backgroundColor($r('app.color.paper'))
      .onBackPressed((): boolean => { this.back(); return true; })
  }
}
