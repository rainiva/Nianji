import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createEdgeOssLimiter,
  handleFeedbackApi,
  issueCommitToken,
  issueToken,
  parseCommitToken,
  parseToken,
  tokenAge,
} from '../server/feedback/handler.mjs';
import { ATTACHMENT_KINDS, LIMITS } from '../server/feedback/limits.mjs';
import { DAILY_LIMIT } from '../server/feedback/rules.mjs';
import {
  createOssPostUpload,
  normalizeRegion,
  parseListObjectsV2Keys,
  signOssGetUrl,
  signOssV4Headers,
} from '../server/feedback/oss-v4.mjs';
import { resolveDirectMailEndpoint, signDirectMailRpc } from '../server/feedback/directmail.mjs';
import { extractClientIp, handleEsaRequest } from '../server/feedback/esa.mjs';
import { buildStaticAssets } from '../server/feedback/build-static.mjs';

const NOW = Date.parse('2026-12-15T08:00:00Z');
const KEY = 'test-salt-value';

const ENV = Object.freeze({
  ALIYUN_ACCESS_KEY_ID: 'LTAI5tTestKeyId',
  ALIYUN_ACCESS_KEY_SECRET: 'SuperSecretKeyValueNeverLog',
  OSS_REGION: 'oss-cn-hangzhou',
  OSS_BUCKET: 'nianji-feedback',
  MAIL_FROM: 'feedback@mail.toolminds.cc',
  MAIL_TO: 'owner@example.com',
  IP_SALT: KEY,
});

function xmlEscape(str) {
  return str.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

/** 模拟真实阿里云 OSS REST + DirectMail HTTP 端点的内存 fetch 实现，同时记录每次请求的外部 fetch 计数。 */
function createFakeCloudFetch({
  objects = new Map(),
  delayMs = 0,
  failOssOn = () => null,
  mailFail = false,
} = {}) {
  const mails = [];
  const log = [];
  const tick = () => (delayMs > 0 ? new Promise(r => setTimeout(r, delayMs)) : Promise.resolve());

  async function fetchImpl(url, init = {}) {
    const parsed = new URL(url);
    const method = (init.method ?? 'GET').toUpperCase();
    log.push({ host: parsed.host, method, path: parsed.pathname, query: parsed.search });
    await tick();

    if (parsed.host === 'dm.aliyuncs.com') {
      const params = new URLSearchParams(String(init.body ?? ''));
      if (mailFail) {
        return new Response(
          JSON.stringify({ Code: 'InvalidToAddress', Message: 'SECRET_DM_RAW_BODY' }),
          { status: 400, headers: { 'Content-Type': 'application/json' } },
        );
      }
      mails.push({
        action: params.get('Action'),
        from: params.get('AccountName'),
        to: params.get('ToAddress'),
        subject: params.get('Subject'),
        text: params.get('TextBody'),
        html: params.get('HtmlBody'),
        signature: params.get('Signature'),
      });
      return new Response(JSON.stringify({ EnvId: 'env-1', RequestId: 'req-1' }), { status: 200 });
    }

    if (parsed.host === 'nianji-feedback.oss-cn-hangzhou.aliyuncs.com') {
      const headers = Object.fromEntries(
        Object.entries(init.headers ?? {}).map(([k, v]) => [k.toLowerCase(), String(v)]),
      );
      assert.match(headers.authorization ?? '', /^OSS4-HMAC-SHA256 Credential=LTAI5tTestKeyId\/\d{8}\/cn-hangzhou\/oss\/aliyun_v4_request/);
      assert.equal(headers['x-oss-content-sha256'], 'UNSIGNED-PAYLOAD');

      const key = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
      const forcedErr = failOssOn({ method, key, query: parsed.search });
      if (forcedErr) {
        if (forcedErr instanceof Error) throw forcedErr;
        return new Response(`<Error><Code>${forcedErr.code}</Code></Error>`, { status: forcedErr.status });
      }

      if (method === 'GET' && parsed.searchParams.get('list-type') === '2') {
        const prefix = parsed.searchParams.get('prefix') ?? '';
        const maxKeys = Number(parsed.searchParams.get('max-keys') ?? '1000');
        const matched = [...objects.keys()].filter(k => k.startsWith(prefix)).sort().slice(0, maxKeys);
        const xml = `<?xml version="1.0" encoding="UTF-8"?><ListBucketResult>${
          matched.map(k => `<Contents><Key>${xmlEscape(k)}</Key></Contents>`).join('')
        }</ListBucketResult>`;
        return new Response(xml, { status: 200, headers: { 'Content-Type': 'application/xml' } });
      }

      if (method === 'PUT') {
        const forbid = headers['x-oss-forbid-overwrite'] === 'true';
        if (forbid && objects.has(key)) {
          return new Response('<Error><Code>FileAlreadyExists</Code></Error>', { status: 409 });
        }
        objects.set(key, String(init.body ?? ''));
        return new Response('', { status: 200 });
      }

      if (method === 'DELETE') {
        objects.delete(key);
        return new Response('', { status: 204 });
      }
    }

    throw new Error(`unexpected fetch to ${url}`);
  }

  return { fetchImpl, objects, mails, log };
}

function makeWebRequest(path, { method = 'POST', body = undefined, contentType = 'application/json; charset=utf-8', ip = '1.2.3.4' } = {}) {
  const headers = {};
  if (contentType) headers['Content-Type'] = contentType;
  headers['ali-real-client-ip'] = ip;
  return new Request(`https://feedback.ibooks.cc${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : (typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body)),
  });
}

test('DirectMail RPC HMAC-SHA1 signature matches Alibaba Cloud official test vector byte-for-byte', async () => {
  const params = {
    AccessKeyId: 'testid',
    AccountName: "<a%b'>",
    Action: 'SingleSendMail',
    AddressType: '1',
    Format: 'XML',
    HtmlBody: '4',
    RegionId: 'cn-hangzhou',
    ReplyToAddress: 'true',
    SignatureMethod: 'HMAC-SHA1',
    SignatureNonce: 'c1b2c332-4cfb-4a0f-b8cc-ebe622aa0a5c',
    SignatureVersion: '1.0',
    Subject: '3',
    TagName: '2',
    Timestamp: '2016-10-20T06:27:56Z',
    ToAddress: '1@test.com',
    Version: '2015-11-23',
  };
  const signed = await signDirectMailRpc(params, 'testsecret', 'POST');
  assert.equal(signed.signature, 'llJfXJjBW3OacrVgxxsITgYaYm0=');
  assert.match(signed.body, /^Signature=llJfXJjBW3OacrVgxxsITgYaYm0%3D&AccessKeyId=testid&/);
  assert.equal(resolveDirectMailEndpoint('cn-hangzhou'), 'https://dm.aliyuncs.com/');
  assert.equal(resolveDirectMailEndpoint('ap-southeast-1'), 'https://dm.ap-southeast-1.aliyuncs.com/');
});

test('OSS V4 signing normalizes region, locks PostObject policy fields, and bounds GET presigned URLs to 7 days', async () => {
  assert.deepEqual(normalizeRegion('oss-cn-hangzhou'), { signRegion: 'cn-hangzhou', endpointRegion: 'oss-cn-hangzhou' });
  assert.deepEqual(normalizeRegion('cn-hangzhou'), { signRegion: 'cn-hangzhou', endpointRegion: 'oss-cn-hangzhou' });

  const now = new Date('2026-12-15T08:00:00Z');
  const signed = await signOssV4Headers({
    method: 'PUT',
    region: 'oss-cn-hangzhou',
    bucket: 'nianji-feedback',
    key: 'tokens/2026-12-15/abc',
    headers: { 'content-type': 'text/plain', 'x-oss-forbid-overwrite': 'true' },
    accessKeyId: 'AKID',
    accessKeySecret: 'AKSECRET',
    now,
  });
  assert.equal(signed.url, 'https://nianji-feedback.oss-cn-hangzhou.aliyuncs.com/tokens/2026-12-15/abc');
  assert.match(signed.headers.Authorization, /^OSS4-HMAC-SHA256 Credential=AKID\/20261215\/cn-hangzhou\/oss\/aliyun_v4_request,AdditionalHeaders=host,Signature=[a-f0-9]{64}$/);
  assert.equal(signed.headers['x-oss-content-sha256'], 'UNSIGNED-PAYLOAD');
  assert.equal(signed.headers['x-oss-date'], '20261215T080000Z');

  const upload = await createOssPostUpload({
    region: 'oss-cn-hangzhou',
    bucket: 'nianji-feedback',
    key: 'feedback/2026-12-15/id-1/shot-1.jpg',
    contentType: 'image/jpeg',
    size: 43210,
    expiresSec: 300,
    accessKeyId: 'AKID',
    accessKeySecret: 'AKSECRET',
    now,
  });
  assert.equal(upload.url, 'https://nianji-feedback.oss-cn-hangzhou.aliyuncs.com/');
  assert.equal(upload.fields['x-oss-signature-version'], 'OSS4-HMAC-SHA256');
  assert.equal(upload.fields['x-oss-credential'], 'AKID/20261215/cn-hangzhou/oss/aliyun_v4_request');
  assert.equal(upload.fields['x-oss-date'], '20261215T080000Z');
  assert.equal(upload.fields['x-oss-forbid-overwrite'], 'true');
  assert.equal(upload.fields.success_action_status, '201');
  assert.match(upload.fields['x-oss-signature'], /^[a-f0-9]{64}$/);
  const decodedPolicy = JSON.parse(Buffer.from(upload.fields.policy, 'base64').toString('utf8'));
  assert.equal(decodedPolicy.expiration, '2026-12-15T08:05:00.000Z');
  assert.deepEqual(decodedPolicy.conditions, [
    { bucket: 'nianji-feedback' },
    ['eq', '$key', 'feedback/2026-12-15/id-1/shot-1.jpg'],
    ['eq', '$x-oss-content-type', 'image/jpeg'],
    ['eq', '$x-oss-forbid-overwrite', 'true'],
    ['eq', '$success_action_status', '201'],
    ['content-length-range', 43210, 43210],
    { 'x-oss-signature-version': 'OSS4-HMAC-SHA256' },
    { 'x-oss-credential': 'AKID/20261215/cn-hangzhou/oss/aliyun_v4_request' },
    { 'x-oss-date': '20261215T080000Z' },
  ]);

  const getUrl = await signOssGetUrl({
    region: 'oss-cn-hangzhou',
    bucket: 'nianji-feedback',
    key: 'feedback/2026-12-15/id-1/shot-1.jpg',
    expiresSec: 9999999,
    accessKeyId: 'AKID',
    accessKeySecret: 'AKSECRET',
    now,
  });
  const parsedUrl = new URL(getUrl);
  assert.equal(parsedUrl.origin, 'https://nianji-feedback.oss-cn-hangzhou.aliyuncs.com');
  assert.equal(parsedUrl.pathname, '/feedback/2026-12-15/id-1/shot-1.jpg');
  assert.equal(parsedUrl.searchParams.get('x-oss-additional-headers'), 'host');
  assert.equal(parsedUrl.searchParams.get('x-oss-expires'), '604800');
  assert.equal(parsedUrl.searchParams.get('x-oss-signature-version'), 'OSS4-HMAC-SHA256');
  assert.match(parsedUrl.searchParams.get('x-oss-signature') ?? '', /^[a-f0-9]{64}$/);

  assert.deepEqual(
    parseListObjectsV2Keys('<ListBucketResult><Contents><Key>a&amp;b/slot-0</Key></Contents><Contents><Key>c&amp;lt;d/slot-1</Key></Contents></ListBucketResult>'),
    ['a&b/slot-0', 'c&lt;d/slot-1'],
  );
});

test('ESA end-to-end flow stays strictly within 4 subrequests per call, stores JSON to OSS, and emails 7-day signed links', async () => {
  const cloud = createFakeCloudFetch();
  let clock = NOW;
  const overrides = { fetchImpl: cloud.fetchImpl, now: () => new Date(clock), newId: () => 'id-1' };

  // 1. GET /v1/token -> 0 external subrequests.
  const tokenRes = await handleEsaRequest(makeWebRequest('/v1/token', { method: 'GET', contentType: '' }), ENV, overrides);
  assert.equal(tokenRes.status, 200);
  assert.equal(tokenRes.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(tokenRes.headers.get('Cache-Control'), 'no-store');
  const { token } = await tokenRes.json();
  assert.equal(await tokenAge(token, clock, KEY), 0);
  assert.equal(cloud.log.length, 0, 'GET /v1/token must make zero external fetch calls');

  clock += 10_000;

  // 2. POST /v1/feedback/prepare -> strictly 3 external subrequests (<= 4 ESA limit).
  cloud.log.length = 0;
  const preparePayload = {
    version: '1.2.0',
    text: '保存后没有震动\n<script>alert(1)</script>',
    contact: '微信 abc',
    attachments: [{ kind: 'shot', contentType: 'image/jpeg', size: 12345 }],
    token,
    trap: '',
  };
  const prepRes = await handleEsaRequest(makeWebRequest('/v1/feedback/prepare', { body: preparePayload }), ENV, overrides);
  assert.equal(prepRes.status, 200);
  assert.equal(cloud.log.length, 3, 'normal prepare must consume exactly 3 subrequests (token + list + slot)');
  const prepBody = await prepRes.json();
  assert.equal(prepBody.id, 'id-1');
  assert.equal(prepBody.date, '2026-12-15');
  assert.equal(prepBody.uploads.length, 1);
  assert.equal(prepBody.uploads[0].key, 'feedback/2026-12-15/id-1/shot-1.jpg');
  assert.equal(prepBody.uploads[0].fields['x-oss-content-type'], 'image/jpeg');
  assert.equal(await tokenAge(prepBody.nextToken, clock, KEY), 0);

  // 3. POST /v1/feedback/commit -> strictly 2 external subrequests (OSS JSON + DirectMail).
  cloud.log.length = 0;
  const commitRes = await handleEsaRequest(
    makeWebRequest('/v1/feedback/commit', {
      body: {
        version: '1.2.0',
        text: '保存后没有震动\n<script>alert(1)</script>',
        contact: '微信 abc',
        commitToken: prepBody.commitToken,
      },
    }),
    ENV,
    overrides,
  );
  assert.equal(commitRes.status, 201);
  assert.equal(cloud.log.length, 2, 'commit must consume exactly 2 subrequests (OSS JSON + DirectMail)');
  const commitJson = await commitRes.json();
  assert.equal(commitJson.message, 'ok');
  assert.equal(await tokenAge(commitJson.nextToken, clock, KEY), 0);

  const storedRaw = cloud.objects.get('feedback/2026-12-15/id-1/feedback.json');
  assert.ok(storedRaw, 'feedback.json must be persisted in OSS');
  const stored = JSON.parse(storedRaw);
  assert.equal(stored.shotCount, 1);
  assert.equal(stored.attachments.length, 1);
  assert.equal(storedRaw.includes('1.2.3.4'), false);
  assert.equal('ipHash' in stored, false);

  assert.equal(cloud.mails.length, 1);
  assert.equal(cloud.mails[0].action, 'SingleSendMail');
  assert.equal(cloud.mails[0].from, ENV.MAIL_FROM);
  assert.equal(cloud.mails[0].to, ENV.MAIL_TO);
  assert.match(cloud.mails[0].subject, /^念迹反馈 · 1\.2\.0 · 保存后没有震动$/);
  assert.match(cloud.mails[0].text, /----------\n联系方式：微信 abc\n版本：1\.2\.0\n编号：2026-12-15\/id-1/);
  assert.match(cloud.mails[0].text, /x-oss-expires=604800/);
  assert.equal(cloud.mails[0].html.includes('<script>'), false, 'HTML email must escape script tags');
  assert.match(cloud.mails[0].html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);

  // 4. Duplicate commit retry is idempotent and must not send a second email.
  cloud.log.length = 0;
  const dupCommit = await handleEsaRequest(
    makeWebRequest('/v1/feedback/commit', {
      body: {
        version: '1.2.0',
        text: '保存后没有震动\n<script>alert(1)</script>',
        contact: '微信 abc',
        commitToken: prepBody.commitToken,
      },
    }),
    ENV,
    overrides,
  );
  assert.equal(dupCommit.status, 201);
  assert.equal(cloud.log.length, 1);
  assert.equal(cloud.mails.length, 1);

  // 5. Emoji right across the 30-char subject boundary never splits UTF-16 surrogate pairs.
  const emojiTok = await issueToken(clock - 10_000, KEY);
  const emojiText = `${'a'.repeat(29)}🪷记数正常`;
  const emojiPrep = await handleEsaRequest(
    makeWebRequest('/v1/feedback/prepare', {
      ip: '2.2.2.2',
      body: { version: '1.2.0', text: emojiText, contact: '', attachments: [], token: emojiTok, trap: '' },
    }),
    ENV,
    { fetchImpl: cloud.fetchImpl, now: () => new Date(clock), newId: () => 'id-emoji' },
  );
  assert.equal(emojiPrep.status, 200);
  const emojiPrepJson = await emojiPrep.json();
  const emojiCommit = await handleEsaRequest(
    makeWebRequest('/v1/feedback/commit', {
      ip: '2.2.2.2',
      body: { version: '1.2.0', text: emojiText, contact: '', commitToken: emojiPrepJson.commitToken },
    }),
    ENV,
    { fetchImpl: cloud.fetchImpl, now: () => new Date(clock), newId: () => 'id-emoji' },
  );
  assert.equal(emojiCommit.status, 201);
  assert.equal(cloud.mails[1].subject, `念迹反馈 · 1.2.0 · ${'a'.repeat(29)}🪷`);
});

test('bot submissions, tampered commit payloads, expired tokens, and mail errors follow exact security contracts', async () => {
  const cloud = createFakeCloudFetch({ mailFail: true });
  let clock = NOW;
  const overrides = { fetchImpl: cloud.fetchImpl, now: () => new Date(clock), newId: () => 'id-bot' };

  const botTokens = [
    [await issueToken(clock - 10_000, KEY), 'https://spam.example'],
    [await issueToken(clock - (LIMITS.minFillMs - 1), KEY), ''],
    [await issueToken(clock + 5_000, KEY), ''],
  ];
  for (const [tok, trap] of botTokens) {
    cloud.log.length = 0;
    const res = await handleEsaRequest(
      makeWebRequest('/v1/feedback/prepare', {
        body: { version: '1.2.0', text: '正文', contact: '', attachments: [], token: tok, trap },
      }),
      ENV,
      overrides,
    );
    assert.equal(res.status, 201);
    assert.equal((await res.json()).mode, 'done');
    assert.equal(cloud.log.length, 0);
  }

  const validTok = await issueToken(clock - 10_000, KEY);
  const expiredTok = await issueToken(clock - LIMITS.maxFormAgeMs - 1, KEY);
  const forgedTok = await issueToken(clock - 10_000, 'wrong-key');
  for (const [tok, expectedStatus] of [[forgedTok, 400], ['bad', 400], [expiredTok, 410]]) {
    cloud.log.length = 0;
    const res = await handleEsaRequest(
      makeWebRequest('/v1/feedback/prepare', {
        body: { version: '1.2.0', text: '正文', contact: '', attachments: [], token: tok, trap: '' },
      }),
      ENV,
      overrides,
    );
    assert.equal(res.status, expectedStatus);
    assert.equal(cloud.log.length, 0);
  }

  const prep = await handleEsaRequest(
    makeWebRequest('/v1/feedback/prepare', {
      body: { version: '1.2.0', text: '原始正文\r\nBcc: evil@x.com', contact: '', attachments: [], token: validTok, trap: '' },
    }),
    ENV,
    overrides,
  );
  assert.equal(prep.status, 200);
  const { commitToken } = await prep.json();

  const tamperedCommit = await handleEsaRequest(
    makeWebRequest('/v1/feedback/commit', {
      body: { version: '1.2.0', text: '被篡改的正文', contact: '', commitToken },
    }),
    ENV,
    overrides,
  );
  assert.equal(tamperedCommit.status, 400);

  const oldClock = clock;
  clock = oldClock + LIMITS.commitTtlMs + 1;
  const expiredCommit = await handleEsaRequest(
    makeWebRequest('/v1/feedback/commit', {
      body: { version: '1.2.0', text: '原始正文\r\nBcc: evil@x.com', contact: '', commitToken },
    }),
    ENV,
    overrides,
  );
  assert.equal(expiredCommit.status, 410);
  clock = oldClock;

  const logged = [];
  const origError = console.error;
  console.error = (...args) => logged.push(args.map(String).join(' '));
  try {
    const mailFailCommit = await handleEsaRequest(
      makeWebRequest('/v1/feedback/commit', {
        body: { version: '1.2.0', text: '原始正文\r\nBcc: evil@x.com', contact: '', commitToken },
      }),
      ENV,
      overrides,
    );
    assert.equal(mailFailCommit.status, 202);
    assert.ok(cloud.objects.has('feedback/2026-12-15/id-bot/feedback.json'));
    assert.equal(logged.length, 1);
    assert.match(logged[0], /code=InvalidToAddress status=400/);
    assert.equal(logged[0].includes('SECRET_DM_RAW_BODY'), false);
    assert.equal(logged[0].includes(ENV.ALIYUN_ACCESS_KEY_SECRET), false);
  } finally {
    console.error = origError;
  }
});

test('bad requests and invalid attachments are rejected with 0 subrequests', async () => {
  const cloud = createFakeCloudFetch();
  const tok = await issueToken(NOW - 10_000, KEY);
  const base = { version: '1.2.0', text: '正文', contact: '', attachments: [], token: tok, trap: '' };
  const cases = [
    [makeWebRequest('/v1/token', { method: 'POST', body: {} }), 405],
    [makeWebRequest('/v1/unknown', { method: 'POST', body: base }), 404],
    [makeWebRequest('/v1/feedback/prepare', { method: 'GET', contentType: '' }), 405],
    [makeWebRequest('/v1/feedback/prepare', { contentType: 'text/plain', body: '{}' }), 415],
    [makeWebRequest('/v1/feedback/prepare', { body: 'not-json' }), 400],
    [makeWebRequest('/v1/feedback/prepare', { body: { ...base, text: '   ' } }), 400],
    [makeWebRequest('/v1/feedback/prepare', { body: { ...base, text: '字'.repeat(LIMITS.maxTextChars + 1) } }), 400],
    [makeWebRequest('/v1/feedback/prepare', { body: { ...base, text: 'bad\uFFFD' } }), 400],
    [makeWebRequest('/v1/feedback/prepare', { body: { ...base, extra: 1 } }), 400],
    [makeWebRequest('/v1/feedback/prepare', { body: { ...base, attachments: [{ kind: 'unknown', contentType: 'image/jpeg', size: 10 }] } }), 400],
    [makeWebRequest('/v1/feedback/prepare', { body: { ...base, attachments: [{ kind: 'shot', contentType: 'image/gif', size: 10 }] } }), 415],
    [makeWebRequest('/v1/feedback/prepare', { body: { ...base, attachments: [{ kind: 'shot', contentType: 'image/jpeg', size: 0 }] } }), 400],
    [makeWebRequest('/v1/feedback/prepare', { body: { ...base, attachments: [{ kind: 'shot', contentType: 'image/jpeg', size: LIMITS.maxShotBytes + 1 }] } }), 413],
    [makeWebRequest('/v1/feedback/prepare', {
      body: { ...base, attachments: Array.from({ length: LIMITS.maxShots + 1 }, () => ({ kind: 'shot', contentType: 'image/jpeg', size: 10 })) },
    }), 400],
    [makeWebRequest('/v1/feedback/prepare', { body: 'x'.repeat(LIMITS.maxMetaBodyBytes + 1) }), 413],
    [makeWebRequest('/v1/feedback/commit', { body: { version: '1.2.0', text: 'a', contact: '', commitToken: 'bad' } }), 400],
  ];
  for (const [req, status] of cases) {
    cloud.log.length = 0;
    const res = await handleEsaRequest(req, ENV, { fetchImpl: cloud.fetchImpl, now: () => new Date(NOW) });
    assert.equal(res.status, status);
    assert.equal(cloud.log.length, 0);
  }
});

test('20 concurrent requests strictly honor per-IP cap, single-use replay lock, cross-midnight replay, global cap, and transient 500 token rollback within <=4 subrequests', async () => {
  const sharedObjects = new Map();
  let seq = 0;

  const perCallCounts = [];
  const responses = await Promise.all(
    Array.from({ length: 20 }, async (_, i) => {
      const cloud = createFakeCloudFetch({ objects: sharedObjects, delayMs: 2 });
      const tok = await issueToken(NOW - 10_000, KEY);
      const res = await handleEsaRequest(
        makeWebRequest('/v1/feedback/prepare', {
          ip: '9.9.9.9',
          body: { version: '1.2.0', text: `并发 ${i}`, contact: '', attachments: [], token: tok, trap: '' },
        }),
        ENV,
        { fetchImpl: cloud.fetchImpl, now: () => new Date(NOW), newId: () => `c-${++seq}` },
      );
      perCallCounts.push(cloud.log.length);
      return { res, tok };
    }),
  );
  const okCount = responses.filter(r => r.res.status === 200).length;
  assert.ok(okCount >= 1 && okCount <= LIMITS.perIpPerDay);
  assert.equal(responses.filter(r => r.res.status === 429).length, 20 - okCount);
  assert.ok(perCallCounts.every(n => n <= 4));

  let busyTok = null;
  for (const item of responses) {
    if (item.res.status === 429) {
      const body = await item.res.json();
      if (body.message === 'busy') {
        busyTok = item.tok;
        break;
      }
    }
  }
  if (busyTok && okCount < LIMITS.perIpPerDay) {
    const cloudRetryBusy = createFakeCloudFetch({ objects: sharedObjects });
    const retriedBusy = await handleEsaRequest(
      makeWebRequest('/v1/feedback/prepare', {
        ip: '9.9.9.9',
        body: { version: '1.2.0', text: '并发冲突后原地重试', contact: '', attachments: [], token: busyTok, trap: '' },
      }),
      ENV,
      { fetchImpl: cloudRetryBusy.fetchImpl, now: () => new Date(NOW), newId: () => `b-${++seq}` },
    );
    assert.equal(retriedBusy.status, 200);
    assert.ok(cloudRetryBusy.log.length <= 4);
  }
  const currentUsed = [...sharedObjects.keys()].filter(k => k.startsWith('ratelimit/2026-12-15/ip/')).length;

  for (let i = currentUsed; i < LIMITS.perIpPerDay; i += 1) {
    const cloud = createFakeCloudFetch({ objects: sharedObjects });
    const tok = await issueToken(NOW - 10_000, KEY);
    const res = await handleEsaRequest(
      makeWebRequest('/v1/feedback/prepare', {
        ip: '9.9.9.9',
        body: { version: '1.2.0', text: `补齐 ${i}`, contact: '', attachments: [], token: tok, trap: '' },
      }),
      ENV,
      { fetchImpl: cloud.fetchImpl, now: () => new Date(NOW), newId: () => `s-${++seq}` },
    );
    assert.equal(res.status, 200);
    assert.ok(cloud.log.length <= 4);
  }
  {
    const cloud = createFakeCloudFetch({ objects: sharedObjects });
    const tok = await issueToken(NOW - 10_000, KEY);
    const blocked = await handleEsaRequest(
      makeWebRequest('/v1/feedback/prepare', {
        ip: '9.9.9.9',
        body: { version: '1.2.0', text: '超额', contact: '', attachments: [], token: tok, trap: '' },
      }),
      ENV,
      { fetchImpl: cloud.fetchImpl, now: () => new Date(NOW) },
    );
    assert.equal(blocked.status, 429);
    assert.equal((await blocked.json()).message, DAILY_LIMIT);
    assert.equal(cloud.log.length, 2);
  }

  const replayTok = await issueToken(NOW - 10_000, KEY);
  const replayRes = await Promise.all(
    Array.from({ length: 20 }, () => {
      const cloud = createFakeCloudFetch({ objects: sharedObjects, delayMs: 1 });
      return handleEsaRequest(
        makeWebRequest('/v1/feedback/prepare', {
          ip: '8.8.8.8',
          body: { version: '1.2.0', text: '重放', contact: '', attachments: [], token: replayTok, trap: '' },
        }),
        ENV,
        { fetchImpl: cloud.fetchImpl, now: () => new Date(NOW), newId: () => `r-${++seq}` },
      );
    }),
  );
  assert.equal(replayRes.filter(r => r.status === 200).length, 1);
  assert.equal(replayRes.filter(r => r.status === 410).length, 19);

  const midnightObjects = new Map();
  const preMidnight = Date.parse('2026-12-15T23:55:00Z');
  const sharedMidTok = await issueToken(preMidnight, KEY);
  const cloudMid = createFakeCloudFetch({ objects: midnightObjects });
  const r1 = await handleEsaRequest(
    makeWebRequest('/v1/feedback/prepare', {
      ip: '5.5.5.5',
      body: { version: '1.2.0', text: '午夜前', contact: '', attachments: [], token: sharedMidTok, trap: '' },
    }),
    ENV,
    { fetchImpl: cloudMid.fetchImpl, now: () => new Date(preMidnight + 10_000), newId: () => 'mid-1' },
  );
  assert.equal(r1.status, 200);
  const r2 = await handleEsaRequest(
    makeWebRequest('/v1/feedback/prepare', {
      ip: '5.5.5.5',
      body: { version: '1.2.0', text: '午夜后重放', contact: '', attachments: [], token: sharedMidTok, trap: '' },
    }),
    ENV,
    { fetchImpl: cloudMid.fetchImpl, now: () => new Date(Date.parse('2026-12-16T00:05:00Z')), newId: () => 'mid-2' },
  );
  assert.equal(r2.status, 410);

  const fullDayObjects = new Map();
  for (let i = 0; i < LIMITS.allPerDay; i += 1) {
    fullDayObjects.set(`ratelimit/2026-12-15/ip/user${i}/slot-0`, '1');
  }
  const cloudFull = createFakeCloudFetch({ objects: fullDayObjects });
  const freshTok = await issueToken(NOW - 10_000, KEY);
  const fullRes = await handleEsaRequest(
    makeWebRequest('/v1/feedback/prepare', {
      ip: '3.3.3.3',
      body: { version: '1.2.0', text: '全站满额', contact: '', attachments: [], token: freshTok, trap: '' },
    }),
    ENV,
    { fetchImpl: cloudFull.fetchImpl, now: () => new Date(NOW) },
  );
  assert.equal(fullRes.status, 429);
  assert.equal(cloudFull.log.length, 2);

  const retryObjects = new Map();
  let failSlot = true;
  const retryTok = await issueToken(NOW - 10_000, KEY);
  const retryCloud = createFakeCloudFetch({
    objects: retryObjects,
    failOssOn: ({ method, key }) => (failSlot && method === 'PUT' && key.startsWith('ratelimit/')
      ? { status: 503, code: 'ServiceUnavailable' }
      : null),
  });
  const origErr = console.error;
  console.error = () => {};
  try {
    const failed = await handleEsaRequest(
      makeWebRequest('/v1/feedback/prepare', {
        ip: '7.7.7.7',
        body: { version: '1.2.0', text: '瞬时故障重试', contact: '', attachments: [], token: retryTok, trap: '' },
      }),
      ENV,
      { fetchImpl: retryCloud.fetchImpl, now: () => new Date(NOW), newId: () => 'retry-1' },
    );
    assert.equal(failed.status, 500);
    assert.equal(retryCloud.log.length, 4);
    const parsedRetry = await parseToken(retryTok, NOW, KEY);
    assert.equal(retryObjects.has(`tokens/${parsedRetry.issuedDate}/${parsedRetry.nonce}`), false);

    failSlot = false;
    retryCloud.log.length = 0;
    const recovered = await handleEsaRequest(
      makeWebRequest('/v1/feedback/prepare', {
        ip: '7.7.7.7',
        body: { version: '1.2.0', text: '瞬时故障重试', contact: '', attachments: [], token: retryTok, trap: '' },
      }),
      ENV,
      { fetchImpl: retryCloud.fetchImpl, now: () => new Date(NOW), newId: () => 'retry-1' },
    );
    assert.equal(recovered.status, 200);
    assert.equal(retryCloud.log.length, 3);
  } finally {
    console.error = origErr;
  }
});

test('extractClientIp, bounded body reading, missing env fail-closed, commitToken parsing, and buildStaticAssets work as specified', async () => {
  assert.equal(extractClientIp({ info: { remote_addr: '1.1.1.1', clientIp: '10.0.0.1' }, headers: new Headers({ 'ali-real-client-ip': '2.2.2.2' }) }), '1.1.1.1');
  assert.equal(extractClientIp({ info: { clientIp: '10.0.0.1' }, headers: new Headers({ 'ali-real-client-ip': '2.2.2.2' }) }), '10.0.0.1');
  assert.equal(extractClientIp({ headers: new Headers({ 'ali-real-client-ip': '2.2.2.2' }) }), '2.2.2.2');
  assert.equal(extractClientIp({ headers: new Headers({ 'x-forwarded-for': '3.3.3.3, 4.4.4.4' }) }), 'unknown');
  assert.equal(extractClientIp({ headers: new Headers() }), 'unknown');

  const hugeHeaderReq = new Request('https://feedback.ibooks.cc/v1/feedback/prepare', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Content-Length': String(LIMITS.maxMetaBodyBytes + 1) },
    body: '{}',
  });
  const hugeHeaderRes = await handleEsaRequest(hugeHeaderReq, {});
  assert.equal(hugeHeaderRes.status, 413);

  const origErr = console.error;
  const logged = [];
  console.error = (...args) => logged.push(args.map(String).join(' '));
  try {
    const res = await handleEsaRequest(makeWebRequest('/v1/token', { method: 'GET', contentType: '' }), { ALIYUN_ACCESS_KEY_SECRET: 'TOP_SECRET' });
    assert.equal(res.status, 500);
    assert.match(logged.join('\n'), /code=MISSING_ENV_ALIYUN_ACCESS_KEY_ID/);
    assert.equal(logged.join('\n').includes('TOP_SECRET'), false);
  } finally {
    console.error = origErr;
  }

  const badKeyTok = await issueCommitToken(
    { id: 'id-1', date: '2026-12-15', issuedMs: NOW, payloadHash: 'a'.repeat(32), attachments: [{ kind: 'shot', key: '../evil', contentType: 'image/jpeg', size: 10 }] },
    KEY,
  );
  assert.equal(await parseCommitToken(badKeyTok, NOW, KEY), null);

  assert.deepEqual(Object.keys(ATTACHMENT_KINDS), ['shot']);

  const tmpOut = mkdtempSync(join(tmpdir(), 'nianji-esa-static-'));
  try {
    buildStaticAssets(tmpOut);
    const html = readFileSync(join(tmpOut, 'index.html'), 'utf8');
    assert.match(html, /<title>念迹 · 问题反馈<\/title>/);
    assert.match(html, /<script type="module" src="\/form\.mjs"><\/script>/);
    assert.match(readFileSync(join(tmpOut, '404.html'), 'utf8'), /not found/);
    for (const name of ['form.mjs', 'rules.mjs', 'limits.mjs']) {
      assert.equal(
        readFileSync(join(tmpOut, name), 'utf8'),
        readFileSync(new URL(`../server/feedback/${name}`, import.meta.url), 'utf8'),
        name,
      );
    }
  } finally {
    rmSync(tmpOut, { recursive: true, force: true });
  }

  assert.equal(typeof handleFeedbackApi, 'function');
  assert.equal(typeof createEdgeOssLimiter, 'function');
});
