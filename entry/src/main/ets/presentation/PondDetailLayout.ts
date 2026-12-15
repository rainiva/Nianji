/**
 * 统计详情页单莲（「方案 1 · 宋画花叶分离 · 亭亭一枝」）纯几何排布（零平台依赖）。
 * 按 taskId 确定性分配 4 套不同荷叶小品构图，一课一景稳定不跳。
 */
import type { LotusStage } from '../domain/LotusPond';
import type { LeafVariant, PondFlowerSlot, PondLeafSlot, PondStemSlot } from './PondLayout';
import { attachLeafStem, clampUnit, flowerGrowthScale, makeLeaf, stemPenetration } from './PondLayout';

/** 详情页单莲分层场景模型。 */
export interface DetailHeroScene {
  variant: number;
  leafStems: PondStemSlot[];
  backLeaves: PondLeafSlot[];
  flowerStem: PondStemSlot;
  flower: PondFlowerSlot;
  frontLeafStems: PondStemSlot[];
  frontLeaves: PondLeafSlot[];
}

interface DetailLeafPreset {
  key: string;
  leaf: LeafVariant;
  cx: number;
  cy: number;
  widthFactor: number;
  flip: boolean;
  stemYw: number;
  wBot: number;
  wTop: number;
  stemOpacity: number;
}

interface DetailHeroPreset {
  prefix: string;
  flowerXb: number;
  flowerXt: number;
  flowerBend: number;
  backLeaves: readonly DetailLeafPreset[];
  frontLeaves: readonly DetailLeafPreset[];
}

const DETAIL_HERO_PRESETS: readonly DetailHeroPreset[] = [
  // 款式 0（经典舒展）：三叶紧密聚拢在单莲身旁（0.30~0.72），全部离水露茎
  {
    prefix: 'dh0', flowerXb: 0.475, flowerXt: 0.495, flowerBend: 0.016,
    backLeaves: [
      { key: 'dh0-bl-l', leaf: 2, cx: 0.30, cy: 0.715, widthFactor: 0.40, flip: false, stemYw: 0.865, wBot: 0.0108, wTop: 0.0082, stemOpacity: 0.90 },
      { key: 'dh0-bl-r', leaf: 4, cx: 0.72, cy: 0.688, widthFactor: 0.30, flip: true, stemYw: 0.855, wBot: 0.0086, wTop: 0.0064, stemOpacity: 0.88 },
    ],
    frontLeaves: [
      { key: 'dh0-fl-c', leaf: 3, cx: 0.605, cy: 0.852, widthFactor: 0.33, flip: false, stemYw: 0.968, wBot: 0.0098, wTop: 0.0074, stemOpacity: 0.88 },
    ],
  },
  // 款式 1（右迎风翻边）：三叶紧密聚拢在单莲身旁（0.29~0.69），全部离水露茎
  {
    prefix: 'dh1', flowerXb: 0.525, flowerXt: 0.505, flowerBend: -0.016,
    backLeaves: [
      { key: 'dh1-bl-l', leaf: 4, cx: 0.28, cy: 0.688, widthFactor: 0.30, flip: false, stemYw: 0.855, wBot: 0.0086, wTop: 0.0064, stemOpacity: 0.88 },
      { key: 'dh1-bl-r', leaf: 2, cx: 0.70, cy: 0.715, widthFactor: 0.40, flip: true, stemYw: 0.865, wBot: 0.0108, wTop: 0.0082, stemOpacity: 0.90 },
    ],
    frontLeaves: [
      { key: 'dh1-fl-c', leaf: 1, cx: 0.395, cy: 0.852, widthFactor: 0.33, flip: false, stemYw: 0.968, wBot: 0.0098, wTop: 0.0074, stemOpacity: 0.88 },
    ],
  },
  // 款式 2（双叶舒卷）：四叶紧密聚拢在单莲核心带（0.30~0.79），全部离水露茎
  {
    prefix: 'dh2', flowerXb: 0.468, flowerXt: 0.494, flowerBend: 0.015,
    backLeaves: [
      { key: 'dh2-bl-l', leaf: 1, cx: 0.30, cy: 0.728, widthFactor: 0.37, flip: true, stemYw: 0.865, wBot: 0.0104, wTop: 0.0080, stemOpacity: 0.88 },
      { key: 'dh2-bl-r', leaf: 3, cx: 0.69, cy: 0.675, widthFactor: 0.35, flip: true, stemYw: 0.848, wBot: 0.0100, wTop: 0.0076, stemOpacity: 0.88 },
    ],
    frontLeaves: [
      { key: 'dh2-fl-l', leaf: 3, cx: 0.595, cy: 0.852, widthFactor: 0.32, flip: false, stemYw: 0.968, wBot: 0.0096, wTop: 0.0072, stemOpacity: 0.88 },
      { key: 'dh2-fl-r', leaf: 4, cx: 0.79, cy: 0.848, widthFactor: 0.20, flip: true, stemYw: 0.945, wBot: 0.0076, wTop: 0.0056, stemOpacity: 0.86 },
    ],
  },
  // 款式 3（疏影清幽）：四叶紧密聚拢在单莲核心带（0.21~0.70），全部离水露茎
  {
    prefix: 'dh3', flowerXb: 0.532, flowerXt: 0.506, flowerBend: -0.015,
    backLeaves: [
      { key: 'dh3-bl-l', leaf: 3, cx: 0.31, cy: 0.675, widthFactor: 0.35, flip: false, stemYw: 0.848, wBot: 0.0098, wTop: 0.0074, stemOpacity: 0.88 },
      { key: 'dh3-bl-r', leaf: 2, cx: 0.70, cy: 0.718, widthFactor: 0.38, flip: true, stemYw: 0.865, wBot: 0.0108, wTop: 0.0082, stemOpacity: 0.90 },
    ],
    frontLeaves: [
      { key: 'dh3-fl-c', leaf: 1, cx: 0.405, cy: 0.852, widthFactor: 0.32, flip: true, stemYw: 0.968, wBot: 0.0096, wTop: 0.0072, stemOpacity: 0.88 },
      { key: 'dh3-fl-l', leaf: 4, cx: 0.21, cy: 0.848, widthFactor: 0.20, flip: false, stemYw: 0.945, wBot: 0.0076, wTop: 0.0056, stemOpacity: 0.86 },
    ],
  },
];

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
}

export function buildDetailHeroScene(
  stage: LotusStage,
  seed: string = '',
  subProgress: number = 1,
  totalGrowth: number = 1,
): DetailHeroScene {
  const variant: number = detailVariantFor(seed);
  const preset: DetailHeroPreset = DETAIL_HERO_PRESETS[variant];
  const g: number = clampUnit(totalGrowth);
  const crownScale: number = flowerGrowthScale(stage, subProgress);
  // 详情单莲修长高挑：花冠适度收清秀（0.60），花茎从 0.625 平滑抽高至 0.525，与下方周边荷叶彻底拉开清晰空间零遮挡。
  const flowerSizeFactor: number = 0.60 * crownScale;
  const baseY: number = 0.625 - 0.100 * Math.pow(g, 0.78) - (stage === 4 ? 0.012 : 0);
  const penY: number = baseY - flowerSizeFactor * stemPenetration(stage);

  const backLeaves: PondLeafSlot[] = preset.backLeaves.map((p: DetailLeafPreset): PondLeafSlot =>
    makeLeaf(p.key, p.leaf, p.cx, p.cy, p.widthFactor, p.flip));
  const leafStems: PondStemSlot[] = preset.backLeaves.map((p: DetailLeafPreset, i: number): PondStemSlot =>
    attachLeafStem(backLeaves[i], p.stemYw, p.wBot, p.wTop, p.stemOpacity));
  const frontLeaves: PondLeafSlot[] = preset.frontLeaves.map((p: DetailLeafPreset): PondLeafSlot =>
    makeLeaf(p.key, p.leaf, p.cx, p.cy, p.widthFactor, p.flip));
  const frontLeafStems: PondStemSlot[] = preset.frontLeaves.map((p: DetailLeafPreset, i: number): PondStemSlot =>
    attachLeafStem(frontLeaves[i], p.stemYw, p.wBot, p.wTop, p.stemOpacity));

  const scene: DetailHeroScene = {
    variant: variant,
    leafStems: leafStems,
    backLeaves: backLeaves,
    flowerStem: {
      key: `${preset.prefix}-fl-stem`, xb: preset.flowerXb, yw: 0.895, xt: preset.flowerXt, yt: penY, bend: preset.flowerBend,
      widthBottom: 0.0145, widthTop: 0.0106, opacity: 1, ripple: true,
    },
    flower: {
      key: `${preset.prefix}-fl-${stage}`, taskId: seed || 'detail', stage: stage, cx: preset.flowerXt,
      baseY: baseY, sizeFactor: flowerSizeFactor, row: 'MID',
    },
    frontLeafStems: frontLeafStems,
    frontLeaves: frontLeaves,
  };
  applyDetailLeafGrowth(scene.leafStems, scene.backLeaves, scene.frontLeafStems, scene.frontLeaves, g);
  return scene;
}
