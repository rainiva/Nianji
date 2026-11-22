import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidLocalDate, addDays, practiceDate, isValidDayStartHour, DEFAULT_DAY_START_HOUR, DAY_START_HOUR_MAX,
  minutesUntilNextDayStart
} from '../entry/src/main/ets/domain/LocalDate.ts';

test('only real calendar dates in YYYY-MM-DD are valid', () => {
  for (const ok of ['2026-11-05', '2024-02-29', '2026-12-31']) assert.ok(isValidLocalDate(ok), ok);
  for (const bad of ['2026-02-30', '2025-02-29', '2026/11/4', '2026-11-5', '2026-13-01', '2026-00-10', '']) {
    assert.ok(!isValidLocalDate(bad), bad);
  }
});

test('addDays crosses month and year boundaries', () => {
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('times before the day start belong to the previous practice day', () => {
  const clock = hour => ({ year: 2026, month: 11, day: 6, hour });
  assert.equal(practiceDate(clock(0), 3), '2026-11-05');
  assert.equal(practiceDate(clock(2), 3), '2026-11-05');
  assert.equal(practiceDate(clock(3), 3), '2026-11-06');
  assert.equal(practiceDate(clock(0), 0), '2026-11-06');
  assert.equal(practiceDate({ year: 2027, month: 1, day: 1, hour: 1 }, 3), '2026-12-31');
});

test('day start hour is bounded and has one default', () => {
  assert.throws(() => practiceDate({ year: 2026, month: 11, day: 6, hour: 1 }, 7));
  assert.throws(() => practiceDate({ year: 2026, month: 11, day: 6, hour: 1 }, -1));
  assert.equal(practiceDate({ year: 2026, month: 11, day: 6, hour: 1 }, DEFAULT_DAY_START_HOUR), '2026-11-05');
});

test('a day start hour is a whole hour from 0 to the maximum', () => {
  for (const hour of [0, DEFAULT_DAY_START_HOUR, DAY_START_HOUR_MAX]) assert.equal(isValidDayStartHour(hour), true, String(hour));
  for (const hour of [-1, DAY_START_HOUR_MAX + 1, 2.5, Number.NaN]) assert.equal(isValidDayStartHour(hour), false, String(hour));
});

test('the desktop card knows how many minutes remain until the next day start', () => {
  assert.equal(minutesUntilNextDayStart(2, 30, 3), 30, 'before the day start, the same night');
  assert.equal(minutesUntilNextDayStart(22, 15, 3), 285, 'after the day start, the next night');
  assert.equal(minutesUntilNextDayStart(3, 0, 3), 1440, 'exactly at the day start waits a full day');
  assert.equal(minutesUntilNextDayStart(23, 59, 0), 1, 'day start at midnight');
  assert.throws(() => minutesUntilNextDayStart(24, 0, 3));
  assert.throws(() => minutesUntilNextDayStart(10, 60, 3));
  assert.throws(() => minutesUntilNextDayStart(10, 0, 7));
});
