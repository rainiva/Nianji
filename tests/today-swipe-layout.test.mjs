import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../entry/src/main/ets/pages/today/TodayPage.ets', import.meta.url), 'utf8');
const list = source.slice(source.indexOf('List({ space: SPACE_S, scroller: this.listScroller })'), source.indexOf('\n  build() {', source.indexOf('pageContent(): void')));

test('Today swipe actions use screen-wide list bounds without a second horizontal gutter', () => {
  const attributes = list.slice(list.indexOf(".id('today-list')"), list.indexOf('// 顶部渐进羽化雾'));
  assert.match(list, /this\.headerHeight \+ SPACE_XS - SPACE_S/);
  assert.doesNotMatch(attributes, /\.padding\(/);
  assert.match(attributes, /\.clipContent\(ContentClipMode\.BOUNDARY\)/);
  assert.match(list, /\.swipeAction\(\{ end: this\.rowActions\(row\.taskId\), edgeEffect: SwipeEdgeEffect\.None \}\)/);
});

test('Today aligns cards, empty state and free-day cards to unified TAB_GUTTER without clipping left swipe edge', () => {
  assert.match(list, /\.borderRadius\(RADIUS_CARD\)\s*\.clip\(true\)\s*\.attributeModifier\(this\.draggingId === row\.taskId \? LIFTED_SURFACE_CARD : RESTING_SURFACE_CARD\)\s*\}\s*\.width\('100%'\)\s*\.padding\(\{ left: TAB_GUTTER, right: TAB_GUTTER \}\)\s*\}\s*\.transition\(rowEnterExitEffect\(\)\)/);
  assert.doesNotMatch(list, /\.margin\(\{ left: TAB_GUTTER, right: TAB_GUTTER \}\)\s*\.borderRadius\(RADIUS_CARD\)\s*\.clip\(true\)/,
    'ListItem must stay screen-wide so swiped cards slide cleanly past the left screen edge instead of losing their left border');
  // 只数列表内的行；列表外的浮层（如撤销条）另有自己的边距。
  const items = list.slice(0, list.indexOf(".id('today-list')"));
  assert.equal((items.match(/\.padding\(\{ left: TAB_GUTTER, right: TAB_GUTTER \}\)/g) ?? []).length, 4,
    'task cards, off-plan group, load failure and empty state share TAB_GUTTER');
  assert.match(list, /\.padding\(\{ left: TAB_GUTTER, right: TAB_GUTTER, top: SPACE_M \}\)/);
});

test('Today swipe menu uses circular icon-plus-label actions on paper canvas without negative margin', () => {
  const actions = source.slice(source.indexOf('struct TodaySwipeActions'), source.indexOf('export struct TodayPage'));
  assert.match(actions, /Button\(\{ type: ButtonType\.Circle \}\)/);
  assert.doesNotMatch(actions, /Button\(\{ type: ButtonType\.Normal \}\)/,
    'press visual feedback must stay bounded to the circular button instead of washing the full row height');
  assert.match(actions, /\.responseRegion\(/);
  assert.match(actions, /ICON_EDIT/);
  assert.match(actions, /ICON_ARCHIVE/);
  assert.match(actions, /\.borderRadius\(RADIUS_PILL\)/);
  assert.match(actions, /app\.color\.ink_soft/);
  assert.match(actions, /app\.color\.surface/);
  assert.doesNotMatch(actions, /app\.color\.ink_fill/, 'archive must not use the primary ink_fill accent');
  assert.match(actions, /\}\s*\.height\(this\.rowHeight\)/);
  assert.doesNotMatch(actions, /\.margin\([^)]*-/, 'actions drawn above content must rest fully off-screen');
});
