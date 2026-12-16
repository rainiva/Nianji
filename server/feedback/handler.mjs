/**
 * 卷舒问题反馈纯 Web Standard 核心处理逻辑（阿里云 ESA 免费版 + OSS V4 直传 + DirectMail HTTPS API）。
 * 零第三方依赖、零 Node 专属 API，单次请求外部 fetch 严格 ≤ 4 次（满足 ESA 免费版默认子请求配额）。
 */
import { ATTACHMENT_KINDS, LIMITS } from './limits.mjs';
import { DAILY_LIMIT } from './rules.mjs';
import { escapeHtml } from './directmail.mjs';

const encoder = new TextEncoder();
const PREPARE_FIELDS = ['version', 'text', 'contact', 'attachments', 'token', 'trap'];
const COMMIT_FIELDS = ['version', 'text', 'contact', 'commitToken'];
const TOKEN_PATH = '/v1/token';
const PREPARE_PATH = '/v1/feedback/prepare';
const COMMIT_PATH = '/v1/feedback/commit';
const TOKEN_PATTERN = /^([1-9]\d{0,13})\.([A-Za-z0-9_-]{12,32})\.([A-Za-z0-9_-]{22})$/;
const COMMIT_TOKEN_PATTERN = /^([A-Za-z0-9_-]{16,4000})\.([A-Za-z0-9_-]{22})$/;
const SAFE_KEY_PATTERN = /^feedback\/\d{4}-\d{2}-\d{2}\/[A-Za-z0-9-]{4,64}\/[a-z]+-\d+\.[a-z0-9]{1,8}$/;
const MAX_ISO_YEAR_MS = Date.UTC(9999, 11, 31, 23, 59, 59, 999);
// 十个 ASCII 连字符：全角破折号会被手机邮箱把相邻两个连成一段。再长会被邮箱折成两行。
const DIVIDER = '----------';

export const JSON_HEADERS = Object.freeze({
  'Content-Type': 'application/json; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-store',
});

export const reply = (statusCode, message, extra = undefined) => ({
  statusCode,
  headers: { ...JSON_HEADERS },
  body: JSON.stringify(extra ? { message, ...extra } : { message }),
});

/** 仅提取安全错误码，防止云日志泄露底层响应体、凭证头或用户内容。 */
export function safeErrorSummary(error) {
  const rawCode = typeof error?.code === 'string' && error.code ? error.code :
    (typeof error?.name === 'string' && error.name ? error.name : 'UNKNOWN');
  const code = rawCode.replace(/[^\w.-]/g, '_').slice(0, 64) || 'UNKNOWN';
  const responseCode = Number.isInteger(error?.responseCode) ? error.responseCode :
    (Number.isInteger(error?.status) ? error.status : 0);
  return responseCode > 0 ? `code=${code} status=${responseCode}` : `code=${code}`;
}

function bytesToBase64Url(bytes) {
  let base64;
  if (typeof btoa === 'function') {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
    base64 = btoa(bin);
  } else {
    base64 = Buffer.from(bytes).toString('base64');
  }
  return base64.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/g, '');
}

function base64UrlToBytes(text) {
  const padded = text.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - (text.length % 4)) % 4);
  if (typeof atob === 'function') {
    const bin = atob(padded);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(padded, 'base64'));
}

function bytesToHex(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) out += bytes[i].toString(16).padStart(2, '0');
  return out;
}

function timingSafeEqualStr(a, b) {
  const ba = encoder.encode(a);
  const bb = encoder.encode(b);
  if (ba.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ba.length; i += 1) diff |= ba[i] ^ bb[i];
  return diff === 0;
}

async function hmacBase64Url(keyStr, dataStr) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(keyStr),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(dataStr));
  return bytesToBase64Url(new Uint8Array(sig)).slice(0, 22);
}

export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(text));
  return bytesToHex(new Uint8Array(digest));
}

function randomNonce() {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

/** 签发页面单次令牌：签发时刻 + 随机 nonce + HMAC-SHA256 签名。消费后不可重放。 */
export async function issueToken(issuedMs, key, nonce = randomNonce()) {
  const sig = await hmacBase64Url(key, `form:${issuedMs}.${nonce}`);
  return `${issuedMs}.${nonce}.${sig}`;
}

/** 校验页面令牌并解析 { issuedMs, issuedDate, nonce, age }；伪造或格式不对返回 null。 */
export async function parseToken(token, nowMs, key) {
  const match = TOKEN_PATTERN.exec(token);
  if (match === null) return null;
  const issuedMs = Number(match[1]);
  const nonce = match[2];
  if (!Number.isSafeInteger(issuedMs) || issuedMs <= 0 || issuedMs > MAX_ISO_YEAR_MS) return null;
  const expected = await hmacBase64Url(key, `form:${issuedMs}.${nonce}`);
  if (!timingSafeEqualStr(match[3], expected)) return null;
  const issuedDate = new Date(issuedMs).toISOString().slice(0, 10);
  return { issuedMs, issuedDate, nonce, age: Math.max(0, nowMs - issuedMs) };
}

export async function tokenAge(token, nowMs, key) {
  const parsed = await parseToken(token, nowMs, key);
  return parsed ? parsed.age : null;
}

async function payloadFingerprint(version, text, contact) {
  return (await sha256Hex(JSON.stringify([version, text, contact]))).slice(0, 32);
}

/** 签发第二阶段提交令牌：绑定记录 ID、日期、正文指纹与附件键列表，防篡改。 */
export async function issueCommitToken(payload, key) {
  const data = bytesToBase64Url(encoder.encode(JSON.stringify(payload)));
  const sig = await hmacBase64Url(key, `commit:${data}`);
  return `${data}.${sig}`;
}

/** 校验并解析第二阶段提交令牌；伪造、过期或结构异常返回 null / { expired: true }。 */
export async function parseCommitToken(token, nowMs, key) {
  const match = COMMIT_TOKEN_PATTERN.exec(token);
  if (match === null) return null;
  const expected = await hmacBase64Url(key, `commit:${match[1]}`);
  if (!timingSafeEqualStr(match[2], expected)) return null;
  let data;
  try {
    const raw = new TextDecoder('utf-8', { fatal: true }).decode(base64UrlToBytes(match[1]));
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const { id, date, issuedMs, payloadHash, attachments } = data;
  if (
    typeof id !== 'string' || !/^[A-Za-z0-9-]{4,64}$/.test(id) ||
    typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isSafeInteger(issuedMs) || issuedMs <= 0 || issuedMs > MAX_ISO_YEAR_MS ||
    typeof payloadHash !== 'string' || !/^[a-f0-9]{32}$/.test(payloadHash) ||
    !Array.isArray(attachments)
  ) return null;
  for (const item of attachments) {
    if (
      !item || typeof item !== 'object' ||
      typeof item.kind !== 'string' || !(item.kind in ATTACHMENT_KINDS) ||
      typeof item.key !== 'string' || !SAFE_KEY_PATTERN.test(item.key) ||
      typeof item.contentType !== 'string' ||
      !Number.isSafeInteger(item.size) || item.size <= 0
    ) return null;
  }
  const age = Math.max(0, nowMs - issuedMs);
  if (age > LIMITS.commitTtlMs) return { expired: true };
  return { id, date, issuedMs, payloadHash, attachments };
}

const isJson = (type) => typeof type === 'string' && type.split(';')[0].trim().toLowerCase() === 'application/json';
const isText = (value, max, allowEmpty) =>
  typeof value === 'string' && value.trim().length <= max && (allowEmpty || value.trim().length > 0);

function decodeJsonBody(body, maxBytes) {
  const bytes = body instanceof Uint8Array ? body : encoder.encode(String(body ?? ''));
  if (bytes.byteLength > maxBytes) return { status: 413 };
  let source;
  try {
    source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return { status: 400 };
  }
  let payload;
  try {
    payload = JSON.parse(source);
  } catch {
    return { status: 400 };
  }
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) return { status: 400 };
  return { payload };
}

function validatePrepare(body) {
  const decoded = decodeJsonBody(body, LIMITS.maxMetaBodyBytes);
  if (decoded.status) return decoded;
  const { payload } = decoded;
  const keys = Object.keys(payload);
  if (keys.length !== PREPARE_FIELDS.length || !PREPARE_FIELDS.every(k => keys.includes(k))) return { status: 400 };
  const { version, text, contact, attachments, token, trap } = payload;
  if (
    !isText(version, LIMITS.maxVersionChars, false) ||
    !isText(text, LIMITS.maxTextChars, false) ||
    !isText(contact, LIMITS.maxContactChars, true) ||
    !isText(token, LIMITS.maxTokenChars, false) ||
    !isText(trap, LIMITS.maxTrapChars, true)
  ) return { status: 400 };
  if ([version, text, contact, trap].some(v => v.includes('\uFFFD'))) return { status: 400 };
  if (!Array.isArray(attachments)) return { status: 400 };

  const counts = Object.create(null);
  const cleaned = [];
  for (const item of attachments) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return { status: 400 };
    const itemKeys = Object.keys(item);
    if (itemKeys.length !== 3 || !itemKeys.includes('kind') || !itemKeys.includes('contentType') || !itemKeys.includes('size')) {
      return { status: 400 };
    }
    const spec = ATTACHMENT_KINDS[item.kind];
    if (!spec) return { status: 400 };
    if (typeof item.contentType !== 'string' || !spec.contentTypes.includes(item.contentType)) return { status: 415 };
    if (!Number.isSafeInteger(item.size) || item.size <= 0) return { status: 400 };
    if (item.size > spec.maxBytes) return { status: 413 };
    counts[item.kind] = (counts[item.kind] ?? 0) + 1;
    if (counts[item.kind] > spec.maxCount) return { status: 400 };
    cleaned.push({ kind: item.kind, contentType: item.contentType, size: item.size, index: counts[item.kind] });
  }
  return {
    version: version.trim(),
    text: text.trim(),
    contact: contact.trim(),
    attachments: cleaned,
    token,
    trap: trap.trim(),
  };
}

function validateCommit(body) {
  const decoded = decodeJsonBody(body, LIMITS.maxMetaBodyBytes);
  if (decoded.status) return decoded;
  const { payload } = decoded;
  const keys = Object.keys(payload);
  if (keys.length !== COMMIT_FIELDS.length || !COMMIT_FIELDS.every(k => keys.includes(k))) return { status: 400 };
  const { version, text, contact, commitToken } = payload;
  if (
    !isText(version, LIMITS.maxVersionChars, false) ||
    !isText(text, LIMITS.maxTextChars, false) ||
    !isText(contact, LIMITS.maxContactChars, true) ||
    !isText(commitToken, LIMITS.maxCommitTokenChars, false)
  ) return { status: 400 };
  if ([version, text, contact].some(v => v.includes('\uFFFD'))) return { status: 400 };
  return {
    version: version.trim(),
    text: text.trim(),
    contact: contact.trim(),
    commitToken,
  };
}

const sanitizeHeader = (value) => value.replace(/[\r\n\u2028\u2029\x00-\x1f\x7f]+/g, ' ').trim();
const sliceCodePoints = (value, max) => Array.from(value).slice(0, max).join('');

function buildMail(record, attachmentLinks) {
  const firstLine = sliceCodePoints(sanitizeHeader(record.text.split(/\r\n|\r|\n/)[0]), 30);
  const safeVersion = sanitizeHeader(record.version);
  const textLines = [
    record.text,
    '',
    '',
    DIVIDER,
    `联系方式：${record.contact || '（未填）'}`,
    `版本：${record.version}`,
    `编号：${record.date}/${record.id}`,
  ];
  if (attachmentLinks.length > 0) {
    textLines.push(`附件（7 天内有效）：`);
    attachmentLinks.forEach((item, index) => {
      textLines.push(`${index + 1}. ${item.label}: ${item.url}`);
    });
  }

  const htmlParts = [
    `<div style="font-family:system-ui,-apple-system,sans-serif;font-size:15px;line-height:1.6;color:#1A1D24;">`,
    `<p style="white-space:pre-wrap;margin:0 0 18px;">${escapeHtml(record.text)}</p>`,
    `<hr style="border:0;border-top:1px solid #E4DFD4;margin:16px 0;">`,
    `<p style="margin:0;color:#5A5E66;font-size:13px;">联系方式：${escapeHtml(record.contact || '（未填）')}<br>` +
      `版本：${escapeHtml(record.version)}<br>` +
      `编号：${escapeHtml(`${record.date}/${record.id}`)}</p>`,
  ];
  if (attachmentLinks.length > 0) {
    htmlParts.push(`<p style="margin:14px 0 6px;color:#5A5E66;font-size:13px;">附件（链接 7 天内有效，永久存档于私有 OSS）：</p><ul style="margin:0;padding-left:18px;font-size:13px;">`);
    for (const item of attachmentLinks) {
      htmlParts.push(`<li style="margin:4px 0;"><a href="${escapeHtml(item.url)}">${escapeHtml(item.label)}</a></li>`);
    }
    htmlParts.push(`</ul>`);
  }
  htmlParts.push(`</div>`);

  return {
    subject: `念迹反馈 · ${safeVersion} · ${firstLine}`,
    text: textLines.join('\n'),
    html: htmlParts.join(''),
  };
}

/**
 * 基于 OSS ListObjectsV2 + 条件写 `x-oss-forbid-overwrite: true` 的低子请求限流器：
 * - 单次调用固定最多 2 次 fetch（1 次 ListObjectsV2 + 1 次条件写），叠加 token 消费共 3 次；
 * - 即使发生并发 409 冲突或瞬时 500 需要回滚删除 token，总外部 fetch 依然严格 <= 4 次！
 * - 返回 'ok'（放行）、'limit'（达到日限额 -> 429 DAILY_LIMIT）或 'busy'（毫秒级并发撞槽 -> 429 BUSY 并回滚 token）。
 */
export function createEdgeOssLimiter(oss) {
  return {
    async take(date, ipHash) {
      const dayPrefix = `ratelimit/${date}/ip/`;
      const keys = await oss.listKeys(dayPrefix, LIMITS.allPerDay + 1);
      if (keys.length >= LIMITS.allPerDay) return 'limit';
      const ipPrefix = `${dayPrefix}${ipHash}/slot-`;
      const used = new Set();
      for (const key of keys) {
        if (!key.startsWith(ipPrefix)) continue;
        const slot = Number(key.slice(ipPrefix.length));
        if (Number.isInteger(slot) && slot >= 0 && slot < LIMITS.perIpPerDay) used.add(slot);
      }
      if (used.size >= LIMITS.perIpPerDay) return 'limit';

      let freeSlot = -1;
      for (let slot = 0; slot < LIMITS.perIpPerDay; slot += 1) {
        if (!used.has(slot)) {
          freeSlot = slot;
          break;
        }
      }
      if (freeSlot < 0) return 'limit';
      const key = `${ipPrefix}${freeSlot}`;
      try {
        await oss.put(key, '1', { contentType: 'text/plain', forbidOverwrite: true });
        return 'ok';
      } catch (error) {
        if (error?.code === 'FileAlreadyExists' || error?.status === 409) return 'busy';
        throw error;
      }
    },
  };
}

/**
 * 统一处理反馈 API 请求：
 * - GET /v1/token：签发防机器人单次令牌（0 次外部 fetch）
 * - POST /v1/feedback/prepare：校验 + 限流 + 签发 OSS PostObject V4 直传凭证 + commitToken（≤ 4 次 fetch）
 * - POST /v1/feedback/commit：落盘 feedback.json + 签发 7 天附件查看链接 + DirectMail 发信（2 次 fetch）
 */
export async function handleFeedbackApi(request, deps) {
  const { method, path } = request;
  if (path === TOKEN_PATH) {
    if (method !== 'GET') return reply(405, 'GET only');
    const token = await issueToken(deps.now().getTime(), deps.formKey);
    return reply(200, 'ok', { token });
  }

  if (path !== PREPARE_PATH && path !== COMMIT_PATH) {
    return reply(404, 'not found');
  }
  if (method !== 'POST') return reply(405, 'POST only');
  if (!isJson(request.contentType)) return reply(415, 'JSON only');

  if (path === PREPARE_PATH) {
    const checked = validatePrepare(request.body);
    if (checked.status) return reply(checked.status, 'rejected');
    const now = deps.now();
    const { token, trap, ...draft } = checked;
    const parsed = await parseToken(token, now.getTime(), deps.formKey);
    if (parsed === null) return reply(400, 'rejected');
    if (parsed.age > LIMITS.maxFormAgeMs) return reply(410, 'page expired');
    if (trap !== '' || parsed.age < LIMITS.minFillMs) {
      console.warn(`feedback dropped as bot: ${trap !== '' ? 'trap filled' : `sent after ${parsed.age} ms`}`);
      return reply(201, 'ok', { mode: 'done' });
    }

    let tokenConsumed = false;
    if (deps.tokens) {
      if (!(await deps.tokens.consume(parsed.issuedDate, parsed.nonce))) {
        return reply(410, 'page expired');
      }
      tokenConsumed = true;
    }

    const date = now.toISOString().slice(0, 10);
    const ipHash = await deps.ipHash(request.sourceIp);
    let verdict;
    try {
      verdict = await deps.limiter.take(date, ipHash);
    } catch (error) {
      // 下游限流出现瞬时 500 时回滚已消费单次令牌（总 fetch 严格 <= 4），保证原地重试仍可用原 token。
      if (tokenConsumed && typeof deps.tokens?.release === 'function') {
        await deps.tokens.release(parsed.issuedDate, parsed.nonce).catch(() => {});
      }
      throw error;
    }
    if (verdict === 'busy') {
      // 毫秒级并发撞槽（非满额）：回滚单次令牌并返回 429 busy，让用户稍后用原 token 原地重试。
      if (tokenConsumed && typeof deps.tokens?.release === 'function') {
        await deps.tokens.release(parsed.issuedDate, parsed.nonce).catch(() => {});
      }
      return reply(429, 'busy');
    }
    if (verdict !== 'ok' && verdict !== true) {
      return reply(429, DAILY_LIMIT);
    }

    const id = deps.newId();
    const uploads = [];
    const committedMeta = [];
    for (const item of draft.attachments) {
      const spec = ATTACHMENT_KINDS[item.kind];
      const key = `feedback/${date}/${id}/${spec.prefix}-${item.index}.${spec.ext}`;
      const upload = await deps.uploads.createPostUpload({
        key,
        contentType: item.contentType,
        size: item.size,
        expiresSec: LIMITS.uploadUrlTtlSec,
      });
      uploads.push({ kind: item.kind, key, contentType: item.contentType, size: item.size, url: upload.url, fields: upload.fields });
      committedMeta.push({ kind: item.kind, key, contentType: item.contentType, size: item.size });
    }

    const payloadHash = await payloadFingerprint(draft.version, draft.text, draft.contact);
    const commitToken = await issueCommitToken(
      { id, date, issuedMs: now.getTime(), payloadHash, attachments: committedMeta },
      deps.formKey,
    );
    const nextToken = await issueToken(now.getTime(), deps.formKey);
    return reply(200, 'ok', { id, date, uploads, commitToken, nextToken });
  }

  // POST /v1/feedback/commit
  const checked = validateCommit(request.body);
  if (checked.status) return reply(checked.status, 'rejected');
  const now = deps.now();
  const parsed = await parseCommitToken(checked.commitToken, now.getTime(), deps.formKey);
  if (parsed === null) return reply(400, 'rejected');
  if (parsed.expired) return reply(410, 'page expired');
  const actualHash = await payloadFingerprint(checked.version, checked.text, checked.contact);
  if (!timingSafeEqualStr(actualHash, parsed.payloadHash)) return reply(400, 'rejected');

  const record = {
    id: parsed.id,
    date: parsed.date,
    receivedAt: now.toISOString(),
    version: checked.version,
    text: checked.text,
    contact: checked.contact,
    shotCount: parsed.attachments.filter(item => item.kind === 'shot').length,
    attachments: parsed.attachments.map(item => ({
      kind: item.kind,
      key: item.key,
      contentType: item.contentType,
      size: item.size,
    })),
  };

  const nextToken = await issueToken(now.getTime(), deps.formKey);
  const saveResult = await deps.store.save(record);
  // 若 feedback.json 已存在（前一次 commit 已成功落盘但响应途中用户断网而重试），幂等成功，绝不重复发邮件。
  if (saveResult?.alreadyExists) {
    return reply(201, 'ok', { nextToken });
  }

  const attachmentLinks = [];
  for (let i = 0; i < parsed.attachments.length; i += 1) {
    const item = parsed.attachments[i];
    const url = await deps.uploads.signGetUrl({ key: item.key, expiresSec: LIMITS.mailLinkTtlSec });
    const name = item.key.slice(item.key.lastIndexOf('/') + 1);
    attachmentLinks.push({ label: `${name} (${Math.max(1, Math.round(item.size / 1024))} KB)`, url });
  }

  try {
    await deps.mailer.send(buildMail(record, attachmentLinks));
  } catch (error) {
    console.error(`feedback ${record.date}/${record.id} stored but mail failed: ${safeErrorSummary(error)}`);
    return reply(202, 'stored, mail failed', { nextToken });
  }
  return reply(201, 'ok', { nextToken });
}
