import { RuleViolation } from '../domain/DailyRecord';

/**
 * 读取时的行身份与版本。修改或删除已有记录时两者都要对上：删除后同一天重建的新行版本也从 1 开始，
 * 只比版本会把旧画面上的修改写到新行上。
 */
export interface RowVersion {
  id: string;
  revision: number;
}

export function staleRecord(): RuleViolation {
  return new RuleViolation('STALE_RECORD', 'The record was changed elsewhere; reload and check');
}

// 调用方读取的必须正是这一行；身份不同说明读取后原记录已删除、当天又建了新记录。
export function readThisRow(expected: RowVersion | null, existingId: string): RowVersion {
  if (expected === null || expected.id !== existingId) throw staleRecord();
  return expected;
}
