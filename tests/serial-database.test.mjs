import test from 'node:test';
import assert from 'node:assert/strict';
import { SerialDatabase } from '../entry/src/main/ets/application/SerialDatabase.ts';
import { DailyRecordService } from '../entry/src/main/ets/application/DailyRecordService.ts';
import { DayQueryService } from '../entry/src/main/ets/application/DayQueryService.ts';
import { SettingsService } from '../entry/src/main/ets/application/SettingsService.ts';
import { StatsService } from '../entry/src/main/ets/application/StatsService.ts';
import { TaskService } from '../entry/src/main/ets/application/TaskService.ts';
import { fixedClock, openPreparedDatabase, sequenceIds } from './support/fixture.mjs';

function gate() {
  let open;
  const opened = new Promise(resolve => { open = resolve; });
  return { opened, open };
}

function servicesOn(db) {
  const ids = sequenceIds();
  const clock = fixedClock();
  const settings = new SettingsService(db, clock);
  return {
    settings,
    tasks: new TaskService(db, ids, clock, settings),
    records: new DailyRecordService(db, ids, clock, settings),
    days: new DayQueryService(db, settings),
    stats: new StatsService(db, settings),
  };
}

const chant = {
  definition: {
    kind: 'COUNT', name: '念佛', unit: '声', scriptureId: null, fixedChapterId: null,
    baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null,
  },
  activeFrom: '2026-11-05', goal: { dailyTarget: 500, subtasks: [] }, newScripture: null,
};

test('the bare database refuses a transaction started while another is open', async () => {
  const db = await openPreparedDatabase();
  const first = gate();
  const running = db.transaction(async () => { await first.opened; return 1; });
  await assert.rejects(db.transaction(async () => 2), /Nested transactions/);
  first.open();
  assert.equal(await running, 1);
});

test('calls through SerialDatabase run one after another in the order they were made', async () => {
  const db = new SerialDatabase(await openPreparedDatabase());
  const order = [];
  const first = gate();
  const writing = db.transaction(async tx => {
    order.push('first starts');
    await first.opened;
    await tx.run("INSERT INTO app_meta(key, value) VALUES ('probe', '1')");
    order.push('first ends');
  });
  const reading = db.query("SELECT value FROM app_meta WHERE key = 'probe'").then(rows => { order.push('query'); return rows; });
  const last = db.transaction(async () => { order.push('last'); });
  first.open();
  assert.deepEqual(await reading, [{ value: '1' }]);
  await Promise.all([writing, last]);
  assert.deepEqual(order, ['first starts', 'first ends', 'query', 'last']);
});

test('a failed call does not hold up the calls after it', async () => {
  const db = new SerialDatabase(await openPreparedDatabase());
  const failing = db.transaction(async () => { throw new Error('INJECTED'); });
  const after = db.query("SELECT COUNT(*) AS n FROM task");
  await assert.rejects(failing, /INJECTED/);
  assert.deepEqual(await after, [{ n: 0 }]);
});

// 服务在事务前先读设置（today），同时发出时谁先进事务取决于微任务次序；并发阶段只断言都成功，结果在之后依次读出。
test('page calls made at the same time all succeed through SerialDatabase', async () => {
  const serial = servicesOn(new SerialDatabase(await openPreparedDatabase()));
  const id = await serial.tasks.createTask(chant);
  const results = await Promise.allSettled([
    serial.days.dayView('2026-11-05'),
    serial.records.setDailyQuantity({ taskId: id, date: '2026-11-05', expected: null }, 500),
    serial.stats.overview(),
  ]);
  assert.deepEqual(results.map(result => result.status), ['fulfilled', 'fulfilled', 'fulfilled']);
  assert.equal((await serial.days.dayView('2026-11-05')).tasks[0].actual, 500);
  assert.equal((await serial.stats.overview()).tasks[0].total, 500);
});

test('write completion reports committed writes once, excluding reads and rollback', async () => {
  const db = new SerialDatabase(await openPreparedDatabase());
  let writes = 0;
  db.addWriteListener(() => { writes++; });
  await db.query('SELECT * FROM app_meta');
  await db.transaction(tx => tx.query('SELECT * FROM app_meta'));
  await db.read(q => q.query('SELECT * FROM app_meta'));
  assert.equal(writes, 0);
  await db.transaction(async tx => {
    await tx.run("INSERT INTO app_meta(key, value) VALUES ('hook', '1')");
    await tx.update("UPDATE app_meta SET value = '2' WHERE key = 'hook'");
    assert.equal(writes, 0, 'notification waits for commit');
  });
  assert.equal(writes, 1);
  await assert.rejects(db.transaction(async tx => {
    await tx.run("INSERT INTO app_meta(key, value) VALUES ('rollback-hook', '1')");
    throw new Error('ROLLBACK');
  }), /ROLLBACK/);
  assert.equal(writes, 1);
  await db.run("INSERT INTO app_meta(key, value) VALUES ('direct-hook', '1')");
  await db.update("UPDATE app_meta SET value = '2' WHERE key = 'direct-hook'");
  assert.equal(writes, 3);
  await assert.rejects(db.run("INSERT INTO nonexistent VALUES ('x')"));
  assert.equal(writes, 3);
});

test('every write listener hears each committed write, so backup export and card push do not displace each other', async () => {
  const db = new SerialDatabase(await openPreparedDatabase());
  const heard = [];
  db.addWriteListener(() => { heard.push('backup'); });
  db.addWriteListener(() => { heard.push('widget'); });
  await db.run("INSERT INTO app_meta(key, value) VALUES ('two-listeners', '1')");
  assert.deepEqual(heard, ['backup', 'widget']);
});

test('read waits its turn behind a running transaction and sees the committed result', async () => {
  const db = new SerialDatabase(await openPreparedDatabase());
  const held = gate();
  const order = [];
  const writing = db.transaction(async tx => {
    await held.opened;
    await tx.run("INSERT INTO app_meta(key, value) VALUES ('queued-read', '1')");
    order.push('write');
  });
  const reading = db.read(async q => {
    order.push('read');
    return q.query("SELECT value FROM app_meta WHERE key = 'queued-read'");
  });
  held.open();
  await writing;
  assert.deepEqual((await reading).map(row => row.value), ['1']);
  assert.deepEqual(order, ['write', 'read']);
});
