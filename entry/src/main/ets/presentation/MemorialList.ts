/** 佛菩萨纪念日列表：首条作为“最近／今日”聚焦轻卡，其余按公历年分组；末尾附十斋日说明。规则见 domain/Observances。 */
import type { MemorialDay } from '../domain/Observances';
import { monthDay, weekday } from './Format';
import { lunarText } from './LunarText';

export const TEN_FAST_DAYS_NOTE: string = '十斋日为每月农历初一、初八、十四、十五、十八、廿三、廿四、廿八、廿九、三十（小月为廿七至廿九）';

export interface MemorialRowModel {
  id: string;
  name: string;
  detail: string;           // 公历日期、星期与农历
  detailSegments: string[]; // 大字号按段换行，不拆开农历
  countdown: string;        // “还有 N 天”，当天为“今天”
  daysAway: number;
  isToday: boolean;
  spoken: string;
}

export interface MemorialSection {
  title: string; // “2027年”
  rows: MemorialRowModel[];
}

export interface MemorialPageModel {
  featuredLabel: string | null; // 当天为“今日”，其余为“最近”
  featured: MemorialRowModel | null;
  sections: MemorialSection[];
  fastDaysNote: string;
}

function memorialRow(day: MemorialDay, index: number): MemorialRowModel {
  const date = `${monthDay(day.date)} ${weekday(day.date)}`;
  const lunar = lunarText(day.lunar);
  const isToday = day.daysAway === 0;
  const countdown = isToday ? '今天' : `还有 ${day.daysAway} 天`;
  const row: MemorialRowModel = {
    id: `memorial-${index}`,
    name: day.name,
    detail: `${date} · ${lunar}`,
    detailSegments: [`${date} ·`, lunar],
    countdown: countdown,
    daysAway: day.daysAway,
    isToday: isToday,
    spoken: `${day.name}，${date}，${lunar}，${countdown}`,
  };
  return row;
}

function groupByYear(days: MemorialDay[], startIndex: number): MemorialSection[] {
  const sections: MemorialSection[] = [];
  days.forEach((day: MemorialDay, offset: number): void => {
    const title = `${day.date.slice(0, 4)}年`;
    if (sections.length === 0 || sections[sections.length - 1].title !== title) {
      const section: MemorialSection = { title: title, rows: [] };
      sections.push(section);
    }
    sections[sections.length - 1].rows.push(memorialRow(day, startIndex + offset));
  });
  return sections;
}

export function memorialSections(days: MemorialDay[]): MemorialSection[] {
  return groupByYear(days, 0);
}

/** 方案 A 页面模型：首条独立为“最近／今日”润玉轻卡，其余按公历年归入润玉大卡。 */
export function memorialPageModel(days: MemorialDay[]): MemorialPageModel {
  if (days.length === 0) {
    return { featuredLabel: null, featured: null, sections: [], fastDaysNote: TEN_FAST_DAYS_NOTE };
  }
  const featured = memorialRow(days[0], 0);
  return {
    featuredLabel: featured.isToday ? '今日' : '最近',
    featured: featured,
    sections: groupByYear(days.slice(1), 1),
    fastDaysNote: TEN_FAST_DAYS_NOTE,
  };
}
