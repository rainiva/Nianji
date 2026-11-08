/** 日课管理的分组、类型与归档说明、拖动排序；归档状态沿用领域规则。 */
import { isArchivedBy } from '../domain/DailyRecord';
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

export function moveItem(ids: string[], from: number, to: number): string[] {
  const moved: string[] = ids.slice();
  const item: string = moved.splice(from, 1)[0];
  moved.splice(to, 0, item);
  return moved;
}
