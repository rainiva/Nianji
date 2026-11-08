import test from 'node:test';
import assert from 'node:assert/strict';
import { GripSideRule, GRIP_STABLE_MS } from '../entry/src/main/ets/presentation/GripSide.ts';

// 状态码与 SDK 的 HoldingHandStatus 一致：0 未握持、1 左手、2 右手、3 双手、16 无法识别
const LEFT = 1, RIGHT = 2, BOTH = 3, NONE = 0, UNKNOWN = 16;

test('starts on the right and changes only after the new hand is stable', () => {
  const rule = new GripSideRule();
  assert.equal(rule.side, 'RIGHT');
  rule.observe(LEFT, 0);
  assert.equal(rule.tick(GRIP_STABLE_MS - 1), 'RIGHT');
  assert.equal(rule.tick(GRIP_STABLE_MS), 'LEFT');
});

test('a brief switch that comes back does not move the buttons', () => {
  const rule = new GripSideRule();
  rule.observe(LEFT, 0);
  rule.observe(RIGHT, 400);
  assert.equal(rule.tick(5000), 'RIGHT');
});

test('both hands, not held and unknown keep the current side', () => {
  const rule = new GripSideRule();
  rule.observe(LEFT, 0); rule.tick(GRIP_STABLE_MS);
  for (const status of [BOTH, NONE, UNKNOWN]) {
    rule.observe(status, 2000);
    assert.equal(rule.tick(9000), 'LEFT');
  }
});

test('while frozen the side stays; after unfreezing a stable hand applies', () => {
  const rule = new GripSideRule();
  rule.freeze(true);
  rule.observe(LEFT, 0);
  assert.equal(rule.tick(5000), 'RIGHT');
  rule.freeze(false);
  assert.equal(rule.tick(5001), 'LEFT');
});

test('reset returns to the right-hand layout but keeps a freeze held by the page', () => {
  const rule = new GripSideRule();
  rule.observe(LEFT, 0); rule.tick(GRIP_STABLE_MS);
  rule.freeze(true);
  rule.reset();
  assert.equal(rule.side, 'RIGHT');
  rule.observe(LEFT, 0);
  assert.equal(rule.tick(5000), 'RIGHT');
});

test('dueAt tells when a pending hand becomes stable, so a timer can apply it without a new event', () => {
  const rule = new GripSideRule();
  assert.equal(rule.dueAt(), null);
  rule.observe(LEFT, 300);
  assert.equal(rule.dueAt(), 300 + GRIP_STABLE_MS);
  rule.observe(RIGHT, 500);
  assert.equal(rule.dueAt(), null);
});
