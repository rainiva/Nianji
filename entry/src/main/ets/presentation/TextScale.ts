/** 大字号时改为上下排列的统一阈值。 */
export const STACK_FONT_SCALE: number = 1.75;

export function stackedAt(scale: number): boolean {
  return scale >= STACK_FONT_SCALE;
}
