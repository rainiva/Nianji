/**
 * daily_record 与 daily_subtask_detail 的只读查询。写入归 DailyRecordService 与 SequenceService（计划 B3）。
 */
import type { DailyEntry } from '../domain/DailyRecord';
import type { LocalDate } from '../domain/LocalDate';
import type { SqlExecutor, SqlRow } from './SqlPort';

/** 某任务已有日记录的条数与最早、最晚日期；没有记录时日期为 null。 */
export interface RecordSpan {
  count: number;
  first: LocalDate | null;
  last: LocalDate | null;
}

export async function recordSpan(sql: SqlExecutor, taskId: string): Promise<RecordSpan> {
  const rows = await sql.query(
    'SELECT COUNT(*) AS n, MIN(local_date) AS first_date, MAX(local_date) AS last_date FROM daily_record WHERE task_id = ?',
    [taskId]);
  const span: RecordSpan = {
    count: Number(rows[0]['n']),
    first: rows[0]['first_date'] === null ? null : String(rows[0]['first_date']),
    last: rows[0]['last_date'] === null ? null : String(rows[0]['last_date']),
  };
  return span;
}

export interface DatedEntry {
  date: LocalDate;
  entry: DailyEntry;
}

// 按记录模式还原一条日记录的内容。
async function entryOf(sql: SqlExecutor, row: SqlRow): Promise<DailyEntry> {
  const mode = String(row['mode']);
  if (mode === 'SUBTASK') {
    const details = await sql.query(
      'SELECT subtask_key, actual_quantity FROM daily_subtask_detail WHERE record_id = ? ORDER BY subtask_key',
      [String(row['id'])]);
    return {
      mode: 'SUBTASK',
      values: details.map((detail: SqlRow) => ({ key: String(detail['subtask_key']), quantity: Number(detail['actual_quantity']) })),
    };
  }
  const quantity = Number(row['actual_quantity']);
  return mode === 'DIRECT' ? { mode: 'DIRECT', quantity: quantity } : { mode: 'SEQUENTIAL', quantity: quantity };
}

/** 某任务在 fromDate 及以后各日的记录内容，按日期升序。 */
export async function entriesFrom(sql: SqlExecutor, taskId: string, fromDate: LocalDate): Promise<DatedEntry[]> {
  const rows = await sql.query(
    'SELECT id, local_date, mode, actual_quantity FROM daily_record WHERE task_id = ? AND local_date >= ? ORDER BY local_date',
    [taskId, fromDate]);
  const entries: DatedEntry[] = [];
  for (const row of rows) {
    const dated: DatedEntry = { date: String(row['local_date']), entry: await entryOf(sql, row) };
    entries.push(dated);
  }
  return entries;
}
