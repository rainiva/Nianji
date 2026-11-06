import test from 'node:test';
import assert from 'node:assert/strict';
import { amount, grouped, localDate, monthDay, weekday } from '../entry/src/main/ets/presentation/Format.ts';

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
