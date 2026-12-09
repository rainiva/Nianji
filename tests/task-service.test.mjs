import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultChapterTitles } from '../entry/src/main/ets/domain/Scripture.ts';
import * as TaskRules from '../entry/src/main/ets/domain/TaskRules.ts';
import { TaskService } from '../entry/src/main/ets/application/TaskService.ts';
import { failingAt, openServices } from './support/fixture.mjs';

const violation = code => error => error.code === code;

test('task creation rejects a daily target above the limit and accepts the limit', async () => {
  const { tasks } = await openServices();
  await assert.rejects(tasks.createTask(newTask(countDef(), { goal: goal(1000001) })), violation('INVALID_GOAL'));
  const id = await tasks.createTask(newTask(countDef(), { goal: goal(1000000) }));
  assert.equal((await tasks.getTask(id)).goals[0].dailyTarget, 1000000);
});
const countDef = (changes = {}) => ({
  kind: 'COUNT', name: '念佛', unit: '声', scriptureId: null, fixedChapterId: null,
  baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null, ...changes,
});
const sequentialDef = (changes = {}) => countDef({ kind: 'SEQUENTIAL', name: '法华经', unit: null, ...changes });
const scriptureSpec = (count, title = '法华经') => ({ title, segmentUnit: '品', chapterTitles: defaultChapterTitles(count, '品') });
const goal = (dailyTarget, subtasks = []) => ({ dailyTarget, subtasks });
const newTask = (definition, changes = {}) => ({ definition, activeFrom: '2026-11-05', goal: goal(null), newScripture: null, ...changes });
const tableCount = async (db, table) => (await db.query(`SELECT COUNT(*) AS n FROM ${table}`))[0].n;
const targets = view => view.goals.map(version => [version.effectiveFrom, version.dailyTarget]);
const morningEvening = goal(500, [{ key: null, name: '早课', target: 200 }, { key: null, name: '晚课', target: 300 }]);

test('a count task is created with its first goal version on the start date', async () => {
  const { tasks } = await openServices();
  const id = await tasks.createTask(newTask(
    countDef({ name: ' 念佛 ', longGoal: 1000000, baselineQuantity: 30000 }), { activeFrom: '2026-11-01', goal: morningEvening }));
  const view = await tasks.getTask(id);
  assert.deepEqual(view.task.definition, countDef({ longGoal: 1000000, baselineQuantity: 30000 }));
  assert.equal(view.task.activeFrom, '2026-11-01');
  assert.equal(view.task.archivedFrom, null);
  assert.deepEqual(targets(view), [['2026-11-01', 500]]);
  const keys = view.goals[0].subtasks.map(subtask => subtask.key);
  assert.equal(new Set(keys).size, 2);
  assert.ok(keys.every(key => key.length > 0));
  assert.deepEqual(view.goals[0].subtasks.map(subtask => [subtask.name, subtask.target]), [['早课', 200], ['晚课', 300]]);
  assert.equal(view.recordCount, 0);
});

test('a sequential task can create its scripture in the same transaction', async () => {
  const { scriptures, tasks } = await openServices();
  const id = await tasks.createTask(newTask(sequentialDef({ baselineBooks: 5, baselineProgress: 3 }), { newScripture: scriptureSpec(8) }));
  const listed = await scriptures.listScriptures();
  assert.equal(listed.length, 1);
  assert.equal((await tasks.getTask(id)).task.definition.scriptureId, listed[0].scripture.id);
  assert.equal(listed[0].scripture.chapters.length, 8);
  assert.equal(listed[0].locked, true);
});

test('a failed task creation leaves no new scripture behind', async () => {
  const { db, tasks } = await openServices();
  await assert.rejects(
    tasks.createTask(newTask(sequentialDef({ baselineProgress: 8 }), { newScripture: scriptureSpec(8) })),
    violation('BASELINE_PROGRESS_OUT_OF_RANGE'));
  await assert.rejects(tasks.createTask(newTask(countDef(), { newScripture: scriptureSpec(8) })), violation('NEW_SCRIPTURE_NOT_ALLOWED'));
  assert.equal(await tableCount(db, 'scripture'), 0);
  assert.equal(await tableCount(db, 'scripture_chapter'), 0);
  assert.equal(await tableCount(db, 'task'), 0);
});

test('a fixed-chapter task must use a chapter of its scripture', async () => {
  const { scriptures, tasks } = await openServices();
  const lotus = await scriptures.createScripture(scriptureSpec(8));
  const diamond = await scriptures.createScripture(scriptureSpec(2, '金刚经'));
  const chapter3 = (await scriptures.getScripture(lotus)).scripture.chapters[2].id;
  const foreign = (await scriptures.getScripture(diamond)).scripture.chapters[0].id;
  const fixed = chapterId => countDef({ name: '普门品', unit: '次', scriptureId: lotus, fixedChapterId: chapterId });
  await assert.rejects(tasks.createTask(newTask(fixed(foreign))), violation('CHAPTER_NOT_FOUND'));
  await assert.rejects(
    tasks.createTask(newTask(countDef({ scriptureId: 'missing', fixedChapterId: chapter3 }))), violation('SCRIPTURE_NOT_FOUND'));
  const id = await tasks.createTask(newTask(fixed(chapter3), { goal: goal(1) }));
  assert.equal((await tasks.getTask(id)).task.definition.fixedChapterId, chapter3);
});

test('future start dates and invalid goals are refused', async () => {
  const { db, tasks } = await openServices();
  await assert.rejects(tasks.createTask(newTask(countDef(), { activeFrom: '2026-11-06' })), violation('FUTURE_DATE'));
  await assert.rejects(
    tasks.createTask(newTask(countDef(), { goal: goal(500, [{ key: null, name: '早课', target: 200 }]) })), violation('INVALID_GOAL'));
  await assert.rejects(tasks.createTask(newTask(countDef({ unit: ' ' }))), violation('EMPTY_UNIT'));
  assert.equal(await tableCount(db, 'task'), 0);
});

test('a scripture used by a task keeps its structure', async () => {
  const { scriptures, tasks } = await openServices();
  const lotus = await scriptures.createScripture(scriptureSpec(8));
  await tasks.createTask(newTask(sequentialDef({ scriptureId: lotus })));
  await assert.rejects(scriptures.updateScripture(lotus, scriptureSpec(7)), violation('SCRIPTURE_LOCKED'));
  await scriptures.updateScripture(lotus, scriptureSpec(8, '妙法莲华经'));
  assert.equal((await scriptures.getScripture(lotus)).scripture.title, '妙法莲华经');
});

test('task details are edited under the same rules as creation', async () => {
  const { scriptures, tasks } = await openServices();
  const count = await tasks.createTask(newTask(countDef()));
  await tasks.updateDetails(count, { name: '阿弥陀佛', unit: '遍', longGoal: 100000, baselineQuantity: 5000 });
  assert.deepEqual((await tasks.getTask(count)).task.definition,
    countDef({ name: '阿弥陀佛', unit: '遍', longGoal: 100000, baselineQuantity: 5000 }));
  await assert.rejects(
    tasks.updateDetails(count, { name: ' ', unit: '遍', longGoal: null, baselineQuantity: 0 }), violation('EMPTY_NAME'));
  const lotus = await scriptures.createScripture(scriptureSpec(8));
  const reading = await tasks.createTask(newTask(sequentialDef({ scriptureId: lotus })));
  await assert.rejects(
    tasks.updateDetails(reading, { name: '法华经', unit: '品', longGoal: 3, baselineQuantity: 0 }), violation('FIELD_NOT_ALLOWED'));
  await tasks.updateDetails(reading, { name: '法华经', unit: null, longGoal: 3, baselineQuantity: 0 });
  assert.equal((await tasks.getTask(reading)).task.definition.longGoal, 3);
});

const history = async (db, taskId) => db.query(
  'SELECT long_goal, replaced_on FROM task_long_goal_history WHERE task_id = ? ORDER BY rowid', [taskId]);

test('a replaced long-term goal is kept in its history with the day it was replaced', async () => {
  const { db, tasks } = await openServices();
  const id = await tasks.createTask(newTask(countDef({ longGoal: 10000 })));
  await tasks.updateDetails(id, { name: '念佛', unit: '声', longGoal: 100000, baselineQuantity: 0 });
  await tasks.editTask(id, { details: { name: '念佛', unit: '声', longGoal: null, baselineQuantity: 0 }, activeFrom: null, goal: null });
  assert.deepEqual(await history(db, id), [{ long_goal: 10000, replaced_on: '2026-11-05' }, { long_goal: 100000, replaced_on: '2026-11-05' }]);
  assert.equal((await tasks.getTask(id)).task.definition.longGoal, null);
});

test('edits that keep the long-term goal, set a first goal or are refused write no history', async () => {
  const { db, tasks } = await openServices();
  const id = await tasks.createTask(newTask(countDef()));
  await tasks.updateDetails(id, { name: '念佛', unit: '声', longGoal: 50000, baselineQuantity: 0 });
  await tasks.updateDetails(id, { name: '阿弥陀佛', unit: '遍', longGoal: 50000, baselineQuantity: 10 });
  await assert.rejects(
    tasks.updateDetails(id, { name: ' ', unit: '遍', longGoal: 80000, baselineQuantity: 0 }), violation('EMPTY_NAME'));
  assert.deepEqual(await history(db, id), []);
  assert.equal((await tasks.getTask(id)).task.definition.longGoal, 50000);
});

test('a long-term goal replaced inside a refused edit leaves no history', async () => {
  const { db, tasks, records } = await openServices();
  const id = await tasks.createTask(newTask(countDef({ longGoal: 10000 }), { activeFrom: '2026-11-01', goal: morningEvening }));
  const [morning, evening] = (await tasks.getTask(id)).goals[0].subtasks;
  await records.replaceDailySubtasks({ taskId: id, date: '2026-11-05', expected: null },
    [{ key: morning.key, quantity: 200 }, { key: evening.key, quantity: 300 }]);
  await assert.rejects(tasks.editTask(id, {
    details: { name: '念佛', unit: '声', longGoal: 20000, baselineQuantity: 0 }, activeFrom: null,
    goal: { goal: goal(300), start: 'TODAY' },
  }), violation('RECORDS_INCOMPATIBLE'));
  assert.deepEqual(await history(db, id), []);
});

test('tasks are listed in the order the user arranged', async () => {
  const { tasks } = await openServices();
  const a = await tasks.createTask(newTask(countDef({ name: '甲' })));
  const b = await tasks.createTask(newTask(countDef({ name: '乙' })));
  const c = await tasks.createTask(newTask(countDef({ name: '丙' })));
  const order = async () => (await tasks.listTasks()).map(task => task.id);
  assert.deepEqual(await order(), [a, b, c]);
  await tasks.reorderTasks([c, a, b]);
  assert.deepEqual(await order(), [c, a, b]);
  await assert.rejects(tasks.reorderTasks([c, a]), violation('TASK_LIST_CHANGED'));
  await assert.rejects(tasks.reorderTasks([c, a, a]), violation('TASK_LIST_CHANGED'));
  assert.deepEqual(await order(), [c, a, b]);
});

test('unknown tasks are reported', async () => {
  const { tasks } = await openServices();
  await assert.rejects(tasks.getTask('missing'), violation('TASK_NOT_FOUND'));
  await assert.rejects(
    tasks.updateDetails('missing', { name: '念佛', unit: '声', longGoal: null, baselineQuantity: 0 }), violation('TASK_NOT_FOUND'));
});

test('a goal change starts tomorrow by default and leaves earlier days alone', async () => {
  const { tasks } = await openServices();
  const id = await tasks.createTask(newTask(countDef(), { activeFrom: '2026-11-01', goal: goal(500) }));
  await tasks.changeGoal(id, goal(800), 'TOMORROW');
  assert.deepEqual(targets(await tasks.getTask(id)), [['2026-11-01', 500], ['2026-11-06', 800]]);
});

test('the latest goal change wins', async () => {
  const { tasks } = await openServices();
  const id = await tasks.createTask(newTask(countDef(), { activeFrom: '2026-11-01', goal: goal(500) }));
  await tasks.changeGoal(id, goal(800), 'TOMORROW');
  await tasks.changeGoal(id, goal(900), 'TOMORROW');
  assert.deepEqual(targets(await tasks.getTask(id)), [['2026-11-01', 500], ['2026-11-06', 900]]);
  await tasks.changeGoal(id, goal(700), 'TODAY');
  assert.deepEqual(targets(await tasks.getTask(id)), [['2026-11-01', 500], ['2026-11-05', 700]]);
});

test('a goal starting on the start date replaces the first version', async () => {
  const { tasks } = await openServices();
  const id = await tasks.createTask(newTask(countDef(), { goal: goal(500) }));
  await tasks.changeGoal(id, goal(600), 'TODAY');
  assert.deepEqual(targets(await tasks.getTask(id)), [['2026-11-05', 600]]);
});

test('subtask keys stay stable across goal versions', async () => {
  const { tasks } = await openServices();
  const id = await tasks.createTask(newTask(countDef(), { activeFrom: '2026-11-01', goal: morningEvening }));
  const [morning, evening] = (await tasks.getTask(id)).goals[0].subtasks;
  await tasks.changeGoal(id, goal(600, [
    { ...morning, target: 250 }, { ...evening, target: 250 }, { key: null, name: '午课', target: 100 },
  ]), 'TOMORROW');
  const next = (await tasks.getTask(id)).goals[1].subtasks;
  assert.deepEqual(next.slice(0, 2).map(subtask => [subtask.key, subtask.target]), [[morning.key, 250], [evening.key, 250]]);
  assert.ok(![morning.key, evening.key].includes(next[2].key));
});

test("a goal starting today must fit today's subtask record", async () => {
  const { db, records, tasks } = await openServices();
  const id = await tasks.createTask(newTask(countDef(), { activeFrom: '2026-11-01', goal: morningEvening }));
  const [morning, evening] = (await tasks.getTask(id)).goals[0].subtasks;
  await records.replaceDailySubtasks({ taskId: id, date: '2026-11-05', expected: null }, [{ key: morning.key, quantity: 200 }]);
  await assert.rejects(tasks.changeGoal(id, goal(500), 'TODAY'), violation('RECORDS_INCOMPATIBLE'));
  assert.deepEqual(targets(await tasks.getTask(id)), [['2026-11-01', 500]]);
  await tasks.changeGoal(id, goal(600, [{ ...morning, target: 300 }, { ...evening, target: 300 }]), 'TODAY');
  await tasks.changeGoal(id, goal(500), 'TOMORROW');
  assert.deepEqual(targets(await tasks.getTask(id)), [['2026-11-01', 500], ['2026-11-05', 600], ['2026-11-06', 500]]);
});

test('after the day start moves later, a record on the new "tomorrow" still blocks an incompatible goal', async () => {
  const { db, clock, records, settings, tasks } = await openServices();
  clock.local = { year: 2026, month: 11, day: 6, hour: 4 };
  const id = await tasks.createTask(newTask(countDef(), { activeFrom: '2026-11-01', goal: morningEvening }));
  const [morning] = (await tasks.getTask(id)).goals[0].subtasks;
  await records.replaceDailySubtasks({ taskId: id, date: '2026-11-06', expected: null }, [{ key: morning.key, quantity: 200 }]);
  await settings.setDayStartHour(5);
  assert.equal(await settings.today(), '2026-11-05');
  await assert.rejects(tasks.changeGoal(id, goal(500), 'TOMORROW'), violation('RECORDS_INCOMPATIBLE'));
  await assert.rejects(tasks.changeGoal(id, goal(500), 'TODAY'), violation('RECORDS_INCOMPATIBLE'));
  assert.deepEqual(targets(await tasks.getTask(id)), [['2026-11-01', 500]]);
  assert.deepEqual(await db.query('SELECT subtask_key, actual_quantity FROM daily_subtask_detail'),
    [{ subtask_key: morning.key, actual_quantity: 200 }]);
});

test('sequential tasks cannot get subtasks', async () => {
  const { scriptures, tasks } = await openServices();
  const lotus = await scriptures.createScripture(scriptureSpec(8));
  const id = await tasks.createTask(newTask(sequentialDef({ scriptureId: lotus }), { goal: goal(2) }));
  await assert.rejects(
    tasks.changeGoal(id, goal(2, [{ key: null, name: '上午', target: 2 }]), 'TOMORROW'), violation('INVALID_GOAL'));
});

test('the start date can move earlier for back-filling and the first goal moves with it', async () => {
  const { tasks } = await openServices();
  const id = await tasks.createTask(newTask(countDef(), { goal: goal(500) }));
  await tasks.changeActiveFrom(id, '2026-10-20');
  const view = await tasks.getTask(id);
  assert.equal(view.task.activeFrom, '2026-10-20');
  assert.deepEqual(targets(view), [['2026-10-20', 500]]);
});

test('moving the start date later keeps the goal that applies on the new start', async () => {
  const { clock, tasks } = await openServices();
  const id = await tasks.createTask(newTask(countDef(), { activeFrom: '2026-10-01', goal: goal(300) }));
  clock.local = { year: 2026, month: 11, day: 3, hour: 10 };
  await tasks.changeGoal(id, goal(500), 'TODAY');
  clock.local = { year: 2026, month: 11, day: 5, hour: 10 };
  await tasks.changeActiveFrom(id, '2026-11-04');
  assert.deepEqual(targets(await tasks.getTask(id)), [['2026-11-04', 500]]);
  await tasks.changeActiveFrom(id, '2026-10-01');
  assert.deepEqual(targets(await tasks.getTask(id)), [['2026-10-01', 500]]);
});

test('the start date cannot pass the first record or today', async () => {
  const { db, records, tasks } = await openServices();
  const id = await tasks.createTask(newTask(countDef(), { activeFrom: '2026-11-01', goal: goal(500) }));
  await records.setDailyQuantity({ taskId: id, date: '2026-11-02', expected: null }, 1);
  await assert.rejects(tasks.changeActiveFrom(id, '2026-11-03'), violation('RECORDS_BEFORE_ACTIVE'));
  await assert.rejects(tasks.changeActiveFrom(id, '2026-11-06'), violation('FUTURE_DATE'));
  await tasks.changeActiveFrom(id, '2026-11-02');
  const view = await tasks.getTask(id);
  assert.equal(view.task.activeFrom, '2026-11-02');
  assert.deepEqual(targets(view), [['2026-11-02', 500]]);
});

test('archiving needs a date after the last record and can be undone', async () => {
  const { db, records, tasks } = await openServices();
  const id = await tasks.createTask(newTask(countDef(), { activeFrom: '2026-11-01' }));
  await records.setDailyQuantity({ taskId: id, date: '2026-11-04', expected: null }, 1);
  await assert.rejects(tasks.archiveTask(id, '2026-11-04'), violation('RECORDS_AFTER_ARCHIVE'));
  await tasks.archiveTask(id, '2026-11-05');
  assert.equal((await tasks.getTask(id)).task.archivedFrom, '2026-11-05');
  await tasks.unarchiveTask(id);
  assert.equal((await tasks.getTask(id)).task.archivedFrom, null);
});

test('tasks without records can be deleted, together with their goal versions', async () => {
  const { db, records, tasks } = await openServices();
  const unused = await tasks.createTask(newTask(countDef({ longGoal: 1000 }), { activeFrom: '2026-11-01', goal: goal(500) }));
  await tasks.changeGoal(unused, goal(800), 'TOMORROW');
  await tasks.updateDetails(unused, { name: '念佛', unit: '声', longGoal: 2000, baselineQuantity: 0 });
  const used = await tasks.createTask(newTask(countDef({ name: '大悲咒' })));
  await records.setDailyQuantity({ taskId: used, date: '2026-11-05', expected: null }, 1);
  await tasks.deleteTask(unused);
  await assert.rejects(tasks.getTask(unused), violation('TASK_NOT_FOUND'));
  assert.deepEqual(await db.query('SELECT COUNT(*) AS n FROM task_goal_version WHERE task_id = ?', [unused]), [{ n: 0 }]);
  assert.deepEqual(await db.query('SELECT COUNT(*) AS n FROM task_long_goal_history WHERE task_id = ?', [unused]), [{ n: 0 }]);
  await assert.rejects(tasks.deleteTask(used), violation('HAS_RECORDS'));
  assert.equal((await tasks.getTask(used)).recordCount, 1);
});

const rowsOf = async (db, taskId) => ({
  records: (await db.query('SELECT COUNT(*) AS n FROM daily_record WHERE task_id = ?', [taskId]))[0].n,
  details: (await db.query(
    'SELECT COUNT(*) AS n FROM daily_subtask_detail WHERE record_id IN (SELECT id FROM daily_record WHERE task_id = ?)', [taskId]))[0].n,
  goals: (await db.query('SELECT COUNT(*) AS n FROM task_goal_version WHERE task_id = ?', [taskId]))[0].n,
  history: (await db.query('SELECT COUNT(*) AS n FROM task_long_goal_history WHERE task_id = ?', [taskId]))[0].n,
  task: (await db.query('SELECT COUNT(*) AS n FROM task WHERE id = ?', [taskId]))[0].n,
});

// 今天是 2026-11-05（fixture 默认）。分项日课记在 11-03、11-04，从 11-05 起归档；顺序通读记在 11-03，从 11-04 起归档。
async function archivedWithRecords(s) {
  const subtask = await s.tasks.createTask(newTask(countDef({ name: '早晚课', longGoal: 1000 }), { activeFrom: '2026-11-01', goal: morningEvening }));
  const [morning, evening] = (await s.tasks.getTask(subtask)).goals[0].subtasks;
  await s.records.replaceDailySubtasks({ taskId: subtask, date: '2026-11-03', expected: null },
    [{ key: morning.key, quantity: 200 }, { key: evening.key, quantity: 300 }]);
  await s.records.setDailyQuantity({ taskId: subtask, date: '2026-11-04', expected: null }, 500);
  await s.tasks.updateDetails(subtask, { name: '早晚课', unit: '声', longGoal: 2000, baselineQuantity: 0 });
  await s.tasks.archiveTask(subtask, '2026-11-05');
  const scriptureId = await s.scriptures.createScripture(scriptureSpec(5));
  const sequence = await s.tasks.createTask(newTask(sequentialDef({ scriptureId }), { activeFrom: '2026-11-01' }));
  await s.sequences.confirmEdit(await s.sequences.previewDay(sequence, '2026-11-03', 2), false);
  await s.tasks.archiveTask(sequence, '2026-11-04');
  return { subtask, sequence };
}

test('an archived task is deleted together with all its records, details, goals and goal history', async () => {
  const s = await openServices();
  const { subtask, sequence } = await archivedWithRecords(s);
  const other = await s.tasks.createTask(newTask(countDef({ name: '大悲咒' })));
  await s.records.setDailyQuantity({ taskId: other, date: '2026-11-05', expected: null }, 7);
  const otherBefore = await rowsOf(s.db, other);
  assert.deepEqual(await rowsOf(s.db, subtask), { records: 2, details: 2, goals: 1, history: 1, task: 1 });
  assert.equal((await rowsOf(s.db, sequence)).records, 1);
  await s.tasks.deleteTask(subtask);
  await s.tasks.deleteTask(sequence);
  assert.deepEqual(await rowsOf(s.db, subtask), { records: 0, details: 0, goals: 0, history: 0, task: 0 });
  assert.deepEqual(await rowsOf(s.db, sequence), { records: 0, details: 0, goals: 0, history: 0, task: 0 });
  assert.deepEqual(await rowsOf(s.db, other), otherBefore);
});

test('a task with records cannot be deleted before its archive takes effect', async () => {
  const s = await openServices();
  const active = await s.tasks.createTask(newTask(countDef({ name: '大悲咒' })));
  await s.records.setDailyQuantity({ taskId: active, date: '2026-11-05', expected: null }, 1);
  await assert.rejects(s.tasks.deleteTask(active), violation('HAS_RECORDS'));
  // 今天有记录时归档日只能是明天：只是安排了归档，仍不能删。
  await s.tasks.archiveTask(active, '2026-11-06');
  await assert.rejects(s.tasks.deleteTask(active), violation('HAS_RECORDS'));
  assert.deepEqual(await rowsOf(s.db, active), { records: 1, details: 0, goals: 1, history: 0, task: 1 });
});

test('a failed deletion of an archived task leaves every row in place', async () => {
  const s = await openServices();
  const { subtask } = await archivedWithRecords(s);
  const before = await rowsOf(s.db, subtask);
  const broken = new TaskService(failingAt(s.db, 'DELETE FROM task WHERE', 1), s.ids, s.clock, s.settings);
  await assert.rejects(broken.deleteTask(subtask), /INJECTED/);
  assert.deepEqual(await rowsOf(s.db, subtask), before);
});

test('changing the day start moves no existing records', async () => {
  const { db, clock, records, settings, tasks } = await openServices();
  clock.local = { year: 2026, month: 11, day: 6, hour: 4 };
  const id = await tasks.createTask(newTask(countDef(), { activeFrom: '2026-11-01' }));
  assert.equal(await settings.today(), '2026-11-06');
  await records.setDailyQuantity({ taskId: id, date: '2026-11-06', expected: null }, 1);
  await settings.setDayStartHour(5);
  assert.equal(await settings.today(), '2026-11-05');
  assert.deepEqual(await db.query('SELECT local_date FROM daily_record WHERE task_id = ?', [id]), [{ local_date: '2026-11-06' }]);
});

test('a task view carries its last record date', async () => {
  const { tasks, records } = await openServices();
  const id = await tasks.createTask(newTask(countDef(), { activeFrom: '2026-11-01' }));
  assert.equal((await tasks.getTask(id)).lastRecordDate, null);
  await records.setDailyQuantity({ taskId: id, date: '2026-11-03', expected: null }, 100);
  assert.equal((await tasks.getTask(id)).lastRecordDate, '2026-11-03');
});

test('the default archive date is accepted with no records, today records and a later day start', async () => {
  for (const scenario of ['empty', 'today-record', 'later-day-start', 'later-day-start-record']) {
    const { tasks, records, settings } = await openServices({ year: 2026, month: 11, day: 5, hour: 4 });
    const id = await tasks.createTask(newTask(countDef()));
    if (scenario === 'today-record' || scenario === 'later-day-start-record') {
      await records.setDailyQuantity({ taskId: id, date: '2026-11-05', expected: null }, 100);
    }
    if (scenario.startsWith('later-day-start')) await settings.setDayStartHour(6);
    const today = await settings.today();
    assert.equal(today, scenario.startsWith('later-day-start') ? '2026-11-04' : '2026-11-05');
    const view = await tasks.getTask(id);
    const date = TaskRules.defaultArchiveDate(view.lastRecordDate, today, view.task.activeFrom);
    assert.equal(date, scenario.endsWith('record') ? '2026-11-06' : '2026-11-05');
    await tasks.archiveTask(id, date);
    assert.equal((await tasks.getTask(id)).task.archivedFrom, date);
  }
});

test('an edit saves details, start date and goal together', async () => {
  const { tasks } = await openServices();
  const id = await tasks.createTask(newTask(countDef(), { activeFrom: '2026-11-03', goal: goal(500) }));
  await tasks.editTask(id, {
    details: { name: '念佛号', unit: '声', longGoal: 1000000, baselineQuantity: 3000 },
    activeFrom: '2026-11-01',
    goal: { goal: goal(800), start: 'TOMORROW' },
  });
  const view = await tasks.getTask(id);
  assert.deepEqual([view.task.definition.name, view.task.definition.longGoal, view.task.definition.baselineQuantity],
    ['念佛号', 1000000, 3000]);
  assert.equal(view.task.activeFrom, '2026-11-01');
  assert.deepEqual(targets(view), [['2026-11-01', 500], ['2026-11-06', 800]]);
});

test('a refused goal change leaves the whole edit unsaved', async () => {
  const { tasks, records } = await openServices();
  const id = await tasks.createTask(newTask(countDef(), { activeFrom: '2026-11-01', goal: morningEvening }));
  const [morning, evening] = (await tasks.getTask(id)).goals[0].subtasks;
  await records.replaceDailySubtasks({ taskId: id, date: '2026-11-05', expected: null },
    [{ key: morning.key, quantity: 200 }, { key: evening.key, quantity: 300 }]);
  const before = await tasks.getTask(id);
  await assert.rejects(tasks.editTask(id, {
    details: { name: '新名字', unit: '声', longGoal: null, baselineQuantity: 0 },
    activeFrom: '2026-10-25',
    goal: { goal: goal(300), start: 'TODAY' },
  }), violation('RECORDS_INCOMPATIBLE'));
  const after = await tasks.getTask(id);
  assert.deepEqual([after.task, after.goals], [before.task, before.goals]);
});

test('an edit without goal or start date changes only the details', async () => {
  const { tasks } = await openServices();
  const id = await tasks.createTask(newTask(countDef(), { activeFrom: '2026-11-02', goal: goal(500) }));
  await tasks.editTask(id, {
    details: { name: '念佛', unit: '遍', longGoal: null, baselineQuantity: 0 }, activeFrom: null, goal: null,
  });
  const view = await tasks.getTask(id);
  assert.deepEqual([view.task.definition.unit, view.task.activeFrom, targets(view)],
    ['遍', '2026-11-02', [['2026-11-02', 500]]]);
});

test('tasks support versioned schedules on create, edit, changeSchedule and activeFrom rebase', async () => {
  const { clock, tasks } = await openServices();
  const id = await tasks.createTask(newTask(countDef(), {
    activeFrom: '2026-11-01',
    schedule: { kind: 'WEEKLY', weekdays: [6, 7] },
  }));
  let view = await tasks.getTask(id);
  assert.deepEqual(view.currentSchedule, { kind: 'WEEKLY', weekdays: [6, 7] });
  assert.equal(view.pendingSchedule, null);

  // 明天起改为十斋日（today = 2026-11-05 -> effectiveFrom = 2026-11-06）
  await tasks.changeSchedule(id, { kind: 'LUNAR_TEN_FAST' }, 'TOMORROW');
  view = await tasks.getTask(id);
  assert.deepEqual(view.currentSchedule, { kind: 'WEEKLY', weekdays: [6, 7] });
  assert.deepEqual(view.pendingSchedule, { effectiveFrom: '2026-11-06', spec: { kind: 'LUNAR_TEN_FAST' } });

  // 今天起改周期会覆盖今天并删掉更晚的待生效版本
  await tasks.editTask(id, {
    details: { name: '念佛', unit: '声', longGoal: null, baselineQuantity: 0 },
    activeFrom: null,
    goal: null,
    schedule: { spec: { kind: 'LUNAR_FIRST_FIFTEENTH' }, start: 'TODAY' },
  });
  view = await tasks.getTask(id);
  assert.deepEqual(view.currentSchedule, { kind: 'LUNAR_FIRST_FIFTEENTH' });
  assert.equal(view.pendingSchedule, null);
  assert.deepEqual(view.schedules.map(s => s.effectiveFrom), ['2026-11-01', '2026-11-05']);

  // 推后开始日期到 2026-11-05 删掉 11-01；再提前到 2026-10-20 移首版
  await tasks.changeActiveFrom(id, '2026-11-05');
  assert.deepEqual((await tasks.getTask(id)).schedules.map(s => s.effectiveFrom), ['2026-11-05']);
  await tasks.changeActiveFrom(id, '2026-10-20');
  assert.deepEqual((await tasks.getTask(id)).schedules.map(s => s.effectiveFrom), ['2026-10-20']);

  // 默认每天创建的任务后改周期，再提前开始日期不得把未来周期回溯到旧历史
  const legacyId = await tasks.createTask(newTask(countDef({ name: '大悲咒' }), { activeFrom: '2026-11-01' }));
  await tasks.changeSchedule(legacyId, { kind: 'LUNAR_TEN_FAST' }, 'TOMORROW');
  await tasks.changeActiveFrom(legacyId, '2026-10-15');
  const legacyView = await tasks.getTask(legacyId);
  assert.deepEqual(legacyView.currentSchedule, { kind: 'EVERY_DAY' });
  assert.deepEqual(legacyView.pendingSchedule, { effectiveFrom: '2026-11-06', spec: { kind: 'LUNAR_TEN_FAST' } });

  // 已生效归档日课拒绝改周期
  clock.local = { year: 2026, month: 11, day: 5, hour: 10 };
  await tasks.archiveTask(legacyId, '2026-11-05');
  await assert.rejects(tasks.changeSchedule(legacyId, { kind: 'EVERY_DAY' }, 'TODAY'), violation('TASK_ARCHIVED'));
});

test('pause lifecycle handles today/future start, same-day resume deletion, past-start truncation, adjacent re-pause and archive/delete', async () => {
  const { db, clock, tasks } = await openServices();
  const id = await tasks.createTask(newTask(countDef(), { activeFrom: '2026-11-01' }));

  // 拒绝过去开始日与非法区间
  await assert.rejects(tasks.pauseTask(id, '2026-11-04', null), violation('PAST_PAUSE_START'));
  await assert.rejects(tasks.pauseTask(id, '2026-11-05', '2026-11-05'), violation('INVALID_PAUSE_RANGE'));

  // 今天起暂停并在今天立即恢复：直接删行，绝不触发 resume_date > start_date CHECK 失败
  await tasks.pauseTask(id, '2026-11-05', '2026-11-10');
  assert.deepEqual((await tasks.getTask(id)).activePause, { startDate: '2026-11-05', resumeDate: '2026-11-10' });
  await tasks.resumeTask(id);
  assert.equal((await tasks.getTask(id)).activePause, null);
  assert.deepEqual(await db.query('SELECT COUNT(*) AS n FROM task_pause WHERE task_id = ?', [id]), [{ n: 0 }]);

  // 未来暂停可取消
  await tasks.pauseTask(id, '2026-11-06', null);
  assert.deepEqual((await tasks.getTask(id)).activePause, { startDate: '2026-11-06', resumeDate: null });
  await tasks.cancelPause(id);
  assert.equal((await tasks.getTask(id)).activePause, null);

  // 今天开始手动暂停，次日提前恢复：截断为 2026-11-06 保留历史段，并可于 11-06 再次暂停形成相邻区间
  await tasks.pauseTask(id, '2026-11-05', null);
  clock.local = { year: 2026, month: 11, day: 6, hour: 10 };
  await tasks.resumeTask(id);
  assert.equal((await tasks.getTask(id)).activePause, null);
  await tasks.pauseTask(id, '2026-11-06', '2026-11-09');
  const rows = await db.query('SELECT start_date, resume_date FROM task_pause WHERE task_id = ? ORDER BY start_date', [id]);
  assert.deepEqual(rows, [
    { start_date: '2026-11-05', resume_date: '2026-11-06' },
    { start_date: '2026-11-06', resume_date: '2026-11-09' },
  ]);

  // 归档生效后拒绝暂停与恢复，删除时连同周期与暂停一并清理
  await tasks.changeSchedule(id, { kind: 'WEEKLY', weekdays: [1, 3, 5] }, 'TODAY');
  await tasks.archiveTask(id, '2026-11-06');
  await assert.rejects(tasks.pauseTask(id, '2026-11-06', null), violation('TASK_ARCHIVED'));
  await assert.rejects(tasks.resumeTask(id), violation('TASK_ARCHIVED'));
  await tasks.deleteTask(id);
  assert.deepEqual(await db.query('SELECT COUNT(*) AS n FROM task_schedule_version WHERE task_id = ?', [id]), [{ n: 0 }]);
  assert.deepEqual(await db.query('SELECT COUNT(*) AS n FROM task_pause WHERE task_id = ?', [id]), [{ n: 0 }]);
});
