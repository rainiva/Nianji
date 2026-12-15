/**
 * task 主表读写与任务基础投影辅助。写函数只由 TaskService 调用；
 * 例外是顺序历史版本 record_revision 与创建后的顺序基线，只由 SequenceService 写。
 */
import { RuleViolation, type TaskKind, type TaskWindow } from '../domain/DailyRecord';
import type { LocalDate } from '../domain/LocalDate';
import type { Baseline } from '../domain/Sequential';
import type { TaskDefinition } from '../domain/TaskRules';
import type { SqlExecutor, SqlQuery, SqlRow, SqlValue } from './SqlPort';

export interface TaskRecord {
  id: string;
  definition: TaskDefinition;
  activeFrom: LocalDate;
  archivedFrom: LocalDate | null;
  sortOrder: number;
}

const TASK_COLUMNS: string =
  'id, kind, name, unit, scripture_id, fixed_chapter_id, active_from, archived_from, ' +
  'baseline_quantity, baseline_books, baseline_progress, long_goal, sort_order';

function textOrNull(value: SqlValue): string | null {
  return value === null ? null : String(value);
}

function toTask(row: SqlRow): TaskRecord {
  const definition: TaskDefinition = {
    kind: String(row['kind']) as TaskKind,
    name: String(row['name']),
    unit: textOrNull(row['unit']),
    scriptureId: textOrNull(row['scripture_id']),
    fixedChapterId: textOrNull(row['fixed_chapter_id']),
    baselineQuantity: Number(row['baseline_quantity']),
    baselineBooks: Number(row['baseline_books']),
    baselineProgress: Number(row['baseline_progress']),
    longGoal: row['long_goal'] === null ? null : Number(row['long_goal']),
  };
  const task: TaskRecord = {
    id: String(row['id']),
    definition: definition,
    activeFrom: String(row['active_from']),
    archivedFrom: textOrNull(row['archived_from']),
    sortOrder: Number(row['sort_order']),
  };
  return task;
}

async function findTask(sql: SqlExecutor, id: string): Promise<TaskRecord | null> {
  const rows = await sql.query(`SELECT ${TASK_COLUMNS} FROM task WHERE id = ?`, [id]);
  return rows.length === 0 ? null : toTask(rows[0]);
}

export async function requireTask(sql: SqlExecutor, id: string): Promise<TaskRecord> {
  const task = await findTask(sql, id);
  if (task === null) throw new RuleViolation('TASK_NOT_FOUND', `Task ${id} does not exist`);
  return task;
}

export function windowOf(task: TaskRecord): TaskWindow {
  const window: TaskWindow = { kind: task.definition.kind, activeFrom: task.activeFrom, archivedFrom: task.archivedFrom };
  return window;
}

/** 全部任务（含已归档），按用户排定的顺序；同序号按创建先后。 */
export async function allTasks(sql: SqlQuery): Promise<TaskRecord[]> {
  const rows = await sql.query(`SELECT ${TASK_COLUMNS} FROM task ORDER BY sort_order, rowid`);
  return rows.map(toTask);
}

export async function nextSortOrder(sql: SqlExecutor): Promise<number> {
  const rows = await sql.query('SELECT COALESCE(MAX(sort_order) + 1, 0) AS next_order FROM task');
  return Number(rows[0]['next_order']);
}

export async function insertTask(
  sql: SqlExecutor, id: string, definition: TaskDefinition, activeFrom: LocalDate, sortOrder: number, nowMs: number
): Promise<void> {
  await sql.run(
    'INSERT INTO task(id, kind, name, unit, scripture_id, fixed_chapter_id, active_from, baseline_quantity, ' +
    'baseline_books, baseline_progress, long_goal, sort_order, created_at_ms, updated_at_ms) ' +
    'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [id, definition.kind, definition.name, definition.unit, definition.scriptureId, definition.fixedChapterId, activeFrom,
      definition.baselineQuantity, definition.baselineBooks, definition.baselineProgress, definition.longGoal,
      sortOrder, nowMs, nowMs]);
}

/** 只写创建后允许直接修改的字段：名称、单位、长期目标、数量任务的基线。 */
export async function updateTaskDetails(sql: SqlExecutor, id: string, definition: TaskDefinition, nowMs: number): Promise<void> {
  await sql.run(
    'UPDATE task SET name = ?, unit = ?, long_goal = ?, baseline_quantity = ?, updated_at_ms = ? WHERE id = ?',
    [definition.name, definition.unit, definition.longGoal, definition.baselineQuantity, nowMs, id]);
}

export async function setActiveFrom(sql: SqlExecutor, id: string, activeFrom: LocalDate, nowMs: number): Promise<void> {
  await sql.run('UPDATE task SET active_from = ?, updated_at_ms = ? WHERE id = ?', [activeFrom, nowMs, id]);
}

export async function setArchivedFrom(sql: SqlExecutor, id: string, archivedFrom: LocalDate | null, nowMs: number): Promise<void> {
  await sql.run('UPDATE task SET archived_from = ?, updated_at_ms = ? WHERE id = ?', [archivedFrom, nowMs, id]);
}

export async function setSortOrder(sql: SqlExecutor, id: string, sortOrder: number): Promise<void> {
  await sql.run('UPDATE task SET sort_order = ? WHERE id = ?', [sortOrder, id]);
}

export async function deleteTaskRow(sql: SqlExecutor, id: string): Promise<void> {
  await sql.run('DELETE FROM task WHERE id = ?', [id]);
}

/** 顺序历史版本：预览时读取，确认时比对。 */
export async function recordRevision(sql: SqlExecutor, taskId: string): Promise<number> {
  const rows = await sql.query('SELECT record_revision FROM task WHERE id = ?', [taskId]);
  return Number(rows[0]['record_revision']);
}

/** 比对后递增顺序历史版本，返回受影响行数；0 表示预览后顺序历史已被别处修改。 */
export async function bumpRecordRevision(sql: SqlExecutor, taskId: string, expected: number): Promise<number> {
  return sql.update('UPDATE task SET record_revision = record_revision + 1 WHERE id = ? AND record_revision = ?', [taskId, expected]);
}

export async function setSequentialBaseline(sql: SqlExecutor, taskId: string, baseline: Baseline, nowMs: number): Promise<void> {
  await sql.run('UPDATE task SET baseline_books = ?, baseline_progress = ?, updated_at_ms = ? WHERE id = ?',
    [baseline.completedBooks, baseline.progressChapters, nowMs, taskId]);
}
