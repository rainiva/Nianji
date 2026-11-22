import { fileIo } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import type { SystemBackupFiles } from '../application/BackupPorts';
import { publishSystemExport, SystemExportPublication } from '../application/SystemBackup';

/** 应用级目录：系统只采集已发布文件，暂存与恢复输入始终在采集范围外。 */
export class SystemBackupDir implements SystemBackupFiles, SystemExportPublication {
  private readonly published: string;
  private readonly staging: string;
  private readonly restore: string;

  constructor(filesDir: string) {
    this.published = `${filesDir}/system-backup`;
    this.staging = `${filesDir}/system-staging`;
    this.restore = `${filesDir}/system-restore`;
  }

  async readExport(): Promise<string | null> { return this.readOptional(`${this.published}/nianji-backup.json`); }
  async writeExport(text: string): Promise<void> { await publishSystemExport(this, text); }
  async writeStaging(text: string): Promise<void> {
    this.ensureDirectory(this.staging);
    const bytes = util.TextEncoder.create('utf-8').encodeInto(text);
    const file = fileIo.openSync(`${this.staging}/export.tmp`,
      fileIo.OpenMode.WRITE_ONLY | fileIo.OpenMode.CREATE | fileIo.OpenMode.TRUNC);
    try {
      // 必须按 UTF-8 字节数核对；字符数会把中文文件的短写误判成完整写入。
      if (fileIo.writeSync(file.fd, bytes.buffer) !== bytes.byteLength) throw new Error('Incomplete system backup write');
      fileIo.fsyncSync(file.fd);
    } finally { fileIo.closeSync(file); }
  }
  async promoteStaging(): Promise<void> {
    this.ensureDirectory(this.published);
    fileIo.renameSync(`${this.staging}/export.tmp`, `${this.published}/nianji-backup.json`);
  }
  async readIncoming(): Promise<string | null> { return this.readOptional(`${this.restore}/incoming.json`); }
  async removeIncoming(): Promise<void> { this.removeOptional(`${this.restore}/incoming.json`); }
  async markIncomingFailed(): Promise<void> {
    fileIo.renameSync(`${this.restore}/incoming.json`, `${this.restore}/failed.json`);
  }
  async readFailed(): Promise<string | null> { return this.readOptional(`${this.restore}/failed.json`); }
  async removeFailed(): Promise<void> { this.removeOptional(`${this.restore}/failed.json`); }

  private ensureDirectory(path: string): void { if (!fileIo.accessSync(path)) fileIo.mkdirSync(path, true); }
  private readOptional(path: string): string | null {
    return fileIo.accessSync(path) ? fileIo.readTextSync(path, { encoding: 'utf-8' }) : null;
  }
  private removeOptional(path: string): void { if (fileIo.accessSync(path)) fileIo.unlinkSync(path); }
}
