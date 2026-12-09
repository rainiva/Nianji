/**
 * 独立整屏「莲池画卷」（点击主页顶部「一池修习」进入）：
 * - 顶栏仅保留纯净「< 莲池」；上下宣纸留白按 3:5 配重将莲池托于屏幕黄金居中观景带；
 * - 4 项及以上自动按宋画横幅比舒展为横向漫游长卷（初始居中停在主峰，底部极轻横向微指示），首尾零裁叶；
 * - 默认不选中任何花（纯净赏画）；点活跃花时花周缓出没骨玉光柔晕、花冠轻提并浮出底部整卡可点润玉小笺；
 * - 点远景归档小莲：仅 1 项已归档直出该项小笺，多项已归档浮出“已归档 · N 项”小笺，整卡点入归档列表。
 */
import { StatsView } from '../../application/StatsService';
import { appServices, appSignals, AppSignals } from '../../infrastructure/AppServices';
import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { SafeAreaSignal, safeAreaSignal } from '../../infrastructure/SafeAreaSignal';
import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { errorMessage } from '../../presentation/Errors';
import { grouped } from '../../presentation/Format';
import { LatestRead } from '../../presentation/LatestRead';
import { pondScrollSceneWidth } from '../../presentation/PondLayout';
import { ArchivedLine, PondLotusItem, StatsPageModel, statsPage } from '../../presentation/StatsSections';
import { stackedAt } from '../../presentation/TextScale';
import { LoadFailure } from '../form/FormParts';
import { PageHeader } from '../form/PageHeader';
import { Icon, ICON_CHEVRON } from '../Icon';
import { appearEffect } from '../Motion';
import { cardRestFeedback } from '../PressFeedback';
import {
  FS_NAME, FS_NOTE, FS_VALUE, MIN_TOUCH, RADIUS_CARD, RADIUS_PILL, SPACE_L, SPACE_M, SPACE_S,
  SPACE_XS, TAB_GUTTER
} from '../Theme';
import { LotusPondCanvas } from './LotusPondCanvas';
import type { StatsTaskParam } from './StatsTaskPage';

@ComponentV2
struct PondSelectionSlip {
  @Local fonts: FontSignal = fontSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Require @Param title: string;
  @Require @Param valueText: string;
  @Require @Param noteText: string;
  @Param noteGold: boolean = false;
  @Param noteGoldTag: string = '';
  @Param actionLabel: string = '查看详情';
  @Event onAction: () => void = (): void => {};

  build() {
    Row({ space: SPACE_S }) {
      if (stackedAt(this.textScale.fontScale)) {
        Column({ space: SPACE_XS }) {
          Text(this.title)
            .fontFamily(this.fonts.name)
            .fontSize(FS_NAME)
            .fontColor($r('app.color.text'))
            .maxLines(2)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
          if (this.valueText !== '') {
            Text(this.valueText)
              .fontSize(FS_VALUE)
              .fontWeight(FontWeight.Medium)
              .fontColor($r('app.color.text'))
          }
          if (this.noteText !== '') {
            Text() {
              Span(this.noteText)
                .fontColor(this.noteGold ? $r('app.color.gold_text') : $r('app.color.muted'))
              if (this.noteGoldTag !== '') {
                Span(' · ').fontColor($r('app.color.muted'))
                Span(this.noteGoldTag).fontColor($r('app.color.gold_text'))
              }
            }
              .fontSize(FS_NOTE)
              .maxLines(2)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
          }
        }
        .layoutWeight(1)
        .alignItems(HorizontalAlign.Start)
      } else {
        Column({ space: SPACE_XS }) {
          Text(this.title)
            .fontFamily(this.fonts.name)
            .fontSize(FS_NAME)
            .fontColor($r('app.color.text'))
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
          if (this.noteText !== '') {
            Text() {
              Span(this.noteText)
                .fontColor(this.noteGold ? $r('app.color.gold_text') : $r('app.color.muted'))
              if (this.noteGoldTag !== '') {
                Span(' · ').fontColor($r('app.color.muted'))
                Span(this.noteGoldTag).fontColor($r('app.color.gold_text'))
              }
            }
              .fontSize(FS_NOTE)
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
          }
        }
        .layoutWeight(1)
        .alignItems(HorizontalAlign.Start)

        if (this.valueText !== '') {
          Text(this.valueText)
            .fontSize(FS_VALUE)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text'))
            .maxLines(1)
            .flexShrink(0)
        }
      }

      Icon({ path: ICON_CHEVRON, iconSize: 18, color: $r('app.color.muted') })
        .accessibilityLevel('no')
        .flexShrink(0)
    }
    .id('pond-selection-slip')
    .width('100%')
    .constraintSize({ minHeight: MIN_TOUCH })
    .padding({ left: 16, right: 12, top: 14, bottom: 14 })
    .borderRadius(RADIUS_CARD)
    .backgroundColor($r('app.color.surface'))
    .border({ width: 0.75, color: $r('app.color.card_border') })
    .shadow({ radius: 14, color: $r('app.color.undo_shadow'), offsetX: 0, offsetY: 4 })
    .alignItems(VerticalAlign.Center)
    .clip(true)
    .attributeModifier(cardRestFeedback)
    .accessibilityGroup(true)
    .accessibilityText([this.title, this.valueText, this.noteText, this.noteGoldTag, this.actionLabel].filter((p: string): boolean => p !== '').join('，'))
    .onClick((): void => this.onAction())
    .transition(appearEffect())
  }
}

@ComponentV2
export struct LotusPondPage {
  @Param stack: NavPathStack = new NavPathStack();
  @Local signals: AppSignals = appSignals;
  @Local safeArea: SafeAreaSignal = safeAreaSignal;
  @Local model: StatsPageModel | null = null;
  @Local failure: string | null = null;
  @Local selectedTaskId: string = '';
  @Local farSelected: boolean = false;
  @Local viewportWidth: number = 390;
  @Local pondHeight: number = 272;
  @Local scrollProgress: number = 0.5;
  @Local headerHeight: number = 60 + safeAreaSignal.top;
  private scroller: Scroller = new Scroller();
  private reader: LatestRead<StatsView> = new LatestRead<StatsView>();
  private centeredKey: string = '';

  @Computed
  get selectedItem(): PondLotusItem | null {
    if (this.model === null || this.selectedTaskId === '') return null;
    return this.model.pondLotuses.find((it: PondLotusItem): boolean => it.taskId === this.selectedTaskId) ?? null;
  }

  @Computed
  get singleArchived(): ArchivedLine | null {
    if (this.model === null || !this.farSelected || this.model.archived.length !== 1) return null;
    return this.model.archived[0];
  }

  @Computed
  get multiArchivedCount(): number {
    if (this.model === null || !this.farSelected || this.model.archived.length <= 1) return 0;
    return this.model.archived.length;
  }

  @Computed
  get scrollable(): boolean {
    return this.model !== null && this.model.pondLotuses.length >= 4;
  }

  @Monitor('signals.foregrounds', 'signals.dataVersion')
  onDataChanged(): void {
    this.reload();
  }

  private async reload(): Promise<void> {
    this.failure = null;
    try {
      const view = await this.reader.read(async (current: () => boolean): Promise<StatsView | null> => {
        const services = await appServices();
        return current() ? services.stats.overview() : null;
      });
      if (view === null) return;
      const next: StatsPageModel = statsPage(view);
      this.model = next;
      if (this.selectedTaskId !== '' && !next.pondLotuses.some((i: PondLotusItem): boolean => i.taskId === this.selectedTaskId)) {
        this.selectedTaskId = '';
      }
      if (this.farSelected && next.archived.length === 0) {
        this.farSelected = false;
      }
      this.centerScrollIfNeeded();
    } catch (error) {
      this.failure = errorMessage(error as Error, 'LOAD');
    }
  }

  private centerScrollIfNeeded(): void {
    if (!this.scrollable || this.model === null) return;
    const totalW: number = pondScrollSceneWidth(this.model.pondLotuses.length, this.viewportWidth, this.pondHeight);
    const maxScroll: number = totalW - this.viewportWidth;
    if (maxScroll <= 2) return;
    const key: string = `${this.model.pondLotuses.length}|${this.viewportWidth}|${this.pondHeight}`;
    if (this.centeredKey === key) return;
    this.centeredKey = key;
    this.scrollProgress = 0.5;
    this.scroller.scrollTo({ xOffset: Math.round(maxScroll * 0.5), yOffset: 0, animation: false });
  }

  private toggleTask(taskId: string): void {
    this.farSelected = false;
    this.selectedTaskId = this.selectedTaskId === taskId ? '' : taskId;
  }

  private toggleFar(): void {
    this.selectedTaskId = '';
    this.farSelected = !this.farSelected;
  }

  private clearSelection(): void {
    this.selectedTaskId = '';
    this.farSelected = false;
  }

  private openTask(taskId: string): void {
    const param: StatsTaskParam = { taskId: taskId };
    this.stack.pushPathByName('stats-task', param, (): void => { this.reload(); });
  }

  private openArchived(): void {
    this.stack.pushPathByName('stats-archived', undefined, (): void => { this.reload(); });
  }

  private updateScrollIndicator(): void {
    if (!this.scrollable || this.model === null) return;
    const offset = this.scroller.currentOffset();
    if (offset === undefined) return;
    const totalW: number = pondScrollSceneWidth(this.model.pondLotuses.length, this.viewportWidth, this.pondHeight);
    const maxScroll: number = Math.max(1, totalW - this.viewportWidth);
    this.scrollProgress = Math.max(0, Math.min(1, offset.xOffset / maxScroll));
  }

  build() {
    NavDestination() {
      Stack({ alignContent: Alignment.Bottom }) {
        Column() {
          PageHeader({
            title: '莲池',
            onHeaderHeight: (height: number): void => { this.headerHeight = height; },
            onBack: (): void => { this.stack.pop('back'); },
          })

          if (this.failure !== null) {
            Column() {
              LoadFailure({ message: this.failure, onRetry: (): void => { this.reload(); } })
            }.padding({ left: TAB_GUTTER, right: TAB_GUTTER })
          } else if (this.model !== null) {
            // 上方保留适度宣纸天白（与下方留白按 3:5 配重，将整幅莲池托于屏幕黄金居中观景带）
            Column()
              .width('100%')
              .layoutWeight(3)
              .onClick((): void => this.clearSelection())
              .accessibilityLevel('no')

            // 整幅宋画莲池：4 项及以上按横幅比展开横向漫游长卷（初始居中停在主峰）
            Scroll(this.scroller) {
              LotusPondCanvas({
                items: this.model.pondLotuses,
                archivedStages: this.model.archivedStages,
                pondHeight: this.pondHeight,
                viewportWidth: this.viewportWidth,
                scrollable: true,
                interactive: true,
                selectedTaskId: this.selectedTaskId,
                farSelected: this.farSelected,
                onSelectTask: (taskId: string): void => this.toggleTask(taskId),
                onSelectFar: (): void => this.toggleFar(),
                onTapWater: (): void => this.clearSelection(),
              })
            }
            .id('pond-canvas-scroll')
            .width('100%')
            .height(this.pondHeight)
            .scrollable(ScrollDirection.Horizontal)
            .scrollBar(BarState.Off)
            .edgeEffect(EdgeEffect.Spring, { alwaysEnabled: true })
            .onAreaChange((): void => this.centerScrollIfNeeded())
            .onDidScroll((): void => this.updateScrollIndicator())

            // 底部水面留白与浮笺停靠区（长卷时于池下显示极轻横向漫游微指示，弹出小笺不遮前排荷叶）
            Column({ space: SPACE_S }) {
              if (this.scrollable) {
                Stack({ alignContent: Alignment.Start }) {
                  Row()
                    .width(56)
                    .height(2)
                    .borderRadius(RADIUS_PILL)
                    .backgroundColor($r('app.color.rule'))
                  Row()
                    .width(22)
                    .height(2)
                    .borderRadius(RADIUS_PILL)
                    .backgroundColor($r('app.color.ink_fill'))
                    .position({ x: this.scrollProgress * 34, y: 0 })
                }
                .id('pond-scroll-indicator')
                .width(56)
                .height(2)
                .accessibilityLevel('no')
              }
            }
            .width('100%')
            .layoutWeight(5)
            .constraintSize({ minHeight: 148 + this.safeArea.bottom })
            .padding({ top: SPACE_M })
            .alignItems(HorizontalAlign.Center)
            .onClick((): void => this.clearSelection())
          }
        }
        .width('100%')
        .height('100%')
        .backgroundColor($r('app.color.paper'))
        .onAreaChange((oldArea: Area, newArea: Area): void => {
          const w: number = Math.max(300, Math.round(Number(newArea.width)));
          const h: number = Math.max(480, Math.round(Number(newArea.height)));
          if (w !== this.viewportWidth) this.viewportWidth = w;
          const targetPondH: number = Math.max(256, Math.min(280, Math.round((h - this.headerHeight - 130) * 0.44)));
          if (targetPondH !== this.pondHeight) this.pondHeight = targetPondH;
          this.centerScrollIfNeeded();
        })

        // 底部润玉浮笺（默认不显示；点花或点远景归档小莲时浮出，整卡可点直入详情）
        if (this.selectedItem !== null) {
          Column() {
            PondSelectionSlip({
              title: this.selectedItem.name,
              valueText: this.selectedItem.value,
              noteText: this.selectedItem.note,
              noteGold: this.selectedItem.noteGold,
              noteGoldTag: this.selectedItem.noteGoldTag,
              actionLabel: '查看详情',
              onAction: (): void => this.openTask(this.selectedItem!.taskId),
            })
          }
          .width('100%')
          .padding({ left: TAB_GUTTER, right: TAB_GUTTER, bottom: this.safeArea.bottom + SPACE_L })
          .hitTestBehavior(HitTestMode.Transparent)
        } else if (this.singleArchived !== null) {
          Column() {
            PondSelectionSlip({
              title: this.singleArchived.name,
              valueText: this.singleArchived.value,
              noteText: this.singleArchived.note,
              noteGold: false,
              actionLabel: '查看已归档',
              onAction: (): void => this.openArchived(),
            })
          }
          .width('100%')
          .padding({ left: TAB_GUTTER, right: TAB_GUTTER, bottom: this.safeArea.bottom + SPACE_L })
          .hitTestBehavior(HitTestMode.Transparent)
        } else if (this.multiArchivedCount > 1) {
          Column() {
            PondSelectionSlip({
              title: `已归档 · ${grouped(this.multiArchivedCount)} 项`,
              valueText: '',
              noteText: '已定格的历史日课',
              noteGold: false,
              actionLabel: '查看已归档',
              onAction: (): void => this.openArchived(),
            })
          }
          .width('100%')
          .padding({ left: TAB_GUTTER, right: TAB_GUTTER, bottom: this.safeArea.bottom + SPACE_L })
          .hitTestBehavior(HitTestMode.Transparent)
        }
      }
      .width('100%')
      .height('100%')
    }
    .hideTitleBar(true)
    .backgroundColor($r('app.color.paper'))
    .onShown((): void => { this.reload(); })
    .onBackPressed((): boolean => { this.stack.pop('back'); return true; })
  }
}
