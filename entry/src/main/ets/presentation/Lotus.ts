/** 路径来自 python 品牌/gen_logo.py --lotus，保留描边留白供不同尺寸共用。 */
export const LOTUS_BOX_WIDTH: number = 474;
export const LOTUS_BOX_HEIGHT: number = 499;
export const LOTUS_STROKE: number = 22;

export const PETALS: string[] = [
  'M54.2 208.3 C120.9 219.5 176.7 265.2 201.0 328.3 C230.5 405.2 196.1 460.9 176.5 488.0 C134.0 484.7 53.1 473.3 23.6 396.4 C-0.9 332.8 10.8 260.9 54.2 208.3 Z',
  'M418.9 208.3 C352.2 219.5 296.4 265.2 272.1 328.3 C242.6 405.2 277.0 460.9 296.5 488.0 C339.0 484.7 420.0 473.3 449.5 396.4 C474.0 332.8 462.3 260.9 418.9 208.3 Z',
  'M236.5 11.0 C312.3 70.3 356.5 161.2 356.5 257.5 C356.5 383.0 278.5 448.1 236.5 476.0 C194.5 448.1 116.5 383.0 116.5 257.5 C116.5 161.2 160.8 70.3 236.5 11.0 Z',
];

/** 将路径数值预缩放为实际像素，绕过设备上 C 命令不随 viewPort 缩放的行为。 */
export function scalePathCommands(commands: string, factor: number): string {
  return commands.replace(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g,
    (value: string): string => (Number(value) * factor).toFixed(2));
}
