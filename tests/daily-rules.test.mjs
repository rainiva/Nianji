import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  checkRecordDate, isEffectiveOn, isArchivedBy, normalizeEntry, dayActual, normalizeFreeDay, checkNotFutureDate, sameEntry, sameFreeItems
} from '../entry/src/main/ets/domain/DailyRecord.ts';
import { validateGoalVersion, goalOn, dayStatus, goalChangeEffects, rebaseGoalVersions } from '../entry/src/main/ets/domain/Goals.ts';
import { countTotal, practiceDayStats, todaySummary, totalAfterSave } from '../entry/src/main/ets/domain/Stats.ts';
import * as TaskRules from '../entry/src/main/ets/domain/TaskRules.ts';
import {
  canDeleteTask, checkArchiveDate, checkActiveFromChange, checkTaskDeletable, checkStartDate, validateTaskDefinition, checkSequentialBaseline
} from '../entry/src/main/ets/domain/TaskRules.ts';
import { addDays } from '../entry/src/main/ets/domain/LocalDate.ts';
import { runDeterministicSimulation } from './sim/engine.mjs';

const vectors = JSON.parse(readFileSync(new URL('./fixtures/engine-vectors.json', import.meta.url), 'utf8'));
const count = { kind: 'COUNT', activeFrom: '2026-11-01', archivedFrom: null };
const sequential = { kind: 'SEQUENTIAL', activeFrom: '2026-11-01', archivedFrom: null };
const plan = targets => ({
  effectiveFrom: '2026-11-01',
  dailyTarget: targets.reduce((a, b) => a + b, 0),
  subtasks: targets.map((target, i) => ({ key: `k${i}`, name: `子项${i}`, target })),
});
const violation = code => error => error.code === code;

test('daily targets share the single-day quantity limit for both task kinds', () => {
  for (const kind of ['COUNT', 'SEQUENTIAL']) {
    assert.throws(() => validateGoalVersion({ effectiveFrom: '2026-11-01', dailyTarget: 1000001, subtasks: [] }, kind), violation('INVALID_GOAL'));
    assert.doesNotThrow(() => validateGoalVersion({ effectiveFrom: '2026-11-01', dailyTarget: 1000000, subtasks: [] }, kind));
  }
});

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

test('a task is effective from its start date until but not including its archive date', () => {
  const window = { kind: 'COUNT', activeFrom: '2026-11-01', archivedFrom: '2026-11-04' };
  assert.equal(isEffectiveOn(window, '2026-10-31'), false);
  assert.equal(isEffectiveOn(window, '2026-11-01'), true);
  assert.equal(isEffectiveOn(window, '2026-11-03'), true);
  assert.equal(isEffectiveOn(window, '2026-11-04'), false);
  assert.equal(isEffectiveOn({ ...window, archivedFrom: null }, '2030-01-01'), true);
});

test('a task is archived as of today only when its archive date has arrived', () => {
  const window = { kind: 'COUNT', activeFrom: '2026-11-01', archivedFrom: '2026-11-04' };
  assert.equal(isArchivedBy(window, '2026-11-03'), false);
  assert.equal(isArchivedBy(window, '2026-11-04'), true);
  assert.equal(isArchivedBy(window, '2026-11-05'), true);
  assert.equal(isArchivedBy({ kind: 'COUNT', activeFrom: '2026-11-01', archivedFrom: null }, '2026-11-05'), false);
});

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

test('archiving defaults to today, or the day after the last record when one exists today or later', () => {
  assert.equal(TaskRules.defaultArchiveDate(null, '2026-11-07', '2026-11-01'), '2026-11-07');
  assert.equal(TaskRules.defaultArchiveDate('2026-11-06', '2026-11-07', '2026-11-01'), '2026-11-07');
  assert.equal(TaskRules.defaultArchiveDate('2026-11-07', '2026-11-07', '2026-11-01'), '2026-11-08');
  assert.equal(TaskRules.defaultArchiveDate('2026-11-08', '2026-11-07', '2026-11-01'), '2026-11-09');
  assert.equal(TaskRules.defaultArchiveDate(null, '2026-11-04', '2026-11-05'), '2026-11-05');
  assert.equal(TaskRules.defaultArchiveDate('2026-11-05', '2026-11-04', '2026-11-05'), '2026-11-06');
});

test('archive, start date and deletion follow the lifecycle rules', () => {
  checkArchiveDate(count, '2026-11-06', '2026-11-05');
  assert.throws(() => checkArchiveDate(count, '2026-11-05', '2026-11-05'), violation('RECORDS_AFTER_ARCHIVE'));
  assert.throws(() => checkArchiveDate(count, '2026-10-30', null), violation('BEFORE_ACTIVE'));

  checkActiveFromChange(count, '2026-10-20', '2026-11-02', '2026-11-05');
  assert.throws(() => checkActiveFromChange(count, '2026-11-03', '2026-11-02', '2026-11-05'), violation('RECORDS_BEFORE_ACTIVE'));
  assert.throws(() => checkActiveFromChange(count, '2026-11-06', null, '2026-11-05'), violation('FUTURE_DATE'));

  const span = archivedFrom => ({ activeFrom: '2026-11-01', archivedFrom });
  assert.equal(canDeleteTask(span(null), 0, '2026-11-05'), true);
  assert.equal(canDeleteTask(span('2026-11-08'), 0, '2026-11-05'), true);
  assert.equal(canDeleteTask(span(null), 3, '2026-11-05'), false);
  // 只安排了以后归档，今天还出现，不算已归档。
  assert.equal(canDeleteTask(span('2026-11-06'), 3, '2026-11-05'), false);
  assert.equal(canDeleteTask(span('2026-11-05'), 3, '2026-11-05'), true);
  assert.equal(canDeleteTask(span('2026-11-04'), 3, '2026-11-05'), true);
  checkTaskDeletable(span('2026-11-04'), 3, '2026-11-05');
  assert.throws(() => checkTaskDeletable(span(null), 1, '2026-11-05'), violation('HAS_RECORDS'));
  assert.throws(() => checkTaskDeletable(span('2026-11-06'), 1, '2026-11-05'), violation('HAS_RECORDS'));
});

test('today summary counts recorded and reached tasks separately', () => {
  assert.deepEqual(
    todaySummary([{ target: 500, actual: 320 }, { target: 1, actual: 1 }, { target: null, actual: 10 }, { target: 1, actual: null }]),
    { recorded: 3, total: 4, reached: 1, targeted: 3 }
  );
  assert.deepEqual(todaySummary([]), { recorded: 0, total: 0, reached: 0, targeted: 0 });
});

const version = (effectiveFrom, dailyTarget) => ({ effectiveFrom, dailyTarget, subtasks: [] });

test('a goal change overwrites its own day and drops later versions', () => {
  const versions = [version('2026-11-01', 500), version('2026-11-06', 800)];
  assert.deepEqual(goalChangeEffects(versions, '2026-11-05'), { overwrite: false, dropped: ['2026-11-06'] });
  assert.deepEqual(goalChangeEffects(versions, '2026-11-06'), { overwrite: true, dropped: [] });
  assert.deepEqual(goalChangeEffects(versions, '2026-11-01'), { overwrite: true, dropped: ['2026-11-06'] });
  assert.throws(() => validateGoalVersion(version('2026-11-01', 0), 'COUNT'), violation('INVALID_GOAL'));
});

test('moving the start date keeps the goal that applies on the new start', () => {
  const versions = [version('2026-10-01', 300), version('2026-11-03', 500), version('2026-11-06', 800)];
  assert.deepEqual(rebaseGoalVersions(versions, '2026-09-20'), { dropped: [], moved: { from: '2026-10-01', to: '2026-09-20' } });
  assert.deepEqual(rebaseGoalVersions(versions, '2026-11-05'), { dropped: ['2026-10-01'], moved: { from: '2026-11-03', to: '2026-11-05' } });
  assert.deepEqual(rebaseGoalVersions(versions, '2026-11-03'), { dropped: ['2026-10-01'], moved: null });
  assert.deepEqual(rebaseGoalVersions(versions, '2026-10-01'), { dropped: [], moved: null });
});

test('task definitions are validated by kind and trimmed', () => {
  const countDef = {
    kind: 'COUNT', name: ' 念佛 ', unit: ' 声 ', scriptureId: null, fixedChapterId: null,
    baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null,
  };
  const seqDef = { ...countDef, kind: 'SEQUENTIAL', name: '法华经', unit: null, scriptureId: 'S', baselineBooks: 5, baselineProgress: 3 };
  assert.deepEqual(validateTaskDefinition(countDef, null), { ...countDef, name: '念佛', unit: '声' });
  assert.deepEqual(validateTaskDefinition(seqDef, 8), seqDef);
  validateTaskDefinition({ ...countDef, scriptureId: 'S', fixedChapterId: 'C3' }, 8);
  const rejects = (definition, chapterCount, code) =>
    assert.throws(() => validateTaskDefinition(definition, chapterCount), violation(code), code);
  rejects({ ...countDef, name: '  ' }, null, 'EMPTY_NAME');
  rejects({ ...countDef, unit: ' ' }, null, 'EMPTY_UNIT');
  rejects({ ...countDef, unit: null }, null, 'EMPTY_UNIT');
  rejects({ ...countDef, longGoal: 0 }, null, 'INVALID_LONG_GOAL');
  rejects({ ...countDef, baselineQuantity: -1 }, null, 'INVALID_BASELINE');
  rejects({ ...countDef, baselineQuantity: 1.5 }, null, 'INVALID_BASELINE');
  rejects({ ...countDef, scriptureId: 'S' }, null, 'INCOMPLETE_FIXED_CHAPTER');
  rejects({ ...countDef, baselineBooks: 1 }, null, 'FIELD_NOT_ALLOWED');
  rejects({ ...seqDef, baselineBooks: -1 }, 8, 'INVALID_BASELINE');
  rejects({ ...countDef, baselineBooks: -1 }, null, 'FIELD_NOT_ALLOWED');
  rejects({ ...seqDef, scriptureId: null }, null, 'MISSING_SCRIPTURE');
  rejects({ ...seqDef, unit: '品' }, 8, 'FIELD_NOT_ALLOWED');
  rejects({ ...seqDef, baselineProgress: 8 }, 8, 'BASELINE_PROGRESS_OUT_OF_RANGE');
});

test('start dates must be real and not in the future', () => {
  checkStartDate('2026-11-05', '2026-11-05');
  assert.throws(() => checkStartDate('2026-02-30', '2026-11-05'), violation('INVALID_DATE'));
  assert.throws(() => checkStartDate('2026-11-06', '2026-11-05'), violation('FUTURE_DATE'));
});

test('dates must be real and not in the future', () => {
  checkNotFutureDate('2026-11-05', '2026-11-05');
  assert.throws(() => checkNotFutureDate('2026-02-30', '2026-11-05'), violation('INVALID_DATE'));
  assert.throws(() => checkNotFutureDate('2026-11-06', '2026-11-05'), violation('FUTURE_DATE'));
});

test('saved contents compare by value, with subtasks matched by key', () => {
  const split = pairs => ({ mode: 'SUBTASK', values: pairs.map(([key, quantity]) => ({ key, quantity })) });
  assert.equal(sameEntry({ mode: 'DIRECT', quantity: 500 }, { mode: 'DIRECT', quantity: 500 }), true);
  assert.equal(sameEntry({ mode: 'DIRECT', quantity: 500 }, { mode: 'DIRECT', quantity: 320 }), false);
  assert.equal(sameEntry({ mode: 'DIRECT', quantity: 3 }, { mode: 'SEQUENTIAL', quantity: 3 }), false);
  assert.equal(sameEntry({ mode: 'DIRECT', quantity: 500 }, split([['k0', 500]])), false);
  assert.equal(sameEntry(split([['k0', 200], ['k1', 300]]), split([['k1', 300], ['k0', 200]])), true);
  assert.equal(sameEntry(split([['k0', 200], ['k1', 300]]), split([['k0', 200], ['k1', 0]])), false);
  assert.equal(sameEntry(split([['k0', 200], ['k1', 0]]), split([['k0', 200]])), false);
  assert.equal(sameFreeItems([{ chapterOrdinal: 1, repeatCount: 2 }], [{ chapterOrdinal: 1, repeatCount: 2 }]), true);
  assert.equal(sameFreeItems([{ chapterOrdinal: 1, repeatCount: 2 }], [{ chapterOrdinal: 1, repeatCount: 3 }]), false);
  assert.equal(sameFreeItems([{ chapterOrdinal: 1, repeatCount: 2 }], []), false);
});

test('a sequential baseline needs whole counts and progress below the chapter count', () => {
  checkSequentialBaseline({ completedBooks: 5, progressChapters: 7 }, 8);
  checkSequentialBaseline({ completedBooks: 0, progressChapters: 0 }, 1);
  assert.throws(() => checkSequentialBaseline({ completedBooks: 5, progressChapters: 8 }, 8), violation('BASELINE_PROGRESS_OUT_OF_RANGE'));
  assert.throws(() => checkSequentialBaseline({ completedBooks: -1, progressChapters: 0 }, 8), violation('INVALID_BASELINE'));
  assert.throws(() => checkSequentialBaseline({ completedBooks: 0, progressChapters: 1.5 }, 8), violation('INVALID_BASELINE'));
});

test('the total after saving swaps that day\'s saved amount for the new one', () => {
  assert.equal(totalAfterSave(12000, 320, 700), 12380);
  assert.equal(totalAfterSave(12000, null, 500), 12500);
  assert.equal(totalAfterSave(12000, 320, null), 11680);
  assert.equal(totalAfterSave(0, null, null), 0);
});

test('off-plan and paused tasks stay out of today numerator/denominator and reach checks while still counting recordedDays', () => {
  assert.deepEqual(todaySummary([
    { target: 100, actual: 100, planned: true },
    { target: 200, actual: 200, planned: false },
    { target: 300, actual: null, planned: false },
  ]), { recorded: 1, total: 1, reached: 1, targeted: 1 });
  assert.deepEqual(practiceDayStats([
    // 只有非计划日课临时记了：算记录天，不算达标天
    { date: '2026-11-01', tasks: [{ target: 100, actual: 100, planned: false }], freeChapterInstances: 0 },
    // 计划内达标 + 计划外未记：算记录天、算达标天
    { date: '2026-11-02', tasks: [{ target: 100, actual: 100, planned: true }, { target: 200, actual: null, planned: false }], freeChapterInstances: 0 },
    // 全暂停无记录：都不算
    { date: '2026-11-03', tasks: [{ target: 100, actual: null, planned: false }], freeChapterInstances: 0 },
  ]), { recordedDays: 2, reachedDays: 1 });
});

test('PBT: practiceDayStats, todaySummary and totalAfterSave uphold bounds, additivity, cross-contract parity and monotonicity', () => {
  runDeterministicSimulation(0x57A75001, ({ rng, trace }) => {
    let exactBoundaryHits = 0;
    const randomTaskDay = () => {
      const target = rng.chance(0.3) ? null : rng.int(1, 500);
      let actual;
      if (rng.chance(0.35)) {
        actual = null;
      } else if (target !== null && rng.chance(0.35)) {
        actual = Math.max(1, target + rng.pick([-1, 0, 1]));
        if (actual === target) exactBoundaryHits += 1;
      } else {
        actual = rng.int(1, 700);
      }
      return {
        target,
        actual,
        planned: rng.pick([true, true, false, undefined]),
      };
    };

    for (let trial = 1; trial <= 120; trial++) {
      const dayCount = rng.int(0, 14);
      const days = [];
      for (let i = 0; i < dayCount; i++) {
        const taskCount = rng.int(0, 5);
        days.push({
          date: addDays('2026-01-01', i),
          tasks: Array.from({ length: taskCount }, randomTaskDay),
          freeChapterInstances: rng.chance(0.6) ? 0 : rng.int(1, 10),
        });
      }
      trace.record(trial, 'stats', `days=${dayCount}`);

      const overall = practiceDayStats(days);
      assert.ok(overall.reachedDays >= 0);
      assert.ok(overall.reachedDays <= overall.recordedDays);
      assert.ok(overall.recordedDays <= days.length);

      for (const day of days) {
        const single = practiceDayStats([day]);
        const s = todaySummary(day.tasks);
        assert.equal(single.reachedDays, s.targeted > 0 && s.reached === s.targeted ? 1 : 0);
        const expectedRecorded = day.freeChapterInstances > 0 || day.tasks.some(t => t.actual !== null) ? 1 : 0;
        assert.equal(single.recordedDays, expectedRecorded);
      }

      const splitAt = dayCount === 0 ? 0 : rng.int(0, dayCount);
      const left = practiceDayStats(days.slice(0, splitAt));
      const right = practiceDayStats(days.slice(splitAt));
      assert.equal(left.recordedDays + right.recordedDays, overall.recordedDays);
      assert.equal(left.reachedDays + right.reachedDays, overall.reachedDays);

      const reversed = practiceDayStats(days.slice().reverse());
      assert.deepEqual(reversed, overall);

      const withMoreFree = days.map(d => ({ ...d, freeChapterInstances: d.freeChapterInstances + rng.int(0, 5) }));
      const freeStats = practiceDayStats(withMoreFree);
      assert.equal(freeStats.reachedDays, overall.reachedDays);
      assert.ok(freeStats.recordedDays >= overall.recordedDays);

      const withUnplanned = days.map(d => ({
        ...d,
        tasks: [...d.tasks, { target: rng.int(1, 200), actual: rng.chance(0.5) ? null : rng.int(1, 400), planned: false }],
      }));
      const unplannedStats = practiceDayStats(withUnplanned);
      assert.equal(unplannedStats.reachedDays, overall.reachedDays);
      assert.ok(unplannedStats.recordedDays >= overall.recordedDays);

      const todayTasks = days[0]?.tasks ?? [];
      const sum = todaySummary(todayTasks);
      assert.ok(sum.reached >= 0 && sum.reached <= sum.targeted && sum.targeted <= sum.total);
      assert.ok(sum.reached <= sum.recorded && sum.recorded <= sum.total);
      assert.deepEqual(
        todaySummary([...todayTasks, { target: 50, actual: 50, planned: false }, { target: 50, actual: null, planned: false }]),
        sum,
      );

      if (todayTasks.length > 0) {
        const raised = todayTasks.map(t => ({
          ...t,
          actual: t.actual === null ? rng.int(1, 100) : t.actual + rng.int(0, 500),
        }));
        const raisedSum = todaySummary(raised);
        assert.equal(raisedSum.total, sum.total);
        assert.equal(raisedSum.targeted, sum.targeted);
        assert.ok(raisedSum.recorded >= sum.recorded);
        assert.ok(raisedSum.reached >= sum.reached);
      }

      const baseline = rng.int(0, 10000);
      const actuals = Array.from({ length: rng.int(0, 10) }, () => rng.int(1, 1000));
      const savedTotal = countTotal(baseline, actuals);
      const replaceIdx = actuals.length > 0 && rng.chance(0.7) ? rng.int(0, actuals.length - 1) : -1;
      const savedDay = replaceIdx >= 0 ? actuals[replaceIdx] : null;
      const newDay = rng.chance(0.35) ? null : rng.int(1, 1000);
      const nextActuals = replaceIdx >= 0
        ? (newDay === null ? actuals.filter((_, i) => i !== replaceIdx) : actuals.map((v, i) => (i === replaceIdx ? newDay : v)))
        : (newDay === null ? actuals : [...actuals, newDay]);
      assert.equal(totalAfterSave(savedTotal, savedDay, newDay), countTotal(baseline, nextActuals));
    }

    assert.ok(exactBoundaryHits >= 20, `non-vacuous guard: exactBoundaryHits=${exactBoundaryHits}`);
  });
});
