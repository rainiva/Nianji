import test from 'node:test';
import assert from 'node:assert/strict';

import { RuleViolation } from '../entry/src/main/ets/domain/DailyRecord.ts';
import { fakeLunarPort, openServices } from './support/fixture.mjs';

const countDef = (changes = {}) => ({
  kind: 'COUNT', name: '念佛', unit: '声', scriptureId: null, fixedChapterId: null,
  baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null, ...changes,
});
const sequentialDef = (changes) => countDef({ kind: 'SEQUENTIAL', name: '金刚经通读', unit: null, ...changes });
const goal = (dailyTarget, subtasks = []) => ({ dailyTarget, subtasks });
const create = (services, definition, activeFrom = '2026-05-01', dailyGoal = goal(null), schedule = undefined) =>
  services.tasks.createTask({ definition, activeFrom, goal: dailyGoal, newScripture: null, schedule });
const at = (taskId, date) => ({ taskId, date, expected: null });

async function scripture(services, title, segmentUnit, chapterTitles) {
  const id = await services.scriptures.createScripture({ title, segmentUnit, chapterTitles });
  return { id, chapters: (await services.scriptures.getScripture(id)).scripture.chapters.map((c) => c.id) };
}

async function readSeq(services, taskId, date, quantity) {
  await services.sequences.confirmEdit(await services.sequences.previewDay(taskId, date, quantity), false);
}

test('rangeReview rejects invalid dates and inverted ranges', async () => {
  const { reviews } = await openServices({ year: 2026, month: 5, day: 15, hour: 9 });
  await assert.rejects(() => reviews.rangeReview('2026-02-30', '2026-03-01'), (e) => e instanceof RuleViolation && e.code === 'INVALID_DATE');
  await assert.rejects(() => reviews.rangeReview('2026-05-10', '2026-05-09'), (e) => e instanceof RuleViolation && e.code === 'INVALID_RANGE');
});

test('rangeReview returns empty state on blank range and keeps notes separate from recorded days', async () => {
  const { reviews, notes } = await openServices({ year: 2026, month: 5, day: 15, hour: 9 });
  await notes.setNote('2026-05-03', '愿众生安乐');
  const view = await reviews.rangeReview('2026-05-01', '2026-05-15');
  assert.equal(view.recordedDays, 0);
  assert.equal(view.reachedDays, 0);
  assert.deepEqual(view.milestones, []);
  assert.deepEqual(view.tasks, []);
  assert.deepEqual(view.freeScriptures, []);
  assert.deepEqual(view.notes, [{ date: '2026-05-03', content: '愿众生安乐' }]);
});

test('rangeReview excludes baseline from range totals, detects milestones with baseline and deduplicates per task', async () => {
  const services = await openServices({ year: 2026, month: 5, day: 1, hour: 9 });
  const { tasks, records, reviews, clock } = services;
  const chantId = await create(
    services,
    countDef({ name: '念佛', unit: '声', longGoal: 5000, baselineQuantity: 4500 }),
    '2026-05-01',
    goal(1000)
  );
  const bowId = await create(
    services,
    countDef({ name: '拜佛', unit: '拜', longGoal: 1000, baselineQuantity: 1000 }),
    '2026-05-01',
    goal(100)
  );

  // 05-02: reaches old longGoal 5000 (4500 + 1000 = 5500)
  clock.local = { year: 2026, month: 5, day: 2, hour: 9 };
  await records.setDailyQuantity(at(chantId, '2026-05-02'), 1000);
  await records.setDailyQuantity(at(bowId, '2026-05-02'), 100);

  // Replace longGoal to 6000 on 05-03, and reach 6000 on 05-05 (both old and new reached in May)
  clock.local = { year: 2026, month: 5, day: 3, hour: 9 };
  await tasks.updateDetails(chantId, { name: '念佛', unit: '声', baselineQuantity: 4500, longGoal: 6000 });
  clock.local = { year: 2026, month: 5, day: 5, hour: 9 };
  await records.setDailyQuantity(at(chantId, '2026-05-05'), 1000);

  const may = await reviews.rangeReview('2026-05-01', '2026-05-15');
  assert.equal(may.recordedDays, 2);
  assert.equal(may.reachedDays, 1); // 05-02 both met; 05-05 bow missed
  // Milestone deduplicated to 1 entry for 念佛; 拜佛 baseline already met -> not in milestones
  assert.deepEqual(may.milestones, [{ taskId: chantId, name: '念佛' }]);
  const chantItem = may.tasks.find((item) => item.taskId === chantId);
  assert.equal(chantItem.total, 2000); // excludes 4500 baseline
  assert.equal(chantItem.recordedDays, 2);
  assert.equal(chantItem.unit, '声');
});

test('rangeReview computes sequential books & chapters with real segmentUnit and isolates free chapters', async () => {
  const services = await openServices({ year: 2026, month: 5, day: 1, hour: 9 });
  const { freeDays, reviews, clock } = services;
  const sutra = await scripture(services, '金刚经', '卷', ['上卷', '中卷', '下卷']);
  const seqId = await create(
    services,
    sequentialDef({ scriptureId: sutra.id, longGoal: 2, baselineBooks: 1 }),
    '2026-05-01',
    goal(2)
  );

  // 05-01 read 2 卷 (not yet 1 full book)
  await readSeq(services, seqId, '2026-05-01', 2);
  const partial = await reviews.rangeReview('2026-05-01', '2026-05-01');
  assert.equal(partial.tasks.length, 1);
  assert.equal(partial.tasks[0].booksCompleted, 0);
  assert.equal(partial.tasks[0].chaptersRead, 2);
  assert.equal(partial.tasks[0].unit, '卷');
  assert.deepEqual(partial.milestones, []);

  // 05-02 read 2 卷 -> completes 1st book (baseline 1 + 1 = 2 == longGoal)
  clock.local = { year: 2026, month: 5, day: 2, hour: 9 };
  await readSeq(services, seqId, '2026-05-02', 2);
  // 05-03 only free chapters (isolated from sequential task)
  clock.local = { year: 2026, month: 5, day: 3, hour: 9 };
  await freeDays.replaceFreeChapterDay(
    { scriptureId: sutra.id, date: '2026-05-03', expected: null },
    sutra.chapters.map((chapterId) => ({ chapterId, repeatCount: 1 }))
  );

  const full = await reviews.rangeReview('2026-05-01', '2026-05-03');
  assert.equal(full.tasks[0].booksCompleted, 1);
  assert.equal(full.tasks[0].chaptersRead, 4);
  assert.equal(full.tasks[0].recordedDays, 2);
  assert.deepEqual(full.milestones, [{ taskId: seqId, name: '金刚经通读' }]);
  assert.deepEqual(full.freeScriptures, [{ scriptureId: sutra.id, title: '金刚经', segmentUnit: '卷', instances: 3 }]);
  assert.equal(full.recordedDays, 3);
  assert.equal(full.reachedDays, 2); // 05-03 seq missed dailyTarget
});

test('rangeReview includes archived tasks recorded in range and aligns reachedDays/recordedDays with StatsService across pauses and off-plan days', async () => {
  // 2026-05-04 is Monday, 05-05 Tuesday, 05-06 Wednesday, 05-07 Thursday, 05-08 Friday
  const lunar = fakeLunarPort({
    '2026-05-04': { month: 3, day: 18, leap: false, smallMonth: false },
    '2026-05-05': { month: 3, day: 19, leap: false, smallMonth: false },
    '2026-05-06': { month: 3, day: 20, leap: false, smallMonth: false },
    '2026-05-07': { month: 3, day: 21, leap: false, smallMonth: false },
    '2026-05-08': { month: 3, day: 22, leap: false, smallMonth: false },
  });
  const services = await openServices({ year: 2026, month: 5, day: 4, hour: 9 }, 'dataset', lunar);
  const { tasks, records, reviews, stats, clock } = services;
  const weekdayTask = await create(
    services,
    countDef({ name: '周一三五课', unit: '遍' }),
    '2026-05-04',
    goal(10),
    { kind: 'WEEKLY', weekdays: [1, 3, 5] }
  );
  const archivedTask = await create(
    services,
    countDef({ name: '已归档课', unit: '遍' }),
    '2026-05-04',
    goal(1)
  );

  // 05-04 (Mon, planned): both met -> reached
  await records.setDailyQuantity(at(weekdayTask, '2026-05-04'), 10);
  await records.setDailyQuantity(at(archivedTask, '2026-05-04'), 1);

  // Archive archivedTask effective 05-05
  clock.local = { year: 2026, month: 5, day: 5, hour: 9 };
  await tasks.archiveTask(archivedTask, '2026-05-05');
  // 05-05 (Tue, off-plan for weekdayTask, no planned tasks): record off-plan -> recordedDay yes, reachedDay NO
  await records.setDailyQuantity(at(weekdayTask, '2026-05-05'), 5);

  // Pause weekdayTask 05-06..05-07 (multi-span test: 1st span ended 05-07, 2nd span started 05-08)
  clock.local = { year: 2026, month: 5, day: 6, hour: 9 };
  await tasks.pauseTask(weekdayTask, '2026-05-06', '2026-05-07');
  // 05-06 (Wed, paused): temporary record -> recordedDay yes, reachedDay NO
  await records.setDailyQuantity(at(weekdayTask, '2026-05-06'), 10);

  // 05-08 (Fri): pause again open-ended, no record
  clock.local = { year: 2026, month: 5, day: 8, hour: 9 };
  await tasks.pauseTask(weekdayTask, '2026-05-08', null);

  const overall = await stats.overview();
  const range = await reviews.rangeReview('2026-05-04', '2026-05-08');
  assert.equal(range.recordedDays, overall.recordedDays);
  assert.equal(range.reachedDays, overall.reachedDays);
  assert.equal(range.recordedDays, 3);
  assert.equal(range.reachedDays, 1);

  const arch = range.tasks.find((t) => t.taskId === archivedTask);
  assert.ok(arch);
  assert.equal(arch.archived, true);
  assert.equal(arch.total, 1);
});

test('rangeReview supports full year and custom spans across years', async () => {
  const services = await openServices({ year: 2025, month: 12, day: 25, hour: 9 });
  const { records, notes, reviews, clock } = services;
  const t = await create(services, countDef({ name: '持咒', unit: '遍' }), '2025-12-20', goal(108));
  await records.setDailyQuantity(at(t, '2025-12-25'), 108);
  await notes.setNote('2025-12-25', '岁末回向');
  clock.local = { year: 2026, month: 1, day: 10, hour: 9 };
  await records.setDailyQuantity(at(t, '2026-01-05'), 216);
  await notes.setNote('2026-01-05', '新年回向');

  const crossYear = await reviews.rangeReview('2025-12-20', '2026-01-10');
  assert.equal(crossYear.recordedDays, 2);
  assert.equal(crossYear.tasks[0].total, 324);
  assert.deepEqual(crossYear.notes, [
    { date: '2025-12-25', content: '岁末回向' },
    { date: '2026-01-05', content: '新年回向' },
  ]);

  const year2026 = await reviews.rangeReview('2026-01-01', '2026-01-10');
  assert.equal(year2026.tasks[0].total, 216);
  assert.equal(year2026.notes.length, 1);
});
