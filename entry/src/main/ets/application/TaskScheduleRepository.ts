/**
 * task_schedule_version 与 task_pause 的读写。写函数只由 TaskService 调用。
 */
import type { LocalDate } from '../domain/LocalDate';
import { parseScheduleSpec, serializeScheduleSpec, type PauseSpan, type ScheduleSpec, type ScheduleVersion } from '../domain/Schedule';
import type { SqlExecutor, SqlQuery, SqlRow } from './SqlPort';

/** 按生效日升序读取重复周期版本。 */
export async function scheduleVersions(sql: SqlQuery, taskId: string): Promise<ScheduleVersion[]> {
  const rows = await sql.query(
    'SELECT effective_from, schedule_json FROM task_schedule_version WHERE task_id = ? ORDER BY effective_from',
    [taskId]);
  return rows.map((row: SqlRow): ScheduleVersion => {
    const version: ScheduleVersion = {
      effectiveFrom: String(row['effective_from']),
      spec: parseScheduleSpec(String(row['schedule_json'])),
    };
    return version;
  });
}

export async function insertScheduleVersion(
  sql: SqlExecutor, id: string, taskId: string, effectiveFrom: LocalDate, spec: ScheduleSpec, nowMs: number
): Promise<void> {
  await sql.run(
    'INSERT INTO task_schedule_version(id, task_id, effective_from, schedule_json, created_at_ms) VALUES (?, ?, ?, ?, ?)',
    [id, taskId, effectiveFrom, serializeScheduleSpec(spec), nowMs]);
}

export async function replaceScheduleVersion(
  sql: SqlExecutor, taskId: string, effectiveFrom: LocalDate, spec: ScheduleSpec
): Promise<void> {
  await sql.run(
    'UPDATE task_schedule_version SET schedule_json = ? WHERE task_id = ? AND effective_from = ?',
    [serializeScheduleSpec(spec), taskId, effectiveFrom]);
}

export async function moveScheduleVersion(sql: SqlExecutor, taskId: string, from: LocalDate, to: LocalDate): Promise<void> {
  await sql.run('UPDATE task_schedule_version SET effective_from = ? WHERE task_id = ? AND effective_from = ?', [to, taskId, from]);
}

export async function deleteScheduleVersion(sql: SqlExecutor, taskId: string, effectiveFrom: LocalDate): Promise<void> {
  await sql.run('DELETE FROM task_schedule_version WHERE task_id = ? AND effective_from = ?', [taskId, effectiveFrom]);
}

export async function deleteScheduleVersions(sql: SqlExecutor, taskId: string): Promise<void> {
  await sql.run('DELETE FROM task_schedule_version WHERE task_id = ?', [taskId]);
}

export interface StoredPause {
  id: string;
  startDate: LocalDate;
  resumeDate: LocalDate | null;
}

/** 按开始日期升序读取任务的全部暂停记录（含历史已结束与当前/待生效）。 */
export async function taskPauses(sql: SqlQuery, taskId: string): Promise<StoredPause[]> {
  const rows = await sql.query(
    'SELECT id, start_date, resume_date FROM task_pause WHERE task_id = ? ORDER BY start_date, rowid',
    [taskId]);
  return rows.map((row: SqlRow): StoredPause => {
    const item: StoredPause = {
      id: String(row['id']),
      startDate: String(row['start_date']),
      resumeDate: row['resume_date'] === null ? null : String(row['resume_date']),
    };
    return item;
  });
}

export async function insertTaskPause(
  sql: SqlExecutor, id: string, taskId: string, span: PauseSpan, nowMs: number
): Promise<void> {
  await sql.run(
    'INSERT INTO task_pause(id, task_id, start_date, resume_date, created_at_ms, updated_at_ms) VALUES (?, ?, ?, ?, ?, ?)',
    [id, taskId, span.startDate, span.resumeDate, nowMs, nowMs]);
}

export async function updateTaskPause(
  sql: SqlExecutor, id: string, span: PauseSpan, nowMs: number
): Promise<void> {
  await sql.run(
    'UPDATE task_pause SET start_date = ?, resume_date = ?, updated_at_ms = ? WHERE id = ?',
    [span.startDate, span.resumeDate, nowMs, id]);
}

export async function deleteTaskPauseRow(sql: SqlExecutor, id: string): Promise<void> {
  await sql.run('DELETE FROM task_pause WHERE id = ?', [id]);
}

export async function deleteTaskPauses(sql: SqlExecutor, taskId: string): Promise<void> {
  await sql.run('DELETE FROM task_pause WHERE task_id = ?', [taskId]);
}
