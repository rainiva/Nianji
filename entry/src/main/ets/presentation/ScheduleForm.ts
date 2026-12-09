/**
 * 重复周期与暂停日课的展示文案与状态模型（纯函数，无平台依赖）。
 */
import type { DayTask } from '../application/DayQueryService';
import { addDays, type LocalDate } from '../domain/LocalDate';
import { EVERY_DAY_SCHEDULE, validateScheduleSpec, type PauseSpan, type ScheduleKind, type ScheduleSpec } from '../domain/Schedule';
import { monthDay } from './Format';

export interface ScheduleOptionItem {
  kind: ScheduleKind;
  title: string;
  subtitle: string | null; // 未选中时“每天 / 每周 / 自选农历日”保持纯净单行
}

export const SCHEDULE_OPTIONS: ScheduleOptionItem[] = [
  { kind: 'EVERY_DAY', title: '每天', subtitle: null },
  { kind: 'WEEKLY', title: '每周', subtitle: null },
  { kind: 'LUNAR_FIRST_FIFTEENTH', title: '初一、十五', subtitle: '农历每月初一、十五（闰月照常）' },
  { kind: 'LUNAR_TEN_FAST', title: '十斋日', subtitle: '初一、初八、十四、十五、十八、廿三、廿四、廿八、廿九、三十（小月顺推）' },
  { kind: 'LUNAR_CUSTOM', title: '自选农历日', subtitle: null },
];

export const WEEKDAY_LABELS: string[] = ['一', '二', '三', '四', '五', '六', '日'];

export const LUNAR_DAY_LABELS: string[] = [
  '初一', '初二', '初三', '初四', '初五',
  '初六', '初七', '初八', '初九', '初十',
  '十一', '十二', '十三', '十四', '十五',
  '十六', '十七', '十八', '十九', '二十',
  '廿一', '廿二', '廿三', '廿四', '廿五',
  '廿六', '廿七', '廿八', '廿九', '三十',
];

export const LUNAR_CUSTOM_THIRTY_NOTE: string = '小月没有三十时，自动落在该月廿九；闰月照常。';

export function lunarDayLabel(day: number): string {
  return LUNAR_DAY_LABELS[day - 1] ?? `${day}`;
}

/** 重复周期在表单与折叠区里的一行摘要。 */
export function scheduleSummary(spec: ScheduleSpec): string {
  const valid = validateScheduleSpec(spec);
  if (valid.kind === 'EVERY_DAY') return '每天';
  if (valid.kind === 'LUNAR_FIRST_FIFTEENTH') return '农历 · 初一、十五';
  if (valid.kind === 'LUNAR_TEN_FAST') return '农历 · 十斋日';
  if (valid.kind === 'WEEKLY') {
    const days = valid.weekdays ?? [];
    return `每周${days.map((d: number): string => WEEKDAY_LABELS[d - 1]).join('、')}`;
  }
  const days = valid.lunarDays ?? [];
  if (days.length <= 3) {
    return `农历 · ${days.map((d: number): string => lunarDayLabel(d)).join('、')}`;
  }
  return `农历 · ${days.slice(0, 2).map((d: number): string => lunarDayLabel(d)).join('、')}等 ${days.length} 天`;
}

/** 切换每周某天（至少保留 1 天；全选 7 天时在确认时由 validateScheduleSpec 自动归一为每天）。 */
export function toggleWeekday(current: number[], day: number): number[] {
  if (current.includes(day)) {
    if (current.length <= 1) return current.slice();
    return current.filter((item: number): boolean => item !== day);
  }
  return current.concat([day]).sort((a: number, b: number): number => a - b);
}

/** 切换自选农历某天（至少保留 1 天）。 */
export function toggleLunarDay(current: number[], day: number): number[] {
  if (current.includes(day)) {
    if (current.length <= 1) return current.slice();
    return current.filter((item: number): boolean => item !== day);
  }
  return current.concat([day]).sort((a: number, b: number): number => a - b);
}

export function buildDraftSchedule(kind: ScheduleKind, weekdays: number[], lunarDays: number[]): ScheduleSpec {
  if (kind === 'WEEKLY') {
    const days = weekdays.length > 0 ? weekdays : [6, 7];
    return validateScheduleSpec({ kind: 'WEEKLY', weekdays: days });
  }
  if (kind === 'LUNAR_CUSTOM') {
    const days = lunarDays.length > 0 ? lunarDays : [1, 15];
    return validateScheduleSpec({ kind: 'LUNAR_CUSTOM', lunarDays: days });
  }
  if (kind === 'LUNAR_FIRST_FIFTEENTH') return { kind: 'LUNAR_FIRST_FIFTEENTH' };
  if (kind === 'LUNAR_TEN_FAST') return { kind: 'LUNAR_TEN_FAST' };
  return EVERY_DAY_SCHEDULE;
}

export type PauseActionMode = 'NEW' | 'RESUME_MANUAL' | 'PAUSED_AUTO' | 'SCHEDULED';

export interface PauseActionRowModel {
  title: string;
  note: string;
  mode: PauseActionMode;
}

/** 编辑页末尾暂停入口的客观结果文案。 */
export function pauseActionRow(pause: PauseSpan | null, today: LocalDate): PauseActionRowModel {
  if (pause === null) {
    return { title: '暂停日课', note: '暂停期间不计入今日目标，历史保留', mode: 'NEW' };
  }
  if (pause.startDate > today) {
    const tail = pause.resumeDate === null ? '手动恢复' : `${monthDay(pause.resumeDate)}恢复`;
    return { title: '已安排暂停', note: `${monthDay(pause.startDate)}起暂停，${tail}`, mode: 'SCHEDULED' };
  }
  if (pause.resumeDate === null) {
    return { title: '恢复日课', note: `${monthDay(pause.startDate)}起已暂停，点此恢复`, mode: 'RESUME_MANUAL' };
  }
  const lastPaused = addDays(pause.resumeDate, -1);
  const span = pause.startDate === lastPaused
    ? `${monthDay(pause.startDate)}暂停`
    : `${monthDay(pause.startDate)}～${monthDay(lastPaused)}暂停`;
  return { title: '暂停中', note: `${span}，${monthDay(pause.resumeDate)}恢复`, mode: 'PAUSED_AUTO' };
}

/** 今天已有记录时默认明天起暂停，否则默认今天起暂停。 */
export function defaultPauseStart(hasTodayRecord: boolean, today: LocalDate): LocalDate {
  return hasTodayRecord ? addDays(today, 1) : today;
}

/** 若修改开始暂停日期后 >= 恢复日期，自动将恢复日期顺延至开始日次日。 */
export function normalizePauseDates(start: LocalDate, resume: LocalDate | null): LocalDate | null {
  if (resume === null) return null;
  return resume <= start ? addDays(start, 1) : resume;
}

function dayDiff(from: LocalDate, to: LocalDate): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86400000);
}

/** 暂停半屏底部 1 句动态人话结论。 */
export function pausePreviewSentence(
  start: LocalDate, autoResume: boolean, resume: LocalDate | null, today: LocalDate
): string {
  const startLabel = start === today ? '今天' : (start === addDays(today, 1) ? '明天' : monthDay(start));
  if (!autoResume || resume === null) {
    return `${startLabel}起暂停，需要时再手动恢复。`;
  }
  const effectiveResume = normalizePauseDates(start, resume) as LocalDate;
  const days = dayDiff(start, effectiveResume);
  return `${startLabel}起暂停 ${days} 天，${monthDay(effectiveResume)}自动恢复。`;
}

/** 折叠区内每一项的原因短注。 */
export function offPlanReasonNote(task: DayTask): string {
  if (task.offPlanReason === 'PAUSED') {
    if (task.pause !== null && task.pause.resumeDate !== null) {
      return `已暂停 · ${monthDay(task.pause.resumeDate)}恢复`;
    }
    return '已暂停 · 手动恢复';
  }
  return `计划：${scheduleSummary(task.schedule)}`;
}
