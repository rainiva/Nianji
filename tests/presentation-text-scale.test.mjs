import test from 'node:test';
import assert from 'node:assert/strict';
import { stackedAt, STACK_FONT_SCALE } from '../entry/src/main/ets/presentation/TextScale.ts';

test('rows stack numbers above buttons from the large-text threshold on', () => {
  assert.equal(stackedAt(1), false);
  assert.equal(stackedAt(1.45), false);
  assert.equal(stackedAt(STACK_FONT_SCALE), true);
  assert.equal(stackedAt(2), true);
  assert.ok(STACK_FONT_SCALE > 1.45 && STACK_FONT_SCALE <= 1.75);
});
