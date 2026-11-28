import { LIMITS } from './limits.mjs';
import { siteResponse } from './site.mjs';

const FIELDS = ['version', 'text', 'contact', 'shots'];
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
  const { version, text, contact, shots } = payload;
  if (!isText(version, LIMITS.maxVersionChars, false) || !isText(text, LIMITS.maxTextChars, false) ||
    !isText(contact, LIMITS.maxContactChars, true)) return { status: 400 };
  // 函数计算先把请求体当文本解码，非法 UTF-8 到这里已变成替换符；含替换符的文本不收。
  if ([version, text, contact].some(value => value.includes('\uFFFD'))) return { status: 400 };
  if (!Array.isArray(shots) || shots.length > LIMITS.maxShots || !shots.every(s => typeof s === 'string')) {
    return { status: 400 };
  }
  const images = shots.map(s => Buffer.from(s, 'base64'));
  if (images.some(image => image.length > LIMITS.maxShotBytes)) return { status: 413 };
  if (!images.every(isJpeg)) return { status: 415 };
  return { version: version.trim(), text: text.trim(), contact: contact.trim(), shots: images };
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
 * 处理一次提交。deps: now、newId、ipHash、limiter.takeBoth(ipKey, allKey) → 是否放行、store.save(record)、mailer.send(mail)。
 * GET 只给反馈网页（site.mjs），不限频、不存储。POST 先限频，再存 OSS，最后发信；发信失败返回 202，已存的不删。
 */
export async function handleFeedback(request, deps) {
  if (request.method === 'GET') return siteResponse(request.path);
  if (request.method !== 'POST') return reply(405, 'GET or POST only');
  if (!isJson(request.contentType)) return reply(415, 'JSON only');
  const checked = validate(request.body);
  if (checked.status) return reply(checked.status, 'rejected');
  const now = deps.now();
  const date = now.toISOString().slice(0, 10);
  const ipHash = deps.ipHash(request.sourceIp);
  if (!(await deps.limiter.takeBoth(`${date}/ip/${ipHash}`, `${date}/all`))) {
    return reply(429, 'too many');
  }
  const record = { id: deps.newId(), date, receivedAt: now.toISOString(), ipHash, ...checked };
  await deps.store.save(record);
  try {
    await deps.mailer.send(mailOf(record));
  } catch (error) {
    console.error(`feedback ${date}/${record.id} stored but mail failed:`, error);
    return reply(202, 'stored, mail failed');
  }
  return reply(201, 'ok');
}
