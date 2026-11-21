/**
 * 任务定义的校验，以及开始日期、归档与删除的前置条件。
 * lastRecordDate / firstRecordDate 为该任务已有日记录的最晚 / 最早日期，没有记录时为 null。
 */
import { addDays, isValidLocalDate, type LocalDate } from './LocalDate';
import { checkNotFutureDate, isArchivedBy, RuleViolation, type TaskKind, type TaskWindow } from './DailyRecord';
import type { Baseline } from './Sequential';

/** 任务创建后的资料，字段与 task 表一一对应。 */
export interface TaskDefinition {
  kind: TaskKind;
  name: string;
  unit: string | null;           // 数量任务必填；顺序任务为 null，单位取自经典
  scriptureId: string | null;    // 顺序任务必填；固定品与 fixedChapterId 同时填写
  fixedChapterId: string | null;
  baselineQuantity: number;      // 数量任务：开始日期之前的累计量
  baselineBooks: number;         // 顺序任务：已完成部数
  baselineProgress: number;      // 顺序任务：当前一轮已读段数，0 ≤ P < 段数
  longGoal: number | null;       // 数量任务按自身单位，顺序任务按完整部数
}

function isCount(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

/** 顺序基线：已完成部数与当前一轮已读段数都是非负整数，且已读段数小于段数。创建任务与修改基线共用。 */
export function checkSequentialBaseline(baseline: Baseline, chapterCount: number): void {
  if (!isCount(baseline.completedBooks) || !isCount(baseline.progressChapters)) {
    throw new RuleViolation('INVALID_BASELINE', 'Baseline values must be non-negative integers');
  }
  if (baseline.progressChapters >= chapterCount) {
    throw new RuleViolation('BASELINE_PROGRESS_OUT_OF_RANGE', 'Progress in the current round must be less than the chapter count');
  }
}

function trimmed(definition: TaskDefinition, name: string, unit: string | null): TaskDefinition {
  const copy: TaskDefinition = {
    kind: definition.kind,
    name: name,
    unit: unit,
    scriptureId: definition.scriptureId,
    fixedChapterId: definition.fixedChapterId,
    baselineQuantity: definition.baselineQuantity,
    baselineBooks: definition.baselineBooks,
    baselineProgress: definition.baselineProgress,
    longGoal: definition.longGoal,
  };
  return copy;
}

/** 校验任务资料并返回去掉首尾空白后的副本。chapterCount 为所选经典的段数，没有经典时为 null。 */
export function validateTaskDefinition(definition: TaskDefinition, chapterCount: number | null): TaskDefinition {
  const name = definition.name.trim();
  if (name === '') throw new RuleViolation('EMPTY_NAME', 'Task name is required');
  const longGoal = definition.longGoal;
  if (longGoal !== null && (!Number.isSafeInteger(longGoal) || longGoal < 1)) {
    throw new RuleViolation('INVALID_LONG_GOAL', 'Long-term goal must be a positive integer or empty');
  }
  if (!isCount(definition.baselineQuantity)) {
    throw new RuleViolation('INVALID_BASELINE', 'Baseline values must be non-negative integers');
  }
  if (definition.kind === 'SEQUENTIAL') {
    if (definition.scriptureId === null || chapterCount === null) {
      throw new RuleViolation('MISSING_SCRIPTURE', 'Sequential tasks need a scripture');
    }
    if (definition.unit !== null || definition.fixedChapterId !== null || definition.baselineQuantity !== 0) {
      throw new RuleViolation('FIELD_NOT_ALLOWED', 'Sequential tasks take the unit from the scripture and have no fixed chapter or quantity baseline');
    }
    const baseline: Baseline = { completedBooks: definition.baselineBooks, progressChapters: definition.baselineProgress };
    checkSequentialBaseline(baseline, chapterCount);
    return trimmed(definition, name, null);
  }
  const unit = (definition.unit ?? '').trim();
  if (unit === '') throw new RuleViolation('EMPTY_UNIT', 'Count tasks need a unit');
  if ((definition.scriptureId === null) !== (definition.fixedChapterId === null)) {
    throw new RuleViolation('INCOMPLETE_FIXED_CHAPTER', 'A fixed chapter needs both the scripture and the chapter');
  }
  if (definition.baselineBooks !== 0 || definition.baselineProgress !== 0) {
    throw new RuleViolation('FIELD_NOT_ALLOWED', 'Count tasks have no sequential baseline');
  }
  return trimmed(definition, name, unit);
}

/** 开始日期须是真实日期且不晚于今天（修习日）。 */
export function checkStartDate(date: LocalDate, today: LocalDate): void {
  checkNotFutureDate(date, today);
}

/**
 * 默认归档日：今天与开始日期中较晚的一天；若那天及以后已有记录，则为最后一条记录的次日。
 * 结果总能通过 checkArchiveDate（不早于开始日期、晚于最后一条记录）。
 */
export function defaultArchiveDate(lastRecordDate: LocalDate | null, today: LocalDate, activeFrom: LocalDate): LocalDate {
  const earliest = activeFrom > today ? activeFrom : today;
  if (lastRecordDate === null || lastRecordDate < earliest) return earliest;
  return addDays(lastRecordDate, 1);
}

/**
 * 归档日当天起任务不再出现。归档日不得早于开始日，且必须晚于最后一条记录，
 * 否则会有记录落在归档之后；需要先删除那些记录或另选日期。
 */
export function checkArchiveDate(task: TaskWindow, archivedFrom: LocalDate, lastRecordDate: LocalDate | null): void {
  if (!isValidLocalDate(archivedFrom)) throw new RuleViolation('INVALID_DATE', `Invalid date: ${archivedFrom}`);
  if (archivedFrom < task.activeFrom) throw new RuleViolation('BEFORE_ACTIVE', 'Archive date is before the task started');
  if (lastRecordDate !== null && archivedFrom <= lastRecordDate) {
    throw new RuleViolation('RECORDS_AFTER_ARCHIVE', 'Records exist on or after the archive date');
  }
}

/**
 * 开始日期可以提前（用于补记建任务之前的日子），也可以推后到第一条记录当天为止，不得晚于今天。
 * 调整时服务层在同一事务内按 rebaseGoalVersions 调整目标版本（提前移首版，推后保留新开始日当天生效的版本），
 * 并提示基线含义随之改变：
 * 基线表示“开始日期之前”的累计。
 */
export function checkActiveFromChange(
  task: TaskWindow,
  newActiveFrom: LocalDate,
  firstRecordDate: LocalDate | null,
  today: LocalDate
): void {
  checkStartDate(newActiveFrom, today);
  if (firstRecordDate !== null && newActiveFrom > firstRecordDate) {
    throw new RuleViolation('RECORDS_BEFORE_ACTIVE', 'Records exist before the new start date');
  }
  if (task.archivedFrom !== null && newActiveFrom > task.archivedFrom) {
    throw new RuleViolation('AFTER_ARCHIVED', 'Start date cannot be after the archive date');
  }
}

/** 从未产生日记录的任务可以删除；有记录的须已归档（归档日不晚于今天），删除时连同全部记录。 */
export function canDeleteTask(task: TaskWindow, recordCount: number, today: LocalDate): boolean {
  return recordCount === 0 || isArchivedBy(task, today);
}

export function checkTaskDeletable(task: TaskWindow, recordCount: number, today: LocalDate): void {
  if (!canDeleteTask(task, recordCount, today)) {
    throw new RuleViolation('HAS_RECORDS', 'A task with records must be archived before it can be deleted');
  }
}
