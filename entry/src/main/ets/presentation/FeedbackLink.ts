/**
 * App 外链登记（ADR-031）：App 本身不联网，仅经系统浏览器打开登记网页，不带设备标识。
 * 所有网址字面量集中登记在此处（tests/feedback-boundary.test.mjs 守护）：
 * 1. 问题反馈网页（仅附带版本号）
 * 2. 华为隐私托管生成的《念迹隐私政策》兜底网址（优先使用系统 privacyManager 动态返回的托管网址）
 */
const FEEDBACK_PAGE: string = 'https://feedback.ibooks.cc/';
const PRIVACY_POLICY_PAGE: string = 'https://agreement-drcn.hispace.dbankcloud.cn/index.html?lang=zh&agreementId=2099202333559757568';

/** 版本号读不到时传空串，网页上显示为“未知”。 */
export function feedbackUrl(version: string): string {
  return version === '' ? FEEDBACK_PAGE : `${FEEDBACK_PAGE}?v=${encodeURIComponent(version)}`;
}

/** 优先采用系统隐私管理服务返回的 https 托管网址；未关联或非法时回落到已登记的托管网址。 */
export function privacyPolicyUrl(managedUrl?: string | null): string {
  const candidate = managedUrl?.trim() ?? '';
  return /^https:\/\/\S+$/i.test(candidate) ? candidate : PRIVACY_POLICY_PAGE;
}
