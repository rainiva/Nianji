/**
 * 只读农历端口（ADR-034）：隔离平台 @kit.LocalizationKit，供应用层服务判定农历重复周期。
 * 不受界面显示开关 app_meta.lunar_marks 影响。
 */
import type { LocalDate } from '../domain/LocalDate';
import type { LunarDay } from '../domain/Observances';

export interface LunarPort {
  lunarOf(date: LocalDate): LunarDay;
}
