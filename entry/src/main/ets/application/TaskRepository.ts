/**
 * task、task_goal_version 与 task_long_goal_history 的读写。写函数只由 TaskService 调用；
 * 例外是顺序历史版本 record_revision 与创建后的顺序基线，只由 SequenceService 写。
 */
import type { TaskKind } from '../domain/DailyRecord';
import type { GoalVersion, SubtaskPlan } from '../domain/Goals';
import type { LocalDate } from '../domain/LocalDate';
import { parseScheduleSpec, serializeScheduleSpec, type PauseSpan, type ScheduleSpec, type ScheduleVersion } from '../domain/Schedule';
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

export async function findTask(sql: SqlExecutor, id: string): Promise<TaskRecord | null> {
  const rows = await sql.query(`SELECT ${TASK_COLUMNS} FROM task WHERE id = ?`, [id]);
  return rows.length === 0 ? null : toTask(rows[0]);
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

// 持久化内容在读取边界核对形状；损坏即报错，不静默修补。
function parseSubtasks(json: string): SubtaskPlan[] {
  const parsed = JSON.parse(json) as Object;
  if (!Array.isArray(parsed)) throw new Error(`Corrupt subtask plan: ${json}`);
  return (parsed as Object[]).map((item: Object): SubtaskPlan => {
    if (item === null || typeof item !== 'object') throw new Error(`Corrupt subtask plan: ${json}`);
    const fields = item as Record<string, Object>;
    if (typeof fields['key'] !== 'string' || typeof fields['name'] !== 'string' || typeof fields['target'] !== 'number') {
      throw new Error(`Corrupt subtask plan: ${json}`);
    }
    const subtask: SubtaskPlan = { key: fields['key'] as string, name: fields['name'] as string, target: fields['target'] as number };
    return subtask;
  });
}

function subtaskJson(subtasks: SubtaskPlan[]): string {
  return JSON.stringify(subtasks.map((subtask: SubtaskPlan): SubtaskPlan => {
    const plain: SubtaskPlan = { key: subtask.key, name: subtask.name, target: subtask.target };
    return plain;
  }));
}

/** 按生效日升序。 */
export async function goalVersions(sql: SqlQuery, taskId: string): Promise<GoalVersion[]> {
  const rows = await sql.query(
    'SELECT effective_from, daily_target, subtask_plan_json FROM task_goal_version WHERE task_id = ? ORDER BY effective_from',
    [taskId]);
  return rows.map((row: SqlRow): GoalVersion => {
    const version: GoalVersion = {
      effectiveFrom: String(row['effective_from']),
      dailyTarget: row['daily_target'] === null ? null : Number(row['daily_target']),
      subtasks: parseSubtasks(String(row['subtask_plan_json'])),
    };
    return version;
  });
}

export async function insertGoalVersion(sql: SqlExecutor, id: string, taskId: string, version: GoalVersion, nowMs: number): Promise<void> {
  await sql.run(
    'INSERT INTO task_goal_version(id, task_id, effective_from, daily_target, subtask_plan_json, created_at_ms) VALUES (?, ?, ?, ?, ?, ?)',
    [id, taskId, version.effectiveFrom, version.dailyTarget, subtaskJson(version.subtasks), nowMs]);
}

/** 覆盖同一生效日的版本内容。 */
export async function replaceGoalVersion(sql: SqlExecutor, taskId: string, version: GoalVersion): Promise<void> {
  await sql.run(
    'UPDATE task_goal_version SET daily_target = ?, subtask_plan_json = ? WHERE task_id = ? AND effective_from = ?',
    [version.dailyTarget, subtaskJson(version.subtasks), taskId, version.effectiveFrom]);
}

export async function moveGoalVersion(sql: SqlExecutor, taskId: string, from: LocalDate, to: LocalDate): Promise<void> {
  await sql.run('UPDATE task_goal_version SET effective_from = ? WHERE task_id = ? AND effective_from = ?', [to, taskId, from]);
}

export async function deleteGoalVersion(sql: SqlExecutor, taskId: string, effectiveFrom: LocalDate): Promise<void> {
  await sql.run('DELETE FROM task_goal_version WHERE task_id = ? AND effective_from = ?', [taskId, effectiveFrom]);
}

export async function deleteGoalVersions(sql: SqlExecutor, taskId: string): Promise<void> {
  await sql.run('DELETE FROM task_goal_version WHERE task_id = ?', [taskId]);
}

/** 改长期目标时记下被替换的旧目标；同一天改几次就记几行，各自是当时被换掉的值。 */
export async function insertLongGoalHistory(
  sql: SqlExecutor, id: string, taskId: string, longGoal: number, replacedOn: LocalDate, nowMs: number
): Promise<void> {
  await sql.run(
    'INSERT INTO task_long_goal_history(id, task_id, long_goal, replaced_on, created_at_ms) VALUES (?, ?, ?, ?, ?)',
    [id, taskId, longGoal, replacedOn, nowMs]);
}

/** 被替换掉的旧长期目标，按替换先后。 */
export interface ReplacedLongGoal {
  goal: number;
  replacedOn: LocalDate;
}

export async function longGoalHistory(sql: SqlExecutor, taskId: string): Promise<ReplacedLongGoal[]> {
  const rows = await sql.query(
    'SELECT long_goal, replaced_on FROM task_long_goal_history WHERE task_id = ? ORDER BY replaced_on, rowid', [taskId]);
  return rows.map((row: SqlRow): ReplacedLongGoal => {
    const item: ReplacedLongGoal = { goal: Number(row['long_goal']), replacedOn: String(row['replaced_on']) };
    return item;
  });
}

export async function deleteLongGoalHistory(sql: SqlExecutor, taskId: string): Promise<void> {
  await sql.run('DELETE FROM task_long_goal_history WHERE task_id = ?', [taskId]);
}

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
