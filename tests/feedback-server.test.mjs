import test from 'node:test';
import assert from 'node:assert/strict';
import { handleFeedback, parseEvent } from '../server/feedback/handler.mjs';
import { LIMITS } from '../server/feedback/limits.mjs';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const jpeg64 = JPEG.toString('base64');

function fakes({ allow = true, mailFails = false } = {}) {
  const calls = { stored: [], mailed: [], counted: [] };
  return {
    calls,
    deps: {
      now: () => new Date('2026-11-21T08:00:00Z'),
      newId: () => 'id-1',
      ipHash: (ip) => `hash-of-${ip.length}`,
      limiter: { take: async (key) => { calls.counted.push(key); return allow; } },
      store: { save: async (record) => { calls.stored.push(record); } },
      mailer: { send: async (mail) => { if (mailFails) throw new Error('smtp down'); calls.mailed.push(mail); } },
    },
  };
}

const request = (payload, extra = {}) => ({
  method: 'POST', sourceIp: '1.2.3.4', body: Buffer.from(JSON.stringify(payload)), ...extra,
});
const valid = { version: '1.2.0', text: '保存后没有震动', contact: '微信 abc', shots: [jpeg64] };

test('a valid feedback is stored first, then mailed with its shots attached', async () => {
  const { deps, calls } = fakes();
  const response = await handleFeedback(request(valid), deps);
  assert.equal(response.statusCode, 201);
  assert.equal(calls.stored.length, 1);
  assert.equal(calls.stored[0].id, 'id-1');
  assert.equal(calls.stored[0].date, '2026-11-21');
  assert.equal(calls.stored[0].ipHash, 'hash-of-7');
  assert.deepEqual(calls.stored[0].shots.map(b => b.equals(JPEG)), [true]);
  assert.equal(calls.mailed.length, 1);
  assert.match(calls.mailed[0].subject, /^念迹反馈 · 1\.2\.0 · 保存后没有震动/);
  assert.match(calls.mailed[0].text, /微信 abc/);
  assert.deepEqual(calls.mailed[0].attachments.map(a => a.filename), ['shot-1.jpg']);
  assert.equal(JSON.stringify(calls.stored[0]).includes('1.2.3.4'), false);
});

test('mail failure answers 503 but keeps the stored copy', async () => {
  const { deps, calls } = fakes({ mailFails: true });
  const response = await handleFeedback(request(valid), deps);
  assert.equal(response.statusCode, 503);
  assert.equal(calls.stored.length, 1);
});

test('rate limits are checked per IP and for everyone, before storing', async () => {
  const { deps, calls } = fakes({ allow: false });
  const response = await handleFeedback(request(valid), deps);
  assert.equal(response.statusCode, 429);
  assert.equal(calls.stored.length, 0);
  assert.deepEqual(calls.counted, ['2026-11-21/ip/hash-of-7']);
});

test('bad requests are rejected without storing or counting', async () => {
  const cases = [
    [request(valid, { method: 'GET' }), 405],
    [{ method: 'POST', sourceIp: '1.2.3.4', body: Buffer.from('not json') }, 400],
    [request({ ...valid, text: '  ' }), 400],
    [request({ ...valid, text: '字'.repeat(LIMITS.maxTextChars + 1) }), 400],
    [request({ ...valid, contact: 'a'.repeat(LIMITS.maxContactChars + 1) }), 400],
    [request({ ...valid, version: 'v'.repeat(LIMITS.maxVersionChars + 1) }), 400],
    [request({ ...valid, shots: [jpeg64, jpeg64, jpeg64, jpeg64] }), 400],
    [request({ ...valid, shots: [Buffer.from('GIF89a').toString('base64')] }), 415],
    [request({ ...valid, shots: [Buffer.alloc(LIMITS.maxShotBytes + 1, 0xff).toString('base64')] }), 413],
    [request({ ...valid, extra: 'x' }), 400],
    [{ method: 'POST', sourceIp: '1.2.3.4', body: Buffer.alloc(LIMITS.maxBodyBytes + 1) }, 413],
  ];
  for (const [req, status] of cases) {
    const { deps, calls } = fakes();
    assert.equal((await handleFeedback(req, deps)).statusCode, status);
    assert.equal(calls.stored.length + calls.counted.length, 0);
  }
});

test('rotated function credentials rebuild the OSS client instead of reusing the old one', async () => {
  const env = {
    OSS_REGION: 'oss-cn-hangzhou', OSS_BUCKET: 'b', SMTP_HOST: 'h', SMTP_USER: 'u',
    SMTP_PASS: 'p', MAIL_FROM: 'f', MAIL_TO: 't', IP_SALT: 's',
  };
  const saved = Object.fromEntries(Object.keys(env).map(k => [k, process.env[k]]));
  Object.assign(process.env, env);
  try {
    const { realDeps } = await import('../server/feedback/aliyun.mjs?rotation');
    const made = [];
    const makeOss = (config) => { made.push(config); return {}; };
    const makeSmtp = () => ({});
    const context = (securityToken, accessKeyId) => ({ credentials: { accessKeyId, accessKeySecret: 'secret', securityToken } });

    const first = realDeps(context('tok-1', 'key-1'), makeOss, makeSmtp);
    assert.equal(realDeps(context('tok-1', 'key-1'), makeOss, makeSmtp), first);
    assert.equal(made.length, 1);

    realDeps(context('tok-2', 'key-2'), makeOss, makeSmtp);
    assert.equal(made.length, 2, 'expired token must not reuse the old client');
    assert.equal(made[1].stsToken, 'tok-2');
    assert.equal(made[1].accessKeyId, 'key-2');
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  }
});

test('parseEvent reads method, source IP and a base64 or plain body', () => {
  const event = Buffer.from(JSON.stringify({
    body: Buffer.from('{"a":1}').toString('base64'), isBase64Encoded: true,
    requestContext: { http: { method: 'POST', sourceIp: '5.6.7.8' } },
  }));
  const parsed = parseEvent(event);
  assert.equal(parsed.method, 'POST');
  assert.equal(parsed.sourceIp, '5.6.7.8');
  assert.equal(parsed.body.toString(), '{"a":1}');
  const plain = parseEvent(JSON.stringify({ body: 'hi', isBase64Encoded: false, requestContext: { http: { method: 'POST', sourceIp: 'x' } } }));
  assert.equal(plain.body.toString(), 'hi');
});
