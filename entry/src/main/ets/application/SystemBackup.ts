/** 应用进程独占数据库；系统扩展只搬运完整文件。 */
import { RuleViolation } from '../domain/DailyRecord';
import { BackupService, type SystemRestoreNoticeKind } from './BackupService';
import type { SystemBackupFiles } from './BackupPorts';
import type { Clock } from './Clock';
import { backupTimestamp } from './BackupTime';
import type { BackupHeader } from './BackupFormat';

/** 暂存路径必须在系统备份范围外；平台只在完整写入后原子替换发布文件。 */
export interface SystemExportPublication {
  writeStaging(text: string): Promise<void>;
  promoteStaging(): Promise<void>;
}
export async function publishSystemExport(files: SystemExportPublication, text: string): Promise<void> {
  await files.writeStaging(text);
  await files.promoteStaging();
}

const CONTENT_ERRORS: string[] = ['BACKUP_NOT_JSON', 'BACKUP_NOT_NIANJI', 'BACKUP_TOO_NEW', 'BACKUP_DAMAGED', 'BACKUP_INVALID', 'BACKUP_INCONSISTENT'];

export class SystemBackup {
  private readonly backup: BackupService;
  private readonly files: SystemBackupFiles;
  private readonly clock: Clock;
  private readonly formatNotice: (kind: SystemRestoreNoticeKind, error: Error | null) => string;
  private readonly log: (error: Error) => void;
  // 启动、后台与延迟发布可能相遇；同一发布暂存槽必须串行使用。
  private publicationTail: Promise<void> = Promise.resolve();

  constructor(backup: BackupService, files: SystemBackupFiles, clock: Clock,
    formatNotice: (kind: SystemRestoreNoticeKind, error: Error | null) => string, log: (error: Error) => void) {
    this.backup = backup; this.files = files; this.clock = clock; this.formatNotice = formatNotice; this.log = log;
  }

  refreshExport(): Promise<void> {
    const work = this.publicationTail.then(async (): Promise<void> => {
      const text = await this.backup.exportBackup(this.now());
      const old = await this.files.readExport();
      // 文件由本服务产生；inspect 核验摘要后再读取头部作比较，旧文件损坏则视为不同并覆盖。
      if (old !== null) {
        const currentHash = (JSON.parse(text) as BackupHeader).payloadHashSha256;
        let same: boolean = false;
        try {
          await this.backup.inspect(old);
          same = (JSON.parse(old) as BackupHeader).payloadHashSha256 === currentHash;
        } catch (_) {
          same = false;
        }
        if (same) return;
      }
      await this.files.writeExport(text);
    });
    this.publicationTail = work.then((): void => {}, (): void => {});
    return work;
  }

  /** 先补救手动恢复暂存，再消费本次系统恢复；环境错误交由启动方记录并留待重试。 */
  async importIncoming(): Promise<void> {
    await this.backup.settlePendingSnapshot();
    const incoming = await this.files.readIncoming();
    if (incoming === null) return;
    let kind: SystemRestoreNoticeKind = 'SUCCESS';
    let resultError: Error | null = null;
    let identical: boolean = false;
    try {
      await this.backup.inspect(incoming);
      const current = await this.backup.exportBackup(this.now());
      identical = (JSON.parse(incoming) as BackupHeader).payloadHashSha256 === (JSON.parse(current) as BackupHeader).payloadHashSha256;
      if (!identical) await this.backup.restore(incoming);
    } catch (error) {
      if (!(error instanceof RuleViolation)) throw error;
      const code = (error as RuleViolation).code;
      if (CONTENT_ERRORS.includes(code)) kind = 'CONTENT';
      else if (code === 'BACKUP_ROLLBACK_FAILED') kind = 'ROLLBACK';
      else if (code !== 'BACKUP_PROMOTE_FAILED') throw error;
      resultError = error as Error;
    }
    // 提交 → 持久提示 → 清理。摘要相同分支补偿提交后写提示前的进程中断。
    if (!identical || await this.backup.readSystemRestoreNotice() === null) {
      await this.backup.saveSystemRestoreNotice({ kind: kind, text: this.formatNotice(kind, resultError), at: this.now() });
    }
    try {
      if (kind === 'SUCCESS') await this.files.removeIncoming();
      else await this.files.markIncomingFailed();
    } catch (error) { this.log(error as Error); }
  }

  private now(): string { return backupTimestamp(new Date(this.clock.epochMs())); }
}
