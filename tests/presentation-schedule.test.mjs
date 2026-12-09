import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SCHEDULE_OPTIONS,
  scheduleSummary,
  toggleWeekday,
  toggleLunarDay,
  buildDraftSchedule,
  pauseActionRow,
  defaultPauseStart,
  normalizePauseDates,
  pausePreviewSentence,
  offPlanReasonNote,
} from '../entry/src/main/ets/presentation/ScheduleForm.ts';

test('SCHEDULE_OPTIONS keeps unchosen EVERY_DAY / WEEKLY / LUNAR_CUSTOM clean single-line', () => {
  assert.deepEqual(SCHEDULE_OPTIONS.map(o => [o.kind, o.title, o.subtitle !== null]), [
    ['EVERY_DAY', '每天', false],
    ['WEEKLY', '每周', false],
    ['LUNAR_FIRST_FIFTEENTH', '初一、十五', true],
    ['LUNAR_TEN_FAST', '十斋日', true],
    ['LUNAR_CUSTOM', '自选农历日', false],
  ]);
});

test('scheduleSummary formats all 5 schedule kinds and collapses 7 weekdays to 每天', () => {
  assert.equal(scheduleSummary({ kind: 'EVERY_DAY' }), '每天');
  assert.equal(scheduleSummary({ kind: 'WEEKLY', weekdays: [6, 7] }), '每周六、日');
  assert.equal(scheduleSummary({ kind: 'WEEKLY', weekdays: [1, 2, 3, 4, 5, 6, 7] }), '每天');
  assert.equal(scheduleSummary({ kind: 'LUNAR_FIRST_FIFTEENTH' }), '农历 · 初一、十五');
  assert.equal(scheduleSummary({ kind: 'LUNAR_TEN_FAST' }), '农历 · 十斋日');
  assert.equal(scheduleSummary({ kind: 'LUNAR_CUSTOM', lunarDays: [1, 8, 15] }), '农历 · 初一、初八、十五');
  assert.equal(scheduleSummary({ kind: 'LUNAR_CUSTOM', lunarDays: [1, 8, 15, 30] }), '农历 · 初一、初八等 4 天');
});

test('toggleWeekday and toggleLunarDay keep at least one selected day and normalize draft', () => {
  assert.deepEqual(toggleWeekday([6], 6), [6]);
  assert.deepEqual(toggleWeekday([6], 7), [6, 7]);
  assert.deepEqual(toggleLunarDay([1], 1), [1]);
  assert.deepEqual(toggleLunarDay([1, 15], 15), [1]);
  assert.deepEqual(buildDraftSchedule('WEEKLY', [1, 2, 3, 4, 5, 6, 7], []), { kind: 'EVERY_DAY' });
});

test('pauseActionRow covers all 4 objective status modes and preview sentence calculates days', () => {
  const today = '2026-12-09';
  assert.deepEqual(pauseActionRow(null, today), {
    title: '暂停日课', note: '暂停期间不计入今日目标，历史保留', mode: 'NEW',
  });
  assert.deepEqual(pauseActionRow({ startDate: '2026-12-08', resumeDate: null }, today), {
    title: '恢复日课', note: '12月8日起已暂停，点此恢复', mode: 'RESUME_MANUAL',
  });
  assert.deepEqual(pauseActionRow({ startDate: '2026-12-08', resumeDate: '2026-12-12' }, today), {
    title: '暂停中', note: '12月8日～12月11日暂停，12月12日恢复', mode: 'PAUSED_AUTO',
  });
  assert.deepEqual(pauseActionRow({ startDate: '2026-12-10', resumeDate: '2026-12-15' }, today), {
    title: '已安排暂停', note: '12月10日起暂停，12月15日恢复', mode: 'SCHEDULED',
  });

  assert.equal(defaultPauseStart(false, today), '2026-12-09');
  assert.equal(defaultPauseStart(true, today), '2026-12-10');
  assert.equal(normalizePauseDates('2026-12-12', '2026-12-10'), '2026-12-13');
  assert.equal(normalizePauseDates('2026-12-12', '2026-12-15'), '2026-12-15');
  assert.equal(pausePreviewSentence('2026-12-09', false, null, today), '今天起暂停，需要时再手动恢复。');
  assert.equal(pausePreviewSentence('2026-12-10', true, '2026-12-15', today), '明天起暂停 5 天，12月15日自动恢复。');
  assert.equal(offPlanReasonNote({ offPlanReason: 'PAUSED', pause: { startDate: '2026-12-09', resumeDate: '2026-12-12' }, schedule: { kind: 'EVERY_DAY' } }), '已暂停 · 12月12日恢复');
  assert.equal(offPlanReasonNote({ offPlanReason: 'SCHEDULE', pause: null, schedule: { kind: 'WEEKLY', weekdays: [6, 7] } }), '计划：每周六、日');
});
