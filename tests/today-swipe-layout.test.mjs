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
  assert.match(list, /\.padding\(\{ left: GUTTER, right: GUTTER, top: 24 \}\)/,
    'free-day dividers align with TaskRow bounds at the full gutter');
});

test('Today swipe menu has no negative margin that leaves actions visible at rest', () => {
  const actions = source.slice(source.indexOf('struct TodaySwipeActions'), source.indexOf('export struct TodayPage'));
  assert.match(actions, /\}\.height\(this\.rowHeight\)/);
  assert.doesNotMatch(actions, /\.margin\([^)]*-/, 'actions drawn above content must rest fully off-screen');
});

test('free-day straight dividers belong to a wrapper outside rounded press feedback', () => {
  const free = list.slice(list.indexOf('ForEach(this.view.freeDays'), list.indexOf('}, (line: FreeDayLine)'));
  assert.match(free, /Column\(\)\s*\{\s*Row\(\{ space: SPACE_S \}\)/);
  assert.match(free, /\.attributeModifier\(pressFeedback\)\s*\}\.width\('100%'\)\s*\.border\(\{ width: \{ top: index === 0 \? 1 : 0, bottom: 1 \}, color: \$r\('app.color.rule'\) \}\)/);
  // 按下底色外扩 10vp、内边距补回 10vp：文字仍与分隔线同在 GUTTER，不往里缩（与日课行同一做法）。
  const inset = (free.match(/\.padding\(\{ left: 10, right: 10/g) ?? []).length;
  const outset = (free.match(/\.margin\(\{ left: -10, right: -10 \}\)/g) ?? []).length;
  assert.equal(inset, outset, 'text stays at the same gutter as the dividers');
});
