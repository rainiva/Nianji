import { POND_HOME_LIMIT } from '../../domain/LotusPond';
import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { SafeAreaSignal, safeAreaSignal } from '../../infrastructure/SafeAreaSignal';
import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { CHROME_MAX_FONT_SCALE, stackedAt, tabBarHeight } from '../../presentation/TextScale';
import { StatsView } from '../../application/StatsService';
import { appServices, appSignals, AppSignals } from '../../infrastructure/AppServices';
import { errorMessage } from '../../presentation/Errors';
import { LoadFailure } from '../form/FormParts';
import { LatestRead } from '../../presentation/LatestRead';
import { ExplanationItem, PondLotusItem, statsHeaderEstimate, StatsPageModel, statsPage } from '../../presentation/StatsSections';
import { StatsListRow, statsListRows } from '../../presentation/StatsListRows';
import { TextPart } from '../../presentation/TodayView';
import { Icon, ICON_CHEVRON, ICON_EXPAND_POND, ICON_INFO } from '../Icon';
import { circlePressFeedback, flatPressFeedback, pressFeedback } from '../PressFeedback';
import type { StatsTaskParam } from './StatsTaskPage';
import type { StatsTableParam } from './StatsTablePage';
import {
  BUTTON_HEIGHT, FOG_TAIL, FS_BODY, FS_META, FS_NAME, FS_NOTE, FS_SECTION, FS_TAB_TITLE, FS_VALUE, MIN_TOUCH,
  POND_HOME_HEIGHT, RADIUS_CARD, RADIUS_PILL, SPACE_L, SPACE_M, SPACE_S, SPACE_XS, TABBAR_HEIGHT, TAB_GUTTER,
  TOUCH_REGION
} from '../Theme';
import { EdgeFog } from '../EdgeFog';
import { LotusMark } from '../today/LotusMark';
import { LotusPondCanvas } from './LotusPondCanvas';

/** 润玉汇总大卡内的活跃日课行：无左侧彩色竖签、行尾无小图，左名与说明、右准确累计与细线右箭头；大字号下名称在上数值在下。 */
@ComponentV2
struct StatsTaskRowItem {
  @Local fonts: FontSignal = fontSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Require @Param row: StatsListRow;
  @Param showRule: boolean = false;
  @Event onOpen: () => void = (): void => {};

  build() {
    Column() {
      if (this.showRule) {
        Row()
          .width('calc(100% - 32vp)')
          .height(0.5)
          .backgroundColor($r('app.color.rule'))
      }
      Row({ space: SPACE_S }) {
        if (stackedAt(this.textScale.fontScale)) {
          Column({ space: SPACE_XS }) {
            Text(this.row.title).id(`stats-row-name-${this.row.taskId}`)
              .fontFamily(this.fonts.name).fontSize(FS_NAME)
              .fontColor(this.row.muted ? $r('app.color.muted') : $r('app.color.text'))
              .maxLines(3)
              .width('100%')
            Text(this.row.value).id(`stats-row-value-${this.row.taskId}`)
              .fontSize(FS_VALUE).fontWeight(this.row.muted ? FontWeight.Normal : FontWeight.Medium)
              .width('100%').maxLines(1).minFontSize(FS_NOTE).maxFontSize(FS_VALUE)
              .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)
              .fontColor(this.row.muted ? $r('app.color.muted') : $r('app.color.text'))
            if (this.row.note !== '') {
              Column() {
                ForEach(this.row.note.split(' · '), (part: string): void => {
                  Text(part).fontSize(FS_NOTE).width('100%')
                    .fontColor(this.row.noteGold ? $r('app.color.gold_text') : $r('app.color.muted'))
                }, (part: string, index: number): string => `${index}-${part}`)
                if (this.row.noteGoldTag !== '') {
                  Text(this.row.noteGoldTag).fontSize(FS_NOTE).width('100%')
                    .fontColor($r('app.color.gold_text'))
                }
              }.width('100%').alignItems(HorizontalAlign.Start)
            }
          }.layoutWeight(1).alignItems(HorizontalAlign.Start)
        } else {
          Column({ space: SPACE_XS }) {
            Text(this.row.title).id(`stats-row-name-${this.row.taskId}`)
              .fontFamily(this.fonts.name).fontSize(FS_NAME)
              .fontColor(this.row.muted ? $r('app.color.muted') : $r('app.color.text'))
              .maxLines(2).textOverflow({ overflow: TextOverflow.Ellipsis })
              .width('100%')
            if (this.row.note !== '') {
              Text() {
                Span(this.row.note)
                  .fontColor(this.row.noteGold ? $r('app.color.gold_text') : $r('app.color.muted'))
                if (this.row.noteGoldTag !== '') {
                  Span(' · ')
                    .fontColor($r('app.color.muted'))
                  Span(this.row.noteGoldTag)
                    .fontColor($r('app.color.gold_text'))
                }
              }
              .fontSize(FS_NOTE)
              .width('100%')
              .maxLines(2)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
            }
          }.layoutWeight(1).alignItems(HorizontalAlign.Start)
          Text(this.row.value).id(`stats-row-value-${this.row.taskId}`)
            .fontSize(FS_VALUE).fontWeight(this.row.muted ? FontWeight.Normal : FontWeight.Medium)
            .maxLines(1).flexShrink(0)
            .fontColor(this.row.muted ? $r('app.color.muted') : $r('app.color.text'))
        }
        Icon({ path: ICON_CHEVRON, iconSize: 18, color: $r('app.color.muted') })
          .accessibilityLevel('no').flexShrink(0)
      }
      .id(`stats-row-${this.row.taskId}`)
      .width('100%')
      .constraintSize({ minHeight: MIN_TOUCH })
      .padding({ left: 16, right: 12, top: 14, bottom: 14 })
      .alignItems(VerticalAlign.Center)
      .attributeModifier(flatPressFeedback)
      .onClick((): void => this.onOpen())
      .accessibilityGroup(true)
      .accessibilityText([this.row.title, this.row.value, this.row.note, this.row.noteGoldTag].filter((part: string): boolean => part !== '').join('，'))
    }
    .width('100%')
    .alignItems(HorizontalAlign.Center)
  }
}

/** 汇总大卡下方退回宣纸面平铺的次级入口（独立各品次数表、已归档收纳行）。 */
@ComponentV2
struct StatsSecondaryRowItem {
  @Local fonts: FontSignal = fontSignal;
  @Require @Param row: StatsListRow;
  @Param showBottomRule: boolean = false;
  @Event onOpen: () => void = (): void => {};

  private rowId(): string {
    return this.row.kind === 'TABLE' ? `stats-table-row-${this.row.scriptureId}` : 'stats-archived-row';
  }

  build() {
    Column() {
      if (this.row.kind === 'ARCHIVED') {
        Row({ space: SPACE_S }) {
          Text(this.row.title).id('stats-row-name-ARCHIVED')
            .fontSize(FS_BODY).fontColor($r('app.color.muted')).layoutWeight(1)
          if (this.row.value !== '') {
            Text(this.row.value).id('stats-row-value-ARCHIVED')
              .fontSize(FS_NOTE).fontColor($r('app.color.muted')).flexShrink(0)
          }
          Icon({ path: ICON_CHEVRON, iconSize: 18, color: $r('app.color.muted') })
            .accessibilityLevel('no').flexShrink(0)
        }
        .id(this.rowId())
        .width('calc(100% + 20vp)').margin({ left: -10, right: -10 })
        .constraintSize({ minHeight: MIN_TOUCH })
        .padding({ left: 10, right: 10, top: 12, bottom: 12 })
        .attributeModifier(pressFeedback)
        .onClick((): void => this.onOpen())
        .accessibilityGroup(true)
        .accessibilityText([this.row.title, this.row.value].filter((part: string): boolean => part !== '').join('，'))
      } else {
        Row({ space: SPACE_S }) {
          Column({ space: SPACE_XS }) {
            Text(this.row.title).id(`stats-row-name-${this.row.scriptureId}`)
              .fontFamily(this.fonts.name).fontSize(FS_NAME).fontColor($r('app.color.text'))
              .width('100%')
            if (this.row.note !== '') {
              Text(this.row.note).fontSize(FS_NOTE).fontColor($r('app.color.muted')).width('100%')
            }
          }.layoutWeight(1).alignItems(HorizontalAlign.Start)
          Icon({ path: ICON_CHEVRON, iconSize: 18, color: $r('app.color.muted') })
            .accessibilityLevel('no').flexShrink(0)
        }
        .id(this.rowId())
        .width('calc(100% + 20vp)').margin({ left: -10, right: -10 })
        .constraintSize({ minHeight: MIN_TOUCH })
        .padding({ left: 10, right: 10, top: 12, bottom: 12 })
        .attributeModifier(pressFeedback)
        .onClick((): void => this.onOpen())
        .accessibilityGroup(true)
        .accessibilityText([this.row.title, this.row.note].filter((part: string): boolean => part !== '').join('，'))
      }
    }
    .width('100%')
    .border({ width: { bottom: this.showBottomRule ? 0.5 : 0 }, color: $r('app.color.rule') })
  }
}

/** 方案 B 统计主页：宣纸通底 + 顶部无缝「一池修习」莲池 + 纯净润玉汇总大卡 + 底部宣纸次级入口。 */
@ComponentV2
export struct StatsPage {
  @Local fonts: FontSignal = fontSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Local safeArea: SafeAreaSignal = safeAreaSignal;
  @Param stack: NavPathStack = new NavPathStack();
  @Param active: boolean = false;
  @Local signals: AppSignals = appSignals;
  @Local model: StatsPageModel | null = null;
  @Local loadError: string | null = null;
  @Local showExplanation: boolean = false;
  // 每次切到统计页加一，莲池播一次进页绽放；从详情或画卷返回只重读不重播。
  @Local pondPlay: number = 0;
  @Local topFog: boolean = false;
  @Local bottomFog: boolean = false;
  @Local headerHeight: number = statsHeaderEstimate(safeAreaSignal.top, textScaleSignal.fontScale);
  @Local pageWidth: number = 390;
  private listScroller: Scroller = new Scroller();
  private scrollViewportHeight: number = 0;
  private scrollContentHeight: number = 0;
  private reader: LatestRead<StatsView> = new LatestRead<StatsView>();

  private updateFog(): void {
    if (!this.active) return;
    const offset = this.listScroller.currentOffset();
    if (offset === undefined) return;
    const y: number = offset.yOffset;
    const nextTop: boolean = y > 2;
    if (nextTop !== this.topFog) this.topFog = nextTop;
    const overflow: boolean = this.scrollViewportHeight > 0 && this.scrollContentHeight > this.scrollViewportHeight + 4;
    const nextBottom: boolean = overflow ? (y < this.scrollContentHeight - this.scrollViewportHeight - 4)
      : !this.listScroller.isAtEnd();
    if (nextBottom !== this.bottomFog) this.bottomFog = nextBottom;
  }

  @Computed
  get taskRows(): StatsListRow[] {
    if (this.model === null) return [];
    return statsListRows(this.model).filter((row: StatsListRow): boolean => row.kind === 'TASK');
  }

  @Computed
  get secondaryRows(): StatsListRow[] {
    if (this.model === null) return [];
    return statsListRows(this.model).filter((row: StatsListRow): boolean => row.kind !== 'TASK');
  }

  @Computed
  get homePondItems(): PondLotusItem[] {
    if (this.model === null) return [];
    return this.model.pondLotuses.slice(0, POND_HOME_LIMIT);
  }

  @Computed
  get showPond(): boolean {
    return this.model !== null && (this.model.pondLotuses.length > 0 || this.model.archivedStages.length > 0);
  }

  aboutToAppear(): void {
    this.reload();
  }

  @Monitor('active')
  onActive(): void {
    if (this.active) {
      this.pondPlay++;
      this.reload();
    }
  }

  @Monitor('signals.foregrounds', 'signals.dataVersion')
  onForeground(): void {
    this.reload();
  }

  private async reload(): Promise<void> {
    this.loadError = null;
    try {
      const view = await this.reader.read(async (current: () => boolean): Promise<StatsView | null> => {
        const services = await appServices();
        return current() ? services.stats.overview() : null;
      });
      if (view === null) return;
      this.model = statsPage(view);
    } catch (error) {
      this.loadError = errorMessage(error as Error, 'LOAD');
    }
  }

  private openRow(row: StatsListRow): void {
    if (row.kind === 'TASK') {
      const param: StatsTaskParam = { taskId: row.taskId };
      this.stack.pushPathByName('stats-task', param, (): void => { this.reload(); });
    } else if (row.kind === 'TABLE') {
      const param: StatsTableParam = { scriptureId: row.scriptureId };
      this.stack.pushPathByName('stats-table', param, (): void => { this.reload(); });
    } else {
      this.stack.pushPathByName('stats-archived', undefined, (): void => { this.reload(); });
    }
  }

  private openPond(): void {
    this.stack.pushPathByName('stats-pond', undefined, (): void => { this.reload(); });
  }

  private openReview(): void {
    this.stack.pushPathByName('stats-review', undefined, (): void => { this.reload(); });
  }

  @Builder
  infoTrigger(): void {
    Button({ type: ButtonType.Circle }) {
      Icon({ path: ICON_INFO, iconSize: 15, color: $r('app.color.muted') })
    }
    .id('stats-info-trigger')
    .width(24).height(24).flexShrink(0)
    .responseRegion({ x: -12, y: -12, width: MIN_TOUCH, height: MIN_TOUCH })
    .stateEffect(false).attributeModifier(circlePressFeedback)
    .accessibilityText('口径说明')
    .onClick((): void => { this.showExplanation = !this.showExplanation; })
    .bindPopup(this.showExplanation, { builder: this.explanationPopup, popupColor: $r('app.color.surface'),
      onStateChange: (event: PopupStateChangeParam): void => { this.showExplanation = event.isVisible; } })
  }

  @Builder
  days(): void {
    if (this.model !== null) {
      Row({ space: SPACE_S }) {
        if (stackedAt(this.textScale.fontScale)) {
          Flex({ wrap: FlexWrap.Wrap, alignItems: ItemAlign.Center }) {
            ForEach(this.model.daysSegments, (segment: TextPart[], index: number): void => {
              Text() {
                ForEach(segment, (part: TextPart): void => {
                  Span(part.text).fontSize(FS_NOTE)
                    .fontColor(part.strong ? $r('app.color.text') : $r('app.color.muted'))
                    .fontWeight(part.strong ? FontWeight.Medium : FontWeight.Normal)
                }, (part: TextPart, partIndex: number): string => `${partIndex}-${part.text}`)
              }.constraintSize({ maxWidth: '100%' }).flexShrink(0).margin({ right: SPACE_XS })
            }, (segment: TextPart[], index: number): string => `${index}`)
            this.infoTrigger()
          }.id('stats-days').layoutWeight(1)
        } else {
          Row({ space: SPACE_XS }) {
            Text() {
              ForEach(this.model.daysText, (part: TextPart): void => {
                Span(part.text).fontSize(FS_NOTE)
                  .fontColor(part.strong ? $r('app.color.text') : $r('app.color.muted'))
                  .fontWeight(part.strong ? FontWeight.Medium : FontWeight.Normal)
              }, (part: TextPart, index: number): string => `${index}-${part.text}`)
            }.id('stats-days').accessibilityGroup(true)
            this.infoTrigger()
          }.layoutWeight(1).alignItems(VerticalAlign.Center)
        }
        if (this.model.goldSummaryText !== '') {
          Text(this.model.goldSummaryText)
            .id('stats-gold-summary')
            .fontSize(FS_NOTE)
            .fontColor($r('app.color.gold_text'))
            .maxLines(1)
            .flexShrink(0)
        }
      }.width('100%').alignItems(VerticalAlign.Center)
    } else {
      // 数据尚未返回时保留与副行等高的隐形占位，避免首帧测出矮高度、读完后再把莲池与汇总大卡向下推跳。
      Row() {
        Text('记录 0 天').fontSize(FS_NOTE)
      }
      .width('100%')
      .constraintSize({ minHeight: 24 })
      .alignItems(VerticalAlign.Center)
      .opacity(0)
      .accessibilityLevel('no-hide-descendants')
    }
  }

  /** 口径说明分条排：名称用主色小字，解释另起一行、行距放宽，末尾提醒与上面隔一条细线。 */
  @Builder
  explanationPopup(): void {
    Column({ space: SPACE_M }) {
      ForEach(this.model?.explanation ?? [], (item: ExplanationItem): void => {
        Column({ space: SPACE_XS }) {
          Text(item.term).fontSize(FS_NOTE).fontColor($r('app.color.ink'))
          Text(item.text).fontSize(FS_NOTE).fontColor($r('app.color.text')).lineHeight(FS_NOTE * 1.6)
        }.width('100%').alignItems(HorizontalAlign.Start)
      }, (item: ExplanationItem): string => item.term)
      Text(this.model?.explanationNote ?? '').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        .lineHeight(FS_NOTE * 1.6).width('100%').padding({ top: SPACE_S })
        .border({ width: { top: 0.5 }, color: $r('app.color.control') })
    }.id('stats-explanation').width(280).padding(16).alignItems(HorizontalAlign.Start)
  }

  @Builder
  content(): void {
    if (this.model !== null) {
      if (this.model.empty) {
        Column({ space: SPACE_L }) {
          LotusMark({ state: 'EMPTY', markSize: 72, label: '', seamColor: $r('app.color.paper') })
            .accessibilityLevel('no')
          Text('记下第一笔日课，点滴修习便会在此汇集。')
            .fontSize(FS_BODY).fontColor($r('app.color.muted')).textAlign(TextAlign.Center)
        }.id('stats-empty').width('100%').padding({ top: 80, bottom: 80, left: 24, right: 24 })
      } else {
        Column() {
          // 1) 顶部「一池修习」莲池：无缝融进宣纸通底，随列表滚进顶雾；点击进整屏「莲池画卷」。
          if (this.showPond) {
            Stack({ alignContent: Alignment.BottomEnd }) {
              LotusPondCanvas({
                items: this.homePondItems,
                archivedStages: this.model.archivedStages,
                pondHeight: POND_HOME_HEIGHT,
                viewportWidth: this.pageWidth,
                scrollable: false,
                interactive: false,
                play: this.pondPlay,
              })
              // 右下无底无框极轻展开角标（L1 精修：去 0.6 雾化保清晰可读，不贴实体按钮框）
              Row() {
                Icon({ path: ICON_EXPAND_POND, iconSize: 15, color: $r('app.color.muted') })
              }
              .padding({ right: SPACE_M, bottom: SPACE_XS })
              .hitTestBehavior(HitTestMode.None)
              .accessibilityLevel('no')
            }
            .id('stats-pond-entry')
            .width('100%')
            .height(POND_HOME_HEIGHT)
            .margin({ top: this.model.archivedStages.length > 0 ? -16 : -36 })
            .accessibilityGroup(true)
            .accessibilityText('打开莲池画卷')
            .onClick((): void => this.openPond())
          }

          // 2) 纯净润玉汇总大卡（全部活跃日课收进一整张圆角大卡，无左侧彩色竖签、行尾无小图）
          Column({ space: SPACE_M }) {
            if (this.taskRows.length > 0) {
              Column() {
                ForEach(this.taskRows, (row: StatsListRow, index: number): void => {
                  StatsTaskRowItem({
                    row: this.taskRows[index],
                    showRule: index > 0,
                    onOpen: (): void => this.openRow(row),
                  })
                }, (row: StatsListRow): string => `${row.key}|${row.value}|${row.note}|${row.noteGold}|${row.noteGoldTag}|${row.muted}`)
              }
              .id('stats-summary-card')
              .width('100%')
              .backgroundColor($r('app.color.surface'))
              .borderRadius(RADIUS_CARD)
              .border({ width: 0.75, color: $r('app.color.card_border') })
              .clip(true)
            }

            // 3) 独立各品次数表与已归档入口退回宣纸面平铺
            if (this.secondaryRows.length > 0) {
              Column() {
                ForEach(this.secondaryRows, (row: StatsListRow, index: number): void => {
                  StatsSecondaryRowItem({
                    row: this.secondaryRows[index],
                    showBottomRule: index < this.secondaryRows.length - 1,
                    onOpen: (): void => this.openRow(row),
                  })
                }, (row: StatsListRow): string => `${row.key}|${row.value}|${row.note}`)
              }
              .width('100%')
            }
          }
          .width('100%')
          .padding({ left: TAB_GUTTER, right: TAB_GUTTER, top: this.showPond ? SPACE_S : SPACE_M })
        }
        .width('100%')
        .alignItems(HorizontalAlign.Start)
      }
    }
  }

  build() {
    Stack({ alignContent: Alignment.Top }) {
      Scroll(this.listScroller) {
        Column() {
          Column().width('100%').height(this.headerHeight).accessibilityLevel('no')
          if (this.loadError !== null) {
            Column() {
              LoadFailure({ message: this.loadError, onRetry: (): void => { this.reload(); } })
            }.width('100%').padding({ left: TAB_GUTTER, right: TAB_GUTTER })
          }
          this.content()
        }
        .width('100%')
        .alignItems(HorizontalAlign.Start)
        .padding({ bottom: tabBarHeight(TABBAR_HEIGHT, FS_META, this.textScale.fontScale) + this.safeArea.bottom + SPACE_L })
        .onAreaChange((oldArea: Area, newArea: Area): void => {
          this.scrollContentHeight = Number(newArea.height);
          this.updateFog();
        })
      }
      .id('stats-list-scroll')
      .width('100%')
      .height('100%')
      .scrollBar(BarState.Off)
      .edgeEffect(EdgeEffect.Spring, { alwaysEnabled: true })
      .align(Alignment.Top)
      .backgroundColor($r('app.color.paper'))
      .onDidScroll((): void => this.updateFog())
      .onAreaChange((oldArea: Area, newArea: Area): void => {
        const w: number = Math.max(300, Math.round(Number(newArea.width)));
        if (w !== this.pageWidth) this.pageWidth = w;
        this.scrollViewportHeight = Number(newArea.height);
        this.updateFog();
      })

      // 顶部页头叠接渐进羽化雾：静止时清透融纸，列表滚动时顶雾柔和托住页头。
      Stack({ alignContent: Alignment.Top }) {
        Column() {
          EdgeFog({ edge: 'TOP', active: this.topFog })
        }
        .width('100%')
        .height(this.headerHeight + FOG_TAIL)
        .hitTestBehavior(HitTestMode.None)

        Column({ space: SPACE_XS }) {
          Row({ space: SPACE_S }) {
            Text('统计').fontFamily(this.fonts.title).fontSize(FS_TAB_TITLE).fontColor($r('app.color.text')).layoutWeight(1)
              .maxFontScale(CHROME_MAX_FONT_SCALE)
              .maxLines(1).minFontSize(FS_SECTION).maxFontSize(FS_TAB_TITLE)
              .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)
            Button({ type: ButtonType.Capsule }) {
              Row({ space: SPACE_XS }) {
                Text('回顾与报数')
                  .fontSize(FS_NOTE)
                  .fontColor($r('app.color.text'))
                  .maxFontScale(CHROME_MAX_FONT_SCALE)
                  .maxLines(1)
                  .minFontSize(FS_META)
                  .maxFontSize(FS_NOTE)
                  .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)
                Icon({ path: ICON_CHEVRON, iconSize: 14, color: $r('app.color.muted') })
              }
              .alignItems(VerticalAlign.Center)
            }
            .id('stats-review-entry')
            .height(stackedAt(this.textScale.fontScale) ? undefined : BUTTON_HEIGHT)
            .constraintSize({ minHeight: BUTTON_HEIGHT })
            .padding({ left: 12, right: 10, top: stackedAt(this.textScale.fontScale) ? 6 : 0,
              bottom: stackedAt(this.textScale.fontScale) ? 6 : 0 })
            .backgroundColor($r('app.color.surface'))
            .border({ width: 0.75, color: $r('app.color.card_border'), radius: RADIUS_PILL })
            .responseRegion(stackedAt(this.textScale.fontScale)
              ? { x: 0, y: 0, width: '100%', height: '100%' } : TOUCH_REGION)
            .stateEffect(false)
            .attributeModifier(pressFeedback)
            .flexShrink(0)
            .accessibilityGroup(true)
            .accessibilityText('回顾与报数')
            .onClick((): void => this.openReview())
          }.width('100%').constraintSize({ minHeight: MIN_TOUCH }).alignItems(VerticalAlign.Center)
          this.days()
        }
        .width('100%')
        .alignItems(HorizontalAlign.Start)
        .padding({ left: TAB_GUTTER, right: TAB_GUTTER, top: this.safeArea.top + 12, bottom: SPACE_S })
        .onAreaChange((oldArea: Area, newArea: Area): void => {
          const next: number = Number(newArea.height);
          if (next > 0 && Math.abs(next - this.headerHeight) > 0.5) this.headerHeight = next;
        })
      }
      .width('100%')
      .hitTestBehavior(HitTestMode.Transparent)

      // 底部渐进羽化雾
      Column() {
        EdgeFog({ edge: 'BOTTOM', active: this.bottomFog })
      }
      .width('100%')
      .height(tabBarHeight(TABBAR_HEIGHT, FS_META, this.textScale.fontScale) + this.safeArea.bottom + FOG_TAIL)
      .position({ x: 0, y: '100%' })
      .translate({ y: -(tabBarHeight(TABBAR_HEIGHT, FS_META, this.textScale.fontScale) + this.safeArea.bottom + FOG_TAIL) })
      .hitTestBehavior(HitTestMode.None)
    }
    .width('100%')
    .height('100%')
    .backgroundColor($r('app.color.paper'))
  }
}
