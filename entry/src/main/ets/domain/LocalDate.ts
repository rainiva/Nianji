/**
 * 修习日（local date）规则：日期格式、真实日历校验与日界换算。
 * 无 I/O；迁移 ArkTS 时保持同名函数与语义。
 */
export type LocalDate = string; // YYYY-MM-DD

/** 用户未设置日界时间时的默认值（点钟）。早于日界的时刻归前一天；可设范围 0..DAY_START_HOUR_MAX。 */
export const DEFAULT_DAY_START_HOUR = 3;
export const DAY_START_HOUR_MAX = 6;

/** 日界时间须是 0..DAY_START_HOUR_MAX 的整点。 */
export function isValidDayStartHour(hour: number): boolean {
  return Number.isInteger(hour) && hour >= 0 && hour <= DAY_START_HOUR_MAX;
}

const PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidLocalDate(value: string): boolean {
  const match = PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  return day <= new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addDays(date: LocalDate, days: number): LocalDate {
  if (!isValidLocalDate(date)) throw new Error(`Invalid local date: ${date}`);
  const [year, month, day] = date.split('-').map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return shifted.toISOString().slice(0, 10);
}

/** 设备本地时钟读数；由平台层用本地时区的 getter 取得，不传 UTC 时间戳。 */
export interface LocalClock {
  year: number;
  month: number; // 1..12
  day: number;
  hour: number; // 0..23
}

/** 当前时刻属于哪个修习日：早于日界时间的时刻归前一天。 */
export function practiceDate(clock: LocalClock, dayStartHour: number): LocalDate {
  if (!isValidDayStartHour(dayStartHour)) throw new Error('Invalid day start hour');
  if (!Number.isInteger(clock.hour) || clock.hour < 0 || clock.hour > 23) throw new Error('Invalid clock hour');
  const calendar = `${String(clock.year).padStart(4, '0')}-${String(clock.month).padStart(2, '0')}-${String(clock.day).padStart(2, '0')}`;
  if (!isValidLocalDate(calendar)) throw new Error(`Invalid clock date: ${calendar}`);
  return clock.hour < dayStartHour ? addDays(calendar, -1) : calendar;
}

/** 从本机时刻到下一个日界整点还有几分钟；正好在日界上时为一整天。桌面卡片据此安排换天刷新。 */
export function minutesUntilNextDayStart(hour: number, minute: number, dayStartHour: number): number {
  if (!isValidDayStartHour(dayStartHour)) throw new Error('Invalid day start hour');
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) throw new Error('Invalid clock hour');
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) throw new Error('Invalid clock minute');
  const now = hour * 60 + minute;
  const start = dayStartHour * 60;
  return now < start ? start - now : 24 * 60 - now + start;
}
