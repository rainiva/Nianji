/**
 * daily_note 表的读写；写函数只由 DailyNoteService 调用。
 */
import type { LocalDate } from '../domain/LocalDate';
import type { SqlExecutor, SqlQuery, SqlRow } from './SqlPort';

export interface DailyNoteEntry {
  date: LocalDate;
  content: string;
}

export async function findDailyNote(sql: SqlQuery, date: LocalDate): Promise<string | null> {
  const rows = await sql.query('SELECT content FROM daily_note WHERE local_date = ?', [date]);
  return rows.length === 0 ? null : String(rows[0]['content']);
}

export async function upsertDailyNote(
  sql: SqlExecutor, date: LocalDate, content: string, nowMs: number
): Promise<void> {
  await sql.run(
    'INSERT INTO daily_note(local_date, content, created_at_ms, updated_at_ms) VALUES (?, ?, ?, ?) ' +
    'ON CONFLICT(local_date) DO UPDATE SET content = excluded.content, updated_at_ms = excluded.updated_at_ms',
    [date, content, nowMs, nowMs]);
}

export async function deleteDailyNoteRow(sql: SqlExecutor, date: LocalDate): Promise<void> {
  await sql.run('DELETE FROM daily_note WHERE local_date = ?', [date]);
}

/** from 到 to（含）之间的每日回向与备注，按日期升序。 */
export async function listDailyNotesBetween(
  sql: SqlQuery, from: LocalDate, to: LocalDate
): Promise<DailyNoteEntry[]> {
  const rows = await sql.query(
    'SELECT local_date, content FROM daily_note WHERE local_date BETWEEN ? AND ? ORDER BY local_date',
    [from, to]);
  return rows.map((row: SqlRow): DailyNoteEntry => {
    const item: DailyNoteEntry = { date: String(row['local_date']), content: String(row['content']) };
    return item;
  });
}
