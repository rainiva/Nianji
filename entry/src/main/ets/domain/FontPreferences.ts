/** Persisted font choices; SYSTEM delegates scale to the platform rather than multiplying it. */
export type FontStyle = 'STANDARD' | 'KAI' | 'SANS';
export type FontScale = 'SYSTEM' | 'STANDARD' | 'LARGE' | 'EXTRA_LARGE' | 'HUGE' | 'MAXIMUM';
export const DEFAULT_FONT_STYLE: FontStyle = 'STANDARD';
export const DEFAULT_FONT_SCALE: FontScale = 'SYSTEM';

/** Fixed choices replace system scaling; consumers must not multiply both scales. */
export const FONT_SCALE_MULTIPLIERS: Record<string, number> = {
  STANDARD: 1, LARGE: 1.25, EXTRA_LARGE: 1.5, HUGE: 1.75, MAXIMUM: 2
};

export function isFontStyle(value: string): boolean {
  return value === 'STANDARD' || value === 'KAI' || value === 'SANS';
}

export function isFontScale(value: string): boolean {
  return value === 'SYSTEM' || Object.keys(FONT_SCALE_MULTIPLIERS).indexOf(value) >= 0;
}
