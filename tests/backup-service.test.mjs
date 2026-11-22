import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { openServices, failingAt } from './support/fixture.mjs';
import { canonicalJson, BACKUP_TABLES } from '../entry/src/main/ets/application/BackupFormat.ts';
import { BackupService } from '../entry/src/main/ets/application/BackupService.ts';
import { populateBackup } from './support/backup-fixture.mjs';
import { SqlRollbackError } from '../entry/src/main/ets/application/SqlPort.ts';
const at = '2026-11-08T10:20:00+08:00';
const code = value => error => error.code === value;
const hash = text => createHash('sha256').update(text).digest('hex');

test('font preferences roundtrip through backup and older backups restore font defaults', async () => {
  const source = await openServices();
  await source.settings.setFontStyle('KAI');
  await source.settings.setFontScale('MAXIMUM');
  const text = await source.backups.exportBackup(at);
  assert.deepEqual(JSON.parse(text).payload.settings, { font_style: 'KAI', font_scale: 'MAXIMUM' });
  const target = await openServices();
  await target.backups.restore(text);
  assert.equal((await target.settings.getSettings()).fontStyle, 'KAI');
  assert.equal((await target.settings.getSettings()).fontScale, 'MAXIMUM');
  for (const key of ['font_style', 'font_scale']) {
    for (const invalid of ['UNKNOWN', null, 2]) {
      const bad = altered(text, b => { b.payload.settings[key] = invalid; });
      await assert.rejects(target.backups.inspect(bad), code('BACKUP_INVALID'));
      await assert.rejects(target.backups.restore(bad), code('BACKUP_INVALID'));
    }
  }
  const old = altered(text, b => { delete b.payload.settings.font_style; delete b.payload.settings.font_scale; });
  await target.backups.restore(old);
  assert.equal((await target.settings.getSettings()).fontStyle, 'STANDARD');
  assert.equal((await target.settings.getSettings()).fontScale, 'SYSTEM');
});
test('the lunar switch roundtrips through backup and older backups restore it as on', async () => {
  const source = await openServices();
  await source.settings.setLunarMarks(false);
  const text = await source.backups.exportBackup(at);
  assert.deepEqual(JSON.parse(text).payload.settings, { lunar_marks: 'off' });
  const target = await openServices();
  await target.backups.restore(text);
  assert.equal((await target.settings.getSettings()).lunarMarks, false);
  const bad = altered(text, b => { b.payload.settings.lunar_marks = 'x'; });
  await assert.rejects(target.backups.inspect(bad), code('BACKUP_INVALID'));
  const old = altered(text, b => { delete b.payload.settings.lunar_marks; });
  await target.backups.restore(old);
  assert.equal((await target.settings.getSettings()).lunarMarks, true);
});
// Invalid fixtures only alter exported JSON; digest recomputation deliberately reaches the semantic validation layer.
export function altered(text, change) {
  const backup = JSON.parse(text); change(backup);
  backup.payloadHashSha256 = hash(canonicalJson(backup.payload));
  return canonicalJson(backup);
}
async function snapshot(s) { return JSON.parse(await s.backups.exportBackup(at)).payload; }

test('an export includes all business tables, configured settings and matching payload digest', async () => {
  const s = await openServices(); await populateBackup(s);
  const b = JSON.parse(await s.backups.exportBackup(at));
  assert.equal(b.format, 'nianji-backup');
  assert.equal(b.payloadHashSha256, hash(canonicalJson(b.payload)));
  assert.deepEqual(Object.keys(b.payload).sort(), [...BACKUP_TABLES.map(t => t.key), 'settings'].sort());
  for (const table of BACKUP_TABLES) assert.ok(b.payload[table.key].length > 0, table.key);
  assert.deepEqual(b.payload.settings, { day_start_hour: '4', color_mode: 'DARK' });
  assert.equal(b.datasetId, (await s.db.query("SELECT value FROM app_meta WHERE key='dataset_id'"))[0].value);
  assert.equal(await s.backups.lastExport(), null);
  await s.backups.markExported(at);
  assert.equal(await s.backups.lastExport(), at);
  assert.equal(JSON.parse(await s.backups.exportBackup(at)).payload.settings.last_export_at, undefined);
});

// 版本 1 的备份（本次结构迁移之前导出）：没有长期目标历史这一项。
function versionOne(text) {
  return altered(text, b => { b.schemaVersion = 1; b.backupFormatVersion = 1; delete b.payload.longGoalHistory; });
}

test('a version 1 backup still restores, with an empty long-term goal history', async () => {
  const source = await openServices(); await populateBackup(source);
  const text = await source.backups.exportBackup(at);
  const exported = JSON.parse(text);
  assert.equal(exported.schemaVersion, 2);
  assert.equal(exported.backupFormatVersion, 2);
  assert.deepEqual(exported.payload.longGoalHistory.map(row => [row.long_goal, row.replaced_on]), [[1000, '2026-11-05']]);
  const old = versionOne(text);
  const target = await openServices();
  assert.deepEqual(await target.backups.inspect(old), await source.backups.inspect(text));
  await target.backups.restore(old);
  const restored = await snapshot(target);
  assert.deepEqual(restored.longGoalHistory, []);
  const expected = JSON.parse(text).payload; expected.longGoalHistory = [];
  assert.deepEqual(restored, expected);
  // 版本 2 的备份缺了这一项仍是坏文件；版本 1 带了这一项也不认。
  await assert.rejects(target.backups.inspect(altered(text, b => { delete b.payload.longGoalHistory; })), code('BACKUP_INVALID'));
  await assert.rejects(target.backups.inspect(altered(old, b => { b.payload.longGoalHistory = []; })), code('BACKUP_INVALID'));
});

test('long-term goal history round-trips and must point at a task in the backup', async () => {
  const source = await openServices(); await populateBackup(source);
  const text = await source.backups.exportBackup(at);
  const target = await openServices();
  await target.backups.restore(text);
  assert.deepEqual((await snapshot(target)).longGoalHistory, JSON.parse(text).payload.longGoalHistory);
  const orphan = altered(text, b => { b.payload.longGoalHistory[0].task_id = 'missing-task'; });
  await assert.rejects(target.backups.restore(orphan), code('BACKUP_INCONSISTENT'));
});

test('inspect validates headers, payload shape, field types, identities and settings without touching the database', async () => {
  const s = await openServices(); await populateBackup(s); const text = await s.backups.exportBackup(at);
  assert.deepEqual(await s.backups.inspect(text), { exportedAt: at, taskCount: 2, recordCount: 3, scriptureCount: 1 });
  await assert.rejects(s.backups.inspect('{'), code('BACKUP_NOT_JSON'));
  for (const [field, value, expected] of [['format','other','BACKUP_NOT_NIANJI'], ['schemaVersion',3,'BACKUP_TOO_NEW'], ['backupFormatVersion',3,'BACKUP_TOO_NEW'], ['schemaVersion',0,'BACKUP_INVALID'], ['backupFormatVersion',0,'BACKUP_INVALID'], ['datasetId','','BACKUP_INVALID'], ['exportedAt','yesterday','BACKUP_INVALID'], ['payloadHashSha256','0'.repeat(64),'BACKUP_DAMAGED']]) {
    const b = JSON.parse(text); b[field] = value; await assert.rejects(s.backups.inspect(JSON.stringify(b)), code(expected));
  }
  const cases = [b => { delete b.payload.tasks; }, b => { delete b.payload.tasks[0].name; }, b => { b.payload.tasks[0].sort_order = 1.5; }, b => { b.payload.tasks.push(b.payload.tasks[0]); }, b => { b.payload.subtaskDetails.push(b.payload.subtaskDetails[0]); }, b => { b.payload.scriptures[0].list_position = null; }, b => { b.payload.settings.day_start_hour = '99'; }, b => { b.payload.settings.color_mode = 'UNKNOWN'; }, b => { b.payload.settings.one_hand_mode = 'FIXED_LEFT'; }, b => { b.payload.settings.unknown = 'x'; }];
  for (const change of cases) await assert.rejects(s.backups.inspect(altered(text, change)), code('BACKUP_INVALID'));
  for (const field of ['backupFormatVersion','schemaVersion','datasetId','exportedAt','payloadHashSha256']) {
    const b = JSON.parse(text); delete b[field]; await assert.rejects(s.backups.inspect(JSON.stringify(b)), code('BACKUP_INVALID'));
  }
  for (const value of [null, '1', 1.5, -1]) {
    for (const field of ['backupFormatVersion','schemaVersion']) {
      const b = JSON.parse(text); b[field] = value;
      await assert.rejects(s.backups.inspect(JSON.stringify(b)), code('BACKUP_INVALID'));
    }
  }
  for (const value of ['2026-02-30T10:20:00Z','2026-11-08T25:20:00Z','2026-11-08T10:20:00','2026-11-08T10:20:00+25:00']) {
    const b = JSON.parse(text); b.exportedAt = value; await assert.rejects(s.backups.inspect(JSON.stringify(b)), code('BACKUP_INVALID'));
  }
  for (const edit of [b => { delete b.payload.settings; }, b => { b.payload.settings = []; }, b => { b.payload.settings.color_mode = null; }, b => { b.payload.tasks[0] = null; }, b => { b.payload.tasks[0].name = null; }, b => { b.payload.tasks[0].unit = 1; }, b => { b.payload.tasks[0].id = null; }]) await assert.rejects(s.backups.inspect(altered(text, edit)), code('BACKUP_INVALID'));
  const noDatabase = { query() { throw Error('INSPECT_TOUCHED_DB'); }, transaction() { throw Error('INSPECT_TOUCHED_DB'); } };
  assert.deepEqual(await new BackupService(noDatabase, s.digest, s.backupStore).inspect(text), await s.backups.inspect(text));
});

test('restore occupies exactly one queued transaction even when a pending file exists', async () => {
  const s = await openServices(); await populateBackup(s); const text = await s.backups.exportBackup(at);
  s.backupStore.pending = text;
  let transactions = 0;
  const counted = { ...s.db, transaction(work) { transactions++; return s.db.transaction(work); } };
  await new BackupService(counted, s.digest, s.backupStore).restore(text);
  assert.equal(transactions, 1);
});

test('concurrent restore keeps each promotion attached to its own snapshot', async () => {
  const s = await openServices(); await populateBackup(s); const original = await snapshot(s);
  const first = await openServices(); const firstText = await first.backups.exportBackup(at);
  const second = await openServices(); await populateBackup(second); await second.settings.setColorMode('LIGHT');
  const secondText = await second.backups.exportBackup(at);
  const promote = s.backupStore.promotePending.bind(s.backupStore);
  let release;
  let entered;
  const gate = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { entered = resolve; });
  let promotions = 0;
  s.backupStore.promotePending = async () => { if (++promotions === 1) { entered(); await gate; } return promote(); };
  const restoringFirst = s.backups.restore(firstText); await started;
  const restoringSecond = s.backups.restore(secondText);
  // Give the second call a chance to enter; a restore must retain ownership of its pending slot through promotion.
  await new Promise(resolve => setImmediate(resolve)); release();
  await Promise.all([restoringFirst, restoringSecond]);
  assert.deepEqual(await snapshot(s), JSON.parse(secondText).payload);
  assert.deepEqual(JSON.parse(await s.backupStore.readBeforeRestore()).payload, JSON.parse(firstText).payload);
  assert.notDeepEqual(original, JSON.parse(firstText).payload);
});

test('restore replaces a whole dataset and keeps local export metadata; undo toggles complete snapshots', async () => {
  const source = await openServices(); const ids = await populateBackup(source); const text = await source.backups.exportBackup(at);
  const target = await openServices(); await populateBackup(target); await target.settings.setColorMode('LIGHT');
  const old = await snapshot(target); await target.backups.markExported(at);
  await target.backups.restore(text);
  assert.deepEqual(await snapshot(target), await snapshot(source));
  assert.deepEqual(await target.stats.overview(), await source.stats.overview());
  assert.deepEqual(await target.days.dayView(ids.date), await source.days.dayView(ids.date));
  assert.deepEqual(await target.settings.getSettings(), await source.settings.getSettings());
  assert.equal(await target.backups.lastExport(), at);
  assert.deepEqual(JSON.parse(await target.backupStore.readBeforeRestore()).payload, old);
  await target.backups.restore(await target.backupStore.readBeforeRestore()); assert.deepEqual(await snapshot(target), old);
  await target.backups.restore(await target.backupStore.readBeforeRestore()); assert.deepEqual(await snapshot(target), await snapshot(source));
});

test('constraint and injected insertion failures roll back without replacing the previous recovery slot', async () => {
  const s = await openServices(); await populateBackup(s); const text = await s.backups.exportBackup(at); const before = await snapshot(s);
  s.backupStore.before = 'previous';
  await assert.rejects(s.backups.restore(altered(text, b => { b.payload.dailyRecords[0].mode = 'INVALID'; })), code('BACKUP_INCONSISTENT'));
  assert.deepEqual(await snapshot(s), before); assert.equal(s.backupStore.before, 'previous');
  const injected = new BackupService(failingAt(s.db, 'INSERT INTO task(', 1), s.digest, s.backupStore);
  await assert.rejects(injected.restore(text), code('BACKUP_RESTORE_FAILED'));
  assert.deepEqual(await snapshot(s), before); assert.equal(s.backupStore.before, 'previous');
});

test('unique constraint failure during restore is reported as BACKUP_INCONSISTENT', async () => {
  const s = await openServices(); await populateBackup(s); const text = await s.backups.exportBackup(at); const before = await snapshot(s);
  const duplicateDay = altered(text, b => {
    const second = { ...b.payload.dailyRecords[0], id: 'dup-record-id' };
    b.payload.dailyRecords.push(second);
  });
  await s.backups.inspect(duplicateDay);
  await assert.rejects(s.backups.restore(duplicateDay), code('BACKUP_INCONSISTENT'));
  assert.deepEqual(await snapshot(s), before);
});

test('deeply nested payload is rejected as BACKUP_INVALID rather than RangeError', async () => {
  const s = await openServices();
  const depth = 100000;
  const nestedArray = '['.repeat(depth) + ']'.repeat(depth);
  const deepText = JSON.stringify({
    format: 'nianji-backup', backupFormatVersion: 2, schemaVersion: 2,
    datasetId: 'ds', exportedAt: at, payloadHashSha256: '0'.repeat(64),
    payload: { extra: '__DEEP__' }
  }).replace('"__DEEP__"', nestedArray);
  await assert.rejects(s.backups.inspect(deepText), code('BACKUP_INVALID'));
});

test('unreadable pending snapshot is quarantined and does not block settlement or restore', async () => {
  const source = await openServices(); await populateBackup(source); const text = await source.backups.exportBackup(at);
  for (const bad of ['', text.slice(0, 100)]) {
    const s1 = await openServices(); await populateBackup(s1);
    s1.backupStore.before = 'previous'; s1.backupStore.pending = bad;
    await s1.backups.settlePendingSnapshot();
    assert.equal(s1.backupStore.pending, null);
    assert.equal(s1.backupStore.quarantined, bad);
    assert.equal(s1.backupStore.before, 'previous');

    const s2 = await openServices(); const old = await snapshot(s2);
    s2.backupStore.before = 'previous'; s2.backupStore.pending = bad;
    await s2.backups.restore(text);
    assert.equal(s2.backupStore.pending, null);
    assert.equal(s2.backupStore.quarantined, bad);
    assert.deepEqual(await snapshot(s2), await snapshot(source));
    assert.deepEqual(JSON.parse(await s2.backupStore.readBeforeRestore()).payload, old);
  }
});

test('pending write failure rolls back and promotion failure preserves committed data plus pending recovery', async () => {
  const s = await openServices(); await populateBackup(s); const before = await snapshot(s);
  const empty = await openServices(); const incoming = await empty.backups.exportBackup(at);
  s.backupStore.before = 'previous'; s.backupStore.failWritePending = true;
  await assert.rejects(s.backups.restore(incoming), code('BACKUP_SAVE_CURRENT_FAILED'));
  assert.deepEqual(await snapshot(s), before); assert.equal(s.backupStore.before, 'previous');
  s.backupStore.failWritePending = false; s.backupStore.failPromotePending = true;
  await assert.rejects(s.backups.restore(incoming), code('BACKUP_PROMOTE_FAILED'));
  assert.deepEqual(await snapshot(s), await snapshot(empty)); assert.ok(await s.backupStore.readPending());
  s.backupStore.failPromotePending = false; await s.backups.settlePendingSnapshot();
  assert.deepEqual(JSON.parse(await s.backupStore.readBeforeRestore()).payload, before);
});

test('startup settlement discards an uncommitted snapshot and promotes a committed one', async () => {
  const s = await openServices(); await populateBackup(s); const text = await s.backups.exportBackup(at);
  s.backupStore.pending = text; s.backupStore.before = 'previous';
  await s.backups.settlePendingSnapshot(); assert.equal(s.backupStore.pending, null); assert.equal(s.backupStore.before, 'previous');
  const other = await openServices(); s.backupStore.pending = await other.backups.exportBackup(at);
  await s.backups.settlePendingSnapshot(); assert.equal(s.backupStore.pending, null); assert.notEqual(s.backupStore.before, 'previous');
});

test('a failed earlier snapshot settlement preserves the pending recovery file', async () => {
  const s = await openServices(); await populateBackup(s); const text = await s.backups.exportBackup(at);
  const empty = await openServices(); const pending = await empty.backups.exportBackup(at);
  s.backupStore.pending = pending; s.backupStore.failPromotePending = true;
  await assert.rejects(s.backups.restore(text));
  assert.equal(s.backupStore.pending, pending);
  assert.deepEqual(await snapshot(s), JSON.parse(text).payload);
});

test('rollback failure saves and promotes the in-transaction current snapshot', async () => {
  const s = await openServices(); await populateBackup(s); const text = await s.backups.exportBackup(at);
  const broken = failingAt(s.db, 'INSERT INTO task(', 1, { rollbackFailure: true });
  const service = new BackupService(broken, s.digest, s.backupStore);
  await assert.rejects(service.restore(text), error => error.code === 'BACKUP_ROLLBACK_FAILED' && error.transactionError instanceof SqlRollbackError);
  assert.equal(JSON.parse(s.backupStore.before).payloadHashSha256, JSON.parse(text).payloadHashSha256);
});

test('rollback uncertainty stays explicit even if recovery-file persistence also fails', async () => {
  const s = await openServices(); await populateBackup(s); const text = await s.backups.exportBackup(at);
  s.backupStore.failWritePending = true;
  const service = new BackupService(failingAt(s.db, 'INSERT INTO task(', 1, { rollbackFailure: true }), s.digest, s.backupStore);
  await assert.rejects(service.restore(text), error => error.code === 'BACKUP_ROLLBACK_FAILED' && error.transactionError instanceof SqlRollbackError);
});

test('restore into an empty dataset preserves scripture insertion order through clock rollback and ties', async () => {
  const source = await openServices();
  for (const [title, time] of [['first',2000],['second',1000],['third',1000],['fourth',1000]]) {
    source.clock.epochMs = () => time;
    await source.scriptures.createScripture({ title, segmentUnit: '品', chapterTitles: ['一'] });
  }
  const target = await openServices();
  await target.backups.restore(await source.backups.exportBackup(at));
  assert.deepEqual(await target.scriptures.listScriptures(), await source.scriptures.listScriptures());
});

test('restore removes tasks absent from backup and restores a genuinely different dataset identity', async () => {
  const source = await openServices(undefined, 'incoming'); await populateBackup(source);
  const target = await openServices(undefined, 'local'); await populateBackup(target);
  const definition = { kind: 'COUNT', name: 'extra', unit: '次', scriptureId: null, fixedChapterId: null, baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null };
  const extra = await target.tasks.createTask({ definition, activeFrom: '2026-11-05', goal: { dailyTarget: null, subtasks: [] }, newScripture: null });
  const beforeIdentity = (await target.db.query("SELECT value FROM app_meta WHERE key='dataset_id'"))[0].value;
  await target.backups.restore(await source.backups.exportBackup(at));
  assert.equal((await target.tasks.listTasks()).some(t => t.id === extra), false);
  const restoredIdentity = (await target.db.query("SELECT value FROM app_meta WHERE key='dataset_id'"))[0].value;
  assert.notEqual(restoredIdentity, beforeIdentity);
  assert.equal(restoredIdentity, (await source.db.query("SELECT value FROM app_meta WHERE key='dataset_id'"))[0].value);
});

test('queued concurrent save belongs either to the recovery snapshot or the restored dataset', async () => {
  for (const saveFirst of [false, true]) {
    const s = await openServices(); const ids = await populateBackup(s);
    const incoming = await openServices(); await populateBackup(incoming); const text = await incoming.backups.exportBackup(at);
    const save = () => s.records.setDailyQuantity({ taskId: ids.countId, date: '2026-11-04', expected: null }, 7);
    if (saveFirst) await Promise.all([save(), s.backups.restore(text)]);
    else await Promise.all([s.backups.restore(text), save()]);
    const old = JSON.parse(await s.backupStore.readBeforeRestore()).payload.dailyRecords;
    const current = (await snapshot(s)).dailyRecords;
    assert.ok([...old, ...current].some(r => r.local_date === '2026-11-04' && r.actual_quantity === 7));
  }
});
