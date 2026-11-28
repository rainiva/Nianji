import test from 'node:test';
import assert from 'node:assert/strict';
import { DailyRecordService } from '../entry/src/main/ets/application/DailyRecordService.ts';
import { entriesFrom } from '../entry/src/main/ets/application/DailyRecordRepository.ts';
import { defaultChapterTitles } from '../entry/src/main/ets/domain/Scripture.ts';
import { failingAt, openServices } from './support/fixture.mjs';

const D = '2026-11-05';
const violation = code => error => error.code === code;
const stale = violation('STALE_RECORD');
const countDef = (changes = {}) => ({
  kind: 'COUNT', name: '念佛', unit: '声', scriptureId: null, fixedChapterId: null,
  baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null, ...changes,
});
const goal = (dailyTarget, subtasks = []) => ({ dailyTarget, subtasks });
const morningEvening = goal(500, [{ key: null, name: '早课', target: 200 }, { key: null, name: '晚课', target: 300 }]);
const at = (taskId, date, expected = null) => ({ taskId, date, expected });
const recordRows = db => db.query('SELECT local_date, mode, actual_quantity, row_revision FROM daily_record ORDER BY local_date');
const detailRows = db => db.query(
  'SELECT subtask_key, title_snapshot, actual_quantity FROM daily_subtask_detail ORDER BY actual_quantity, subtask_key');

function countTask(services, changes = {}) {
  return services.tasks.createTask({ definition: countDef(), activeFrom: '2026-11-01', goal: goal(500), newScripture: null, ...changes });
}

async function subtaskTask(services) {
  const id = await countTask(services, { goal: morningEvening });
  const [morning, evening] = (await services.tasks.getTask(id)).goals[0].subtasks;
  return { id, morning: morning.key, evening: evening.key };
}

// 当天记录的版本号与内容；行身份由数据库生成，不在断言里比较。
async function saved(records, taskId, date) {
  const view = await records.getDailyRecord(taskId, date);
  return view === null ? null : { revision: view.version.revision, entry: view.entry };
}

const versionOf = async (records, taskId, date) => (await records.getDailyRecord(taskId, date)).version;

test('saving a quantity sets the day total instead of adding to it', async () => {
  const services = await openServices();
  const { records } = services;
  const id = await countTask(services);
  await records.setDailyQuantity(at(id, D), 320);
  assert.deepEqual(await saved(records, id, D), { revision: 1, entry: { mode: 'DIRECT', quantity: 320 } });
  await records.setDailyQuantity(at(id, D, await versionOf(records, id, D)), 500);
  assert.deepEqual(await saved(records, id, D), { revision: 2, entry: { mode: 'DIRECT', quantity: 500 } });
  assert.equal((await recordRows(services.db)).length, 1);
});

test('repeating the same save succeeds and changes nothing', async () => {
  const services = await openServices();
  const id = await countTask(services);
  await services.records.setDailyQuantity(at(id, D), 500);
  await services.records.setDailyQuantity(at(id, D), 500);
  assert.deepEqual(await recordRows(services.db), [{ local_date: D, mode: 'DIRECT', actual_quantity: 500, row_revision: 1 }]);
});

// “按目标记录”之后的撤销带回这一版本删除：只有这一下新建的行才给版本，别处的记录不会被撤掉。
test('a write returns the version of a row it created, and nothing for edits, repeats or clears', async () => {
  const services = await openServices();
  const { records } = services;
  const id = await countTask(services);
  const created = await records.setDailyQuantity(at(id, D), 500);
  assert.deepEqual(created, await versionOf(records, id, D));
  assert.equal(created.revision, 1);
  assert.equal(await records.setDailyQuantity(at(id, D), 500), null);
  assert.equal(await records.setDailyQuantity(at(id, D, created), 700), null);
  assert.deepEqual(await saved(records, id, D), { revision: 2, entry: { mode: 'DIRECT', quantity: 700 } });
  const parts = await subtaskTask(services);
  const split = await records.replaceDailySubtasks(at(parts.id, D), [{ key: parts.morning, quantity: 200 }, { key: parts.evening, quantity: 300 }]);
  assert.deepEqual(split, await versionOf(records, parts.id, D));
  assert.equal(await records.replaceDailySubtasks(at(parts.id, D, split), [{ key: parts.morning, quantity: 0 }, { key: parts.evening, quantity: 0 }]), null);
  assert.equal(await records.getDailyRecord(parts.id, D), null);
});

test('undoing with the created version removes exactly that record, but not one changed since', async () => {
  const services = await openServices();
  const { records } = services;
  const id = await countTask(services);
  const created = await records.setDailyQuantity(at(id, D), 500);
  await records.deleteDailyRecord(at(id, D, created));
  assert.equal(await records.getDailyRecord(id, D), null);
  const again = await records.setDailyQuantity(at(id, D), 500);
  await records.setDailyQuantity(at(id, D, again), 800);
  await assert.rejects(records.deleteDailyRecord(at(id, D, again)), stale);
  assert.deepEqual(await saved(records, id, D), { revision: 2, entry: { mode: 'DIRECT', quantity: 800 } });
});

test('a goal tap on an old screen after the same record was made elsewhere offers nothing to undo', async () => {
  const services = await openServices();
  const { records } = services;
  const id = await countTask(services);
  await records.setDailyQuantity(at(id, D), 500);
  assert.equal(await records.setDailyQuantity(at(id, D, null), 500), null);
  assert.deepEqual(await saved(records, id, D), { revision: 1, entry: { mode: 'DIRECT', quantity: 500 } });
});

test('a save based on an outdated read is refused and leaves the record unchanged', async () => {
  const services = await openServices();
  const { records } = services;
  const id = await countTask(services);
  await records.setDailyQuantity(at(id, D), 320);
  const first = await versionOf(records, id, D);
  await records.setDailyQuantity(at(id, D, first), 500);
  await assert.rejects(records.setDailyQuantity(at(id, D, first), 600), stale);
  await assert.rejects(records.setDailyQuantity(at(id, D), 700), stale);
  await assert.rejects(records.deleteDailyRecord(at(id, D, first)), stale);
  assert.deepEqual(await saved(records, id, D), { revision: 2, entry: { mode: 'DIRECT', quantity: 500 } });
});

test('an old screen cannot change a record that was deleted and created again', async () => {
  const services = await openServices();
  const { records } = services;
  const { id, morning, evening } = await subtaskTask(services);
  await records.setDailyQuantity(at(id, D), 320);
  const old = await versionOf(records, id, D);
  await records.deleteDailyRecord(at(id, D, old));
  await records.setDailyQuantity(at(id, D), 700);
  assert.equal((await versionOf(records, id, D)).revision, old.revision);
  await assert.rejects(records.setDailyQuantity(at(id, D, old), 500), stale);
  await assert.rejects(records.replaceDailySubtasks(at(id, D, old), [{ key: morning, quantity: 0 }, { key: evening, quantity: 0 }]), stale);
  await assert.rejects(records.deleteDailyRecord(at(id, D, old)), stale);
  assert.deepEqual(await saved(records, id, D), { revision: 1, entry: { mode: 'DIRECT', quantity: 700 } });
});

test('saving over a record deleted elsewhere is refused', async () => {
  const services = await openServices();
  const { records } = services;
  const id = await countTask(services);
  await records.setDailyQuantity(at(id, D), 320);
  const old = await versionOf(records, id, D);
  await records.deleteDailyRecord(at(id, D, old));
  await assert.rejects(records.setDailyQuantity(at(id, D, old), 500), stale);
  assert.equal(await saved(records, id, D), null);
});

test('subtasks and a direct total replace each other', async () => {
  const services = await openServices();
  const { db, records } = services;
  const { id, morning, evening } = await subtaskTask(services);
  await records.setDailyQuantity(at(id, D), 450);
  await records.replaceDailySubtasks(at(id, D, await versionOf(records, id, D)), [{ key: morning, quantity: 200 }, { key: evening, quantity: 120 }]);
  assert.deepEqual(await recordRows(db), [{ local_date: D, mode: 'SUBTASK', actual_quantity: null, row_revision: 2 }]);
  assert.deepEqual(await detailRows(db), [
    { subtask_key: evening, title_snapshot: '晚课', actual_quantity: 120 },
    { subtask_key: morning, title_snapshot: '早课', actual_quantity: 200 },
  ]);
  await records.setDailyQuantity(at(id, D, await versionOf(records, id, D)), 450);
  assert.deepEqual(await saved(records, id, D), { revision: 3, entry: { mode: 'DIRECT', quantity: 450 } });
  assert.deepEqual(await detailRows(db), []);
});

test('subtasks that are all zero mean no record for the day', async () => {
  const services = await openServices();
  const { db, records } = services;
  const { id, morning, evening } = await subtaskTask(services);
  const zeros = [{ key: morning, quantity: 0 }, { key: evening, quantity: 0 }];
  await records.replaceDailySubtasks(at(id, D), zeros);
  assert.equal(await saved(records, id, D), null);
  await records.replaceDailySubtasks(at(id, D), [{ key: morning, quantity: 200 }, { key: evening, quantity: 0 }]);
  await records.replaceDailySubtasks(at(id, D, await versionOf(records, id, D)), zeros);
  assert.equal(await saved(records, id, D), null);
  assert.deepEqual(await detailRows(db), []);
});

test('a stale clear or delete keeps the subtask details', async () => {
  const services = await openServices();
  const { db, records } = services;
  const { id, morning, evening } = await subtaskTask(services);
  await records.replaceDailySubtasks(at(id, D), [{ key: morning, quantity: 200 }, { key: evening, quantity: 120 }]);
  const first = await versionOf(records, id, D);
  await records.replaceDailySubtasks(at(id, D, first), [{ key: morning, quantity: 250 }, { key: evening, quantity: 120 }]);
  await assert.rejects(records.replaceDailySubtasks(at(id, D, first), [{ key: morning, quantity: 0 }, { key: evening, quantity: 0 }]), stale);
  await assert.rejects(records.deleteDailyRecord(at(id, D, first)), stale);
  assert.deepEqual(await detailRows(db), [
    { subtask_key: evening, title_snapshot: '晚课', actual_quantity: 120 },
    { subtask_key: morning, title_snapshot: '早课', actual_quantity: 250 },
  ]);
});

test('a failure while writing details rolls back the whole save', async () => {
  const services = await openServices();
  const { db, ids, clock, settings, records } = services;
  const { id, morning, evening } = await subtaskTask(services);
  await records.replaceDailySubtasks(at(id, D), [{ key: morning, quantity: 200 }, { key: evening, quantity: 120 }]);
  const version = await versionOf(records, id, D);
  const broken = new DailyRecordService(failingAt(db, 'INSERT INTO daily_subtask_detail', 2), ids, clock, settings);
  await assert.rejects(
    broken.replaceDailySubtasks(at(id, D, version), [{ key: morning, quantity: 250 }, { key: evening, quantity: 130 }]), /INJECTED/);
  assert.deepEqual(await recordRows(db), [{ local_date: D, mode: 'SUBTASK', actual_quantity: null, row_revision: 1 }]);
  assert.deepEqual(await detailRows(db), [
    { subtask_key: evening, title_snapshot: '晚课', actual_quantity: 120 },
    { subtask_key: morning, title_snapshot: '早课', actual_quantity: 200 },
  ]);
});

test('records outside the task window, in the future or off the plan are refused', async () => {
  const services = await openServices();
  const { records, tasks } = services;
  const { id, morning } = await subtaskTask(services);
  await assert.rejects(records.setDailyQuantity(at(id, '2026-11-06'), 500), violation('FUTURE_DATE'));
  await assert.rejects(records.setDailyQuantity(at(id, '2026-10-31'), 500), violation('BEFORE_ACTIVE'));
  await assert.rejects(records.setDailyQuantity(at(id, D), 0), violation('INVALID_QUANTITY'));
  await assert.rejects(records.replaceDailySubtasks(at(id, D), [{ key: 'other', quantity: 10 }]), violation('UNKNOWN_SUBTASK'));
  await tasks.archiveTask(id, '2026-11-04');
  await assert.rejects(records.replaceDailySubtasks(at(id, '2026-11-04'), [{ key: morning, quantity: 10 }]), violation('AFTER_ARCHIVED'));
  assert.equal((await recordRows(services.db)).length, 0);
});

test('a record left on "tomorrow" by a later day start can still be changed or cleared, but not created', async () => {
  const services = await openServices({ year: 2026, month: 11, day: 6, hour: 4 });
  const { records, settings } = services;
  const date = '2026-11-06';
  const direct = await countTask(services);
  const { id, morning, evening } = await subtaskTask(services);
  const empty = await countTask(services);
  await records.setDailyQuantity(at(direct, date), 320);
  await records.replaceDailySubtasks(at(id, date), [{ key: morning, quantity: 200 }]);
  await settings.setDayStartHour(5);
  assert.equal(await settings.today(), '2026-11-05');
  await records.setDailyQuantity(at(direct, date, await versionOf(records, direct, date)), 500);
  assert.deepEqual(await saved(records, direct, date), { revision: 2, entry: { mode: 'DIRECT', quantity: 500 } });
  await records.replaceDailySubtasks(at(id, date, await versionOf(records, id, date)), [{ key: morning, quantity: 0 }, { key: evening, quantity: 0 }]);
  assert.equal(await saved(records, id, date), null);
  await assert.rejects(records.setDailyQuantity(at(empty, date), 500), violation('FUTURE_DATE'));
});

test('moving the start date earlier lets earlier days be back-filled', async () => {
  const services = await openServices();
  const { records, tasks } = services;
  const id = await countTask(services, { activeFrom: D });
  await assert.rejects(records.setDailyQuantity(at(id, '2026-11-03'), 500), violation('BEFORE_ACTIVE'));
  await tasks.changeActiveFrom(id, '2026-11-01');
  await records.setDailyQuantity(at(id, '2026-11-03'), 500);
  assert.deepEqual(await saved(records, id, '2026-11-03'), { revision: 1, entry: { mode: 'DIRECT', quantity: 500 } });
});

test('deleting a record removes its details, and deleting again is harmless', async () => {
  const services = await openServices();
  const { db, records } = services;
  const { id, morning } = await subtaskTask(services);
  await records.replaceDailySubtasks(at(id, D), [{ key: morning, quantity: 200 }]);
  const version = await versionOf(records, id, D);
  await records.deleteDailyRecord(at(id, D, version));
  await records.deleteDailyRecord(at(id, D, version));
  assert.equal(await saved(records, id, D), null);
  assert.deepEqual(await detailRows(db), []);
});

test('a fixed-chapter task saves a quantity without a free-chapter day', async () => {
  const services = await openServices();
  const { db, records, scriptures } = services;
  const lotus = await scriptures.createScripture({ title: '法华经', segmentUnit: '品', chapterTitles: defaultChapterTitles(8, '品') });
  const chapter3 = (await scriptures.getScripture(lotus)).scripture.chapters[2].id;
  const id = await countTask(services, {
    definition: countDef({ name: '普门品', unit: '次', scriptureId: lotus, fixedChapterId: chapter3 }), goal: goal(3),
  });
  await records.setDailyQuantity(at(id, D), 3);
  assert.deepEqual(await saved(records, id, D), { revision: 1, entry: { mode: 'DIRECT', quantity: 3 } });
  assert.deepEqual(await db.query('SELECT COUNT(*) AS n FROM free_chapter_day'), [{ n: 0 }]);
});

test('sequential tasks are written only through the sequence preview', async () => {
  const services = await openServices();
  const { records, scriptures, tasks } = services;
  const lotus = await scriptures.createScripture({ title: '法华经', segmentUnit: '品', chapterTitles: defaultChapterTitles(8, '品') });
  const id = await tasks.createTask({
    definition: countDef({ kind: 'SEQUENTIAL', name: '法华经', unit: null, scriptureId: lotus }),
    activeFrom: '2026-11-01', goal: goal(2), newScripture: null,
  });
  await assert.rejects(records.setDailyQuantity(at(id, D), 2), violation('SEQUENTIAL_NEEDS_PREVIEW'));
  await assert.rejects(records.deleteDailyRecord(at(id, D)), violation('SEQUENTIAL_NEEDS_PREVIEW'));
});

test('subtask titles are kept as they were on the day of the record', async () => {
  const services = await openServices();
  const { db, records, tasks } = services;
  const { id, morning, evening } = await subtaskTask(services);
  await records.replaceDailySubtasks(at(id, '2026-11-03'), [{ key: morning, quantity: 200 }]);
  await tasks.changeGoal(id, goal(500, [{ key: morning, name: '晨课', target: 200 }, { key: evening, name: '晚课', target: 300 }]), 'TODAY');
  await records.replaceDailySubtasks(at(id, D), [{ key: morning, quantity: 150 }]);
  assert.deepEqual(
    await db.query('SELECT r.local_date, d.title_snapshot FROM daily_subtask_detail d JOIN daily_record r ON r.id = d.record_id ORDER BY r.local_date'),
    [{ local_date: '2026-11-03', title_snapshot: '早课' }, { local_date: D, title_snapshot: '晨课' }]);
});

test('backfilling an old day uses the subtasks configured for that day', async () => {
  const services = await openServices();
  const { db, records, tasks } = services;
  const { id, morning, evening } = await subtaskTask(services);
  await tasks.changeGoal(id, goal(200, [{ key: morning, name: '晨课', target: 200 }]), 'TODAY');
  await records.replaceDailySubtasks(at(id, '2026-11-03'), [{ key: morning, quantity: 200 }, { key: evening, quantity: 100 }]);
  await assert.rejects(records.replaceDailySubtasks(at(id, D), [{ key: evening, quantity: 100 }]), violation('UNKNOWN_SUBTASK'));
  await records.replaceDailySubtasks(at(id, D), [{ key: morning, quantity: 150 }]);
  assert.deepEqual(
    await db.query('SELECT r.local_date, d.title_snapshot FROM daily_subtask_detail d JOIN daily_record r ON r.id = d.record_id ORDER BY r.local_date, d.actual_quantity'),
    [{ local_date: '2026-11-03', title_snapshot: '晚课' }, { local_date: '2026-11-03', title_snapshot: '早课' }, { local_date: D, title_snapshot: '晨课' }]);
});

// 只数查询次数，其余照常执行；用来守护“分项明细不逐天查询”。
function countingQueries(tx) {
  const counter = { queries: 0 };
  const sql = {
    run: (statement, args) => tx.run(statement, args),
    update: (statement, args) => tx.update(statement, args),
    query: (statement, args) => {
      counter.queries++;
      return tx.query(statement, args);
    },
  };
  return { counter, sql };
}

test('a task\'s subtask details are read in one query however many days hold them', async () => {
  const services = await openServices();
  const { records, db } = services;
  const { id, morning, evening } = await subtaskTask(services);
  await records.replaceDailySubtasks(at(id, '2026-11-02'), [{ key: morning, quantity: 200 }, { key: evening, quantity: 100 }]);
  await records.replaceDailySubtasks(at(id, '2026-11-03'), [{ key: morning, quantity: 150 }, { key: evening, quantity: 0 }]);
  await records.setDailyQuantity(at(id, '2026-11-04'), 420);
  await records.replaceDailySubtasks(at(id, '2026-11-05'), [{ key: morning, quantity: 50 }, { key: evening, quantity: 300 }]);
  const byKey = values => [...values].sort((a, b) => (a.key < b.key ? -1 : 1));

  let queries = 0;
  const entries = await db.transaction(async tx => {
    const counted = countingQueries(tx);
    const result = await entriesFrom(counted.sql, id, '2026-11-01');
    queries = counted.counter.queries;
    return result;
  });

  assert.equal(queries, 2);
  assert.deepEqual(entries, [
    { date: '2026-11-02', entry: { mode: 'SUBTASK', values: byKey([{ key: morning, quantity: 200 }, { key: evening, quantity: 100 }]) } },
    { date: '2026-11-03', entry: { mode: 'SUBTASK', values: byKey([{ key: morning, quantity: 150 }, { key: evening, quantity: 0 }]) } },
    { date: '2026-11-04', entry: { mode: 'DIRECT', quantity: 420 } },
    { date: '2026-11-05', entry: { mode: 'SUBTASK', values: byKey([{ key: morning, quantity: 50 }, { key: evening, quantity: 300 }]) } },
  ]);
});

test('a task without subtask records reads its days in a single query, from the given date', async () => {
  const services = await openServices();
  const { records, db } = services;
  const id = await countTask(services);
  await records.setDailyQuantity(at(id, '2026-11-02'), 300);
  await records.setDailyQuantity(at(id, '2026-11-04'), 500);
  let queries = 0;
  const entries = await db.transaction(async tx => {
    const counted = countingQueries(tx);
    const result = await entriesFrom(counted.sql, id, '2026-11-03');
    queries = counted.counter.queries;
    return result;
  });
  assert.equal(queries, 1);
  assert.deepEqual(entries, [{ date: '2026-11-04', entry: { mode: 'DIRECT', quantity: 500 } }]);
});
