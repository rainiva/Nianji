/**
 * 统计页莲座塔的路径（设计规范“莲座塔”，几何见实施计划 2026-11-20-stats-pagoda）：由后往前排好的各片，
 * 数值已换算成实际像素（设备上 C 命令不随 Shape.viewPort 缩放，见技术设计“矢量图形”），视口与像素一比一。
 * 几何按标志的 1024 坐标给出，视口取 x 170..854、y 66..846。沙只给出沙面高度，由页面把塔身各片再画一遍沙色并裁到沙面以下。
 */
import { LOTUS_CENTER, PETALS } from './Lotus';
import type { YearLayer } from '../domain/Pagoda';

export type PagodaInk = 'SAGE' | 'EMPTY' | 'SAND' | 'GOLD' | 'PAPER';
export type PagodaPart = 'PETAL' | 'GLOW' | 'BOWL' | 'HEAP' | 'BASE' | 'BODY' | 'EAVE' | 'SPIRE' | 'RING' | 'PEARL' | 'DOOR';

/** seam：在这片下面先垫的纸色描边宽度（px），用来切缝；0 为不垫。 */
export interface PagodaPiece {
  part: PagodaPart;
  commands: string;
  ink: PagodaInk;
  seam: number;
}

/** fill 为 0 到 1：塔为沙面高度占塔身的比例，沙堆为大小。 */
export interface PagodaInput {
  kind: 'PAGODA' | 'HEAP';
  fill: number;
  gold: boolean;
}

/** sandTop：沙面的 px 纵坐标，只对塔有意义；沙堆为图高。 */
export interface PagodaDrawing {
  width: number;
  height: number;
  pieces: PagodaPiece[];
  sandTop: number;
}

export const PAGODA_VIEW_WIDTH: number = 684;
export const PAGODA_VIEW_HEIGHT: number = 780;
const VIEW_X: number = 170;
const VIEW_Y: number = 66;

// 应用莲花框（Lotus.PETALS）到标志 1024 坐标：以底点为准等比放大。
const LOTUS_BASE_X: number = 228.0;
const LOTUS_BASE_Y: number = 352.3;
const LOGO_BASE_X: number = 512;
const LOGO_BASE_Y: number = 746.1547;
const LOTUS_TO_LOGO: number = 1.4823754;
const LOTUS_CENTER_TOP: number = 11.0;

// 详情页沙堆没有塔刹，上方只剩空白：画面从背光顶上方这一点起（2026-11-21 用户选定）。
const HEAP_TOP_MARGIN: number = 8;

/** 详情图从顶上裁掉的比例（占整个视口高度）：塔不裁；沙堆裁到背光顶上方一点。图形坐标不变，由画布上移。 */
export function detailCrop(kind: 'PAGODA' | 'HEAP'): number {
  if (kind === 'PAGODA') return 0;
  const glowTop: number = LOGO_BASE_Y - (LOTUS_BASE_Y - LOTUS_CENTER_TOP) * LOTUS_TO_LOGO;
  return (glowTop - HEAP_TOP_MARGIN - VIEW_Y) / PAGODA_VIEW_HEIGHT;
}

const CENTER_X: number = 512;
const GROUND: number = 772;
const PETAL_SEAM: number = 30;
const GLOW_SEAM: number = 63;
const BASE_SEAM: number = 36;

interface Storey {
  body: number;
  height: number;
  eave: number;
}

const BASES: Storey[] = [{ body: 260, height: 34, eave: 0 }, { body: 210, height: 26, eave: 0 }];
const STOREYS: Storey[] = [
  { body: 100, height: 72, eave: 190 }, { body: 90, height: 60, eave: 200 }, { body: 80, height: 54, eave: 180 },
  { body: 70, height: 48, eave: 160 }, { body: 60, height: 42, eave: 140 },
];
const EAVE_HEIGHT: number = 18;
const EAVE_LIFT: number = 20;
const SPIRE_WIDTH: number = 10;
const SPIRE_HEIGHT: number = 118;
const PEARL_HEIGHT: number = 52;
const RING_GAPS: number[] = [30, 50];
const RING_RX: number[] = [22, 17];
const RING_RY: number[] = [6, 5];
const DOOR_WIDTH: number = 22;
const DOOR_HEIGHT: number = 34;

// 花瓣末端那道浅弧（碗）按这组底宽切；沙堆本身再放大 HEAP_SCALE 倍，填满花心下半部，
// 两侧花瓣不再显得过高，碗口不随之放大，免得把低瓣切掉（2026-11-21 用户选定）。
// 起步底宽略提至 156，让初期几天的列表缩略沙堆更清晰可辨，满堆总宽仍保持 480。
const HEAP_MIN_BASE: number = 156;
const HEAP_GROWTH: number = 324;
const HEAP_SCALE: number = 1.3;
const HEAP_SLOPE_DEGREES: number = 42;
const HEAP_ROUNDING: number = 0.16;
const BOWL_MARGIN: number = 30;
const BOWL_DEPTH: number = 0.62;

/** 塔基顶面，第一层屋身从这里起。 */
const BASE_TOP: number = GROUND - BASES.reduce((sum: number, item: Storey): number => sum + item.height, 0);

/** 塔身顶：塔基与五层屋身、檐叠起来的高度，沙最多填到这里。 */
const TOWER_TOP: number = GROUND - BASES.reduce((sum: number, item: Storey): number => sum + item.height, 0)
  - STOREYS.reduce((sum: number, item: Storey): number => sum + item.height + EAVE_HEIGHT, 0);

/** 沙填的是塔基、屋身与檐；塔刹只在圆满时转金。 */
export function isTowerPart(part: PagodaPart): boolean {
  return part === 'BASE' || part === 'BODY' || part === 'EAVE';
}

class Pen {
  private scale: number;

  constructor(scale: number) {
    this.scale = scale;
  }

  point(x: number, y: number): string {
    return `${((x - VIEW_X) * this.scale).toFixed(2)} ${((y - VIEW_Y) * this.scale).toFixed(2)}`;
  }

  length(value: number): string {
    return (value * this.scale).toFixed(2);
  }

  /** 把一条只含 M、C、Z 的路径逐点换算：先由 map 映射到标志坐标，再换成 px。 */
  mapped(commands: string, factor: number, fromX: number, fromY: number, toX: number, toY: number): string {
    const values: number[] = (commands.match(/[+-]?(?:\d+\.?\d*|\.\d+)/g) ?? []).map((text: string): number => Number(text));
    let index: number = 0;
    return commands.replace(/[+-]?(?:\d+\.?\d*|\.\d+)\s+[+-]?(?:\d+\.?\d*|\.\d+)/g, (): string => {
      const x: number = toX + (values[index] - fromX) * factor;
      const y: number = toY + (values[index + 1] - fromY) * factor;
      index += 2;
      return this.point(x, y);
    });
  }

  rect(left: number, top: number, width: number, height: number): string {
    return `M${this.point(left, top)} L${this.point(left + width, top)} L${this.point(left + width, top + height)} `
      + `L${this.point(left, top + height)} Z`;
  }

  ellipse(cx: number, cy: number, rx: number, ry: number): string {
    const radii: string = `${this.length(rx)} ${this.length(ry)}`;
    return `M${this.point(cx - rx, cy)} A${radii} 0 1 0 ${this.point(cx + rx, cy)} `
      + `A${radii} 0 1 0 ${this.point(cx - rx, cy)} Z`;
  }
}

function piece(part: PagodaPart, commands: string, ink: PagodaInk, seam: number): PagodaPiece {
  const result: PagodaPiece = { part: part, commands: commands, ink: ink, seam: seam };
  return result;
}

function petal(pen: Pen, index: number): string {
  return pen.mapped(PETALS[index], LOTUS_TO_LOGO, LOTUS_BASE_X, LOTUS_BASE_Y, LOGO_BASE_X, LOGO_BASE_Y);
}

function eave(pen: Pen, item: Storey, bottom: number): string {
  const left: number = CENTER_X - item.eave / 2;
  const right: number = CENTER_X + item.eave / 2;
  const bodyLeft: number = CENTER_X - item.body / 2;
  const bodyRight: number = CENTER_X + item.body / 2;
  return `M${pen.point(left - 8, bottom - EAVE_LIFT)} Q${pen.point(left + 8, bottom)} ${pen.point(left + 34, bottom)} `
    + `L${pen.point(right - 34, bottom)} Q${pen.point(right - 8, bottom)} ${pen.point(right + 8, bottom - EAVE_LIFT)} `
    + `L${pen.point(bodyRight + 10, bottom - EAVE_HEIGHT)} L${pen.point(bodyLeft - 10, bottom - EAVE_HEIGHT)} Z`;
}

function towerPieces(pen: Pen, gold: boolean, detail: boolean, scale: number): PagodaPiece[] {
  const ink: PagodaInk = gold ? 'GOLD' : 'EMPTY';
  const pieces: PagodaPiece[] = [];
  // 两层塔基画成一整片阶梯形，缝只垫在外圈；分层各垫一圈时上层的缝会咬掉下层两肩。
  const baseCommands: string = baseOutline().points
    .map((point: Point, index: number): string => `${index === 0 ? 'M' : 'L'}${pen.point(point.x, point.y)}`).join(' ') + ' Z';
  pieces.push(piece('BASE', baseCommands, ink, BASE_SEAM * scale));
  let floor: number = BASE_TOP;
  const doorFloor: number = floor;
  for (const storey of STOREYS) {
    const top: number = floor - storey.height;
    pieces.push(piece('BODY', pen.rect(CENTER_X - storey.body / 2, top, storey.body, storey.height), ink, 0));
    pieces.push(piece('EAVE', eave(pen, storey, top), ink, 0));
    floor = top - EAVE_HEIGHT;
  }
  const spireTop: number = floor - SPIRE_HEIGHT;
  pieces.push(piece('SPIRE', pen.rect(CENTER_X - SPIRE_WIDTH / 2, spireTop, SPIRE_WIDTH, SPIRE_HEIGHT), ink, 0));
  if (detail) {
    RING_GAPS.forEach((gap: number, index: number): void => {
      pieces.push(piece('RING', pen.ellipse(CENTER_X, spireTop + gap, RING_RX[index], RING_RY[index]), ink, 0));
    });
  }
  const pearlScale: number = PEARL_HEIGHT / (LOTUS_BASE_Y - LOTUS_CENTER_TOP);
  pieces.push(piece('PEARL', pen.mapped(PETALS[LOTUS_CENTER], pearlScale, LOTUS_BASE_X, LOTUS_BASE_Y, CENTER_X, spireTop), ink, 0));
  if (detail) {
    const half: number = DOOR_WIDTH / 2;
    const shoulder: number = doorFloor - DOOR_HEIGHT + half;
    const door: string = `M${pen.point(CENTER_X - half, doorFloor)} L${pen.point(CENTER_X - half, shoulder)} `
      + `A${pen.length(half)} ${pen.length(half)} 0 0 1 ${pen.point(CENTER_X + half, shoulder)} `
      + `L${pen.point(CENTER_X + half, doorFloor)} Z`;
    pieces.push(piece('DOOR', door, 'PAPER', 0));
  }
  return pieces;
}

/** 沙堆：底宽随大小变，坡度不变、直坡落地，顶上按半底宽的一成六倒圆。 */
function heapPath(pen: Pen, halfBase: number): string {
  const slope: number = HEAP_SLOPE_DEGREES * Math.PI / 180;
  const height: number = halfBase * Math.tan(slope);
  const radius: number = HEAP_ROUNDING * halfBase;
  const apexY: number = GROUND - height;
  // 倒圆与两坡相切：切点离顶点 radius / tan(半顶角)，半顶角为 90° 减坡度。
  const reach: number = radius / Math.tan(Math.PI / 2 - slope);
  const dx: number = reach * Math.cos(slope);
  const dy: number = reach * Math.sin(slope);
  return `M${pen.point(CENTER_X - halfBase, GROUND)} L${pen.point(CENTER_X - dx, apexY + dy)} `
    + `A${pen.length(radius)} ${pen.length(radius)} 0 0 1 ${pen.point(CENTER_X + dx, apexY + dy)} `
    + `L${pen.point(CENTER_X + halfBase, GROUND)} Z`;
}

export function pagodaDrawing(input: PagodaInput, heightPx: number, detail: boolean): PagodaDrawing {
  checkInput(input, heightPx);
  const scale: number = heightPx / PAGODA_VIEW_HEIGHT;
  const pen: Pen = new Pen(scale);
  const pieces: PagodaPiece[] = [];
  for (let index = 0; index < PETALS.length; index++) {
    if (index !== LOTUS_CENTER) pieces.push(piece('PETAL', petal(pen, index), 'SAGE', PETAL_SEAM * scale));
  }
  const heap: boolean = input.kind === 'HEAP' && input.fill > 0;
  const bowlHalf: number = (HEAP_MIN_BASE + HEAP_GROWTH * input.fill) / 2;
  if (heap) {
    const depth: number = BOWL_DEPTH * bowlHalf * Math.tan(HEAP_SLOPE_DEGREES * Math.PI / 180);
    pieces.push(piece('BOWL', pen.ellipse(CENTER_X, GROUND, bowlHalf + BOWL_MARGIN, depth), 'PAPER', 0));
  }
  // 中瓣位置不填色，只靠它四周的缝把两侧高瓣切成月牙（2026-11-21 用户选定：淡绿背光显脏，也压低塔身对比）。
  pieces.push(piece('GLOW', petal(pen, LOTUS_CENTER), 'PAPER', GLOW_SEAM * scale));
  if (heap) pieces.push(piece('HEAP', heapPath(pen, bowlHalf * HEAP_SCALE), 'SAND', BASE_SEAM * scale));
  let sandTop: number = heightPx;
  if (input.kind === 'PAGODA') {
    for (const item of towerPieces(pen, input.gold, detail, scale)) pieces.push(item);
    sandTop = (GROUND - (GROUND - TOWER_TOP) * input.fill - VIEW_Y) * scale;
  }
  const drawing: PagodaDrawing = { width: PAGODA_VIEW_WIDTH * scale, height: heightPx, pieces: pieces, sandTop: sandTop };
  return drawing;
}

// ---- 沙：列表按沙面截下塔身各片；详情的沙面、年层与沙粒由 Canvas 按这里给的范围裁剪绘制。 ----

interface Point {
  x: number;
  y: number;
}

interface Outline {
  part: PagodaPart;
  points: Point[];
}

const EAVE_CURVE_STEPS: number = 6;
const BUMP_HEIGHT: number = 12;
const BUMP_HALF_WIDTH: number = 70;
const GRAIN_COUNT: number = 900;
const GRAIN_MIN_RADIUS: number = 1.3;
const GRAIN_MAX_RADIUS: number = 3.6;
const GRAIN_MIN_ALPHA: number = 0.07;
const GRAIN_MAX_ALPHA: number = 0.24;

function at(x: number, y: number): Point {
  const point: Point = { x: x, y: y };
  return point;
}

/** 二次曲线折成短直线，不含起点。 */
function quadPoints(from: Point, control: Point, to: Point): Point[] {
  const result: Point[] = [];
  for (let step = 1; step <= EAVE_CURVE_STEPS; step++) {
    const t: number = step / EAVE_CURVE_STEPS;
    const u: number = 1 - t;
    result.push(at(u * u * from.x + 2 * u * t * control.x + t * t * to.x, u * u * from.y + 2 * u * t * control.y + t * t * to.y));
  }
  return result;
}

function rectOutline(part: PagodaPart, left: number, top: number, width: number, height: number): Outline {
  const outline: Outline = { part: part, points: [at(left, top), at(left + width, top), at(left + width, top + height), at(left, top + height)] };
  return outline;
}

function eaveOutline(item: Storey, bottom: number): Outline {
  const left: number = CENTER_X - item.eave / 2;
  const right: number = CENTER_X + item.eave / 2;
  const points: Point[] = [at(left - 8, bottom - EAVE_LIFT)];
  for (const point of quadPoints(points[0], at(left + 8, bottom), at(left + 34, bottom))) points.push(point);
  const rightStart: Point = at(right - 34, bottom);
  points.push(rightStart);
  for (const point of quadPoints(rightStart, at(right - 8, bottom), at(right + 8, bottom - EAVE_LIFT))) points.push(point);
  points.push(at(CENTER_X + item.body / 2 + 10, bottom - EAVE_HEIGHT));
  points.push(at(CENTER_X - item.body / 2 - 10, bottom - EAVE_HEIGHT));
  const outline: Outline = { part: 'EAVE', points: points };
  return outline;
}

/** 两层塔基合成的阶梯形轮廓（标志坐标）：左边自下而上，右边自上而下。 */
function baseOutline(): Outline {
  const left: Point[] = [];
  const right: Point[] = [];
  let floor: number = GROUND;
  for (const base of BASES) {
    const top: number = floor - base.height;
    left.push(at(CENTER_X - base.body / 2, floor), at(CENTER_X - base.body / 2, top));
    right.unshift(at(CENTER_X + base.body / 2, top), at(CENTER_X + base.body / 2, floor));
    floor = top;
  }
  const outline: Outline = { part: 'BASE', points: left.concat(right) };
  return outline;
}

/** 塔基、屋身与檐的轮廓（标志坐标），与 pagodaDrawing 画出的同一组形状。 */
function towerOutlines(): Outline[] {
  const outlines: Outline[] = [baseOutline()];
  let floor: number = BASE_TOP;
  for (const storey of STOREYS) {
    const top: number = floor - storey.height;
    outlines.push(rectOutline('BODY', CENTER_X - storey.body / 2, top, storey.body, storey.height));
    outlines.push(eaveOutline(storey, top));
    floor = top - EAVE_HEIGHT;
  }
  return outlines;
}

/** 只留下沙面以下（y ≥ level）的部分。 */
function clipBelow(points: Point[], level: number): Point[] {
  const result: Point[] = [];
  for (let index = 0; index < points.length; index++) {
    const current: Point = points[index];
    const next: Point = points[(index + 1) % points.length];
    const inside: boolean = current.y >= level;
    if (inside) result.push(current);
    if (inside !== (next.y >= level)) {
      const t: number = (level - current.y) / (next.y - current.y);
      result.push(at(current.x + (next.x - current.x) * t, level));
    }
  }
  return result;
}

function sandLevel(fill: number): number {
  return GROUND - (GROUND - TOWER_TOP) * fill;
}

function checkInput(input: PagodaInput, heightPx: number): void {
  if (!Number.isFinite(input.fill) || input.fill < 0 || input.fill > 1) throw new Error('fill must be between 0 and 1');
  if (!Number.isFinite(heightPx) || heightPx <= 0) throw new Error('heightPx must be positive');
}

/** 列表小图的沙：塔身各片截到沙面以下，沙色，只用直线。圆满（整座金色）、沙堆与空塔没有。 */
export function sandPieces(input: PagodaInput, heightPx: number): PagodaPiece[] {
  checkInput(input, heightPx);
  if (input.kind !== 'PAGODA' || input.gold || input.fill === 0) return [];
  const pen: Pen = new Pen(heightPx / PAGODA_VIEW_HEIGHT);
  const level: number = sandLevel(input.fill);
  const pieces: PagodaPiece[] = [];
  for (const outline of towerOutlines()) {
    const kept: Point[] = clipBelow(outline.points, level);
    if (kept.length < 3) continue;
    const commands: string = kept.map((point: Point, index: number): string => `${index === 0 ? 'M' : 'L'}${pen.point(point.x, point.y)}`)
      .join(' ') + ' Z';
    pieces.push(piece(outline.part, commands, 'SAND', 0));
  }
  return pieces;
}

/** 详情页的沙面以下区域（px 路径，供 Canvas 裁剪）：塔在当前那层中间微微隆起；空塔与满塔为平面。沙堆为整幅。 */
export function sandSurface(input: PagodaInput, heightPx: number): string {
  checkInput(input, heightPx);
  const pen: Pen = new Pen(heightPx / PAGODA_VIEW_HEIGHT);
  const right: number = VIEW_X + PAGODA_VIEW_WIDTH;
  const bottom: number = VIEW_Y + PAGODA_VIEW_HEIGHT;
  const level: number = input.kind === 'PAGODA' ? sandLevel(input.fill) : VIEW_Y;
  let surface: string = `M${pen.point(VIEW_X, level)} `;
  if (input.kind === 'PAGODA' && input.fill > 0 && input.fill < 1) {
    surface += `L${pen.point(CENTER_X - BUMP_HALF_WIDTH, level)} `
      + `Q${pen.point(CENTER_X, level - 2 * BUMP_HEIGHT)} ${pen.point(CENTER_X + BUMP_HALF_WIDTH, level)} `;
  }
  return `${surface}L${pen.point(right, level)} L${pen.point(right, bottom)} L${pen.point(VIEW_X, bottom)} Z`;
}

/** 一段年层的上下边（px）。 */
export interface SandBand {
  top: number;
  bottom: number;
}

/** 详情页的塔里隔年叠一层半透明纸色：自下而上第二、四……层。 */
export function layerBands(layers: YearLayer[], heightPx: number): SandBand[] {
  const scale: number = heightPx / PAGODA_VIEW_HEIGHT;
  const bands: SandBand[] = [];
  for (let index = 1; index < layers.length; index += 2) {
    const band: SandBand = {
      top: (sandLevel(layers[index].to) - VIEW_Y) * scale, bottom: (sandLevel(layers[index].from) - VIEW_Y) * scale,
    };
    bands.push(band);
  }
  return bands;
}

/** 一粒沙：多边形顶点（px，x、y 交替），亮粒为纸色、暗粒为墨色上的浅色，透明度很低。 */
export interface SandGrain {
  points: number[];
  light: boolean;
  alpha: number;
}

/** 由 taskId 得到固定的随机序列，同一项日课每次的颗粒位置都一样。 */
function seededRandom(seed: string): () => number {
  let state: number = 2166136261;
  for (let index = 0; index < seed.length; index++) {
    state ^= seed.charCodeAt(index);
    state = Math.imul(state, 16777619) >>> 0;
  }
  return (): number => {
    state = (state + 0x6D2B79F5) >>> 0;
    let value: number = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 详情页的沙粒：撒在塔身（或沙堆）所在的范围里，越往下越密；位置与填多少无关，填多少只露出多少（由 Canvas 裁到沙面以下）。
 */
export function sandGrains(seed: string, input: PagodaInput, heightPx: number): SandGrain[] {
  checkInput(input, heightPx);
  const scale: number = heightPx / PAGODA_VIEW_HEIGHT;
  let left: number = CENTER_X - BASES[0].body / 2;
  let width: number = BASES[0].body;
  let top: number = TOWER_TOP;
  let count: number = GRAIN_COUNT;
  if (input.kind === 'HEAP') {
    if (input.fill === 0) return [];
    const halfBase: number = (HEAP_MIN_BASE + HEAP_GROWTH * input.fill) / 2 * HEAP_SCALE;
    const height: number = halfBase * Math.tan(HEAP_SLOPE_DEGREES * Math.PI / 180);
    left = CENTER_X - halfBase;
    width = 2 * halfBase;
    top = GROUND - height;
    count = Math.max(60, Math.round(GRAIN_COUNT * (width * height / 2) / (BASES[0].body * (GROUND - TOWER_TOP))));
  }
  const random: () => number = seededRandom(seed);
  const grains: SandGrain[] = [];
  for (let index = 0; index < count; index++) {
    const cx: number = left + width * random();
    // 取平方根让颗粒偏向底部：越往下越密。
    const cy: number = top + (GROUND - top) * Math.sqrt(random());
    const radius: number = GRAIN_MIN_RADIUS + (GRAIN_MAX_RADIUS - GRAIN_MIN_RADIUS) * random();
    const sides: number = 3 + Math.floor(random() * 3);
    const turn: number = random() * Math.PI * 2;
    const points: number[] = [];
    for (let side = 0; side < sides; side++) {
      const angle: number = turn + side * Math.PI * 2 / sides + (random() - 0.5) * 0.6;
      const reach: number = radius * (0.75 + 0.4 * random());
      points.push((cx + Math.cos(angle) * reach - VIEW_X) * scale);
      points.push((Math.min(GROUND, cy + Math.sin(angle) * reach) - VIEW_Y) * scale);
    }
    const grain: SandGrain = {
      points: points, light: random() < 0.5, alpha: GRAIN_MIN_ALPHA + (GRAIN_MAX_ALPHA - GRAIN_MIN_ALPHA) * random(),
    };
    grains.push(grain);
  }
  return grains;
}
