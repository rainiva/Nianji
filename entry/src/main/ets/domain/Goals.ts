/**
 * 每日目标版本与当日状态。旧日期按当日生效的版本判定，不用当前目标重算。
 */
import { isValidLocalDate, type LocalDate } from './LocalDate';
import { RuleViolation } from './DailyRecord';
import { MAX_DAILY_QUANTITY } from './Sequential';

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
  if (!isValidLocalDate(version.effectiveFrom)) throw new RuleViolation('INVALID_GOAL', 'Invalid effectiveFrom');
  const target = version.dailyTarget;
  if (target !== null && (!Number.isSafeInteger(target) || target < 1 || target > MAX_DAILY_QUANTITY)) {
    throw new RuleViolation('INVALID_GOAL', 'Daily target must be a positive integer within the single-day limit or null');
  }
  if (version.subtasks.length === 0) return;
  if (kind !== 'COUNT') throw new RuleViolation('INVALID_GOAL', 'Only COUNT tasks can have subtasks');
  if (target === null) throw new RuleViolation('INVALID_GOAL', 'Subtasks require a daily target');
  const keys = new Set<string>();
  let sum = 0;
  for (const subtask of version.subtasks) {
    if (subtask.key.trim() === '' || keys.has(subtask.key)) throw new RuleViolation('INVALID_GOAL', 'Subtask keys must be unique and non-empty');
    if (subtask.name.trim() === '') throw new RuleViolation('INVALID_GOAL', 'Subtask name must be non-empty');
    if (!Number.isSafeInteger(subtask.target) || subtask.target < 1) throw new RuleViolation('INVALID_GOAL', 'Subtask target must be a positive integer');
    keys.add(subtask.key);
    sum += subtask.target;
  }
  if (sum !== target) throw new RuleViolation('INVALID_GOAL', 'Subtask targets must add up to the daily target');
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

export interface GoalChange {
  overwrite: boolean;   // 同一生效日已有版本：覆盖它
  dropped: LocalDate[]; // 更晚、尚未生效的版本：以这次修改为准删除
}

/** 在 effectiveFrom 设定新目标时，已有版本怎样处理：同日覆盖，更晚的删除，最后一次修改为准。 */
export function goalChangeEffects(versions: GoalVersion[], effectiveFrom: LocalDate): GoalChange {
  const change: GoalChange = {
    overwrite: versions.some((version: GoalVersion): boolean => version.effectiveFrom === effectiveFrom),
    dropped: versions
      .filter((version: GoalVersion): boolean => version.effectiveFrom > effectiveFrom)
      .map((version: GoalVersion): LocalDate => version.effectiveFrom),
  };
  return change;
}

export interface GoalMove {
  from: LocalDate;
  to: LocalDate;
}

export interface GoalRebase {
  dropped: LocalDate[];    // 早于新开始日期、不再适用于任何日期的版本
  moved: GoalMove | null;  // 移到新开始日期的那一版；已在新开始日期时为 null
}

/**
 * 开始日期改为 newActiveFrom 后目标版本的去留。提前：首个版本移到新开始日期。
 * 推后：新开始日期当天生效的那一版移到新开始日期，更早的版本不再适用于任何日期，删除。
 * versions 至少有一版（任务创建时即建首个版本）。
 */
export function rebaseGoalVersions(versions: GoalVersion[], newActiveFrom: LocalDate): GoalRebase {
  if (versions.length === 0) throw new Error('A task always has at least one goal version');
  let first = versions[0];
  for (const version of versions) {
    if (version.effectiveFrom < first.effectiveFrom) first = version;
  }
  const kept = goalOn(versions, newActiveFrom) ?? first;
  const rebase: GoalRebase = {
    dropped: versions
      .filter((version: GoalVersion): boolean => version.effectiveFrom < kept.effectiveFrom)
      .map((version: GoalVersion): LocalDate => version.effectiveFrom)
      .sort(),
    moved: kept.effectiveFrom === newActiveFrom ? null : { from: kept.effectiveFrom, to: newActiveFrom },
  };
  return rebase;
}
