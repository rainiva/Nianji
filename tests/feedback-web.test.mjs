import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LIMITS as FEEDBACK_LIMITS } from '../server/feedback/limits.mjs';
import {
  DAILY_LIMIT, draftProblem, feedbackBody, sendOutcome, feedbackMessage, hasUnsent, fitWithin, problemField, versionFrom
} from '../server/feedback/rules.mjs';

const shot = (bytes) => ({ bytes, base64: 'QUJD' });
const draft = (changes = {}) => ({ text: '保存后没有震动', contact: '', shots: [], ...changes });

test('a draft needs non-blank text and stays within every limit', () => {
  assert.equal(draftProblem(draft()), null);
  assert.equal(draftProblem(draft({ text: ' \n ' })), 'TEXT_EMPTY');
  assert.equal(draftProblem(draft({ text: '字'.repeat(FEEDBACK_LIMITS.maxTextChars) })), null);
  assert.equal(draftProblem(draft({ text: '字'.repeat(FEEDBACK_LIMITS.maxTextChars + 1) })), 'TEXT_TOO_LONG');
  assert.equal(draftProblem(draft({ contact: 'a'.repeat(FEEDBACK_LIMITS.maxContactChars + 1) })), 'CONTACT_TOO_LONG');
  assert.equal(draftProblem(draft({ shots: [shot(1), shot(1), shot(1), shot(1)] })), 'TOO_MANY_SHOTS');
  assert.equal(draftProblem(draft({ shots: [shot(FEEDBACK_LIMITS.maxShotBytes + 1)] })), 'SHOT_TOO_LARGE');
  const max = FEEDBACK_LIMITS.maxShotBytes;
  assert.equal(draftProblem(draft({ shots: [shot(max), shot(max), shot(max)] })), null);
});

test('the request body carries only the text, contact, shots and version', () => {
  const body = JSON.parse(feedbackBody(draft({ text: '  文字  ', contact: ' 微信 abc ', shots: [shot(3)] }), '1.2.0', 't.k', ''));
  assert.deepEqual(body, { version: '1.2.0', text: '文字', contact: '微信 abc', shots: ['QUJD'], token: 't.k', trap: '' });
});

test('the version comes only from ?v= on the page address, trimmed and capped', () => {
  assert.equal(versionFrom('?v=1.2.0'), '1.2.0');
  assert.equal(versionFrom('?v=%201.2.0%20&x=1'), '1.2.0');
  assert.equal(versionFrom(''), '未知');
  assert.equal(versionFrom('?v=%20'), '未知');
  assert.equal(versionFrom(`?v=${'9'.repeat(FEEDBACK_LIMITS.maxVersionChars + 5)}`).length, FEEDBACK_LIMITS.maxVersionChars);
});

test('the request body cap leaves room for base64 shots plus text', () => {
  assert.ok(FEEDBACK_LIMITS.maxBodyBytes >= Math.ceil(FEEDBACK_LIMITS.maxShots * FEEDBACK_LIMITS.maxShotBytes * 4 / 3) + 64 * 1024);
  assert.ok(FEEDBACK_LIMITS.maxBodyBytes < 32 * 1024 * 1024); // 函数计算同步请求上限
});

// 网页只连本站：脚本里没有任何网址，提交只发往同源的 /v1/feedback，正文用 JSON（服务端只收 JSON）。
test('the page script posts JSON only to its own site', () => {
  for (const name of ['form.mjs', 'rules.mjs', 'limits.mjs', 'site.mjs']) {
    const source = readFileSync(new URL(`../server/feedback/${name}`, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /\bhttps?:\/\//i, name);
  }
  const form = readFileSync(new URL('../server/feedback/form.mjs', import.meta.url), 'utf8');
  assert.deepEqual(form.match(/fetch\([^,]+/g), ["fetch('/v1/feedback'"]);
  assert.match(form, /'Content-Type': 'application\/json; charset=utf-8'/);
  assert.doesNotMatch(form, /innerHTML|localStorage|sessionStorage|document\.cookie|navigator\./);
});

test('HTTP results map to what the page can tell the user', () => {
  assert.equal(sendOutcome(200), 'OK');
  assert.equal(sendOutcome(201), 'OK');
  assert.equal(sendOutcome(202), 'OK');
  assert.equal(sendOutcome(null), 'OFFLINE');
  // 429 只有带服务端的每日限额说明才是“明天再试”；平台实例占满的 429 是“稍后再试”。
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
});

// 方案一（2026-12-03 用户选定）：成功以润玉浮签浮于底栏上方，异常在底栏原地替换版本号小字，不再在页顶插提示盒或强行滚回页顶。
test('the page places the jade success tip above the footer and swaps failures into the footer slot', () => {
  const site = readFileSync(new URL('../server/feedback/site.mjs', import.meta.url), 'utf8');
  const form = readFileSync(new URL('../server/feedback/form.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(site, /--notice\b|class="notice|截图会直接发送/);
  assert.match(site, /<div class="foot-wrap">[\s\S]*?<div class="tip" id="done" role="status"[\s\S]*?<footer>[\s\S]*?<div class="slot">[\s\S]*?id="version"[\s\S]*?id="failure" role="alert"[\s\S]*?<button type="button" id="send">/);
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

// 校验提示就近显示在出问题的那一栏下方（2026-11-22 用户选定“先写下反馈内容”挪到输入框下方）。
test('each draft problem is shown under the field it is about', () => {
  assert.equal(problemField('TEXT_EMPTY'), 'TEXT');
  assert.equal(problemField('TEXT_TOO_LONG'), 'TEXT');
  assert.equal(problemField('CONTACT_TOO_LONG'), 'CONTACT');
  assert.equal(problemField('TOO_MANY_SHOTS'), 'SHOTS');
  assert.equal(problemField('SHOT_TOO_LARGE'), 'SHOTS');
});
