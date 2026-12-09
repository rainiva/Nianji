import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalJson, BACKUP_FORMAT, BACKUP_FORMAT_VERSION, BACKUP_TABLES } from '../entry/src/main/ets/application/BackupFormat.ts';
import { openPreparedDatabase } from './support/fixture.mjs';

test('canonical JSON sorts keys recursively and preserves array order', () => {
  assert.equal(canonicalJson({ b: 1, a: [2, { d: null, c: 'x' }] }), '{"a":[2,{"c":"x","d":null}],"b":1}');
  assert.equal(BACKUP_FORMAT, 'nianji-backup');
  // 版本 3 起备份带重复周期、暂停区间与每日回向备注；版本 1、2 的旧备份仍可读入（见 backup-service 测试）。
  assert.equal(BACKUP_FORMAT_VERSION, 3);
});

test('the same JSON data always serializes identically, with Unicode code point key order', () => {
  const value = { payload: { tasks: [{ id: 'b' }, { id: 'a' }] } };
  assert.equal(canonicalJson(value), canonicalJson(JSON.parse(JSON.stringify(value))));
  assert.equal(canonicalJson({ '\u{10000}': 1, '\uE000': 2 }), '{"\uE000":2,"\u{10000}":1}');
});

test('backup table specifications exactly match the live schema', async () => {
  const db = await openPreparedDatabase();
  try {
    for (const table of BACKUP_TABLES) {
      const columns = await db.query(`PRAGMA table_info(${table.table})`);
      assert.deepEqual(table.columns.map(c => ({ name: c.name, type: c.type, nullable: c.nullable, pk: c.pk })),
        columns.map(c => ({ name: c.name, type: c.type, nullable: c.notnull === 0, pk: c.pk })), table.table);
    }
  } finally { db.close(); }
});
