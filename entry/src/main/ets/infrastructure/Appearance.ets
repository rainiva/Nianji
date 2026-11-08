import { common, ConfigurationConstant } from '@kit.AbilityKit';
import type { ColorMode } from '../application/SettingsService';

/** 应用级外观；SYSTEM 也要显式设回“未设定”，免得上一次的深浅色残留。 */
export function applyColorMode(context: common.Context, mode: ColorMode): void {
  const value = mode === 'DARK' ? ConfigurationConstant.ColorMode.COLOR_MODE_DARK
    : mode === 'LIGHT' ? ConfigurationConstant.ColorMode.COLOR_MODE_LIGHT
    : ConfigurationConstant.ColorMode.COLOR_MODE_NOT_SET;
  context.getApplicationContext().setColorMode(value);
}
