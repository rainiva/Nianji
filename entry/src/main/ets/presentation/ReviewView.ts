/**
 * 回顾与报数的纯展示投影：三段区间计算、翻月/翻年边界、顺序通读与数量行文案、圆满轻注与报数纯文本拼接。
 */
import { addDays, type LocalDate } from '../domain/LocalDate';
import type { RangeFreeItem, RangeTaskItem } from '../domain/RangeStats';
import { grouped, localDate } from './Format';

interface DateParts {
  year: number;
  month: number;
  day: number;
}

function splitDate(date: LocalDate): DateParts {
  const parts = date.split('-');
  return { year: Number(parts[0]), month: Number(parts[1]), day: Number(parts[2]) };
}

function monthLastDay(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export type ReviewTab = 'MONTH' | 'YEAR' | 'CUSTOM';
export type CustomPreset = '7D' | '21D' | '49D' | '100D';

export interface DateRange {
  from: LocalDate;
  to: LocalDate;
}

export interface YearMonth {
  year: number;
  month: number;
}

export interface RangeTaskRowText {
  value: string;
  note: string;
}

export interface CustomPresetOption {
  preset: CustomPreset;
  label: string;
  days: number;
}

export const CUSTOM_PRESETS: CustomPresetOption[] = [
  { preset: '7D', label: '近7天', days: 7 },
  { preset: '21D', label: '近21天', days: 21 },
  { preset: '49D', label: '近49天', days: 49 },
  { preset: '100D', label: '近百日', days: 100 },
];

export function yearMonthOf(date: LocalDate): YearMonth {
  const parts = splitDate(date);
  return { year: parts.year, month: parts.month };
}

/**
 * 月度或年度的查询与报数起止日：当月/当年上界截断至 today；历史月/年取完整起止日。
 * 不允许超过 today 所在月/年。
 */
export function periodRange(tab: 'MONTH' | 'YEAR', year: number, month: number, today: LocalDate): DateRange {
  const cur = splitDate(today);
  if (tab === 'YEAR') {
    const clampedYear = year > cur.year ? cur.year : year;
    const from = localDate(clampedYear, 1, 1);
    const fullEnd = localDate(clampedYear, 12, 31);
    return { from: from, to: fullEnd > today ? today : fullEnd };
  }
  const normalized = clampMonthToToday(year, month, cur.year, cur.month);
  const from = localDate(normalized.year, normalized.month, 1);
  const fullEnd = localDate(normalized.year, normalized.month, monthLastDay(normalized.year, normalized.month));
  return { from: from, to: fullEnd > today ? today : fullEnd };
}

function clampMonthToToday(year: number, month: number, maxYear: number, maxMonth: number): YearMonth {
  if (year > maxYear || (year === maxYear && month > maxMonth)) {
    return { year: maxYear, month: maxMonth };
  }
  return { year: year, month: month };
}

export function canStepNextMonth(year: number, month: number, today: LocalDate): boolean {
  const cur = splitDate(today);
  return year < cur.year || (year === cur.year && month < cur.month);
}

export function shiftReviewMonth(year: number, month: number, delta: number, today: LocalDate): YearMonth {
  const total = year * 12 + (month - 1) + delta;
  const nextYear = Math.floor(total / 12);
  const nextMonth = total - nextYear * 12 + 1;
  const cur = splitDate(today);
  return clampMonthToToday(nextYear, nextMonth, cur.year, cur.month);
}

export function canStepNextYear(year: number, today: LocalDate): boolean {
  return year < splitDate(today).year;
}

export function shiftReviewYear(year: number, delta: number, today: LocalDate): number {
  const maxYear = splitDate(today).year;
  const next = year + delta;
  return next > maxYear ? maxYear : next;
}

export function periodHeading(tab: 'MONTH' | 'YEAR', year: number, month: number): string {
  return tab === 'YEAR' ? `${year}年` : `${year}年${month}月`;
}

export function customPresetRange(preset: CustomPreset, today: LocalDate): DateRange {
  const days = preset === '7D' ? 7 : preset === '21D' ? 21 : preset === '49D' ? 49 : 100;
  return { from: addDays(today, -(days - 1)), to: today };
}

export function matchingCustomPreset(from: LocalDate, to: LocalDate, today: LocalDate): CustomPreset | null {
  if (to !== today) return null;
  for (const option of CUSTOM_PRESETS) {
    if (addDays(today, -(option.days - 1)) === from) return option.preset;
  }
  return null;
}

/** 报数纯文本及区间副标题使用的紧凑日期前缀（单日 / 同年同月 / 同年跨月 / 跨年）。 */
export function reportDatePrefix(from: LocalDate, to: LocalDate): string {
  const a = splitDate(from);
  const b = splitDate(to);
  if (from === to) return `${a.month}月${a.day}日`;
  if (a.year === b.year && a.month === b.month) return `${a.month}月${a.day}日～${b.day}日`;
  if (a.year === b.year) return `${a.month}月${a.day}日～${b.month}月${b.day}日`;
  return `${a.year}年${a.month}月${a.day}日～${b.year}年${b.month}月${b.day}日`;
}

/** 期间圆满长期目标的纯金色轻注（无星号）。 */
export function milestoneSummaryText(tab: ReviewTab, names: string[]): string {
  if (names.length === 0) return '';
  const lead = tab === 'MONTH' ? '本月圆满' : tab === 'YEAR' ? '全年圆满' : '这段时间圆满';
  return `${lead} ${names.length} 项 · ${names.join('、')}`;
}

/**
 * 各项日课行文案：顺序通读一律使用真实分段单位 item.unit；
 * 满部写“N 部”与“共读 M ${unit} · 记过 K 天”；未满一部直写“M ${unit}”与“记过 K 天”，绝不写“0 部”。
 */
export function rangeTaskRowText(item: RangeTaskItem): RangeTaskRowText {
  const suffix = item.archived ? ' · 已归档' : '';
  if (item.kind === 'SEQUENTIAL') {
    if (item.booksCompleted > 0) {
      return {
        value: `${grouped(item.booksCompleted)} 部`,
        note: `共读 ${grouped(item.chaptersRead)} ${item.unit} · 记过 ${item.recordedDays} 天${suffix}`,
      };
    }
    return {
      value: `${grouped(item.chaptersRead)} ${item.unit}`,
      note: `记过 ${item.recordedDays} 天${suffix}`,
    };
  }
  return {
    value: `${grouped(item.total)} ${item.unit}`,
    note: `记过 ${item.recordedDays} 天${suffix}`,
  };
}

/** 报数纸笺纯文本：干净克制、不含应用水印；全取消时返回空串。 */
export function formatReportText(
  from: LocalDate,
  to: LocalDate,
  selectedTasks: RangeTaskItem[],
  selectedFree: RangeFreeItem[]
): string {
  const parts: string[] = [];
  for (const task of selectedTasks) {
    if (task.kind === 'SEQUENTIAL') {
      if (task.booksCompleted > 0) {
        parts.push(`${task.name} ${grouped(task.booksCompleted)} 部（读 ${grouped(task.chaptersRead)} ${task.unit}）`);
      } else {
        parts.push(`${task.name} ${grouped(task.chaptersRead)} ${task.unit}`);
      }
    } else {
      parts.push(`${task.name} ${grouped(task.total)} ${task.unit}`);
    }
  }
  for (const free of selectedFree) {
    parts.push(`${free.title}自由选品 ${grouped(free.instances)} ${free.segmentUnit}次`);
  }
  if (parts.length === 0) return '';
  return `${reportDatePrefix(from, to)}：${parts.join('，')}`;
}
