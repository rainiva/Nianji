/** 反馈的限制：服务端拒收的边界，也是网页表单（rules.mjs）在浏览器里先行校验与压缩截图的依据，只定义在这里。 */
export const LIMITS = Object.freeze({
  maxTextChars: 2000,
  maxContactChars: 100,
  maxShots: 3,
  maxShotBytes: 2 * 1024 * 1024,
  shotLongEdge: 2000,
  shotQuality: 0.85,
  maxBodyBytes: 9 * 1024 * 1024,
  maxVersionChars: 32,
  maxTokenChars: 100,
  maxTrapChars: 200,
  // 防机器人：从打开网页到提交少于 minFillMs 的悄悄丢弃；网页打开超过 maxFormAgeMs 要刷新后再发。
  minFillMs: 3000,
  maxFormAgeMs: 7 * 24 * 60 * 60 * 1000,
  perIpPerDay: 5,
  allPerDay: 100,
});
