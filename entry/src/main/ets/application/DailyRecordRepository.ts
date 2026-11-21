/**
 * daily_record 与 daily_subtask_detail 的读写。计数类记录（DIRECT/SUBTASK）只由 DailyRecordService 写；
 * 顺序记录只由 SequenceService 写，并发由任务的 record_revision 把关，所以顺序记录的写入不再逐行比对版本。
 * 删除已归档日课时，TaskService 经 deleteAllTaskRecords 一并删除它的全部记录。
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

interface SubtaskValue {
  key: string;
  quantity: number;
}

type SubtaskValues = SubtaskValue[];

// 按记录模式还原一条日记录；分项记录的明细由调用方预先读出（按子项键排序）。
function entryWith(row: SqlRow, values: SubtaskValues): DailyEntry {
  const mode = String(row['mode']);
  if (mode === 'SUBTASK') return { mode: 'SUBTASK', values: values };
  const quantity = Number(row['actual_quantity']);
  return mode === 'DIRECT' ? { mode: 'DIRECT', quantity: quantity } : { mode: 'SEQUENTIAL', quantity: quantity };
}

function detailValues(details: SqlRow[]): SubtaskValues {
  return details.map((detail: SqlRow): SubtaskValue => {
    const value: SubtaskValue = { key: String(detail['subtask_key']), quantity: Number(detail['actual_quantity']) };
    return value;
  });
}

// 单条记录（findRecord）仍按记录 id 读明细。
async function entryOf(sql: SqlExecutor, row: SqlRow): Promise<DailyEntry> {
  if (String(row['mode']) !== 'SUBTASK') return entryWith(row, []);
  const details = await sql.query(
    'SELECT subtask_key, actual_quantity FROM daily_subtask_detail WHERE record_id = ? ORDER BY subtask_key',
    [String(row['id'])]);
  return entryWith(row, detailValues(details));
}

/**
 * 某任务在 fromDate 及以后各日的记录内容，按日期升序。
 * 分项明细按任务一次读出再按记录分组，查询次数不随天数增长（多年数据下逐天查询会让统计慢到秒级）。
 */
export async function entriesFrom(sql: SqlExecutor, taskId: string, fromDate: LocalDate): Promise<DatedEntry[]> {
  const rows = await sql.query(
    'SELECT id, local_date, mode, actual_quantity FROM daily_record WHERE task_id = ? AND local_date >= ? ORDER BY local_date',
    [taskId, fromDate]);
  const details = new Map<string, SqlRow[]>();
  if (rows.some((row: SqlRow): boolean => String(row['mode']) === 'SUBTASK')) {
    const detailRows = await sql.query(
      'SELECT d.record_id, d.subtask_key, d.actual_quantity FROM daily_subtask_detail d ' +
      'JOIN daily_record r ON r.id = d.record_id WHERE r.task_id = ? AND r.local_date >= ? ' +
      'ORDER BY d.record_id, d.subtask_key',
      [taskId, fromDate]);
    for (const detail of detailRows) {
      const recordId = String(detail['record_id']);
      const list = details.get(recordId);
      if (list === undefined) details.set(recordId, [detail]);
      else list.push(detail);
    }
  }
  return rows.map((row: SqlRow): DatedEntry => {
    const found = details.get(String(row['id']));
    const dated: DatedEntry = { date: String(row['local_date']), entry: entryWith(row, detailValues(found === undefined ? [] : found)) };
    return dated;
  });
}

export interface StoredRecord {
  id: string;
  revision: number;
  entry: DailyEntry;
}

export async function findRecord(sql: SqlExecutor, taskId: string, date: LocalDate): Promise<StoredRecord | null> {
  const rows = await sql.query(
    'SELECT id, mode, actual_quantity, row_revision FROM daily_record WHERE task_id = ? AND local_date = ?', [taskId, date]);
  if (rows.length === 0) return null;
  const record: StoredRecord = {
    id: String(rows[0]['id']),
    revision: Number(rows[0]['row_revision']),
    entry: await entryOf(sql, rows[0]),
  };
  return record;
}

/** 子项明细：键、写入当日的子项名称快照、数量。 */
export interface SubtaskDetail {
  key: string;
  title: string;
  quantity: number;
}

// DIRECT 存当天总量；SUBTASK 不存父级总量，当天实际量只来自明细。
function countQuantity(entry: DailyEntry): number | null {
  return entry.mode === 'SUBTASK' ? null : entry.quantity;
}

export async function insertCountRecord(
  sql: SqlExecutor, id: string, taskId: string, date: LocalDate, entry: DailyEntry, nowMs: number
): Promise<void> {
  await sql.run(
    'INSERT INTO daily_record(id, task_id, local_date, mode, actual_quantity, created_at_ms, updated_at_ms) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [id, taskId, date, entry.mode, countQuantity(entry), nowMs, nowMs]);
}

/** 比对 row_revision 后改写并递增版本，返回受影响行数；0 表示读取后已被别处修改。 */
export async function updateCountRecord(
  sql: SqlExecutor, id: string, entry: DailyEntry, expectedRevision: number, nowMs: number
): Promise<number> {
  return sql.update(
    'UPDATE daily_record SET mode = ?, actual_quantity = ?, row_revision = row_revision + 1, updated_at_ms = ? ' +
    'WHERE id = ? AND row_revision = ?',
    [entry.mode, countQuantity(entry), nowMs, id, expectedRevision]);
}

export async function insertSubtaskDetails(sql: SqlExecutor, recordId: string, details: SubtaskDetail[]): Promise<void> {
  for (const detail of details) {
    await sql.run(
      'INSERT INTO daily_subtask_detail(record_id, subtask_key, title_snapshot, actual_quantity) VALUES (?, ?, ?, ?)',
      [recordId, detail.key, detail.title, detail.quantity]);
  }
}

export async function deleteSubtaskDetails(sql: SqlExecutor, recordId: string): Promise<void> {
  await sql.run('DELETE FROM daily_subtask_detail WHERE record_id = ?', [recordId]);
}

/** 删除某任务的全部日记录（三种模式）及子项明细；只在 TaskService 删除已归档日课的事务里调用。 */
export async function deleteAllTaskRecords(sql: SqlExecutor, taskId: string): Promise<void> {
  // 外键为 RESTRICT，先删子项明细再删日记录（ADR-022）。
  await sql.run('DELETE FROM daily_subtask_detail WHERE record_id IN (SELECT id FROM daily_record WHERE task_id = ?)', [taskId]);
  await sql.run('DELETE FROM daily_record WHERE task_id = ?', [taskId]);
}

/** 比对 row_revision 后删除记录行（明细须先删），返回受影响行数。 */
export async function deleteRecordRow(sql: SqlExecutor, id: string, expectedRevision: number): Promise<number> {
  return sql.update('DELETE FROM daily_record WHERE id = ? AND row_revision = ?', [id, expectedRevision]);
}

/** 顺序日记录：该日段数与保存时确认的推定起始段（锚点）。 */
export interface StoredSequentialDay {
  id: string;
  date: LocalDate;
  quantity: number;
  confirmedStart: number;
}

/** 某顺序任务的全部日记录，按日期升序。 */
export async function sequentialDays(sql: SqlExecutor, taskId: string): Promise<StoredSequentialDay[]> {
  const rows = await sql.query(
    "SELECT id, local_date, actual_quantity, seq_confirmed_start_ordinal FROM daily_record WHERE task_id = ? AND mode = 'SEQUENTIAL' " +
    'ORDER BY local_date', [taskId]);
  return rows.map((row: SqlRow): StoredSequentialDay => {
    const day: StoredSequentialDay = {
      id: String(row['id']),
      date: String(row['local_date']),
      quantity: Number(row['actual_quantity']),
      confirmedStart: Number(row['seq_confirmed_start_ordinal']),
    };
    return day;
  });
}

export async function insertSequentialRecord(
  sql: SqlExecutor, id: string, taskId: string, date: LocalDate, quantity: number, confirmedStart: number, nowMs: number
): Promise<void> {
  await sql.run(
    'INSERT INTO daily_record(id, task_id, local_date, mode, actual_quantity, seq_confirmed_start_ordinal, created_at_ms, updated_at_ms) ' +
    "VALUES (?, ?, ?, 'SEQUENTIAL', ?, ?, ?, ?)",
    [id, taskId, date, quantity, confirmedStart, nowMs, nowMs]);
}

/** 改写段数与锚点并递增该行版本。 */
export async function updateSequentialRecord(
  sql: SqlExecutor, id: string, quantity: number, confirmedStart: number, nowMs: number
): Promise<void> {
  await sql.run(
    'UPDATE daily_record SET actual_quantity = ?, seq_confirmed_start_ordinal = ?, row_revision = row_revision + 1, updated_at_ms = ? ' +
    'WHERE id = ?',
    [quantity, confirmedStart, nowMs, id]);
}

/** 顺序记录没有明细，直接删除记录行。 */
export async function deleteSequentialRecord(sql: SqlExecutor, id: string): Promise<void> {
  await sql.run('DELETE FROM daily_record WHERE id = ?', [id]);
}

/** 某条分项记录的各子项：键、保存时的名称快照、数量。 */
export async function subtaskDetails(sql: SqlExecutor, recordId: string): Promise<SubtaskDetail[]> {
  const rows = await sql.query(
    'SELECT subtask_key, title_snapshot, actual_quantity FROM daily_subtask_detail WHERE record_id = ? ORDER BY subtask_key', [recordId]);
  return rows.map((row: SqlRow): SubtaskDetail => {
    const detail: SubtaskDetail = {
      key: String(row['subtask_key']),
      title: String(row['title_snapshot']),
      quantity: Number(row['actual_quantity']),
    };
    return detail;
  });
}

/** from 到 to（含）之间有日记录的日期，升序、不重复。 */
export async function recordDatesBetween(sql: SqlExecutor, from: LocalDate, to: LocalDate): Promise<LocalDate[]> {
  const rows = await sql.query(
    'SELECT DISTINCT local_date FROM daily_record WHERE local_date BETWEEN ? AND ? ORDER BY local_date', [from, to]);
  return rows.map((row: SqlRow): LocalDate => String(row['local_date']));
}
