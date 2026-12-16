/**
 * 反馈的限制：服务端拒收的边界，也是网页表单（rules.mjs）在浏览器里先行校验与压缩截图的依据，只定义在这里。
 * 附件规则按 kind 建模（当前仅开放 shot 截图；未来扩展问题 PDF/EPUB 文件时在 attachmentKinds 新增条目即可复用整条直传链路）。
 */
export const ATTACHMENT_KINDS = Object.freeze({
  shot: Object.freeze({
    maxCount: 3,
    maxBytes: 2 * 1024 * 1024,
    contentTypes: Object.freeze(['image/jpeg']),
    prefix: 'shot',
    ext: 'jpg',
  }),
});

export const LIMITS = Object.freeze({
  maxTextChars: 2000,
  maxContactChars: 100,
  maxShots: ATTACHMENT_KINDS.shot.maxCount,
  maxShotBytes: ATTACHMENT_KINDS.shot.maxBytes,
  shotLongEdge: 2000,
  shotQuality: 0.85,
  // 边缘函数仅接收极轻量的元数据 JSON（文件二进制直接走 OSS PostObject 直传，不经过边缘函数）。
  maxMetaBodyBytes: 64 * 1024,
  maxVersionChars: 32,
  maxTokenChars: 120,
  maxCommitTokenChars: 4096,
  maxTrapChars: 200,
  // 防机器人：从打开网页拿到令牌到提交少于 minFillMs 的悄悄丢弃；超过 maxFormAgeMs 需刷新。
  minFillMs: 3000,
  maxFormAgeMs: 24 * 60 * 60 * 1000,
  // 直传凭证与两步提交会话有效期：允许弱网手机上传及失败后原地重试。
  uploadUrlTtlSec: 300,
  commitTtlMs: 10 * 60 * 1000,
  // 通知邮件里私有 OSS 附件的临时查看链接有效期（阿里云 OSS V4 预签名 GET 上限 7 天 = 604800 秒）。
  mailLinkTtlSec: 7 * 24 * 60 * 60,
  perIpPerDay: 5,
  allPerDay: 100,
});
