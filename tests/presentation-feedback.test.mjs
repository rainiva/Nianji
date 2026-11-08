import test from 'node:test';
import assert from 'node:assert/strict';
import { feedbackUrl, isFeedbackHost } from '../entry/src/main/ets/presentation/Feedback.ts';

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
