import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareDatabase, DatabaseSetupError, databaseNameFor, DATABASE_NAME, UITEST_DATABASE_PARAM } from '../entry/src/main/ets/application/DatabaseSetup.ts';
import { SqlConstraintError } from '../entry/src/main/ets/application/SqlPort.ts';
import { SCHEMA_VERSION } from '../entry/src/main/ets/domain/Schema.ts';
import { openNodeDatabase } from './support/node-sql.mjs';
import { SCHEMA_V1_STATEMENTS } from '../entry/src/ohosTest/ets/test/SchemaV1.ts';
import { SCHEMA_V2_STATEMENTS } from '../entry/src/ohosTest/ets/test/SchemaV2.ts';

function sequenceIds() {
  let count = 0;
  return { next: () => `id-${++count}`, get count() { return count; } };
}

// 在事务里执行到包含 fragment 的语句时失败，用来验证建表的原子性。
function failingDuring(db, fragment) {
  return {
    ...db,
    async transaction(work) {
      return db.transaction(tx => work({
        ...tx,
        async run(sql, args) {
          if (sql.includes(fragment)) throw new Error('INJECTED');
          return tx.run(sql, args);
        },
      }));
    },
  };
}

const meta = async (db, key) => (await db.query('SELECT value FROM app_meta WHERE key = ?', [key]))[0]?.value;
const tableCount = async db => (await db.query("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table'"))[0].n;
const rejectsWith = code => error => error instanceof DatabaseSetupError && error.code === code;

test('a fresh database gets the schema, version, dataset id and foreign keys', async () => {
  const db = openNodeDatabase();
  await prepareDatabase(db, sequenceIds());
  assert.equal(await meta(db, 'schema_version'), String(SCHEMA_VERSION));
  assert.equal(await meta(db, 'dataset_id'), 'id-1');
  assert.equal((await db.query("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'daily_record'"))[0].n, 1);
  await assert.rejects(
    db.run("INSERT INTO task_goal_version VALUES ('G', 'missing-task', '2026-11-05', 500, '[]', 1)"),
    SqlConstraintError
  );
});

test('preparing again keeps the existing dataset id', async () => {
  const db = openNodeDatabase();
  const ids = sequenceIds();
  await prepareDatabase(db, ids);
  await prepareDatabase(db, ids);
  assert.equal(ids.count, 1);
  assert.equal(await meta(db, 'dataset_id'), 'id-1');
});

test('schema creation is atomic: a failure midway leaves no tables', async () => {
  const db = openNodeDatabase();
  await assert.rejects(prepareDatabase(failingDuring(db, 'CREATE TABLE IF NOT EXISTS daily_record'), sequenceIds()), /INJECTED/);
  assert.equal(await tableCount(db), 0);
  await prepareDatabase(db, sequenceIds());
  assert.equal(await meta(db, 'schema_version'), String(SCHEMA_VERSION));
});

test('a newer stored schema is refused', async () => {
  const db = openNodeDatabase();
  await prepareDatabase(db, sequenceIds());
  await db.run("UPDATE app_meta SET value = ? WHERE key = 'schema_version'", [String(SCHEMA_VERSION + 1)]);
  await assert.rejects(prepareDatabase(db, sequenceIds()), rejectsWith('SCHEMA_TOO_NEW'));
});

test('an older stored schema without a migration is refused', async () => {
  const db = openNodeDatabase();
  await prepareDatabase(db, sequenceIds());
  await db.run("UPDATE app_meta SET value = ? WHERE key = 'schema_version'", ['0']);
  await assert.rejects(prepareDatabase(db, sequenceIds()), rejectsWith('NO_MIGRATION'));
});

// 按冻结的版本 1 语句建库并写入一套数据，模拟手机上已有记录的旧库。
async function versionOneDatabase() {
  const db = openNodeDatabase();
  await db.run('PRAGMA foreign_keys = ON');
  for (const statement of SCHEMA_V1_STATEMENTS) await db.run(statement);
  const rows = [
    "INSERT INTO app_meta(key, value) VALUES ('dataset_id', 'old-dataset')",
    "INSERT INTO app_meta(key, value) VALUES ('day_start_hour', '4')",
    "INSERT INTO scripture(id, title, chapter_count, created_at_ms) VALUES ('S1', '法华经', 2, 1)",
    "INSERT INTO scripture_chapter VALUES ('C1', 'S1', 1, '序品')",
    "INSERT INTO scripture_chapter VALUES ('C2', 'S1', 2, '方便品')",
    "INSERT INTO task(id, kind, name, unit, active_from, long_goal, created_at_ms, updated_at_ms) VALUES ('T1', 'COUNT', '念佛', '声', '2026-01-01', 100000, 1, 2)",
    "INSERT INTO task(id, kind, name, scripture_id, active_from, long_goal, created_at_ms, updated_at_ms) VALUES ('T2', 'SEQUENTIAL', '法华经', 'S1', '2026-02-01', 10, 1, 2)",
    "INSERT INTO task_goal_version VALUES ('G1', 'T1', '2026-01-01', 1000, '[]', 1)",
    "INSERT INTO daily_record(id, task_id, local_date, mode, actual_quantity, created_at_ms, updated_at_ms) VALUES ('R1', 'T1', '2026-03-01', 'DIRECT', 1200, 1, 1)",
    "INSERT INTO free_chapter_day(id, scripture_id, local_date, created_at_ms, updated_at_ms) VALUES ('F1', 'S1', '2026-03-02', 1, 1)",
    "INSERT INTO free_chapter_item VALUES ('F1', 'S1', 'C2', 3)",
  ];
  for (const sql of rows) await db.run(sql);
  return db;
}

const structure = async db => db.query("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name");
async function contents(db, tables) {
  const all = {};
  for (const table of tables) all[table] = await db.query(`SELECT * FROM ${table} ORDER BY rowid`);
  return all;
}
const V1_TABLES = ['app_meta', 'scripture', 'scripture_chapter', 'task', 'task_goal_version', 'daily_record',
  'daily_subtask_detail', 'free_chapter_day', 'free_chapter_item'];

test('a version 1 database migrates to the current structure and keeps every row', async () => {
  const db = await versionOneDatabase();
  const before = await contents(db, V1_TABLES);
  await prepareDatabase(db, sequenceIds());
  const fresh = openNodeDatabase();
  await prepareDatabase(fresh, sequenceIds());
  assert.deepEqual(await structure(db), await structure(fresh));
  assert.equal(await meta(db, 'schema_version'), String(SCHEMA_VERSION));
  const after = await contents(db, V1_TABLES);
  before.app_meta = before.app_meta.filter(row => row.key !== 'schema_version');
  after.app_meta = after.app_meta.filter(row => row.key !== 'schema_version');
  assert.deepEqual(after, before);
  assert.deepEqual(await db.query('SELECT COUNT(*) AS n FROM task_long_goal_history'), [{ n: 0 }]);
  assert.deepEqual(await db.query('SELECT COUNT(*) AS n FROM task_schedule_version'), [{ n: 0 }]);
  assert.deepEqual(await db.query('SELECT COUNT(*) AS n FROM task_pause'), [{ n: 0 }]);
  assert.deepEqual(await db.query('SELECT COUNT(*) AS n FROM daily_note'), [{ n: 0 }]);
  // 迁移后再次启动不重复迁移。
  await prepareDatabase(db, sequenceIds());
  assert.deepEqual(await structure(db), await structure(fresh));
});

test('a version 2 database migrates to version 3 and keeps every row including long goal history', async () => {
  const db = openNodeDatabase();
  await db.run('PRAGMA foreign_keys = ON');
  for (const statement of SCHEMA_V2_STATEMENTS) await db.run(statement);
  for (const sql of [
    "INSERT INTO app_meta(key, value) VALUES ('dataset_id', 'v2-dataset')",
    "INSERT INTO task(id, kind, name, unit, active_from, long_goal, created_at_ms, updated_at_ms) VALUES ('T1', 'COUNT', '念佛', '声', '2026-01-01', 20000, 1, 2)",
    "INSERT INTO task_goal_version VALUES ('G1', 'T1', '2026-01-01', 1000, '[]', 1)",
    "INSERT INTO task_long_goal_history VALUES ('H1', 'T1', 10000, '2026-06-01', 1)",
  ]) await db.run(sql);
  const v2Tables = [...V1_TABLES, 'task_long_goal_history'];
  const before = await contents(db, v2Tables);
  await prepareDatabase(db, sequenceIds());
  const fresh = openNodeDatabase();
  await prepareDatabase(fresh, sequenceIds());
  assert.deepEqual(await structure(db), await structure(fresh));
  assert.equal(await meta(db, 'schema_version'), '3');
  const after = await contents(db, v2Tables);
  before.app_meta = before.app_meta.filter(row => row.key !== 'schema_version');
  after.app_meta = after.app_meta.filter(row => row.key !== 'schema_version');
  assert.deepEqual(after, before);
});

test('a migration that fails midway leaves the version 1 database untouched', async () => {
  const db = await versionOneDatabase();
  const before = await contents(db, V1_TABLES);
  const shape = await structure(db);
  await assert.rejects(prepareDatabase(failingDuring(db, "SET value"), sequenceIds()), /INJECTED/);
  assert.equal(await meta(db, 'schema_version'), '1');
  assert.deepEqual(await structure(db), shape);
  assert.deepEqual(await contents(db, V1_TABLES), before);
  await prepareDatabase(db, sequenceIds());
  assert.equal(await meta(db, 'schema_version'), String(SCHEMA_VERSION));
});

test('a stored version that is not a non-negative integer is refused', async () => {
  const db = openNodeDatabase();
  await prepareDatabase(db, sequenceIds());
  for (const bad of ['garbage', '1.5', '-1', '']) {
    await db.run("UPDATE app_meta SET value = ? WHERE key = 'schema_version'", [bad]);
    await assert.rejects(prepareDatabase(db, sequenceIds()), rejectsWith('SCHEMA_VERSION_INVALID'), bad);
  }
});

test('a missing version row is refused rather than rebuilt', async () => {
  const db = openNodeDatabase();
  await prepareDatabase(db, sequenceIds());
  await db.run("DELETE FROM app_meta WHERE key = 'schema_version'");
  await assert.rejects(prepareDatabase(db, sequenceIds()), rejectsWith('SCHEMA_VERSION_MISSING'));
});

test('foreign keys that are not enforced are detected by a probe write', async () => {
  const db = openNodeDatabase();
  // node:sqlite 默认开启外键；先关掉，再拦截开启语句，模拟外键开不起来的平台。
  await db.run('PRAGMA foreign_keys = OFF');
  const ignoringPragma = {
    ...db,
    async run(sql, args) {
      if (/^PRAGMA foreign_keys/i.test(sql)) return;
      return db.run(sql, args);
    },
  };
  await assert.rejects(prepareDatabase(ignoringPragma, sequenceIds()), rejectsWith('FOREIGN_KEYS_OFF'));
  assert.deepEqual(await db.query("SELECT COUNT(*) AS n FROM task_goal_version WHERE id = '__fk_probe__'"), [{ n: 0 }]);
});

test('only nianji-uitest database names are accepted from a launch parameter when allowed', () => {
  assert.equal(UITEST_DATABASE_PARAM, 'nianji.uitestDatabase');
  assert.equal(databaseNameFor(null, true), DATABASE_NAME);
  assert.equal(DATABASE_NAME, 'nianji.db');
  assert.equal(databaseNameFor('nianji-uitest.db', true), 'nianji-uitest.db');
  assert.equal(databaseNameFor('nianji-uitest-2.db', true), 'nianji-uitest-2.db');
  for (const other of ['nianji.db', 'other.db', 'nianji-uitest.db.bak', '../nianji-uitest.db', 'nianji-uitest/x.db', '']) {
    assert.equal(databaseNameFor(other, true), DATABASE_NAME, other);
  }
  assert.equal(databaseNameFor('nianji-uitest.db', false), DATABASE_NAME);
  assert.equal(databaseNameFor('nianji-uitest-2.db', false), DATABASE_NAME);
});
