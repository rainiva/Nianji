import test from 'node:test';
import assert from 'node:assert/strict';
import { SqlConstraintError } from '../entry/src/main/ets/application/SqlPort.ts';
import { openNodeDatabase } from './support/node-sql.mjs';

async function withTable() {
  const db = openNodeDatabase();
  await db.run('CREATE TABLE item (id TEXT PRIMARY KEY, revision INTEGER NOT NULL CHECK (revision >= 1))');
  return db;
}

test('update reports affected rows for UPDATE and DELETE only', async () => {
  const db = await withTable();
  await db.run("INSERT INTO item VALUES ('a', 1)");
  await db.run("INSERT INTO item VALUES ('b', 1)");
  assert.equal(await db.update("UPDATE item SET revision = revision + 1 WHERE id = 'a' AND revision = ?", [1]), 1);
  assert.equal(await db.update("UPDATE item SET revision = revision + 1 WHERE id = 'a' AND revision = ?", [1]), 0);
  assert.equal(await db.update('DELETE FROM item'), 2);
  assert.equal(await db.update('DELETE FROM item'), 0);
  await assert.rejects(db.update("INSERT INTO item VALUES ('c', 1)"), /only UPDATE or DELETE/);
});

test('constraint violations surface as SqlConstraintError', async () => {
  const db = await withTable();
  await db.run("INSERT INTO item VALUES ('a', 1)");
  await assert.rejects(db.run("INSERT INTO item VALUES ('a', 1)"), SqlConstraintError);
  await assert.rejects(db.run("INSERT INTO item VALUES ('b', 0)"), SqlConstraintError);
});

test('a transaction commits all writes together', async () => {
  const db = await withTable();
  const result = await db.transaction(async tx => {
    await tx.run("INSERT INTO item VALUES ('a', 1)");
    await tx.run("INSERT INTO item VALUES ('b', 1)");
    return 'done';
  });
  assert.equal(result, 'done');
  assert.deepEqual(await db.query('SELECT id FROM item ORDER BY id'), [{ id: 'a' }, { id: 'b' }]);
});

test('a failing transaction rolls back and rethrows the original error', async () => {
  const db = await withTable();
  const failure = new Error('stop');
  let caught;
  try {
    await db.transaction(async tx => {
      await tx.run("INSERT INTO item VALUES ('a', 1)");
      throw failure;
    });
  } catch (error) {
    caught = error;
  }
  assert.equal(caught, failure);
  await assert.rejects(db.transaction(async tx => {
    await tx.run("INSERT INTO item VALUES ('b', 1)");
    await tx.run("INSERT INTO item VALUES ('b', 1)");
  }), SqlConstraintError);
  assert.deepEqual(await db.query('SELECT COUNT(*) AS n FROM item'), [{ n: 0 }]);
});

test('foreign key violations inside a transaction are reported at commit and roll back', async () => {
  const db = openNodeDatabase();
  await db.run('PRAGMA foreign_keys = ON');
  await db.run('CREATE TABLE parent (id TEXT PRIMARY KEY)');
  await db.run('CREATE TABLE child (id TEXT PRIMARY KEY, parent_id TEXT NOT NULL REFERENCES parent(id))');
  let insertedWithoutError = false;
  await assert.rejects(db.transaction(async tx => {
    await tx.run("INSERT INTO child VALUES ('c1', 'missing')");
    insertedWithoutError = true;
  }), SqlConstraintError);
  assert.equal(insertedWithoutError, true);
  assert.deepEqual(await db.query('SELECT COUNT(*) AS n FROM child'), [{ n: 0 }]);
});
