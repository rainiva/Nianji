/**
 * 可复用分层动态宋画莲池组件（路线 B 亭亭净植）：
 * - 主页顶部「一池修习」（interactive=false）：展示前 6 项活跃日课与远景归档小莲，无缝融入宣纸，整体可点进画卷；
 * - 整屏「莲池画卷」（interactive=true）：容纳全部活跃与远景归档小莲，点花时花周缓出没骨玉光柔晕、花冠微提并浮出底部小笺。
 * 装饰层全部设 accessibilityLevel('no')；画卷交互热区为每朵花与远景归档提供清晰读屏标签。
 */
import { Configuration } from '@kit.AbilityKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import type { LotusStage } from '../../domain/LotusPond';
import { motionReduced } from '../../infrastructure/Feedback';
import {
  buildPondScene, leafAspectRatio, lotusBaseOffsetRatio, PondFarSlot, PondFlowerInput, PondFlowerSlot, PondLeafSlot,
  PondScene, PondStemSlot, WaterlineArc
} from '../../presentation/PondLayout';
import type { PondLotusItem } from '../../presentation/StatsSections';
import { POND_BLOOM_MS, POND_HOME_HEIGHT } from '../Theme';
import {
  drawPondWaterBackdrop, drawStemsLayer, drawWaterlineArcs, isDarkAppearance, lotusStageMedia, pondLeafMedia
} from './LotusMedia';

/** 单独一层 Canvas（用于水晕、某排嫩茎或贴水柔纹，保证严格穿插在对应花叶 Z 轴层级之间）。 */
@ComponentV2
struct PondCanvasLayer {
  @Require @Param layerWidth: number;
  @Require @Param layerHeight: number;
  @Param water: boolean = false;
  @Param rippleMinX: number = 0.14;
  @Param rippleMaxX: number = 0.86;
  @Param stems: PondStemSlot[] = [];
  @Param waterlines: WaterlineArc[] = [];
  @Param themeTick: number = 0;
  @Param sceneKey: string = '';
  private settings: RenderingContextSettings = new RenderingContextSettings(true);
  private ctx: CanvasRenderingContext2D = new CanvasRenderingContext2D(this.settings);
  private ready: boolean = false;

  @Monitor('layerWidth', 'layerHeight', 'rippleMinX', 'rippleMaxX', 'stems', 'waterlines', 'themeTick', 'sceneKey')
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
      drawPondWaterBackdrop(this.ctx, w, h, dark, false, this.rippleMinX, this.rippleMaxX);
    } else {
      this.ctx.clearRect(0, 0, w, h);
    }
    if (this.waterlines.length > 0) {
      drawWaterlineArcs(this.ctx, w, h, this.waterlines, dark);
    }
    if (this.stems.length > 0) {
      drawStemsLayer(this.ctx, w, h, this.stems, dark, false);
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

/** 画卷选中花朵时围绕花冠的宋画没骨柔光晕（方案 A：无硬边无虚线，平滑淡入不跳动）。 */
@ComponentV2
struct SelectedLotusGlow {
  @Require @Param sizeVp: number;
  @Param gold: boolean = false;
  @Param themeTick: number = 0;
  private settings: RenderingContextSettings = new RenderingContextSettings(true);
  private ctx: CanvasRenderingContext2D = new CanvasRenderingContext2D(this.settings);
  private ready: boolean = false;

  @Monitor('sizeVp', 'gold', 'themeTick')
  onRedraw(): void {
    this.draw();
  }

  private draw(): void {
    if (!this.ready) return;
    const w: number = this.ctx.width;
    const h: number = this.ctx.height;
    if (w <= 0 || h <= 0) return;
    const dark: boolean = isDarkAppearance(this.getUIContext());
    this.ctx.clearRect(0, 0, w, h);
    this.ctx.save();
    const cx: number = w * 0.5;
    const cy: number = h * 0.52;
    const r: number = Math.min(w, h) * 0.5;
    const grad = this.ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
    if (dark) {
      if (this.gold) {
        grad.addColorStop(0, 'rgba(222,188,120,0.34)');
        grad.addColorStop(0.46, 'rgba(198,164,98,0.14)');
        grad.addColorStop(1, 'rgba(198,164,98,0)');
      } else {
        grad.addColorStop(0, 'rgba(154,206,182,0.32)');
        grad.addColorStop(0.46, 'rgba(128,178,156,0.12)');
        grad.addColorStop(1, 'rgba(128,178,156,0)');
      }
    } else {
      if (this.gold) {
        grad.addColorStop(0, 'rgba(196,154,82,0.36)');
        grad.addColorStop(0.46, 'rgba(208,170,104,0.16)');
        grad.addColorStop(1, 'rgba(208,170,104,0)');
      } else {
        grad.addColorStop(0, 'rgba(98,144,120,0.34)');
        grad.addColorStop(0.46, 'rgba(128,168,146,0.15)');
        grad.addColorStop(1, 'rgba(128,168,146,0)');
      }
    }
    this.ctx.fillStyle = grad;
    this.ctx.beginPath();
    this.ctx.arc(cx, cy, r, 0, Math.PI * 2);
    this.ctx.fill();
    this.ctx.restore();
  }

  build() {
    Canvas(this.ctx)
      .width(this.sizeVp)
      .height(this.sizeVp)
      .hitTestBehavior(HitTestMode.None)
      .accessibilityLevel('no')
      .onReady((): void => {
        this.ready = true;
        this.draw();
      })
  }
}

@ComponentV2
export struct LotusPondCanvas {
  @Require @Param items: PondLotusItem[];
  @Param archivedStages: LotusStage[] = [];
  @Param pondHeight: number = POND_HOME_HEIGHT;
  @Param viewportWidth: number = 390;
  @Param scrollable: boolean = false;
  @Param interactive: boolean = false;
  @Param selectedTaskId: string = '';
  @Param farSelected: boolean = false;
  @Param play: number = 0;
  @Event onSelectTask: (taskId: string) => void = (): void => {};
  @Event onSelectFar: () => void = (): void => {};
  @Event onTapWater: () => void = (): void => {};
  @Local themeTick: number = 0;
  @Local bloomOpacity: number = 1;
  @Local bloomScale: number = 1;
  private environmentId: number | null = null;
  private colorMode: number | null = null;
  private lastPlayed: number = -1;

  @Computed
  get scene(): PondScene {
    const inputs: PondFlowerInput[] = this.items.map((item: PondLotusItem): PondFlowerInput => ({
      taskId: item.taskId,
      stage: item.stage,
      subProgress: item.subProgress,
      totalGrowth: item.totalGrowth,
    }));
    return buildPondScene(inputs, this.archivedStages, this.viewportWidth, this.scrollable, this.pondHeight);
  }

  @Computed
  get sceneKey(): string {
    const activePart: string = this.items
      .map((i: PondLotusItem): string => `${i.taskId}:${i.stage}:${Math.round(i.subProgress * 100)}:${Math.round(i.totalGrowth * 100)}`)
      .join(',');
    const farPart: string = this.archivedStages.join(',');
    return `${this.scene.sceneWidthVp}|${this.pondHeight}|${activePart}|${farPart}`;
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
    this.triggerBloom();
  }

  aboutToDisappear(): void {
    const host = this.getUIContext().getHostContext();
    if (this.environmentId !== null && host !== undefined) {
      host.getApplicationContext().off('environment', this.environmentId)
        .catch((error: Error): void => {
          hilog.error(0x0000, 'Nianji', 'pond theme listener cleanup failed: %{public}s', error.message);
        });
    }
    this.environmentId = null;
  }

  @Monitor('play')
  onPlayChanged(): void {
    this.triggerBloom();
  }

  private triggerBloom(): void {
    if (this.play === this.lastPlayed) return;
    this.lastPlayed = this.play;
    if (motionReduced()) {
      this.bloomOpacity = 1;
      this.bloomScale = 1;
      return;
    }
    this.bloomOpacity = 0.28;
    this.bloomScale = 0.96;
    this.getUIContext().animateTo({
      duration: POND_BLOOM_MS,
      curve: Curve.EaseOut,
    }, (): void => {
      this.bloomOpacity = 1;
      this.bloomScale = 1;
    });
  }

  private leafWidth(leaf: PondLeafSlot): number {
    return leaf.widthFactor * this.pondHeight;
  }

  private leafHeight(leaf: PondLeafSlot): number {
    return this.leafWidth(leaf) * leafAspectRatio(leaf.leaf);
  }

  private flowerSize(flower: PondFlowerSlot): number {
    return flower.sizeFactor * this.pondHeight;
  }

  private taskLabel(taskId: string): string {
    const found: PondLotusItem | undefined = this.items.find((it: PondLotusItem): boolean => it.taskId === taskId);
    if (found === undefined) return '';
    return `${found.name}，${found.value}，${found.note}`;
  }

  private hasAnySelection(): boolean {
    return this.interactive && (this.selectedTaskId !== '' || this.farSelected);
  }

  private selectionAnim(): AnimateParam | undefined {
    return motionReduced() ? undefined : { duration: 220, curve: Curve.EaseOut };
  }

  private flowerLiftY(selected: boolean): number {
    return selected && !motionReduced() ? -3.5 : 0;
  }

  private flowerHighlightScale(selected: boolean): number {
    return selected && !motionReduced() ? 1.045 : 1;
  }

  private rippleBounds(): number[] {
    const xs: number[] = [];
    for (let i: number = 0; i < this.scene.midFlowers.length; i++) xs.push(this.scene.midFlowers[i].cx);
    for (let i: number = 0; i < this.scene.frontFlowers.length; i++) xs.push(this.scene.frontFlowers[i].cx);
    for (let i: number = 0; i < this.scene.backLeaves.length; i++) xs.push(this.scene.backLeaves[i].cx);
    for (let i: number = 0; i < this.scene.frontLeaves.length; i++) xs.push(this.scene.frontLeaves[i].cx);
    if (xs.length === 0) return [0.22, 0.78];
    const minX: number = Math.max(0.08, Math.min(...xs));
    const maxX: number = Math.min(0.92, Math.max(...xs));
    return minX < maxX ? [minX, maxX] : [Math.max(0.14, minX - 0.12), Math.min(0.86, maxX + 0.12)];
  }

  build() {
    Stack({ alignContent: Alignment.TopStart }) {
      // 1) 无缝宣纸雾水底池与淡涟漪（波纹严控在花叶集群水平跨度与入水面内，外侧空白不画孤立波纹）
      PondCanvasLayer({
        layerWidth: this.scene.sceneWidthVp,
        layerHeight: this.pondHeight,
        water: true,
        rippleMinX: this.rippleBounds()[0],
        rippleMaxX: this.rippleBounds()[1],
        themeTick: this.themeTick,
        sceneKey: this.sceneKey,
      })

      // 2) 远景归档小莲（淡雾静泊，1～3 朵；选中态不放进 ForEach key 避免闪烁重建）
      ForEach(this.scene.farLotuses, (far: PondFarSlot): void => {
        Stack() {
          if (this.interactive) {
            SelectedLotusGlow({
              sizeVp: Math.max(54, far.sizeFactor * this.pondHeight * 1.45),
              gold: far.stage === 6,
              themeTick: this.themeTick,
            })
              .position({
                x: far.cx * this.scene.sceneWidthVp - Math.max(54, far.sizeFactor * this.pondHeight * 1.45) * 0.5,
                y: far.cy * this.pondHeight - Math.max(54, far.sizeFactor * this.pondHeight * 1.45) * 0.60,
              })
              .opacity(this.farSelected ? 1 : 0)
              .scale({ x: this.farSelected ? 1 : 0.84, y: this.farSelected ? 1 : 0.84 })
              .animation(this.selectionAnim())
          }
          Image(pondLeafMedia(far.leaf))
            .width(far.sizeFactor * this.pondHeight * 0.92)
            .height(far.sizeFactor * this.pondHeight * 0.92 * leafAspectRatio(far.leaf))
            .objectFit(ImageFit.Contain)
            .scale({ x: far.leafFlip ? -1 : 1, y: 1 })
            .opacity(0.50)
            .position({
              x: far.cx * this.scene.sceneWidthVp - far.sizeFactor * this.pondHeight * 0.46,
              y: far.cy * this.pondHeight - far.sizeFactor * this.pondHeight * 0.46 * leafAspectRatio(far.leaf) + 4,
            })
            .hitTestBehavior(HitTestMode.None)
            .accessibilityLevel('no')
          Image(lotusStageMedia(far.stage))
            .width(far.sizeFactor * this.pondHeight)
            .height(far.sizeFactor * this.pondHeight)
            .objectFit(ImageFit.Contain)
            .opacity(this.hasAnySelection() && !this.farSelected ? 0.62 : 0.78)
            .translate({ y: this.farSelected && !motionReduced() ? -2 : 0 })
            .animation(this.selectionAnim())
            .position({
              x: far.cx * this.scene.sceneWidthVp - far.sizeFactor * this.pondHeight * 0.5,
              y: far.cy * this.pondHeight - far.sizeFactor * this.pondHeight * 0.77,
            })
            .hitTestBehavior(HitTestMode.None)
            .accessibilityLevel('no')
        }
        .width(this.scene.sceneWidthVp)
        .height(this.pondHeight)
        .hitTestBehavior(HitTestMode.None)
        .accessibilityLevel('no')
      }, (far: PondFarSlot): string => `${far.key}-${far.stage}-${Math.round(far.cx * 1000)}-${Math.round(far.cy * 1000)}`)

      // 3) 后排立叶独立嫩茎
      PondCanvasLayer({
        layerWidth: this.scene.sceneWidthVp,
        layerHeight: this.pondHeight,
        stems: this.scene.backLeafStems,
        themeTick: this.themeTick,
        sceneKey: this.sceneKey,
      })

      // 4) 后排立体荷叶（保持 100% 实心清润，不降透明度防发雾发白）
      ForEach(this.scene.backLeaves, (leaf: PondLeafSlot): void => {
        Image(pondLeafMedia(leaf.leaf))
          .width(this.leafWidth(leaf))
          .height(this.leafHeight(leaf))
          .objectFit(ImageFit.Contain)
          .scale({ x: leaf.flip ? -1 : 1, y: 1 })
          .opacity(leaf.opacity)
          .position({
            x: leaf.cx * this.scene.sceneWidthVp - this.leafWidth(leaf) * 0.5,
            y: leaf.cy * this.pondHeight - this.leafHeight(leaf) * 0.5,
          })
          .hitTestBehavior(HitTestMode.None)
          .accessibilityLevel('no')
      }, (leaf: PondLeafSlot): string => `${leaf.key}-${leaf.leaf}-${Math.round(leaf.cx * 1000)}-${Math.round(leaf.cy * 1000)}-${Math.round(leaf.widthFactor * 1000)}`)

      // 5) 中排花茎 + 中排花冠（槽位坐标纳入 key 防新增重排滞后；选中态不入 key 保持点选零闪烁）
      PondCanvasLayer({
        layerWidth: this.scene.sceneWidthVp,
        layerHeight: this.pondHeight,
        stems: this.scene.midStems,
        themeTick: this.themeTick,
        sceneKey: this.sceneKey,
      })
      ForEach(this.scene.midFlowers, (flower: PondFlowerSlot): void => {
        Stack() {
          if (this.interactive) {
            SelectedLotusGlow({
              sizeVp: this.flowerSize(flower) * 1.18,
              gold: flower.stage === 6,
              themeTick: this.themeTick,
            })
              .position({
                x: flower.cx * this.scene.sceneWidthVp - this.flowerSize(flower) * 0.59,
                y: flower.baseY * this.pondHeight - this.flowerSize(flower) * lotusBaseOffsetRatio(flower.stage)
                  - this.flowerSize(flower) * 0.04,
              })
              .opacity(this.selectedTaskId === flower.taskId ? 1 : 0)
              .scale({
                x: this.selectedTaskId === flower.taskId ? 1 : 0.84,
                y: this.selectedTaskId === flower.taskId ? 1 : 0.84,
              })
              .animation(this.selectionAnim())
          }
          Image(lotusStageMedia(flower.stage))
            .width(this.flowerSize(flower))
            .height(this.flowerSize(flower))
            .objectFit(ImageFit.Contain)
            .translate({ y: this.flowerLiftY(this.interactive && this.selectedTaskId === flower.taskId) })
            .scale({
              x: this.flowerHighlightScale(this.interactive && this.selectedTaskId === flower.taskId),
              y: this.flowerHighlightScale(this.interactive && this.selectedTaskId === flower.taskId),
            })
            .opacity(this.hasAnySelection() && this.selectedTaskId !== flower.taskId ? 0.84 : 1)
            .animation(this.selectionAnim())
            .position({
              x: flower.cx * this.scene.sceneWidthVp - this.flowerSize(flower) * 0.5,
              y: flower.baseY * this.pondHeight - this.flowerSize(flower) * lotusBaseOffsetRatio(flower.stage),
            })
            .hitTestBehavior(HitTestMode.None)
            .accessibilityLevel('no')
        }
        .width(this.scene.sceneWidthVp)
        .height(this.pondHeight)
        .hitTestBehavior(HitTestMode.None)
        .accessibilityLevel('no')
      }, (flower: PondFlowerSlot): string => `${flower.key}-${flower.stage}-${Math.round(flower.cx * 1000)}-${Math.round(flower.baseY * 1000)}-${Math.round(flower.sizeFactor * 1000)}`)

      // 6) 前排贴水浮叶柔水纹弧（位于贴水浮叶下方，仅从波浪底缘外侧轻柔荡出）
      PondCanvasLayer({
        layerWidth: this.scene.sceneWidthVp,
        layerHeight: this.pondHeight,
        waterlines: this.scene.waterlines,
        themeTick: this.themeTick,
        sceneKey: this.sceneKey,
      })

      // 7) 中前排贴水主叶（轻掩中排花茎入水根部）
      ForEach(this.scene.midFrontLeaves, (leaf: PondLeafSlot): void => {
        Image(pondLeafMedia(leaf.leaf))
          .width(this.leafWidth(leaf))
          .height(this.leafHeight(leaf))
          .objectFit(ImageFit.Contain)
          .scale({ x: leaf.flip ? -1 : 1, y: 1 })
          .opacity(leaf.opacity)
          .position({
            x: leaf.cx * this.scene.sceneWidthVp - this.leafWidth(leaf) * 0.5,
            y: leaf.cy * this.pondHeight - this.leafHeight(leaf) * 0.5,
          })
          .hitTestBehavior(HitTestMode.None)
          .accessibilityLevel('no')
      }, (leaf: PondLeafSlot): string => `${leaf.key}-${leaf.leaf}-${Math.round(leaf.cx * 1000)}-${Math.round(leaf.cy * 1000)}-${Math.round(leaf.widthFactor * 1000)}`)

      // 8) 前排花茎 + 前排花冠
      PondCanvasLayer({
        layerWidth: this.scene.sceneWidthVp,
        layerHeight: this.pondHeight,
        stems: this.scene.frontStems,
        themeTick: this.themeTick,
        sceneKey: this.sceneKey,
      })
      ForEach(this.scene.frontFlowers, (flower: PondFlowerSlot): void => {
        Stack() {
          if (this.interactive) {
            SelectedLotusGlow({
              sizeVp: this.flowerSize(flower) * 1.18,
              gold: flower.stage === 6,
              themeTick: this.themeTick,
            })
              .position({
                x: flower.cx * this.scene.sceneWidthVp - this.flowerSize(flower) * 0.59,
                y: flower.baseY * this.pondHeight - this.flowerSize(flower) * lotusBaseOffsetRatio(flower.stage)
                  - this.flowerSize(flower) * 0.04,
              })
              .opacity(this.selectedTaskId === flower.taskId ? 1 : 0)
              .scale({
                x: this.selectedTaskId === flower.taskId ? 1 : 0.84,
                y: this.selectedTaskId === flower.taskId ? 1 : 0.84,
              })
              .animation(this.selectionAnim())
          }
          Image(lotusStageMedia(flower.stage))
            .width(this.flowerSize(flower))
            .height(this.flowerSize(flower))
            .objectFit(ImageFit.Contain)
            .translate({ y: this.flowerLiftY(this.interactive && this.selectedTaskId === flower.taskId) })
            .scale({
              x: this.flowerHighlightScale(this.interactive && this.selectedTaskId === flower.taskId),
              y: this.flowerHighlightScale(this.interactive && this.selectedTaskId === flower.taskId),
            })
            .opacity(this.hasAnySelection() && this.selectedTaskId !== flower.taskId ? 0.84 : 1)
            .animation(this.selectionAnim())
            .position({
              x: flower.cx * this.scene.sceneWidthVp - this.flowerSize(flower) * 0.5,
              y: flower.baseY * this.pondHeight - this.flowerSize(flower) * lotusBaseOffsetRatio(flower.stage),
            })
            .hitTestBehavior(HitTestMode.None)
            .accessibilityLevel('no')
        }
        .width(this.scene.sceneWidthVp)
        .height(this.pondHeight)
        .hitTestBehavior(HitTestMode.None)
        .accessibilityLevel('no')
      }, (flower: PondFlowerSlot): string => `${flower.key}-${flower.stage}-${Math.round(flower.cx * 1000)}-${Math.round(flower.baseY * 1000)}-${Math.round(flower.sizeFactor * 1000)}`)

      // 9) 前排点睛半卷嫩叶独立短茎 + 前排贴水浮叶与半卷嫩叶
      PondCanvasLayer({
        layerWidth: this.scene.sceneWidthVp,
        layerHeight: this.pondHeight,
        stems: this.scene.frontLeafStems,
        themeTick: this.themeTick,
        sceneKey: this.sceneKey,
      })
      ForEach(this.scene.frontLeaves, (leaf: PondLeafSlot): void => {
        Image(pondLeafMedia(leaf.leaf))
          .width(this.leafWidth(leaf))
          .height(this.leafHeight(leaf))
          .objectFit(ImageFit.Contain)
          .scale({ x: leaf.flip ? -1 : 1, y: 1 })
          .opacity(leaf.opacity)
          .position({
            x: leaf.cx * this.scene.sceneWidthVp - this.leafWidth(leaf) * 0.5,
            y: leaf.cy * this.pondHeight - this.leafHeight(leaf) * 0.5,
          })
          .hitTestBehavior(HitTestMode.None)
          .accessibilityLevel('no')
      }, (leaf: PondLeafSlot): string => `${leaf.key}-${leaf.leaf}-${Math.round(leaf.cx * 1000)}-${Math.round(leaf.cy * 1000)}-${Math.round(leaf.widthFactor * 1000)}`)

      // 10) 画卷模式交互点击层（顶层清晰热区 >= 48vp；点空白水面收起小笺）
      if (this.interactive) {
        Stack({ alignContent: Alignment.TopStart }) {
          // 空白水面兜底点击区
          Column()
            .width(this.scene.sceneWidthVp)
            .height(this.pondHeight)
            .onClick((): void => this.onTapWater())
            .accessibilityLevel('no')

          // 远景归档小莲点击热区
          ForEach(this.scene.farLotuses, (far: PondFarSlot): void => {
            Column()
              .id(`pond-far-${far.key}`)
              .width(56)
              .height(56)
              .position({
                x: far.cx * this.scene.sceneWidthVp - 28,
                y: far.cy * this.pondHeight - 34,
              })
              .accessibilityText('已归档日课莲花')
              .onClick((): void => this.onSelectFar())
          }, (far: PondFarSlot): string => `hit-${far.key}-${Math.round(far.cx * 1000)}`)

          // 中排与前排活跃莲花点击热区（每朵不小于 56vp，前排在后叠于上方）
          ForEach(this.scene.midFlowers.concat(this.scene.frontFlowers), (flower: PondFlowerSlot): void => {
            Column()
              .id(`pond-flower-${flower.taskId}`)
              .width(Math.max(56, this.flowerSize(flower) * 0.72))
              .height(Math.max(56, this.flowerSize(flower) * 0.72))
              .position({
                x: flower.cx * this.scene.sceneWidthVp - Math.max(56, this.flowerSize(flower) * 0.72) * 0.5,
                y: flower.baseY * this.pondHeight - Math.max(56, this.flowerSize(flower) * 0.72) * 0.78,
              })
              .accessibilityText(this.taskLabel(flower.taskId))
              .onClick((): void => this.onSelectTask(flower.taskId))
          }, (flower: PondFlowerSlot): string => `hit-${flower.key}-${flower.stage}-${Math.round(flower.cx * 1000)}-${Math.round(flower.baseY * 1000)}`)
        }
        .width(this.scene.sceneWidthVp)
        .height(this.pondHeight)
      }
    }
    .width(this.scene.sceneWidthVp)
    .height(this.pondHeight)
    .opacity(this.bloomOpacity)
    .scale({ x: this.bloomScale, y: this.bloomScale })
  }
}
