/** 服务端拒收的边界。前四项须与 App 的 presentation/Feedback.ts 一致（tests/feedback-limits.test.mjs）。 */
export const LIMITS = Object.freeze({
  maxTextChars: 2000,
  maxContactChars: 100,
  maxShots: 3,
  maxShotBytes: 2 * 1024 * 1024,
  maxBodyBytes: 9 * 1024 * 1024,
  maxVersionChars: 32,
  perIpPerDay: 5,
  allPerDay: 100,
});
