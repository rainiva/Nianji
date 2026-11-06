/**
 * 数量累计与修习天数口径。全部由原始记录与基线现算，不持久化。
 */
import type { LocalDate } from './LocalDate';

/** 数量任务（含固定品）的累计：基线 + 各日实际量。长期目标进度也用这个总数。 */
export function countTotal(baselineQuantity: number, dayActuals: number[]): number {
  let total = baselineQuantity;
  for (const actual of dayActuals) total += actual;
  if (!Number.isSafeInteger(total)) throw new Error('Unsafe total');
  return total;
}

export interface TaskDay {
  target: number | null;  // 当日生效目标
  actual: number | null;  // 当日实际量，未记录为 null
}

export interface PracticeDay {
  date: LocalDate;
  tasks: TaskDay[];          // 当天生效（已开始、未归档）的任务
  freeChapterInstances: number; // 当天自由选品品次之和
}

/**
 * 记录天数：当天至少有一项任务记录或自由选品记录。
 * 达标天数：当天至少有一项生效任务设了目标，且这些有目标的任务全部达标；
 * 没有任何目标任务的日子既不算达标也不算未达标。
 */
export function practiceDayStats(days: PracticeDay[]): { recordedDays: number; reachedDays: number } {
  let recordedDays = 0;
  let reachedDays = 0;
  for (const day of days) {
    if (day.freeChapterInstances > 0 || day.tasks.some(task => task.actual !== null)) recordedDays++;
    const targeted = day.tasks.filter(task => task.target !== null);
    if (targeted.length > 0 && targeted.every(task => task.actual !== null && task.actual >= (task.target as number))) {
      reachedDays++;
    }
  }
  return { recordedDays, reachedDays };
}

export interface TodaySummary {
  recorded: number;  // 有记录的日课数
  total: number;     // 今天生效的日课数
  reached: number;   // 已达标的日课数
  targeted: number;  // 设了目标的日课数
}

/** 今日概览；只传入今天生效的日课，自由选品不在其中。 */
export function todaySummary(tasks: TaskDay[]): TodaySummary {
  let recorded = 0;
  let reached = 0;
  let targeted = 0;
  for (const task of tasks) {
    if (task.actual !== null) recorded++;
    if (task.target !== null) {
      targeted++;
      if (task.actual !== null && task.actual >= task.target) reached++;
    }
  }
  return { recorded, total: tasks.length, reached, targeted };
}

/**
 * 记录面板保存前显示的累计：已保存累计里，把这一天已保存的量换成拟保存的量。
 * savedDay 为这天已保存的实际量，没有记录为 null；newDay 为保存后这天的实际量，保存后不再有记录（删除、全填 0）为 null。
 */
export function totalAfterSave(savedTotal: number, savedDay: number | null, newDay: number | null): number {
  return savedTotal - (savedDay ?? 0) + (newDay ?? 0);
}
