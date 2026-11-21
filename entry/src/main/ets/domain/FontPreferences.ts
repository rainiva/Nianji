/** Persisted font choices; SYSTEM delegates scale to the platform rather than multiplying it. */
export type FontStyle = 'STANDARD' | 'KAI' | 'SANS';
export type FontScale = 'SYSTEM' | 'STANDARD' | 'LARGE' | 'MAXIMUM';
export const DEFAULT_FONT_STYLE: FontStyle = 'STANDARD';
export const DEFAULT_FONT_SCALE: FontScale = 'SYSTEM';

/** Fixed choices replace system scaling; consumers must not multiply both scales. */
export const FONT_SCALE_MULTIPLIERS: Record<string, number> = {
  STANDARD: 1, LARGE: 1.5, MAXIMUM: 2
};

/**
 * 旧版五档里已去掉的档位（2026-11-21 改为三档）：本机设置与旧备份里仍可能存着，读取时就近往大映射，不让字变小。
 * 旧 LARGE 是 1.25 倍，键名沿用，读作新的 1.5 倍，同属就近往大。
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
