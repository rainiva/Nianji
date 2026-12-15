import { bundleManager, common } from '@kit.AbilityKit';
import { privacyManager } from '@kit.AppGalleryKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { feedbackUrl, privacyPolicyUrl } from '../presentation/FeedbackLink';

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
    hilog.warn(0x0000, 'Nianji', 'version for feedback unavailable: %{public}s', error instanceof Error ? error.message : String(error));
  }
  await context.openLink(feedbackUrl(version));
}

/**
 * 用系统浏览器打开华为托管的《念迹隐私政策》。
 * 优先从系统隐私管理服务读取当前关联的托管网址；开发签名未关联或读取失败时回落到登记网址。
 */
export async function openPrivacyPolicyPage(context: common.UIAbilityContext): Promise<void> {
  let managedUrl: string | null = null;
  try {
    const info = privacyManager.getAppPrivacyMgmtInfo();
    const entry = info.privacyInfo.find(
      (item: privacyManager.AppPrivacyLink): boolean => item.type === privacyManager.AppPrivacyLinkType.PRIVACY_STATEMENT_LINK
    );
    managedUrl = entry?.url ?? null;
  } catch (error) {
    // 未关联托管服务（如调试签名，1006700003）时回落到已登记的托管网址。
    hilog.warn(0x0000, 'Nianji', 'managed privacy url unavailable: %{public}s', error instanceof Error ? error.message : String(error));
  }
  await context.openLink(privacyPolicyUrl(managedUrl));
}
