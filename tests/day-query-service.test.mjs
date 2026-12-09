import test from 'node:test';
import assert from 'node:assert/strict';
import { openServices } from './support/fixture.mjs';

const D = '2026-11-05';
const violation = code => error => error.code === code;
const countDef = (changes = {}) => ({
  kind: 'COUNT', name: '念佛', unit: '声', scriptureId: null, fixedChapterId: null,
  baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null, ...changes,
});
const goal = (dailyTarget, subtasks = []) => ({ dailyTarget, subtasks });
const create = (services, definition, activeFrom = '2026-11-01', dailyGoal = goal(null)) =>
  services.tasks.createTask({ definition, activeFrom, goal: dailyGoal, newScripture: null });
const at = (taskId, date = D) => ({ taskId, date, expected: null });
const brief = task => ({ name: task.name, target: task.target, actual: task.actual, status: task.status, archived: task.archived });
const lotusTitles = ['序品', '方便品', '譬喻品', '信解品', '药草喻品', '授记品', '化城喻品', '五百弟子受记品'];

async function scripture(services, title, segmentUnit, chapterTitles) {
  const id = await services.scriptures.createScripture({ title, segmentUnit, chapterTitles });
  return { id, chapters: (await services.scriptures.getScripture(id)).scripture.chapters.map(chapter => chapter.id) };
}

test('a day lists the tasks in effect that day, in the user\'s order, with that day\'s goal and status', async () => {
  const services = await openServices();
  const { days, records, tasks } = services;
  const chant = await create(services, countDef(), '2026-11-01', goal(500));
  const bow = await create(services, countDef({ name: '拜佛', unit: '拜' }), '2026-11-01', goal(108));
  const walk = await create(services, countDef({ name: '经行', unit: '圈' }), '2026-11-04');
  const mantra = await create(services, countDef({ name: '持咒', unit: '遍' }), '2026-11-01', goal(21));
  await tasks.reorderTasks([bow, chant, walk, mantra]);
  await tasks.archiveTask(mantra, '2026-11-03');
  await records.setDailyQuantity(at(chant), 700);
  await records.setDailyQuantity(at(walk), 3);
  await tasks.changeGoal(chant, goal(800), 'TOMORROW');

  const today = await days.dayView(D);
  assert.equal(today.date, D);
  assert.deepEqual(today.tasks.map(brief), [
    { name: '拜佛', target: 108, actual: null, status: 'NOT_RECORDED', archived: false },
    { name: '念佛', target: 500, actual: 700, status: 'REACHED', archived: false },
    { name: '经行', target: null, actual: 3, status: 'RECORDED', archived: false },
  ]);
  assert.deepEqual(today.tasks.map(task => [task.kind, task.unit, task.mode]), [['COUNT', '拜', null], ['COUNT', '声', 'DIRECT'], ['COUNT', '圈', 'DIRECT']]);
  assert.deepEqual(today.summary, { recorded: 2, total: 3, reached: 1, targeted: 2 });

  const earlier = await days.dayView('2026-11-02');
  assert.deepEqual(earlier.tasks.map(brief), [
    { name: '拜佛', target: 108, actual: null, status: 'NOT_RECORDED', archived: false },
    { name: '念佛', target: 500, actual: null, status: 'NOT_RECORDED', archived: false },
    { name: '持咒', target: 21, actual: null, status: 'NOT_RECORDED', archived: true },
  ]);
  assert.deepEqual((await days.dayView('2026-10-31')).tasks, []);
  assert.deepEqual((await days.dayView('2026-11-03')).tasks.map(task => task.name), ['拜佛', '念佛']);
  assert.deepEqual((await days.dayView('2026-11-04')).tasks.map(task => task.name), ['拜佛', '念佛', '经行']);
});

test('subtask lines follow the day\'s configuration, with the names saved with the record', async () => {
  const services = await openServices();
  const { days, records, tasks } = services;
  const id = await create(services, countDef(), '2026-11-01',
    goal(500, [{ key: null, name: '早课', target: 200 }, { key: null, name: '晚课', target: 300 }]));
  const [morning, evening] = (await tasks.getTask(id)).goals[0].subtasks;
  await records.replaceDailySubtasks(at(id), [{ key: evening.key, quantity: 120 }]);
  await tasks.changeGoal(id, goal(500, [{ key: evening.key, name: '夜课', target: 300 }, { key: morning.key, name: '晨课', target: 200 }]), 'TODAY');

  const [line] = (await days.dayView(D)).tasks;
  assert.deepEqual(line.subtasks.map(subtask => [subtask.key, subtask.name, subtask.target, subtask.actual]),
    [[evening.key, '晚课', 300, 120], [morning.key, '晨课', 200, null]]);
  assert.deepEqual({ mode: line.mode, actual: line.actual, status: line.status }, { mode: 'SUBTASK', actual: 120, status: 'RECORDED' });

  await records.setDailyQuantity({ taskId: id, date: D, expected: line.version }, 500);
  const [after] = (await days.dayView(D)).tasks;
  assert.deepEqual({ mode: after.mode, actual: after.actual, status: after.status, subtasks: after.subtasks.map(subtask => subtask.actual) },
    { mode: 'DIRECT', actual: 500, status: 'REACHED', subtasks: [null, null] });
  assert.equal(after.version.revision, 2);
});

test('a sequential task shows the chapters read that day and where the reading stands', async () => {
  const services = await openServices();
  const { db, days, sequences } = services;
  const lotus = await scripture(services, '法华经', '品', lotusTitles);
  const id = await create(services,
    countDef({ kind: 'SEQUENTIAL', name: '法华经', unit: null, scriptureId: lotus.id, baselineBooks: 2 }), '2026-11-01', goal(3));
  await sequences.confirmEdit(await sequences.previewDay(id, '2026-11-03', 4), false);
  await sequences.confirmEdit(await sequences.previewDay(id, D, 3), false);

  const [task] = (await days.dayView(D)).tasks;
  assert.deepEqual({ kind: task.kind, unit: task.unit, target: task.target, actual: task.actual, status: task.status, mode: task.mode, version: task.version },
    { kind: 'SEQUENTIAL', unit: '品', target: 3, actual: 3, status: 'REACHED', mode: 'SEQUENTIAL', version: null });
  assert.deepEqual(task.subtasks, []);
  assert.deepEqual(task.sequence, {
    chapterCount: 8, baselineBooks: 2, totalBooks: 2, progressChapters: 7, nextChapter: 8, nextChapterTitle: '五百弟子受记品',
    conflicts: [],
    day: { quantity: 3, startChapter: 5, chapterTitles: ['药草喻品', '授记品', '化城喻品'], booksCompletedOnDay: 0 },
  });
  const [quiet] = (await days.dayView('2026-11-04')).tasks;
  assert.deepEqual({ status: quiet.status, day: quiet.sequence.day, next: quiet.sequence.nextChapter }, { status: 'NOT_RECORDED', day: null, next: 8 });

  // 模拟需要核查的数据（服务自身写不出）：视图照常打开，并列出是哪几天对不上。
  await db.run("UPDATE daily_record SET seq_confirmed_start_ordinal = 2 WHERE local_date = '2026-11-05'");
  const [conflicted] = (await days.dayView(D)).tasks;
  assert.deepEqual(conflicted.sequence.conflicts, [{ date: D, confirmedStart: 2, projectedStart: 5 }]);
});

test('a long sequential day reports completed books and every inferred chapter', async () => {
  const services = await openServices();
  const { days, sequences } = services;
  const lotus = await scripture(services, '法华经', '品', lotusTitles);
  const id = await create(services, countDef({ kind: 'SEQUENTIAL', name: '法华经', unit: null, scriptureId: lotus.id }));
  for (const quantity of [20, 28]) {
    await sequences.confirmEdit(await sequences.previewDay(id, D, quantity), false);
    const { day } = (await days.dayView(D)).tasks[0].sequence;
    assert.equal(day.booksCompletedOnDay, quantity === 20 ? 2 : 3);
    assert.deepEqual(day.chapterTitles, [...lotusTitles, ...lotusTitles, ...lotusTitles, ...lotusTitles].slice(0, quantity));
    assert.equal('truncated' in day, false);
  }
});

test('a day lists its free-chapter records, which do not count toward the day\'s tasks', async () => {
  const services = await openServices();
  const { days, freeDays, records } = services;
  const chant = await create(services, countDef(), '2026-11-01', goal(500));
  await records.setDailyQuantity(at(chant), 200);
  const lotus = await scripture(services, '法华经', '品', lotusTitles);
  const diamond = await scripture(services, '金刚经', '分', ['法会因由分', '善现启请分']);
  await freeDays.replaceFreeChapterDay({ scriptureId: diamond.id, date: D, expected: null }, [{ chapterId: diamond.chapters[1], repeatCount: 3 }]);
  await freeDays.replaceFreeChapterDay({ scriptureId: lotus.id, date: D, expected: null }, [
    { chapterId: lotus.chapters[4], repeatCount: 1 }, { chapterId: lotus.chapters[0], repeatCount: 1 }, { chapterId: lotus.chapters[2], repeatCount: 2 },
  ]);
  await freeDays.replaceFreeChapterDay({ scriptureId: lotus.id, date: '2026-11-04', expected: null }, [{ chapterId: lotus.chapters[1], repeatCount: 1 }]);

  const view = await days.dayView(D);
  assert.deepEqual(view.freeDays.map(day => ({
    scriptureId: day.scriptureId, title: day.title, segmentUnit: day.segmentUnit, instances: day.instances,
    items: day.items.map(item => [item.ordinal, item.title, item.repeatCount]),
  })), [
    { scriptureId: lotus.id, title: '法华经', segmentUnit: '品', instances: 4, items: [[1, '序品', 1], [3, '譬喻品', 2], [5, '药草喻品', 1]] },
    { scriptureId: diamond.id, title: '金刚经', segmentUnit: '分', instances: 3, items: [[2, '善现启请分', 3]] },
  ]);
  assert.deepEqual(view.summary, { recorded: 1, total: 1, reached: 0, targeted: 1 });

  await freeDays.replaceFreeChapterDay({ scriptureId: lotus.id, date: D, expected: view.freeDays[0].version }, []);
  assert.deepEqual((await days.dayView(D)).freeDays.map(day => day.title), ['金刚经']);
  await assert.rejects(days.dayView('2026-13-01'), violation('INVALID_DATE'));
});

test('recorded dates cover day records and free-chapter days in a range', async () => {
  const services = await openServices();
  const { days, freeDays, records } = services;
  const chant = await create(services, countDef());
  const lotus = await scripture(services, '法华经', '品', lotusTitles);
  await records.setDailyQuantity(at(chant, '2026-11-01'), 1);
  await records.setDailyQuantity(at(chant, '2026-11-03'), 1);
  await freeDays.replaceFreeChapterDay({ scriptureId: lotus.id, date: '2026-11-03', expected: null }, [{ chapterId: lotus.chapters[0], repeatCount: 1 }]);
  await freeDays.replaceFreeChapterDay({ scriptureId: lotus.id, date: '2026-11-04', expected: null }, [{ chapterId: lotus.chapters[0], repeatCount: 1 }]);
  await freeDays.replaceFreeChapterDay({ scriptureId: lotus.id, date: '2026-11-02', expected: null }, [{ chapterId: lotus.chapters[0], repeatCount: 1 }]);
  assert.deepEqual(await days.recordedDates('2026-11-02', D), ['2026-11-02', '2026-11-03', '2026-11-04']);
  assert.deepEqual(await days.recordedDates('2026-11-01', '2026-11-01'), ['2026-11-01']);
  assert.deepEqual(await days.recordedDates('2026-10-01', '2026-10-31'), []);
  await assert.rejects(days.recordedDates(D, '2026-11-01'), violation('INVALID_RANGE'));
  await assert.rejects(days.recordedDates('2026-02-30', D), violation('INVALID_DATE'));
});

test('a task archived from a later day is not marked archived yet', async () => {
  const services = await openServices();
  const id = await create(services, countDef());
  await services.tasks.archiveTask(id, '2026-11-10');
  const [task] = (await services.days.dayView(D)).tasks;
  assert.equal(task.archived, false);
});

test('a day names the scripture of sequential and fixed-chapter tasks', async () => {
  const services = await openServices();
  const { days } = services;
  const lotus = await scripture(services, '法华经', '品', lotusTitles);
  const reading = await create(services, countDef({ kind: 'SEQUENTIAL', name: '法华经', unit: null, scriptureId: lotus.id }));
  const fixed = await create(services, countDef({ name: '譬喻品', unit: '遍', scriptureId: lotus.id, fixedChapterId: lotus.chapters[2] }));
  const chant = await create(services, countDef());
  const byId = new Map((await days.dayView(D)).tasks.map(task => [task.taskId, task]));
  assert.deepEqual([byId.get(reading).scriptureId, byId.get(reading).fixedChapter], [lotus.id, null]);
  assert.deepEqual([byId.get(fixed).scriptureId, byId.get(fixed).fixedChapter],
    [lotus.id, { scriptureTitle: '法华经', segmentUnit: '品', ordinal: 3, title: '譬喻品' }]);
  assert.deepEqual([byId.get(chant).scriptureId, byId.get(chant).fixedChapter], [null, null]);
});

test('the desktop card computes the same day from a connection that can only read', async () => {
  const services = await openServices();
  const chant = await create(services, countDef(), '2026-11-01', goal(500));
  await services.records.setDailyQuantity(at(chant), 300);
  const { DayQueryService } = await import('../entry/src/main/ets/application/DayQueryService.ts');
  const { practiceToday } = await import('../entry/src/main/ets/application/SettingsService.ts');
  // 只有 query 与 read，没有 run、update、transaction：卡片的只读连接就是这样。
  const readOnly = { query: services.db.query, read: services.db.read };
  const card = new DayQueryService(readOnly, { today: () => practiceToday(readOnly, services.clock) }, services.lunar);
  assert.deepEqual(await card.dayView(D), await services.days.dayView(D));
  assert.equal(await practiceToday(readOnly, services.clock), await services.settings.today());
});

test('dayView marks off-plan schedule and paused tasks and excludes them from summary denominator', async () => {
  const s = await openServices({ year: 2026, month: 11, day: 5, hour: 10 }); // 2026-11-05 is Thursday (4)
  const daily = await s.tasks.createTask({
    definition: { kind: 'COUNT', name: '每天念佛', unit: '声', scriptureId: null, fixedChapterId: null,
      baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null },
    activeFrom: '2026-11-01', goal: { dailyTarget: 100, subtasks: [] }, newScripture: null,
  });
  const weekend = await s.tasks.createTask({
    definition: { kind: 'COUNT', name: '周末功课', unit: '遍', scriptureId: null, fixedChapterId: null,
      baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null },
    activeFrom: '2026-11-01', goal: { dailyTarget: 10, subtasks: [] },
    schedule: { kind: 'WEEKLY', weekdays: [6, 7] }, newScripture: null,
  });
  const paused = await s.tasks.createTask({
    definition: { kind: 'COUNT', name: '暂停功课', unit: '遍', scriptureId: null, fixedChapterId: null,
      baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null },
    activeFrom: '2026-11-01', goal: { dailyTarget: 7, subtasks: [] }, newScripture: null,
  });
  await s.tasks.pauseTask(paused, '2026-11-05', '2026-11-08');
  await s.records.setDailyQuantity({ taskId: daily, date: '2026-11-05', expected: null }, 100);
  await s.records.setDailyQuantity({ taskId: weekend, date: '2026-11-05', expected: null }, 5);

  const view = await s.days.dayView('2026-11-05');
  assert.deepEqual(view.summary, { recorded: 1, total: 1, reached: 1, targeted: 1 });
  assert.deepEqual(view.tasks.map(t => [t.name, t.planned, t.offPlanReason]), [
    ['每天念佛', true, null],
    ['周末功课', false, 'SCHEDULE'],
    ['暂停功课', false, 'PAUSED'],
  ]);
});
