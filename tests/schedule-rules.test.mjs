import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EVERY_DAY_SCHEDULE,
  validateScheduleSpec,
  parseScheduleSpec,
  serializeScheduleSpec,
  sameScheduleSpec,
  scheduleOn,
  scheduleChangeEffects,
  rebaseScheduleVersions,
  isScheduledOn,
  isPausedOn,
  checkPauseInput,
  validatePauseSpans,
} from '../entry/src/main/ets/domain/Schedule.ts';
import { MAX_DAILY_NOTE_LENGTH, normalizeDailyNote } from '../entry/src/main/ets/domain/DailyNote.ts';
import { RuleViolation } from '../entry/src/main/ets/domain/DailyRecord.ts';

const violates = code => err => err instanceof RuleViolation && err.code === code;

test('validateScheduleSpec normalizes weekdays, deduplicates/sorts and collapses 7 days to EVERY_DAY', () => {
  assert.deepEqual(validateScheduleSpec({ kind: 'EVERY_DAY' }), EVERY_DAY_SCHEDULE);
  assert.deepEqual(validateScheduleSpec({ kind: 'WEEKLY', weekdays: [7, 6, 7, 1] }), { kind: 'WEEKLY', weekdays: [1, 6, 7] });
  assert.deepEqual(validateScheduleSpec({ kind: 'WEEKLY', weekdays: [1, 2, 3, 4, 5, 6, 7] }), EVERY_DAY_SCHEDULE);
  assert.deepEqual(validateScheduleSpec({ kind: 'LUNAR_FIRST_FIFTEENTH' }), { kind: 'LUNAR_FIRST_FIFTEENTH' });
  assert.deepEqual(validateScheduleSpec({ kind: 'LUNAR_TEN_FAST' }), { kind: 'LUNAR_TEN_FAST' });
  assert.deepEqual(validateScheduleSpec({ kind: 'LUNAR_CUSTOM', lunarDays: [30, 1, 15, 1] }), { kind: 'LUNAR_CUSTOM', lunarDays: [1, 15, 30] });

  for (const bad of [
    { kind: 'WEEKLY', weekdays: [] },
    { kind: 'WEEKLY', weekdays: [0] },
    { kind: 'WEEKLY', weekdays: [8] },
    { kind: 'WEEKLY', weekdays: [1.5] },
    { kind: 'LUNAR_CUSTOM', lunarDays: [] },
    { kind: 'LUNAR_CUSTOM', lunarDays: [0] },
    { kind: 'LUNAR_CUSTOM', lunarDays: [31] },
    { kind: 'UNKNOWN' },
  ]) {
    assert.throws(() => validateScheduleSpec(bad), violates('INVALID_SCHEDULE'));
  }

  const spec = validateScheduleSpec({ kind: 'LUNAR_CUSTOM', lunarDays: [15, 1] });
  assert.deepEqual(parseScheduleSpec(serializeScheduleSpec(spec)), spec);
  assert.equal(sameScheduleSpec(spec, { kind: 'LUNAR_CUSTOM', lunarDays: [1, 15] }), true);
  assert.equal(sameScheduleSpec(spec, EVERY_DAY_SCHEDULE), false);
  assert.throws(() => parseScheduleSpec('{bad'), violates('INVALID_SCHEDULE'));
});

test('isScheduledOn handles EVERY_DAY, WEEKLY, lunar 1/15, ten-fast, custom lunar small-month 30->29 and leap month', () => {
  const noLunar = () => { throw new Error('lunar should not be called for solar schedules'); };
  assert.equal(isScheduledOn(EVERY_DAY_SCHEDULE, '2026-12-09', noLunar), true);
  // 2026-12-09 is Wednesday (3), 2026-12-12 is Saturday (6), 2026-12-13 is Sunday (7)
  const weekend = { kind: 'WEEKLY', weekdays: [6, 7] };
  assert.equal(isScheduledOn(weekend, '2026-12-09', noLunar), false);
  assert.equal(isScheduledOn(weekend, '2026-12-12', noLunar), true);
  assert.equal(isScheduledOn(weekend, '2026-12-13', noLunar), true);

  const big30 = () => ({ month: 1, day: 30, leap: false, smallMonth: false });
  const small29 = () => ({ month: 2, day: 29, leap: false, smallMonth: true });
  const big29 = () => ({ month: 1, day: 29, leap: false, smallMonth: false });
  const leap15 = () => ({ month: 6, day: 15, leap: true, smallMonth: false });
  const small27 = () => ({ month: 2, day: 27, leap: false, smallMonth: true });
  const big27 = () => ({ month: 1, day: 27, leap: false, smallMonth: false });

  assert.equal(isScheduledOn({ kind: 'LUNAR_FIRST_FIFTEENTH' }, '2026-12-09', leap15), true);
  assert.equal(isScheduledOn({ kind: 'LUNAR_FIRST_FIFTEENTH' }, '2026-12-09', big29), false);

  assert.equal(isScheduledOn({ kind: 'LUNAR_TEN_FAST' }, '2026-12-09', small27), true);
  assert.equal(isScheduledOn({ kind: 'LUNAR_TEN_FAST' }, '2026-12-09', big27), false);
  assert.equal(isScheduledOn({ kind: 'LUNAR_TEN_FAST' }, '2026-12-09', leap15), true);

  const custom30 = { kind: 'LUNAR_CUSTOM', lunarDays: [30] };
  assert.equal(isScheduledOn(custom30, '2026-12-09', big30), true);
  assert.equal(isScheduledOn(custom30, '2026-12-09', small29), true);
  assert.equal(isScheduledOn(custom30, '2026-12-09', big29), false);
  assert.equal(isScheduledOn({ kind: 'LUNAR_CUSTOM', lunarDays: [15] }, '2026-12-09', leap15), true);
});

test('scheduleOn, scheduleChangeEffects and rebaseScheduleVersions protect implicit EVERY_DAY history', () => {
  assert.deepEqual(scheduleOn([], '2026-12-09'), EVERY_DAY_SCHEDULE);
  const w1 = { effectiveFrom: '2026-12-05', spec: { kind: 'WEEKLY', weekdays: [6, 7] } };
  const w2 = { effectiveFrom: '2026-12-10', spec: { kind: 'LUNAR_TEN_FAST' } };
  assert.deepEqual(scheduleOn([w1, w2], '2026-12-04'), EVERY_DAY_SCHEDULE);
  assert.deepEqual(scheduleOn([w1, w2], '2026-12-05'), w1.spec);
  assert.deepEqual(scheduleOn([w1, w2], '2026-12-10'), w2.spec);

  assert.deepEqual(scheduleChangeEffects([w1, w2], '2026-12-05'), { overwrite: true, dropped: ['2026-12-10'] });
  assert.deepEqual(scheduleChangeEffects([w1, w2], '2026-12-08'), { overwrite: false, dropped: ['2026-12-10'] });

  // Empty versions stay empty
  assert.deepEqual(rebaseScheduleVersions([], '2026-12-01', '2026-11-20'), { dropped: [], moved: null });
  // Created with explicit version on activeFrom (2026-12-05), moving activeFrom earlier shifts first version
  assert.deepEqual(rebaseScheduleVersions([w1, w2], '2026-12-05', '2026-12-01'), { dropped: [], moved: { from: '2026-12-05', to: '2026-12-01' } });
  // Legacy task activeFrom=2026-12-01 (implicit EVERY_DAY), later changed on 2026-12-10: moving activeFrom earlier MUST NOT move 2026-12-10!
  assert.deepEqual(rebaseScheduleVersions([w2], '2026-12-01', '2026-11-20'), { dropped: [], moved: null });
  // Moving activeFrom later to 2026-12-12 drops earlier versions and moves the effective version (2026-12-10) to 2026-12-12
  assert.deepEqual(rebaseScheduleVersions([w1, w2], '2026-12-05', '2026-12-12'), { dropped: ['2026-12-05'], moved: { from: '2026-12-10', to: '2026-12-12' } });
  // Moving activeFrom later when still in implicit EVERY_DAY zone drops nothing and moves nothing
  assert.deepEqual(rebaseScheduleVersions([w2], '2026-12-01', '2026-12-05'), { dropped: [], moved: null });
});

test('pause span rules handle multiple history spans, half-open intervals, adjacent spans and overlap detection', () => {
  const spans = [
    { startDate: '2026-11-01', resumeDate: '2026-11-05' },
    { startDate: '2026-11-05', resumeDate: '2026-11-08' },
    { startDate: '2026-12-09', resumeDate: null },
  ];
  validatePauseSpans(spans);
  assert.equal(isPausedOn(spans, '2026-10-31'), false);
  assert.equal(isPausedOn(spans, '2026-11-01'), true);
  assert.equal(isPausedOn(spans, '2026-11-04'), true);
  assert.equal(isPausedOn(spans, '2026-11-05'), true);
  assert.equal(isPausedOn(spans, '2026-11-08'), false);
  assert.equal(isPausedOn(spans, '2026-12-09'), true);
  assert.equal(isPausedOn(spans, '2027-01-01'), true);

  checkPauseInput('2026-12-09', null, '2026-12-09');
  checkPauseInput('2026-12-09', '2026-12-10', '2026-12-09');
  assert.throws(() => checkPauseInput('2026-12-08', null, '2026-12-09'), violates('PAST_PAUSE_START'));
  assert.throws(() => checkPauseInput('2026-12-09', '2026-12-09', '2026-12-09'), violates('INVALID_PAUSE_RANGE'));
  assert.throws(() => checkPauseInput('2026-12-09', '2026-12-08', '2026-12-09'), violates('INVALID_PAUSE_RANGE'));
  assert.throws(() => checkPauseInput('2026-02-30', null, '2026-12-09'), violates('INVALID_DATE'));

  // Overlap and multiple open-ended spans rejected
  assert.throws(() => validatePauseSpans([
    { startDate: '2026-11-01', resumeDate: '2026-11-06' },
    { startDate: '2026-11-05', resumeDate: '2026-11-10' },
  ]), violates('PAUSE_OVERLAP'));
  assert.throws(() => validatePauseSpans([
    { startDate: '2026-11-01', resumeDate: null },
    { startDate: '2026-12-01', resumeDate: null },
  ]), violates('PAUSE_OVERLAP'));
  assert.throws(() => validatePauseSpans([
    { startDate: '2026-11-01', resumeDate: null },
    { startDate: '2026-11-10', resumeDate: '2026-11-12' },
  ]), violates('PAUSE_OVERLAP'));
});

test('normalizeDailyNote trims, treats empty as null, and counts Unicode code points up to 100', () => {
  assert.equal(MAX_DAILY_NOTE_LENGTH, 100);
  assert.equal(normalizeDailyNote(''), null);
  assert.equal(normalizeDailyNote('   \n\t  '), null);
  assert.equal(normalizeDailyNote('  愿以此功德  '), '愿以此功德');
  const exact100 = '佛'.repeat(100);
  assert.equal(normalizeDailyNote(` ${exact100} `), exact100);
  assert.throws(() => normalizeDailyNote('佛'.repeat(101)), violates('NOTE_TOO_LONG'));
  // 100 emoji code points (200 UTF-16 code units) must be accepted; 101 rejected
  const emoji100 = '🙏'.repeat(100);
  assert.equal(normalizeDailyNote(emoji100), emoji100);
  assert.throws(() => normalizeDailyNote('🙏'.repeat(101)), violates('NOTE_TOO_LONG'));
});
