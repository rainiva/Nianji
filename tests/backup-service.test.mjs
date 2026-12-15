import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { openServices, failingAt } from './support/fixture.mjs';
import { canonicalJson, BACKUP_TABLES } from '../entry/src/main/ets/application/BackupFormat.ts';
import { BackupService } from '../entry/src/main/ets/application/BackupService.ts';
import { populateBackup } from './support/backup-fixture.mjs';
import { SqlRollbackError } from '../entry/src/main/ets/application/SqlPort.ts';
import { addDays } from '../entry/src/main/ets/domain/LocalDate.ts';
import { runDeterministicSimulation } from './sim/engine.mjs';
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

// 版本 1 的备份（缺长期目标历史与 v3 三表）；版本 2 的备份（缺 v3 三表）。
function versionOne(text) {
  return altered(text, b => {
    b.schemaVersion = 1; b.backupFormatVersion = 1;
    delete b.payload.longGoalHistory;
    delete b.payload.scheduleVersions; delete b.payload.pauses; delete b.payload.dailyNotes;
  });
}

function versionTwo(text) {
  return altered(text, b => {
    b.schemaVersion = 2; b.backupFormatVersion = 2;
    delete b.payload.scheduleVersions; delete b.payload.pauses; delete b.payload.dailyNotes;
  });
}

test('version 1 and version 2 backups still restore with empty newer tables, while mismatched table keys are rejected', async () => {
  const source = await openServices(); await populateBackup(source);
  const text = await source.backups.exportBackup(at);
  const exported = JSON.parse(text);
  assert.equal(exported.schemaVersion, 3);
  assert.equal(exported.backupFormatVersion, 3);
  assert.deepEqual(exported.payload.longGoalHistory.map(row => [row.long_goal, row.replaced_on]), [[1000, '2026-11-05']]);

  const v1 = versionOne(text);
  const v2 = versionTwo(text);
  const target = await openServices();
  assert.deepEqual(await target.backups.inspect(v1), await source.backups.inspect(text));
  assert.deepEqual(await target.backups.inspect(v2), await source.backups.inspect(text));

  await target.backups.restore(v1);
  const restoredV1 = await snapshot(target);
  const expectedV1 = JSON.parse(text).payload;
  expectedV1.longGoalHistory = []; expectedV1.scheduleVersions = []; expectedV1.pauses = []; expectedV1.dailyNotes = [];
  assert.deepEqual(restoredV1, expectedV1);

  await target.backups.restore(v2);
  const restoredV2 = await snapshot(target);
  const expectedV2 = JSON.parse(text).payload;
  expectedV2.scheduleVersions = []; expectedV2.pauses = []; expectedV2.dailyNotes = [];
  assert.deepEqual(restoredV2, expectedV2);

  // 版本 3 缺表拒收；版本 1/2 夹带更高版本的表键同样拒收。
  await assert.rejects(target.backups.inspect(altered(text, b => { delete b.payload.longGoalHistory; })), code('BACKUP_INVALID'));
  await assert.rejects(target.backups.inspect(altered(text, b => { delete b.payload.scheduleVersions; })), code('BACKUP_INVALID'));
  await assert.rejects(target.backups.inspect(altered(v1, b => { b.payload.longGoalHistory = []; })), code('BACKUP_INVALID'));
  await assert.rejects(target.backups.inspect(altered(v1, b => { b.payload.dailyNotes = []; })), code('BACKUP_INVALID'));
  await assert.rejects(target.backups.inspect(altered(v2, b => { b.payload.pauses = []; })), code('BACKUP_INVALID'));
});

test('v3 tables round-trip and reject orphan task references, overlapping pauses and malformed schedules/notes', async () => {
  const source = await openServices(); const ids = await populateBackup(source);
  const baseText = await source.backups.exportBackup(at);
  const v3Text = altered(baseText, b => {
    b.payload.scheduleVersions = [{ id: 'sv-1', task_id: ids.countId, effective_from: '2026-11-01', schedule_json: '{"kind":"WEEKLY","weekdays":[6,7]}', created_at_ms: 1000 }];
    b.payload.pauses = [{ id: 'p-1', task_id: ids.countId, start_date: '2026-11-05', resume_date: '2026-11-10', created_at_ms: 1000, updated_at_ms: 1000 }];
    b.payload.dailyNotes = [{ local_date: '2026-11-05', content: '愿以此功德', created_at_ms: 1000, updated_at_ms: 1000 }];
  });
  const target = await openServices();
  // recordCount 不计入 dailyNotes
  assert.equal((await target.backups.inspect(v3Text)).recordCount, 3);
  await target.backups.restore(v3Text);
  assert.deepEqual(await snapshot(target), JSON.parse(v3Text).payload);

  for (const mutate of [
    b => { b.payload.scheduleVersions[0].task_id = 'missing-task'; },
    b => { b.payload.scheduleVersions[0].schedule_json = '{"kind":"WEEKLY","weekdays":[]}'; },
    b => { b.payload.pauses[0].task_id = 'missing-task'; },
    b => { b.payload.pauses.push({ id: 'p-2', task_id: ids.countId, start_date: '2026-11-08', resume_date: null, created_at_ms: 1000, updated_at_ms: 1000 }); },
    b => { b.payload.dailyNotes[0].content = '佛'.repeat(101); },
  ]) {
    await assert.rejects(target.backups.restore(altered(v3Text, mutate)), code('BACKUP_INCONSISTENT'));
  }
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
  for (const [field, value, expected] of [['format','other','BACKUP_NOT_NIANJI'], ['schemaVersion',4,'BACKUP_TOO_NEW'], ['backupFormatVersion',4,'BACKUP_TOO_NEW'], ['schemaVersion',0,'BACKUP_INVALID'], ['backupFormatVersion',0,'BACKUP_INVALID'], ['datasetId','','BACKUP_INVALID'], ['exportedAt','yesterday','BACKUP_INVALID'], ['payloadHashSha256','0'.repeat(64),'BACKUP_DAMAGED']]) {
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
    format: 'nianji-backup', backupFormatVersion: 3, schemaVersion: 3,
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

test('PBT: random valid datasets round-trip byte-identically over non-empty target, preserve local meta, and reject tampering atomically', async () => {
  await runDeterministicSimulation(0xBAC40001, async ({ rng, trace }) => {
    const fixedLocal = { year: 2026, month: 11, day: 5, hour: 10 };
    const today = '2026-11-05';
    const schedules = [
      { kind: 'EVERY_DAY' },
      { kind: 'WEEKLY', weekdays: [1, 3, 5] },
      { kind: 'LUNAR_FIRST_FIFTEENTH' },
      { kind: 'LUNAR_TEN_FAST' },
      { kind: 'LUNAR_CUSTOM', lunarDays: [1, 15, 30] },
    ];
    const tamperModes = ['bad-hash', 'missing-table', 'bad-setting', 'inconsistent-fk'];
    let subtaskTablesCovered = 0;
    let archivedTasksCovered = 0;

    for (let trial = 1; trial <= 12; trial++) {
      let source = null;
      let target = null;
      try {
        source = await openServices(fixedLocal, `src${trial}`);
        target = await openServices(fixedLocal, `dst${trial}`);

        // Pre-populate target with unrelated rows to verify restore replaces non-empty state cleanly.
        const staleTaskId = await target.tasks.createTask({
          definition: {
            kind: 'COUNT', name: `待覆盖旧日课${trial}`, unit: '遍',
            scriptureId: null, fixedChapterId: null,
            baselineQuantity: 5, baselineBooks: 0, baselineProgress: 0, longGoal: null,
          },
          activeFrom: '2026-11-01',
          goal: { dailyTarget: 10, subtasks: [] },
          newScripture: null,
        });
        await target.records.setDailyQuantity({ taskId: staleTaskId, date: '2026-11-02', expected: null }, 12);

        const scriptureIds = [];
        const chaptersByScripture = new Map();
        const scriptureCount = rng.int(1, 2);
        for (let i = 0; i < scriptureCount; i++) {
          const chCount = rng.int(1, 5);
          const sid = await source.scriptures.createScripture({
            title: `经典${trial}-${i}`,
            segmentUnit: rng.pick(['品', '卷', '分']),
            chapterTitles: Array.from({ length: chCount }, (_, k) => `第${k + 1}段`),
          });
          scriptureIds.push(sid);
          const detail = await source.scriptures.getScripture(sid);
          chaptersByScripture.set(sid, detail.scripture.chapters.map(c => c.id));
        }

        let expectedRecords = 0;
        let expectedTasks = 0;
        const countTasks = rng.int(1, 2);
        for (let i = 0; i < countTasks; i++) {
          const useSubtasks = i === 0 && (trial % 2 === 1);
          const useFixedChapter = !useSubtasks && scriptureIds.length > 0 && rng.chance(0.5);
          const fixedSid = useFixedChapter ? rng.pick(scriptureIds) : null;
          const fixedChId = fixedSid ? rng.pick(chaptersByScripture.get(fixedSid)) : null;
          const initialGoal = useSubtasks
            ? { dailyTarget: 30, subtasks: [{ key: null, name: '早课', target: 10 }, { key: null, name: '晚课', target: 20 }] }
            : { dailyTarget: rng.chance(0.7) ? rng.int(10, 500) : null, subtasks: [] };

          const tid = await source.tasks.createTask({
            definition: {
              kind: 'COUNT', name: `计数${trial}-${i}`, unit: rng.pick(['声', '遍', '拜']),
              scriptureId: fixedSid, fixedChapterId: fixedChId,
              baselineQuantity: rng.int(0, 200), baselineBooks: 0, baselineProgress: 0,
              longGoal: rng.chance(0.5) ? rng.int(500, 5000) : null,
            },
            activeFrom: '2026-11-01',
            goal: initialGoal,
            schedule: rng.pick(schedules),
            newScripture: null,
          });
          expectedTasks += 1;

          if (rng.chance(0.5)) {
            await source.tasks.updateDetails(tid, {
              name: `计数${trial}-${i}`, unit: '遍',
              longGoal: rng.chance(0.5) ? rng.int(600, 6000) : null,
              baselineQuantity: rng.int(0, 200),
            });
          }
          if (!useSubtasks && rng.chance(0.5)) {
            await source.tasks.changeGoal(tid, { dailyTarget: rng.int(20, 400), subtasks: [] }, 'TOMORROW');
            await source.tasks.changeSchedule(tid, rng.pick(schedules), 'TOMORROW');
          }
          if (rng.chance(0.4)) {
            const pStart = addDays(today, rng.int(0, 2));
            const pResume = rng.chance(0.5) ? null : addDays(pStart, rng.int(1, 5));
            await source.tasks.pauseTask(tid, pStart, pResume);
          }

          if (useSubtasks) {
            const keys = (await source.tasks.getTask(tid)).goals.at(-1).subtasks.map(st => st.key);
            await source.records.replaceDailySubtasks(
              { taskId: tid, date: '2026-11-02', expected: null },
              [{ key: keys[0], quantity: rng.int(1, 15) }, { key: keys[1], quantity: rng.int(1, 25) }],
            );
            expectedRecords += 1;
            subtaskTablesCovered += 1;
          } else {
            const recDays = rng.int(0, 3);
            for (let d = 0; d < recDays; d++) {
              await source.records.setDailyQuantity({ taskId: tid, date: addDays('2026-11-01', d), expected: null }, rng.int(1, 300));
              expectedRecords += 1;
            }
            if (i === 1 && trial % 3 === 0) {
              await source.tasks.archiveTask(tid, '2026-11-04');
              archivedTasksCovered += 1;
            }
          }
        }

        if (scriptureIds.length > 0 && rng.chance(0.75)) {
          const sid = rng.pick(scriptureIds);
          const chCount = chaptersByScripture.get(sid).length;
          const seqId = await source.tasks.createTask({
            definition: {
              kind: 'SEQUENTIAL', name: `通读${trial}`, unit: null,
              scriptureId: sid, fixedChapterId: null,
              baselineQuantity: 0, baselineBooks: rng.int(0, 3), baselineProgress: rng.int(0, chCount - 1),
              longGoal: rng.chance(0.5) ? rng.int(4, 10) : null,
            },
            activeFrom: '2026-11-01',
            goal: { dailyTarget: rng.chance(0.5) ? rng.int(1, chCount) : null, subtasks: [] },
            schedule: rng.pick(schedules),
            newScripture: null,
          });
          expectedTasks += 1;
          const seqDays = rng.int(0, 3);
          for (let d = 0; d < seqDays; d++) {
            const preview = await source.sequences.previewDay(seqId, addDays('2026-11-01', d), rng.int(1, chCount + 2));
            await source.sequences.confirmEdit(preview, true);
            expectedRecords += 1;
          }
        }

        if (scriptureIds.length > 0 && rng.chance(0.6)) {
          const sid = rng.pick(scriptureIds);
          const chId = rng.pick(chaptersByScripture.get(sid));
          await source.freeDays.replaceFreeChapterDay({ scriptureId: sid, date: today, expected: null }, [{ chapterId: chId, repeatCount: rng.int(1, 4) }]);
          expectedRecords += 1;
        }

        if (rng.chance(0.65)) {
          await source.notes.setNote(today, `第${trial}次随机回向吉祥`);
        }

        await source.settings.setDayStartHour(rng.pick([0, 3, 4]));
        await source.settings.setColorMode(rng.pick(['SYSTEM', 'LIGHT', 'DARK']));
        await source.settings.setLunarMarks(rng.chance(0.5));
        await source.settings.setFontStyle(rng.pick(['STANDARD', 'KAI']));
        await source.settings.setFontScale(rng.pick(['SYSTEM', 'LARGE', 'MAXIMUM']));

        const exported = await source.backups.exportBackup(at);
        const summary = await target.backups.inspect(exported);
        trace.record(trial, 'roundtrip', `s=${scriptureCount} t=${expectedTasks} r=${expectedRecords}`);

        assert.deepEqual(summary, {
          exportedAt: at,
          taskCount: expectedTasks,
          recordCount: expectedRecords,
          scriptureCount,
        });

        const localExportAt = '2026-11-01T08:00:00+08:00';
        const localNotice = { kind: 'SUCCESS', text: '本机保留提示', at: localExportAt };
        await target.backups.markExported(localExportAt);
        await target.backups.saveSystemRestoreNotice(localNotice);
        const preRestoreHash = JSON.parse(await target.backups.exportBackup(at)).payloadHashSha256;

        await target.backups.restore(exported);
        const reexported = await target.backups.exportBackup(at);
        assert.equal(reexported, exported);
        assert.equal((await target.tasks.listTasks()).some(t => t.id === staleTaskId), false);
        assert.deepEqual(await target.stats.overview(), await source.stats.overview());
        assert.deepEqual(await target.days.dayView(today), await source.days.dayView(today));
        assert.deepEqual(await target.settings.getSettings(), await source.settings.getSettings());

        assert.equal(await target.backups.lastExport(), localExportAt);
        assert.deepEqual(await target.backups.readSystemRestoreNotice(), localNotice);
        const beforeRestoreSlot = await target.backupStore.readBeforeRestore();
        assert.equal(JSON.parse(beforeRestoreSlot).payloadHashSha256, preRestoreHash);
        const reexportedSettings = JSON.parse(reexported).payload.settings;
        assert.equal(reexportedSettings.last_export_at, undefined);
        assert.equal(reexportedSettings.system_restore_notice, undefined);

        const beforeTamper = JSON.parse(reexported).payloadHashSha256;
        const tamperMode = tamperModes[(trial - 1) % tamperModes.length];
        let badBackup;
        let expectedCode;
        if (tamperMode === 'bad-hash') {
          const obj = JSON.parse(exported);
          obj.payloadHashSha256 = 'f'.repeat(64);
          badBackup = JSON.stringify(obj);
          expectedCode = 'BACKUP_DAMAGED';
        } else if (tamperMode === 'missing-table') {
          badBackup = altered(exported, b => { delete b.payload.pauses; });
          expectedCode = 'BACKUP_INVALID';
        } else if (tamperMode === 'bad-setting') {
          badBackup = altered(exported, b => { b.payload.settings.day_start_hour = '25'; });
          expectedCode = 'BACKUP_INVALID';
        } else {
          badBackup = altered(exported, b => {
            b.payload.pauses.push({ id: `orphan-p-${trial}`, task_id: 'missing-task-id', start_date: today, resume_date: null, created_at_ms: 1000, updated_at_ms: 1000 });
          });
          expectedCode = 'BACKUP_INCONSISTENT';
        }
        await assert.rejects(target.backups.restore(badBackup), code(expectedCode));
        assert.equal(JSON.parse(await target.backups.exportBackup(at)).payloadHashSha256, beforeTamper);
        assert.equal(await target.backupStore.readBeforeRestore(), beforeRestoreSlot);
        assert.equal(await target.backupStore.readPending(), null);
      } finally {
        source?.db.close();
        target?.db.close();
      }
    }

    assert.ok(subtaskTablesCovered >= 4, `non-vacuous guard: subtaskTablesCovered=${subtaskTablesCovered}`);
    assert.ok(archivedTasksCovered >= 1, `non-vacuous guard: archivedTasksCovered=${archivedTasksCovered}`);
  });
});
