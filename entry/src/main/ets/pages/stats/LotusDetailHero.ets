/**
 * 统计详情页顶部单朵大莲组件（方案 1 · 宋画花叶分离 · 亭亭一枝）：
 * 主角莲花由独立圆柱嫩茎深扎花托挺水而出，按 taskId 确定性匹配 4 套不同宋画配叶小品构图（一课一景稳定不跳）；
 * 浅色配叶采用方案 2 碧青绿、深色沿用 A 档夜墨苍青。整幅为纯装饰画（accessibilityLevel('no')），读屏只读下方文字。
 */
import { Configuration } from '@kit.AbilityKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import type { LotusStage } from '../../domain/LotusPond';
import { motionReduced } from '../../infrastructure/Feedback';
import {
  buildDetailHeroScene, DetailHeroScene, leafAspectRatio, lotusBaseOffsetRatio, PondLeafSlot, PondStemSlot, WaterlineArc
} from '../../presentation/PondLayout';
import { POND_BLOOM_MS, POND_DETAIL_HEIGHT } from '../Theme';
import {
  detailLeafMedia, drawPondWaterBackdrop, drawStemsLayer, drawWaterlineArcs, isDarkAppearance, lotusStageMedia
} from './LotusMedia';

@ComponentV2
struct DetailCanvasLayer {
  @Require @Param layerWidth: number;
  @Require @Param layerHeight: number;
  @Param water: boolean = false;
  @Param stems: PondStemSlot[] = [];
  @Param waterlines: WaterlineArc[] = [];
  @Param themeTick: number = 0;
  @Param sceneKey: string = '';
  private settings: RenderingContextSettings = new RenderingContextSettings(true);
  private ctx: CanvasRenderingContext2D = new CanvasRenderingContext2D(this.settings);
  private ready: boolean = false;

  @Monitor('layerWidth', 'layerHeight', 'stems', 'waterlines', 'themeTick', 'sceneKey')
  onRedraw(): void {
    this.draw();
  }

  private draw(): void {
    if (!this.ready) return;
    const w: number = this.ctx.width;
    const h: number = this.ctx.height;
    if (w <= 0 || h <= 0) return;
    const dark: boolean = isDarkAppearance(this.getUIContext());
    if (this.water) {
      drawPondWaterBackdrop(this.ctx, w, h, dark, true);
    } else {
      this.ctx.clearRect(0, 0, w, h);
    }
    if (this.waterlines.length > 0) {
      drawWaterlineArcs(this.ctx, w, h, this.waterlines, dark);
    }
    if (this.stems.length > 0) {
      drawStemsLayer(this.ctx, w, h, this.stems, dark, true);
    }
  }

  build() {
    Canvas(this.ctx)
      .width(this.layerWidth)
      .height(this.layerHeight)
      .hitTestBehavior(HitTestMode.None)
      .accessibilityLevel('no')
      .onReady((): void => {
        this.ready = true;
        this.draw();
      })
      .onAreaChange((): void => {
        this.draw();
      })
  }
}

@ComponentV2
export struct LotusDetailHero {
  @Require @Param stage: LotusStage;
  @Param seed: string = '';
  @Param subProgress: number = 1;
  @Param totalGrowth: number = 1;
  @Param heroHeight: number = POND_DETAIL_HEIGHT;
  @Local heroWidth: number = 350;
  @Local themeTick: number = 0;
  @Local bloomOpacity: number = 1;
  @Local bloomScale: number = 1;
  private environmentId: number | null = null;
  private colorMode: number | null = null;

  @Computed
  get scene(): DetailHeroScene {
    return buildDetailHeroScene(this.stage, this.seed, this.subProgress, this.totalGrowth);
  }

  @Computed
  get sceneKey(): string {
    return `${this.stage}|${this.scene.variant}|${Math.round(this.subProgress * 100)}|${Math.round(this.totalGrowth * 100)}|${this.heroWidth}`;
  }

  aboutToAppear(): void {
    const host = this.getUIContext().getHostContext();
    if (host !== undefined) {
      this.environmentId = host.getApplicationContext().on('environment', {
        onConfigurationUpdated: (config: Configuration): void => {
          if (config.colorMode === undefined || config.colorMode === this.colorMode) return;
          this.colorMode = config.colorMode;
          this.themeTick++;
        },
        onMemoryLevel: (): void => {}
      });
    }
    if (!motionReduced()) {
      this.bloomOpacity = 0.28;
      this.bloomScale = 0.95;
      this.getUIContext().animateTo({
        duration: POND_BLOOM_MS,
        curve: Curve.EaseOut,
      }, (): void => {
        this.bloomOpacity = 1;
        this.bloomScale = 1;
      });
    }
  }

  aboutToDisappear(): void {
    const host = this.getUIContext().getHostContext();
    if (this.environmentId !== null && host !== undefined) {
      host.getApplicationContext().off('environment', this.environmentId)
        .catch((error: Error): void => {
          hilog.error(0x0000, 'Nianji', 'detail hero theme listener cleanup failed: %{public}s', error.message);
        });
    }
    this.environmentId = null;
  }

  private leafW(leaf: PondLeafSlot): number {
    return leaf.widthFactor * this.heroHeight;
  }

  private leafH(leaf: PondLeafSlot): number {
    return this.leafW(leaf) * leafAspectRatio(leaf.leaf);
  }

  private flowerSz(): number {
    return this.scene.flower.sizeFactor * this.heroHeight;
  }

  build() {
    Stack({ alignContent: Alignment.TopStart }) {
      // 1) 轻淡宣纸雾水晕 + 后排立叶独立细茎
      DetailCanvasLayer({
        layerWidth: this.heroWidth,
        layerHeight: this.heroHeight,
        water: true,
        stems: this.scene.leafStems,
        themeTick: this.themeTick,
        sceneKey: this.sceneKey,
      })

      // 2) 后排立体碧青配叶（4 套不同构图按 taskId 确定性匹配）
      ForEach(this.scene.backLeaves, (leaf: PondLeafSlot): void => {
        Image(detailLeafMedia(leaf.leaf))
          .width(this.leafW(leaf))
          .height(this.leafH(leaf))
          .objectFit(ImageFit.Contain)
          .scale({ x: leaf.flip ? -1 : 1, y: 1 })
          .position({
            x: leaf.cx * this.heroWidth - this.leafW(leaf) * 0.5,
            y: leaf.cy * this.heroHeight - this.leafH(leaf) * 0.5,
          })
          .hitTestBehavior(HitTestMode.None)
          .accessibilityLevel('no')
      }, (leaf: PondLeafSlot): string => `${leaf.key}-${leaf.leaf}-${Math.round(leaf.cx * 1000)}-${Math.round(leaf.cy * 1000)}-${Math.round(leaf.widthFactor * 1000)}`)

      // 3) 主角莲花独立花茎（深扎花托）+ 贴水柔水纹 + 居中大莲
      DetailCanvasLayer({
        layerWidth: this.heroWidth,
        layerHeight: this.heroHeight,
        stems: [this.scene.flowerStem],
        waterlines: this.scene.waterlines,
        themeTick: this.themeTick,
        sceneKey: this.sceneKey,
      })
      Image(lotusStageMedia(this.stage))
        .width(this.flowerSz())
        .height(this.flowerSz())
        .objectFit(ImageFit.Contain)
        .position({
          x: this.scene.flower.cx * this.heroWidth - this.flowerSz() * 0.5,
          y: this.scene.flower.baseY * this.heroHeight - this.flowerSz() * lotusBaseOffsetRatio(this.stage),
        })
        .hitTestBehavior(HitTestMode.None)
        .accessibilityLevel('no')

      // 4) 前排点睛嫩叶短茎 + 前排贴水浮叶与嫩叶（轻掩花茎入水处）
      if (this.scene.frontLeafStems.length > 0) {
        DetailCanvasLayer({
          layerWidth: this.heroWidth,
          layerHeight: this.heroHeight,
          stems: this.scene.frontLeafStems,
          themeTick: this.themeTick,
          sceneKey: this.sceneKey,
        })
      }
      ForEach(this.scene.frontLeaves, (leaf: PondLeafSlot): void => {
        Image(detailLeafMedia(leaf.leaf))
          .width(this.leafW(leaf))
          .height(this.leafH(leaf))
          .objectFit(ImageFit.Contain)
          .scale({ x: leaf.flip ? -1 : 1, y: 1 })
          .position({
            x: leaf.cx * this.heroWidth - this.leafW(leaf) * 0.5,
            y: leaf.cy * this.heroHeight - this.leafH(leaf) * 0.5,
          })
          .hitTestBehavior(HitTestMode.None)
          .accessibilityLevel('no')
      }, (leaf: PondLeafSlot): string => `${leaf.key}-${leaf.leaf}-${Math.round(leaf.cx * 1000)}-${Math.round(leaf.cy * 1000)}-${Math.round(leaf.widthFactor * 1000)}`)
    }
    .width('100%')
    .height(this.heroHeight)
    .opacity(this.bloomOpacity)
    .scale({ x: this.bloomScale, y: this.bloomScale })
    .accessibilityLevel('no')
    .onAreaChange((oldArea: Area, newArea: Area): void => {
      const next: number = Math.max(260, Math.round(Number(newArea.width)));
      if (next !== this.heroWidth) this.heroWidth = next;
    })
  }
}
