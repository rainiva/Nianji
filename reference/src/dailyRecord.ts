/**
 * 写入日记录与自由选品前的业务校验与归一化。
 * 服务层在事务内调用；返回 null 表示该日不应存在记录（调用方删除已有记录）。
 */
import { isValidLocalDate, type LocalDate } from './localDate.ts';
import type { GoalVersion } from './goals.ts';
import { MAX_DAILY_QUANTITY } from './sequential.ts';

export type TaskKind = 'COUNT' | 'SEQUENTIAL';

export interface TaskWindow {
  kind: TaskKind;
  activeFrom: LocalDate;
  archivedFrom: LocalDate | null; // 当天起不再出现；null 表示未归档
}

export type DailyEntry =
  | { mode: 'DIRECT'; quantity: number }
  | { mode: 'SUBTASK'; values: { key: string; quantity: number }[] }
  | { mode: 'SEQUENTIAL'; quantity: number };

export class RuleViolation extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

/** 记录日期须是真实日期，且在 [activeFrom, archivedFrom) 内、不晚于今天（修习日）。 */
export function checkRecordDate(task: TaskWindow, date: LocalDate, today: LocalDate): void {
  if (!isValidLocalDate(date)) throw new RuleViolation('INVALID_DATE', `Invalid date: ${date}`);
  if (date > today) throw new RuleViolation('FUTURE_DATE', 'Records cannot be in the future');
  if (date < task.activeFrom) throw new RuleViolation('BEFORE_ACTIVE', 'Date is before the task started; use the baseline');
  if (task.archivedFrom !== null && date >= task.archivedFrom) {
    throw new RuleViolation('AFTER_ARCHIVED', 'Date is on or after the archive date');
  }
}

function checkQuantity(value: number, min: number): void {
  if (!Number.isSafeInteger(value) || value < min || value > MAX_DAILY_QUANTITY) {
    throw new RuleViolation('INVALID_QUANTITY', `Quantity must be an integer in ${min}..${MAX_DAILY_QUANTITY}`);
  }
}

/** goal 为该日生效的目标版本；子任务明细的键必须属于该版本。 */
export function normalizeEntry(task: TaskWindow, goal: GoalVersion | null, entry: DailyEntry): DailyEntry | null {
  if (task.kind === 'SEQUENTIAL') {
    if (entry.mode !== 'SEQUENTIAL') throw new RuleViolation('MODE_MISMATCH', 'Sequential tasks only accept SEQUENTIAL entries');
    checkQuantity(entry.quantity, 1);
    return entry;
  }
  if (entry.mode === 'SEQUENTIAL') throw new RuleViolation('MODE_MISMATCH', 'COUNT tasks do not accept SEQUENTIAL entries');
  if (entry.mode === 'DIRECT') {
    checkQuantity(entry.quantity, 1);
    return entry;
  }
  const plan = goal?.subtasks ?? [];
  if (plan.length === 0) throw new RuleViolation('NO_SUBTASKS', 'No subtasks are planned for this date');
  const planned = new Map<string, number>();
  plan.forEach((subtask, index) => planned.set(subtask.key, index));
  const seen = new Set<string>();
  let sum = 0;
  for (const value of entry.values) {
    if (!planned.has(value.key)) throw new RuleViolation('UNKNOWN_SUBTASK', `Subtask ${value.key} is not planned for this date`);
    if (seen.has(value.key)) throw new RuleViolation('DUPLICATE_SUBTASK', `Subtask ${value.key} appears twice`);
    checkQuantity(value.quantity, 0);
    seen.add(value.key);
    sum += value.quantity;
  }
  if (sum === 0) return null;
  const values = entry.values.slice().sort((a, b) => (planned.get(a.key) ?? 0) - (planned.get(b.key) ?? 0));
  return { mode: 'SUBTASK', values };
}

/** 当天实际量：子任务模式为各子项之和，不另存父级总量。 */
export function dayActual(entry: DailyEntry): number {
  if (entry.mode === 'SUBTASK') return entry.values.reduce((sum, value) => sum + value.quantity, 0);
  return entry.quantity;
}

export interface FreeItem {
  chapterOrdinal: number;
  repeatCount: number;
}

/** 某经典某天的自由选品明细；空明细返回 null（删除该日汇总）。 */
export function normalizeFreeDay(chapterCount: number, items: FreeItem[]): FreeItem[] | null {
  const seen = new Set<number>();
  for (const item of items) {
    if (!Number.isSafeInteger(item.chapterOrdinal) || item.chapterOrdinal < 1 || item.chapterOrdinal > chapterCount) {
      throw new RuleViolation('UNKNOWN_CHAPTER', `Chapter ${item.chapterOrdinal} does not belong to this scripture`);
    }
    if (seen.has(item.chapterOrdinal)) throw new RuleViolation('DUPLICATE_CHAPTER', `Chapter ${item.chapterOrdinal} appears twice`);
    checkQuantity(item.repeatCount, 1);
    seen.add(item.chapterOrdinal);
  }
  if (items.length === 0) return null;
  return items.slice().sort((a, b) => a.chapterOrdinal - b.chapterOrdinal);
}
