import { createHmac, timingSafeEqual } from 'node:crypto';
import { LIMITS } from './limits.mjs';
import { DAILY_LIMIT } from './rules.mjs';
import { siteResponse } from './site.mjs';

const FIELDS = ['version', 'text', 'contact', 'shots', 'token', 'trap'];
const reply = (statusCode, message) => ({
  statusCode, headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify({ message }),
});

/** 函数计算 HTTP 触发器事件 → { method, path, sourceIp, contentType, body: Buffer }。 */
export function parseEvent(event) {
  const data = JSON.parse(Buffer.isBuffer(event) ? event.toString('utf8') : event);
  const raw = data.body ?? '';
  const headers = data.headers ?? {};
  return {
    method: data.requestContext?.http?.method ?? '',
    path: data.rawPath ?? data.requestContext?.http?.path ?? '/',
    sourceIp: data.requestContext?.http?.sourceIp ?? '',
    contentType: headers['content-type'] ?? headers['Content-Type'] ?? '',
    body: Buffer.from(raw, data.isBase64Encoded ? 'base64' : 'utf8'),
  };
}

// 跨站页面用 text/plain 等简单请求可以不触发预检就到达这里；只认 JSON。
const isJson = (type) => typeof type === 'string' && type.split(';')[0].trim().toLowerCase() === 'application/json';

const isJpeg = (bytes) => bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
const isText = (value, max, allowEmpty) =>
  typeof value === 'string' && value.trim().length <= max && (allowEmpty || value.trim().length > 0);

/** 返回 { status } 表示拒收，否则返回清洗后的反馈。 */
function validate(body) {
  if (body.length > LIMITS.maxBodyBytes) return { status: 413 };
  // 宽松解码会把非法字节换成 U+FFFD 并照常入库；请求体必须是合法 UTF-8。
  let source;
  try { source = new TextDecoder('utf-8', { fatal: true }).decode(body); } catch { return { status: 400 }; }
  let payload;
  try { payload = JSON.parse(source); } catch { return { status: 400 }; }
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) return { status: 400 };
  const keys = Object.keys(payload);
  if (keys.length !== FIELDS.length || !FIELDS.every(key => keys.includes(key))) return { status: 400 };
  const { version, text, contact, shots, token, trap } = payload;
  if (!isText(version, LIMITS.maxVersionChars, false) || !isText(text, LIMITS.maxTextChars, false) ||
    !isText(contact, LIMITS.maxContactChars, true) || !isText(token, LIMITS.maxTokenChars, false) ||
    !isText(trap, LIMITS.maxTrapChars, true)) return { status: 400 };
  // 函数计算先把请求体当文本解码，非法 UTF-8 到这里已变成替换符；含替换符的文本不收。
  if ([version, text, contact].some(value => value.includes('\uFFFD'))) return { status: 400 };
  if (!Array.isArray(shots) || shots.length > LIMITS.maxShots || !shots.every(s => typeof s === 'string')) {
    return { status: 400 };
  }
  const images = shots.map(s => Buffer.from(s, 'base64'));
  if (images.some(image => image.length > LIMITS.maxShotBytes)) return { status: 413 };
  if (!images.every(isJpeg)) return { status: 415 };
  return { version: version.trim(), text: text.trim(), contact: contact.trim(), shots: images, token, trap: trap.trim() };
}

const signature = (issuedMs, key) => createHmac('sha256', key).update(`form:${issuedMs}`).digest('base64url').slice(0, 22);

/** 打开网页时签发的令牌：签发时刻加签名。只有服务端能签，提交时据此算出网页打开了多久。 */
export function issueToken(issuedMs, key) {
  return `${issuedMs}.${signature(issuedMs, key)}`;
}

/** 令牌有效时返回网页已打开的毫秒数（时钟偏差算作 0），伪造或格式不对返回 null。 */
export function tokenAge(token, nowMs, key) {
  const match = /^(\d{1,15})\.([A-Za-z0-9_-]{22})$/.exec(token);
  if (match === null) return null;
  const expected = Buffer.from(signature(Number(match[1]), key));
  if (!timingSafeEqual(Buffer.from(match[2]), expected)) return null;
  return Math.max(0, nowMs - Number(match[1]));
}

// 十个 ASCII 连字符：全角破折号会被手机邮箱把相邻两个连成一段。再长会被邮箱折成两行。
const DIVIDER = '----------';

function mailOf(record) {
  const firstLine = record.text.split('\n')[0].slice(0, 30);
  return {
    subject: `念迹反馈 · ${record.version} · ${firstLine}`,
    text: [record.text, '', '', DIVIDER, `联系方式：${record.contact || '（未填）'}`, `版本：${record.version}`,
      `编号：${record.date}/${record.id}`].join('\n'),
    attachments: record.shots.map((content, index) => ({
      filename: `shot-${index + 1}.jpg`, content, contentType: 'image/jpeg',
    })),
  };
}

/**
 * 处理一次提交。deps: now、newId、ipHash、formKey（令牌签名密钥）、limiter.takeBoth(ipKey, allKey) → 是否放行、
 * store.save(record)、mailer.send(mail)。
 * GET 只给反馈网页（site.mjs），网页里带新签发的令牌，不限频、不存储。
 * POST 先查令牌：伪造回 400，过期回 410；陷阱栏有字或打开不到 minFillMs 就提交的，假装收下（201）但不计数、不存、不发信，
 * 免得机器人占掉每天的额度。之后限频，再存 OSS，最后发信；发信失败返回 202，已存的不删。
 */
export async function handleFeedback(request, deps) {
  if (request.method === 'GET') return siteResponse(request.path, issueToken(deps.now().getTime(), deps.formKey));
  if (request.method !== 'POST') return reply(405, 'GET or POST only');
  if (!isJson(request.contentType)) return reply(415, 'JSON only');
  const checked = validate(request.body);
  if (checked.status) return reply(checked.status, 'rejected');
  const now = deps.now();
  const { token, trap, ...feedback } = checked;
  const age = tokenAge(token, now.getTime(), deps.formKey);
  if (age === null) return reply(400, 'rejected');
  if (age > LIMITS.maxFormAgeMs) return reply(410, 'page expired');
  if (trap !== '' || age < LIMITS.minFillMs) {
    console.warn(`feedback dropped as bot: ${trap !== '' ? 'trap filled' : `sent after ${age} ms`}`);
    return reply(201, 'ok');
  }
  const date = now.toISOString().slice(0, 10);
  const ipHash = deps.ipHash(request.sourceIp);
  if (!(await deps.limiter.takeBoth(`${date}/ip/${ipHash}`, `${date}/all`))) {
    return reply(429, DAILY_LIMIT);
  }
  const record = { id: deps.newId(), date, receivedAt: now.toISOString(), ipHash, ...feedback };
  await deps.store.save(record);
  try {
    await deps.mailer.send(mailOf(record));
  } catch (error) {
    console.error(`feedback ${date}/${record.id} stored but mail failed:`, error);
    return reply(202, 'stored, mail failed');
  }
  return reply(201, 'ok');
}
