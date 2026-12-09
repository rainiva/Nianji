/** 日课管理的分组、摘要与归档说明、拖动排序；归档状态沿用领域规则。 */
import { isArchivedBy, isEffectiveOn } from '../domain/DailyRecord';
import type { LocalDate } from '../domain/LocalDate';
import type { DayTask } from '../application/DayQueryService';
import type { TaskRecord } from '../application/TaskRepository';
import { windowOf } from '../application/TaskService';
import { amount, monthDay } from './Format';

export interface ManageRow {
  taskId: string;
  name: string;
  note: string;
  canUnarchive: boolean;
}

export interface ManageModel {
  active: ManageRow[];
  archived: ManageRow[];
}

function sortedTasks(tasks: TaskRecord[]): TaskRecord[] {
  return tasks.slice().sort((a: TaskRecord, b: TaskRecord): number => a.sortOrder - b.sortOrder);
}

function activeNote(task: TaskRecord, dayTask: DayTask | undefined): string {
  const started: string = `${monthDay(task.activeFrom)}开始`;
  const target: number | null = dayTask !== undefined ? dayTask.target : null;
  if (task.definition.kind === 'SEQUENTIAL') {
    const goal: string = target !== null && dayTask !== undefined ? ` · 每日 ${amount(target, dayTask.unit)}` : '';
    return `顺序通读${goal} · ${started}`;
  }
  if (task.definition.fixedChapterId !== null) {
    const source: string = dayTask !== undefined && dayTask.fixedChapter !== null
      ? dayTask.fixedChapter.scriptureTitle : '固定品';
    const goalOrUnit: string = target !== null && dayTask !== undefined
      ? `每日 ${amount(target, dayTask.unit)}` : `${task.definition.unit}`;
    return `${source} · ${goalOrUnit} · ${started}`;
  }
  if (target !== null && dayTask !== undefined) {
    return `每日 ${amount(target, dayTask.unit)} · ${started}`;
  }
  return `普通日课 · ${task.definition.unit} · ${started}`;
}

export function manageModel(tasks: TaskRecord[], today: LocalDate, dayTasks: DayTask[] = []): ManageModel {
  const model: ManageModel = { active: [], archived: [] };
  const byId = new Map<string, DayTask>();
  for (const dayTask of dayTasks) byId.set(dayTask.taskId, dayTask);
  for (const task of sortedTasks(tasks)) {
    const archived: boolean = isArchivedBy(windowOf(task), today);
    const date: LocalDate | null = task.archivedFrom;
    const row: ManageRow = {
      taskId: task.id,
      name: task.definition.name,
      note: date === null ? activeNote(task, byId.get(task.id))
        : `${monthDay(date)}起${archived ? '' : '归档'}`,
      canUnarchive: date !== null,
    };
    if (archived) model.archived.push(row);
    else model.active.push(row);
  }
  return model;
}

/** 拖动只涉及未归档组；服务要求全部任务的排列，已归档组保持原相对顺序接在后面。 */
export function reorderedIds(tasks: TaskRecord[], activeOrder: string[], today: LocalDate): string[] {
  const archived: string[] = sortedTasks(tasks)
    .filter((task: TaskRecord): boolean => isArchivedBy(windowOf(task), today))
    .map((task: TaskRecord): string => task.id);
  return activeOrder.concat(archived);
}

/** 今日拖动只替换今天可见主列表的槽位，折叠区（非计划/已暂停）、未来生效和已归档日课保留原全局排序位置。 */
export function todayReorder(tasks: TaskRecord[], todayOrder: string[], today: LocalDate, visibleIds?: string[]): string[] {
  const sorted: TaskRecord[] = sortedTasks(tasks);
  const effective: Set<string> = new Set<string>(sorted
    .filter((task: TaskRecord): boolean => isEffectiveOn(windowOf(task), today))
    .map((task: TaskRecord): string => task.id));
  const visible: Set<string> = visibleIds === undefined ? effective : new Set<string>(visibleIds);
  if (visibleIds !== undefined && (visible.size !== visibleIds.length || visibleIds.some((id: string): boolean => !effective.has(id)))) {
    throw new Error('Today order does not match today tasks');
  }
  if (todayOrder.length !== visible.size || new Set<string>(todayOrder).size !== visible.size
    || todayOrder.some((id: string): boolean => !visible.has(id))) {
    throw new Error('Today order does not match today tasks');
  }
  let index: number = 0;
  return sorted.map((task: TaskRecord): string => visible.has(task.id) ? todayOrder[index++] : task.id);
}

export function moveItem(ids: string[], from: number, to: number): string[] {
  const moved: string[] = ids.slice();
  const item: string = moved.splice(from, 1)[0];
  moved.splice(to, 0, item);
  return moved;
}
