/**
 * 莲池（主页顶部、整屏画卷）与详情页单莲的纯几何排布（零平台依赖，供 Canvas 与 ArkUI 薄绘制）。
 * 所有坐标采用基准场景尺寸（基准高 220vp，页面按实际容器宽高等比缩放），
 * 确保花茎顶端深扎花托彻底零悬空、立叶独立成茎、前排浮叶贴水带柔水纹、零穿叶。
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
  waterSeat: boolean; // 贴水浮叶柔水影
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

/** 贴水浮叶底缘外侧的柔水纹弧（画在浮叶下方，仅从波浪底缘外侧轻柔荡出）。 */
export interface WaterlineArc {
  key: string;
  cx: number;         // 占 sceneWidth
  cy: number;         // 占 sceneHeight
  rx: number;         // 占 sceneHeight
  ry: number;         // 占 sceneHeight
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
  waterlines: WaterlineArc[];
  midFrontLeaves: PondLeafSlot[];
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

function clampUnit(value: number): number {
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
function stemPenetration(stage: LotusStage): number {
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

function anchorsFor(count: number): SlotAnchor[] {
  if (count <= 0) return [];
  if (count === 1) return [...SINGLE_SLOTS];
  if (count === 2) return [...TWO_SLOTS];
  if (count === 3) return [...THREE_SLOTS];
  if (count === 4) return [...FOUR_SLOTS];
  if (count === 5) return [...FIVE_SLOTS];
  if (count === 6) return [...SIX_SLOTS];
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
function attachLeafStem(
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
  const midFrontLeaves: PondLeafSlot[] = [];
  const frontLeafStems: PondStemSlot[] = [];
  const frontLeaves: PondLeafSlot[] = [];
  const waterlines: WaterlineArc[] = [];

  // 全部荷叶离水挺立并自带清晰露出的一截嫩茎（不画贴水无茎浮叶）；同时保证花茎走叶隙不压后排叶正脸产生透视错觉，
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
    const leftBack: PondLeafSlot = {
      key: 'bl-1-l', leaf: 2, cx: 0.28, cy: 0.65, widthFactor: 0.34, flip: false, opacity: 1, backMist: true, waterSeat: false,
    };
    const rightBack: PondLeafSlot = {
      key: 'bl-1-r', leaf: 4, cx: 0.71, cy: 0.68, widthFactor: 0.23, flip: true, opacity: 1, backMist: false, waterSeat: false,
    };
    const frontMid: PondLeafSlot = {
      key: 'fl-1-c', leaf: 3, cx: 0.49, cy: 0.822, widthFactor: 0.34, flip: false, opacity: 1, backMist: false, waterSeat: false,
    };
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
      { key: 'bl-1', leaf: 2, cx: clampLeafCx(0.095, 0.31), cy: 0.608, widthFactor: 0.31, flip: false, opacity: 1, backMist: true, waterSeat: false },
      { key: 'bl-2', leaf: 1, cx: active.length === 6 ? 0.30 : 0.35, cy: 0.568, widthFactor: 0.21, flip: true, opacity: 1, backMist: true, waterSeat: false },
      { key: 'bl-3', leaf: 3, cx: active.length === 6 ? 0.54 : 0.60, cy: 0.598, widthFactor: 0.29, flip: false, opacity: 1, backMist: true, waterSeat: false },
      { key: 'bl-4', leaf: 1, cx: active.length === 6 ? 0.76 : 0.81, cy: 0.634, widthFactor: 0.22, flip: false, opacity: 1, backMist: true, waterSeat: false },
      { key: 'bl-5', leaf: 4, cx: clampLeafCx(0.938, 0.175), cy: 0.648, widthFactor: 0.175, flip: true, opacity: 1, backMist: true, waterSeat: false },
    ];
    for (let i: number = 0; i < backCandidates.length; i++) {
      const lf: PondLeafSlot = backCandidates[i];
      lf.cx = clampLeafCx(lf.cx, lf.widthFactor);
      // 若与某根中排花茎几乎正中重合，微挪至叶隙彻底消灭“花茎竖穿叶面”的透视感
      for (let m: number = 0; m < midStems.length; m++) {
        const diff: number = lf.cx - midStems[m].xb;
        const halfX: number = 0.5 * lf.widthFactor * (maxRefHeightVp / sceneWidthVp);
        if (Math.abs(diff) < halfX * 0.62) {
          const dir: number = diff >= 0 ? 1 : -1;
          const tryCx: number = clampLeafCx(midStems[m].xb + dir * (halfX * 0.78), lf.widthFactor);
          const trial: PondLeafSlot = {
            key: lf.key, leaf: lf.leaf, cx: tryCx, cy: lf.cy, widthFactor: lf.widthFactor,
            flip: lf.flip, opacity: lf.opacity, backMist: lf.backMist, waterSeat: false,
          };
          const clash: boolean = backLeaves.some(
            (other: PondLeafSlot): boolean => leafPairOverlapRatio(trial, other, sceneWidthVp, maxRefHeightVp) > 0.18,
          );
          if (!clash) lf.cx = tryCx;
        }
      }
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
      { key: 'fl-ll', leaf: 4, cx: clampLeafCx(0.062, 0.165), cy: 0.752, widthFactor: 0.165, flip: false, opacity: 1, backMist: false, waterSeat: false },
      { key: 'fl-l', leaf: 3, cx: clampLeafCx(0.215, 0.33), cy: 0.818, widthFactor: 0.33, flip: false, opacity: 1, backMist: false, waterSeat: false },
      { key: 'fl-c-lift', leaf: 1, cx: liftCx, cy: 0.768, widthFactor: 0.27, flip: false, opacity: 1, backMist: false, waterSeat: false },
      { key: 'fl-mr', leaf: 2, cx: 0.625, cy: 0.852, widthFactor: 0.22, flip: true, opacity: 1, backMist: false, waterSeat: false },
      { key: 'fl-r', leaf: 1, cx: 0.775, cy: 0.818, widthFactor: 0.27, flip: true, opacity: 1, backMist: false, waterSeat: false },
      { key: 'fl-rr', leaf: 4, cx: clampLeafCx(0.918, 0.175), cy: 0.782, widthFactor: 0.175, flip: true, opacity: 1, backMist: false, waterSeat: false },
    ];
    for (let i: number = 0; i < frontSpecs.length; i++) {
      const lf: PondLeafSlot = frontSpecs[i];
      lf.cx = clampLeafCx(lf.cx, lf.widthFactor);
      // 若前排叶顶缘轻碰某朵前排花底，下微调让开（同时保留清晰露出短茎）
      const halfX: number = 0.5 * lf.widthFactor * (maxRefHeightVp / sceneWidthVp);
      const halfH: number = 0.5 * lf.widthFactor * leafAspectRatio(lf.leaf);
      for (let f: number = 0; f < frontFlowers.length; f++) {
        if (Math.abs(frontFlowers[f].cx - lf.cx) < halfX + 0.008) {
          const safeMinCy: number = frontFlowers[f].baseY + halfH + 0.008;
          if (lf.cy < safeMinCy) lf.cy = Math.min(0.862, safeMinCy);
        }
      }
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
      let cx: number = clampLeafCx(0.056 + t * 0.888 + rhythm, wFactor);
      const cy: number = backYs[b % backYs.length];
      const flip: boolean = b % 2 === 1;
      const halfX: number = 0.5 * wFactor * (maxRefHeightVp / sceneWidthVp);
      // 既避开被前排花居中遮挡，也避开被中排花茎竖切正脸造成透视错觉
      for (let m: number = 0; m < midStems.length; m++) {
        const diff: number = cx - midStems[m].xb;
        if (Math.abs(diff) < halfX * 0.58) {
          const candidates: number[] = diff >= 0 ? [halfX * 0.72, -halfX * 0.72] : [-halfX * 0.72, halfX * 0.72];
          for (let cIdx: number = 0; cIdx < candidates.length; cIdx++) {
            const tryCx: number = clampLeafCx(midStems[m].xb + candidates[cIdx], wFactor);
            const trial: PondLeafSlot = {
              key: `bl-s-${b}`, leaf: leafBack, cx: tryCx, cy: cy, widthFactor: wFactor, flip: flip, opacity: 1, backMist: true, waterSeat: false,
            };
            if (!backLeaves.some((other: PondLeafSlot): boolean => leafPairOverlapRatio(trial, other, sceneWidthVp, maxRefHeightVp) > 0.18)) {
              cx = tryCx;
              break;
            }
          }
        }
      }
      const slotLeaf: PondLeafSlot = {
        key: `bl-s-${b}`, leaf: leafBack, cx: cx, cy: cy, widthFactor: wFactor, flip: flip, opacity: 1, backMist: true, waterSeat: false,
      };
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
          const cand: PondLeafSlot = {
            key: `pad-s-${p}`, leaf: leafPad, cx: shifted, cy: cy, widthFactor: wFactor, flip: flip, opacity: 1, backMist: false, waterSeat: false,
          };
          if (!placedFronts.some((other: PondLeafSlot): boolean => leafPairOverlapRatio(cand, other, sceneWidthVp, maxRefHeightVp) > 0.18)) {
            cx = shifted;
          }
        }
      }
      for (let f: number = 0; f < frontFlowers.length; f++) {
        if (Math.abs(frontFlowers[f].cx - cx) < halfX + 0.008) {
          const safeMinCy: number = frontFlowers[f].baseY + halfH + 0.008;
          if (cy < safeMinCy) cy = Math.min(0.842, safeMinCy);
        }
      }
      const padLeaf: PondLeafSlot = {
        key: `pad-s-${p}`, leaf: leafPad, cx: cx, cy: cy, widthFactor: wFactor, flip: flip, opacity: 1, backMist: false, waterSeat: false,
      };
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
      const flip: boolean = k % 2 === 1;
      const budLeaf: PondLeafSlot = {
        key: `fl-sbud-${k}`, leaf: 4, cx: cx, cy: cy, widthFactor: wFactor, flip: flip, opacity: 1, backMist: false, waterSeat: false,
      };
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
    waterlines: waterlines,
    midFrontLeaves: midFrontLeaves,
    frontStems: frontStems,
    frontFlowers: frontFlowers,
    frontLeafStems: frontLeafStems,
    frontLeaves: frontLeaves,
  };
}

/** 详情页「方案 1 · 宋画花叶分离 · 亭亭一枝」确定性几何配置（按 taskId 分配 4 套不同荷叶小品构图，一课一景稳定不跳）。 */
export interface DetailHeroScene {
  variant: number;
  leafStems: PondStemSlot[];
  backLeaves: PondLeafSlot[];
  flowerStem: PondStemSlot;
  flower: PondFlowerSlot;
  waterlines: WaterlineArc[];
  frontLeafStems: PondStemSlot[];
  frontLeaves: PondLeafSlot[];
}

function detailVariantFor(seed: string): number {
  if (seed === '') return 0;
  let hash: number = 2166136261;
  for (let i: number = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 4;
}

function applyDetailLeafGrowth(
  leafStems: PondStemSlot[],
  backLeaves: PondLeafSlot[],
  waterlines: WaterlineArc[],
  frontLeafStems: PondStemSlot[],
  frontLeaves: PondLeafSlot[],
  totalGrowth: number,
): void {
  const g: number = clampUnit(totalGrowth);
  const leafGrow: number = 0.85 + 0.15 * Math.pow(g, 0.72);
  const budLeafGrow: number = 0.92 + 0.08 * g;
  const liftDelta: number = (1 - leafGrow) * 0.10;
  for (let i: number = 0; i < backLeaves.length; i++) {
    const lf: PondLeafSlot = backLeaves[i];
    const mul: number = lf.leaf === 4 ? budLeafGrow : leafGrow;
    lf.widthFactor *= mul;
    if (lf.leaf !== 4) lf.cy += liftDelta;
  }
  for (let i: number = 0; i < leafStems.length; i++) {
    const st: PondStemSlot = leafStems[i];
    const owner: PondLeafSlot | undefined = backLeaves.find((l: PondLeafSlot): boolean => `stem-${l.key}` === st.key);
    if (owner !== undefined) {
      st.xt = owner.cx;
      st.yt = owner.cy + 0.012;
    }
    st.widthBottom *= (0.86 + 0.14 * leafGrow);
    st.widthTop *= (0.86 + 0.14 * leafGrow);
  }
  for (let i: number = 0; i < frontLeaves.length; i++) {
    const lf: PondLeafSlot = frontLeaves[i];
    lf.widthFactor *= (lf.leaf === 4 ? budLeafGrow : leafGrow);
  }
  for (let i: number = 0; i < frontLeafStems.length; i++) {
    const st: PondStemSlot = frontLeafStems[i];
    const owner: PondLeafSlot | undefined = frontLeaves.find((l: PondLeafSlot): boolean => `stem-${l.key}` === st.key);
    if (owner !== undefined) {
      st.xt = owner.cx;
      st.yt = owner.cy + 0.012;
    }
    st.widthBottom *= (0.88 + 0.12 * leafGrow);
    st.widthTop *= (0.88 + 0.12 * leafGrow);
  }
  for (let i: number = 0; i < waterlines.length; i++) {
    waterlines[i].rx *= leafGrow;
    waterlines[i].ry *= leafGrow;
  }
}

export function buildDetailHeroScene(
  stage: LotusStage,
  seed: string = '',
  subProgress: number = 1,
  totalGrowth: number = 1,
): DetailHeroScene {
  const variant: number = detailVariantFor(seed);
  const g: number = clampUnit(totalGrowth);
  const crownScale: number = flowerGrowthScale(stage, subProgress);
  // 详情单莲修长高挑：花冠适度收清秀（0.60），花茎从 0.625 平滑抽高至 0.525，与下方周边荷叶彻底拉开清晰空间零遮挡。
  const flowerSizeFactor: number = 0.60 * crownScale;
  const baseY: number = 0.625 - 0.100 * Math.pow(g, 0.78) - (stage === 4 ? 0.012 : 0);
  const penY: number = baseY - flowerSizeFactor * stemPenetration(stage);

  let backLeaves: PondLeafSlot[];
  let frontLeaves: PondLeafSlot[];
  let leafStems: PondStemSlot[] = [];
  let frontLeafStems: PondStemSlot[] = [];
  let flowerStem: PondStemSlot;
  let flower: PondFlowerSlot;
  let waterlines: WaterlineArc[];

  if (variant === 1) {
    // 款式 1（右迎风翻边）：三叶紧密聚拢在单莲身旁（0.29~0.69），全部离水露茎、花叶分离零重叠
    const leftLeaf: PondLeafSlot = { key: 'dh1-bl-l', leaf: 4, cx: 0.28, cy: 0.688, widthFactor: 0.30, flip: false, opacity: 1, backMist: false, waterSeat: false };
    const rightLeaf: PondLeafSlot = { key: 'dh1-bl-r', leaf: 2, cx: 0.70, cy: 0.715, widthFactor: 0.40, flip: true, opacity: 1, backMist: false, waterSeat: false };
    const frontLeaf: PondLeafSlot = { key: 'dh1-fl-c', leaf: 1, cx: 0.395, cy: 0.852, widthFactor: 0.33, flip: false, opacity: 1, backMist: false, waterSeat: false };
    backLeaves = [leftLeaf, rightLeaf];
    leafStems = [
      attachLeafStem(leftLeaf, 0.855, 0.0086, 0.0064, 0.88),
      attachLeafStem(rightLeaf, 0.865, 0.0108, 0.0082, 0.90),
    ];
    flowerStem = {
      key: 'dh1-fl-stem', xb: 0.525, yw: 0.895, xt: 0.505, yt: penY, bend: -0.016,
      widthBottom: 0.0145, widthTop: 0.0106, opacity: 1, ripple: true,
    };
    flower = { key: `dh1-fl-${stage}`, taskId: seed || 'detail', stage: stage, cx: 0.505, baseY: baseY, sizeFactor: flowerSizeFactor, row: 'MID' };
    frontLeaves = [frontLeaf];
    frontLeafStems = [attachLeafStem(frontLeaf, 0.968, 0.0098, 0.0074, 0.88)];
    waterlines = [];
  } else if (variant === 2) {
    // 款式 2（双叶舒卷）：四叶紧密聚拢在单莲核心带（0.30~0.79），全部离水露茎
    const leftLeaf: PondLeafSlot = { key: 'dh2-bl-l', leaf: 1, cx: 0.30, cy: 0.728, widthFactor: 0.37, flip: true, opacity: 1, backMist: false, waterSeat: false };
    const rightLeaf: PondLeafSlot = { key: 'dh2-bl-r', leaf: 3, cx: 0.69, cy: 0.675, widthFactor: 0.35, flip: true, opacity: 1, backMist: false, waterSeat: false };
    const frontLeaf: PondLeafSlot = { key: 'dh2-fl-l', leaf: 3, cx: 0.595, cy: 0.852, widthFactor: 0.32, flip: false, opacity: 1, backMist: false, waterSeat: false };
    const budRight: PondLeafSlot = { key: 'dh2-fl-r', leaf: 4, cx: 0.79, cy: 0.848, widthFactor: 0.20, flip: true, opacity: 1, backMist: false, waterSeat: false };
    backLeaves = [leftLeaf, rightLeaf];
    leafStems = [
      attachLeafStem(leftLeaf, 0.865, 0.0104, 0.0080, 0.88),
      attachLeafStem(rightLeaf, 0.848, 0.0100, 0.0076, 0.88),
    ];
    flowerStem = {
      key: 'dh2-fl-stem', xb: 0.468, yw: 0.895, xt: 0.494, yt: penY, bend: 0.015,
      widthBottom: 0.0145, widthTop: 0.0106, opacity: 1, ripple: true,
    };
    flower = { key: `dh2-fl-${stage}`, taskId: seed || 'detail', stage: stage, cx: 0.494, baseY: baseY, sizeFactor: flowerSizeFactor, row: 'MID' };
    frontLeaves = [frontLeaf, budRight];
    frontLeafStems = [
      attachLeafStem(frontLeaf, 0.968, 0.0096, 0.0072, 0.88),
      attachLeafStem(budRight, 0.945, 0.0076, 0.0056, 0.86),
    ];
    waterlines = [];
  } else if (variant === 3) {
    // 款式 3（疏影清幽）：四叶紧密聚拢在单莲核心带（0.21~0.70），全部离水露茎
    const leftLeaf: PondLeafSlot = { key: 'dh3-bl-l', leaf: 3, cx: 0.31, cy: 0.675, widthFactor: 0.35, flip: false, opacity: 1, backMist: false, waterSeat: false };
    const rightLeaf: PondLeafSlot = { key: 'dh3-bl-r', leaf: 2, cx: 0.70, cy: 0.718, widthFactor: 0.38, flip: true, opacity: 1, backMist: false, waterSeat: false };
    const frontLeaf: PondLeafSlot = { key: 'dh3-fl-c', leaf: 1, cx: 0.405, cy: 0.852, widthFactor: 0.32, flip: true, opacity: 1, backMist: false, waterSeat: false };
    const budLeft: PondLeafSlot = { key: 'dh3-fl-l', leaf: 4, cx: 0.21, cy: 0.848, widthFactor: 0.20, flip: false, opacity: 1, backMist: false, waterSeat: false };
    backLeaves = [leftLeaf, rightLeaf];
    leafStems = [
      attachLeafStem(leftLeaf, 0.848, 0.0098, 0.0074, 0.88),
      attachLeafStem(rightLeaf, 0.865, 0.0108, 0.0082, 0.90),
    ];
    flowerStem = {
      key: 'dh3-fl-stem', xb: 0.532, yw: 0.895, xt: 0.506, yt: penY, bend: -0.015,
      widthBottom: 0.0145, widthTop: 0.0106, opacity: 1, ripple: true,
    };
    flower = { key: `dh3-fl-${stage}`, taskId: seed || 'detail', stage: stage, cx: 0.506, baseY: baseY, sizeFactor: flowerSizeFactor, row: 'MID' };
    frontLeaves = [frontLeaf, budLeft];
    frontLeafStems = [
      attachLeafStem(frontLeaf, 0.968, 0.0096, 0.0072, 0.88),
      attachLeafStem(budLeft, 0.945, 0.0076, 0.0056, 0.86),
    ];
    waterlines = [];
  } else {
    // 款式 0（经典舒展）：三叶紧密聚拢在单莲身旁（0.30~0.72），全部离水露茎
    const leftLeaf: PondLeafSlot = { key: 'dh0-bl-l', leaf: 2, cx: 0.30, cy: 0.715, widthFactor: 0.40, flip: false, opacity: 1, backMist: false, waterSeat: false };
    const rightLeaf: PondLeafSlot = { key: 'dh0-bl-r', leaf: 4, cx: 0.72, cy: 0.688, widthFactor: 0.30, flip: true, opacity: 1, backMist: false, waterSeat: false };
    const frontLeaf: PondLeafSlot = { key: 'dh0-fl-c', leaf: 3, cx: 0.605, cy: 0.852, widthFactor: 0.33, flip: false, opacity: 1, backMist: false, waterSeat: false };
    backLeaves = [leftLeaf, rightLeaf];
    leafStems = [
      attachLeafStem(leftLeaf, 0.865, 0.0108, 0.0082, 0.90),
      attachLeafStem(rightLeaf, 0.855, 0.0086, 0.0064, 0.88),
    ];
    flowerStem = {
      key: 'dh0-fl-stem', xb: 0.475, yw: 0.895, xt: 0.495, yt: penY, bend: 0.016,
      widthBottom: 0.0145, widthTop: 0.0106, opacity: 1, ripple: true,
    };
    flower = { key: `dh0-fl-${stage}`, taskId: seed || 'detail', stage: stage, cx: 0.495, baseY: baseY, sizeFactor: flowerSizeFactor, row: 'MID' };
    frontLeaves = [frontLeaf];
    frontLeafStems = [attachLeafStem(frontLeaf, 0.968, 0.0098, 0.0074, 0.88)];
    waterlines = [];
  }

  const scene: DetailHeroScene = {
    variant: variant,
    leafStems: leafStems,
    backLeaves: backLeaves,
    flowerStem: flowerStem,
    flower: flower,
    waterlines: waterlines,
    frontLeafStems: frontLeafStems,
    frontLeaves: frontLeaves,
  };
  applyDetailLeafGrowth(scene.leafStems, scene.backLeaves, scene.waterlines, scene.frontLeafStems, scene.frontLeaves, g);
  return scene;
}
