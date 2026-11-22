/**
 * 十斋日与佛菩萨纪念日：给定农历月日，求当天的标记。只显示，不提醒；名单由用户 2026-11-22 选定。
 * 含义见产品规划“农历与斋日”。农历由系统换算，见 infrastructure/LunarCalendar。
 */

import { addDays } from './LocalDate';
import type { LocalDate } from './LocalDate';

export interface LunarDay {
  month: number;       // 1～12
  day: number;         // 1～30
  leap: boolean;       // 闰月
  smallMonth: boolean; // 这个月只有 29 天
}

export interface Memorial {
  month: number;
  day: number;
  name: string;
}

export const TEN_FAST_DAY_MARK = '十斋日';

const BIG_MONTH_FAST_DAYS: number[] = [1, 8, 14, 15, 18, 23, 24, 28, 29, 30];
const SMALL_MONTH_FAST_DAYS: number[] = [1, 8, 14, 15, 18, 23, 24, 27, 28, 29];

/** 按农历月日排列；同日多条时按此顺序写。 */
export const MEMORIALS: Memorial[] = [
  { month: 1, day: 1, name: '弥勒菩萨圣诞' },
  { month: 1, day: 6, name: '定光佛圣诞' },
  { month: 2, day: 8, name: '释迦牟尼佛出家' },
  { month: 2, day: 15, name: '释迦牟尼佛涅槃' },
  { month: 2, day: 19, name: '观世音菩萨圣诞' },
  { month: 2, day: 21, name: '普贤菩萨圣诞' },
  { month: 3, day: 16, name: '准提菩萨圣诞' },
  { month: 4, day: 4, name: '文殊菩萨圣诞' },
  { month: 4, day: 8, name: '释迦牟尼佛圣诞' },
  { month: 4, day: 28, name: '药王菩萨圣诞' },
  { month: 5, day: 13, name: '伽蓝菩萨圣诞' },
  { month: 6, day: 3, name: '韦驮菩萨圣诞' },
  { month: 6, day: 19, name: '观世音菩萨成道' },
  { month: 7, day: 13, name: '大势至菩萨圣诞' },
  { month: 7, day: 15, name: '佛欢喜日' },
  { month: 7, day: 24, name: '龙树菩萨圣诞' },
  { month: 7, day: 30, name: '地藏菩萨圣诞' },
  { month: 8, day: 22, name: '燃灯佛圣诞' },
  { month: 9, day: 19, name: '观世音菩萨出家' },
  { month: 9, day: 30, name: '药师佛圣诞' },
  { month: 10, day: 5, name: '达摩祖师圣诞' },
  { month: 11, day: 17, name: '阿弥陀佛圣诞' },
  { month: 12, day: 8, name: '释迦牟尼佛成道' },
  { month: 12, day: 23, name: '监斋菩萨圣诞' },
  { month: 12, day: 29, name: '华严菩萨圣诞' },
];

/** 小月没有三十，十斋日的最后三天改为廿七、廿八、廿九；闰月照常。 */
export function isTenFastDay(lunar: LunarDay): boolean {
  return (lunar.smallMonth ? SMALL_MONTH_FAST_DAYS : BIG_MONTH_FAST_DAYS).includes(lunar.day);
}

/** 只标在正月份，闰月不重复；落在三十的遇小月提前到廿九。 */
export function memorialsOn(lunar: LunarDay): string[] {
  if (lunar.leap) return [];
  return MEMORIALS
    .filter((memorial: Memorial): boolean => memorial.month === lunar.month
      && (memorial.day === lunar.day || (memorial.day === 30 && lunar.smallMonth && lunar.day === 29)))
    .map((memorial: Memorial): string => memorial.name);
}

/** 当天全部标记：先十斋日，再按名单顺序写纪念日。 */
export function observancesOn(lunar: LunarDay): string[] {
  const marks: string[] = isTenFastDay(lunar) ? [TEN_FAST_DAY_MARK] : [];
  return marks.concat(memorialsOn(lunar));
}

export interface MemorialDay {
  name: string;
  date: LocalDate;
  lunar: LunarDay;
  daysAway: number; // 0 为当天
}

// 同一农历月日两次出现最多相隔 385 天（含闰月的一年），多留几天余量。
const MEMORIAL_SEARCH_DAYS = 400;

/** 每个纪念日的下一次（当天算在内），按日期排。lunarOf 由系统农历换算提供。 */
export function nextMemorials(start: LocalDate, lunarOf: (date: LocalDate) => LunarDay): MemorialDay[] {
  const found: MemorialDay[] = [];
  const seen = new Set<string>();
  for (let offset = 0; offset < MEMORIAL_SEARCH_DAYS && seen.size < MEMORIALS.length; offset++) {
    const date = addDays(start, offset);
    const lunar = lunarOf(date);
    for (const name of memorialsOn(lunar)) {
      if (seen.has(name)) continue;
      seen.add(name);
      const day: MemorialDay = { name: name, date: date, lunar: lunar, daysAway: offset };
      found.push(day);
    }
  }
  return found;
}
