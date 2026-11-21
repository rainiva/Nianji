/**
 * 问题反馈的规则（产品“设置 · 关于”，ADR-031）：限制、草稿校验、请求体与给用户看的结果。
 * 只带用户填写的内容、所选截图与版本号，不带设备标识。服务端 server/feedback/limits.mjs
 * 与这里的数值由 tests/feedback-limits.test.mjs 核对一致。
 */
import { grouped } from './Format';

export interface FeedbackLimits {
  maxTextChars: number;
  maxContactChars: number;
  maxShots: number;
  shotLongEdge: number;
  shotQuality: number;
  maxShotBytes: number;
}

export const FEEDBACK_LIMITS: FeedbackLimits = {
  maxTextChars: 2000,
  maxContactChars: 100,
  maxShots: 3,
  shotLongEdge: 2000,
  shotQuality: 85,
  maxShotBytes: 2 * 1024 * 1024,
};

/** 一张已压缩的截图：bytes 是 JPEG 字节数（限额按它算），base64 是要发送的内容。 */
export interface FeedbackShot {
  bytes: number;
  base64: string;
}

export interface FeedbackDraft {
  text: string;
  contact: string;
  shots: FeedbackShot[];
}

export type DraftProblem =
  'TEXT_EMPTY' | 'TEXT_TOO_LONG' | 'CONTACT_TOO_LONG' | 'TOO_MANY_SHOTS' | 'SHOT_TOO_LARGE';
export type SendOutcome = 'OK' | 'OFFLINE' | 'RATE_LIMITED' | 'REJECTED' | 'SERVER';

export function draftProblem(draft: FeedbackDraft): DraftProblem | null {
  const text = draft.text.trim();
  if (text.length === 0) return 'TEXT_EMPTY';
  if (text.length > FEEDBACK_LIMITS.maxTextChars) return 'TEXT_TOO_LONG';
  if (draft.contact.trim().length > FEEDBACK_LIMITS.maxContactChars) return 'CONTACT_TOO_LONG';
  if (draft.shots.length > FEEDBACK_LIMITS.maxShots) return 'TOO_MANY_SHOTS';
  return draft.shots.some((shot: FeedbackShot): boolean => shot.bytes > FEEDBACK_LIMITS.maxShotBytes)
    ? 'SHOT_TOO_LARGE' : null;
}

interface FeedbackPayload {
  version: string;
  text: string;
  contact: string;
  shots: string[];
}

/** 调用前须已通过 draftProblem。 */
export function feedbackBody(draft: FeedbackDraft, version: string): string {
  const payload: FeedbackPayload = {
    version,
    text: draft.text.trim(),
    contact: draft.contact.trim(),
    shots: draft.shots.map((shot: FeedbackShot): string => shot.base64),
  };
  return JSON.stringify(payload);
}

/** status 为 null 表示请求没有到达服务器（没网、超时、证书错误）。 */
export function sendOutcome(status: number | null): SendOutcome {
  if (status === null) return 'OFFLINE';
  if (status === 200 || status === 201) return 'OK';
  if (status === 429) return 'RATE_LIMITED';
  if (status === 400 || status === 413 || status === 415) return 'REJECTED';
  return 'SERVER';
}

const KEPT: string = '，已填的内容还在';

export function feedbackMessage(reason: DraftProblem | SendOutcome): string {
  switch (reason) {
    case 'TEXT_EMPTY': return '先写下反馈内容';
    case 'TEXT_TOO_LONG': return `反馈内容最多 ${grouped(FEEDBACK_LIMITS.maxTextChars)} 字`;
    case 'CONTACT_TOO_LONG': return `联系方式最多 ${FEEDBACK_LIMITS.maxContactChars} 字`;
    case 'TOO_MANY_SHOTS': return `最多附 ${FEEDBACK_LIMITS.maxShots} 张截图`;
    case 'SHOT_TOO_LARGE': return '这张图太大或无法读取，请换一张';
    case 'OK': return '已收到，谢谢';
    case 'OFFLINE': return `没有发出去，请检查网络后再试${KEPT}`;
    case 'RATE_LIMITED': return `今天发送的次数太多了，请明天再试${KEPT}`;
    case 'REJECTED': return `服务器没有接收这条反馈，请检查截图后再试${KEPT}`;
    default: return `服务器暂时出错，请稍后再试${KEPT}`;
  }
}

export function hasUnsent(draft: FeedbackDraft): boolean {
  return draft.text.trim().length > 0 || draft.contact.trim().length > 0 || draft.shots.length > 0;
}

export interface PixelSize {
  width: number;
  height: number;
}

/** 按长边缩到 longEdge 以内，保持比例，不放大。 */
export function fitWithin(width: number, height: number, longEdge: number): PixelSize {
  const scale = Math.min(1, longEdge / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

// 内嵌飞书表单（ADR-027）：原生表单上线（计划 Task 5）时删除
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
