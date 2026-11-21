import test from 'node:test';
import assert from 'node:assert/strict';
import { FEEDBACK_LIMITS } from '../entry/src/main/ets/presentation/Feedback.ts';
import { LIMITS } from '../server/feedback/limits.mjs';

test('server limits match the limits the app enforces', () => {
  for (const key of ['maxTextChars', 'maxContactChars', 'maxShots', 'maxShotBytes']) {
    assert.equal(LIMITS[key], FEEDBACK_LIMITS[key], key);
  }
});

test('the request body cap leaves room for base64 shots plus text', () => {
  assert.ok(LIMITS.maxBodyBytes >= Math.ceil(LIMITS.maxShots * LIMITS.maxShotBytes * 4 / 3) + 64 * 1024);
  assert.ok(LIMITS.maxBodyBytes < 32 * 1024 * 1024); // 函数计算同步请求上限
});
