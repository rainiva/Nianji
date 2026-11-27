import { AnimatorResult } from '@kit.ArkUI';
import { motionReduced } from '../../infrastructure/Feedback';
import type { PagodaFigure } from '../../presentation/StatsSections';
import {
  isTowerPart, pagodaDrawing, PagodaInk, PagodaInput, PagodaPiece, PAGODA_VIEW_HEIGHT, PAGODA_VIEW_WIDTH, sandPieces
} from '../../presentation/PagodaShape';
import { PAGODA_FILL_MS, PAGODA_GOLD_MS, PAGODA_MARK_HEIGHT } from '../Theme';

/** 莲座塔各片的颜色，只用现有色值（设计规范“莲座塔”）。 */
export function pagodaInk(ink: PagodaInk): Resource {
  if (ink === 'SAGE') return $r('app.color.sage');
  if (ink === 'EMPTY') return $r('app.color.lotus_empty');
  if (ink === 'SAND') return $r('app.color.ink');
  if (ink === 'GOLD') return $r('app.color.gold_fill');
  return $r('app.color.paper');
}

/** 圆满的金色只盖在塔与塔刹上，莲座与背光不变。 */
export function goldTowerPieces(pieces: PagodaPiece[]): PagodaPiece[] {
  return pieces.filter((piece: PagodaPiece): boolean => isTowerPart(piece.part) || piece.part === 'SPIRE'
    || piece.part === 'RING' || piece.part === 'PEARL');
}

/**
 * 进页动画的进度：沙从年初的样子涨到现在（先快后慢），今年圆满的涨满后再转金。
 * 进度只是 0 到 1 的比例，图形数据随统计重读更新时动画照常播完；减少动效或没有变化时直接显示结果。
 */
export class PagodaMotion {
  progress: number = 1;
  gold: number = 1;
  private animator: AnimatorResult | null = null;

  play(context: UIContext, figure: PagodaFigure, delay: number, redraw: () => void): void {
    this.stop();
    const grows: boolean = figure.fill !== figure.startFill;
    const turnsGold: boolean = figure.gold && !figure.startGold;
    if (motionReduced() || (!grows && !turnsGold)) {
      this.progress = 1;
      this.gold = 1;
      redraw();
      return;
    }
    this.progress = 0;
    this.gold = 0;
    redraw();
    const animator: AnimatorResult = context.createAnimator({
      duration: PAGODA_FILL_MS, easing: 'ease-out', delay: delay, fill: 'forwards', direction: 'normal',
      iterations: 1, begin: 0, end: 1,
    });
    animator.onFrame = (value: number): void => {
      this.progress = value;
      redraw();
    };
    animator.onFinish = (): void => {
      this.progress = 1;
      this.animator = null;
      if (!turnsGold) {
        this.gold = 1;
        redraw();
        return;
      }
      const goldAnimator: AnimatorResult = context.createAnimator({
        duration: PAGODA_GOLD_MS, easing: 'ease-in-out', delay: 0, fill: 'forwards', direction: 'normal',
        iterations: 1, begin: 0, end: 1,
      });
      goldAnimator.onFrame = (value: number): void => {
        this.gold = value;
        redraw();
      };
      goldAnimator.onFinish = (): void => {
        this.gold = 1;
        this.animator = null;
        redraw();
      };
      this.animator = goldAnimator;
      goldAnimator.play();
    };
    this.animator = animator;
    animator.play();
  }

  stop(): void {
    if (this.animator !== null) this.animator.cancel();
    this.animator = null;
  }

}

/** 当前画到的沙：年初到现在之间按进度取值。 */
export function shownFill(figure: PagodaFigure, progress: number): number {
  return figure.startFill + (figure.fill - figure.startFill) * progress;
}

/** 金色的不透明度：年初已圆满的一直是金色。 */
export function goldOpacity(figure: PagodaFigure, gold: number): number {
  if (!figure.gold) return 0;
  return figure.startGold ? 1 : gold;
}

/**
 * 一层纯色的片：每片先垫纸色描边切缝，再填本色；视口与像素一比一。
 * ForEach 只在键变化时重画，所以键含形状、颜色与缝宽：否则进页动画只画出第一帧，沙停在年初的样子。
 */
@ComponentV2
struct PagodaLayer {
  @Require @Param pieces: PagodaPiece[];
  @Require @Param markHeight: number;
  @Require @Param pixelHeight: number;
  @Param seamColor: ResourceColor = $r('app.color.paper');

  private pixelWidth(): number {
    return this.pixelHeight * PAGODA_VIEW_WIDTH / PAGODA_VIEW_HEIGHT;
  }

  private fillOf(ink: PagodaInk): ResourceColor {
    return ink === 'PAPER' ? this.seamColor : pagodaInk(ink);
  }

  build() {
    Shape() {
      ForEach(this.pieces, (piece: PagodaPiece, index: number): void => {
        Path().commands(piece.commands).width(`${this.pixelWidth()}px`).height(`${this.pixelHeight}px`)
          .fill(this.seamColor).stroke(this.seamColor).strokeWidth(`${piece.seam}px`)
          .strokeLineJoin(LineJoinStyle.Round)
        Path().commands(piece.commands).width(`${this.pixelWidth()}px`).height(`${this.pixelHeight}px`)
          .fill(this.fillOf(piece.ink)).stroke(Color.Transparent)
      }, (piece: PagodaPiece, index: number): string => `${index}-${piece.part}-${piece.ink}-${piece.seam}-${piece.commands}`)
    }
    .viewPort({ x: '0px', y: '0px', width: `${this.pixelWidth()}px`, height: `${this.pixelHeight}px` })
    .width(this.markHeight * PAGODA_VIEW_WIDTH / PAGODA_VIEW_HEIGHT).height(this.markHeight)
  }
}

/**
 * 统计列表行尾的小莲座塔或沙堆（简化版：不画门、相轮、沙粒与年层，纯色）。图不随字号放大。
 * 三层 Shape 叠放：莲座、背光与空塔（或沙堆）；沙；金色塔。Shape 内不用 if，各 Path 写明尺寸（技术设计“矢量图形”）。
 */
@ComponentV2
export struct PagodaMark {
  @Require @Param figure: PagodaFigure;
  @Param markHeight: number = PAGODA_MARK_HEIGHT;
  @Param play: number = 0;
  @Param delay: number = 0;
  @Param seamColor: ResourceColor = $r('app.color.paper');
  @Local progress: number = 1;
  @Local gold: number = 1;
  private motion: PagodaMotion = new PagodaMotion();

  aboutToAppear(): void {
    this.start();
  }

  aboutToDisappear(): void {
    this.motion.stop();
  }

  @Monitor('play')
  onPlay(): void {
    this.start();
  }

  private start(): void {
    this.motion.play(this.getUIContext(), this.figure, this.delay, (): void => {
      this.progress = this.motion.progress;
      this.gold = this.motion.gold;
    });
  }

  private pixelHeight(): number {
    return this.getUIContext().vp2px(this.markHeight);
  }

  private input(): PagodaInput {
    const input: PagodaInput = { kind: this.figure.kind, fill: shownFill(this.figure, this.progress), gold: false };
    return input;
  }

  @Computed
  get basePieces(): PagodaPiece[] {
    return pagodaDrawing(this.input(), this.pixelHeight(), false).pieces;
  }

  @Computed
  get sand(): PagodaPiece[] {
    return sandPieces(this.input(), this.pixelHeight());
  }

  @Computed
  get goldPieces(): PagodaPiece[] {
    if (this.figure.kind !== 'PAGODA') return [];
    const input: PagodaInput = { kind: 'PAGODA', fill: 1, gold: true };
    return goldTowerPieces(pagodaDrawing(input, this.pixelHeight(), false).pieces);
  }

  build() {
    Stack() {
      PagodaLayer({ pieces: this.basePieces, markHeight: this.markHeight, pixelHeight: this.pixelHeight(), seamColor: this.seamColor })
      PagodaLayer({ pieces: this.sand, markHeight: this.markHeight, pixelHeight: this.pixelHeight(), seamColor: this.seamColor })
      PagodaLayer({ pieces: this.goldPieces, markHeight: this.markHeight, pixelHeight: this.pixelHeight(), seamColor: this.seamColor })
        .opacity(goldOpacity(this.figure, this.gold))
    }
    .width(this.markHeight * PAGODA_VIEW_WIDTH / PAGODA_VIEW_HEIGHT).height(this.markHeight)
    .accessibilityLevel('no')
  }
}
