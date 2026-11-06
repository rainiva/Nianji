import type { Clock } from '../application/Clock';
import type { LocalClock } from '../domain/LocalDate';
import type { ClockReading } from '../presentation/TodayView';

/** 设备本地时区的时钟。 */
export class SystemClock implements Clock {
  localNow(): LocalClock {
    const now = new Date();
    const clock: LocalClock = { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate(), hour: now.getHours() };
    return clock;
  }

  epochMs(): number {
    return Date.now();
  }
}

/** 含分钟的读数，只用于今日页的日界提示。 */
export function clockReading(): ClockReading {
  const now = new Date();
  const reading: ClockReading = {
    year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate(), hour: now.getHours(), minute: now.getMinutes(),
  };
  return reading;
}
