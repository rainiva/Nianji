import { LengthMetricsUnit } from '@kit.ArkUI';
import type { PagodaFigure } from '../../presentation/StatsSections';
import {
  isTowerPart, layerBands, pagodaDrawing, PagodaDrawing, PagodaInk, PagodaInput, PagodaPiece, PAGODA_VIEW_HEIGHT,
  PAGODA_VIEW_WIDTH, SandBand, SandGrain, sandGrains, sandSurface
} from '../../presentation/PagodaShape';
import { goldOpacity, goldTowerPieces, PagodaMotion, pagodaInk, shownFill } from './PagodaMark';
import { PAGODA_CHART_HEIGHT } from '../Theme';

const LAYER_ALPHA: number = 0.2;

/** 资源颜色（0xAARRGGBB）转成 Canvas 认的 rgba，并乘上透明度。 */
function rgba(argb: number, alpha: number): string {
  const a: number = ((argb >>> 24) & 255) / 255 * alpha;
  return `rgba(${(argb >>> 16) & 255},${(argb >>> 8) & 255},${argb & 255},${a.toFixed(3)})`;
}

/**
 * 统计详情页的大莲座塔或沙堆（完整版）：塔有门与相轮，沙按年分层、带沙粒，沙面在当前那层中间微微隆起。
 * 沙粒位置由 taskId 固定，填多少只露出多少。图不随字号放大，读屏只读旁边的文字。
 */
@ComponentV2
export struct PagodaCanvas {
  @Require @Param figure: PagodaFigure;
  @Require @Param seed: string;
  @Param chartHeight: number = PAGODA_CHART_HEIGHT;
  private settings: RenderingContextSettings = new RenderingContextSettings(true);
  private context: CanvasRenderingContext2D = new CanvasRenderingContext2D(this.settings, LengthMetricsUnit.PX);
  private motion: PagodaMotion = new PagodaMotion();
  private ready: boolean = false;
  private grains: SandGrain[] = [];
  private grainKey: string = '';

  aboutToDisappear(): void {
    this.motion.stop();
  }

  /** 统计重读后图形数据变了：正在播的动画照常播完，否则直接重画。 */
  @Monitor('figure')
  onFigure(): void {
    this.draw();
  }

  private pixelHeight(): number {
    return this.getUIContext().vp2px(this.chartHeight);
  }

  private color(ink: PagodaInk, alpha: number): string {
    const context = this.getUIContext().getHostContext();
    if (context === undefined) throw new Error('No host context for pagoda colours');
    return rgba(context.resourceManager.getColorSync(pagodaInk(ink).id), alpha);
  }

  private onInk(alpha: number): string {
    const context = this.getUIContext().getHostContext();
    if (context === undefined) throw new Error('No host context for pagoda colours');
    return rgba(context.resourceManager.getColorSync($r('app.color.on_ink').id), alpha);
  }

  private path(commands: string): Path2D {
    return new Path2D(commands, LengthMetricsUnit.PX);
  }

  private fillPiece(piece: PagodaPiece, alpha: number): void {
    const shape: Path2D = this.path(piece.commands);
    if (piece.seam > 0) {
      this.context.lineJoin = 'round';
      this.context.lineWidth = piece.seam;
      this.context.strokeStyle = this.color('PAPER', alpha);
      this.context.stroke(shape);
      this.context.fillStyle = this.color('PAPER', alpha);
      this.context.fill(shape);
    }
    this.context.fillStyle = this.color(piece.ink, alpha);
    this.context.fill(shape);
  }

  /** 沙粒与填多少无关，只在尺寸或沙堆大小变时重算。 */
  private grainsFor(input: PagodaInput, height: number): SandGrain[] {
    const key: string = `${this.seed}|${input.kind}|${input.kind === 'HEAP' ? input.fill : 1}|${height}`;
    if (key !== this.grainKey) {
      this.grains = sandGrains(this.seed, input, height);
      this.grainKey = key;
    }
    return this.grains;
  }

  /** 沙的纹理：塔里隔年一层半透明纸色，再撒沙粒；都裁在沙面以下、塔身（或沙堆）以内。 */
  private texture(clipCommands: string[], input: PagodaInput, drawing: PagodaDrawing): void {
    this.context.save();
    this.context.clip(this.path(sandSurface(input, drawing.height)));
    const outline: Path2D = this.path(clipCommands.join(' '));
    this.context.clip(outline);
    if (input.kind === 'PAGODA') {
      this.context.fillStyle = this.color('PAPER', LAYER_ALPHA);
      layerBands(this.figure.layers, drawing.height).forEach((band: SandBand): void => {
        this.context.fillRect(0, band.top, drawing.width, band.bottom - band.top);
      });
    }
    this.grainsFor(input, drawing.height).forEach((grain: SandGrain): void => {
      const shape: Path2D = new Path2D();
      shape.moveTo(grain.points[0], grain.points[1]);
      for (let index = 2; index < grain.points.length; index += 2) shape.lineTo(grain.points[index], grain.points[index + 1]);
      shape.closePath();
      this.context.fillStyle = grain.light ? this.color('PAPER', grain.alpha) : this.onInk(grain.alpha);
      this.context.fill(shape);
    });
    this.context.restore();
  }

  private draw(): void {
    if (!this.ready) return;
    const height: number = this.pixelHeight();
    const input: PagodaInput = { kind: this.figure.kind, fill: shownFill(this.figure, this.motion.progress), gold: false };
    const drawing: PagodaDrawing = pagodaDrawing(input, height, true);
    this.context.clearRect(0, 0, drawing.width, drawing.height);
    const door: PagodaPiece[] = [];
    const towerCommands: string[] = [];
    let heapCommands: string = '';
    drawing.pieces.forEach((piece: PagodaPiece): void => {
      if (piece.part === 'DOOR') door.push(piece);
      else this.fillPiece(piece, 1);
      if (isTowerPart(piece.part)) towerCommands.push(piece.commands);
      if (piece.part === 'HEAP') heapCommands = piece.commands;
    });
    if (input.kind === 'PAGODA') {
      // 沙：塔身各片按沙面以下填墨色，圆满的再盖一层金色（转金时渐显），然后上纹理。
      this.context.save();
      this.context.clip(this.path(sandSurface(input, height)));
      towerCommands.forEach((commands: string): void => {
        this.context.fillStyle = this.color('SAND', 1);
        this.context.fill(this.path(commands));
      });
      this.context.restore();
      const gold: number = goldOpacity(this.figure, this.motion.gold);
      if (gold > 0) {
        const full: PagodaInput = { kind: 'PAGODA', fill: 1, gold: true };
        goldTowerPieces(pagodaDrawing(full, height, true).pieces).forEach((piece: PagodaPiece): void => {
          this.fillPiece(piece, gold);
        });
      }
      if (input.fill > 0) this.texture(towerCommands, input, drawing);
    } else if (heapCommands !== '') {
      this.texture([heapCommands], input, drawing);
    }
    door.forEach((piece: PagodaPiece): void => this.fillPiece(piece, 1));
  }

  build() {
    Canvas(this.context)
      .width(this.chartHeight * PAGODA_VIEW_WIDTH / PAGODA_VIEW_HEIGHT).height(this.chartHeight)
      .accessibilityLevel('no')
      .onReady((): void => {
        this.ready = true;
        this.motion.play(this.getUIContext(), this.figure, 0, (): void => this.draw());
      })
  }
}
