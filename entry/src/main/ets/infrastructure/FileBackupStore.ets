import { fileIo } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import type { BackupStore } from '../application/BackupPorts';
import { RuleViolation } from '../domain/DailyRecord';

/** 用户 URI 只做完整写入与回读；沙箱快照通过重命名发布，保留上一格直至替换成功。 */
export class FileBackupStore implements BackupStore {
  private readonly directory: string;
  private readonly pending: string;
  private readonly unreadable: string;
  private readonly before: string;

  constructor(filesDir: string) {
    this.directory = `${filesDir}/backups`;
    this.pending = `${this.directory}/before-restore.pending.json`;
    this.unreadable = `${this.directory}/before-restore.unreadable.json`;
    this.before = `${this.directory}/before-restore.json`;
  }

  async writeUserFile(uri: string, text: string): Promise<void> {
    try {
      this.writeComplete(uri, text);
      const saved = await this.readUserFile(uri);
      if (saved !== text) {
        throw new Error('Backup readback differs');
      }
    } catch (_) {
      // 用户 URI 打开时已经截断；失败不能宣称原文件仍完整，也不能标记已导出。
      throw new RuleViolation('BACKUP_EXPORT_FAILED', '导出没有完成，这个文件可能不完整，请重新导出');
    }
  }

  async readUserFile(uri: string): Promise<string> {
    return this.readComplete(uri);
  }

  async writePending(text: string): Promise<void> {
    if (!fileIo.accessSync(this.directory)) fileIo.mkdirSync(this.directory, true);
    const temporary = `${this.pending}.tmp`;
    this.writeComplete(temporary, text);
    // 临时文件关闭后再发布；进程中断时只可能留下完整的 pending 或未发布的 tmp。
    fileIo.renameSync(temporary, this.pending);
  }

  async readPending(): Promise<string | null> {
    return this.readOptional(this.pending);
  }

  async promotePending(): Promise<void> {
    // 两个路径均在同一沙箱目录；不先删除旧文件，避免替换失败丢失上一格。
    fileIo.renameSync(this.pending, this.before);
  }

  async discardPending(): Promise<void> {
    if (fileIo.accessSync(this.pending)) fileIo.unlinkSync(this.pending);
    const temporary = `${this.pending}.tmp`;
    if (fileIo.accessSync(temporary)) fileIo.unlinkSync(temporary);
  }

  async quarantinePending(): Promise<void> {
    fileIo.renameSync(this.pending, this.unreadable);
  }

  async readBeforeRestore(): Promise<string | null> {
    return this.readOptional(this.before);
  }

  private readOptional(path: string): string | null {
    return fileIo.accessSync(path) ? this.readComplete(path) : null;
  }

  private writeComplete(path: string, text: string): void {
    const bytes = util.TextEncoder.create('utf-8').encodeInto(text);
    const file = fileIo.openSync(path, fileIo.OpenMode.WRITE_ONLY | fileIo.OpenMode.CREATE | fileIo.OpenMode.TRUNC);
    try {
      if (fileIo.writeSync(file.fd, bytes.buffer) !== bytes.byteLength) throw new Error('Incomplete backup write');
      fileIo.fsyncSync(file.fd);
    } finally {
      fileIo.closeSync(file);
    }
  }

  private readComplete(path: string): string {
    const file = fileIo.openSync(path, fileIo.OpenMode.READ_ONLY);
    try {
      const bytes = new Uint8Array(fileIo.statSync(file.fd).size);
      let total: number = 0;
      while (total < bytes.byteLength) {
        const chunk = new ArrayBuffer(Math.min(65536, bytes.byteLength - total));
        const count = fileIo.readSync(file.fd, chunk);
        if (count === 0) throw new Error('Incomplete backup read');
        bytes.set(new Uint8Array(chunk, 0, count), total);
        total += count;
      }
      return util.TextDecoder.create('utf-8', { fatal: true }).decodeToString(bytes);
    } finally {
      fileIo.closeSync(file);
    }
  }
}
