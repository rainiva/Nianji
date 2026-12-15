/**
 * 只读农历端口（ADR-034）：隔离平台 @kit.LocalizationKit，供应用层服务判定农历重复周期。
 * 不受界面显示开关 app_meta.lunar_marks 影响。
 */
import type { LocalDate } from '../domain/LocalDate';
import type { LunarDay } from '../domain/Observances';

export type LunarLookup = (date: LocalDate) => LunarDay;

export interface LunarPort {
  lunarOf(date: LocalDate): LunarDay;
}

/** 单次查询内的局部农历缓存，避免多条日课在同一天重复查询农历端口。 */
export function cachedLunarLookup(lunar: LunarPort): LunarLookup {
  const cache = new Map<string, LunarDay>();
  return (date: LocalDate): LunarDay => {
    const cached = cache.get(date);
    if (cached !== undefined) return cached;
    const computed = lunar.lunarOf(date);
    cache.set(date, computed);
    return computed;
  };
}
