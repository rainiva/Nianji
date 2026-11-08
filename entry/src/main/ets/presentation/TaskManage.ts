/** 日课管理的分组、类型与归档说明、拖动排序；归档状态沿用领域规则。 */
import { isArchivedBy, isEffectiveOn } from '../domain/DailyRecord';
import type { LocalDate } from '../domain/LocalDate';
import type { TaskRecord } from '../application/TaskRepository';
import { windowOf } from '../application/TaskService';
import { monthDay } from './Format';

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

export function manageModel(tasks: TaskRecord[], today: LocalDate): ManageModel {
  const model: ManageModel = { active: [], archived: [] };
  for (const task of sortedTasks(tasks)) {
    const archived: boolean = isArchivedBy(windowOf(task), today);
    const date: LocalDate | null = task.archivedFrom;
    const kind: string = task.definition.kind === 'SEQUENTIAL' ? '顺序通读'
      : task.definition.fixedChapterId !== null ? '固定品' : '普通日课';
    const unit: string = task.definition.kind === 'COUNT' ? ` · ${task.definition.unit}` : '';
    const row: ManageRow = {
      taskId: task.id,
      name: task.definition.name,
      note: date === null ? `${kind}${unit} · ${monthDay(task.activeFrom)}开始`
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

/** 今日拖动只替换今天可见的槽位，未来生效和已归档日课保留全局排序位置。 */
export function todayReorder(tasks: TaskRecord[], todayOrder: string[], today: LocalDate): string[] {
  const sorted: TaskRecord[] = sortedTasks(tasks);
  const visible: Set<string> = new Set<string>(sorted
    .filter((task: TaskRecord): boolean => isEffectiveOn(windowOf(task), today))
    .map((task: TaskRecord): string => task.id));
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
