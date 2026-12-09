import test from 'node:test';
import assert from 'node:assert/strict';
import { openServices } from './support/fixture.mjs';

const countDef = (changes = {}) => ({
  kind: 'COUNT', name: '念佛', unit: '声', scriptureId: null, fixedChapterId: null,
  baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null, ...changes,
});
const sequentialDef = changes => countDef({ kind: 'SEQUENTIAL', name: '法华经', unit: null, ...changes });
const goal = (dailyTarget, subtasks = []) => ({ dailyTarget, subtasks });
const create = (services, definition, activeFrom = '2026-11-01', dailyGoal = goal(null)) =>
  services.tasks.createTask({ definition, activeFrom, goal: dailyGoal, newScripture: null });
const at = (taskId, date) => ({ taskId, date, expected: null });
const lotusTitles = ['序品', '方便品', '譬喻品', '信解品', '药草喻品', '授记品', '化城喻品', '五百弟子受记品'];

async function scripture(services, title, segmentUnit, chapterTitles) {
  const id = await services.scriptures.createScripture({ title, segmentUnit, chapterTitles });
  return { id, chapters: (await services.scriptures.getScripture(id)).scripture.chapters.map(chapter => chapter.id) };
}

async function read(services, taskId, date, quantity) {
  await services.sequences.confirmEdit(await services.sequences.previewDay(taskId, date, quantity), false);
}

test('recorded and reached days follow each day\'s goal, and free-chapter days count as recorded', async () => {
  const services = await openServices();
  const { freeDays, records, stats, tasks } = services;
  const chant = await create(services, countDef(), '2026-11-01', goal(500));
  const walk = await create(services, countDef({ name: '经行', unit: '圈' }), '2026-11-03');
  const lotus = await scripture(services, '法华经', '品', lotusTitles);
  await records.setDailyQuantity(at(chant, '2026-11-01'), 500);
  await records.setDailyQuantity(at(chant, '2026-11-02'), 300);
  await records.setDailyQuantity(at(walk, '2026-11-03'), 2);
  await freeDays.replaceFreeChapterDay({ scriptureId: lotus.id, date: '2026-11-04', expected: null }, [{ chapterId: lotus.chapters[0], repeatCount: 1 }]);
  await tasks.changeGoal(chant, goal(300), 'TODAY');
  const view = await stats.overview();
  assert.deepEqual({ recorded: view.recordedDays, reached: view.reachedDays }, { recorded: 4, reached: 1 });
});

test('task totals include the count before the app, and archived tasks come last', async () => {
  const services = await openServices();
  const { records, stats, tasks } = services;
  const lotus = await scripture(services, '法华经', '品', lotusTitles);
  const chant = await create(services, countDef({ baselineQuantity: 1000, longGoal: 100000 }), '2026-11-01', goal(500));
  const bow = await create(services, countDef({ name: '拜佛', unit: '拜' }));
  const chapter = await create(services, countDef({ name: '普门品', unit: '次', scriptureId: lotus.id, fixedChapterId: lotus.chapters[7], baselineQuantity: 10 }));
  await records.setDailyQuantity(at(chant, '2026-11-01'), 500);
  await records.setDailyQuantity(at(chant, '2026-11-02'), 300);
  await records.setDailyQuantity(at(bow, '2026-11-01'), 108);
  await records.setDailyQuantity(at(chapter, '2026-11-02'), 3);
  await tasks.archiveTask(bow, '2026-11-03');
  const view = await stats.overview();
  assert.deepEqual(view.tasks.map(task => [task.name, task.kind, task.unit, task.baseline, task.total, task.longGoal, task.archived, task.sequence]), [
    ['念佛', 'COUNT', '声', 1000, 1800, 100000, false, null],
    ['普门品', 'COUNT', '次', 10, 13, null, false, null],
    ['拜佛', 'COUNT', '拜', 0, 108, null, true, null],
  ]);
  assert.deepEqual(view.tasks.find(task => task.taskId === chapter).fixedChapter,
    { scriptureTitle: '法华经', ordinal: 8, unit: '品' });
});

test('a sequential task splits its books into before and during the app, with each book\'s completion date', async () => {
  const services = await openServices();
  const { stats } = services;
  const lotus = await scripture(services, '法华经', '品', lotusTitles);
  const id = await create(services, sequentialDef({ scriptureId: lotus.id, baselineBooks: 2, baselineProgress: 6, longGoal: 10 }));
  await read(services, id, '2026-11-01', 4);
  await read(services, id, '2026-11-02', 16);
  const [task] = (await stats.overview()).tasks;
  assert.deepEqual({ unit: task.unit, baseline: task.baseline, total: task.total, longGoal: task.longGoal }, { unit: '品', baseline: 2, total: 5, longGoal: 10 });
  assert.deepEqual(task.sequence, {
    chapterCount: 8, newBooks: 3, progressChapters: 2, nextChapter: 3, nextChapterTitle: '譬喻品',
    completions: [{ book: 3, date: '2026-11-01' }, { book: 4, date: '2026-11-02' }, { book: 5, date: '2026-11-02' }],
  });
});

test('chapter counts keep sequential, fixed and free sources apart and leave out counts from before the app', async () => {
  const services = await openServices();
  const { freeDays, records, stats } = services;
  const lotus = await scripture(services, '法华经', '品', lotusTitles);
  await scripture(services, '金刚经', '分', ['法会因由分', '善现启请分']);
  const lamp = await scripture(services, '药师经', '卷', ['上卷', '下卷']);
  const first = await create(services, sequentialDef({ scriptureId: lotus.id }));
  const second = await create(services, sequentialDef({ scriptureId: lotus.id, baselineBooks: 4 }));
  const chapter = await create(services, countDef({ name: '普门品', unit: '次', scriptureId: lotus.id, fixedChapterId: lotus.chapters[7], baselineQuantity: 50 }));
  await read(services, first, '2026-11-01', 3);
  await read(services, second, '2026-11-01', 10);
  await records.setDailyQuantity(at(chapter, '2026-11-01'), 3);
  await records.setDailyQuantity(at(chapter, '2026-11-02'), 4);
  await freeDays.replaceFreeChapterDay({ scriptureId: lotus.id, date: '2026-11-01', expected: null }, [
    { chapterId: lotus.chapters[0], repeatCount: 1 }, { chapterId: lotus.chapters[2], repeatCount: 2 },
  ]);
  await freeDays.replaceFreeChapterDay({ scriptureId: lotus.id, date: '2026-11-02', expected: null }, [{ chapterId: lotus.chapters[2], repeatCount: 1 }]);
  await freeDays.replaceFreeChapterDay({ scriptureId: lamp.id, date: '2026-11-02', expected: null }, [{ chapterId: lamp.chapters[1], repeatCount: 2 }]);

  const view = await stats.overview();
  assert.deepEqual(view.scriptures.map(item => ({
    title: item.title, segmentUnit: item.segmentUnit, freeInstances: item.freeInstances,
    chapters: item.chapters.map(row => [row.ordinal, row.title, row.sequential, row.fixed, row.free, row.total]),
  })), [
    {
      title: '法华经', segmentUnit: '品', freeInstances: 4, chapters: [
        [1, '序品', 3, 0, 1, 4], [2, '方便品', 3, 0, 0, 3], [3, '譬喻品', 2, 0, 3, 5], [4, '信解品', 1, 0, 0, 1],
        [5, '药草喻品', 1, 0, 0, 1], [6, '授记品', 1, 0, 0, 1], [7, '化城喻品', 1, 0, 0, 1], [8, '五百弟子受记品', 1, 7, 0, 8],
      ],
    },
    { title: '药师经', segmentUnit: '卷', freeInstances: 2, chapters: [[1, '上卷', 0, 0, 0, 0], [2, '下卷', 0, 0, 2, 2]] },
  ]);
});

test('an empty database has no days, tasks or chapter counts', async () => {
  const { stats } = await openServices();
  assert.deepEqual(await stats.overview(), { year: 2026, recordedDays: 0, reachedDays: 0, tasks: [], scriptures: [] });
});

test('subtask days, a later archive date and a record left on "tomorrow" are all counted', async () => {
  const services = await openServices({ year: 2026, month: 11, day: 6, hour: 4 });
  const { records, settings, stats, tasks } = services;
  const chant = await create(services, countDef(), '2026-11-01',
    goal(500, [{ key: null, name: '早课', target: 200 }, { key: null, name: '晚课', target: 300 }]));
  const bow = await create(services, countDef({ name: '拜佛', unit: '拜' }));
  const [morning, evening] = (await tasks.getTask(chant)).goals[0].subtasks;
  await records.replaceDailySubtasks(at(chant, '2026-11-06'), [{ key: morning.key, quantity: 200 }, { key: evening.key, quantity: 300 }]);
  await tasks.archiveTask(bow, '2026-11-10');
  await settings.setDayStartHour(5);
  assert.equal(await settings.today(), '2026-11-05');
  const view = await stats.overview();
  assert.deepEqual({ recorded: view.recordedDays, reached: view.reachedDays }, { recorded: 1, reached: 1 });
  assert.deepEqual(view.tasks.map(task => [task.name, task.total, task.archived]), [['念佛', 500, false], ['拜佛', 0, false]]);
});

test('an archived task with a goal no longer holds back later days, and a free day before any task counts as recorded', async () => {
  const services = await openServices();
  const { freeDays, records, stats, tasks } = services;
  const chant = await create(services, countDef(), '2026-11-01', goal(500));
  const bow = await create(services, countDef({ name: '拜佛', unit: '拜' }), '2026-11-01', goal(100));
  const lotus = await scripture(services, '法华经', '品', lotusTitles);
  await records.setDailyQuantity(at(chant, '2026-11-01'), 500);
  await records.setDailyQuantity(at(bow, '2026-11-01'), 100);
  await tasks.archiveTask(bow, '2026-11-02');
  await records.setDailyQuantity(at(chant, '2026-11-03'), 500);
  await freeDays.replaceFreeChapterDay({ scriptureId: lotus.id, date: '2026-10-30', expected: null }, [{ chapterId: lotus.chapters[0], repeatCount: 1 }]);
  const view = await stats.overview();
  assert.deepEqual({ recorded: view.recordedDays, reached: view.reachedDays }, { recorded: 3, reached: 2 });
});

test('a count task\'s saved total matches the statistics page', async () => {
  const services = await openServices();
  const { records, stats } = services;
  const chant = await create(services, countDef({ baselineQuantity: 1000 }), '2026-11-01', goal(500));
  await records.setDailyQuantity(at(chant, '2026-11-01'), 320);
  await records.setDailyQuantity(at(chant, '2026-11-02'), 500);
  assert.equal(await stats.savedTotal(chant), 1820);
  assert.equal((await stats.overview()).tasks[0].total, 1820);
  const lotus = await scripture(services, '法华经', '品', lotusTitles);
  const reading = await create(services, sequentialDef({ scriptureId: lotus.id }));
  await assert.rejects(stats.savedTotal(reading), /Sequential/);
});

test('task stats carry the archive day and the scripture of sequential and fixed tasks', async () => {
  const services = await openServices();
  const lotus = await scripture(services, '法华经', '品', lotusTitles);
  const chant = await create(services, countDef());
  const reading = await create(services, sequentialDef({ scriptureId: lotus.id }));
  const pumen = await create(services, countDef({ name: '普门品', unit: '遍', scriptureId: lotus.id, fixedChapterId: lotus.chapters[1] }));
  await services.tasks.archiveTask(chant, '2026-11-05');
  const byId = new Map((await services.stats.overview()).tasks.map(task => [task.taskId, task]));
  assert.deepEqual([byId.get(chant).archivedFrom, byId.get(chant).scriptureId], ['2026-11-05', null]);
  assert.equal(byId.get(chant).archived, true);
  assert.deepEqual([byId.get(reading).archivedFrom, byId.get(reading).scriptureId], [null, lotus.id]);
  assert.equal(byId.get(pumen).scriptureId, lotus.id);
});

// 莲座塔要的原始数（实施计划第 3 步）：记录天数、各年攒的量、使用前的量、被替换的旧长期目标与替换当天的累计。
test('a count task carries its recorded days, amounts per year and replaced goals with the total on the day they were replaced', async () => {
  const services = await openServices();
  const { clock, records, stats, tasks } = services;
  const chant = await create(services, countDef({ baselineQuantity: 1000, longGoal: 2000 }), '2025-12-30');
  await records.setDailyQuantity(at(chant, '2025-12-30'), 500);
  await records.setDailyQuantity(at(chant, '2025-12-31'), 300);
  clock.local = { year: 2026, month: 11, day: 1, hour: 10 };
  await tasks.updateDetails(chant, { name: '念佛', unit: '声', longGoal: 5000, baselineQuantity: 1000 });
  clock.local = { year: 2026, month: 11, day: 5, hour: 10 };
  await records.setDailyQuantity(at(chant, '2026-11-02'), 700);
  await tasks.updateDetails(chant, { name: '念佛', unit: '声', longGoal: 3000, baselineQuantity: 1000 });
  const task = (await stats.overview()).tasks.find(item => item.taskId === chant);
  assert.equal(task.recordedDays, 3);
  assert.equal(task.recordedDaysThisYear, 1);
  assert.equal(task.startAmount, 1000);
  assert.deepEqual(task.yearAmounts, [{ year: 2025, amount: 800 }, { year: 2026, amount: 700 }]);
  // 2000 在 11 月 1 日换掉时累计 1800，还没达到；5000 在 11 月 5 日换掉时累计 2500。
  assert.deepEqual(task.replacedGoals, [{ goal: 2000, totalOnReplacedDay: 1800 }, { goal: 5000, totalOnReplacedDay: 2500 }]);
});

// 详情页“本年 … · 本月 …”的本月：只算今天所在修习月，上个月与去年同月都不算。
test('a count task carries the amount recorded in the current practice month only', async () => {
  const services = await openServices();
  const { clock, records, stats } = services;
  clock.local = { year: 2026, month: 11, day: 5, hour: 10 };
  const chant = await create(services, countDef({ baselineQuantity: 1000 }), '2025-11-01');
  await records.setDailyQuantity(at(chant, '2025-11-03'), 900);
  await records.setDailyQuantity(at(chant, '2026-10-31'), 300);
  await records.setDailyQuantity(at(chant, '2026-11-01'), 200);
  await records.setDailyQuantity(at(chant, '2026-11-04'), 50);
  const task = (await stats.overview()).tasks.find(item => item.taskId === chant);
  assert.equal(task.monthAmount, 250);
  assert.deepEqual(task.yearAmounts, [{ year: 2025, amount: 900 }, { year: 2026, amount: 550 }]);
});

test('a sequential task counts its year amounts in chapters and its replaced goals in finished parts', async () => {
  const services = await openServices();
  const { clock, stats, tasks } = services;
  const lotus = await scripture(services, '法华经', '品', lotusTitles);
  const reading = await create(services, sequentialDef({ scriptureId: lotus.id, baselineBooks: 1, baselineProgress: 3, longGoal: 3 }), '2025-12-30');
  await read(services, reading, '2025-12-31', 5);
  await read(services, reading, '2026-11-02', 10);
  clock.local = { year: 2026, month: 11, day: 3, hour: 10 };
  await tasks.updateDetails(reading, { name: '法华经', unit: null, longGoal: 5, baselineQuantity: 0 });
  const task = (await stats.overview()).tasks.find(item => item.taskId === reading);
  assert.equal(task.recordedDays, 2);
  assert.equal(task.startAmount, 1 * 8 + 3);
  assert.deepEqual(task.yearAmounts, [{ year: 2025, amount: 5 }, { year: 2026, amount: 10 }]);
  assert.deepEqual([task.total, task.sequence.progressChapters], [3, 2]);
  assert.deepEqual(task.replacedGoals, [{ goal: 3, totalOnReplacedDay: 3 }]);
});

test('a task with no records has no recorded days, no year amounts and no replaced goals', async () => {
  const services = await openServices();
  const id = await create(services, countDef());
  const overview = await services.stats.overview();
  assert.equal(overview.year, 2026);
  const task = overview.tasks[0];
  assert.equal(task.taskId, id);
  assert.deepEqual([task.recordedDays, task.startAmount, task.yearAmounts, task.replacedGoals], [0, 0, [], []]);
});

test('stats overview excludes off-plan and paused tasks from reachedDays while keeping recordedDays and totals', async () => {
  const s = await openServices({ year: 2026, month: 11, day: 5, hour: 10 }); // 11-05 Thu, 11-06 Fri
  const daily = await s.tasks.createTask({
    definition: { kind: 'COUNT', name: '每天', unit: '声', scriptureId: null, fixedChapterId: null,
      baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null },
    activeFrom: '2026-11-01', goal: { dailyTarget: 100, subtasks: [] }, newScripture: null,
  });
  const weekend = await s.tasks.createTask({
    definition: { kind: 'COUNT', name: '周末', unit: '遍', scriptureId: null, fixedChapterId: null,
      baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null },
    activeFrom: '2026-11-01', goal: { dailyTarget: 7, subtasks: [] },
    schedule: { kind: 'WEEKLY', weekdays: [6, 7] }, newScripture: null,
  });
  await s.records.setDailyQuantity({ taskId: daily, date: '2026-11-05', expected: null }, 100);
  s.clock.local = { year: 2026, month: 11, day: 6, hour: 10 };
  await s.tasks.pauseTask(daily, '2026-11-06', '2026-11-07');
  await s.records.setDailyQuantity({ taskId: weekend, date: '2026-11-06', expected: null }, 7);

  const view = await s.stats.overview();
  assert.equal(view.recordedDays, 2);
  assert.equal(view.reachedDays, 1);
  assert.equal(view.tasks.find(t => t.taskId === weekend).total, 7);
});
