/** 路径来自 python 品牌/gen_logo.py --lotus：五瓣由后往前排，LOTUS_CENTER 为中瓣；保留描边留白供不同尺寸共用，LOTUS_SEAM 为花瓣间缝宽，LOTUS_CENTER_SEAM 为品牌标志中瓣四周加宽的缝。 */
export const LOTUS_BOX_WIDTH: number = 456;
export const LOTUS_BOX_HEIGHT: number = 389;
export const LOTUS_STROKE: number = 22;
export const LOTUS_SEAM: number = 20.2;
export const LOTUS_CENTER_SEAM: number = 42.7;
export const LOTUS_CENTER: number = 4;
/** 空心线描莲花在大尺寸空状态下的光学线宽上限（vp），避免等比撑粗导致底部五线汇交结块；小尺寸按原比例绘制。 */
export const LOTUS_EMPTY_MAX_STROKE_VP: number = 1.8;
export const PETALS: string[] = [
  'M228.0 352.3 C159.1 410.6 30.2 367.4 11.0 237.0 C129.9 180.0 237.7 262.6 228.0 352.3 Z',
  'M228.0 352.3 C218.3 262.6 326.1 180.0 445.0 237.0 C425.8 367.4 296.9 410.6 228.0 352.3 Z',
  'M228.0 352.3 C119.1 370.0 11.3 243.6 73.3 94.9 C233.7 110.0 294.7 264.5 228.0 352.3 Z',
  'M228.0 352.3 C161.3 264.5 222.3 110.0 382.7 94.9 C444.7 243.6 336.9 370.0 228.0 352.3 Z',
  'M228.0 352.3 C111.6 305.8 80.6 119.6 228.0 11.0 C375.4 119.6 344.4 305.8 228.0 352.3 Z',
];

/**
 * 每片花瓣的切缝宽（px）：实心两态全站统一用品牌比例（中瓣加宽至 LOTUS_CENTER_SEAM，其余瓣为 LOTUS_SEAM）；
 * 空心线描态返回 0（仅垫底色内遮罩、不外扩白缝），使五瓣线条顺滑相接。
 */
export function lotusSeamPx(empty: boolean, index: number, pathScale: number): number {
  if (empty) return 0;
  return (index === LOTUS_CENTER ? LOTUS_CENTER_SEAM : LOTUS_SEAM) * pathScale;
}

/** 空心线描的物理线宽（px）：小尺寸按 LOTUS_STROKE 等比保持清晰，大尺寸封顶 maxStrokePx（对应 LOTUS_EMPTY_MAX_STROKE_VP）。 */
export function lotusEmptyStrokePx(pathScale: number, maxStrokePx: number): number {
  return Math.min(LOTUS_STROKE * pathScale, maxStrokePx);
}

/** 将路径数值预缩放为实际像素，绕过设备上 C 命令不随 viewPort 缩放的行为。 */
export function scalePathCommands(commands: string, factor: number): string {
  return commands.replace(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g,
    (value: string): string => (Number(value) * factor).toFixed(2));
}
