/**
 * scripture 与 scripture_chapter 的读写。写函数只由 ScriptureService 模块调用。
 */
import type { TaskKind, TaskWindow } from '../domain/DailyRecord';
import type { ScriptureSpec } from '../domain/Scripture';
import type { SqlExecutor, SqlQuery, SqlRow } from './SqlPort';

export interface ChapterRecord {
  id: string;
  ordinal: number;
  title: string;
}

export interface ScriptureRecord {
  id: string;
  title: string;
  segmentUnit: string;
  structureVersion: number;
  chapters: ChapterRecord[]; // 按序号 1～N 排列
}

export function specOf(scripture: ScriptureRecord): ScriptureSpec {
  const spec: ScriptureSpec = {
    title: scripture.title,
    segmentUnit: scripture.segmentUnit,
    chapterTitles: scripture.chapters.map((chapter: ChapterRecord): string => chapter.title),
  };
  return spec;
}

function toChapter(row: SqlRow): ChapterRecord {
  const chapter: ChapterRecord = { id: String(row['id']), ordinal: Number(row['ordinal']), title: String(row['title']) };
  return chapter;
}

export async function findScripture(sql: SqlQuery, id: string): Promise<ScriptureRecord | null> {
  const rows = await sql.query('SELECT id, title, segment_unit, structure_version FROM scripture WHERE id = ?', [id]);
  if (rows.length === 0) return null;
  const chapters = await sql.query('SELECT id, ordinal, title FROM scripture_chapter WHERE scripture_id = ? ORDER BY ordinal', [id]);
  const scripture: ScriptureRecord = {
    id: String(rows[0]['id']),
    title: String(rows[0]['title']),
    segmentUnit: String(rows[0]['segment_unit']),
    structureVersion: Number(rows[0]['structure_version']),
    chapters: chapters.map(toChapter),
  };
  return scripture;
}

/** 按插入先后排列；created_at_ms 只用于审计，不参与排序。 */
export async function listScriptureIds(sql: SqlExecutor): Promise<string[]> {
  const rows = await sql.query('SELECT id FROM scripture ORDER BY rowid');
  return rows.map((row: SqlRow): string => String(row['id']));
}

/** 被任务（顺序或固定品）或自由选品引用即为已引用。 */
export async function isScriptureReferenced(sql: SqlExecutor, id: string): Promise<boolean> {
  const rows = await sql.query(
    'SELECT EXISTS (SELECT 1 FROM task WHERE scripture_id = ?) OR EXISTS (SELECT 1 FROM free_chapter_day WHERE scripture_id = ?) AS referenced',
    [id, id]);
  return Number(rows[0]['referenced']) === 1;
}

/** 引用这部经的日课（顺序通读或固定品，含已归档）。 */
export interface TaskUse {
  name: string;
  window: TaskWindow;
}

/** 按用户排定的顺序。 */
export async function scriptureTaskUses(sql: SqlExecutor, scriptureId: string): Promise<TaskUse[]> {
  const rows = await sql.query(
    'SELECT name, kind, active_from, archived_from FROM task WHERE scripture_id = ? ORDER BY sort_order, rowid', [scriptureId]);
  return rows.map((row: SqlRow): TaskUse => {
    const window: TaskWindow = {
      kind: String(row['kind']) as TaskKind, activeFrom: String(row['active_from']),
      archivedFrom: row['archived_from'] === null ? null : String(row['archived_from']),
    };
    const use: TaskUse = { name: String(row['name']), window: window };
    return use;
  });
}

export async function insertScripture(sql: SqlExecutor, id: string, spec: ScriptureSpec, nowMs: number): Promise<void> {
  await sql.run(
    'INSERT INTO scripture(id, title, segment_unit, chapter_count, created_at_ms) VALUES (?, ?, ?, ?, ?)',
    [id, spec.title, spec.segmentUnit, spec.chapterTitles.length, nowMs]);
}

export async function updateScriptureRow(sql: SqlExecutor, id: string, spec: ScriptureSpec, structureVersion: number): Promise<void> {
  await sql.run(
    'UPDATE scripture SET title = ?, segment_unit = ?, chapter_count = ?, structure_version = ? WHERE id = ?',
    [spec.title, spec.segmentUnit, spec.chapterTitles.length, structureVersion, id]);
}

export async function insertChapter(sql: SqlExecutor, id: string, scriptureId: string, ordinal: number, title: string): Promise<void> {
  await sql.run('INSERT INTO scripture_chapter(id, scripture_id, ordinal, title) VALUES (?, ?, ?, ?)', [id, scriptureId, ordinal, title]);
}

export async function renameChapter(sql: SqlExecutor, id: string, title: string): Promise<void> {
  await sql.run('UPDATE scripture_chapter SET title = ? WHERE id = ?', [title, id]);
}

export async function deleteChapter(sql: SqlExecutor, id: string): Promise<void> {
  await sql.run('DELETE FROM scripture_chapter WHERE id = ?', [id]);
}

export async function deleteScriptureRows(sql: SqlExecutor, id: string): Promise<void> {
  // 外键为 RESTRICT，先删品目再删经典（ADR-022）。
  await sql.run('DELETE FROM scripture_chapter WHERE scripture_id = ?', [id]);
  await sql.run('DELETE FROM scripture WHERE id = ?', [id]);
}
