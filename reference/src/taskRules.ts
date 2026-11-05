/**
 * 任务生命周期：开始日期调整、归档与删除的前置条件。
 * lastRecordDate / firstRecordDate 为该任务已有日记录的最晚 / 最早日期，没有记录时为 null。
 */
import { isValidLocalDate, type LocalDate } from './localDate.ts';
import { RuleViolation, type TaskWindow } from './dailyRecord.ts';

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
 * 调整时服务层须同时把首个目标版本的生效日改为新的开始日期，并提示基线含义随之改变：
 * 基线表示“开始日期之前”的累计。
 */
export function checkActiveFromChange(
  task: TaskWindow,
  newActiveFrom: LocalDate,
  firstRecordDate: LocalDate | null,
  today: LocalDate
): void {
  if (!isValidLocalDate(newActiveFrom)) throw new RuleViolation('INVALID_DATE', `Invalid date: ${newActiveFrom}`);
  if (newActiveFrom > today) throw new RuleViolation('FUTURE_DATE', 'Start date cannot be in the future');
  if (firstRecordDate !== null && newActiveFrom > firstRecordDate) {
    throw new RuleViolation('RECORDS_BEFORE_ACTIVE', 'Records exist before the new start date');
  }
  if (task.archivedFrom !== null && newActiveFrom > task.archivedFrom) {
    throw new RuleViolation('AFTER_ARCHIVED', 'Start date cannot be after the archive date');
  }
}

/** 只有从未产生日记录的任务可以删除；有记录的任务只能归档。 */
export function checkTaskDeletable(recordCount: number): void {
  if (recordCount > 0) throw new RuleViolation('HAS_RECORDS', 'Tasks with records can only be archived');
}
