import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkRecordDate, normalizeEntry, dayActual, normalizeFreeDay } from '../entry/src/main/ets/domain/DailyRecord.ts';
import { validateGoalVersion, goalOn, dayStatus } from '../entry/src/main/ets/domain/Goals.ts';
import { countTotal, practiceDayStats, todaySummary } from '../entry/src/main/ets/domain/Stats.ts';
import { checkArchiveDate, checkActiveFromChange, checkTaskDeletable } from '../entry/src/main/ets/domain/TaskRules.ts';

const vectors = JSON.parse(readFileSync(new URL('./fixtures/engine-vectors.json', import.meta.url), 'utf8'));
const count = { kind: 'COUNT', activeFrom: '2026-11-01', archivedFrom: null };
const sequential = { kind: 'SEQUENTIAL', activeFrom: '2026-11-01', archivedFrom: null };
const plan = targets => ({
  effectiveFrom: '2026-11-01',
  dailyTarget: targets.reduce((a, b) => a + b, 0),
  subtasks: targets.map((target, i) => ({ key: `k${i}`, name: `子项${i}`, target })),
});
const violation = code => error => error.code === code;

for (const c of vectors.countCases) {
  test(`golden ${c.id}`, () => {
    if (c.subtasks) {
      const goal = plan(c.subtasks.map(() => 1));
      const entry = normalizeEntry(count, goal, { mode: 'SUBTASK', values: c.subtasks.map((quantity, i) => ({ key: `k${i}`, quantity })) });
      assert.equal(entry === null ? null : dayActual(entry), c.expectedParentTotal);
    } else {
      const entry = normalizeEntry(count, null, { mode: 'DIRECT', quantity: c.actual });
      assert.equal(dayStatus(dayActual(entry), c.goal), c.expectedStatus);
      assert.equal(countTotal(c.baseline, [dayActual(entry)]), c.expectedTotal);
    }
  });
}

for (const c of vectors.freeCases) {
  test(`golden ${c.id}`, () => {
    const items = Object.entries(c.chapters).map(([ordinal, repeatCount]) => ({ chapterOrdinal: Number(ordinal), repeatCount }));
    const normalized = normalizeFreeDay(c.chapterCount, items);
    assert.equal(normalized.reduce((sum, item) => sum + item.repeatCount, 0), c.expectedTotalChapterInstances);
  });
}

test('record dates must be real, not future, and inside the task window', () => {
  checkRecordDate(count, '2026-11-05', '2026-11-05');
  assert.throws(() => checkRecordDate(count, '2026-02-30', '2026-11-05'), violation('INVALID_DATE'));
  assert.throws(() => checkRecordDate(count, '2026-11-06', '2026-11-05'), violation('FUTURE_DATE'));
  assert.throws(() => checkRecordDate(count, '2026-10-31', '2026-11-05'), violation('BEFORE_ACTIVE'));
  assert.throws(() => checkRecordDate({ ...count, archivedFrom: '2026-11-04' }, '2026-11-04', '2026-11-05'), violation('AFTER_ARCHIVED'));
});

test('entry mode must match the task kind', () => {
  assert.throws(() => normalizeEntry(count, null, { mode: 'SEQUENTIAL', quantity: 3 }), violation('MODE_MISMATCH'));
  assert.throws(() => normalizeEntry(sequential, null, { mode: 'DIRECT', quantity: 3 }), violation('MODE_MISMATCH'));
  assert.deepEqual(normalizeEntry(sequential, null, { mode: 'SEQUENTIAL', quantity: 3 }), { mode: 'SEQUENTIAL', quantity: 3 });
});

test('direct and sequential quantities must be positive integers', () => {
  assert.throws(() => normalizeEntry(count, null, { mode: 'DIRECT', quantity: 0 }), violation('INVALID_QUANTITY'));
  assert.throws(() => normalizeEntry(count, null, { mode: 'DIRECT', quantity: 1.5 }), violation('INVALID_QUANTITY'));
});

test('subtask entries follow the plan of that date', () => {
  const goal = plan([200, 300]);
  assert.throws(() => normalizeEntry(count, null, { mode: 'SUBTASK', values: [] }), violation('NO_SUBTASKS'));
  assert.throws(() => normalizeEntry(count, goal, { mode: 'SUBTASK', values: [{ key: 'other', quantity: 1 }] }), violation('UNKNOWN_SUBTASK'));
  assert.throws(() => normalizeEntry(count, goal, { mode: 'SUBTASK', values: [{ key: 'k0', quantity: 1 }, { key: 'k0', quantity: 2 }] }), violation('DUPLICATE_SUBTASK'));
  const entry = normalizeEntry(count, goal, { mode: 'SUBTASK', values: [{ key: 'k1', quantity: 300 }, { key: 'k0', quantity: 250 }] });
  assert.deepEqual(entry.values.map(v => v.key), ['k0', 'k1']);
  assert.equal(dayActual(entry), 550);
});

test('free chapter days reject foreign or repeated chapters and drop empty days', () => {
  assert.throws(() => normalizeFreeDay(8, [{ chapterOrdinal: 9, repeatCount: 1 }]), violation('UNKNOWN_CHAPTER'));
  assert.throws(() => normalizeFreeDay(8, [{ chapterOrdinal: 3, repeatCount: 1 }, { chapterOrdinal: 3, repeatCount: 1 }]), violation('DUPLICATE_CHAPTER'));
  assert.throws(() => normalizeFreeDay(8, [{ chapterOrdinal: 3, repeatCount: 0 }]), violation('INVALID_QUANTITY'));
  assert.equal(normalizeFreeDay(8, []), null);
});

test('goal versions are validated and chosen by effective date', () => {
  assert.throws(() => validateGoalVersion({ effectiveFrom: '2026-11-01', dailyTarget: 500, subtasks: plan([200, 200]).subtasks }, 'COUNT'));
  assert.throws(() => validateGoalVersion({ effectiveFrom: '2026-11-01', dailyTarget: null, subtasks: plan([200]).subtasks }, 'COUNT'));
  assert.throws(() => validateGoalVersion(plan([3]), 'SEQUENTIAL'));
  assert.throws(() => validateGoalVersion({ effectiveFrom: '2026-11-01', dailyTarget: 0, subtasks: [] }, 'COUNT'));
  validateGoalVersion(plan([200, 300]), 'COUNT');

  const versions = [
    { effectiveFrom: '2026-11-01', dailyTarget: 500, subtasks: [] },
    { effectiveFrom: '2026-11-06', dailyTarget: 800, subtasks: [] },
  ];
  assert.equal(goalOn(versions, '2026-10-31'), null);
  assert.equal(goalOn(versions, '2026-11-05').dailyTarget, 500);
  assert.equal(goalOn(versions, '2026-11-06').dailyTarget, 800);
  // 明日生效的新目标不改变昨日判定。
  assert.equal(dayStatus(600, goalOn(versions, '2026-11-05').dailyTarget), 'REACHED');
});

test('day status never treats missing as zero', () => {
  assert.equal(dayStatus(null, 500), 'NOT_RECORDED');
  assert.equal(dayStatus(10, null), 'RECORDED');
  assert.equal(dayStatus(499, 500), 'RECORDED');
  assert.equal(dayStatus(500, 500), 'REACHED');
});

test('recorded and reached days follow the documented definitions', () => {
  const stats = practiceDayStats([
    { date: '2026-11-01', tasks: [{ target: 500, actual: 500 }, { target: 1, actual: 1 }], freeChapterInstances: 0 },
    { date: '2026-11-02', tasks: [{ target: 500, actual: 300 }, { target: 1, actual: 1 }], freeChapterInstances: 0 },
    { date: '2026-11-03', tasks: [{ target: 500, actual: null }], freeChapterInstances: 2 },
    { date: '2026-11-04', tasks: [{ target: null, actual: 10 }], freeChapterInstances: 0 },
    { date: '2026-11-05', tasks: [{ target: 500, actual: null }], freeChapterInstances: 0 },
  ]);
  assert.deepEqual(stats, { recordedDays: 4, reachedDays: 1 });
});

test('archive, start date and deletion follow the lifecycle rules', () => {
  checkArchiveDate(count, '2026-11-06', '2026-11-05');
  assert.throws(() => checkArchiveDate(count, '2026-11-05', '2026-11-05'), violation('RECORDS_AFTER_ARCHIVE'));
  assert.throws(() => checkArchiveDate(count, '2026-10-30', null), violation('BEFORE_ACTIVE'));

  checkActiveFromChange(count, '2026-10-20', '2026-11-02', '2026-11-05');
  assert.throws(() => checkActiveFromChange(count, '2026-11-03', '2026-11-02', '2026-11-05'), violation('RECORDS_BEFORE_ACTIVE'));
  assert.throws(() => checkActiveFromChange(count, '2026-11-06', null, '2026-11-05'), violation('FUTURE_DATE'));

  checkTaskDeletable(0);
  assert.throws(() => checkTaskDeletable(1), violation('HAS_RECORDS'));
});

test('today summary counts recorded and reached tasks separately', () => {
  assert.deepEqual(
    todaySummary([{ target: 500, actual: 320 }, { target: 1, actual: 1 }, { target: null, actual: 10 }, { target: 1, actual: null }]),
    { recorded: 3, total: 4, reached: 1, targeted: 3 }
  );
  assert.deepEqual(todaySummary([]), { recorded: 0, total: 0, reached: 0, targeted: 0 });
});
