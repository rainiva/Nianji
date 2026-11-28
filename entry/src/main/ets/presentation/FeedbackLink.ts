/**
 * 问题反馈网页（ADR-031）：App 本身不联网，只用系统浏览器打开这一页；网址只附带版本号，不带设备标识。
 * 这是 App 里唯一的网址字面量（tests/feedback-boundary.test.mjs 守护）。
 */
const FEEDBACK_PAGE: string = 'https://feedback.ibooks.cc/';

/** 版本号读不到时传空串，网页上显示为“未知”。 */
export function feedbackUrl(version: string): string {
  return version === '' ? FEEDBACK_PAGE : `${FEEDBACK_PAGE}?v=${encodeURIComponent(version)}`;
}
