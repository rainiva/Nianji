/**
 * 每日一行回向与备注纯规则：去首尾空白、空串视为删除、按 Unicode 码点校验上限 100 字。
 */
import { RuleViolation } from './DailyRecord';

export const MAX_DAILY_NOTE_LENGTH: number = 100;

/** 按 Unicode 码点数统计长度，与 SQLite length(TEXT) 口径一致。 */
export function codePointLength(text: string): number {
  return Array.from<string>(text).length;
}

/** 去首尾空白；空串返回 null（视为删除）；超过 MAX_DAILY_NOTE_LENGTH 抛 NOTE_TOO_LONG。 */
export function normalizeDailyNote(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  if (codePointLength(trimmed) > MAX_DAILY_NOTE_LENGTH) {
    throw new RuleViolation('NOTE_TOO_LONG', `Daily note exceeds ${MAX_DAILY_NOTE_LENGTH} characters`);
  }
  return trimmed;
}
