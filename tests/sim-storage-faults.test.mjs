import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BackupRollbackError, BackupService } from '../entry/src/main/ets/application/BackupService.ts';
import { checkBackupDataset } from '../entry/src/main/ets/application/BackupDataset.ts';
import { DailyNoteService } from '../entry/src/main/ets/application/DailyNoteService.ts';
import { DailyRecordService } from '../entry/src/main/ets/application/DailyRecordService.ts';
import { prepareDatabase } from '../entry/src/main/ets/application/DatabaseSetup.ts';
import { DayQueryService } from '../entry/src/main/ets/application/DayQueryService.ts';
import { FreeChapterService } from '../entry/src/main/ets/application/FreeChapterService.ts';
import { ScriptureService } from '../entry/src/main/ets/application/ScriptureService.ts';
import { SequenceService } from '../entry/src/main/ets/application/SequenceService.ts';
import { SerialDatabase } from '../entry/src/main/ets/application/SerialDatabase.ts';
import { SettingsService } from '../entry/src/main/ets/application/SettingsService.ts';
import { StatsService } from '../entry/src/main/ets/application/StatsService.ts';
import { SystemBackup, publishSystemExport } from '../entry/src/main/ets/application/SystemBackup.ts';
import { TaskService } from '../entry/src/main/ets/application/TaskService.ts';
import { RuleViolation } from '../entry/src/main/ets/domain/DailyRecord.ts';
import { openNodeDatabase } from './support/node-sql.mjs';
import { fakeLunarPort, sequenceIds } from './support/fixture.mjs';
import { runDeterministicSimulation, SimRng } from './sim/engine.mjs';

const DIGEST = {
  async sha256Hex(text) {
    return createHash('sha256').update(text, 'utf8').digest('hex');
  },
};

function payloadHashOf(backupJson) {
  return JSON.parse(backupJson).payloadHashSha256;
}

function createDiskBackupStore(rootDir, faults) {
  const dir = join(rootDir, 'backups');
  const pending = join(dir, 'before-restore.pending.json');
  const temp = `${pending}.tmp`;
  const unreadable = join(dir, 'before-restore.unreadable.json');
  const before = join(dir, 'before-restore.json');
  const readOptional = path => (existsSync(path) ? readFileSync(path, 'utf8') : null);

  return {
    paths: { dir, pending, temp, unreadable, before },
    async writeUserFile(uri, text) {
      if (faults.failWriteUserFile) {
        faults.failWriteUserFile = false;
        throw new Error('ENOSPC_USER_FILE');
      }
      writeFileSync(uri, text, 'utf8');
    },
    async readUserFile(uri) {
      return readFileSync(uri, 'utf8');
    },
    async writePending(text) {
      if (faults.failWritePending) {
        faults.failWritePending = false;
        throw new Error('ENOSPC_PENDING');
      }
      mkdirSync(dir, { recursive: true });
      writeFileSync(temp, text, 'utf8');
      renameSync(temp, pending);
      if (faults.rollbackFailureAfterPending) {
        faults.rollbackFailureAfterPending = false;
        // Signal the active tx wrapper to force an uncertain rollback after pending was persisted.
        faults.triggerRollbackOnCommit = true;
      }
    },
    async readPending() {
      return readOptional(pending);
    },
    async promotePending() {
      if (faults.failPromotePending) {
        faults.failPromotePending = false;
        throw new Error('EIO_PROMOTE_PENDING');
      }
      renameSync(pending, before);
    },
    async discardPending() {
      if (existsSync(pending)) unlinkSync(pending);
      if (existsSync(temp)) unlinkSync(temp);
    },
    async quarantinePending() {
      renameSync(pending, unreadable);
    },
    async readBeforeRestore() {
      return readOptional(before);
    },
    injectCorruptPendingOnDisk(corruptText) {
      mkdirSync(dir, { recursive: true });
      writeFileSync(pending, corruptText, 'utf8');
    },
  };
}

function createDiskSystemBackupFiles(rootDir, faults) {
  const published = join(rootDir, 'system-backup');
  const staging = join(rootDir, 'system-staging');
  const restore = join(rootDir, 'system-restore');
  const exportFile = join(published, 'nianji-backup.json');
  const stageFile = join(staging, 'export.tmp');
  const incomingFile = join(restore, 'incoming.json');
  const failedFile = join(restore, 'failed.json');
  const readOptional = path => (existsSync(path) ? readFileSync(path, 'utf8') : null);

  const impl = {
    paths: { published, staging, restore, exportFile, stageFile, incomingFile, failedFile },
    async readExport() { return readOptional(exportFile); },
    async writeExport(text) { await publishSystemExport(impl, text); },
    async writeStaging(text) {
      if (faults.failSystemExport) {
        faults.failSystemExport = false;
        throw new Error('ENOSPC_SYSTEM_STAGING');
      }
      mkdirSync(staging, { recursive: true });
      writeFileSync(stageFile, text, 'utf8');
    },
    async promoteStaging() {
      mkdirSync(published, { recursive: true });
      renameSync(stageFile, exportFile);
    },
    async readIncoming() { return readOptional(incomingFile); },
    async removeIncoming() { if (existsSync(incomingFile)) unlinkSync(incomingFile); },
    async markIncomingFailed() { renameSync(incomingFile, failedFile); },
    async readFailed() { return readOptional(failedFile); },
    async removeFailed() { if (existsSync(failedFile)) unlinkSync(failedFile); },
    stageIncomingOnDisk(text) {
      mkdirSync(restore, { recursive: true });
      writeFileSync(incomingFile, text, 'utf8');
    },
    corruptPublishedExportOnDisk(text) {
      mkdirSync(published, { recursive: true });
      writeFileSync(exportFile, text, 'utf8');
    },
  };
  return impl;
}

function wrapFaultySqlDatabase(raw, faults) {
  const serial = new SerialDatabase(raw);
  const interceptOutsideTx = async (sql, args, forward) => {
    if (faults.sqliteBusyNext && /^\s*(?:INSERT|UPDATE|DELETE)\b/i.test(sql)) {
      faults.sqliteBusyNext = false;
      throw new Error('SQLITE_BUSY');
    }
    return forward(sql, args);
  };
  const interceptInTx = async (sql, args, forward) => {
    if (faults.rollbackFailureOnInsert && /^\s*INSERT\s+INTO\s+/i.test(sql)) {
      faults.rollbackFailureOnInsert = false;
      await forward('ROLLBACK', []);
      throw new Error('SIM_LOST_TX_FOR_ROLLBACK_ERROR');
    }
    if (faults.sqliteBusyNext && /^\s*(?:INSERT|UPDATE|DELETE)\b/i.test(sql)) {
      faults.sqliteBusyNext = false;
      throw new Error('SQLITE_BUSY');
    }
    return forward(sql, args);
  };

  return {
    query: (sql, args = []) => serial.query(sql, args),
    run: (sql, args = []) => interceptOutsideTx(sql, args, (s, a) => serial.run(s, a)),
    update: (sql, args = []) => interceptOutsideTx(sql, args, (s, a) => serial.update(s, a)),
    read: work => serial.read(work),
    transaction: work => serial.transaction(async tx => {
      const wrapped = {
        query: (sql, args = []) => tx.query(sql, args),
        run: (sql, args = []) => interceptInTx(sql, args, (s, a) => tx.run(s, a)),
        update: (sql, args = []) => interceptInTx(sql, args, (s, a) => tx.update(s, a)),
      };
      const out = await work(wrapped);
      if (faults.triggerRollbackOnCommit) {
        faults.triggerRollbackOnCommit = false;
        await tx.run('ROLLBACK', []);
        throw new Error('SIM_LOST_TX_AFTER_PENDING');
      }
      return out;
    }),
    close: () => raw.close(),
  };
}

async function openDiskRuntime(rootDir, dbPath, clock, faults, idGen) {
  const raw = openNodeDatabase(dbPath);
  await raw.run('PRAGMA journal_mode = WAL');
  await prepareDatabase(raw, idGen);
  const db = wrapFaultySqlDatabase(raw, faults);
  const lunar = fakeLunarPort();
  const settings = new SettingsService(db, clock);
  const backupStore = createDiskBackupStore(rootDir, faults);
  const systemFiles = createDiskSystemBackupFiles(rootDir, faults);
  const backups = new BackupService(db, DIGEST, backupStore);
  const systemLogs = [];
  const systemBackup = new SystemBackup(
    backups,
    systemFiles,
    clock,
    (kind, error) => `${kind}:${error?.message ?? 'ok'}`,
    error => { systemLogs.push(error.message); },
  );

  return {
    db,
    settings,
    backupStore,
    systemFiles,
    systemLogs,
    backups,
    systemBackup,
    scriptures: new ScriptureService(db, idGen, clock),
    tasks: new TaskService(db, idGen, clock, settings),
    records: new DailyRecordService(db, idGen, clock, settings),
    notes: new DailyNoteService(db, clock, settings),
    freeDays: new FreeChapterService(db, idGen, clock, settings),
    sequences: new SequenceService(db, idGen, clock, settings),
    days: new DayQueryService(db, settings, lunar),
    stats: new StatsService(db, settings, lunar),
  };
}

async function assertFullStorageInvariants(rt, expectedHash, today, expectedBeforeRestoreHash, opts = {}) {
  assert.equal(rt.systemLogs.length, 0, `unexpected system cleanup errors: ${rt.systemLogs.join('; ')}`);
  assert.equal(await rt.backupStore.readPending(), null, 'pending snapshot leaked on disk');
  assert.equal(existsSync(rt.backupStore.paths.temp), false, 'pending .tmp file leaked on disk');
  assert.equal(existsSync(rt.systemFiles.paths.stageFile), false, 'system-staging export.tmp leaked on disk');
  assert.equal(await rt.systemFiles.readIncoming(), null, 'unconsumed system incoming.json leaked on disk');

  if (expectedBeforeRestoreHash !== null) {
    const beforeText = await rt.backupStore.readBeforeRestore();
    assert.ok(beforeText !== null, 'before-restore.json disappeared from disk');
    assert.equal(payloadHashOf(beforeText), expectedBeforeRestoreHash, 'before-restore.json hash mismatch');
  }

  const fkErrors = await rt.db.query('PRAGMA foreign_key_check');
  assert.deepEqual(fkErrors, [], 'SQLite foreign_key_check detected integrity violation');

  if (opts.checkIntegrity) {
    const integrity = await rt.db.query('PRAGMA integrity_check');
    assert.deepEqual(integrity, [{ integrity_check: 'ok' }], 'SQLite PRAGMA integrity_check failed');
  }

  await rt.db.transaction(async tx => {
    await checkBackupDataset(tx);
  });

  const currentExport = await rt.backups.exportBackup('2026-12-01T10:00:00Z');
  const currentHash = payloadHashOf(currentExport);
  assert.equal(currentHash, expectedHash, 'persisted database hash diverged from authoritative model');

  const dayView = await rt.days.dayView(today);
  assert.equal(dayView.date, today);
  const statsView = await rt.stats.overview();
  assert.ok(statsView.recordedDays >= 0);
  assert.ok(statsView.reachedDays <= statsView.recordedDays);
  return currentExport;
}

export async function runStorageDstSeed(seed) {
  const rootDir = mkdtempSync(join(tmpdir(), `nianji-dst-${seed.toString(16)}-`));
  const dbPath = join(rootDir, 'nianji.db');
  const userExportPath = join(rootDir, 'manual-export.json');

  try {
    return await runDeterministicSimulation(seed, async ({ clock, rng, trace }) => {
      const faults = {
        sqliteBusyNext: false,
        rollbackFailureOnInsert: false,
        rollbackFailureAfterPending: false,
        triggerRollbackOnCommit: false,
        failWritePending: false,
        failPromotePending: false,
        failWriteUserFile: false,
        failSystemExport: false,
      };
      const clearFaults = () => {
        faults.sqliteBusyNext = false;
        faults.rollbackFailureOnInsert = false;
        faults.rollbackFailureAfterPending = false;
        faults.triggerRollbackOnCommit = false;
        faults.failWritePending = false;
        faults.failPromotePending = false;
        faults.failWriteUserFile = false;
        faults.failSystemExport = false;
      };
      const idGen = sequenceIds(`s${seed.toString(16)}`);

      let rt = await openDiskRuntime(rootDir, dbPath, clock, faults, idGen);
      let coldRestarts = 0;
      let coldRestartConsumedIncoming = 0;
      let restoresSucceeded = 0;
      let injectedFaultsHit = 0;
      let corruptRejected = 0;
      let systemImports = 0;
      let expectedHash = '';
      let expectedBeforeRestoreHash = null;

      const coldRestartFromDisk = async reason => {
        assert.equal(rt.systemLogs.length, 0, `systemLogs non-empty before cold restart (${reason}): ${rt.systemLogs.join('; ')}`);
        const hadIncoming = (await rt.systemFiles.readIncoming()) !== null;
        rt.db.close();
        clearFaults();
        coldRestarts += 1;
        rt = await openDiskRuntime(rootDir, dbPath, clock, faults, idGen);
        await rt.backups.settlePendingSnapshot();
        await rt.systemBackup.importIncoming();
        if (hadIncoming) coldRestartConsumedIncoming += 1;
        assert.equal(rt.systemLogs.length, 0, `unexpected system cleanup error during cold restart (${reason}): ${rt.systemLogs.join('; ')}`);
      };

      try {
        const scriptureId = await rt.scriptures.createScripture({
          title: '金刚经',
          segmentUnit: '分',
          chapterTitles: ['法会因由分', '善现启请分', '大乘正宗分', '妙行无住分'],
        });
        const chapters = (await rt.scriptures.getScripture(scriptureId)).scripture.chapters.map(c => c.id);
        const baseDef = {
          kind: 'COUNT', name: '早课持咒', unit: '遍',
          scriptureId: null, fixedChapterId: null,
          baselineQuantity: 10, baselineBooks: 0, baselineProgress: 0, longGoal: 500,
        };
        const countTaskId = await rt.tasks.createTask({
          definition: baseDef,
          activeFrom: '2026-11-01',
          goal: { dailyTarget: 10, subtasks: [] },
          newScripture: null,
        });
        const seqTaskId = await rt.tasks.createTask({
          definition: { ...baseDef, kind: 'SEQUENTIAL', name: '通读金刚经', unit: null, scriptureId, baselineQuantity: 0, longGoal: 5 },
          activeFrom: '2026-11-01',
          goal: { dailyTarget: null, subtasks: [] },
          newScripture: null,
        });

        const initialSnapshot = await rt.backups.exportBackup(clock.isoTimestamp());
        expectedHash = payloadHashOf(initialSnapshot);
        const validSnapshots = [initialSnapshot];

        for (let step = 1; step <= 42; step++) {
          if (rng.chance(0.45)) clock.advanceDays(1);
          else clock.advanceHours(rng.int(1, 5));
          const today = await rt.settings.today();
          const op = step % 7 === 0 ? 'restore-manual'
            : step % 11 === 0 ? 'system-backup'
            : step % 13 === 0 ? 'cold-restart'
            : rng.pick(['record-count', 'record-seq', 'record-free', 'note', 'schedule-pause', 'restore-manual', 'system-backup', 'corrupt-restore']);

          let checkIntegrity = false;

          if (op === 'record-count') {
            const existing = await rt.records.getDailyRecord(countTaskId, today);
            const prevQty = existing?.entry?.mode === 'DIRECT' ? existing.entry.quantity : null;
            let qty = rng.int(1, 50);
            if (qty === prevQty) qty = (qty % 50) + 1;
            const injectBusy = rng.chance(0.28);
            trace.record(step, 'record-count', `today=${today} qty=${qty} busy=${injectBusy}`);
            faults.sqliteBusyNext = injectBusy;
            try {
              if (injectBusy) {
                await assert.rejects(
                  () => rt.records.setDailyQuantity({ taskId: countTaskId, date: today, expected: existing?.version ?? null }, qty),
                  err => err instanceof Error && err.message === 'SQLITE_BUSY',
                );
                injectedFaultsHit += 1;
              } else {
                await rt.records.setDailyQuantity({ taskId: countTaskId, date: today, expected: existing?.version ?? null }, qty);
                const readBack = await rt.records.getDailyRecord(countTaskId, today);
                assert.equal(readBack?.entry?.mode, 'DIRECT');
                assert.equal(readBack?.entry?.quantity, qty);
                const snap = await rt.backups.exportBackup(clock.isoTimestamp());
                expectedHash = payloadHashOf(snap);
                validSnapshots.push(snap);
              }
            } finally {
              clearFaults();
            }
          } else if (op === 'record-seq') {
            const dayRow = await rt.days.dayView(today);
            const curSeq = dayRow.tasks.find(t => t.taskId === seqTaskId)?.actual ?? 0;
            let qty = rng.int(1, 3);
            if (qty === curSeq) qty = (qty % 3) + 1;
            const injectBusy = rng.chance(0.25);
            trace.record(step, 'record-seq', `today=${today} qty=${qty} busy=${injectBusy}`);
            const preview = await rt.sequences.previewDay(seqTaskId, today, qty);
            faults.sqliteBusyNext = injectBusy;
            try {
              if (injectBusy) {
                await assert.rejects(
                  () => rt.sequences.confirmEdit(preview, true),
                  err => err instanceof Error && err.message === 'SQLITE_BUSY',
                );
                injectedFaultsHit += 1;
              } else {
                await rt.sequences.confirmEdit(preview, true);
                const snap = await rt.backups.exportBackup(clock.isoTimestamp());
                expectedHash = payloadHashOf(snap);
                validSnapshots.push(snap);
              }
            } finally {
              clearFaults();
            }
          } else if (op === 'record-free') {
            const existing = await rt.freeDays.getFreeChapterDay(scriptureId, today);
            const ch = rng.pick(chapters);
            const repeat = rng.int(1, 3);
            trace.record(step, 'record-free', `today=${today} ch=${ch} repeat=${repeat}`);
            await rt.freeDays.replaceFreeChapterDay(
              { scriptureId, date: today, expected: existing?.version ?? null },
              [{ chapterId: ch, repeatCount: repeat }],
            );
            const snap = await rt.backups.exportBackup(clock.isoTimestamp());
            expectedHash = payloadHashOf(snap);
            validSnapshots.push(snap);
          } else if (op === 'note') {
            const content = rng.chance(0.2) ? '' : `第${step}步回向吉祥`;
            trace.record(step, 'note', `today=${today} empty=${content === ''}`);
            await rt.notes.setNote(today, content);
            assert.equal(await rt.notes.getNote(today), content === '' ? null : content);
            const snap = await rt.backups.exportBackup(clock.isoTimestamp());
            expectedHash = payloadHashOf(snap);
            validSnapshots.push(snap);
          } else if (op === 'schedule-pause') {
            const kind = rng.pick(['weekly', 'every-day', 'lunar', 'day-start']);
            trace.record(step, 'schedule-pause', `today=${today} kind=${kind}`);
            if (kind === 'weekly') {
              await rt.tasks.changeSchedule(countTaskId, { kind: 'WEEKLY', weekdays: [1, 3, 5] }, 'TOMORROW');
            } else if (kind === 'every-day') {
              await rt.tasks.changeSchedule(countTaskId, { kind: 'EVERY_DAY' }, 'TOMORROW');
            } else if (kind === 'lunar') {
              await rt.tasks.changeSchedule(countTaskId, { kind: 'LUNAR_FIRST_FIFTEENTH' }, 'TOMORROW');
            } else {
              await rt.settings.setDayStartHour(rng.pick([0, 3, 4]));
            }
            const snap = await rt.backups.exportBackup(clock.isoTimestamp());
            expectedHash = payloadHashOf(snap);
            validSnapshots.push(snap);
          } else if (op === 'restore-manual') {
            const targetSnap = rng.pick(validSnapshots);
            const targetHash = payloadHashOf(targetSnap);
            const preRestoreHash = expectedHash;
            const faultMode = rng.pick([
              'clean',
              'fail-write-user-file',
              'fail-write-pending',
              'fail-promote-pending',
              'rollback-before-pending',
              'rollback-after-pending',
              'corrupt-pending-before',
            ]);
            trace.record(step, 'restore-manual', `mode=${faultMode} target=${targetHash.slice(0, 8)}`);

            if (faultMode === 'fail-write-user-file') {
              faults.failWriteUserFile = true;
              await assert.rejects(() => rt.backupStore.writeUserFile(userExportPath, targetSnap), /ENOSPC_USER_FILE/);
              injectedFaultsHit += 1;
              clearFaults();
            }

            await rt.backupStore.writeUserFile(userExportPath, targetSnap);
            const diskSnap = await rt.backupStore.readUserFile(userExportPath);
            assert.equal(diskSnap, targetSnap);

            const corruptPendingText = `{"format":"nianji-backup","corruptStep":${step}`;
            try {
              if (faultMode === 'corrupt-pending-before') {
                rt.backupStore.injectCorruptPendingOnDisk(corruptPendingText);
                await rt.backups.restore(diskSnap);
                assert.equal(existsSync(rt.backupStore.paths.unreadable), true, 'corrupt pending was not quarantined');
                assert.equal(readFileSync(rt.backupStore.paths.unreadable, 'utf8'), corruptPendingText);
                expectedHash = targetHash;
                expectedBeforeRestoreHash = preRestoreHash;
                restoresSucceeded += 1;
              } else if (faultMode === 'clean' || faultMode === 'fail-write-user-file') {
                await rt.backups.restore(diskSnap);
                expectedHash = targetHash;
                expectedBeforeRestoreHash = preRestoreHash;
                restoresSucceeded += 1;
              } else if (faultMode === 'fail-write-pending') {
                faults.failWritePending = true;
                await assert.rejects(
                  () => rt.backups.restore(diskSnap),
                  err => err instanceof RuleViolation && err.code === 'BACKUP_SAVE_CURRENT_FAILED',
                );
                injectedFaultsHit += 1;
              } else if (faultMode === 'fail-promote-pending') {
                faults.failPromotePending = true;
                await assert.rejects(
                  () => rt.backups.restore(diskSnap),
                  err => err instanceof RuleViolation && err.code === 'BACKUP_PROMOTE_FAILED',
                );
                injectedFaultsHit += 1;
                expectedHash = targetHash;
                restoresSucceeded += 1;
                await coldRestartFromDisk('settle-after-promote-fail');
                checkIntegrity = true;
                if (preRestoreHash !== targetHash) {
                  expectedBeforeRestoreHash = preRestoreHash;
                }
              } else if (faultMode === 'rollback-before-pending' || faultMode === 'rollback-after-pending') {
                if (faultMode === 'rollback-before-pending') faults.rollbackFailureOnInsert = true;
                else faults.rollbackFailureAfterPending = true;
                await assert.rejects(
                  () => rt.backups.restore(diskSnap),
                  err => err instanceof BackupRollbackError && err.code === 'BACKUP_ROLLBACK_FAILED' && err.recoverySaved === true,
                );
                injectedFaultsHit += 1;
                expectedBeforeRestoreHash = preRestoreHash;
                await coldRestartFromDisk(`recover-after-${faultMode}`);
                checkIntegrity = true;
              }
            } finally {
              clearFaults();
            }
          } else if (op === 'corrupt-restore') {
            const badText = rng.pick([
              '{broken json',
              JSON.stringify({ ...JSON.parse(validSnapshots[0]), payloadHashSha256: '0'.repeat(64) }),
              JSON.stringify({ format: 'wrong', backupFormatVersion: 1 }),
            ]);
            trace.record(step, 'corrupt-restore', `len=${badText.length}`);
            await assert.rejects(
              () => rt.backups.restore(badText),
              err => err instanceof RuleViolation && /^BACKUP_/.test(err.code),
            );
            corruptRejected += 1;
          } else if (op === 'system-backup') {
            const mode = rng.pick(['export-then-import-valid', 'import-via-cold-restart', 'import-corrupt', 'export-enospc']);
            trace.record(step, 'system-backup', `mode=${mode}`);
            if (mode === 'export-enospc') {
              const prevPublished = await rt.systemFiles.readExport();
              if (prevPublished !== null && payloadHashOf(prevPublished) === expectedHash) {
                // Verify idempotent short-circuit when published export already matches current payload.
                faults.failSystemExport = true;
                await rt.systemBackup.refreshExport();
                assert.equal(faults.failSystemExport, true, 'identical payload should short-circuit without touching staging');
                // Corrupt previous published export so refreshExport must rewrite and hit ENOSPC.
                rt.systemFiles.corruptPublishedExportOnDisk('{corrupted-prev-export');
              } else {
                faults.failSystemExport = true;
              }
              await assert.rejects(() => rt.systemBackup.refreshExport(), /ENOSPC_SYSTEM_STAGING/);
              injectedFaultsHit += 1;
              clearFaults();
              await rt.systemBackup.refreshExport();
              const published = await rt.systemFiles.readExport();
              assert.ok(published !== null && payloadHashOf(published) === expectedHash);
              assert.equal(existsSync(rt.systemFiles.paths.stageFile), false);
            } else if (mode === 'import-corrupt') {
              const corruptIncoming = `{"format":"nianji-backup","brokenAtStep":${step}`;
              rt.systemFiles.stageIncomingOnDisk(corruptIncoming);
              await rt.systemBackup.importIncoming();
              const notice = await rt.backups.readSystemRestoreNotice();
              assert.equal(notice?.kind, 'CONTENT');
              assert.equal(await rt.systemFiles.readIncoming(), null);
              assert.equal(await rt.systemFiles.readFailed(), corruptIncoming);
              corruptRejected += 1;
              systemImports += 1;
            } else {
              // Exercise real published system-backup file export -> readback -> incoming restore loop.
              await rt.systemBackup.refreshExport();
              const publishedText = await rt.systemFiles.readExport();
              assert.ok(publishedText !== null);
              await rt.backups.inspect(publishedText);
              const chosen = rng.chance(0.5) ? publishedText : rng.pick(validSnapshots);
              const preHash = expectedHash;
              const chosenHash = payloadHashOf(chosen);
              const priorNotice = await rt.backups.readSystemRestoreNotice();
              rt.systemFiles.stageIncomingOnDisk(chosen);
              if (mode === 'import-via-cold-restart') {
                await coldRestartFromDisk('consume-incoming-on-boot');
                checkIntegrity = true;
              } else {
                await rt.systemBackup.importIncoming();
              }
              expectedHash = chosenHash;
              if (preHash !== chosenHash) expectedBeforeRestoreHash = preHash;
              const notice = await rt.backups.readSystemRestoreNotice();
              if (preHash === chosenHash && priorNotice !== null) {
                assert.deepEqual(notice, priorNotice);
              } else {
                assert.equal(notice?.kind, 'SUCCESS');
              }
              systemImports += 1;
              restoresSucceeded += 1;
            }
          } else if (op === 'cold-restart') {
            trace.record(step, 'cold-restart', 'genuine sqlite.close() + disk reopen');
            await coldRestartFromDisk('scheduled-crash');
            checkIntegrity = true;
          }

          await assertFullStorageInvariants(rt, expectedHash, today, expectedBeforeRestoreHash, { checkIntegrity });
        }

        // Final mandatory genuine cold restart from disk with full SQLite integrity check.
        await coldRestartFromDisk('final-audit');
        const finalToday = await rt.settings.today();
        const finalExport = await assertFullStorageInvariants(rt, expectedHash, finalToday, expectedBeforeRestoreHash, { checkIntegrity: true });

        const summary = await rt.backups.inspect(finalExport);
        assert.ok(summary.taskCount >= 2);

        // Non-vacuous simulation coverage guards.
        assert.ok(coldRestarts >= 3, `vacuous DST: coldRestarts=${coldRestarts}`);
        assert.ok(restoresSucceeded >= 2, `vacuous DST: restoresSucceeded=${restoresSucceeded}`);
        assert.ok(injectedFaultsHit >= 3, `vacuous DST: injectedFaultsHit=${injectedFaultsHit}`);
        assert.ok(corruptRejected >= 2, `vacuous DST: corruptRejected=${corruptRejected}`);
        assert.ok(systemImports >= 2, `vacuous DST: systemImports=${systemImports}`);
        return { coldRestarts, coldRestartConsumedIncoming, restoresSucceeded, injectedFaultsHit, corruptRejected, systemImports };
      } finally {
        rt.db.close();
      }
    });
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
}

if (!new URL(import.meta.url).searchParams.has('guard-only')) {
  test('L5 DST engine is deterministic, validates arguments, and reports SEED + replay tail on failure', async () => {
    const sample = seed => runDeterministicSimulation(seed, ({ clock, rng, trace }) => {
      const seq = [];
      for (let i = 1; i <= 6; i++) {
        clock.advanceHours(rng.int(1, 24));
        const v = rng.int(1, 1000);
        trace.record(i, 'sample', `v=${v}`);
        seq.push(`${clock.isoTimestamp()}:${v}`);
      }
      return seq;
    });
    assert.deepEqual(sample(0xCAFEBABE), sample(0xCAFEBABE));
    assert.notDeepEqual(sample(0xCAFEBABE), sample(0xDEADBEEF));

    assert.throws(() => new SimRng(Number.NaN), /SIM_INVALID_SEED/);
    assert.throws(() => new SimRng(undefined), /SIM_INVALID_SEED/);
    assert.throws(() => new SimRng(1).int(5, 3), /SIM_INVALID_RANGE/);
    assert.throws(() => new SimRng(1).pick([]), /SIM_EMPTY_PICK_LIST/);

    await assert.rejects(
      () => runDeterministicSimulation(0x00A1B2C3, async ({ trace }) => {
        trace.record(1, 'write', 'ok');
        trace.record(2, 'crash', 'injected');
        throw new Error('BOOM');
      }),
      err => /SIM_FAILURE \[SEED=0x00a1b2c3\]: BOOM/.test(err.message) && /#2 crash \(injected\)/.test(err.message),
    );
  });

  test('L5 deterministic on-disk fault simulation: real SQLite + disk backup/system-backup + cold crash restarts uphold zero-data-loss invariants', async () => {
    const SEEDS = [0x10A1B2C3, 0x20D4E5F6, 0x30998877];
    let totalColdIncoming = 0;
    for (const seed of SEEDS) {
      const stats = await runStorageDstSeed(seed);
      totalColdIncoming += stats.coldRestartConsumedIncoming;
    }
    assert.ok(totalColdIncoming >= 1, 'expected at least one seed to consume staged incoming.json across cold restart');
  });

  test('L5 DST invariant audit catches silent database tampering and reports SEED (negative test)', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'nianji-dst-neg-'));
    const dbPath = join(rootDir, 'nianji.db');
    try {
      await assert.rejects(
        () => runDeterministicSimulation(0x55AA1234, async ({ clock, trace }) => {
          const faults = {};
          const rt = await openDiskRuntime(rootDir, dbPath, clock, faults, sequenceIds('neg'));
          try {
            const today = await rt.settings.today();
            await rt.notes.setNote(today, '初始回向');
            const snap = await rt.backups.exportBackup(clock.isoTimestamp());
            const expectedHash = payloadHashOf(snap);
            trace.record(1, 'tamper', 'silent SQL mutation bypassing model');
            await rt.db.run('UPDATE daily_note SET content = ? WHERE local_date = ?', ['被静默改写', today]);
            await assertFullStorageInvariants(rt, expectedHash, today, null);
          } finally {
            rt.db.close();
          }
        }),
        err => /SIM_FAILURE \[SEED=0x55aa1234\]/.test(err.message) && /diverged from authoritative model/.test(err.message),
      );
    } finally {
      rmSync(rootDir, { recursive: true, force: true });
    }
  });
}
