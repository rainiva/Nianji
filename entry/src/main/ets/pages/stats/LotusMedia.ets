/**
 * 统计页莲花与立体荷叶的资源映射与 Canvas 宋画没骨水韵、圆柱嫩茎共用绘制工具。
 * 浅宣纸（base/media）与夜墨深色（dark/media）同名存放，Image 由系统原生无缝切换；
 * 水面、倒影与入水点全部采用无硬边没骨水墨晕染（彻底去除生硬几何圆圈与矢量弧线），与没骨花叶质感完全统一。
 */
import type { LotusStage } from '../../domain/LotusPond';
import type { LeafVariant, PondStemSlot, WaterlineArc } from '../../presentation/PondLayout';

export function lotusStageMedia(stage: LotusStage): Resource {
  if (stage === 1) return $r('app.media.lotus_stage_1');
  if (stage === 2) return $r('app.media.lotus_stage_2');
  if (stage === 3) return $r('app.media.lotus_stage_3');
  if (stage === 4) return $r('app.media.lotus_stage_4');
  if (stage === 5) return $r('app.media.lotus_stage_5');
  return $r('app.media.lotus_stage_6');
}

export function pondLeafMedia(leaf: LeafVariant): Resource {
  if (leaf === 1) return $r('app.media.lotus_leaf_1');
  if (leaf === 2) return $r('app.media.lotus_leaf_2');
  if (leaf === 3) return $r('app.media.lotus_leaf_3');
  return $r('app.media.lotus_leaf_4');
}

export function detailLeafMedia(leaf: LeafVariant): Resource {
  if (leaf === 1) return $r('app.media.lotus_detail_leaf_1');
  if (leaf === 2) return $r('app.media.lotus_detail_leaf_2');
  if (leaf === 3) return $r('app.media.lotus_detail_leaf_3');
  return $r('app.media.lotus_detail_leaf_4');
}

/** 根据应用当前 paper 颜色资源的红色通道判断是否为夜墨深色模式。 */
export function isDarkAppearance(context: UIContext): boolean {
  const host = context.getHostContext();
  if (host === undefined) return false;
  const argb: number = host.resourceManager.getColorSync($r('app.color.paper').id);
  const red: number = (argb >>> 16) & 255;
  return red < 128;
}

/** 绘一道两端平滑渐隐至透明的细腻微风波光丝纹（轻柔微弧，绝非机械直线）。 */
function drawWaterRippleFilament(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  length: number,
  arch: number,
  lineWidth: number,
  colorMid: string,
): void {
  const x1: number = x0 + length;
  const mx: number = x0 + length * 0.5;
  ctx.save();
  const grad = ctx.createLinearGradient(x0, y0, x1, y0);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(0.24, colorMid);
  grad.addColorStop(0.76, colorMid);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.strokeStyle = grad;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(mx, y0 + arch, x1, y0);
  ctx.stroke();
  ctx.restore();
}

/** 绘真实细腻的宋画清池水面：远浅近柔池水渐变 + 池底幽深韵层 + 错落微风天光波纹丝缕。 */
export function drawPondWaterBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  dark: boolean,
  subtle: boolean,
  rippleMinX: number = 0.14,
  rippleMaxX: number = 0.86,
): void {
  ctx.clearRect(0, 0, w, h);
  if (w <= 0 || h <= 0) return;

  // 第一层：宽幅清润水池主晕（上下四围自然无痕消融进 paper）
  ctx.save();
  const cx: number = w * 0.5;
  const cy: number = h * (subtle ? 0.78 : 0.70);
  const rx: number = w * (subtle ? 0.46 : 0.57);
  const ry: number = h * (subtle ? 0.24 : 0.34);
  ctx.translate(cx, cy);
  ctx.scale(1, ry / Math.max(1, rx));
  const mainGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  if (dark) {
    mainGrad.addColorStop(0, subtle ? 'rgba(26,40,36,0.52)' : 'rgba(25,41,37,0.76)');
    mainGrad.addColorStop(0.55, subtle ? 'rgba(22,33,30,0.22)' : 'rgba(22,35,31,0.34)');
    mainGrad.addColorStop(1, 'rgba(19,23,22,0)');
  } else {
    mainGrad.addColorStop(0, subtle ? 'rgba(212,228,220,0.50)' : 'rgba(208,225,216,0.74)');
    mainGrad.addColorStop(0.56, subtle ? 'rgba(224,234,227,0.22)' : 'rgba(222,233,226,0.34)');
    mainGrad.addColorStop(1, 'rgba(243,238,226,0)');
  }
  ctx.fillStyle = mainGrad;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 第二层：池水深浅明暗韵层（模拟自然清池局部水深与天光投射）
  const pockets: number[][] = subtle
    ? [[0.36, 0.84, 0.24, 0.10], [0.66, 0.85, 0.22, 0.09]]
    : [[0.24, 0.78, 0.22, 0.13], [0.54, 0.83, 0.25, 0.12], [0.78, 0.76, 0.22, 0.13]];
  for (let i: number = 0; i < pockets.length; i++) {
    const pk = pockets[i];
    const px: number = pk[0] * w;
    const py: number = pk[1] * h;
    const prx: number = pk[2] * w;
    const pry: number = pk[3] * h;
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(1, pry / Math.max(1, prx));
    const pGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, prx);
    pGrad.addColorStop(0, dark ? 'rgba(32,50,44,0.30)' : 'rgba(190,214,202,0.32)');
    pGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = pGrad;
    ctx.beginPath();
    ctx.arc(0, 0, prx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 第三层：细腻错落的微风天光波纹丝缕（严控于花叶入水面 y∈[0.76,0.94] 及实际花叶水平跨度内，外侧留白不画孤立波纹）
  const glintHi: string = dark ? 'rgba(148,188,170,0.13)' : 'rgba(254,251,245,0.68)';
  const glintSoft: string = dark ? 'rgba(126,166,148,0.08)' : 'rgba(250,247,240,0.46)';
  const shadeWave: string = dark ? 'rgba(10,16,14,0.28)' : 'rgba(118,154,136,0.16)';
  const minPx: number = Math.max(16, Math.min(w * 0.45, rippleMinX * w));
  const maxPx: number = Math.min(w - 16, Math.max(w * 0.55, rippleMaxX * w));
  const spanPx: number = Math.max(0, maxPx - minPx);
  const count: number = subtle ? 5 : Math.max(8, Math.round(spanPx / 42));
  for (let i: number = 0; i < count; i++) {
    // 确定性黄金分割散列，保证长短错落如真风拂水而不排成机械队列
    const fx: number = ((i * 0.6180339887) % 1);
    const fy: number = ((i * 0.3819660113 + 0.17) % 1);
    const yMin: number = subtle ? 0.78 : 0.76;
    const ySpan: number = subtle ? 0.15 : 0.18;
    const y: number = (yMin + fy * ySpan) * h;
    const depth: number = (y / h - yMin) / Math.max(0.01, ySpan); // 0 远水 → 1 近水
    const len: number = Math.min(spanPx * 0.45, (20 + ((i * 19) % 24)) * (0.72 + 0.42 * depth));
    if (spanPx <= len + 4) continue;
    const x0: number = minPx + fx * (spanPx - len);
    const arch: number = (i % 2 === 0 ? 1 : -1) * (0.6 + 0.5 * depth);
    const lw: number = 0.65 + 0.55 * depth;
    const isShade: boolean = i % 3 === 2;
    drawWaterRippleFilament(ctx, x0, y, len, arch, lw, isShade ? shadeWave : (i % 2 === 0 ? glintHi : glintSoft));
    // 部分波纹紧伴一丝互补微明暗波，呈现真实水波受光面与背光面
    if (!subtle && i % 4 === 0) {
      drawWaterRippleFilament(ctx, x0 + len * 0.12, y + 1.8, len * 0.72, arch * 0.8, lw * 0.85, shadeWave);
    }
  }
}

/** 绘贴水浮叶下方的清透荷绿水下倒影与贴水边缘细腻水光反光弧。 */
export function drawWaterlineArcs(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  arcs: WaterlineArc[],
  dark: boolean,
): void {
  if (arcs.length === 0) return;
  for (let i: number = 0; i < arcs.length; i++) {
    const a: WaterlineArc = arcs[i];
    const cx: number = a.cx * w;
    const cy: number = a.cy * h;
    const rx: number = a.rx * h * 0.98;
    const ry: number = Math.max(4.5, a.ry * h * 0.62);

    // 1) 清透偏翠青的水下柔影（贴水略深、四围柔和渗进池水）
    ctx.save();
    ctx.translate(cx, cy + 1.5);
    ctx.scale(1, ry / Math.max(1, rx));
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    grad.addColorStop(0, dark ? 'rgba(8,17,14,0.44)' : 'rgba(82,122,102,0.19)');
    grad.addColorStop(0.58, dark ? 'rgba(10,20,16,0.18)' : 'rgba(104,142,122,0.08)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 2) 贴叶下外缘两段细腻柔水光丝（还原浮叶轻压水面的张力天光反光）
    const edgeLight: string = dark ? 'rgba(138,180,160,0.14)' : 'rgba(253,250,244,0.54)';
    const edgeShade: string = dark ? 'rgba(8,15,12,0.28)' : 'rgba(98,136,116,0.14)';
    drawWaterRippleFilament(ctx, cx - rx * 0.68, cy + ry * 0.36, rx * 1.36, 1.3, 0.95, edgeLight);
    drawWaterRippleFilament(ctx, cx - rx * 0.44, cy + ry * 0.64, rx * 0.88, 0.9, 0.75, edgeShade);
  }
}

/**
 * 绘宋画抗锯齿圆柱横向渐变嫩茎（受光青白 → 灰绿中脊 → 苍绿暗侧 + 花底承托柔影 + 没骨柔化入水 + 水下倒影虚影与双翼细波）。
 */
export function drawStemsLayer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  stems: PondStemSlot[],
  dark: boolean,
  detailTone: boolean,
): void {
  if (stems.length === 0) return;
  const cHi: string = dark ? '#5F7B6C' : (detailTone ? '#9AB8A4' : '#A4C0AD');
  const cMid: string = dark ? '#476255' : (detailTone ? '#789883' : '#82A18D');
  const cSh: string = dark ? '#33493E' : (detailTone ? '#5C7B68' : '#678673');
  const cEdge: string = dark ? 'rgba(41,58,50,0.42)' : (detailTone ? 'rgba(100,128,111,0.38)' : 'rgba(116,142,126,0.38)');
  const cTopSh: string = dark ? 'rgba(18,26,22,0.50)' : 'rgba(66,92,78,0.28)';
  const cWaterFade: string = dark ? 'rgba(22,33,29,0.88)' : 'rgba(224,234,227,0.88)';

  for (let sIdx: number = 0; sIdx < stems.length; sIdx++) {
    const s: PondStemSlot = stems[sIdx];
    const xb: number = s.xb * w;
    const yw: number = s.yw * h;
    const xt: number = s.xt * w;
    const yt: number = s.yt * h;
    const cxM: number = (xb + xt) * 0.5 + s.bend * h;
    const cyM: number = (yw + yt) * 0.5;
    const wBot: number = Math.max(1.4, s.widthBottom * h);
    const wTop: number = Math.max(1.1, s.widthTop * h);

    ctx.save();
    ctx.globalAlpha = s.opacity;

    // 1) 入水点真实水下倒影虚影 + 两侧开放式细腻水丝（彻底无粗糙封闭圆圈）
    if (s.ripple) {
      // 1a) 向下垂落 10~14vp 的清透水下倒影虚影（自然摆动并淡入水深）
      const refLen: number = Math.max(9, Math.min(14, wBot * 5.2));
      const refGrad = ctx.createLinearGradient(xb, yw, xb, yw + refLen);
      refGrad.addColorStop(0, dark ? 'rgba(54,84,70,0.34)' : 'rgba(84,122,102,0.24)');
      refGrad.addColorStop(0.55, dark ? 'rgba(42,66,55,0.12)' : 'rgba(100,138,118,0.08)');
      refGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save();
      ctx.strokeStyle = refGrad;
      ctx.lineWidth = Math.max(1.2, wBot * 0.92);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(xb, yw + 0.5);
      ctx.quadraticCurveTo(xb + (s.bend >= 0 ? -1.4 : 1.4), yw + refLen * 0.52, xb, yw + refLen);
      ctx.stroke();
      ctx.restore();

      // 1b) 入水处极柔微晕 + 左右两翼开放断续细水波光丝
      const rxW: number = Math.max(8.0, wBot * 3.6);
      const ryW: number = Math.max(2.2, wBot * 0.85);
      ctx.save();
      ctx.translate(xb, yw + 0.5);
      ctx.scale(1, ryW / rxW);
      const wGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, rxW);
      wGrad.addColorStop(0, dark ? 'rgba(38,62,52,0.32)' : 'rgba(98,136,116,0.20)');
      wGrad.addColorStop(0.55, dark ? 'rgba(32,50,42,0.10)' : 'rgba(114,150,132,0.06)');
      wGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = wGrad;
      ctx.beginPath();
      ctx.arc(0, 0, rxW, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const wingLight: string = dark ? 'rgba(148,188,170,0.16)' : 'rgba(253,250,244,0.58)';
      const wingShade: string = dark ? 'rgba(14,24,20,0.30)' : 'rgba(96,134,114,0.18)';
      const wingSpan: number = Math.max(6.5, wBot * 3.1);
      drawWaterRippleFilament(ctx, xb - wingSpan - 1.5, yw + 0.8, wingSpan, 0.5, 0.72, wingLight);
      drawWaterRippleFilament(ctx, xb + 1.5, yw + 0.8, wingSpan, 0.5, 0.72, wingLight);
      drawWaterRippleFilament(ctx, xb - wingSpan * 0.75, yw + 2.2, wingSpan * 1.5, 0.6, 0.65, wingShade);
    }

    // 2) 圆柱嫩茎主体（横向三段受光渐变 + 极细柔边）
    const steps: number = 22;
    const leftX: number[] = [];
    const leftY: number[] = [];
    const rightX: number[] = [];
    const rightY: number[] = [];
    for (let i: number = 0; i <= steps; i++) {
      const t: number = i / steps;
      const u: number = 1 - t;
      const px: number = u * u * xb + 2 * u * t * cxM + t * t * xt;
      const py: number = u * u * yw + 2 * u * t * cyM + t * t * yt;
      const tx: number = 2 * u * (cxM - xb) + 2 * t * (xt - cxM);
      const ty: number = 2 * u * (cyM - yw) + 2 * t * (yt - cyM);
      const len: number = Math.max(0.0001, Math.sqrt(tx * tx + ty * ty));
      const nx: number = -ty / len;
      const ny: number = tx / len;
      const rHalf: number = 0.5 * (wBot * (1 - t) + wTop * t);
      leftX.push(px + nx * rHalf);
      leftY.push(py + ny * rHalf);
      rightX.push(px - nx * rHalf);
      rightY.push(py - ny * rHalf);
    }

    ctx.beginPath();
    ctx.moveTo(leftX[0], leftY[0]);
    for (let i: number = 1; i <= steps; i++) ctx.lineTo(leftX[i], leftY[i]);
    for (let i: number = steps; i >= 0; i--) ctx.lineTo(rightX[i], rightY[i]);
    ctx.closePath();

    const gx0: number = Math.min(xb, xt) - wBot;
    const gx1: number = Math.max(xb, xt) + wBot;
    const grad = ctx.createLinearGradient(gx0, 0, gx1, 0);
    grad.addColorStop(0, cHi);
    grad.addColorStop(0.48, cMid);
    grad.addColorStop(1, cSh);
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = cEdge;
    ctx.lineWidth = 0.45;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // 3) 顶端花底承托柔暗影 + 底端最后 24% 柔化没入水雾（自然没水零生硬断口）
    const vGrad = ctx.createLinearGradient(0, yt, 0, yw);
    vGrad.addColorStop(0, cTopSh);
    vGrad.addColorStop(0.28, 'rgba(0,0,0,0)');
    vGrad.addColorStop(0.74, 'rgba(0,0,0,0)');
    vGrad.addColorStop(1, cWaterFade);
    ctx.fillStyle = vGrad;
    ctx.fill();

    ctx.restore();
  }
}
