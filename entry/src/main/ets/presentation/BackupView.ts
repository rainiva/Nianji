/** 备份展示只格式化已通过解析校验的日期和摘要，不读取数据库。 */
import type { LocalDate } from '../domain/LocalDate';
import type { BackupSummary } from '../application/BackupFormat';
import { grouped } from './Format';

function monthDay(date: Date): string {
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

function time(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function backupFileName(date: LocalDate): string {
  return `念迹备份-${date}.json`;
}

/** 文件头保留导出时的本地时间与时区，不把修习日日界当作时间戳。 */
export function backupTimestamp(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  const offset = -date.getTimezoneOffset();
  const zone = `${offset < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`;
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${time(date)}:${pad(date.getSeconds())}${zone}`;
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
