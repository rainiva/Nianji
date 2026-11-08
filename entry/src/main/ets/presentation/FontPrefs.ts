import type { Settings } from '../application/SettingsService';
import { FONT_SCALE_MULTIPLIERS, type FontScale, type FontStyle } from '../domain/FontPreferences';

// Theme re-exports the registered family so pure role selection never imports the UI layer.
export const FONT_KAI: string = 'NianjiWenKai';
export const FONT_SYSTEM: string = 'HarmonyOS Sans';

export interface FontFamilies {
  title: string;
  name: string;
}

/** Only title/name roles vary; numbers, buttons and notes keep the platform font. */
export function fontFamilies(style: FontStyle): FontFamilies {
  return { title: style === 'SANS' ? FONT_SYSTEM : FONT_KAI,
    name: style === 'KAI' ? FONT_KAI : FONT_SYSTEM };
}

export const FOLLOW_RESTART_NOTE: string = '手机字号再变化时，重新打开念迹后生效';

export interface FontScaleLevel {
  value: FontScale;
  multiplier: number;
  label: string;
}

export function fontScaleLevels(): FontScaleLevel[] {
  return [
    { value: 'STANDARD', multiplier: FONT_SCALE_MULTIPLIERS['STANDARD'], label: '标准' },
    { value: 'LARGE', multiplier: FONT_SCALE_MULTIPLIERS['LARGE'], label: '大' },
    { value: 'EXTRA_LARGE', multiplier: FONT_SCALE_MULTIPLIERS['EXTRA_LARGE'], label: '较大' },
    { value: 'HUGE', multiplier: FONT_SCALE_MULTIPLIERS['HUGE'], label: '特大' },
    { value: 'MAXIMUM', multiplier: FONT_SCALE_MULTIPLIERS['MAXIMUM'], label: '最大' }
  ];
}

export function fontSummary(settings: Settings): string {
  const style = settings.fontStyle === 'STANDARD' ? '标准' : (settings.fontStyle === 'KAI' ? '楷体' : '黑体');
  const level = fontScaleLevels().find((item: FontScaleLevel): boolean => item.value === settings.fontScale);
  return `${style} · ${level === undefined ? '跟随系统' : level.label}`;
}
