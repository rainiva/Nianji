import test from 'node:test';
import assert from 'node:assert/strict';
import { handleFeedback, issueToken, parseEvent, tokenAge } from '../server/feedback/handler.mjs';
import { LIMITS } from '../server/feedback/limits.mjs';
import { DAILY_LIMIT } from '../server/feedback/rules.mjs';
import { readFileSync } from 'node:fs';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const jpeg64 = JPEG.toString('base64');

function fakes({ allow = true, mailFails = false } = {}) {
  const calls = { stored: [], mailed: [], counted: [] };
  return {
    calls,
    deps: {
      now: () => new Date(NOW),
      formKey: KEY,
      newId: () => 'id-1',
      ipHash: (ip) => `hash-of-${ip.length}`,
      limiter: { takeBoth: async (ipKey, allKey) => { calls.counted.push([ipKey, allKey]); return allow; } },
      store: { save: async (record) => { calls.stored.push(record); } },
      mailer: { send: async (mail) => { if (mailFails) throw new Error('smtp down'); calls.mailed.push(mail); } },
    },
  };
}

const request = (payload, extra = {}) => ({
  method: 'POST', sourceIp: '1.2.3.4', contentType: 'application/json; charset=utf-8',
  body: Buffer.from(JSON.stringify(payload)), ...extra,
});
const NOW = Date.parse('2026-11-21T08:00:00Z');
const KEY = 'test-salt';
// 网页打开 10 秒后提交：令牌有效、超过最短填写时间。
const valid = { version: '1.2.0', text: '保存后没有震动', contact: '微信 abc', shots: [jpeg64],
  token: issueToken(NOW - 10_000, KEY), trap: '' };

test('a valid feedback is stored first, then mailed with its shots attached', async () => {
  const { deps, calls } = fakes();
  const response = await handleFeedback(request(valid), deps);
  assert.equal(response.statusCode, 201);
  assert.equal(calls.stored.length, 1);
  assert.equal(calls.stored[0].id, 'id-1');
  assert.equal(calls.stored[0].date, '2026-11-21');
  // IP 散列只用于限频计数，不随反馈保存（隐私政策：只为限频保存 7 天）。
  assert.equal('ipHash' in calls.stored[0], false);
  assert.equal(JSON.stringify(calls.stored[0]).includes('hash-of-7'), false);
  assert.deepEqual(calls.stored[0].shots.map(b => b.equals(JPEG)), [true]);
  assert.equal(calls.mailed.length, 1);
  assert.match(calls.mailed[0].subject, /^念迹反馈 · 1\.2\.0 · 保存后没有震动/);
  assert.match(calls.mailed[0].text, /微信 abc/);
  assert.deepEqual(calls.mailed[0].attachments.map(a => a.filename), ['shot-1.jpg']);
  assert.equal(JSON.stringify(calls.stored[0]).includes('1.2.3.4'), false);
});

test('mail body keeps the text first, then a short divider before the details', async () => {
  const { deps, calls } = fakes();
  await handleFeedback(request(valid), deps);
  const lines = calls.mailed[0].text.split('\n');
  assert.equal(lines[0], '保存后没有震动');
  assert.deepEqual(lines.slice(1, 3), ['', ''], '正文后空两行，附加信息不再像正文的最后一段');
  assert.match(lines[3], /^-{8,12}$/, '短分割线，手机上看不折行');
  assert.equal(lines[4], '联系方式：微信 abc');
  assert.equal(lines[5], '版本：1.2.0');
  assert.equal(lines[6], '编号：2026-11-21/id-1');
  assert.equal(lines.length, 7);
});

// 防机器人（2026-11-28 用户决定）：陷阱栏有字或打开网页不到最短时间就提交的，回 201 但不计数、不存、不发信，
// 机器人既看不出被识破，也占不掉每天的额度；伪造令牌回 400，网页放太久回 410（网页提示刷新后再发）。
test('bot-like submissions look accepted but are never counted, stored or mailed', async () => {
  const cases = [
    { ...valid, trap: 'https://spam.example' },
    { ...valid, token: issueToken(NOW - (LIMITS.minFillMs - 1), KEY) },
    { ...valid, token: issueToken(NOW + 5_000, KEY) }, // 多实例时钟偏差算作刚打开
  ];
  for (const payload of cases) {
    const { deps, calls } = fakes();
    assert.equal((await handleFeedback(request(payload), deps)).statusCode, 201);
    assert.equal(calls.stored.length + calls.counted.length + calls.mailed.length, 0);
  }
  const { deps, calls } = fakes();
  assert.equal((await handleFeedback(request({ ...valid, token: issueToken(NOW - LIMITS.minFillMs, KEY) }), deps)).statusCode, 201);
  assert.equal(calls.stored.length, 1, 'exactly the minimum fill time is a real submission');
  assert.equal('token' in calls.stored[0] || 'trap' in calls.stored[0], false);
});

test('forged or missing tokens are rejected and stale pages must be reloaded', async () => {
  const forged = issueToken(NOW - 10_000, 'other-key');
  const tampered = valid.token.replace(/^\d+/, String(NOW - 20_000));
  const cases = [
    [{ ...valid, token: forged }, 400], [{ ...valid, token: tampered }, 400], [{ ...valid, token: 'x' }, 400],
    [{ ...valid, token: '' }, 400], [{ ...valid, token: issueToken(NOW - LIMITS.maxFormAgeMs - 1, KEY) }, 410],
  ];
  for (const [payload, status] of cases) {
    const { deps, calls } = fakes();
    assert.equal((await handleFeedback(request(payload), deps)).statusCode, status);
    assert.equal(calls.stored.length + calls.counted.length, 0);
  }
  assert.equal(tokenAge(issueToken(NOW - 1234, KEY), NOW, KEY), 1234);
  assert.equal(tokenAge(forged, NOW, KEY), null);
});

test('mail failure answers 202 and keeps the stored copy', async () => {
  const { deps, calls } = fakes({ mailFails: true });
  const response = await handleFeedback(request(valid), deps);
  assert.equal(response.statusCode, 202);
  assert.equal(calls.stored.length, 1);
});

test('rate limits are checked per IP and for everyone together, before storing', async () => {
  const { deps, calls } = fakes({ allow: false });
  const response = await handleFeedback(request(valid), deps);
  assert.equal(response.statusCode, 429);
  assert.equal(JSON.parse(response.body).message, DAILY_LIMIT, 'the page tells the daily limit apart from platform throttling');
  assert.equal(calls.stored.length, 0);
  assert.deepEqual(calls.counted, [['2026-11-21/ip/hash-of-7', '2026-11-21/all']]);
});

test('bad requests are rejected without storing or counting', async () => {
  const cases = [
    [request(valid, { method: 'PUT' }), 405],
    // 只接受 JSON：别的网页可以用 text/plain 发简单请求，不触发预检就借访客浏览器提交
    [request(valid, { contentType: 'text/plain' }), 415],
    [request(valid, { contentType: '' }), 415],
    [{ method: 'POST', sourceIp: '1.2.3.4', contentType: 'application/json', body: Buffer.from('not json') }, 400],
    [request({ ...valid, text: '  ' }), 400],
    [request({ ...valid, text: '字'.repeat(LIMITS.maxTextChars + 1) }), 400],
    [request({ ...valid, contact: 'a'.repeat(LIMITS.maxContactChars + 1) }), 400],
    [request({ ...valid, version: 'v'.repeat(LIMITS.maxVersionChars + 1) }), 400],
    [request({ ...valid, shots: [jpeg64, jpeg64, jpeg64, jpeg64] }), 400],
    [request({ ...valid, shots: [Buffer.from('GIF89a').toString('base64')] }), 415],
    [request({ ...valid, shots: [Buffer.alloc(LIMITS.maxShotBytes + 1, 0xff).toString('base64')] }), 413],
    [request({ ...valid, extra: 'x' }), 400],
    [{ method: 'POST', sourceIp: '1.2.3.4', contentType: 'application/json', body: Buffer.alloc(LIMITS.maxBodyBytes + 1) }, 413],
    // 函数计算先把请求体当文本解码，非法字节到这里已是替换符；替换符不得入库
    [request({ ...valid, text: '保存后没有震动\uFFFD\uFFFD' }), 400],
    // GBK 的“你好”（0xC4 0xE3 0xBA 0xC3）不是合法 UTF-8；直接喂字节时由严格解码拦住
    [{
      method: 'POST', sourceIp: '1.2.3.4', contentType: 'application/json',
      body: Buffer.concat([
        Buffer.from('{"version":"1.2.0","text":"'),
        Buffer.from([0xc4, 0xe3, 0xba, 0xc3]),
        Buffer.from('","contact":"","shots":[]}'),
      ]),
    }, 400],
  ];
  for (const [req, status] of cases) {
    const { deps, calls } = fakes();
    assert.equal((await handleFeedback(req, deps)).statusCode, status);
    assert.equal(calls.stored.length + calls.counted.length, 0);
  }
});

// App 用系统浏览器打开 GET /?v=版本号；网页与脚本都由本函数给出，只允许连本站，GET 不限频、不存储。
test('GET serves the feedback page and its scripts, nothing else, without storing or counting', async () => {
  const { deps, calls } = fakes();
  const get = (path) => handleFeedback({ method: 'GET', path, sourceIp: '1.2.3.4', contentType: '', body: Buffer.alloc(0) }, deps);
  const page = await get('/');
  assert.equal(page.statusCode, 200);
  assert.equal(page.headers['Content-Type'], 'text/html; charset=utf-8');
  assert.match(page.body, /<script type="module" src="\/form\.mjs"><\/script>/);
  // 每次打开都带新签发的令牌（不缓存），以及真人看不见的陷阱栏。
  const token = /<meta name="form-token" content="([^"]+)">/.exec(page.body)[1];
  assert.equal(tokenAge(token, NOW, KEY), 0);
  assert.equal(page.headers['Cache-Control'], 'no-store');
  assert.match(page.body, /<div class="trap" aria-hidden="true">[\s\S]*?<input type="text" id="nj-extra" tabindex="-1" autocomplete="off">/);
  assert.match(page.body, new RegExp(`最多 ${LIMITS.maxShots} 张`));
  const csp = page.headers['Content-Security-Policy'];
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /script-src 'self';/);
  assert.match(csp, /connect-src 'self';/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.equal(page.headers['X-Content-Type-Options'], 'nosniff');
  for (const name of ['form.mjs', 'rules.mjs', 'limits.mjs']) {
    const script = await get(`/${name}`);
    assert.equal(script.statusCode, 200, name);
    assert.equal(script.headers['Content-Type'], 'text/javascript; charset=utf-8');
    assert.equal(script.body, readFileSync(new URL(`../server/feedback/${name}`, import.meta.url), 'utf8'));
  }
  for (const path of ['/handler.mjs', '/aliyun.mjs', '/package.json', '/v1/feedback', '/../limits.mjs']) {
    assert.equal((await get(path)).statusCode, 404, path);
  }
  assert.equal(calls.stored.length + calls.counted.length + calls.mailed.length, 0);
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

test('realDeps configures bounded SMTP timeouts and checks both rate limits before incrementing either', async () => {
  const env = {
    OSS_REGION: 'oss-cn-hangzhou', OSS_BUCKET: 'b', SMTP_HOST: 'h', SMTP_USER: 'u',
    SMTP_PASS: 'p', MAIL_FROM: 'f', MAIL_TO: 't', IP_SALT: 's',
  };
  const saved = Object.fromEntries(Object.keys(env).map(k => [k, process.env[k]]));
  Object.assign(process.env, env);
  try {
    const { realDeps } = await import('../server/feedback/aliyun.mjs?timeouts-and-limit');
    const objects = new Map();
    const oss = {
      async get(name) {
        if (!objects.has(name)) { const e = new Error('missing'); e.code = 'NoSuchKey'; throw e; }
        return { content: objects.get(name) };
      },
      async put(name, content) { objects.set(name, content); },
    };
    const smtpConfigs = [];
    const deps = realDeps(
      { credentials: { accessKeyId: 'k', accessKeySecret: 's', securityToken: 'tok-limit' } },
      () => oss,
      (config) => { smtpConfigs.push(config); return { sendMail: async () => {} }; },
    );
    assert.equal(smtpConfigs.length, 1);
    const { connectionTimeout, greetingTimeout, socketTimeout } = smtpConfigs[0];
    assert.ok(connectionTimeout > 0 && greetingTimeout > 0 && socketTimeout > 0);
    assert.ok(connectionTimeout + greetingTimeout + socketTimeout < 60_000);

    // 总量已满时拒绝，且不增加来源 IP 计数。
    objects.set('ratelimit/2026-11-21/all', Buffer.from(String(LIMITS.allPerDay)));
    objects.set('ratelimit/2026-11-21/ip/abc', Buffer.from('1'));
    assert.equal(await deps.limiter.takeBoth('2026-11-21/ip/abc', '2026-11-21/all'), false);
    assert.equal(objects.get('ratelimit/2026-11-21/ip/abc').toString(), '1');
    assert.equal(objects.get('ratelimit/2026-11-21/all').toString(), String(LIMITS.allPerDay));

    // 两者均未满时才同时加一。
    objects.set('ratelimit/2026-11-21/all', Buffer.from('10'));
    assert.equal(await deps.limiter.takeBoth('2026-11-21/ip/abc', '2026-11-21/all'), true);
    assert.equal(objects.get('ratelimit/2026-11-21/ip/abc').toString(), '2');
    assert.equal(objects.get('ratelimit/2026-11-21/all').toString(), '11');
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  }
});

test('parseEvent reads method, source IP, content type and a base64 or plain body', () => {
  const event = Buffer.from(JSON.stringify({
    body: Buffer.from('{"a":1}').toString('base64'), isBase64Encoded: true,
    headers: { 'content-type': 'application/json; charset=utf-8' },
    requestContext: { http: { method: 'POST', sourceIp: '5.6.7.8' } },
  }));
  const parsed = parseEvent(event);
  assert.equal(parsed.method, 'POST');
  assert.equal(parsed.path, '/');
  assert.equal(parsed.sourceIp, '5.6.7.8');
  assert.equal(parsed.contentType, 'application/json; charset=utf-8');
  assert.equal(parsed.body.toString(), '{"a":1}');
  const plain = parseEvent(JSON.stringify({ body: 'hi', isBase64Encoded: false, rawPath: '/form.mjs', requestContext: { http: { method: 'POST', sourceIp: 'x' } } }));
  assert.equal(plain.path, '/form.mjs');
  assert.equal(plain.body.toString(), 'hi');
  assert.equal(plain.contentType, '');
});
