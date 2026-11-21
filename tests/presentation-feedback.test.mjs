import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FEEDBACK_LIMITS, draftProblem, feedbackBody, sendOutcome, feedbackMessage, hasUnsent, fitWithin, feedbackUrl, isFeedbackHost
} from '../entry/src/main/ets/presentation/Feedback.ts';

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
  const body = JSON.parse(feedbackBody(draft({ text: '  文字  ', contact: ' 微信 abc ', shots: [shot(3)] }), '1.2.0'));
  assert.deepEqual(body, { version: '1.2.0', text: '文字', contact: '微信 abc', shots: ['QUJD'] });
});

test('HTTP results map to what the page can tell the user', () => {
  assert.equal(sendOutcome(200), 'OK');
  assert.equal(sendOutcome(201), 'OK');
  assert.equal(sendOutcome(null), 'OFFLINE');
  assert.equal(sendOutcome(429), 'RATE_LIMITED');
  for (const status of [400, 413, 415]) assert.equal(sendOutcome(status), 'REJECTED');
  for (const status of [500, 502, 503, 404]) assert.equal(sendOutcome(status), 'SERVER');
});

test('every failure message says the filled content is kept', () => {
  assert.equal(feedbackMessage('OK'), '已收到，谢谢');
  for (const outcome of ['OFFLINE', 'RATE_LIMITED', 'REJECTED', 'SERVER']) {
    assert.match(feedbackMessage(outcome), /，已填的内容还在$/, outcome);
  }
  assert.equal(feedbackMessage('TEXT_EMPTY'), '先写下反馈内容');
  assert.equal(feedbackMessage('SHOT_TOO_LARGE'), '这张图太大或无法读取，请换一张');
});

test('leaving asks first only when something was filled', () => {
  assert.equal(hasUnsent(draft({ text: ' ' })), false);
  assert.equal(hasUnsent(draft()), true);
  assert.equal(hasUnsent(draft({ text: '', contact: 'x' })), true);
  assert.equal(hasUnsent(draft({ text: '', shots: [shot(1)] })), true);
});

test('scaling keeps the aspect ratio and never enlarges', () => {
  assert.deepEqual(fitWithin(1260, 2800, 2000), { width: 900, height: 2000 });
  assert.deepEqual(fitWithin(2800, 1260, 2000), { width: 2000, height: 900 });
  assert.deepEqual(fitWithin(800, 600, 2000), { width: 800, height: 600 });
});

test('feedback URL prefills only the version field', () => {
  assert.equal(feedbackUrl('1.0.0'),
    'https://my.feishu.cn/share/base/form/shrcnvtVbgzG0RRSlHWQNJqJxLc?prefill_%E7%89%88%E6%9C%AC%E5%8F%B7=1.0.0');
});

test('feedback URL encodes spaces, plus signs and query delimiters in the version', () => {
  const url = new URL(feedbackUrl('1.0 + 测试&next=#?'));
  assert.deepEqual([...url.searchParams], [['prefill_版本号', '1.0 + 测试&next=#?']]);
  assert.equal(url.hash, '');
  assert.ok(url.search.includes('%20%2B%20'));
});

test('feedback navigation accepts HTTPS Feishu hosts and subdomains', () => {
  for (const url of ['https://feishu.cn', 'https://my.feishu.cn/form',
    'https://accounts.feishu.cn/login?next=1', 'HTTPS://MY.FEISHU.CN/path',
    'https://a.b.feishu.cn:443/#form']) {
    assert.equal(isFeedbackHost(url), true, url);
  }
});

test('feedback navigation rejects other schemes, deceptive authorities and malformed URLs', () => {
  for (const url of ['', 'http://my.feishu.cn', 'https://feishu.cn.evil.com',
    'https://evilfeishu.cn', 'https://example.com/feishu.cn', '//my.feishu.cn',
    'file:///feishu.cn', 'javascript:alert(1)', 'https://feishu.cn@evil.com',
    'https://evil.com@feishu.cn', 'https://feishu.cn\\@evil.com',
    'https://my.feishu.cn\n.evil.com', 'https://.feishu.cn', 'https://a..feishu.cn',
    'https://my.feishu.cn:bad', 'https://my.feishu.cn%2eevil.com']) {
    assert.equal(isFeedbackHost(url), false, url);
  }
});
