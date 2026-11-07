/** 品牌莲瓣平移到零原点后的路径，保留原始坐标供不同尺寸共用。 */
export const LOTUS_BOX_WIDTH: number = 444;
export const LOTUS_BOX_HEIGHT: number = 460;
export const LOTUS_STROKE: number = 22;

export const PETALS: string[] = [
  'M16.3 184.9 C107.9 212.4 276.8 250.3 222 430 C35.5 452.8 27.5 279.9 16.3 184.9 Z',
  'M427.7 184.9 C416.5 279.9 408.5 452.8 222 430 C167.2 250.3 336.1 212.4 427.7 184.9 Z',
  'M222 10 C274.5 115 379.5 295.6 222 430 C64.5 295.6 169.5 115 222 10 Z',
];

/** 将路径数值预缩放为实际像素，绕过设备上 C 命令不随 viewPort 缩放的行为。 */
export function scalePathCommands(commands: string, factor: number): string {
  return commands.replace(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g,
    (value: string): string => (Number(value) * factor).toFixed(2));
}
