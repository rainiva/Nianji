/** 路径来自 python 品牌/gen_logo.py --lotus，保留描边留白供不同尺寸共用。 */
export const LOTUS_BOX_WIDTH: number = 456;
export const LOTUS_BOX_HEIGHT: number = 499;
export const LOTUS_STROKE: number = 22;

export const PETALS: string[] = [
  'M73.5 197.9 C133.8 220.1 180.6 268.7 200.4 329.8 C225.9 408.2 188.7 461.9 167.7 488.0 C125.4 482.5 45.2 466.9 19.7 388.6 C-2.5 320.0 18.7 244.8 73.5 197.9 Z',
  'M382.0 197.9 C321.6 220.1 274.8 268.7 255.0 329.8 C229.5 408.2 266.7 461.9 287.7 488.0 C330.0 482.5 410.2 466.9 435.7 388.6 C458.0 320.0 436.8 244.8 382.0 197.9 Z',
  'M227.7 11.0 C303.5 70.3 347.7 161.2 347.7 257.5 C347.7 383.0 269.7 448.1 227.7 476.0 C185.7 448.1 107.7 383.0 107.7 257.5 C107.7 161.2 152.0 70.3 227.7 11.0 Z',
];

/** 将路径数值预缩放为实际像素，绕过设备上 C 命令不随 viewPort 缩放的行为。 */
export function scalePathCommands(commands: string, factor: number): string {
  return commands.replace(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g,
    (value: string): string => (Number(value) * factor).toFixed(2));
}
