/** 备份展示只格式化已通过解析校验的日期和摘要，不读取数据库。 */
import type { LocalDate } from '../domain/LocalDate';
import type { BackupSummary } from '../application/BackupFormat';
import { grouped } from './Format';
import type { SystemRestoreNoticeKind } from '../application/BackupService';
import { backupContentReason, errorMessage } from './Errors';
export { backupTimestamp } from '../application/BackupTime';

function monthDay(date: Date): string {
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

function time(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function backupFileName(date: LocalDate): string {
  return `念迹备份-${date}.json`;
}

/** 自动恢复与手动恢复共用错误文案，避免对回滚不确定状态作成功承诺。 */
export function systemRestoreNoticeText(kind: SystemRestoreNoticeKind, error: Error | null): string {
  if (kind === 'ROLLBACK') return errorMessage(error as Error, 'BACKUP');
  if (kind === 'CONTENT') return `系统备份中的念迹数据没能恢复：${backupContentReason(error as Error)}。原数据没有改动。`;
  const success = '已从系统备份恢复念迹数据。恢复前的数据已另存，可在设置里还原。';
  return error === null ? success : `${success}${errorMessage(error, 'BACKUP')}`;
}

export function lastExportLine(iso: string | null, today: LocalDate): string {
  if (iso === null) return '还没有导出过';
  const date = new Date(iso);
  const year = date.getFullYear();
  const prefix = year === Number(today.slice(0, 4)) ? '' : `${year}年`;
  return `上次导出：${prefix}${monthDay(date)}`;
}

export function restoreSummary(summary: BackupSummary): string[] {
  const date = new Date(summary.exportedAt);
  return [
    `备份日期：${date.getFullYear()}年${monthDay(date)} ${time(date)}`,
    `日课 ${grouped(summary.taskCount)} 项，记录 ${grouped(summary.recordCount)} 条`,
    '恢复会替换本机全部念迹数据；恢复前会自动另存当前数据，之后可以还原'
  ];
}

export function beforeRestoreLine(iso: string): string {
  const date = new Date(iso);
  return `还原到恢复前（${monthDay(date)} ${time(date)} 的数据）`;
}
