/**
 * 网页表单的规则（ADR-031）：草稿校验、请求体、截图缩放尺寸与给用户看的结果。
 * 浏览器与电脑端测试共用；限制只取自 limits.mjs。只带用户填写的内容、所选截图与版本号，不带设备标识。
 */
import { LIMITS } from './limits.mjs';

const UNKNOWN_VERSION = '未知';

/**
 * 服务端每日限额拒收时回 429 并带这句说明。函数计算实例占满时平台也回 429（不排队），但不带它：
 * 那种只需稍后再点发送，不能说成“明天再试”。
 */
export const DAILY_LIMIT = 'daily limit reached';

/** draft: { text, contact, shots: [{ bytes, base64 }] }；返回第一处问题，没有问题返回 null。 */
export function draftProblem(draft) {
  const text = draft.text.trim();
  if (text.length === 0) return 'TEXT_EMPTY';
  if (text.length > LIMITS.maxTextChars) return 'TEXT_TOO_LONG';
  if (draft.contact.trim().length > LIMITS.maxContactChars) return 'CONTACT_TOO_LONG';
  if (draft.shots.length > LIMITS.maxShots) return 'TOO_MANY_SHOTS';
  return draft.shots.some(shot => shot.bytes > LIMITS.maxShotBytes) ? 'SHOT_TOO_LARGE' : null;
}

/** 校验提示显示在出问题的那一栏下方。 */
export function problemField(problem) {
  if (problem === 'TEXT_EMPTY' || problem === 'TEXT_TOO_LONG') return 'TEXT';
  if (problem === 'CONTACT_TOO_LONG') return 'CONTACT';
  return 'SHOTS';
}

/** App 打开网页时只在网址上附带版本号 ?v=；直接打开网页时没有版本号，记为“未知”。 */
export function versionFrom(search) {
  const value = (new URLSearchParams(search).get('v') ?? '').trim().slice(0, LIMITS.maxVersionChars);
  return value.length > 0 ? value : UNKNOWN_VERSION;
}

/** 调用前须已通过 draftProblem。token 是打开网页时服务端签发的令牌，trap 是陷阱栏的内容（真人留空）。 */
export function feedbackBody(draft, version, token, trap) {
  return JSON.stringify({
    version,
    text: draft.text.trim(),
    contact: draft.contact.trim(),
    shots: draft.shots.map(shot => shot.base64),
    token,
    trap,
  });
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

const KEPT = '，已填的内容还在';
const grouped = (n) => n.toLocaleString('en-US');

export function feedbackMessage(reason) {
  switch (reason) {
    case 'TEXT_EMPTY': return '先写下反馈内容';
    case 'TEXT_TOO_LONG': return `反馈内容最多 ${grouped(LIMITS.maxTextChars)} 字`;
    case 'CONTACT_TOO_LONG': return `联系方式最多 ${LIMITS.maxContactChars} 字`;
    case 'TOO_MANY_SHOTS': return `最多附 ${LIMITS.maxShots} 张截图`;
    case 'SHOT_TOO_LARGE': return '这张图太大或无法读取，请换一张';
    case 'OK': return '反馈已收到，谢谢';
    case 'OFFLINE': return `没有发出去，请检查网络后再试${KEPT}`;
    case 'RATE_LIMITED': return `今天发送的次数太多了，请明天再试${KEPT}`;
    case 'BUSY': return `服务器正忙，请稍后再试${KEPT}`;
    case 'REJECTED': return `服务器没有接收这条反馈，请检查截图后再试${KEPT}`;
    case 'EXPIRED': return '这个页面打开太久了，请先复制已填的文字，刷新页面后再发';
    default: return `服务器暂时出错，请稍后再试${KEPT}`;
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
