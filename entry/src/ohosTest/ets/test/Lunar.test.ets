import { describe, it, expect } from '@ohos/hypium';
import { lunarDayOf } from '../../../main/ets/infrastructure/LunarCalendar';
import type { LunarDay } from '../../../main/ets/domain/Observances';

interface Expected {
  date: string;
  month: number;
  day: number;
  leap: boolean;
  smallMonth: boolean;
}

// 月日与闰月来自公开万年历（春节、中秋、闰月首日，2025 年腊月没有三十、2024 年有），
// 2026-11-22 又用电脑上 Node 的 ICU 中国农历逐条复核；大小月除这两条腊月外只经 ICU 核对。
const CALENDAR: Expected[] = [
  { date: '2024-02-10', month: 1, day: 1, leap: false, smallMonth: true },
  { date: '2025-01-29', month: 1, day: 1, leap: false, smallMonth: false },
  { date: '2026-02-17', month: 1, day: 1, leap: false, smallMonth: false },
  { date: '2023-03-22', month: 2, day: 1, leap: true, smallMonth: true },
  { date: '2025-07-25', month: 6, day: 1, leap: true, smallMonth: true },
  { date: '2024-09-17', month: 8, day: 15, leap: false, smallMonth: false },
  { date: '2025-10-06', month: 8, day: 15, leap: false, smallMonth: true },
  { date: '2025-01-27', month: 12, day: 28, leap: false, smallMonth: true },
  { date: '2025-01-28', month: 12, day: 29, leap: false, smallMonth: true },
  { date: '2024-02-09', month: 12, day: 30, leap: false, smallMonth: false },
];

function describeDay(lunar: LunarDay): string {
  return `${lunar.leap ? '闰' : ''}${lunar.month}月${lunar.day}日${lunar.smallMonth ? '（小月）' : ''}`;
}

export default function lunarTests(): void {
  describe('LunarOnDevice', (): void => {
    it('systemChineseCalendarMatchesThePublishedCalendar', 0, (): void => {
      const wrong: string[] = [];
      for (const row of CALENDAR) {
        const lunar = lunarDayOf(row.date);
        if (lunar.month !== row.month || lunar.day !== row.day || lunar.leap !== row.leap || lunar.smallMonth !== row.smallMonth) {
          const want: LunarDay = { month: row.month, day: row.day, leap: row.leap, smallMonth: row.smallMonth };
          wrong.push(`${row.date}: 得到 ${describeDay(lunar)}，应为 ${describeDay(want)}`);
        }
      }
      expect(wrong.join('；')).assertEqual('');
    });
  });
}
