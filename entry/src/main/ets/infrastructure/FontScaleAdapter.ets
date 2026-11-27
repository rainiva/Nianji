import type { common } from '@kit.AbilityKit';
import { APP_MAX_FONT_SCALE, FONT_SCALE_MULTIPLIERS, type FontScale } from '../domain/FontPreferences';
import { textScaleSignal } from './TextScaleSignal';

let systemScale: number | null = null;
let hasAppliedScale: boolean = false;
let currentChoice: FontScale = 'SYSTEM';

/** Capture once per process, before any application override (including ability recreation). */
export function captureSystemFontScale(context: common.UIAbilityContext): void {
  if (systemScale !== null) return;
  systemScale = context.config.fontSizeScale ?? 1;
  updateFontScale(systemScale);
}

/** Fixed choices and paused SYSTEM ignore delayed configuration events; layouts use the platform's capped scale. */
export function updateFontScale(scale: number): void {
  if (currentChoice === 'SYSTEM' && !hasAppliedScale) {
    textScaleSignal.fontScale = Math.min(scale, APP_MAX_FONT_SCALE);
  }
}

/** Shared by startup, settings and restore. Never multiply the user's system scale by a fixed choice. */
export function applyFontScale(context: common.Context, choice: FontScale): void {
  // SYSTEM must not call the setter on a fresh run, so platform following stays intact.
  if (choice === 'SYSTEM' && !hasAppliedScale) return;
  if (systemScale === null) throw new Error('System font scale must be captured before applying preferences');
  const scale = choice === 'SYSTEM' ? systemScale : FONT_SCALE_MULTIPLIERS[choice];
  context.getApplicationContext().setFontSizeScale(scale);
  // Publish only after a successful platform call. Returning to SYSTEM restores the startup value, but the
  // platform stops delivering system font-size changes until the process restarts (verified on device).
  hasAppliedScale = true;
  currentChoice = choice;
  textScaleSignal.fontScale = Math.min(scale, APP_MAX_FONT_SCALE);
}

/** True when the user went back to SYSTEM after a fixed choice in this process: system changes arrive only after a restart. */
export function systemFollowPaused(): boolean {
  return hasAppliedScale && currentChoice === 'SYSTEM';
}
