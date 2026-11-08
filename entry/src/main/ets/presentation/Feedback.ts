const FORM_URL: string = 'https://my.feishu.cn/share/base/form/shrcnvtVbgzG0RRSlHWQNJqJxLc';

/** Only the installed app version is passed to the feedback form. */
export function feedbackUrl(version: string): string {
  return `${FORM_URL}?prefill_${encodeURIComponent('版本号')}=${encodeURIComponent(version)}`;
}

/** Match the entire HTTPS authority, never a substring in a path or user-info. */
export function isFeedbackHost(url: string): boolean {
  // A restricted authority grammar keeps this platform-free and rejects credentials,
  // backslashes and control characters that browser URL normalization could reinterpret.
  if (/[\s\\]/.test(url)) return false;
  return /^https:\/\/(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)*feishu\.cn(?::[0-9]+)?(?:[/?#]|$)/i.test(url);
}
