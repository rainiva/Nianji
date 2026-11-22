/** 日期后接农历，有标记的日子多一行小字；今日页页头与历史页标题共用。规则见 domain/Observances。 */
import { observancesOn } from '../domain/Observances';
import type { LunarDay } from '../domain/Observances';

const MONTHS: string[] = ['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
const TENS: string[] = ['初', '十', '廿', '三'];
const DIGITS: string[] = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

export interface LunarLines {
  segments: string[];   // 大字号按段换行，分隔点留在前段末尾
  line: string;         // 同一行连写
  lunar: string;        // 农历一段（line 的末尾），今日页单独着色
  marks: string | null; // 第二行；没有标记为 null
  spoken: string;       // 两行连成的读屏整句
}

function dayName(day: number): string {
  if (day === 10) return '初十';
  if (day === 20) return '二十';
  if (day === 30) return '三十';
  return `${TENS[Math.floor(day / 10)]}${DIGITS[day % 10]}`;
}

export function lunarText(lunar: LunarDay): string {
  return `${lunar.leap ? '闰' : ''}${MONTHS[lunar.month - 1]}月${dayName(lunar.day)}`;
}

/** dateSegments 是页面原有的日期分段（今日页一段，历史页按段）。 */
export function withLunar(dateSegments: string[], lunar: LunarDay): LunarLines {
  const date = lunarText(lunar);
  const last = dateSegments.length - 1;
  const segments = dateSegments.slice(0, last).concat([`${dateSegments[last]} ·`, date]);
  const marks = observancesOn(lunar);
  const spokenParts = dateSegments.map((segment: string): string => segment.replace(/ ·$/, ''))
    .concat([date]).concat(marks);
  const lines: LunarLines = {
    segments: segments,
    line: segments.join(' '),
    lunar: date,
    marks: marks.length === 0 ? null : marks.join(' · '),
    spoken: spokenParts.join('，'),
  };
  return lines;
}
