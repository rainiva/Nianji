/** 带版本的可迁移格式；导出与外部文件校验共用表规格。 */
import type { SqlRow } from './SqlPort';

export const BACKUP_FORMAT: string = 'nianji-backup';
export const BACKUP_FORMAT_VERSION: number = 3;
/** 仍能读入的最早格式与结构版本：版本 1 缺长期目标历史及 v3 三表，版本 2 缺 v3 三表，读入时按空处理（ADR-029 / ADR-034）。 */
export const OLDEST_READABLE_VERSION: number = 1;
/** 版本 2 起才有的表；读版本 1 的备份时这些键必须不存在，读入后补成空数组。 */
export const ADDED_IN_VERSION_2: string[] = ['longGoalHistory'];
/** 版本 3 起才有的表；读版本 1、2 的备份时这些键必须不存在，读入后补成空数组。 */
export const ADDED_IN_VERSION_3: string[] = ['scheduleVersions', 'pauses', 'dailyNotes'];
export interface BackupColumn { name: string; type: string; nullable: boolean; pk: number; }
export interface BackupTable { key: string; table: string; columns: BackupColumn[]; }
function table(key: string, name: string, fields: string): BackupTable {
  const columns = fields.split(' ').map((field: string): BackupColumn => {
    const parts = field.split(':');
    return { name: parts[0], type: parts[1] === 'i' ? 'INTEGER' : 'TEXT', nullable: parts[2] === '?' || parts[2] === 'p', pk: parts[2] === 'p' ? 1 : Number(parts[3] || 0) };
  });
  return { key: key, table: name, columns: columns };
}
// SQLite 的 table_info 仍将 TEXT 主键标为可空；解析层另行要求每行身份非空。
export const BACKUP_TABLES: BackupTable[] = [
  table('scriptures', 'scripture', 'id:t:p title:t:! segment_unit:t:! chapter_count:i:! structure_version:i:! archived:i:! created_at_ms:i:!'),
  table('chapters', 'scripture_chapter', 'id:t:p scripture_id:t:! ordinal:i:! title:t:!'),
  table('tasks', 'task', 'id:t:p kind:t:! name:t:! unit:t:? scripture_id:t:? fixed_chapter_id:t:? active_from:t:! archived_from:t:? baseline_quantity:i:! baseline_books:i:! baseline_progress:i:! long_goal:i:? record_revision:i:! sort_order:i:! created_at_ms:i:! updated_at_ms:i:!'),
  table('goalVersions', 'task_goal_version', 'id:t:p task_id:t:! effective_from:t:! daily_target:i:? subtask_plan_json:t:! created_at_ms:i:!'),
  // 恢复按本表顺序写入，所以依赖 task 的子表排在任务之后；清空时倒序，子表先于任务删除。
  table('longGoalHistory', 'task_long_goal_history', 'id:t:p task_id:t:! long_goal:i:! replaced_on:t:! created_at_ms:i:!'),
  table('scheduleVersions', 'task_schedule_version', 'id:t:p task_id:t:! effective_from:t:! schedule_json:t:! created_at_ms:i:!'),
  table('pauses', 'task_pause', 'id:t:p task_id:t:! start_date:t:! resume_date:t:? created_at_ms:i:! updated_at_ms:i:!'),
  table('dailyNotes', 'daily_note', 'local_date:t:p content:t:! created_at_ms:i:! updated_at_ms:i:!'),
  table('dailyRecords', 'daily_record', 'id:t:p task_id:t:! local_date:t:! mode:t:! actual_quantity:i:? seq_confirmed_start_ordinal:i:? row_revision:i:! note:t:? created_at_ms:i:! updated_at_ms:i:!'),
  table('subtaskDetails', 'daily_subtask_detail', 'record_id:t:!:1 subtask_key:t:!:2 title_snapshot:t:! actual_quantity:i:!'),
  table('freeDays', 'free_chapter_day', 'id:t:p scripture_id:t:! local_date:t:! note:t:? row_revision:i:! created_at_ms:i:! updated_at_ms:i:!'),
  table('freeItems', 'free_chapter_item', 'free_day_id:t:!:1 scripture_id:t:! chapter_id:t:!:2 repeat_count:i:!'),
];

export interface BackupPayload {
  scriptures: SqlRow[]; chapters: SqlRow[]; tasks: SqlRow[]; goalVersions: SqlRow[]; longGoalHistory: SqlRow[];
  scheduleVersions: SqlRow[]; pauses: SqlRow[]; dailyNotes: SqlRow[];
  dailyRecords: SqlRow[]; subtaskDetails: SqlRow[]; freeDays: SqlRow[]; freeItems: SqlRow[];
  settings: Record<string, string>;
}
export interface BackupHeader {
  format: string; backupFormatVersion: number; schemaVersion: number; datasetId: string;
  exportedAt: string; payloadHashSha256: string;
}
export interface BackupDocument extends BackupHeader { payload: BackupPayload; }
export interface BackupSummary { exportedAt: string; taskCount: number; recordCount: number; scriptureCount: number; }

/** 对象键按 Unicode 码点排序；数组顺序由快照查询保证。 */
export function canonicalJson(value: Object | null): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + (value as (Object | null)[]).map((item: Object | null): string => canonicalJson(item)).join(',') + ']';
  const object = value as Record<string, Object | null>;
  const keys = Object.keys(object).sort((a: string, b: string): number => {
    const left = Array.from(a); const right = Array.from(b);
    for (let i = 0; i < Math.min(left.length, right.length); i++) {
      const difference = (left[i].codePointAt(0) as number) - (right[i].codePointAt(0) as number);
      if (difference !== 0) return difference;
    }
    return left.length - right.length;
  });
  return '{' + keys.map((key: string): string => JSON.stringify(key) + ':' + canonicalJson(object[key])).join(',') + '}';
}
