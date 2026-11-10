import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../entry/src/main/ets/pages/today/TodayPage.ets', import.meta.url), 'utf8');
const list = source.slice(source.indexOf('List({ scroller: this.listScroller })'), source.indexOf('\n  build() {', source.indexOf('pageContent(): void')));

test('Today swipe actions use screen-wide list bounds without a second horizontal gutter', () => {
  const attributes = list.slice(list.indexOf(".id('today-list')"));
  assert.match(attributes, /\.padding\(\{ bottom: 24 \}\)/);
  assert.doesNotMatch(attributes, /\.padding\([^)]*\b(left|right|start|end)\s*:/);
  assert.match(attributes, /\.clipContent\(ContentClipMode\.BOUNDARY\)/);
  assert.match(list, /\.swipeAction\(\{ end: this\.rowActions\(row\.taskId\), edgeEffect: SwipeEdgeEffect\.None \}\)/);
});

test('Today keeps content at GUTTER and the lifted frame at its original inset', () => {
  // The task frame retains 10vp inside; the remaining gutter belongs to its
  // content wrapper, so neither the List nor the swipe bounds is inset.
  assert.match(list, /\.padding\(\{ left: 10, right: 10 \}\)\s*\}\.width\('100%'\)\s*\.attributeModifier\(this\.draggingId === row\.taskId \? LIFTED_CARD : RESTING_ITEM\)\s*\}\.width\('100%'\)\.padding\(\{ left: GUTTER - 10, right: GUTTER - 10 \}\)/,
    'the modifier sets its own padding, so it must wrap rather than overwrite the inner 10vp');
  assert.equal((list.match(/\.padding\(\{ left: GUTTER, right: GUTTER \}\)/g) ?? []).length, 2,
    'load failure and empty state must both retain the full content gutter');
  assert.match(list, /\.padding\(\{ left: GUTTER - 10, right: GUTTER - 10, top: 24 \}\)/,
    'free-day text retains its existing inner 10vp and press area');
});

test('Today swipe menu overlaps only the trailing space beyond the pressed tint', () => {
  const actions = source.slice(source.indexOf('struct TodaySwipeActions'), source.indexOf('export struct TodayPage'));
  assert.match(actions, /\}\.height\(this\.rowHeight\)\.margin\(\{ left: -\(GUTTER - 10\) \}\)/,
    'the menu must cover the content gutter beyond TaskRow\'s 10vp press extension');
  // ArkUI measures the menu margin box, places it at itemWidth + swipeOffset,
  // and slides the content by the same offset. Check both default/large menus
  // throughout closing: menu left == pressed-tint right, and open right == screen.
  for (const buttonWidth of [72, 96]) {
    const screen = 360, gutter = 20, extension = 10;
    const margin = -(gutter - extension);
    const reveal = 2 * buttonWidth + margin;
    for (const offset of [-reveal, -reveal / 2, -1]) {
      const menuLeft = screen + offset + margin;
      const tintRight = screen - gutter + extension + offset;
      assert.equal(menuLeft, tintRight);
    }
    assert.equal(screen - reveal + margin + 2 * buttonWidth, screen);
  }
});
