import test from 'node:test';
import assert from 'node:assert/strict';
import { amount, grouped, localDate, monthDay, weekday } from '../entry/src/main/ets/presentation/Format.ts';
import * as format from '../entry/src/main/ets/presentation/Format.ts';

test('dot segments keep separators on the preceding segment and round trip', () => {
  assert.equal(typeof format.dotSegments, 'function');
  const text = '第 1 部 · 2 / 3 品 · 第1～2品 · 下次第3品 丙品';
  assert.deepEqual(format.dotSegments(text), ['第 1 部 ·', '2 / 3 品 ·', '第1～2品 ·', '下次第3品 丙品']);
  for (const value of [text, '当天累计总量', '']) {
    const segments = format.dotSegments(value);
    assert.equal(segments.join(' '), value);
    assert.ok(segments.every(segment => !segment.startsWith('·')));
  }
});

test('chapter labels show default titles once and preserve custom titles and units', () => {
  assert.equal(typeof format.chapterLabel, 'function');
  assert.equal(format.chapterLabel(1, '第1品', '品'), '第1品');
  assert.equal(format.chapterLabel(12, '第12卷', '卷'), '第12卷');
  assert.equal(format.chapterLabel(1, '序品', '品'), '第1品 序品');
  assert.equal(format.chapterLabel(2, '第1品', '品'), '第2品 第1品');
});

test('dates read as month and day with the weekday', () => {
  assert.equal(monthDay('2026-11-04'), '11月4日');
  assert.equal(monthDay('2026-01-31'), '1月31日');
  assert.equal(weekday('2026-11-06'), '周五');
  assert.equal(weekday('2026-11-08'), '周日');
  assert.equal(localDate(2026, 3, 9), '2026-03-09');
});

test('numbers are grouped by thousands and carry the unit', () => {
  assert.equal(grouped(7), '7');
  assert.equal(grouped(1000), '1,000');
  assert.equal(grouped(1234567), '1,234,567');
  assert.equal(amount(12380, '声'), '12,380 声');
});
