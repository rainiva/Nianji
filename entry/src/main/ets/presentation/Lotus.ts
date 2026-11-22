/** 路径来自 python 品牌/gen_logo.py --lotus：五瓣由后往前排，LOTUS_CENTER 为中瓣；保留描边留白供不同尺寸共用，LOTUS_SEAM 为花瓣间缝宽，LOTUS_CENTER_SEAM 为品牌标志中瓣四周加宽的缝。 */
export const LOTUS_BOX_WIDTH: number = 456;
export const LOTUS_BOX_HEIGHT: number = 389;
export const LOTUS_STROKE: number = 22;
export const LOTUS_SEAM: number = 20.2;
export const LOTUS_CENTER_SEAM: number = 42.7;
export const LOTUS_CENTER: number = 4;
export const PETALS: string[] = [
  'M228.0 352.3 C159.1 410.6 30.2 367.4 11.0 237.0 C129.9 180.0 237.7 262.6 228.0 352.3 Z',
  'M228.0 352.3 C218.3 262.6 326.1 180.0 445.0 237.0 C425.8 367.4 296.9 410.6 228.0 352.3 Z',
  'M228.0 352.3 C119.1 370.0 11.3 243.6 73.3 94.9 C233.7 110.0 294.7 264.5 228.0 352.3 Z',
  'M228.0 352.3 C161.3 264.5 222.3 110.0 382.7 94.9 C444.7 243.6 336.9 370.0 228.0 352.3 Z',
  'M228.0 352.3 C111.6 305.8 80.6 119.6 228.0 11.0 C375.4 119.6 344.4 305.8 228.0 352.3 Z',
];

/** 将路径数值预缩放为实际像素，绕过设备上 C 命令不随 viewPort 缩放的行为。 */
export function scalePathCommands(commands: string, factor: number): string {
  return commands.replace(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g,
    (value: string): string => (Number(value) * factor).toFixed(2));
}
