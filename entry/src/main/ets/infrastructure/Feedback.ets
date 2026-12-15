import { accessibility } from '@kit.AccessibilityKit';
import { vibrator } from '@kit.SensorServiceKit';
import type { BusinessError } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';

/** 系统开启“减少动效”时，记数圈直接显示结果。 */
export function motionReduced(): boolean {
  return accessibility.isAnimationReduceEnabledSync();
}

/** 屏幕朗读开启时不能按住，“按住删除”改为双击即删。 */
export function screenReaderOn(): boolean {
  return accessibility.isScreenReaderOpenSync();
}

/** 保存成功的轻微震动。震动只是附加反馈，失败只记日志，不影响已保存的结果。 */
export function saveVibration(): void {
  const effect: string = vibrator.HapticFeedback.EFFECT_SOFT;
  try {
    if (!vibrator.isSupportEffectSync(effect)) return;
    vibrator.startVibration({ type: 'preset', effectId: effect, count: 1 }, { id: 0, usage: 'physicalFeedback' })
      .catch((error: BusinessError): void => {
        hilog.warn(0x0000, 'Nianji', 'vibration failed: %{public}d', error.code);
      });
  } catch (error) {
    hilog.warn(0x0000, 'Nianji', 'vibration failed: %{public}s', error instanceof Error ? error.message : String(error));
  }
}
