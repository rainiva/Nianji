import { bundleManager, common } from '@kit.AbilityKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { feedbackUrl } from '../presentation/FeedbackLink';

/**
 * 用系统浏览器打开问题反馈网页（ADR-031）。openLink 不需要联网权限，网页由浏览器加载，App 不发任何请求。
 * 浏览器没能拉起时抛错，由帮助页提示。
 */
export async function openFeedbackPage(context: common.UIAbilityContext): Promise<void> {
  let version = '';
  try {
    version = bundleManager.getBundleInfoForSelfSync(bundleManager.BundleFlag.GET_BUNDLE_INFO_DEFAULT).versionName;
  } catch (error) {
    // 版本号只是附带信息：读不到时照常打开，网页上显示“未知”。
    hilog.warn(0x0000, 'Nianji', 'version for feedback unavailable: %{public}s', (error as Error).message);
  }
  await context.openLink(feedbackUrl(version));
}
