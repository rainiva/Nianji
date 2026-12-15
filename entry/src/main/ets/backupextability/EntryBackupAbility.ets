import BackupExtensionAbility, { BundleVersion } from '@ohos.application.BackupExtensionAbility';
import { fileIo } from '@kit.CoreFileKit';
import { hilog } from '@kit.PerformanceAnalysisKit';

/** 扩展只搬本次恢复的文件，不打开数据库，也不从应用的日常发布文件推断恢复结果。 */
export default class EntryBackupAbility extends BackupExtensionAbility {
  onBackupEx(backupInfo: string): string {
    return '{"type":"ErrorInfo","errorCode":0,"errorInfo":""}';
  }

  onRestoreEx(bundleVersion: BundleVersion, restoreInfo: string): string {
    try {
      const root = `${this.context.backupDir.replace(/\/+$/, '')}/restore`;
      const source = this.findBackup(root, 0);
      if (source === null) return '{"type":"ErrorInfo","errorCode":0,"errorInfo":""}';
      const directory = `${this.context.getApplicationContext().filesDir}/system-restore`;
      if (!fileIo.accessSync(directory)) fileIo.mkdirSync(directory, true);
      const temporary = `${directory}/incoming.tmp`;
      // 复制关闭后才交付 incoming，应用启动绝不会消费半份系统恢复输入。
      fileIo.copyFileSync(source, temporary);
      fileIo.renameSync(temporary, `${directory}/incoming.json`);
      hilog.info(0x0000, 'Nianji', 'system restore file: %{public}s', source.slice(root.length + 1));
      return '{"type":"ErrorInfo","errorCode":0,"errorInfo":""}';
    } catch (error) {
      hilog.error(0x0000, 'Nianji', 'system restore delivery failed: %{public}s', error instanceof Error ? error.message : String(error));
      return '{"type":"ErrorInfo","errorCode":1,"errorInfo":"Restore file delivery failed"}';
    }
  }

  private findBackup(directory: string, depth: number): string | null {
    if (!fileIo.accessSync(directory)) return null;
    const names = fileIo.listFileSync(directory);
    for (const name of names) {
      const path = `${directory}/${name}`;
      // 不跟随符号链接，搜索始终限制在本次恢复目录，且最多下降十二层。
      const stat = fileIo.lstatSync(path);
      if (stat.isFile() && name === 'nianji-backup.json') return path;
      if (stat.isDirectory() && depth < 12) {
        const found = this.findBackup(path, depth + 1);
        if (found !== null) return found;
      }
    }
    return null;
  }
}
