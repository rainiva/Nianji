import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LIMITS as FEEDBACK_LIMITS } from '../server/feedback/limits.mjs';
import {
  DAILY_LIMIT,
  commitBody,
  draftProblem,
  feedbackMessage,
  fitWithin,
  hasUnsent,
  isSafeOssUploadUrl,
  prepareBody,
  problemField,
  sendOutcome,
  versionFrom,
} from '../server/feedback/rules.mjs';
import { SECURITY_HEADERS, renderFeedbackPage } from '../server/feedback/site.mjs';

const shot = (bytes) => ({ bytes, contentType: 'image/jpeg', blob: { size: bytes } });
const draft = (changes = {}) => ({ text: '保存后没有震动', contact: '', shots: [], ...changes });

test('a draft needs non-blank text and stays within every limit', () => {
  assert.equal(draftProblem(draft()), null);
  assert.equal(draftProblem(draft({ text: ' \n ' })), 'TEXT_EMPTY');
  assert.equal(draftProblem(draft({ text: '字'.repeat(FEEDBACK_LIMITS.maxTextChars) })), null);
  assert.equal(draftProblem(draft({ text: '字'.repeat(FEEDBACK_LIMITS.maxTextChars + 1) })), 'TEXT_TOO_LONG');
  assert.equal(draftProblem(draft({ text: '坏字符\uFFFD' })), 'TEXT_INVALID');
  assert.equal(draftProblem(draft({ contact: 'a'.repeat(FEEDBACK_LIMITS.maxContactChars + 1) })), 'CONTACT_TOO_LONG');
  assert.equal(draftProblem(draft({ contact: 'bad\uFFFD@x' })), 'CONTACT_INVALID');
  assert.equal(draftProblem(draft({ shots: [shot(1), shot(1), shot(1), shot(1)] })), 'TOO_MANY_SHOTS');
  assert.equal(draftProblem(draft({ shots: [shot(0)] })), 'SHOT_TOO_LARGE');
  assert.equal(draftProblem(draft({ shots: [shot(FEEDBACK_LIMITS.maxShotBytes + 1)] })), 'SHOT_TOO_LARGE');
  const max = FEEDBACK_LIMITS.maxShotBytes;
  assert.equal(draftProblem(draft({ shots: [shot(max), shot(max), shot(max)] })), null);
});

test('prepareBody and commitBody carry only lightweight metadata without raw binary or base64 blobs', () => {
  const prep = JSON.parse(
    prepareBody(draft({ text: '  文字  ', contact: ' 微信 abc ', shots: [shot(1234)] }), '1.2.0', 't.n.s', ''),
  );
  assert.deepEqual(prep, {
    version: '1.2.0',
    text: '文字',
    contact: '微信 abc',
    attachments: [{ kind: 'shot', contentType: 'image/jpeg', size: 1234 }],
    token: 't.n.s',
    trap: '',
  });
  const commit = JSON.parse(commitBody(draft({ text: '  文字  ', contact: ' 微信 abc ' }), '1.2.0', 'commit.tok'));
  assert.deepEqual(commit, {
    version: '1.2.0',
    text: '文字',
    contact: '微信 abc',
    commitToken: 'commit.tok',
  });
});

test('the version comes only from ?v= on the page address, trimmed and capped', () => {
  assert.equal(versionFrom('?v=1.2.0'), '1.2.0');
  assert.equal(versionFrom('?v=%201.2.0%20&x=1'), '1.2.0');
  assert.equal(versionFrom(''), '未知');
  assert.equal(versionFrom('?v=%20'), '未知');
  assert.equal(versionFrom('?v=1.2\uFFFD'), '未知');
  assert.equal(versionFrom(`?v=${'9'.repeat(FEEDBACK_LIMITS.maxVersionChars + 5)}`).length, FEEDBACK_LIMITS.maxVersionChars);
  const emojiVer = versionFrom(`?v=${encodeURIComponent(`${'1'.repeat(FEEDBACK_LIMITS.maxVersionChars - 1)}🪷extra`)}`);
  assert.equal(emojiVer, `${'1'.repeat(FEEDBACK_LIMITS.maxVersionChars - 1)}🪷`);
});

test('isSafeOssUploadUrl only allows standard HTTPS Alibaba Cloud OSS bucket origins', () => {
  assert.equal(isSafeOssUploadUrl('https://nianji-feedback.oss-cn-hangzhou.aliyuncs.com/'), true);
  assert.equal(isSafeOssUploadUrl('https://nianji-feedback.oss-cn-hangzhou.aliyuncs.com'), true);
  assert.equal(isSafeOssUploadUrl('http://nianji-feedback.oss-cn-hangzhou.aliyuncs.com/'), false);
  assert.equal(isSafeOssUploadUrl('https://evil.example.com/'), false);
  assert.equal(isSafeOssUploadUrl('https://nianji-feedback.oss-cn-hangzhou.aliyuncs.com/extra'), false);
  assert.equal(isSafeOssUploadUrl('https://nianji-feedback.oss-cn-hangzhou.aliyuncs.com.evil.com/'), false);
});

// 浏览器脚本不硬编码任何外部网址：仅连同源 /v1/* 及经白名单校验的 OSS 直传端点，严禁不安全 DOM/存储 API。
test('browser scripts avoid hardcoded URLs, unsafe DOM/storage APIs, and lock CSP strictly', () => {
  for (const name of ['form.mjs', 'rules.mjs', 'limits.mjs']) {
    const source = readFileSync(new URL(`../server/feedback/${name}`, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /\bhttps?:\/\//i, name);
  }
  const form = readFileSync(new URL('../server/feedback/form.mjs', import.meta.url), 'utf8');
  assert.match(form, /fetch\('\/v1\/token'/);
  assert.match(form, /postJson\('\/v1\/feedback\/prepare'/);
  assert.match(form, /postJson\('\/v1\/feedback\/commit'/);
  assert.match(form, /isSafeOssUploadUrl\(upload\?\.url\)/);
  assert.match(form, /'Content-Type': 'application\/json; charset=utf-8'/);
  assert.doesNotMatch(form, /innerHTML|localStorage|sessionStorage|document\.cookie|navigator\./);

  const csp = SECURITY_HEADERS['Content-Security-Policy'];
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /script-src 'self';/);
  assert.match(csp, /connect-src 'self' https:\/\/\*\.aliyuncs\.com;/);
  assert.match(csp, /frame-ancestors 'none'/);
});

test('HTTP results map to what the page can tell the user', () => {
  assert.equal(sendOutcome(200), 'OK');
  assert.equal(sendOutcome(201), 'OK');
  assert.equal(sendOutcome(202), 'OK');
  assert.equal(sendOutcome(null), 'OFFLINE');
  assert.equal(sendOutcome(429, DAILY_LIMIT), 'RATE_LIMITED');
  assert.equal(sendOutcome(429), 'BUSY');
  assert.equal(sendOutcome(429, 'ResourceThrottled'), 'BUSY');
  assert.equal(sendOutcome(410), 'EXPIRED');
  for (const status of [400, 413, 415]) assert.equal(sendOutcome(status), 'REJECTED');
  for (const status of [500, 502, 503, 404]) assert.equal(sendOutcome(status), 'SERVER');
});

test('every submission message is concise, avoids "失败" and trailing periods', () => {
  const expected = {
    OK: '反馈已收到，谢谢',
    OFFLINE: '暂未发出，请检查网络后重试',
    TOKEN_READY: '网络已恢复，请再点一次发送',
    RATE_LIMITED: '今日反馈次数已满，请明天再试',
    BUSY: '当前服务器正忙，请稍后重试',
    REJECTED: '暂无法提交，请检查内容或截图',
    EXPIRED: '页面已过期，请先复制文字后刷新',
    SERVER: '暂时无法发送，请稍后重试',
  };
  for (const [outcome, message] of Object.entries(expected)) {
    assert.equal(feedbackMessage(outcome), message, outcome);
    assert.doesNotMatch(message, /失败/, outcome);
    assert.doesNotMatch(message, /。$/, outcome);
  }
  assert.equal(feedbackMessage('TEXT_EMPTY'), '先写下反馈内容');
  assert.equal(feedbackMessage('SHOT_TOO_LARGE'), '这张图太大或无法读取，请换一张');
  for (const invalidKey of ['TEXT_INVALID', 'CONTACT_INVALID']) {
    const msg = feedbackMessage(invalidKey);
    assert.ok(msg.length > 0, invalidKey);
    assert.doesNotMatch(msg, /失败/, invalidKey);
    assert.doesNotMatch(msg, /。$/, invalidKey);
  }
});

// 方案一（2026-12-03 用户选定）：保留念迹润玉松青配色，成功以润玉浮签浮于底栏上方，异常在底栏原地替换版本号小字。
test('the static page preserves Nianji jade branding, light/dark tokens, and footer slot layout', () => {
  const html = renderFeedbackPage();
  const form = readFileSync(new URL('../server/feedback/form.mjs', import.meta.url), 'utf8');
  assert.match(html, /<title>念迹 · 问题反馈<\/title>/);
  assert.doesNotMatch(html, /卷舒/);
  assert.match(html, /--paper: #F3EEE2;[\s\S]*--ink: #4F7262;[\s\S]*--ink-fill: #8AAA98;/);
  assert.match(html, /prefers-color-scheme: dark[\s\S]*--paper: #131716;[\s\S]*--ink: #93C2AE;/);
  assert.doesNotMatch(html, /--notice\b|class="notice|截图会直接发送/);
  assert.match(html, /<div class="foot-wrap">[\s\S]*?<div class="tip" id="done" role="status"[\s\S]*?<footer>[\s\S]*?<div class="slot">[\s\S]*?id="version"[\s\S]*?id="failure" role="alert"[\s\S]*?<button type="button" id="send">/);
  assert.match(html, /id="nj-extra"/);
  assert.match(html, /label\.label:first-of-type\s*\{\s*margin-top:\s*0;\s*\}/);
  assert.doesNotMatch(html, /frame-ancestors/, 'meta CSP must omit frame-ancestors to avoid browser console warnings');
  assert.doesNotMatch(form, /window\.scrollTo/);
});

test('leaving asks first only when something was filled', () => {
  assert.equal(hasUnsent(draft({ text: ' ' })), false);
  assert.equal(hasUnsent(draft()), true);
  assert.equal(hasUnsent(draft({ text: '', contact: 'x' })), true);
  assert.equal(hasUnsent(draft({ text: '', shots: [shot(1)] })), true);
});

test('scaling keeps the aspect ratio, never enlarges and stays at least 1 pixel', () => {
  assert.deepEqual(fitWithin(1260, 2800, 2000), { width: 900, height: 2000 });
  assert.deepEqual(fitWithin(2800, 1260, 2000), { width: 2000, height: 900 });
  assert.deepEqual(fitWithin(800, 600, 2000), { width: 800, height: 600 });
  assert.deepEqual(fitWithin(1, 10000, 2000), { width: 1, height: 2000 });
  assert.deepEqual(fitWithin(10000, 1, 2000), { width: 2000, height: 1 });
});

test('each draft problem is shown under the field it is about', () => {
  assert.equal(problemField('TEXT_EMPTY'), 'TEXT');
  assert.equal(problemField('TEXT_TOO_LONG'), 'TEXT');
  assert.equal(problemField('TEXT_INVALID'), 'TEXT');
  assert.equal(problemField('CONTACT_TOO_LONG'), 'CONTACT');
  assert.equal(problemField('CONTACT_INVALID'), 'CONTACT');
  assert.equal(problemField('TOO_MANY_SHOTS'), 'SHOTS');
  assert.equal(problemField('SHOT_TOO_LARGE'), 'SHOTS');
});

test('form.mjs handles token bootstrap, compression locking, OSS partial-upload resume, draft invalidation, and clean retry', async () => {
  const makeEl = (tag = 'div', id = '') => {
    const listeners = new Map();
    const classes = new Set();
    const el = {
      tagName: tag.toUpperCase(), id, className: '', value: '', textContent: '', hidden: false, disabled: false,
      children: [], attributes: new Map(), parent: null,
      classList: { add: c => classes.add(c), remove: c => classes.delete(c), has: c => classes.has(c) },
      setAttribute: (k, v) => el.attributes.set(k, v),
      addEventListener: (type, fn) => {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      dispatch(type, event = {}) {
        for (const fn of listeners.get(type) ?? []) fn({ target: el, ...event });
      },
      append(...nodes) {
        for (const n of nodes) { n.parent = el; el.children.push(n); }
      },
      insertBefore(node, ref) {
        node.parent = el;
        const idx = el.children.indexOf(ref);
        if (idx >= 0) el.children.splice(idx, 0, node); else el.children.push(node);
      },
      remove() {
        if (!el.parent) return;
        const idx = el.parent.children.indexOf(el);
        if (idx >= 0) el.parent.children.splice(idx, 1);
        el.parent = null;
      },
      querySelectorAll(selector) {
        if (selector === '.shot') return el.children.filter(c => c.className === 'shot');
        return [];
      },
      click() {},
      focus() {},
      scrollIntoView() {},
    };
    return el;
  };

  const elements = new Map();
  for (const [id, tag] of [
    ['text', 'textarea'], ['contact', 'input'], ['nj-extra', 'input'], ['count', 'span'],
    ['text-note', 'p'], ['contact-note', 'p'], ['shot-note', 'p'], ['shot-count', 'span'],
    ['shots', 'div'], ['add-shot', 'button'], ['shot-input', 'input'], ['send', 'button'],
    ['version', 'p'], ['failure', 'div'], ['failure-text', 'span'], ['done', 'div'], ['done-text', 'span'],
  ]) {
    elements.set(id, makeEl(tag, id));
  }
  elements.get('shots').append(elements.get('add-shot'));
  elements.get('failure').hidden = true;
  elements.get('done').hidden = true;

  const windowListeners = new Map();
  const pendingLoads = [];
  const fetchCalls = [];
  const revokedUrls = [];
  let blobSeq = 0;

  class FakeFormData {
    constructor() { this.entries = []; }
    append(k, v) { this.entries.push([k, v]); }
  }

  const savedGlobals = {
    document: globalThis.document,
    window: globalThis.window,
    location: globalThis.location,
    Image: globalThis.Image,
    FormData: globalThis.FormData,
    fetch: globalThis.fetch,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    createObjectURL: URL.createObjectURL,
    revokeObjectURL: URL.revokeObjectURL,
  };

  const flush = async () => {
    for (let i = 0; i < 8; i++) await new Promise(resolve => setImmediate(resolve));
  };

  try {
    globalThis.location = { search: '?v=1.2.0' };
    globalThis.window = {
      addEventListener(type, fn) {
        if (!windowListeners.has(type)) windowListeners.set(type, []);
        windowListeners.get(type).push(fn);
      },
    };
    globalThis.document = {
      getElementById: id => elements.get(id),
      createElement(tag) {
        if (tag === 'canvas') {
          return {
            width: 0, height: 0,
            getContext: () => ({ fillStyle: '', fillRect() {}, drawImage() {} }),
            toBlob: cb => cb({ size: 240, tag: `blob-${blobSeq + 1}` }),
          };
        }
        return makeEl(tag);
      },
    };
    globalThis.Image = class FakeImage {
      constructor() { this.naturalWidth = 100; this.naturalHeight = 100; }
      set src(url) {
        this._src = url;
        pendingLoads.push(() => this.onload?.());
      }
    };
    globalThis.FormData = FakeFormData;
    globalThis.requestAnimationFrame = cb => { cb(); return 0; };
    URL.createObjectURL = () => `blob:test-${++blobSeq}`;
    URL.revokeObjectURL = url => { revokedUrls.push(url); };
    globalThis.fetch = (url, init) => new Promise((resolve, reject) => {
      fetchCalls.push({ url, init, resolve, reject });
    });

    await import('../server/feedback/form.mjs?nianji-esa-state-machine');

    assert.equal(fetchCalls.length, 1);
    assert.equal(fetchCalls[0].url, '/v1/token');
    fetchCalls[0].reject(new Error('offline'));
    await flush();

    assert.equal(elements.get('version').textContent, '仅附带版本号 1.2.0，不收集设备信息');
    elements.get('text').value = '保存后没有震动';
    elements.get('send').dispatch('click');
    assert.equal(fetchCalls.length, 2);
    assert.equal(fetchCalls[1].url, '/v1/token');
    fetchCalls[1].resolve({ ok: true, status: 200, json: async () => ({ token: '1000.boot.sig' }) });
    await flush();
    assert.equal(elements.get('failure').hidden, false);
    assert.equal(elements.get('failure-text').textContent, feedbackMessage('TOKEN_READY'));

    elements.get('shot-input').files = [{ name: 'a.png' }];
    elements.get('shot-input').dispatch('change');
    assert.equal(elements.get('send').disabled, true);
    elements.get('send').dispatch('click');
    assert.equal(fetchCalls.length, 2);
    pendingLoads.shift()();
    await flush();

    elements.get('shot-input').files = [{ name: 'b.png' }];
    elements.get('shot-input').dispatch('change');
    const removeBtn = elements.get('shots').querySelectorAll('.shot')[0].children[1];
    assert.equal(removeBtn.disabled, true);
    removeBtn.dispatch('click');
    assert.equal(elements.get('shots').querySelectorAll('.shot').length, 1);
    pendingLoads.shift()();
    await flush();
    assert.equal(elements.get('shots').querySelectorAll('.shot').length, 2);

    elements.get('send').dispatch('click');
    elements.get('send').dispatch('click');
    assert.equal(fetchCalls.length, 3);
    assert.equal(fetchCalls[2].url, '/v1/feedback/prepare');
    fetchCalls[2].resolve({ status: 500, json: async () => ({ message: 'err' }) });
    await flush();
    assert.equal(elements.get('failure').hidden, false);

    elements.get('send').dispatch('click');
    assert.equal(fetchCalls.length, 4);
    assert.equal(JSON.parse(fetchCalls[3].init.body).token, '1000.boot.sig');
    fetchCalls[3].resolve({
      status: 200,
      json: async () => ({
        id: 'id-1',
        date: '2026-12-15',
        commitToken: 'commit.tok.1',
        nextToken: '2000.rotated.sig',
        uploads: [
          { url: 'https://nianji-feedback.oss-cn-hangzhou.aliyuncs.com/', fields: { key: 'k1', policy: 'p1' } },
          { url: 'https://nianji-feedback.oss-cn-hangzhou.aliyuncs.com/', fields: { key: 'k2', policy: 'p2' } },
        ],
      }),
    });
    await flush();

    assert.equal(fetchCalls.length, 5);
    assert.equal(fetchCalls[4].url, 'https://nianji-feedback.oss-cn-hangzhou.aliyuncs.com/');
    fetchCalls[4].resolve({ status: 201 });
    await flush();

    assert.equal(fetchCalls.length, 6);
    fetchCalls[5].reject(new Error('network lost'));
    await flush();
    assert.equal(elements.get('failure-text').textContent, feedbackMessage('OFFLINE'));

    // Resume skips /prepare and shot #1, retries shot #2 directly.
    elements.get('send').dispatch('click');
    assert.equal(fetchCalls.length, 7);
    assert.equal(fetchCalls[6].init.body.entries.find(([k]) => k === 'key')[1], 'k2');
    fetchCalls[6].resolve({ status: 201 });
    await flush();

    assert.equal(fetchCalls.length, 8);
    assert.equal(fetchCalls[7].url, '/v1/feedback/commit');
    fetchCalls[7].resolve({ status: 201, json: async () => ({ message: 'ok', nextToken: '3000.done.sig' }) });
    await flush();

    assert.equal(elements.get('text').value, '');
    assert.equal(elements.get('shots').querySelectorAll('.shot').length, 0);
    assert.equal(elements.get('done').hidden, false);
    assert.ok(revokedUrls.length >= 4);
    let prevented = false;
    for (const fn of windowListeners.get('beforeunload') ?? []) fn({ preventDefault() { prevented = true; } });
    assert.equal(prevented, false);
    elements.get('text').dispatch('input');
  } finally {
    globalThis.document = savedGlobals.document;
    globalThis.window = savedGlobals.window;
    globalThis.location = savedGlobals.location;
    globalThis.Image = savedGlobals.Image;
    globalThis.FormData = savedGlobals.FormData;
    globalThis.fetch = savedGlobals.fetch;
    globalThis.requestAnimationFrame = savedGlobals.requestAnimationFrame;
    URL.createObjectURL = savedGlobals.createObjectURL;
    URL.revokeObjectURL = savedGlobals.revokeObjectURL;
  }
});
