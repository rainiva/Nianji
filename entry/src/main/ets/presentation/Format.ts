/**
 * 显示格式：日期读作“11月4日”“周三”，数字按千分位，数量带单位。只做格式，不含业务规则。
 */
import type { LocalDate } from '../domain/LocalDate';

const WEEKDAYS: string[] = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function parts(date: LocalDate): number[] {
  return date.split('-').map((part: string): number => Number(part));
}

export function monthDay(date: LocalDate): string {
  const values = parts(date);
  return `${values[1]}月${values[2]}日`;
}

export function weekday(date: LocalDate): string {
  const values = parts(date);
  return WEEKDAYS[new Date(Date.UTC(values[0], values[1] - 1, values[2])).getUTCDay()];
}

/** 年月日拼成修习日字符串；日期选择器的结果用。 */
export function localDate(year: number, month: number, day: number): LocalDate {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function grouped(value: number): string {
  const digits = String(Math.abs(value));
  let out = '';
  for (let i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 === 0) out += ',';
    out += digits[i];
  }
  return value < 0 ? `-${out}` : out;
}

export function amount(value: number, unit: string): string {
  return `${grouped(value)} ${unit}`;
}

/** 分隔点附在前段，按段换行时不让下一行以分隔点开头；空格拼接保持原文。 */
export function dotSegments(text: string): string[] {
  const segments = text.split(' · ');
  return segments.map((segment: string, index: number): string => index < segments.length - 1 ? `${segment} ·` : segment);
}

/** 自动生成的段名已经包含序号与单位，显示时只保留一份。 */
export function chapterLabel(ordinal: number, title: string, unit: string): string {
  const label = `第${ordinal}${unit}`;
  return title === label ? label : `${label} ${title}`;
}
