/**
 * free_chapter_day 与 free_chapter_item 的读写。写函数只由 FreeChapterService 调用；
 * 例外是删除经典时，ScriptureService 经 deleteScriptureFreeDays 一并删除这部经的自由选品。
 */
import type { LocalDate } from '../domain/LocalDate';
import type { SqlExecutor, SqlQuery, SqlRow } from './SqlPort';

export interface StoredFreeItem {
  chapterId: string;
  ordinal: number;
  repeatCount: number;
}

export interface StoredFreeDay {
  id: string;
  revision: number;
  items: StoredFreeItem[]; // 按段序
}

export async function findFreeDay(sql: SqlQuery, scriptureId: string, date: LocalDate): Promise<StoredFreeDay | null> {
  const rows = await sql.query(
    'SELECT id, row_revision FROM free_chapter_day WHERE scripture_id = ? AND local_date = ?', [scriptureId, date]);
  if (rows.length === 0) return null;
  const id = String(rows[0]['id']);
  const items = await sql.query(
    'SELECT i.chapter_id, c.ordinal, i.repeat_count FROM free_chapter_item i JOIN scripture_chapter c ON c.id = i.chapter_id ' +
    'WHERE i.free_day_id = ? ORDER BY c.ordinal',
    [id]);
  const day: StoredFreeDay = {
    id: id,
    revision: Number(rows[0]['row_revision']),
    items: items.map((row: SqlRow): StoredFreeItem => {
      const item: StoredFreeItem = {
        chapterId: String(row['chapter_id']),
        ordinal: Number(row['ordinal']),
        repeatCount: Number(row['repeat_count']),
      };
      return item;
    }),
  };
  return day;
}

export async function insertFreeDay(sql: SqlExecutor, id: string, scriptureId: string, date: LocalDate, nowMs: number): Promise<void> {
  await sql.run(
    'INSERT INTO free_chapter_day(id, scripture_id, local_date, created_at_ms, updated_at_ms) VALUES (?, ?, ?, ?, ?)',
    [id, scriptureId, date, nowMs, nowMs]);
}

/** 比对 row_revision 后递增版本，返回受影响行数；0 表示读取后已被别处修改。 */
export async function touchFreeDay(sql: SqlExecutor, id: string, expectedRevision: number, nowMs: number): Promise<number> {
  return sql.update(
    'UPDATE free_chapter_day SET row_revision = row_revision + 1, updated_at_ms = ? WHERE id = ? AND row_revision = ?',
    [nowMs, id, expectedRevision]);
}

export async function insertFreeItems(sql: SqlExecutor, dayId: string, scriptureId: string, items: StoredFreeItem[]): Promise<void> {
  for (const item of items) {
    await sql.run(
      'INSERT INTO free_chapter_item(free_day_id, scripture_id, chapter_id, repeat_count) VALUES (?, ?, ?, ?)',
      [dayId, scriptureId, item.chapterId, item.repeatCount]);
  }
}

export async function deleteFreeItems(sql: SqlExecutor, dayId: string): Promise<void> {
  await sql.run('DELETE FROM free_chapter_item WHERE free_day_id = ?', [dayId]);
}

/** 比对 row_revision 后删除当天汇总（明细须先删），返回受影响行数。 */
export async function deleteFreeDayRow(sql: SqlExecutor, id: string, expectedRevision: number): Promise<number> {
  return sql.update('DELETE FROM free_chapter_day WHERE id = ? AND row_revision = ?', [id, expectedRevision]);
}

/** 某部经有自由选品的天数（同一经同一天只有一行）。 */
export async function countFreeDays(sql: SqlExecutor, scriptureId: string): Promise<number> {
  const rows = await sql.query('SELECT COUNT(*) AS n FROM free_chapter_day WHERE scripture_id = ?', [scriptureId]);
  return Number(rows[0]['n']);
}

/** 删除某部经的全部自由选品；只在 ScriptureService 删除经典的事务里调用。 */
export async function deleteScriptureFreeDays(sql: SqlExecutor, scriptureId: string): Promise<void> {
  // 外键为 RESTRICT，先删明细再删汇总（ADR-022）。
  await sql.run('DELETE FROM free_chapter_item WHERE scripture_id = ?', [scriptureId]);
  await sql.run('DELETE FROM free_chapter_day WHERE scripture_id = ?', [scriptureId]);
}

/** 某天有自由选品的经，按经典的列表顺序（插入先后）。 */
export async function freeDayScripturesOn(sql: SqlQuery, date: LocalDate): Promise<string[]> {
  const rows = await sql.query(
    'SELECT d.scripture_id FROM free_chapter_day d JOIN scripture s ON s.id = d.scripture_id WHERE d.local_date = ? ORDER BY s.rowid',
    [date]);
  return rows.map((row: SqlRow): string => String(row['scripture_id']));
}

/** from 到 to（含）之间有自由选品的日期，升序、不重复。 */
export async function freeDayDatesBetween(sql: SqlQuery, from: LocalDate, to: LocalDate): Promise<LocalDate[]> {
  const rows = await sql.query(
    'SELECT DISTINCT local_date FROM free_chapter_day WHERE local_date BETWEEN ? AND ? ORDER BY local_date', [from, to]);
  return rows.map((row: SqlRow): LocalDate => String(row['local_date']));
}

/** 某修习日的自由选品品次之和。 */
export interface DatedCount {
  date: LocalDate;
  count: number;
}

/** 每个有自由选品的修习日及其品次之和，按日期升序。 */
export async function freeInstancesByDate(sql: SqlExecutor): Promise<DatedCount[]> {
  const rows = await sql.query(
    'SELECT d.local_date, SUM(i.repeat_count) AS instances FROM free_chapter_day d JOIN free_chapter_item i ON i.free_day_id = d.id ' +
    'GROUP BY d.local_date ORDER BY d.local_date');
  return rows.map((row: SqlRow): DatedCount => {
    const dated: DatedCount = { date: String(row['local_date']), count: Number(row['instances']) };
    return dated;
  });
}

/** from 到 to（含）之间每个有自由选品的修习日及其品次之和，按日期升序。 */
export async function freeInstancesByDateBetween(
  sql: SqlQuery, from: LocalDate, to: LocalDate
): Promise<DatedCount[]> {
  const rows = await sql.query(
    'SELECT d.local_date, SUM(i.repeat_count) AS instances FROM free_chapter_day d JOIN free_chapter_item i ON i.free_day_id = d.id ' +
    'WHERE d.local_date BETWEEN ? AND ? GROUP BY d.local_date ORDER BY d.local_date',
    [from, to]);
  return rows.map((row: SqlRow): DatedCount => {
    const dated: DatedCount = { date: String(row['local_date']), count: Number(row['instances']) };
    return dated;
  });
}

export interface ScriptureRangeInstances {
  scriptureId: string;
  title: string;
  segmentUnit: string;
  instances: number;
}

/** from 到 to（含）之间每部经的自由选品品次之和，按经典列表顺序。 */
export async function freeScriptureInstancesBetween(
  sql: SqlQuery, from: LocalDate, to: LocalDate
): Promise<ScriptureRangeInstances[]> {
  const rows = await sql.query(
    'SELECT s.id AS scripture_id, s.title, s.segment_unit, SUM(i.repeat_count) AS instances ' +
    'FROM free_chapter_day d ' +
    'JOIN free_chapter_item i ON i.free_day_id = d.id ' +
    'JOIN scripture s ON s.id = d.scripture_id ' +
    'WHERE d.local_date BETWEEN ? AND ? ' +
    'GROUP BY s.id, s.title, s.segment_unit ' +
    'ORDER BY s.rowid',
    [from, to]);
  return rows.map((row: SqlRow): ScriptureRangeInstances => {
    const item: ScriptureRangeInstances = {
      scriptureId: String(row['scripture_id']),
      title: String(row['title']),
      segmentUnit: String(row['segment_unit']),
      instances: Number(row['instances']),
    };
    return item;
  });
}

/** 某部经某段的自由选品次数之和。 */
export interface ChapterCount {
  scriptureId: string;
  ordinal: number;
  count: number;
}

/** 每部经每段的自由选品次数之和。 */
export async function freeChapterCounts(sql: SqlExecutor): Promise<ChapterCount[]> {
  const rows = await sql.query(
    'SELECT i.scripture_id, c.ordinal, SUM(i.repeat_count) AS repeats FROM free_chapter_item i ' +
    'JOIN scripture_chapter c ON c.id = i.chapter_id GROUP BY i.scripture_id, c.ordinal');
  return rows.map((row: SqlRow): ChapterCount => {
    const count: ChapterCount = {
      scriptureId: String(row['scripture_id']),
      ordinal: Number(row['ordinal']),
      count: Number(row['repeats']),
    };
    return count;
  });
}

/** 有自由选品的经典，按最近一次的日期从新到旧；同一天按经典 id 排序保证稳定。 */
export async function scripturesByLatestFreeDay(sql: SqlExecutor): Promise<string[]> {
  const rows = await sql.query(
    'SELECT scripture_id, MAX(local_date) AS latest FROM free_chapter_day GROUP BY scripture_id ORDER BY latest DESC, scripture_id',
    []);
  return rows.map((row: SqlRow): string => row['scripture_id'] as string);
}
