import { i18n } from '@kit.LocalizationKit';
import type { LunarPort } from '../application/LunarPort';
import { addDays } from '../domain/LocalDate';
import type { LocalDate } from '../domain/LocalDate';
import type { LunarDay } from '../domain/Observances';

interface LunarDate {
  month: number;
  day: number;
  leap: boolean;
}

// 纪念日列表要逐日换算一年多，复用同一个日历对象；ArkTS 单线程，不会并发改它。
let shared: i18n.Calendar | null = null;

/** 取修习日当天正午换算，不用当前时刻，免得日界前后取错天。平台月份从 0 起。 */
function lunarDate(date: LocalDate): LunarDate {
  const values = date.split('-').map((part: string): number => Number(part));
  if (shared === null) shared = i18n.getCalendar('zh-Hans', 'chinese');
  const calendar = shared;
  calendar.setTime(new Date(values[0], values[1] - 1, values[2], 12, 0, 0));
  const result: LunarDate = {
    month: calendar.get('month') + 1,
    day: calendar.get('date'),
    leap: calendar.get('is_leap_month') === 1,
  };
  return result;
}

/** 系统农历的唯一调用处。从这天往后数到“三十”：落在三十是大月，落在下月初一是小月。 */
export function lunarDayOf(date: LocalDate): LunarDay {
  const today = lunarDate(date);
  const probe = lunarDate(addDays(date, 30 - today.day));
  const lunar: LunarDay = { month: today.month, day: today.day, leap: today.leap, smallMonth: probe.day !== 30 };
  return lunar;
}

/** 注入应用层服务与桌面卡片的只读农历端口。 */
export const systemLunarPort: LunarPort = {
  lunarOf: (date: LocalDate): LunarDay => lunarDayOf(date),
};
