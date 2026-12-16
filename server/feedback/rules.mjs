/**
 * 网页表单的规则（念迹 ADR-031 + ESA 零固定费直传演进）：草稿校验、元数据请求体、截图缩放尺寸与用户提示。
 * 浏览器与电脑端测试共用；限制只取自 limits.mjs。只带用户填写的内容、所选附件元信息与版本号，不带设备标识。
 */
import { LIMITS } from './limits.mjs';

const UNKNOWN_VERSION = '未知';

/**
 * 服务端每日限额拒收时回 429 并带这句说明。平台突发限流时也可能回 429 但不带它：
 * 那种只需稍后再点发送，不能说成“明天再试”。
 */
export const DAILY_LIMIT = 'daily limit reached';

/** draft: { text, contact, shots: [{ bytes, contentType? }] }；返回第一处问题，没有问题返回 null。 */
export function draftProblem(draft) {
  const text = draft.text.trim();
  if (text.length === 0) return 'TEXT_EMPTY';
  if (text.length > LIMITS.maxTextChars) return 'TEXT_TOO_LONG';
  if (text.includes('\uFFFD')) return 'TEXT_INVALID';
  const contact = draft.contact.trim();
  if (contact.length > LIMITS.maxContactChars) return 'CONTACT_TOO_LONG';
  if (contact.includes('\uFFFD')) return 'CONTACT_INVALID';
  if (draft.shots.length > LIMITS.maxShots) return 'TOO_MANY_SHOTS';
  return draft.shots.some(shot => shot.bytes <= 0 || shot.bytes > LIMITS.maxShotBytes) ? 'SHOT_TOO_LARGE' : null;
}

/** 校验提示显示在出问题的那一栏下方。 */
export function problemField(problem) {
  if (problem === 'TEXT_EMPTY' || problem === 'TEXT_TOO_LONG' || problem === 'TEXT_INVALID') return 'TEXT';
  if (problem === 'CONTACT_TOO_LONG' || problem === 'CONTACT_INVALID') return 'CONTACT';
  return 'SHOTS';
}

/** App 打开网页时只在网址上附带版本号 ?v=；直接打开网页时没有版本号，记为“未知”。按码点截断避免劈断 Emoji 代理对。 */
export function versionFrom(search) {
  const raw = (new URLSearchParams(search).get('v') ?? '').trim();
  const value = Array.from(raw).slice(0, LIMITS.maxVersionChars).join('');
  return value.length > 0 && !value.includes('\uFFFD') ? value : UNKNOWN_VERSION;
}

/** 第一阶段 /v1/feedback/prepare 请求体：仅传正文、联系方式、附件元数据（不含二进制/Base64）、版本、令牌与陷阱栏。 */
export function prepareBody(draft, version, token, trap) {
  return JSON.stringify({
    version,
    text: draft.text.trim(),
    contact: draft.contact.trim(),
    attachments: draft.shots.map(shot => ({
      kind: 'shot',
      contentType: shot.contentType || 'image/jpeg',
      size: shot.bytes,
    })),
    token,
    trap,
  });
}

/** 第二阶段 /v1/feedback/commit 请求体：提交已确认上传完成的正文与服务端签发的 commitToken。 */
export function commitBody(draft, version, commitToken) {
  return JSON.stringify({
    version,
    text: draft.text.trim(),
    contact: draft.contact.trim(),
    commitToken,
  });
}

/** 校验服务端下发的 OSS 直传地址：仅允许标准 HTTPS 阿里云 OSS 桶域名，拒绝任意外跳。 */
export function isSafeOssUploadUrl(url) {
  return typeof url === 'string' && /^https:\/\/[a-z0-9][a-z0-9-]{1,61}[a-z0-9]\.oss-[a-z0-9-]+\.aliyuncs\.com\/?$/.test(url);
}

/** status 为 null 表示请求没有到达服务器（没网、超时）；message 是回复正文里的 message，读不出为 null。 */
export function sendOutcome(status, message = null) {
  if (status === null) return 'OFFLINE';
  if (status === 200 || status === 201 || status === 202) return 'OK';
  if (status === 429) return message === DAILY_LIMIT ? 'RATE_LIMITED' : 'BUSY';
  if (status === 410) return 'EXPIRED';
  if (status === 400 || status === 413 || status === 415) return 'REJECTED';
  return 'SERVER';
}

const grouped = (n) => n.toLocaleString('en-US');

export function feedbackMessage(reason) {
  switch (reason) {
    case 'TEXT_EMPTY': return '先写下反馈内容';
    case 'TEXT_TOO_LONG': return `反馈内容最多 ${grouped(LIMITS.maxTextChars)} 字`;
    case 'TEXT_INVALID': return '反馈内容含无法识别字符，请检查后重试';
    case 'CONTACT_TOO_LONG': return `联系方式最多 ${LIMITS.maxContactChars} 字`;
    case 'CONTACT_INVALID': return '联系方式含无法识别字符，请检查后重试';
    case 'TOO_MANY_SHOTS': return `最多附 ${LIMITS.maxShots} 张截图`;
    case 'SHOT_TOO_LARGE': return '这张图太大或无法读取，请换一张';
    case 'OK': return '反馈已收到，谢谢';
    case 'OFFLINE': return '暂未发出，请检查网络后重试';
    case 'TOKEN_READY': return '网络已恢复，请再点一次发送';
    case 'RATE_LIMITED': return '今日反馈次数已满，请明天再试';
    case 'BUSY': return '当前服务器正忙，请稍后重试';
    case 'REJECTED': return '暂无法提交，请检查内容或截图';
    case 'EXPIRED': return '页面已过期，请先复制文字后刷新';
    default: return '暂时无法发送，请稍后重试';
  }
}

export function hasUnsent(draft) {
  return draft.text.trim().length > 0 || draft.contact.trim().length > 0 || draft.shots.length > 0;
}

/** 按长边缩到 longEdge 以内，保持比例，不放大，且宽高至少为 1 像素。 */
export function fitWithin(width, height, longEdge) {
  const scale = Math.min(1, longEdge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
