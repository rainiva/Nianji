/** 时钟端口：设备上由平台实现，测试用固定值。 */
import type { LocalClock } from '../domain/LocalDate';

export interface Clock {
  /** 设备本地时区的时钟读数，用于求修习日。 */
  localNow(): LocalClock;
  /** 当前毫秒时间戳，只写入审计字段 created_at_ms / updated_at_ms。 */
  epochMs(): number;
}
