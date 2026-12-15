import type { common } from '@kit.AbilityKit';
import { UIContext, window } from '@kit.ArkUI';
import { hilog } from '@kit.PerformanceAnalysisKit';

/** 全屏沉浸式下的系统状态栏（top）与底部手势条（bottom）避让高度（单位 vp），由窗口事件唯一更新。 */
@ObservedV2
export class SafeAreaSignal {
  @Trace top: number = 0;
  @Trace bottom: number = 0;
  @Trace ready: boolean = false;
}

export const safeAreaSignal: SafeAreaSignal = new SafeAreaSignal();

/** 开启窗口全屏布局并监听系统避让区变化，让三主屏内容与毛玻璃真正穿透状态栏与手势条。 */
export function attachImmersiveWindow(uiContext: UIContext): () => void {
  const host = uiContext.getHostContext() as common.UIAbilityContext | undefined;
  if (host === undefined) {
    safeAreaSignal.ready = true;
    return (): void => {};
  }
  let attachedWindow: window.Window | null = null;
  let alive: boolean = true;
  const sync = (win: window.Window): void => {
    try {
      const sys = win.getWindowAvoidArea(window.AvoidAreaType.TYPE_SYSTEM);
      const nav = win.getWindowAvoidArea(window.AvoidAreaType.TYPE_NAVIGATION_INDICATOR);
      safeAreaSignal.top = uiContext.px2vp(sys.topRect.height);
      safeAreaSignal.bottom = uiContext.px2vp(nav.bottomRect.height);
    } catch (error) {
      hilog.error(0x0000, 'Nianji', 'read avoid area failed: %{public}s', error instanceof Error ? error.message : String(error));
    }
  };
  const onAvoidChange = (data: window.AvoidAreaOptions): void => {
    if (data.type === window.AvoidAreaType.TYPE_SYSTEM) {
      safeAreaSignal.top = uiContext.px2vp(data.area.topRect.height);
    } else if (data.type === window.AvoidAreaType.TYPE_NAVIGATION_INDICATOR) {
      safeAreaSignal.bottom = uiContext.px2vp(data.area.bottomRect.height);
    }
  };
  window.getLastWindow(host).then((win: window.Window): void => {
    if (!alive) return;
    attachedWindow = win;
    win.setWindowLayoutFullScreen(true).then((): void => {
      if (!alive) return;
      sync(win);
      safeAreaSignal.ready = true;
      try {
        win.on('avoidAreaChange', onAvoidChange);
      } catch (error) {
        hilog.error(0x0000, 'Nianji', 'watch avoid area failed: %{public}s', error instanceof Error ? error.message : String(error));
      }
    }).catch((error: Error): void => {
      hilog.error(0x0000, 'Nianji', 'setWindowLayoutFullScreen failed: %{public}s', error.message);
      if (alive) {
        sync(win);
        safeAreaSignal.ready = true;
      }
    });
  }).catch((error: Error): void => {
    hilog.error(0x0000, 'Nianji', 'getLastWindow failed: %{public}s', error.message);
    if (alive) safeAreaSignal.ready = true;
  });
  return (): void => {
    alive = false;
    if (attachedWindow !== null) {
      try {
        attachedWindow.off('avoidAreaChange', onAvoidChange);
      } catch {
        // 窗口销毁时忽略解绑异常
      }
      attachedWindow = null;
    }
  };
}
