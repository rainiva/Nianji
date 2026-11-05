/**
 * 每日目标版本与当日状态。旧日期按当日生效的版本判定，不用当前目标重算。
 */
import { isValidLocalDate, type LocalDate } from './localDate.ts';

export interface SubtaskPlan {
  key: string;     // 稳定键，跨版本不变
  name: string;
  target: number;
}

export interface GoalVersion {
  effectiveFrom: LocalDate;
  dailyTarget: number | null;
  subtasks: SubtaskPlan[]; // 无子任务时为空；仅数量任务可用
}

export type DayStatus = 'NOT_RECORDED' | 'RECORDED' | 'REACHED';

export function validateGoalVersion(version: GoalVersion, kind: 'COUNT' | 'SEQUENTIAL'): void {
  if (!isValidLocalDate(version.effectiveFrom)) throw new Error('Invalid effectiveFrom');
  const target = version.dailyTarget;
  if (target !== null && (!Number.isSafeInteger(target) || target < 1)) {
    throw new Error('Daily target must be a positive integer or null');
  }
  if (version.subtasks.length === 0) return;
  if (kind !== 'COUNT') throw new Error('Only COUNT tasks can have subtasks');
  if (target === null) throw new Error('Subtasks require a daily target');
  const keys = new Set<string>();
  let sum = 0;
  for (const subtask of version.subtasks) {
    if (subtask.key.trim() === '' || keys.has(subtask.key)) throw new Error('Subtask keys must be unique and non-empty');
    if (subtask.name.trim() === '') throw new Error('Subtask name must be non-empty');
    if (!Number.isSafeInteger(subtask.target) || subtask.target < 1) throw new Error('Subtask target must be a positive integer');
    keys.add(subtask.key);
    sum += subtask.target;
  }
  if (sum !== target) throw new Error('Subtask targets must add up to the daily target');
}

/** 取 date 当天生效的目标版本：生效日不晚于 date 的最新一版。 */
export function goalOn(versions: GoalVersion[], date: LocalDate): GoalVersion | null {
  let found: GoalVersion | null = null;
  for (const version of versions) {
    if (version.effectiveFrom <= date && (found === null || version.effectiveFrom > found.effectiveFrom)) {
      found = version;
    }
  }
  return found;
}

/** actual 为当天实际量，未记录为 null（未记录不是 0）。 */
export function dayStatus(actual: number | null, target: number | null): DayStatus {
  if (actual === null) return 'NOT_RECORDED';
  if (target === null || actual < target) return 'RECORDED';
  return 'REACHED';
}
