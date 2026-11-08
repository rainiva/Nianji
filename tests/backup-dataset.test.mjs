import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { canonicalJson } from '../entry/src/main/ets/application/BackupFormat.ts';

const AT = '2026-11-08T10:20:00+08:00';
// Fixtures are built only through user services. Only exported JSON is edited here
// to craft corrupt backups; its digest is recomputed so business validation runs.
function changed(text, edit) {
  const backup = JSON.parse(text);
  edit(backup.payload);
  backup.payloadHashSha256 = createHash('sha256').update(canonicalJson(backup.payload)).digest('hex');
  return canonicalJson(backup);
}
const sub = p => p.dailyRecords.find(r => r.mode === 'SUBTASK');
const seq = p => p.dailyRecords.find(r => r.mode === 'SEQUENTIAL');
const count = p => p.tasks.find(t => t.kind === 'COUNT');
const sequence = p => p.tasks.find(t => t.kind === 'SEQUENTIAL');

const cases = [
  ['record before active date', p => { sub(p).local_date = '2020-01-01'; }],
  ['record on archive date', p => { count(p).archived_from = sub(p).local_date; }],
  ['unknown subtask key', p => { p.subtaskDetails[0].subtask_key = 'not-planned'; }],
  ['conflicting sequence anchor', p => { seq(p).seq_confirmed_start_ordinal = 2; }],
  ['free chapter belongs to another scripture', p => { p.freeItems[0].chapter_id = p.chapters.find(c => c.scripture_id !== p.freeItems[0].scripture_id).id; }],
  ['unreferenced scripture has a gap', p => { p.chapters.find(c => c.scripture_id === p.scriptures.at(-1).id).ordinal = 3; }],
  ['unreferenced scripture count mismatch', p => { p.scriptures.at(-1).chapter_count += 1; }],
  ['referenced scripture has a gap', p => { const id = sequence(p).scripture_id; p.chapters.filter(c => c.scripture_id === id).at(-1).ordinal = 99; }],
  ['referenced scripture count mismatch', p => { p.scriptures.find(s => s.id === sequence(p).scripture_id).chapter_count += 1; }],
  ['empty subtask record', p => { p.subtaskDetails = p.subtaskDetails.filter(d => d.record_id !== sub(p).id); }],
  ['all zero subtask record', p => { p.subtaskDetails.forEach(d => { d.actual_quantity = 0; }); }],
  ['DIRECT with subtask details', p => { const r = sub(p); r.mode = 'DIRECT'; r.actual_quantity = 1; }],
  ['SEQUENTIAL with subtask details', p => { p.subtaskDetails[0].record_id = seq(p).id; }],
  ['empty free day', p => { p.freeItems = []; }],
  ['sequence baseline outside scripture', p => { sequence(p).baseline_progress = 999; }],
  ['unprojectable sequence totals', p => { sequence(p).baseline_books = Number.MAX_SAFE_INTEGER; seq(p).actual_quantity = 1000000; }],
  ['invalid goal plan', p => { p.goalVersions[0].subtask_plan_json = '[{"key":"a","name":"","target":1}]'; }],
  ['malformed goal JSON', p => { p.goalVersions[0].subtask_plan_json = '{'; }],
  ['goal plan is not an array', p => { p.goalVersions[0].subtask_plan_json = '{}'; }],
  ['missing goal versions', p => { p.goalVersions = p.goalVersions.filter(g => g.task_id !== count(p).id); }],
  ['COUNT record using SEQUENTIAL mode', p => { const r = sub(p); p.subtaskDetails = p.subtaskDetails.filter(d => d.record_id !== r.id); r.mode = 'SEQUENTIAL'; r.actual_quantity = 1; r.seq_confirmed_start_ordinal = 1; }],
  ['SEQUENTIAL record using DIRECT mode', p => { const r = seq(p); r.mode = 'DIRECT'; r.seq_confirmed_start_ordinal = null; }],
];

for (const [name, edit] of cases) {
  test(`restore rejects ${name} without changing any table or metadata`, async () => {
    await import('../entry/src/main/ets/application/BackupDataset.ts');
    const { openServices } = await import('./support/fixture.mjs');
    const { populateBackup } = await import('./support/backup-fixture.mjs');
    const s = await openServices();
    try {
      const previous = await s.backups.exportBackup(AT);
      await populateBackup(s);
      await s.scriptures.createScripture({ title: '未引用', segmentUnit: '品', chapterTitles: ['第一品', '第二品'] });
      const before = await s.backups.exportBackup(AT);
      const meta = await s.db.query('SELECT * FROM app_meta ORDER BY key');
      // A failed import must not replace an already available undo snapshot.
      await s.backupStore.writePending(previous);
      await s.backupStore.promotePending();
      await assert.rejects(s.backups.restore(changed(before, edit)), e => e.code === 'BACKUP_INCONSISTENT');
      assert.equal(await s.backups.exportBackup(AT), before);
      assert.deepEqual(await s.db.query('SELECT * FROM app_meta ORDER BY key'), meta);
      assert.equal(await s.backupStore.readBeforeRestore(), previous);
      assert.equal(await s.backupStore.readPending(), null);
    } finally { s.db.close(); }
  });
}

for (const [key, value] of [['day_start_hour', '99'], ['color_mode', 'unknown'], ['one_hand_mode', 'FIXED_LEFT']]) {
  test(`inspect rejects invalid setting ${key}`, async () => {
    await import('../entry/src/main/ets/application/BackupDataset.ts');
    const { openServices } = await import('./support/fixture.mjs');
    const s = await openServices();
    try {
      const before = await s.backups.exportBackup(AT);
      await assert.rejects(s.backups.restore(changed(before, p => { p.settings[key] = value; })), e => e.code === 'BACKUP_INVALID');
      assert.equal(await s.backups.exportBackup(AT), before);
    } finally { s.db.close(); }
  });
}

test('restore accepts an earlier first goal and tomorrow records after a later day boundary', async () => {
  await import('../entry/src/main/ets/application/BackupDataset.ts');
  const { openServices } = await import('./support/fixture.mjs');
  const s = await openServices({ year: 2026, month: 11, day: 5, hour: 4 });
  const target = await openServices();
  try {
    const id = await s.tasks.createTask({
      definition: { kind: 'COUNT', name: '日课', unit: '声', scriptureId: null, fixedChapterId: null,
        baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null },
      activeFrom: '2026-11-05', goal: { dailyTarget: 3, subtasks: [] }, newScripture: null,
    });
    await s.records.setDailyQuantity({ taskId: id, date: '2026-11-05', expected: null }, 2);
    const scriptureId = await s.scriptures.createScripture({ title: '经典', segmentUnit: '品', chapterTitles: ['第一品', '第二品'] });
    const chapters = (await s.scriptures.getScripture(scriptureId)).scripture.chapters;
    await s.freeDays.replaceFreeChapterDay({ scriptureId, date: '2026-11-05', expected: null }, [{ chapterId: chapters[0].id, repeatCount: 1 }]);
    const sequenceId = await s.tasks.createTask({
      definition: { kind: 'SEQUENTIAL', name: '通读', unit: null, scriptureId, fixedChapterId: null,
        baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null },
      activeFrom: '2026-11-05', goal: { dailyTarget: null, subtasks: [] }, newScripture: null,
    });
    await s.sequences.confirmEdit(await s.sequences.previewDay(sequenceId, '2026-11-05', 1), true);
    await s.settings.setDayStartHour(5);
    await s.tasks.changeGoal(id, { dailyTarget: 4, subtasks: [] }, 'TODAY');
    const text = await s.backups.exportBackup(AT);
    const p = JSON.parse(text).payload;
    assert.ok(p.goalVersions[0].effective_from < p.tasks[0].active_from);
    assert.equal(await s.settings.today(), '2026-11-04');
    await target.backups.restore(text);
    assert.equal(await target.backups.exportBackup(AT), text);
  } finally { s.db.close(); target.db.close(); }
});
