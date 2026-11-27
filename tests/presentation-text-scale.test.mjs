import test from 'node:test';
import assert from 'node:assert/strict';
import { stackedAt, STACK_FONT_SCALE } from '../entry/src/main/ets/presentation/TextScale.ts';
import * as textScale from '../entry/src/main/ets/presentation/TextScale.ts';

test('content icons grow from their base size up to the chrome cap', () => {
  assert.equal(typeof textScale.iconSizeAt, 'function');
  for (const base of [18, 20, 24]) {
    for (const scale of [0.8, 1, 1.25, 1.5, 1.75, 2, 3]) {
      assert.equal(textScale.iconSizeAt(base, scale), base * Math.max(1, Math.min(scale, textScale.CHROME_MAX_FONT_SCALE)));
    }
  }
});

test('chrome remains enlarged but below the maximum app scale', () => {
  assert.ok(textScale.CHROME_MAX_FONT_SCALE > 1 && textScale.CHROME_MAX_FONT_SCALE < 2);
});

test('tab height preserves normal size and grows only by the extra label line up to the chrome cap', () => {
  assert.equal(typeof textScale.tabBarHeight, 'function');
  const cap = textScale.CHROME_MAX_FONT_SCALE;
  for (const base of [50, 64]) {
    const label = 12;
    assert.equal(textScale.tabBarHeight(base, label, 1), base);
    assert.equal(textScale.tabBarHeight(base, label, 0.8), base);
    let previous = base;
    for (const scale of [1.1, 1.25, cap]) {
      const height = textScale.tabBarHeight(base, label, scale);
      assert.ok(height > previous);
      previous = height;
    }
    assert.equal(previous, base + label * (cap - 1) * 1.4);
    assert.equal(textScale.tabBarHeight(base, label, 2), previous);
    assert.equal(textScale.tabBarHeight(base, label, 3), previous);
  }
});

test('rows stack numbers above buttons from the large-text threshold on', () => {
  assert.equal(stackedAt(1), false);
  assert.equal(stackedAt(1.25), false);
  assert.equal(stackedAt(1.44), false);
  assert.equal(stackedAt(STACK_FONT_SCALE), true);
  assert.equal(stackedAt(1.8), true);
  assert.equal(stackedAt(2), true);
  assert.ok(STACK_FONT_SCALE > 1.25 && STACK_FONT_SCALE <= 1.5);
});
