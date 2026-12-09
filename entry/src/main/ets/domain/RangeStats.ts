/**
 * 任意 [from, to] 修习日区间的回顾与报数纯计算规则：
 * 期间合计不含使用前基线；期间圆满长期目标按含基线历史累计现算并按 taskId 去重；
 * 记录天数与达标天数与 StatsService 100% 同口径（I22）。
 */
import type { TaskKind } from './DailyRecord';
import { addDays, type LocalDate } from './LocalDate';

export interface RangeMilestone {
  taskId: string;
  name: string;
}

export interface RangeTaskItem {
  taskId: string;
  name: string;
  kind: TaskKind;
  unit: string;           // 数量任务的单位；顺序通读为经典的真实分段单位（如“品”“卷”）
  archived: boolean;
  total: number;          // 数量任务期间合计；顺序任务同 chaptersRead
  recordedDays: number;   // 期间内该日课记过的天数
  booksCompleted: number; // 仅顺序通读：期间内完成的完整部数（不含使用前）
  chaptersRead: number;   // 仅顺序通读：期间内读完的段数（不含使用前）
}

export interface RangeFreeItem {
  scriptureId: string;
  title: string;
  segmentUnit: string;
  instances: number;
}

export interface RangeNoteItem {
  date: LocalDate;
  content: string;
}

export interface RangeReviewView {
  from: LocalDate;
  to: LocalDate;
  recordedDays: number;
  reachedDays: number;
  milestones: RangeMilestone[];
  tasks: RangeTaskItem[];
  freeScriptures: RangeFreeItem[];
  notes: RangeNoteItem[];
}

export interface GoalTargetCandidate {
  goal: number;
  replacedOn: LocalDate | null; // 当前长期目标为 null，被替换的旧目标为替换日
}

/**
 * 判定单个长期目标（当前或被替换旧目标）是否在 [from, to] 期间内首次达成。
 * totalThrough(date) 返回截至 date（含）的含使用前基线累计量（或完整部数）。
 * 使用前基线已达标或 from 之前已达标时返回 false。
 */
export function reachedGoalInRange(
  from: LocalDate,
  to: LocalDate,
  candidate: GoalTargetCandidate,
  totalThrough: (date: LocalDate) => number
): boolean {
  const effectiveEnd: LocalDate = candidate.replacedOn !== null && candidate.replacedOn < to
    ? candidate.replacedOn : to;
  if (effectiveEnd < from) return false;
  const beforeFrom = totalThrough(addDays(from, -1));
  if (beforeFrom >= candidate.goal) return false;
  return totalThrough(effectiveEnd) >= candidate.goal;
}

/** 判定某项日课是否在 [from, to] 期间内首次达成任一长期目标（当前或被替换旧目标）。 */
export function taskReachedMilestoneInRange(
  from: LocalDate,
  to: LocalDate,
  candidates: GoalTargetCandidate[],
  totalThrough: (date: LocalDate) => number
): boolean {
  for (const candidate of candidates) {
    if (reachedGoalInRange(from, to, candidate, totalThrough)) return true;
  }
  return false;
}
