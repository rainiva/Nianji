import { addDays, isValidLocalDate } from '../../../main/ets/domain/LocalDate';
import { localDate } from '../../../main/ets/presentation/Format';

export interface HistoryDates {
  today: string;
  yesterday: string;
}

const LUNAR_SUFFIX: string = '(?: · (?:闰)?(?:正|二|三|四|五|六|七|八|九|十|十一|十二)月(?:初[一二三四五六七八九]|十[一二三四五六七八九]?|廿[一二三四五六七八九]|二十|三十))?';

/** 测试与应用共用日期算法；修习日以界面“今天”为准，不能用设备日历日代替。 */
export function historyDates(monthTitle: string, dayTitle: string, expected: string = ''): HistoryDates {
  if (!dayTitle.endsWith(' · 今天') && !dayTitle.includes(' · 今天 · ')) {
    throw new Error('应用修习日发生变化：原日期已不再是今天，请重跑用例');
  }
  const month = /^(\d{4})年(\d{1,2})月$/.exec(monthTitle);
  const day = new RegExp(`^(\\d{1,2})月(\\d{1,2})日 周[一二三四五六日] · 今天${LUNAR_SUFFIX}$`).exec(dayTitle);
  if (month === null || day === null || Number(month[2]) !== Number(day[1])) throw new Error('历史日期标题不一致');
  const today = localDate(Number(month[1]), Number(day[1]), Number(day[2]));
  if (!isValidLocalDate(today)) throw new Error('历史日期标题无效');
  if (expected !== '' && today !== expected) throw new Error(`应用修习日发生变化：${expected} → ${today}，请重跑用例`);
  const dates: HistoryDates = { today: today, yesterday: addDays(today, -1) };
  return dates;
}
