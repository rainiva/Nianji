/**
 * 莲池（主页顶部、整屏画卷）纯几何排布与基础花叶原语（零平台依赖，供 Canvas 与 ArkUI 薄绘制）。
 * 所有坐标采用基准场景尺寸（基准高 220vp，页面按实际容器宽高等比缩放），
 * 确保花茎顶端深扎花托彻底零悬空、立叶独立成茎、零穿叶。
 */
import type { LotusStage } from '../domain/LotusPond';

export type LeafVariant = 1 | 2 | 3 | 4;

/** 荷叶摆放项（坐标为占场景宽、高的归一化比例，widthRatio 相对场景基准高以保持恒定形态）。 */
export interface PondLeafSlot {
  key: string;
  leaf: LeafVariant;
  cx: number;         // 0..1 占 sceneWidth
  cy: number;         // 0..1 占 sceneHeight
  widthFactor: number; // 叶宽相对 sceneHeight 的倍数
  flip: boolean;
  opacity: number;
  backMist: boolean;  // 后排空气透视微柔化
}

/** 独立嫩茎（花茎或立叶茎，均用归一化坐标，由 Canvas 绘圆柱横向受光渐变）。 */
export interface PondStemSlot {
  key: string;
  xb: number;         // 入水底端 x（占 sceneWidth）
  yw: number;         // 入水底端 y（占 sceneHeight）
  xt: number;         // 顶端 x（占 sceneWidth）
  yt: number;         // 顶端 y（占 sceneHeight，花茎深扎入花托内部彻底零悬空）
  bend: number;       // 二次贝塞尔中点水平微弯（占 sceneHeight）
  widthBottom: number; // 茎底宽（占 sceneHeight）
  widthTop: number;    // 茎顶宽（占 sceneHeight）
  opacity: number;
  ripple: boolean;    // 是否在入水处画一圈极轻水面涟漪
}

/** 活跃莲花摆放项。 */
export interface PondFlowerSlot {
  key: string;
  taskId: string;
  stage: LotusStage;
  cx: number;         // 花冠中心 x（占 sceneWidth）
  baseY: number;      // 花底基线 y（占 sceneHeight）
  sizeFactor: number; // 花冠方框边长相对 sceneHeight 的倍数
  row: 'MID' | 'FRONT';
}

/** 远景归档小莲摆放项（含配叶）。 */
export interface PondFarSlot {
  key: string;
  stage: LotusStage;
  cx: number;
  cy: number;
  sizeFactor: number;
  leaf: LeafVariant;
  leafFlip: boolean;
}

/** 完整分层莲池场景模型，严格按由远及近的 Z 轴层级分组。 */
export interface PondScene {
  sceneWidthVp: number;
  scrollable: boolean;
  farLotuses: PondFarSlot[];
  backLeafStems: PondStemSlot[];
  backLeaves: PondLeafSlot[];
  midStems: PondStemSlot[];
  midFlowers: PondFlowerSlot[];
  frontStems: PondStemSlot[];
  frontFlowers: PondFlowerSlot[];
  frontLeafStems: PondStemSlot[];
  frontLeaves: PondLeafSlot[];
}

export interface PondFlowerInput {
  taskId: string;
  stage: LotusStage;
  subProgress?: number; // 0..1 档内连续微生长进度（缺省 1）
  totalGrowth?: number; // 0..1 总体连续生长度（缺省 1）
}

export function clampUnit(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/** 档内花冠尺寸缩放倍率（零抽卡连续微饱满：0 进度娇小含蓄 → 同档内平滑舒展 → 圆满雍容）。 */
export function flowerGrowthScale(stage: LotusStage, subProgress: number): number {
  const sub: number = clampUnit(subProgress);
  if (stage === 6) return 1.02;
  if (stage === 1) return 0.85 + 0.12 * sub;
  return 0.88 + 0.12 * sub;
}

/** 每款荷叶的真实高宽比（源自 512 透明 WebP 实测尺寸）。 */
export function leafAspectRatio(leaf: LeafVariant): number {
  if (leaf === 1) return 268 / 512;
  if (leaf === 2) return 297 / 512;
  if (leaf === 3) return 302 / 512;
  return 256 / 512;
}

/** 花冠底基线在 512×512 画布中的纵向比例（Stage 4 方案一上抬对齐，其余齐平底基线）。 */
export function lotusBaseOffsetRatio(stage: LotusStage): number {
  return stage === 4 ? 0.725 : 0.791;
}

/** 花茎顶端深入花托内部的深度（占花冠方框高度比例），保证彻底零悬空且由正前瓣稳压。 */
export function stemPenetration(stage: LotusStage): number {
  return stage === 5 || stage === 6 ? 0.118 : 0.088;
}

interface SlotAnchor {
  xb: number;
  yw: number;
  stemH: number; // 占 sceneHeight
  tx: number;    // 占 sceneWidth 微偏
  bend: number;  // 占 sceneHeight 微弯
  scale: number;
  row: 'MID' | 'FRONT';
}

// 1～6 朵时各数量对应的宋画美学槽位：
// - 中排花茎深扎 0.80~0.81 避开后排叶底，前排深扎 0.89 彻底零穿帮；
// - 花冠彼此净距充足不重叠；最右侧中排花略低伏，为右上角远景归档小莲让出清静空间。
const SINGLE_SLOTS: readonly SlotAnchor[] = [
  { xb: 0.48, yw: 0.83, stemH: 0.215, tx: 0.004, bend: 0.011, scale: 1.00, row: 'MID' },
];

const TWO_SLOTS: readonly SlotAnchor[] = [
  { xb: 0.34, yw: 0.81, stemH: 0.228, tx: -0.007, bend: -0.013, scale: 0.94, row: 'MID' },
  { xb: 0.64, yw: 0.89, stemH: 0.168, tx: 0.007, bend: 0.012, scale: 0.94, row: 'FRONT' },
];

const THREE_SLOTS: readonly SlotAnchor[] = [
  { xb: 0.24, yw: 0.80, stemH: 0.220, tx: -0.008, bend: -0.013, scale: 0.88, row: 'MID' },
  { xb: 0.50, yw: 0.81, stemH: 0.246, tx: 0.002, bend: 0.011, scale: 0.95, row: 'MID' },
  { xb: 0.74, yw: 0.89, stemH: 0.168, tx: 0.008, bend: 0.012, scale: 0.91, row: 'FRONT' },
];

const FOUR_SLOTS: readonly SlotAnchor[] = [
  { xb: 0.22, yw: 0.80, stemH: 0.226, tx: -0.008, bend: -0.014, scale: 0.86, row: 'MID' },
  { xb: 0.52, yw: 0.81, stemH: 0.246, tx: 0.002, bend: 0.011, scale: 0.94, row: 'MID' },
  { xb: 0.37, yw: 0.89, stemH: 0.158, tx: -0.005, bend: -0.011, scale: 0.90, row: 'FRONT' },
  { xb: 0.76, yw: 0.89, stemH: 0.165, tx: 0.008, bend: 0.012, scale: 0.91, row: 'FRONT' },
];

const FIVE_SLOTS: readonly SlotAnchor[] = [
  { xb: 0.20, yw: 0.80, stemH: 0.222, tx: -0.008, bend: -0.014, scale: 0.84, row: 'MID' },
  { xb: 0.48, yw: 0.81, stemH: 0.244, tx: 0.000, bend: 0.011, scale: 0.94, row: 'MID' },
  { xb: 0.75, yw: 0.80, stemH: 0.194, tx: 0.007, bend: 0.013, scale: 0.84, row: 'MID' },
  { xb: 0.34, yw: 0.89, stemH: 0.156, tx: -0.006, bend: -0.011, scale: 0.90, row: 'FRONT' },
  { xb: 0.63, yw: 0.89, stemH: 0.156, tx: 0.007, bend: 0.011, scale: 0.90, row: 'FRONT' },
];

const SIX_SLOTS: readonly SlotAnchor[] = [
  { xb: 0.16, yw: 0.80, stemH: 0.218, tx: -0.007, bend: -0.013, scale: 0.82, row: 'MID' },
  { xb: 0.41, yw: 0.81, stemH: 0.242, tx: -0.002, bend: 0.010, scale: 0.92, row: 'MID' },
  { xb: 0.65, yw: 0.80, stemH: 0.206, tx: 0.005, bend: 0.012, scale: 0.84, row: 'MID' },
  { xb: 0.86, yw: 0.80, stemH: 0.172, tx: 0.006, bend: 0.011, scale: 0.80, row: 'MID' },
  { xb: 0.28, yw: 0.89, stemH: 0.156, tx: -0.005, bend: -0.011, scale: 0.88, row: 'FRONT' },
  { xb: 0.54, yw: 0.89, stemH: 0.156, tx: 0.005, bend: 0.011, scale: 0.88, row: 'FRONT' },
];

const SLOT_TABLES: readonly (readonly SlotAnchor[])[] = [
  [], SINGLE_SLOTS, TWO_SLOTS, THREE_SLOTS, FOUR_SLOTS, FIVE_SLOTS, SIX_SLOTS,
];

function anchorsFor(count: number): SlotAnchor[] {
  if (count <= 0) return [];
  if (count <= 6) return [...SLOT_TABLES[count]];
  // 7 朵以上（整屏长卷漫游）：充裕横向净距，中排花茎深扎 0.805、前排深扎 0.895，花冠零重叠、茎秆零穿帮。
  const slots: SlotAnchor[] = [];
  const pad: number = 0.075;
  const span: number = 1 - pad * 2;
  for (let i: number = 0; i < count; i++) {
    const xb: number = pad + (count === 1 ? 0.5 : i / (count - 1)) * span;
    const isFront: boolean = i % 2 === 1;
    const wave: number = ((i % 3) - 1) * 0.012;
    slots.push({
      xb: xb,
      yw: isFront ? 0.895 + (i % 4 === 3 ? 0.006 : 0) : 0.805 + wave * 0.4,
      stemH: isFront ? 0.158 + (i % 4 === 1 ? 0.010 : 0) : 0.228 + (i % 3 === 1 ? 0.018 : 0),
      tx: (i % 2 === 0 ? -1 : 1) * 0.004,
      bend: (i % 2 === 0 ? -1 : 1) * 0.011,
      scale: isFront ? 0.88 : (i % 3 === 1 ? 0.92 : 0.84),
      row: isFront ? 'FRONT' : 'MID',
    });
  }
  return slots;
}

/** 远景归档小莲静泊于右上角远水区，与下方活跃莲花保持清晰水雾留白，互不贴脸。 */
function buildFarLotuses(archivedStages: LotusStage[], sceneWidthVp: number, viewportWidthVp: number, scrollable: boolean): PondFarSlot[] {
  const count: number = Math.min(3, archivedStages.length);
  if (count === 0) return [];
  // 长卷模式初始居中展开，锚定于初始视窗右上角远水区，保证打开即见且零裁切；主页模式落于右侧 0.72~0.91 远水区。
  const centerViewRight: number = (0.5 * (sceneWidthVp + viewportWidthVp) - viewportWidthVp * 0.09) / sceneWidthVp;
  const rightEdge: number = scrollable ? Math.max(0.68, Math.min(0.91, centerViewRight)) : 0.90;
  const spanUnit: number = scrollable ? (viewportWidthVp / sceneWidthVp) * 0.105 : 0.105;
  const xs: number[] = count === 1
    ? [rightEdge - spanUnit * 0.45]
    : (count === 2
      ? [rightEdge - spanUnit * 1.25, rightEdge - spanUnit * 0.15]
      : [rightEdge - spanUnit * 1.95, rightEdge - spanUnit * 1.00, rightEdge - spanUnit * 0.08]);
  const ys: number[] = count === 1 ? [0.21] : (count === 2 ? [0.19, 0.24] : [0.22, 0.17, 0.24]);
  const scales: number[] = count === 1 ? [0.15] : (count === 2 ? [0.15, 0.14] : [0.14, 0.15, 0.135]);
  const out: PondFarSlot[] = [];
  for (let i: number = 0; i < count; i++) {
    const leaf: LeafVariant = i % 2 === 0 ? 3 : 1;
    out.push({
      key: `far-${i}`,
      stage: archivedStages[i],
      cx: Math.max(0.55, Math.min(0.93, xs[i])),
      cy: ys[i],
      sizeFactor: scales[i],
      leaf: leaf,
      leafFlip: i % 2 === 1,
    });
  }
  return out;
}

/** 整屏画卷在 4 项及以上进入横向漫游长卷，按宋画黄金横幅比（W/H >= 1.92）舒展宽度（单一真源，供画布与漫游指示共用）。 */
export function pondScrollSceneWidth(activeCount: number, viewportWidthVp: number, pondHeightVp: number = 272): number {
  const safeViewport: number = Math.max(300, viewportWidthVp);
  const safeHeight: number = Math.max(200, pondHeightVp);
  if (activeCount <= 3) return safeViewport;
  if (activeCount === 4) return Math.max(safeViewport, Math.round(safeHeight * 1.92));
  if (activeCount === 5) return Math.max(safeViewport, Math.round(safeHeight * 2.15));
  if (activeCount === 6) return Math.max(safeViewport, Math.round(safeHeight * 2.40));
  return Math.max(safeViewport, Math.round(safeHeight * 2.40), Math.round(activeCount * 104 + 112));
}

/** 估算两片荷叶包围盒的重叠比例（交集面积 / 较小叶片面积），用于避免荷叶大面积叠压。 */
export function leafPairOverlapRatio(
  a: PondLeafSlot,
  b: PondLeafSlot,
  sceneWidthVp: number,
  refHeightVp: number,
): number {
  const aspectX: number = refHeightVp / Math.max(1, sceneWidthVp);
  const aHalfW: number = 0.5 * a.widthFactor * aspectX;
  const aHalfH: number = 0.5 * a.widthFactor * leafAspectRatio(a.leaf);
  const bHalfW: number = 0.5 * b.widthFactor * aspectX;
  const bHalfH: number = 0.5 * b.widthFactor * leafAspectRatio(b.leaf);
  const interW: number = Math.max(0, Math.min(a.cx + aHalfW, b.cx + bHalfW) - Math.max(a.cx - aHalfW, b.cx - bHalfW));
  const interH: number = Math.max(0, Math.min(a.cy + aHalfH, b.cy + bHalfH) - Math.max(a.cy - aHalfH, b.cy - bHalfH));
  if (interW <= 0 || interH <= 0) return 0;
  const minArea: number = Math.min(4 * aHalfW * aHalfH, 4 * bHalfW * bHalfH);
  return minArea > 0 ? (interW * interH) / minArea : 0;
}

/** 由荷叶实体自动派生立叶茎，确保每一根立叶茎 100% 绑定对应荷叶中心，绝无空茎或错位。 */
export function attachLeafStem(
  leaf: PondLeafSlot,
  yw: number,
  widthBottom: number,
  widthTop: number,
  opacity: number,
): PondStemSlot {
  const bendDir: number = leaf.flip ? 1 : -1;
  return {
    key: `stem-${leaf.key}`,
    xb: leaf.cx,
    yw: yw,
    xt: leaf.cx,
    yt: leaf.cy + 0.012,
    bend: bendDir * 0.006,
    widthBottom: widthBottom,
    widthTop: widthTop,
    opacity: opacity,
    ripple: true,
  };
}

export function makeLeaf(
  key: string,
  leaf: LeafVariant,
  cx: number,
  cy: number,
  widthFactor: number,
  flip: boolean,
  backMist: boolean = false,
): PondLeafSlot {
  return { key, leaf, cx, cy, widthFactor, flip, opacity: 1, backMist };
}

function avoidMidStems(
  leaf: PondLeafSlot,
  midStems: PondStemSlot[],
  existing: PondLeafSlot[],
  sceneWidthVp: number,
  maxRefHeightVp: number,
  clampCx: (cx: number, widthFactor: number) => number,
  triggerRatio: number,
  stepRatio: number,
  tryBothSides: boolean,
): number {
  let cx: number = leaf.cx;
  const halfX: number = 0.5 * leaf.widthFactor * (maxRefHeightVp / sceneWidthVp);
  for (let m: number = 0; m < midStems.length; m++) {
    const diff: number = cx - midStems[m].xb;
    if (Math.abs(diff) < halfX * triggerRatio) {
      const dir: number = diff >= 0 ? 1 : -1;
      const offsets: number[] = tryBothSides ? [dir * halfX * stepRatio, -dir * halfX * stepRatio] : [dir * halfX * stepRatio];
      for (let idx: number = 0; idx < offsets.length; idx++) {
        const tryCx: number = clampCx(midStems[m].xb + offsets[idx], leaf.widthFactor);
        const trial: PondLeafSlot = makeLeaf(leaf.key, leaf.leaf, tryCx, leaf.cy, leaf.widthFactor, leaf.flip, leaf.backMist);
        if (!existing.some((other: PondLeafSlot): boolean => leafPairOverlapRatio(trial, other, sceneWidthVp, maxRefHeightVp) > 0.18)) {
          cx = tryCx;
          break;
        }
      }
    }
  }
  return cx;
}

function pushBelowFrontFlowers(
  cx: number,
  cy: number,
  halfX: number,
  halfH: number,
  frontFlowers: PondFlowerSlot[],
  maxCy: number,
): number {
  let adjusted: number = cy;
  for (let f: number = 0; f < frontFlowers.length; f++) {
    if (Math.abs(frontFlowers[f].cx - cx) < halfX + 0.008) {
      const safeMinCy: number = frontFlowers[f].baseY + halfH + 0.008;
      if (adjusted < safeMinCy) adjusted = Math.min(maxCy, safeMinCy);
    }
  }
  return adjusted;
}

/**
 * 构建完整莲池场景模型。
 * viewportWidthVp 为屏幕可用宽度；4 项及以上且 scrollableAllowed=true 时横向延展为宋画横幅漫游长卷。
 */
export function buildPondScene(
  active: PondFlowerInput[],
  archivedStages: LotusStage[],
  viewportWidthVp: number,
  scrollableAllowed: boolean,
  pondHeightVp: number = 216,
): PondScene {
  const safeViewport: number = Math.max(300, viewportWidthVp);
  const safeHeight: number = Math.max(180, pondHeightVp);
  const scrollable: boolean = scrollableAllowed && active.length >= 4;
  const sceneWidthVp: number = scrollable ? pondScrollSceneWidth(active.length, safeViewport, safeHeight) : safeViewport;
  const anchors: SlotAnchor[] = anchorsFor(active.length);

  const midFlowers: PondFlowerSlot[] = [];
  const frontFlowers: PondFlowerSlot[] = [];
  const midStems: PondStemSlot[] = [];
  const frontStems: PondStemSlot[] = [];

  for (let i: number = 0; i < active.length; i++) {
    const item: PondFlowerInput = active[i];
    const slot: SlotAnchor = anchors[i];
    const sub: number = item.subProgress === undefined ? 1 : clampUnit(item.subProgress);
    const totalG: number = item.totalGrowth === undefined ? 1 : clampUnit(item.totalGrowth);
    const crownScale: number = flowerGrowthScale(item.stage, sub);
    const stemStretch: number = 0.80 + 0.24 * Math.pow(totalG, 0.78);
    const stage4Lift: number = item.stage === 4 ? 0.014 : 0;
    const sizeFactor: number = 0.44 * slot.scale * crownScale;
    const baseY: number = slot.yw - (slot.stemH * stemStretch + stage4Lift);
    const cx: number = slot.xb + slot.tx;
    const flower: PondFlowerSlot = {
      key: `flower-${item.taskId}`,
      taskId: item.taskId,
      stage: item.stage,
      cx: cx,
      baseY: baseY,
      sizeFactor: sizeFactor,
      row: slot.row,
    };
    const stem: PondStemSlot = {
      key: `stem-${item.taskId}`,
      xb: slot.xb,
      yw: slot.yw,
      xt: cx,
      yt: baseY - sizeFactor * stemPenetration(item.stage),
      bend: slot.bend,
      widthBottom: (slot.row === 'FRONT' ? 0.0082 : 0.0076) * slot.scale,
      widthTop: (slot.row === 'FRONT' ? 0.0060 : 0.0056) * slot.scale,
      opacity: 1,
      ripple: true,
    };
    if (slot.row === 'MID') {
      midFlowers.push(flower);
      midStems.push(stem);
    } else {
      frontFlowers.push(flower);
      frontStems.push(stem);
    }
  }

  const backLeafStems: PondStemSlot[] = [];
  const backLeaves: PondLeafSlot[] = [];
  const frontLeafStems: PondStemSlot[] = [];
  const frontLeaves: PondLeafSlot[] = [];

  // 全部荷叶离水挺立并自带清晰露出的一截嫩茎；同时保证花茎走叶隙不压后排叶正脸产生透视错觉，
  // 并且所有荷叶左右留足宣纸呼吸边距，绝不被屏幕或画卷边界硬裁切。
  const maxRefHeightVp: number = scrollableAllowed ? Math.max(safeHeight, 280) : Math.max(safeHeight, 224);
  const clampLeafCx = (cx: number, widthFactor: number): number => {
    const halfX: number = 0.5 * widthFactor * (maxRefHeightVp / sceneWidthVp);
    const pad: number = scrollableAllowed ? 0.022 : 0.010;
    const minX: number = Math.min(0.45, halfX + pad);
    const maxX: number = Math.max(0.55, 1 - halfX - pad);
    return Math.max(minX, Math.min(maxX, cx));
  };
  const leafBottom = (leaf: PondLeafSlot): number => leaf.cy + 0.5 * leaf.widthFactor * leafAspectRatio(leaf.leaf);
  const attachExposedStem = (
    leaf: PondLeafSlot,
    minExpose: number,
    maxYw: number,
    wBot: number,
    wTop: number,
    opacity: number,
  ): PondStemSlot => {
    const targetYw: number = Math.min(maxYw, Math.max(leafBottom(leaf) + minExpose, leaf.cy + 0.11));
    return attachLeafStem(leaf, targetYw, wBot, wTop, opacity);
  };

  if (active.length <= 1) {
    // 1 项新建花苞 / 仅归档极简宋画小品（3 片大小高低错落荷叶全部离水露茎）
    const leftBack: PondLeafSlot = makeLeaf('bl-1-l', 2, 0.28, 0.65, 0.34, false, true);
    const rightBack: PondLeafSlot = makeLeaf('bl-1-r', 4, 0.71, 0.68, 0.23, true, false);
    const frontMid: PondLeafSlot = makeLeaf('fl-1-c', 3, 0.49, 0.822, 0.34, false, false);
    backLeaves.push(leftBack, rightBack);
    backLeafStems.push(
      attachExposedStem(leftBack, 0.065, 0.835, 0.0060, 0.0044, 0.86),
      attachExposedStem(rightBack, 0.065, 0.840, 0.0050, 0.0038, 0.85),
    );
    frontLeafStems.push(attachExposedStem(frontMid, 0.042, 0.960, 0.0056, 0.0042, 0.88));
    frontLeaves.push(frontMid);
  } else if (active.length <= 6) {
    // 2～6 项一池构图（主页 216vp 完整入画，整屏画卷 4～6 项按横幅比舒展漫游，2～3 项单屏完整零裁叶）：
    // 后排 5 叶刻意落于中排花茎间隙，彻底消除“花茎压叶透视”；前排 6 叶高低错落、长短茎交替，绝不触底平齐。
    const backCandidates: PondLeafSlot[] = [
      makeLeaf('bl-1', 2, clampLeafCx(0.095, 0.31), 0.608, 0.31, false, true),
      makeLeaf('bl-2', 1, active.length === 6 ? 0.30 : 0.35, 0.568, 0.21, true, true),
      makeLeaf('bl-3', 3, active.length === 6 ? 0.54 : 0.60, 0.598, 0.29, false, true),
      makeLeaf('bl-4', 1, active.length === 6 ? 0.76 : 0.81, 0.634, 0.22, false, true),
      makeLeaf('bl-5', 4, clampLeafCx(0.938, 0.175), 0.648, 0.175, true, true),
    ];
    for (let i: number = 0; i < backCandidates.length; i++) {
      const lf: PondLeafSlot = backCandidates[i];
      lf.cx = clampLeafCx(lf.cx, lf.widthFactor);
      lf.cx = avoidMidStems(lf, midStems, backLeaves, sceneWidthVp, maxRefHeightVp, clampLeafCx, 0.62, 0.78, false);
      if (!backLeaves.some((other: PondLeafSlot): boolean => leafPairOverlapRatio(lf, other, sceneWidthVp, maxRefHeightVp) > 0.20)) {
        backLeaves.push(lf);
        const wBot: number = lf.leaf === 4 ? 0.0046 : 0.0056;
        const wTop: number = lf.leaf === 4 ? 0.0034 : 0.0042;
        backLeafStems.push(attachExposedStem(lf, 0.055, 0.790, wBot, wTop, 0.85));
      }
    }

    // 前排 6 叶全员离水露茎：低位大叶露短茎、中位挺水叶露长茎、两翼小嫩叶高低错落
    const liftCx: number = active.length === 4 ? 0.545 : (active.length === 6 ? 0.420 : 0.475);
    const frontSpecs: PondLeafSlot[] = [
      makeLeaf('fl-ll', 4, clampLeafCx(0.062, 0.165), 0.752, 0.165, false),
      makeLeaf('fl-l', 3, clampLeafCx(0.215, 0.33), 0.818, 0.33, false),
      makeLeaf('fl-c-lift', 1, liftCx, 0.768, 0.27, false),
      makeLeaf('fl-mr', 2, 0.625, 0.852, 0.22, true),
      makeLeaf('fl-r', 1, 0.775, 0.818, 0.27, true),
      makeLeaf('fl-rr', 4, clampLeafCx(0.918, 0.175), 0.782, 0.175, true),
    ];
    for (let i: number = 0; i < frontSpecs.length; i++) {
      const lf: PondLeafSlot = frontSpecs[i];
      lf.cx = clampLeafCx(lf.cx, lf.widthFactor);
      const halfX: number = 0.5 * lf.widthFactor * (maxRefHeightVp / sceneWidthVp);
      const halfH: number = 0.5 * lf.widthFactor * leafAspectRatio(lf.leaf);
      lf.cy = pushBelowFrontFlowers(lf.cx, lf.cy, halfX, halfH, frontFlowers, 0.862);
      // 窄画布（如 2～3 项整屏 272vp 高）边缘小嫩叶若夹紧后与相邻大叶重叠过高，顺势跳过保清爽疏朗
      if (lf.leaf === 4 && frontLeaves.some((other: PondLeafSlot): boolean => leafPairOverlapRatio(lf, other, sceneWidthVp, maxRefHeightVp) > 0.20)) {
        continue;
      }
      if (lf.leaf !== 4 && frontLeaves.length > 0) {
        const conflictIdx: number = frontLeaves.findIndex(
          (other: PondLeafSlot): boolean => other.leaf === 4 && leafPairOverlapRatio(lf, other, sceneWidthVp, maxRefHeightVp) > 0.20,
        );
        if (conflictIdx >= 0) {
          frontLeaves.splice(conflictIdx, 1);
          frontLeafStems.splice(conflictIdx, 1);
        }
      }
      const wBot: number = lf.leaf === 4 ? 0.0046 : 0.0056;
      const wTop: number = lf.leaf === 4 ? 0.0034 : 0.0042;
      const minExpose: number = lf.key === 'fl-c-lift' || lf.key === 'fl-ll' ? 0.068 : 0.040;
      const maxYw: number = lf.key === 'fl-rr' ? 0.878 : 0.968;
      frontLeafStems.push(attachExposedStem(lf, minExpose, maxYw, wBot, wTop, lf.leaf === 4 ? 0.84 : 0.88));
      frontLeaves.push(lf);
    }
  } else {
    // 7 朵以上横向画卷长池：全部荷叶 100% 离水露茎（8 项约 15~17 片），后排避开中排花茎防透视，前排高低长短茎交错
    const backCount: number = Math.max(6, Math.round(active.length * 0.90));
    const backTypes: LeafVariant[] = [2, 3, 1, 4, 2, 3, 1, 4];
    const backSizes: number[] = [0.32, 0.22, 0.30, 0.21, 0.31, 0.24, 0.29, 0.22];
    const backYs: number[] = [0.608, 0.568, 0.642, 0.625, 0.604, 0.574, 0.638, 0.628];
    for (let b: number = 0; b < backCount; b++) {
      const t: number = backCount === 1 ? 0.5 : b / (backCount - 1);
      const rhythm: number = b === 0 || b === backCount - 1 ? 0 : (((b % 3) - 1) * 0.009);
      const leafBack: LeafVariant = backTypes[b % backTypes.length];
      const wFactor: number = backSizes[b % backSizes.length];
      const slotLeaf: PondLeafSlot = makeLeaf(
        `bl-s-${b}`, leafBack, clampLeafCx(0.056 + t * 0.888 + rhythm, wFactor), backYs[b % backYs.length], wFactor, b % 2 === 1, true,
      );
      slotLeaf.cx = avoidMidStems(slotLeaf, midStems, backLeaves, sceneWidthVp, maxRefHeightVp, clampLeafCx, 0.58, 0.72, true);
      if (!backLeaves.some((other: PondLeafSlot): boolean => leafPairOverlapRatio(slotLeaf, other, sceneWidthVp, maxRefHeightVp) > 0.20)) {
        backLeaves.push(slotLeaf);
        backLeafStems.push(attachExposedStem(slotLeaf, 0.055, 0.790, leafBack === 4 ? 0.0046 : 0.0056, leafBack === 4 ? 0.0034 : 0.0042, 0.85));
      }
    }

    // 前排主叶：100% 离水露茎，高低长短茎交替（低叶 cy~0.835 露短茎，高叶 cy~0.768 露中长茎），严禁遮挡前排花冠
    const padCount: number = Math.max(6, Math.round(active.length * 0.88));
    const padTypes: LeafVariant[] = [3, 1, 2, 1, 3, 2, 1];
    const padFlips: boolean[] = [false, false, true, true, false, true, false];
    const padSizes: number[] = [0.38, 0.27, 0.31, 0.26, 0.36, 0.22, 0.30];
    const padYs: number[] = [0.822, 0.768, 0.842, 0.778, 0.828, 0.858, 0.774];
    const padRhythms: number[] = [-0.005, -0.008, 0.006, -0.006, 0.008, -0.004, 0.005];
    const placedFronts: PondLeafSlot[] = [];
    for (let p: number = 0; p < padCount; p++) {
      const t: number = padCount === 1 ? 0.5 : p / (padCount - 1);
      const baseCx: number = 0.130 + t * 0.740 + padRhythms[p % padRhythms.length];
      let cx: number = Math.max(0.105, Math.min(0.895, baseCx));
      const leafPad: LeafVariant = padTypes[p % padTypes.length];
      const flip: boolean = padFlips[p % padFlips.length];
      const wFactor: number = padSizes[p % padSizes.length];
      let cy: number = padYs[p % padYs.length];
      const halfX: number = 0.5 * wFactor * (maxRefHeightVp / sceneWidthVp);
      const halfH: number = 0.5 * wFactor * leafAspectRatio(leafPad);
      // 遇前排花先尝试水平侧滑进相邻水隙保留高挑露茎；若仍相交则略下调但不触水（留短茎）
      for (let f: number = 0; f < frontFlowers.length; f++) {
        const diff: number = cx - frontFlowers[f].cx;
        if (Math.abs(diff) < halfX + 0.008) {
          const shifted: number = Math.max(0.10, Math.min(0.90, frontFlowers[f].cx + (diff >= 0 ? halfX + 0.012 : -(halfX + 0.012))));
          const cand: PondLeafSlot = makeLeaf(`pad-s-${p}`, leafPad, shifted, cy, wFactor, flip);
          if (!placedFronts.some((other: PondLeafSlot): boolean => leafPairOverlapRatio(cand, other, sceneWidthVp, maxRefHeightVp) > 0.18)) {
            cx = shifted;
          }
        }
      }
      cy = pushBelowFrontFlowers(cx, cy, halfX, halfH, frontFlowers, 0.842);
      const padLeaf: PondLeafSlot = makeLeaf(`pad-s-${p}`, leafPad, cx, cy, wFactor, flip);
      if (placedFronts.some((other: PondLeafSlot): boolean => leafPairOverlapRatio(padLeaf, other, sceneWidthVp, maxRefHeightVp) > 0.19)) {
        continue;
      }
      placedFronts.push(padLeaf);
      frontLeafStems.push(attachExposedStem(padLeaf, cy <= 0.79 ? 0.068 : 0.042, 0.980, 0.0054, 0.0040, 0.87));
      frontLeaves.push(padLeaf);
    }

    // 前景点睛小半卷嫩叶 4 号：非对称一高一低分布于两翼与中段水隙，全部离水露茎
    const budCandidates: number[][] = [
      [0.032, 0.758, 0.170],
      [0.966, 0.842, 0.195],
    ];
    for (let p: number = 0; p < placedFronts.length - 1; p++) {
      const gapMid: number = (placedFronts[p].cx + placedFronts[p + 1].cx) * 0.5;
      budCandidates.push([gapMid, p % 2 === 0 ? 0.768 : 0.818, p % 2 === 0 ? 0.170 : 0.190]);
    }
    const allExisting: PondLeafSlot[] = backLeaves.concat(placedFronts);
    for (let k: number = 0; k < budCandidates.length; k++) {
      const cy: number = budCandidates[k][1];
      const wFactor: number = budCandidates[k][2];
      const cx: number = clampLeafCx(budCandidates[k][0], wFactor);
      const budLeaf: PondLeafSlot = makeLeaf(`fl-sbud-${k}`, 4, cx, cy, wFactor, k % 2 === 1);
      const budTopY: number = budLeaf.cy - 0.5 * budLeaf.widthFactor * leafAspectRatio(budLeaf.leaf);
      const budHalfX: number = 0.5 * budLeaf.widthFactor * (maxRefHeightVp / sceneWidthVp);
      const blocksFrontFlower: boolean = frontFlowers.some(
        (fl: PondFlowerSlot): boolean => Math.abs(fl.cx - budLeaf.cx) < budHalfX + 0.010 && budTopY < fl.baseY + 0.006,
      );
      const tooCrowded: boolean = allExisting.some(
        (other: PondLeafSlot): boolean => leafPairOverlapRatio(budLeaf, other, sceneWidthVp, maxRefHeightVp) > 0.18,
      );
      if (!tooCrowded && !blocksFrontFlower) {
        frontLeafStems.push(attachExposedStem(budLeaf, 0.055, 0.965, 0.0046, 0.0034, 0.84));
        frontLeaves.push(budLeaf);
        allExisting.push(budLeaf);
      }
    }
  }

  return {
    sceneWidthVp: sceneWidthVp,
    scrollable: scrollable,
    farLotuses: buildFarLotuses(archivedStages, sceneWidthVp, safeViewport, scrollable),
    backLeafStems: backLeafStems,
    backLeaves: backLeaves,
    midStems: midStems,
    midFlowers: midFlowers,
    frontStems: frontStems,
    frontFlowers: frontFlowers,
    frontLeafStems: frontLeafStems,
    frontLeaves: frontLeaves,
  };
}
