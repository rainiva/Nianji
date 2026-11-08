/** 大字号时改为上下排列的统一阈值。 */
export const STACK_FONT_SCALE: number = 1.75;

/** 固定导航区域保留放大，同时为相邻图标和内容留出空间。 */
export const CHROME_MAX_FONT_SCALE: number = 1.5;

export function tabBarHeight(baseHeight: number, labelFontSize: number, fontScale: number): number {
  const capped: number = Math.max(1, Math.min(fontScale, CHROME_MAX_FONT_SCALE));
  return baseHeight + labelFontSize * (capped - 1) * 1.4;
}

export function stackedAt(scale: number): boolean {
  return scale >= STACK_FONT_SCALE;
}
