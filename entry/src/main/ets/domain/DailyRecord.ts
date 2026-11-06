/**
 * 写入日记录与自由选品前的业务校验与归一化。
 * 服务层在事务内调用；返回 null 表示该日不应存在记录（调用方删除已有记录）。
 */
import { isValidLocalDate, type LocalDate } from './LocalDate';
import type { GoalVersion } from './Goals';
import { MAX_DAILY_QUANTITY } from './Sequential';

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

/** 须是真实日期且不晚于今天（修习日）；记录、开始日期与自由选品共用。 */
export function checkNotFutureDate(date: LocalDate, today: LocalDate): void {
  if (!isValidLocalDate(date)) throw new RuleViolation('INVALID_DATE', `Invalid date: ${date}`);
  if (date > today) throw new RuleViolation('FUTURE_DATE', 'Date cannot be in the future');
}

/** 当天在任务生效区间 [开始日, 归档日) 内。 */
export function isEffectiveOn(task: TaskWindow, date: LocalDate): boolean {
  return task.activeFrom <= date && (task.archivedFrom === null || date < task.archivedFrom);
}

/** 今天起已不再出现：设了归档日且归档日不晚于今天。归档日在以后的日课今天仍出现，不算已归档。 */
export function isArchivedBy(task: TaskWindow, today: LocalDate): boolean {
  return task.archivedFrom !== null && task.archivedFrom <= today;
}

/** 记录日期须是真实日期，且在 [activeFrom, archivedFrom) 内、不晚于今天（修习日）。 */
export function checkRecordDate(task: TaskWindow, date: LocalDate, today: LocalDate): void {
  checkNotFutureDate(date, today);
  if (!isEffectiveOn(task, date)) {
    if (date < task.activeFrom) throw new RuleViolation('BEFORE_ACTIVE', 'Date is before the task started; use the baseline');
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

/** 两份记录内容是否相同；分项按键比较，与顺序无关。用于把重复提交视为成功。 */
export function sameEntry(a: DailyEntry, b: DailyEntry): boolean {
  if (a.mode === 'SUBTASK' || b.mode === 'SUBTASK') {
    if (a.mode !== 'SUBTASK' || b.mode !== 'SUBTASK' || a.values.length !== b.values.length) return false;
    const quantities = new Map<string, number>();
    for (const value of a.values) quantities.set(value.key, value.quantity);
    return b.values.every((value): boolean => quantities.get(value.key) === value.quantity);
  }
  return a.mode === b.mode && a.quantity === b.quantity;
}

/** 两份按段序排好的自由选品明细是否相同。 */
export function sameFreeItems(a: FreeItem[], b: FreeItem[]): boolean {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index++) {
    if (a[index].chapterOrdinal !== b[index].chapterOrdinal || a[index].repeatCount !== b[index].repeatCount) return false;
  }
  return true;
}
