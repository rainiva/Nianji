/** 佛菩萨纪念日列表：每个纪念日的下一次，按公历年分段，写还有几天。规则见 domain/Observances。 */
import type { MemorialDay } from '../domain/Observances';
import { monthDay, weekday } from './Format';
import { lunarText } from './LunarText';

export interface MemorialRowModel {
  id: string;
  name: string;
  detail: string;    // 公历日期、星期与农历
  detailSegments: string[]; // 大字号按段换行，不拆开农历
  countdown: string; // “还有 N 天”，当天为“今天”
  spoken: string;
}

export interface MemorialSection {
  title: string; // “2027年”
  rows: MemorialRowModel[];
}

export function memorialSections(days: MemorialDay[]): MemorialSection[] {
  const sections: MemorialSection[] = [];
  days.forEach((day: MemorialDay, index: number): void => {
    const title = `${day.date.slice(0, 4)}年`;
    if (sections.length === 0 || sections[sections.length - 1].title !== title) {
      const section: MemorialSection = { title: title, rows: [] };
      sections.push(section);
    }
    const date = `${monthDay(day.date)} ${weekday(day.date)}`;
    const lunar = lunarText(day.lunar);
    const countdown = day.daysAway === 0 ? '今天' : `还有 ${day.daysAway} 天`;
    const row: MemorialRowModel = {
      id: `memorial-${index}`,
      name: day.name,
      detail: `${date} · ${lunar}`,
      detailSegments: [`${date} ·`, lunar],
      countdown: countdown,
      spoken: `${day.name}，${date}，${lunar}，${countdown}`,
    };
    sections[sections.length - 1].rows.push(row);
  });
  return sections;
}
