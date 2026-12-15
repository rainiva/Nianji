/** 整库备份的所有者；快照与替换共用一个排队事务。 */
import { RuleViolation } from '../domain/DailyRecord';
import { SCHEMA_VERSION } from '../domain/Schema';
import { checkBackupDataset } from './BackupDataset';
import { BACKUP_FORMAT, BACKUP_FORMAT_VERSION, BACKUP_TABLES, canonicalJson, type BackupDocument, type BackupPayload, type BackupSummary } from './BackupFormat';
import { backupSummary, isBackupTime, parseBackup } from './BackupInspect';
import type { BackupStore, Digest } from './BackupPorts';
import { SETTING_KEYS, writeMeta, writeMetaIn } from './SettingsService';
import { SqlConstraintError, SqlRollbackError, type SqlDatabase, type SqlExecutor, type SqlRow, type SqlValue } from './SqlPort';

export type SystemRestoreNoticeKind = 'SUCCESS' | 'CONTENT' | 'ROLLBACK';
export interface SystemRestoreNotice { kind: SystemRestoreNoticeKind; text: string; at: string; }

/** 保留事务与回滚两处失败，供诊断回滚结果不确定的情况。 */
export class BackupRollbackError extends RuleViolation {
  readonly transactionError: SqlRollbackError;
  readonly recoverySaved: boolean;
  constructor(error: SqlRollbackError, recoverySaved: boolean) {
    super('BACKUP_ROLLBACK_FAILED', error.message);
    this.transactionError = error; this.recoverySaved = recoverySaved;
  }
}

export class BackupService {
  private readonly db: SqlDatabase;
  private readonly digest: Digest;
  private readonly store: BackupStore;
  // 暂存文件的独占期延续到提交后的替换完成，不能只依赖数据库事务队列。
  private recoveryTail: Promise<void> = Promise.resolve();

  constructor(db: SqlDatabase, digest: Digest, store: BackupStore) {
    this.db = db; this.digest = digest; this.store = store;
  }

  async exportBackup(exportedAt: string): Promise<string> {
    if (!isBackupTime(exportedAt)) throw new RuleViolation('BACKUP_INVALID', '备份时间不正确');
    return this.db.transaction((tx): Promise<string> => this.snapshotIn(tx, exportedAt));
  }

  /** 仅在所选文件写入并读回核对成功后调用。 */
  async markExported(exportedAt: string): Promise<void> {
    if (!isBackupTime(exportedAt)) throw new RuleViolation('BACKUP_INVALID', '导出时间不正确');
    await writeMeta(this.db, 'last_export_at', exportedAt);
  }

  async lastExport(): Promise<string | null> {
    const rows = await this.db.query("SELECT value FROM app_meta WHERE key = 'last_export_at'");
    return rows.length === 0 ? null : String(rows[0]['value']);
  }

  /** 本机提示和导出时间一样，不属于 payload；整库替换只更新业务设置。 */
  async readSystemRestoreNotice(): Promise<SystemRestoreNotice | null> {
    const rows = await this.db.query("SELECT value FROM app_meta WHERE key = 'system_restore_notice'");
    return rows.length === 0 ? null : JSON.parse(String(rows[0]['value'])) as SystemRestoreNotice;
  }

  async saveSystemRestoreNotice(notice: SystemRestoreNotice): Promise<void> {
    await writeMeta(this.db, 'system_restore_notice', JSON.stringify(notice));
  }

  async clearSystemRestoreNotice(): Promise<void> {
    await this.db.run("DELETE FROM app_meta WHERE key = 'system_restore_notice'");
  }

  async inspect(text: string): Promise<BackupSummary> {
    return backupSummary(await parseBackup(text, this.digest));
  }

  restore(text: string): Promise<void> {
    return this.recoveryWork((): Promise<void> => this.restoreOne(text));
  }

  private async restoreOne(text: string): Promise<void> {
    const incoming = await parseBackup(text, this.digest);
    let snapshot: string | null = null;
    let pendingWritten: boolean = false;
    try {
      await this.db.transaction(async (tx): Promise<void> => {
        // 在同一次排队事务中先处理上次崩溃留下的暂存，避免覆盖恢复依据。
        await this.settleIn(tx);
        snapshot = await this.snapshotIn(tx, new Date().toISOString());
        await this.replaceIn(tx, incoming);
        try { await checkBackupDataset(tx); }
        catch (error) { throw new RuleViolation('BACKUP_INCONSISTENT', error instanceof Error ? error.message : String(error)); }
        try { await this.store.writePending(snapshot as string); pendingWritten = true; }
        catch (_) { throw new RuleViolation('BACKUP_SAVE_CURRENT_FAILED', '恢复前的数据未能另存'); }
      });
    } catch (error) {
      if (error instanceof SqlRollbackError) {
        // 回滚结果不确定时，不能丢弃事务内唯一已知完整的快照。
        let recoverySaved: boolean = pendingWritten;
        if (snapshot !== null) {
          try {
            if (!pendingWritten) await this.store.writePending(snapshot);
            recoverySaved = true;
            await this.store.promotePending();
          } catch (_) { /* 文件保存也失败时仍保留回滚异常；已写入的暂存仍可恢复。 */ }
        }
        throw new BackupRollbackError(error, recoverySaved);
      }
      if (snapshot !== null) await this.store.discardPending();
      if (error instanceof SqlConstraintError) throw new RuleViolation('BACKUP_INCONSISTENT', error.message);
      if (error instanceof RuleViolation) throw error;
      throw new RuleViolation('BACKUP_RESTORE_FAILED', error instanceof Error ? error.message : String(error));
    }
    try { await this.store.promotePending(); }
    catch (_) { throw new RuleViolation('BACKUP_PROMOTE_FAILED', '数据已恢复；恢复前的数据仍在暂存文件中'); }
  }

  /** 用数据摘要判断快照保存至替换之间的崩溃状态，不依赖元数据时间。 */
  settlePendingSnapshot(): Promise<void> {
    return this.recoveryWork(async (): Promise<void> => {
      if (await this.store.readPending() === null) return;
      await this.db.transaction((tx): Promise<void> => this.settleIn(tx));
    });
  }

  private recoveryWork(work: () => Promise<void>): Promise<void> {
    const result = this.recoveryTail.then(work);
    this.recoveryTail = result.then((): void => {}, (): void => {});
    return result;
  }

  private async settleIn(tx: SqlExecutor): Promise<void> {
    const pendingText = await this.store.readPending();
    if (pendingText === null) return;
    let pending: BackupDocument;
    try { pending = await parseBackup(pendingText, this.digest); }
    catch (error) {
      if (error instanceof RuleViolation) { await this.store.quarantinePending(); return; }
      throw error;
    }
    const current = await parseBackup(await this.snapshotIn(tx, new Date().toISOString()), this.digest);
    if (pending.payloadHashSha256 === current.payloadHashSha256) await this.store.discardPending();
    else await this.store.promotePending();
  }

  private async snapshotIn(tx: SqlExecutor, exportedAt: string): Promise<string> {
    const arrays: Record<string, SqlRow[]> = {};
    for (const spec of BACKUP_TABLES) {
      const primary = spec.columns.filter((column): boolean => column.pk > 0).sort((a, b): number => a.pk - b.pk);
      arrays[spec.key] = await tx.query(`SELECT ${spec.columns.map((column): string => column.name).join(', ')} FROM ${spec.table} ORDER BY ${primary.map((column): string => column.name).join(', ')}`);
    }
    const positions = await tx.query('SELECT id FROM scripture ORDER BY rowid');
    for (const row of arrays['scriptures']) row['list_position'] = positions.findIndex((position: SqlRow): boolean => position['id'] === row['id']) + 1;
    const settings: Record<string, string> = {};
    for (const key of SETTING_KEYS) {
      const rows = await tx.query('SELECT value FROM app_meta WHERE key = ?', [key]);
      if (rows.length > 0) settings[key] = String(rows[0]['value']);
    }
    const payload: BackupPayload = { scriptures: arrays['scriptures'], chapters: arrays['chapters'], tasks: arrays['tasks'],
      goalVersions: arrays['goalVersions'], longGoalHistory: arrays['longGoalHistory'],
      scheduleVersions: arrays['scheduleVersions'], pauses: arrays['pauses'], dailyNotes: arrays['dailyNotes'],
      dailyRecords: arrays['dailyRecords'], subtaskDetails: arrays['subtaskDetails'],
      freeDays: arrays['freeDays'], freeItems: arrays['freeItems'], settings: settings };
    const dataset = await tx.query("SELECT value FROM app_meta WHERE key = 'dataset_id'");
    const document: BackupDocument = { format: BACKUP_FORMAT, backupFormatVersion: BACKUP_FORMAT_VERSION, schemaVersion: SCHEMA_VERSION,
      datasetId: String(dataset[0]['value']), exportedAt: exportedAt, payloadHashSha256: await this.digest.sha256Hex(canonicalJson(payload)), payload: payload };
    return canonicalJson(document);
  }

  private async replaceIn(tx: SqlExecutor, backup: BackupDocument): Promise<void> {
    const tables = BACKUP_TABLES.slice().reverse();
    for (const spec of tables) await tx.run(`DELETE FROM ${spec.table}`);
    for (const key of SETTING_KEYS) await tx.run('DELETE FROM app_meta WHERE key = ?', [key]);
    const arrays = backup.payload as Object as Record<string, SqlRow[]>;
    for (const spec of BACKUP_TABLES) {
      const rows = arrays[spec.key].slice();
      if (spec.key === 'scriptures') rows.sort((a: SqlRow, b: SqlRow): number => Number(a['list_position']) - Number(b['list_position']));
      const columns = spec.columns.map((column): string => column.name);
      for (const row of rows) {
        const values: SqlValue[] = columns.map((column: string): SqlValue => row[column]);
        await tx.run(`INSERT INTO ${spec.table}(${columns.join(', ')}) VALUES (${columns.map((): string => '?').join(', ')})`, values);
      }
    }
    for (const key of Object.keys(backup.payload.settings)) await writeMetaIn(tx, key, backup.payload.settings[key]);
    await writeMetaIn(tx, 'dataset_id', backup.datasetId);
  }
}
