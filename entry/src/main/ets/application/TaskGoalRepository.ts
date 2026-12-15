/**
 * task_goal_version 与 task_long_goal_history 的读写。写函数只由 TaskService 调用。
 */
import type { GoalVersion, SubtaskPlan } from '../domain/Goals';
import type { LocalDate } from '../domain/LocalDate';
import type { SqlExecutor, SqlQuery, SqlRow } from './SqlPort';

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
