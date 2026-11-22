import test from 'node:test';
import assert from 'node:assert/strict';
import { lunarText, withLunar } from '../entry/src/main/ets/presentation/LunarText.ts';
import { dayTitle, dayTitleSegments } from '../entry/src/main/ets/presentation/HistoryView.ts';

const day = (month, d, changes = {}) => ({ month, day: d, leap: false, smallMonth: false, ...changes });

test('lunar dates are written out in full', () => {
  assert.equal(lunarText(day(1, 1)), '正月初一');
  assert.equal(lunarText(day(2, 15)), '二月十五');
  assert.equal(lunarText(day(10, 10)), '十月初十');
  assert.equal(lunarText(day(11, 20)), '十一月二十');
  assert.equal(lunarText(day(12, 21)), '十二月廿一');
  assert.equal(lunarText(day(7, 30)), '七月三十');
  assert.equal(lunarText(day(6, 3, { leap: true })), '闰六月初三');
});

test('the lunar date follows the date as its own segment', () => {
  const lines = withLunar(['3月24日 周三'], day(2, 17));
  assert.deepEqual(lines.segments, ['3月24日 周三 ·', '二月十七']);
  assert.equal(lines.line, '3月24日 周三 · 二月十七');
  assert.equal(lines.lunar, '二月十七');
  assert.ok(lines.line.endsWith(lines.lunar));
  assert.equal(lines.marks, null);
  assert.equal(lines.spoken, '3月24日 周三，二月十七');
});

test('history titles keep their own segments, today included', () => {
  const lines = withLunar(['11月22日', '周日 ·', '今天'], day(10, 3));
  assert.deepEqual(lines.segments, ['11月22日', '周日 ·', '今天 ·', '十月初三']);
  assert.equal(lines.line, '11月22日 周日 · 今天 · 十月初三');
  assert.equal(lines.spoken, '11月22日，周日，今天，十月初三');
});

test('the history title takes the lunar segments only when the switch is on', () => {
  const lines = withLunar(dayTitleSegments('2026-11-22', '2026-11-22'), day(10, 3));
  assert.deepEqual(dayTitleSegments('2026-11-22', '2026-11-22', lines), ['11月22日', '周日 ·', '今天 ·', '十月初三']);
  assert.equal(dayTitle('2026-11-22', '2026-11-22', lines), '11月22日 周日 · 今天 · 十月初三');
  assert.equal(dayTitle('2026-11-22', '2026-11-22', null), '11月22日 周日 · 今天');
});

test('marked days get a second line, fast day first', () => {
  const lines = withLunar(['3月22日 周一'], day(2, 15));
  assert.equal(lines.marks, '十斋日 · 释迦牟尼佛涅槃');
  assert.equal(lines.spoken, '3月22日 周一，二月十五，十斋日，释迦牟尼佛涅槃');
});

test('the first and fifteenth are not repeated on the second line', () => {
  assert.equal(withLunar(['x'], day(10, 1)).marks, '十斋日');
  assert.equal(withLunar(['x'], day(10, 15)).marks, '十斋日');
});
