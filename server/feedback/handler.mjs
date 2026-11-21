import { LIMITS } from './limits.mjs';

const FIELDS = ['version', 'text', 'contact', 'shots'];
const reply = (statusCode, message) => ({
  statusCode, headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify({ message }),
});

/** 函数计算 HTTP 触发器事件 → { method, sourceIp, body: Buffer }。 */
export function parseEvent(event) {
  const data = JSON.parse(Buffer.isBuffer(event) ? event.toString('utf8') : event);
  const raw = data.body ?? '';
  return {
    method: data.requestContext?.http?.method ?? '',
    sourceIp: data.requestContext?.http?.sourceIp ?? '',
    body: Buffer.from(raw, data.isBase64Encoded ? 'base64' : 'utf8'),
  };
}

const isJpeg = (bytes) => bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
const isText = (value, max, allowEmpty) =>
  typeof value === 'string' && value.trim().length <= max && (allowEmpty || value.trim().length > 0);

/** 返回 { status } 表示拒收，否则返回清洗后的反馈。 */
function validate(body) {
  if (body.length > LIMITS.maxBodyBytes) return { status: 413 };
  let payload;
  try { payload = JSON.parse(body.toString('utf8')); } catch { return { status: 400 }; }
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) return { status: 400 };
  const keys = Object.keys(payload);
  if (keys.length !== FIELDS.length || !FIELDS.every(key => keys.includes(key))) return { status: 400 };
  const { version, text, contact, shots } = payload;
  if (!isText(version, LIMITS.maxVersionChars, false) || !isText(text, LIMITS.maxTextChars, false) ||
    !isText(contact, LIMITS.maxContactChars, true)) return { status: 400 };
  if (!Array.isArray(shots) || shots.length > LIMITS.maxShots || !shots.every(s => typeof s === 'string')) {
    return { status: 400 };
  }
  const images = shots.map(s => Buffer.from(s, 'base64'));
  if (images.some(image => image.length > LIMITS.maxShotBytes)) return { status: 413 };
  if (!images.every(isJpeg)) return { status: 415 };
  return { version: version.trim(), text: text.trim(), contact: contact.trim(), shots: images };
}

function mailOf(record) {
  const firstLine = record.text.split('\n')[0].slice(0, 30);
  return {
    subject: `念迹反馈 · ${record.version} · ${firstLine}`,
    text: [record.text, '', `联系方式：${record.contact || '（未填）'}`, `版本：${record.version}`,
      `编号：${record.date}/${record.id}`].join('\n'),
    attachments: record.shots.map((content, index) => ({
      filename: `shot-${index + 1}.jpg`, content, contentType: 'image/jpeg',
    })),
  };
}

/**
 * 处理一次提交。deps: now、newId、ipHash、limiter.take(key) → 是否放行、store.save(record)、mailer.send(mail)。
 * 先限频，再存 OSS，最后发信；发信失败返回 503，已存的不删。
 */
export async function handleFeedback(request, deps) {
  if (request.method !== 'POST') return reply(405, 'POST only');
  const checked = validate(request.body);
  if (checked.status) return reply(checked.status, 'rejected');
  const now = deps.now();
  const date = now.toISOString().slice(0, 10);
  const ipHash = deps.ipHash(request.sourceIp);
  if (!(await deps.limiter.take(`${date}/ip/${ipHash}`)) || !(await deps.limiter.take(`${date}/all`))) {
    return reply(429, 'too many');
  }
  const record = { id: deps.newId(), date, receivedAt: now.toISOString(), ipHash, ...checked };
  await deps.store.save(record);
  try {
    await deps.mailer.send(mailOf(record));
  } catch (error) {
    console.error(`feedback ${date}/${record.id} stored but mail failed:`, error);
    return reply(503, 'stored, mail failed');
  }
  return reply(201, 'ok');
}
