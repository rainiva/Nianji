import type { ColorMode } from '../application/SettingsService';

export type AppearanceSwitch = 'DARK' | 'FOLLOW_SYSTEM';

export interface AppearanceSwitches {
  dark: boolean;
  darkEnabled: boolean; // 跟随系统时置灰；先关掉跟随系统才能选深色
  followSystem: boolean;
}

export function appearanceSwitches(mode: ColorMode): AppearanceSwitches {
  const result: AppearanceSwitches = { dark: mode === 'DARK', darkEnabled: mode !== 'SYSTEM', followSystem: mode === 'SYSTEM' };
  return result;
}

/** 跟随系统时深色模式不可选；关掉任一个为浅色；打开跟随系统为跟随；与当前状态相同的回调不改变状态。 */
export function nextColorMode(current: ColorMode, changed: AppearanceSwitch, on: boolean): ColorMode {
  const switches = appearanceSwitches(current);
  if (changed === 'DARK' && !switches.darkEnabled) return current;
  const wasOn = changed === 'DARK' ? switches.dark : switches.followSystem;
  if (wasOn === on) return current;
  if (!on) return 'LIGHT';
  return changed === 'DARK' ? 'DARK' : 'SYSTEM';
}

export function dayStartLabel(hour: number): string {
  return hour === 0 ? '0 点（午夜）' : `凌晨 ${hour} 点`;
}

export function dayStartExample(hour: number): string {
  return hour === 0 ? '过了 0 点即算新的一天' : `凌晨 ${hour - 1}:30 记的数仍算在前一天`;
}

export function dayStartExplanation(hour: number): string {
  const introduction = hour === 0 ? '一天从午夜开始算。' : `一天从凌晨 ${hour} 点开始算。`;
  return `${introduction}${dayStartExample(hour)}。`;
}

export const DAY_START_NOTE: string = '只影响之后的新记录，已有记录的日期不变。';

export function taskSummary(active: number, archived: number): string {
  if (active === 0 && archived === 0) return '还没有日课';
  return archived === 0 ? `${active} 项` : `${active} 项 · 归档 ${archived}`;
}

export function scriptureSummary(count: number): string {
  return count === 0 ? '还没有经典' : `${count} 部`;
}
