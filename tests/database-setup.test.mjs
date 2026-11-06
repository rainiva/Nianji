import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareDatabase, DatabaseSetupError, databaseNameFor, DATABASE_NAME, UITEST_DATABASE_PARAM } from '../entry/src/main/ets/application/DatabaseSetup.ts';
import { SqlConstraintError } from '../entry/src/main/ets/application/SqlPort.ts';
import { SCHEMA_VERSION } from '../entry/src/main/ets/domain/Schema.ts';
import { openNodeDatabase } from './support/node-sql.mjs';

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
  await db.run("UPDATE app_meta SET value = ? WHERE key = 'schema_version'", [String(SCHEMA_VERSION - 1)]);
  await assert.rejects(prepareDatabase(db, sequenceIds()), rejectsWith('NO_MIGRATION'));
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

test('only nianji-uitest database names are accepted from a launch parameter', () => {
  assert.equal(UITEST_DATABASE_PARAM, 'nianji.uitestDatabase');
  assert.equal(databaseNameFor(null), DATABASE_NAME);
  assert.equal(DATABASE_NAME, 'nianji.db');
  assert.equal(databaseNameFor('nianji-uitest.db'), 'nianji-uitest.db');
  assert.equal(databaseNameFor('nianji-uitest-2.db'), 'nianji-uitest-2.db');
  for (const other of ['nianji.db', 'other.db', 'nianji-uitest.db.bak', '../nianji-uitest.db', 'nianji-uitest/x.db', '']) {
    assert.equal(databaseNameFor(other), DATABASE_NAME, other);
  }
});
