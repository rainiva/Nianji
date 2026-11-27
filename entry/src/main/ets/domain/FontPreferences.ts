/** Persisted font choices; SYSTEM delegates scale to the platform rather than multiplying it. */
export type FontStyle = 'STANDARD' | 'KAI' | 'SANS';
export type FontScale = 'SYSTEM' | 'STANDARD' | 'LARGE' | 'MAXIMUM';
export const DEFAULT_FONT_STYLE: FontStyle = 'STANDARD';
export const DEFAULT_FONT_SCALE: FontScale = 'SYSTEM';

/** 应用跟随系统时的最大字号上限（与 configuration.json 的 fontSizeMaxScale 一致）。 */
export const APP_MAX_FONT_SCALE: number = 2;

/** Fixed choices replace system scaling; consumers must not multiply both scales. */
export const FONT_SCALE_MULTIPLIERS: Record<string, number> = {
  STANDARD: 1, LARGE: 1.25, MAXIMUM: 1.8
};

/**
 * 旧版五档里已去掉的档位（2026-11-21 改为三档；2026-11-27 调整倍率为 1 / 1.25 / 1.8 方案 1A）：
 * 本机设置与旧备份里仍可能存着，读取时映射到现行三档，不报错。
 */
const RETIRED_FONT_SCALES: Record<string, FontScale> = { EXTRA_LARGE: 'LARGE', HUGE: 'MAXIMUM' };

/** 存储或备份里的字号值：现行档位原样返回，已去掉的档位映射到新档位，其余为 null。 */
export function readFontScale(stored: string): FontScale | null {
  if (isFontScale(stored)) return stored as FontScale;
  const mapped: FontScale | undefined = RETIRED_FONT_SCALES[stored];
  return mapped === undefined ? null : mapped;
}

export function isFontStyle(value: string): boolean {
  return value === 'STANDARD' || value === 'KAI' || value === 'SANS';
}

export function isFontScale(value: string): boolean {
  return value === 'SYSTEM' || Object.keys(FONT_SCALE_MULTIPLIERS).indexOf(value) >= 0;
}
