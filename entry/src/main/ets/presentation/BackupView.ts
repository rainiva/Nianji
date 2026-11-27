/** 备份展示只格式化已通过解析校验的日期和摘要，不读取数据库。 */
import type { LocalDate } from '../domain/LocalDate';
import type { BackupSummary } from '../application/BackupFormat';
import { grouped } from './Format';
import type { SystemRestoreNoticeKind } from '../application/BackupService';
import { backupContentReason, errorMessage } from './Errors';
import { RuleViolation } from '../domain/DailyRecord';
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
  // 恢复前备份未整理完时不能再承诺“已另存，可还原”，只给一句连贯提示。
  return error === null ? '已从系统备份恢复念迹数据。恢复前的数据已另存，可在设置里还原。'
    : '已从系统备份恢复念迹数据，但恢复前的备份尚未整理完成，请重新打开念迹后核对。';
}

/** 手动恢复的结果提示：整理暂存与套用设置可能同时失败，合成一句，不重复“数据已恢复”。 */
export function restoreResultNote(promoteFailed: boolean, applyFailed: boolean, revert: boolean = false): string {
  if (promoteFailed && applyFailed) return '数据已恢复，但恢复前的备份尚未整理完成，部分显示或操作设置也暂未生效，请重新打开念迹后核对';
  if (promoteFailed) return errorMessage(new RuleViolation('BACKUP_PROMOTE_FAILED', ''), 'BACKUP');
  if (applyFailed) return errorMessage(new RuleViolation('BACKUP_APPLY_SETTINGS_FAILED', ''), 'BACKUP');
  return revert ? '已还原' : '已恢复';
}

/** 导出完成提示：只在刚导出成功回到设置页时出现，将结果反馈与未加密保管提醒合二为一。 */
export const EXPORT_DONE_NOTE: string = '已导出。文件含修习记录且未加密，请妥善保管';

/** 设置页数据组的结果提示：只有这三句是完成，其余都要用醒目色提示核对。 */
export function backupNoteIsError(note: string): boolean {
  return note !== EXPORT_DONE_NOTE && note !== '已恢复' && note !== '已还原';
}

/** 还原到恢复前与从备份恢复共用确认页，按钮按场景用“还原”或“恢复”。 */
export function restoreButtonLabel(revert: boolean, busy: boolean): string {
  return revert ? (busy ? '正在还原…' : '还原') : (busy ? '正在恢复…' : '恢复');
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
  return `回到 ${monthDay(date)} ${time(date)} 恢复前的数据`;
}
