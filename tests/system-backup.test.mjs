import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { canonicalJson } from '../entry/src/main/ets/application/BackupFormat.ts';
import { openServices, failingAt } from './support/fixture.mjs';
import { populateBackup } from './support/backup-fixture.mjs';
import { BackupService } from '../entry/src/main/ets/application/BackupService.ts';
import * as setup from '../entry/src/main/ets/application/DatabaseSetup.ts';
import { RuleViolation } from '../entry/src/main/ets/domain/DailyRecord.ts';
import * as view from '../entry/src/main/ets/presentation/BackupView.ts';

const path = '../entry/src/main/ets/application/SystemBackup.ts';
const at = '2026-11-08T10:20:00+08:00';
async function harness(backupOverride) {
  assert.ok(existsSync(new URL(path, import.meta.url)), 'SystemBackup orchestration must exist');
  const { SystemBackup, publishSystemExport } = await import(path);
  const s = await openServices(); const logs = [];
  const files = {
    published: null, incoming: null, failed: null, staging: null, writes: 0,
    failRead: false, failRemove: false, failWrite: false, locations: [],
    async readExport() { return this.published; },
    async writeExport(text) { await publishSystemExport(this, text); this.writes++; },
    async writeStaging(text) { this.locations.push('system-staging'); this.staging = text.slice(0, 10); if (this.failWrite) throw Error('WRITE'); this.staging = text; },
    async promoteStaging() { this.locations.push('system-backup'); this.published = this.staging; this.staging = null; },
    async readIncoming() { if (this.failRead) throw Error('READ'); return this.incoming; },
    async removeIncoming() { if (this.failRemove) throw Error('REMOVE'); this.incoming = null; },
    async markIncomingFailed() { this.failed = this.incoming; this.incoming = null; },
    async readFailed() { return this.failed; }, async removeFailed() { this.failed = null; }
  };
  const backup = backupOverride ? backupOverride(s) : s.backups;
  return { s, files, logs, system: new SystemBackup(backup, files, s.clock, view.systemRestoreNoticeText, e => logs.push(e)) };
}
async function source() { const s = await openServices(); await populateBackup(s); return s.backups.exportBackup(at); }

test('system export publishes inspectable complete snapshots only when payload changes, staging failure preserves old publication', async () => {
  const {s, files, system} = await harness();
  await system.refreshExport(); await s.backups.inspect(files.published);
  assert.equal(files.writes, 1); assert.deepEqual(files.locations, ['system-staging', 'system-backup']);
  files.writes = 0; await system.refreshExport(); assert.equal(files.writes, 0);
  await s.settings.setColorMode('DARK'); await system.refreshExport(); assert.equal(files.writes, 1);
  const old = files.published; await s.settings.setColorMode('LIGHT'); files.failWrite = true;
  await assert.rejects(system.refreshExport()); assert.equal(files.published, old);
});
test('absent incoming does nothing; same payload records once and never replaces recovery snapshot', async () => {
  const {s, files, system} = await harness(); await system.importIncoming(); assert.equal(await s.backups.readSystemRestoreNotice(), null);
  files.incoming = await s.backups.exportBackup(at); s.backupStore.before = 'keep'; await system.importIncoming();
  const notice = await s.backups.readSystemRestoreNotice(); assert.equal(notice.kind, 'SUCCESS'); assert.equal(files.incoming, null); assert.equal(s.backupStore.before, 'keep');
  // 固定时钟下重写同一提示也会相等；使用不同的已有结果来守护“不覆盖”。
  const existing = { kind: 'CONTENT', text: '已有恢复提示', at: '2026-11-01T08:00:00+08:00' };
  await s.backups.saveSystemRestoreNotice(existing);
  files.incoming = await s.backups.exportBackup(at); await system.importIncoming(); assert.deepEqual(await s.backups.readSystemRestoreNotice(), existing);
  await s.backups.clearSystemRestoreNotice(); await system.importIncoming(); assert.equal(await s.backups.readSystemRestoreNotice(), null);
});
test('different incoming restores, persists notice before cleanup, preserves local metadata and refreshes exported dataset', async () => {
  const {s, files, system} = await harness(); files.incoming = await source(); await s.backups.markExported(at);
  files.removeIncoming = async () => { assert.equal((await s.backups.readSystemRestoreNotice()).kind, 'SUCCESS'); files.incoming = null; };
  await system.importIncoming(); assert.equal(await s.backups.lastExport(), at); assert.ok(s.backupStore.before);
  await system.refreshExport(); assert.equal((await s.backups.inspect(files.published)).taskCount, 2);
  assert.equal(JSON.parse(files.published).payload.settings.system_restore_notice, undefined);
  const notice = await s.backups.readSystemRestoreNotice(); await s.backups.restore(await source()); assert.deepEqual(await s.backups.readSystemRestoreNotice(), notice);
});
test('version 1 and version 2 system backups from older installs restore on a new phone', async () => {
  for (const version of [1, 2]) {
    const {s, files, system} = await harness();
    const text = await source();
    const b = JSON.parse(text); b.schemaVersion = version; b.backupFormatVersion = version;
    if (version < 2) delete b.payload.longGoalHistory;
    delete b.payload.scheduleVersions; delete b.payload.pauses; delete b.payload.dailyNotes;
    b.payloadHashSha256 = createHash('sha256').update(canonicalJson(b.payload)).digest('hex');
    files.incoming = canonicalJson(b);
    await system.importIncoming();
    assert.equal((await s.backups.readSystemRestoreNotice()).kind, 'SUCCESS');
    assert.equal(files.failed, null);
    const restored = JSON.parse(await s.backups.exportBackup(at)).payload;
    assert.equal(restored.tasks.length, 2);
    if (version < 2) assert.deepEqual(restored.longGoalHistory, []);
    assert.deepEqual(restored.scheduleVersions, []);
    assert.deepEqual(restored.pauses, []);
    assert.deepEqual(restored.dailyNotes, []);
  }
});
test('content errors quarantine incoming once and retain original dataset', async () => {
  for (const code of ['BACKUP_NOT_JSON','BACKUP_NOT_NIANJI','BACKUP_TOO_NEW','BACKUP_DAMAGED','BACKUP_INVALID','BACKUP_INCONSISTENT']) {
    const h = await harness(); h.files.incoming = await source(); const old = await h.s.backups.exportBackup(at);
    h.s.backups.inspect = async () => { throw new RuleViolation(code, 'reason'); };
    await h.system.importIncoming(); assert.equal(h.files.incoming, null); assert.ok(h.files.failed);
    assert.equal((await h.s.backups.readSystemRestoreNotice()).kind, 'CONTENT'); assert.match((await h.s.backups.readSystemRestoreNotice()).text, /原数据没有改动/);
    assert.equal(await h.s.backups.exportBackup(at), old); await h.s.backups.clearSystemRestoreNotice(); await h.system.importIncoming(); assert.equal(await h.s.backups.readSystemRestoreNotice(), null);
  }
});
test('promotion failure is success with existing explanation; rollback uncertainty quarantines and uses existing message', async () => {
  const h = await harness(); h.files.incoming = await source(); h.s.backupStore.failPromotePending = true;
  await h.system.importIncoming(); assert.equal(h.files.incoming, null); assert.match((await h.s.backups.readSystemRestoreNotice()).text, /尚未整理完成/);
  const r = await harness(s => new BackupService(failingAt(s.db, 'INSERT INTO task(', 1, { rollbackFailure: true }), s.digest, s.backupStore));
  r.files.incoming = await source(); await r.system.importIncoming(); assert.equal(r.files.incoming, null); assert.ok(r.files.failed);
  assert.match((await r.s.backups.readSystemRestoreNotice()).text, /数据可能不完整/);
});
test('environment and settlement failures preserve incoming without notice and can retry', async () => {
  for (const mode of ['read', 'settle', 'restore']) {
    const h = await harness(); h.files.incoming = await source(); const text = h.files.incoming;
    const settle = h.s.backups.settlePendingSnapshot.bind(h.s.backups);
    if (mode === 'read') h.files.failRead = true;
    if (mode === 'settle') h.s.backups.settlePendingSnapshot = async () => { throw Error('SETTLE'); };
    if (mode === 'restore') h.s.backupStore.failWritePending = true;
    await assert.rejects(h.system.importIncoming()); assert.equal(h.files.incoming, text); assert.equal(await h.s.backups.readSystemRestoreNotice(), null);
    assert.equal((await h.s.tasks.listTasks()).length, 0);
    h.files.failRead = false; h.s.backups.settlePendingSnapshot = settle; h.s.backupStore.failWritePending = false;
    await h.system.importIncoming(); assert.equal(h.files.incoming, null);
  }
});
test('commit-before-notice crash is repaired; cleanup failure keeps persisted success and logs', async () => {
  const h = await harness(); h.files.incoming = await source(); await h.s.backups.restore(h.files.incoming);
  const before = h.s.backupStore.before; h.files.failRemove = true; await h.system.importIncoming();
  assert.equal((await h.s.backups.readSystemRestoreNotice()).kind, 'SUCCESS'); assert.equal(h.s.backupStore.before, before); assert.equal(h.logs.length, 1);
  h.files.failRemove = false; await h.system.importIncoming(); assert.equal(h.files.incoming, null);
});
test('only resolved production database participates, including fallback launch arguments', () => {
  assert.equal(typeof setup.participatesInSystemBackup, 'function');
  for (const [requested, expected] of [['nianji-uitest-backup.db',false],[null,true],['bad.db',true],[23,true]]) {
    assert.equal(setup.participatesInSystemBackup(setup.databaseNameFor(requested, true)), expected);
  }
  assert.equal(setup.participatesInSystemBackup(setup.databaseNameFor('nianji-uitest-backup.db', false)), true);
});

test('real malformed and inconsistent incoming are quarantined without changing current records', async () => {
  const valid = JSON.parse(await source());
  valid.payload.dailyRecords.find(r => r.mode === 'SUBTASK').local_date = '2020-01-01';
  valid.payloadHashSha256 = createHash('sha256').update(canonicalJson(valid.payload)).digest('hex');
  for (const text of ['{', canonicalJson(valid)]) {
    const h = await harness(); const before = await h.s.backups.exportBackup(at); h.files.incoming = text;
    await h.system.importIncoming(); assert.equal(await h.s.backups.exportBackup(at), before);
    assert.equal(h.files.failed, text); assert.equal((await h.s.backups.readSystemRestoreNotice()).kind, 'CONTENT');
    assert.equal((await h.s.backups.readSystemRestoreNotice()).text, text === '{'
      ? '系统备份中的念迹数据没能恢复：文件格式不对。原数据没有改动。'
      : '系统备份中的念迹数据没能恢复：备份数据不一致。原数据没有改动。');
  }
});
test('notice persistence failure leaves committed incoming for a new service instance to repair', async () => {
  const h = await harness(); h.files.incoming = await source();
  h.s.backups.saveSystemRestoreNotice = async () => { throw Error('NOTICE_WRITE'); };
  await assert.rejects(h.system.importIncoming(), /NOTICE_WRITE/); assert.ok(h.files.incoming);
  assert.equal((await h.s.tasks.listTasks()).length, 2); assert.equal(await h.s.backups.readSystemRestoreNotice(), null);
  const { SystemBackup } = await import(path);
  const restartedBackup = new BackupService(h.s.db, h.s.digest, h.s.backupStore);
  const restarted = new SystemBackup(restartedBackup, h.files, h.s.clock, view.systemRestoreNoticeText, e => h.logs.push(e));
  const recovery = h.s.backupStore.before; await restarted.importIncoming();
  assert.equal(h.s.backupStore.before, recovery); assert.equal((await restartedBackup.readSystemRestoreNotice()).kind, 'SUCCESS'); assert.equal(h.files.incoming, null);
  await restartedBackup.clearSystemRestoreNotice(); await restarted.importIncoming(); assert.equal(await restartedBackup.readSystemRestoreNotice(), null);
});
test('failed-file rename failure keeps the content notice and logs without reporting environment failure', async () => {
  const h = await harness(); h.files.incoming = '{'; h.files.markIncomingFailed = async () => { throw Error('RENAME'); };
  await h.system.importIncoming(); assert.equal(h.files.incoming, '{'); assert.equal(h.logs.length, 1);
  assert.equal((await h.s.backups.readSystemRestoreNotice()).kind, 'CONTENT');
});
test('overlapping background and delayed publications use one staging slot in order', async () => {
  const h = await harness(); let release; let entered;
  const gate = new Promise(resolve => { release = resolve; }); const started = new Promise(resolve => { entered = resolve; });
  const write = h.files.writeStaging.bind(h.files); let count = 0;
  h.files.writeStaging = async text => { if (++count === 1) { entered(); await gate; } await write(text); };
  const first = h.system.refreshExport(); await started; await h.s.settings.setColorMode('DARK');
  const second = h.system.refreshExport(); release(); await Promise.all([first, second]);
  assert.equal(h.files.writes, 2); assert.equal(JSON.parse(h.files.published).payload.settings.color_mode, 'DARK');
  assert.deepEqual(h.files.locations, ['system-staging','system-backup','system-staging','system-backup']);
});
test('unreadable pending snapshot does not block system restore importIncoming', async () => {
  const h = await harness();
  h.s.backupStore.pending = '';
  h.files.incoming = await source();
  await h.system.importIncoming();
  assert.equal(h.s.backupStore.quarantined, '');
  assert.equal(h.files.incoming, null);
  assert.equal((await h.s.backups.readSystemRestoreNotice()).kind, 'SUCCESS');
});
test('corrupted previous system export is overwritten by refreshExport', async () => {
  const { s, files, system } = await harness();
  files.published = '';
  await system.refreshExport();
  assert.equal(files.writes, 1);
  await s.backups.inspect(files.published);
});
test('incoming failing a SQL unique constraint during restore is quarantined as CONTENT', async () => {
  const h = await harness(); const before = await h.s.backups.exportBackup(at);
  const b = JSON.parse(await source());
  b.payload.dailyRecords.push({ ...b.payload.dailyRecords[0], id: 'dup-record-id' });
  b.payloadHashSha256 = createHash('sha256').update(canonicalJson(b.payload)).digest('hex');
  const text = canonicalJson(b);
  h.files.incoming = text;
  await h.system.importIncoming();
  assert.equal(h.files.incoming, null);
  assert.equal(h.files.failed, text);
  assert.equal((await h.s.backups.readSystemRestoreNotice()).kind, 'CONTENT');
  assert.equal(await h.s.backups.exportBackup(at), before);
});
