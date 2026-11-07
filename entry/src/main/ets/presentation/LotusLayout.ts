/**
 * 统计页108瓣重瓣莲花的排布：花瓣沿黄金角螺旋由内向外渐大、尖头朝外并顺螺旋微斜，从中心起逐瓣填充。
 * 规则从 docs/design/stats.html 反推，测试逐瓣与设计稿比对。输出预先换算成像素的路径，页面配 1:1 的像素 viewPort。
 */
import { LOTUS_CIRCLES } from '../domain/CountCircles';

export const LOTUS_PETALS: number = LOTUS_CIRCLES;
export const LOTUS_SPAN: number = 264; // 设计坐标系边长，花心在中央

const GOLDEN_ANGLE: number = 180 * (3 - Math.sqrt(5));
const TILT: number = 24;
const RADIUS_STEP: number = 7.5;
const SIZE_BASE: number = 28;
const SIZE_GROWTH: number = 0.92;
// 单位瓣：起点、右侧曲线两个控制点与尖、左侧两个控制点与回到起点。
const UNIT: number[][] = [
  [0, 0.724], [1.1226, 0.5173], [0.6414, -0.5517], [0, -1], [-0.6414, -0.5517], [-1.1226, 0.5173], [0, 0.724],
];

export interface PetalPoint {
  x: number;
  y: number;
}

export interface LotusPaths {
  filled: string; // 已填花瓣，空串表示没有
  empty: string;  // 未填花瓣
}

/** 第 index 瓣在设计坐标系（花心为原点）里的 7 个点。 */
export function petalPoints(index: number): PetalPoint[] {
  if (!Number.isInteger(index) || index < 0 || index >= LOTUS_PETALS) throw new Error('Invalid petal');
  const size: number = Math.sqrt(SIZE_BASE + SIZE_GROWTH * index);
  const radius: number = RADIUS_STEP * Math.sqrt(2 * index + 1);
  const bearing: number = GOLDEN_ANGLE * index * Math.PI / 180;
  const turn: number = (GOLDEN_ANGLE * index + TILT) * Math.PI / 180;
  const cx: number = radius * Math.sin(bearing);
  const cy: number = -radius * Math.cos(bearing);
  return UNIT.map((unit: number[]): PetalPoint => {
    const px: number = unit[0] * size;
    const py: number = unit[1] * size;
    const point: PetalPoint = { x: cx + px * Math.cos(turn) - py * Math.sin(turn), y: cy + px * Math.sin(turn) + py * Math.cos(turn) };
    return point;
  });
}

function petalCommand(index: number, scale: number, offset: number): string {
  const p: string[] = petalPoints(index).map((point: PetalPoint): string =>
    `${(point.x * scale + offset).toFixed(2)} ${(point.y * scale + offset).toFixed(2)}`);
  return `M${p[0]} C${p[1]} ${p[2]} ${p[3]} C${p[4]} ${p[5]} ${p[6]} Z`;
}

/** 画在 size×size（px，页面先用 vp2px 换算）里的已填与未填两条路径；filled 为已填瓣数 0…108。 */
export function lotusPaths(filled: number, size: number): LotusPaths {
  if (!Number.isInteger(filled) || filled < 0 || filled > LOTUS_PETALS) throw new Error('Invalid filled count');
  const scale: number = size / LOTUS_SPAN;
  const offset: number = size / 2;
  const done: string[] = [];
  const rest: string[] = [];
  for (let i: number = 0; i < LOTUS_PETALS; i++) {
    if (i < filled) done.push(petalCommand(i, scale, offset));
    else rest.push(petalCommand(i, scale, offset));
  }
  const paths: LotusPaths = { filled: done.join(' '), empty: rest.join(' ') };
  return paths;
}
