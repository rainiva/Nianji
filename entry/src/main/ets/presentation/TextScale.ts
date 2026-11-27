/** 大字号时改为上下排列的统一阈值（1.25× 保持左右并排，≥ 1.45× 及最大 1.8× 统一上下堆叠）。 */
export const STACK_FONT_SCALE: number = 1.45;

/** 固定导航区域保留放大，同时为相邻图标和内容留出空间。 */
export const CHROME_MAX_FONT_SCALE: number = 1.5;

/** 内容图标与按钮外形使用同一上限；导航图标由调用方显式固定。 */
export function iconSizeAt(base: number, scale: number): number {
  return base * Math.max(1, Math.min(scale, CHROME_MAX_FONT_SCALE));
}

export function tabBarHeight(baseHeight: number, labelFontSize: number, fontScale: number): number {
  const capped: number = Math.max(1, Math.min(fontScale, CHROME_MAX_FONT_SCALE));
  return baseHeight + labelFontSize * (capped - 1) * 1.4;
}

export function stackedAt(scale: number): boolean {
  return scale >= STACK_FONT_SCALE;
}
