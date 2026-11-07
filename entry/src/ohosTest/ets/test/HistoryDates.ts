import { addDays, isValidLocalDate } from '../../../main/ets/domain/LocalDate';
import { localDate } from '../../../main/ets/presentation/Format';

export interface HistoryDates {
  today: string;
  yesterday: string;
}

/** 测试与应用共用日期算法；修习日以界面“今天”为准，不能用设备日历日代替。 */
export function historyDates(monthTitle: string, dayTitle: string, expected: string = ''): HistoryDates {
  if (!dayTitle.endsWith(' · 今天')) throw new Error('应用修习日发生变化：原日期已不再是今天，请重跑用例');
  const month = /^(\d{4})年(\d{1,2})月$/.exec(monthTitle);
  const day = /^(\d{1,2})月(\d{1,2})日 周[一二三四五六日] · 今天$/.exec(dayTitle);
  if (month === null || day === null || Number(month[2]) !== Number(day[1])) throw new Error('历史日期标题不一致');
  const today = localDate(Number(month[1]), Number(day[1]), Number(day[2]));
  if (!isValidLocalDate(today)) throw new Error('历史日期标题无效');
  if (expected !== '' && today !== expected) throw new Error(`应用修习日发生变化：${expected} → ${today}，请重跑用例`);
  const dates: HistoryDates = { today: today, yesterday: addDays(today, -1) };
  return dates;
}
