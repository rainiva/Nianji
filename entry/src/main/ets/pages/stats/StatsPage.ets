import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { SafeAreaSignal, safeAreaSignal } from '../../infrastructure/SafeAreaSignal';
import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { CHROME_MAX_FONT_SCALE, stackedAt, tabBarHeight } from '../../presentation/TextScale';
import { StatsView } from '../../application/StatsService';
import { appServices, appSignals, AppSignals } from '../../infrastructure/AppServices';
import { errorMessage } from '../../presentation/Errors';
import { LoadFailure } from '../form/FormParts';
import { LatestRead } from '../../presentation/LatestRead';
import { ExplanationItem, StatsPageModel, statsPage } from '../../presentation/StatsSections';
import { StatsListRow, statsListRows } from '../../presentation/StatsListRows';
import { TextPart } from '../../presentation/TodayView';
import { Icon, ICON_CHEVRON, ICON_INFO } from '../Icon';
import { PressFeedback, pressFeedback } from '../PressFeedback';
import type { StatsTaskParam } from './StatsTaskPage';
import type { StatsTableParam } from './StatsTablePage';
import {
  FOG_TAIL, FS_BODY, FS_META, FS_NAME, FS_NOTE, FS_SECTION, FS_TAB_TITLE, FS_VALUE, MIN_TOUCH, SPACE_L, SPACE_M, SPACE_S,
  SPACE_XS, TABBAR_HEIGHT, TAB_GUTTER
} from '../Theme';
import { EdgeFog } from '../EdgeFog';
import { LotusMark } from '../today/LotusMark';
import { PagodaMark } from './PagodaMark';
import { PAGODA_STAGGER_MS } from '../Theme';

const circlePressFeedback: PressFeedback = new PressFeedback(MIN_TOUCH / 2);
/** 用响应式行参数接住重读结果；业务 key 保持不变时数值与说明仍更新。 */
@ComponentV2
struct StatsListItem {
  @Local fonts: FontSignal = fontSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Require @Param row: StatsListRow;
  @Param play: number = 0;
  @Param delay: number = 0;
  @Event onOpen: () => void = (): void => {};

  private rowId(): string {
    if (this.row.kind === 'TASK') return `stats-row-${this.row.taskId}`;
    if (this.row.kind === 'TABLE') return `stats-table-row-${this.row.scriptureId}`;
    return 'stats-archived-row';
  }

  build() {
    Column() {
      if (this.row.kind === 'ARCHIVED') {
        // 已归档作为降级收纳入口，用次要色正文字号，避免与活跃日课混淆。
        Row({ space: SPACE_S }) {
          Text(this.row.title).id(`stats-row-name-${this.row.kind}`)
            .fontSize(FS_BODY).fontColor($r('app.color.muted')).layoutWeight(1)
          if (this.row.value !== '') {
            Text(this.row.value).id(`stats-row-value-${this.row.kind}`)
              .fontSize(FS_NOTE).fontColor($r('app.color.muted')).flexShrink(0)
          }
          Icon({ path: ICON_CHEVRON, iconSize: 20, color: $r('app.color.muted') })
            .accessibilityLevel('no').flexShrink(0)
        }
        .id(this.rowId()).width('calc(100% + 20vp)').margin({ left: -10, right: -10 })
        .constraintSize({ minHeight: MIN_TOUCH })
        .padding({ left: 10, right: 10, top: 14, bottom: 14 })
        .attributeModifier(pressFeedback).onClick((): void => this.onOpen())
        .accessibilityGroup(true)
        .accessibilityText([this.row.title, this.row.value].filter((part: string): boolean => part !== '').join('，'))
      } else {
        // 左栏统一纵向三层（名称 → 累计数值 → 说明），避免长经名与大数字互相挤压；右栏留给莲座塔/沙堆与箭头。
        Row({ space: SPACE_S }) {
          Column({ space: SPACE_XS }) {
            Text(this.row.title).id(`stats-row-name-${this.row.taskId || this.row.kind}`)
              .fontFamily(this.fonts.name).fontSize(FS_NAME)
              .fontColor(this.row.muted ? $r('app.color.muted') : $r('app.color.text'))
              .width('100%')
            if (this.row.value !== '') {
              Text(this.row.value).id(`stats-row-value-${this.row.taskId || this.row.kind}`)
                .fontSize(FS_VALUE).fontWeight(this.row.muted ? FontWeight.Normal : FontWeight.Medium)
                .width('100%').maxLines(1).minFontSize(FS_NOTE).maxFontSize(FS_VALUE)
                .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)
                .fontColor(this.row.muted ? $r('app.color.muted') : $r('app.color.text'))
            }
            if (this.row.note !== '') {
              if (stackedAt(this.textScale.fontScale)) {
                // 大字号下左栏较窄，按分隔点拆成独立行，避免行尾“·”被单独挤到下一行。
                Column() {
                  ForEach(this.row.note.split(' · '), (part: string): void => {
                    Text(part).fontSize(FS_NOTE).width('100%')
                      .fontColor(this.row.noteGold ? $r('app.color.gold_text') : $r('app.color.muted'))
                  }, (part: string, index: number): string => `${index}-${part}`)
                }.width('100%').alignItems(HorizontalAlign.Start)
              } else {
                Text(this.row.note).fontSize(FS_NOTE).width('100%')
                  .fontColor(this.row.noteGold ? $r('app.color.gold_text') : $r('app.color.muted'))
              }
            }
          }.layoutWeight(1).alignItems(HorizontalAlign.Start)
          // 行尾的小莲座塔或沙堆：未设长期目标且 0 进度时不画空莲座；切缝底色随正文浅亮宣纸取 surface。
          if (this.row.pagoda !== null) {
            PagodaMark({ figure: this.row.pagoda, play: this.play, delay: this.delay, seamColor: $r('app.color.surface') })
              .id(`stats-row-pagoda-${this.row.taskId}`).flexShrink(0)
          }
          Icon({ path: ICON_CHEVRON, iconSize: 20, color: $r('app.color.muted') })
            .accessibilityLevel('no').flexShrink(0)
        }.id(this.rowId()).width('calc(100% + 20vp)').margin({ left: -10, right: -10 })
          .constraintSize({ minHeight: MIN_TOUCH })
          // 与 LinkRow 相同：加宽按下底色，再补内边距，名称仍与页头对齐。
          .padding({ left: 10, right: 10, top: 14, bottom: 14 })
          .attributeModifier(pressFeedback).onClick((): void => this.onOpen())
          .accessibilityGroup(true)
          .accessibilityText([this.row.title, this.row.value, this.row.note].filter((part: string): boolean => part !== '').join('，'))
      }
    }
    .width('100%')
    .border({ width: { bottom: this.row.kind === 'ARCHIVED' ? 0 : 1 }, color: $r('app.color.rule') })
  }
}

/** 固定纸色页头下只呈现只读列表；详情按 id 读取，返回时重新投影。 */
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
  // 每次切到统计页加一，列表的莲座塔重播进页动画；从详情页返回只重读，不重播。
  @Local pagodaPlay: number = 0;
  @Local bottomFog: boolean = false;
  private listScroller: Scroller = new Scroller();
  private scrollViewportHeight: number = 0;
  private scrollContentHeight: number = 0;
  private reader: LatestRead<StatsView> = new LatestRead<StatsView>();

  private updateFog(): void {
    if (!this.active) return;
    const offset = this.listScroller.currentOffset();
    if (offset === undefined) return;
    const y = offset.yOffset;
    const overflow = this.scrollViewportHeight > 0 && this.scrollContentHeight > this.scrollViewportHeight + 4;
    const nextBottom = overflow ? (y < this.scrollContentHeight - this.scrollViewportHeight - 4)
      : !this.listScroller.isAtEnd();
    if (nextBottom !== this.bottomFog) this.bottomFog = nextBottom;
  }

  @Computed
  get rows(): StatsListRow[] {
    return this.model === null ? [] : statsListRows(this.model);
  }

  aboutToAppear(): void {
    this.reload();
  }

  @Monitor('active')
  onActive(): void {
    if (this.active) {
      this.pagodaPlay++;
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
      // LatestRead 同时挡住旧成功与旧错误；重读期间保留已有模型。
      if (view === null) return;
      this.model = statsPage(view);
    } catch (error) {
      this.loadError = errorMessage(error as Error, 'LOAD');
    }
  }

  private openRow(row: StatsListRow): void {
    if (row.kind === 'TASK') {
      const param: StatsTaskParam = { taskId: row.taskId };
      this.stack.pushPathByName('stats-task', param, (info: PopInfo): void => { this.reload(); });
    } else if (row.kind === 'TABLE') {
      const param: StatsTableParam = { scriptureId: row.scriptureId };
      this.stack.pushPathByName('stats-table', param, (info: PopInfo): void => { this.reload(); });
    } else {
      this.stack.pushPathByName('stats-archived', undefined, (info: PopInfo): void => { this.reload(); });
    }
  }

  @Builder
  days(): void {
    if (this.model !== null) {
      Row() {
        if (stackedAt(this.textScale.fontScale)) {
          Flex({ wrap: FlexWrap.Wrap }) {
            ForEach(this.model.daysSegments, (segment: TextPart[], index: number): void => {
              Text() {
                ForEach(segment, (part: TextPart): void => {
                  Span(part.text).fontSize(FS_VALUE).fontColor($r('app.color.text'))
                    .fontWeight(part.strong ? FontWeight.Bold : FontWeight.Normal)
                }, (part: TextPart, partIndex: number): string => `${partIndex}-${part.text}`)
              }.constraintSize({ maxWidth: '100%' }).flexShrink(0).margin({ right: SPACE_XS })
            }, (segment: TextPart[], index: number): string => `${index}`)
          }.id('stats-days').accessibilityGroup(true).layoutWeight(1)
            .accessibilityText(this.model.daysText.map((part: TextPart): string => part.text).join(''))
        } else {
          Text() {
            ForEach(this.model.daysText, (part: TextPart): void => {
              Span(part.text).fontSize(FS_VALUE).fontColor($r('app.color.text'))
                .fontWeight(part.strong ? FontWeight.Bold : FontWeight.Normal)
            }, (part: TextPart, index: number): string => `${index}-${part.text}`)
          }.id('stats-days').accessibilityGroup(true).flexShrink(1)
        }
        // 灰色信息图标紧跟总览文字后方，不孤悬最右；读屏仍读“口径说明”。
        Button({ type: ButtonType.Circle }) {
          Icon({ path: ICON_INFO, iconSize: 18, color: $r('app.color.muted') })
        }.width(MIN_TOUCH).height(MIN_TOUCH).flexShrink(0).stateEffect(false).attributeModifier(circlePressFeedback)
          .accessibilityText('口径说明')
          .onClick((): void => { this.showExplanation = !this.showExplanation; })
          .bindPopup(this.showExplanation, { builder: this.explanationPopup, popupColor: $r('app.color.surface'),
            onStateChange: (event: PopupStateChangeParam): void => { this.showExplanation = event.isVisible; } })
      }.width('100%').alignItems(VerticalAlign.Center)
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
          LotusMark({ state: 'EMPTY', markSize: 72, label: '', brandSeam: true, seamColor: $r('app.color.paper') })
            .accessibilityLevel('no')
          Text('记下第一笔日课，点滴修习便会在此汇集。')
            .fontSize(FS_BODY).fontColor($r('app.color.muted')).textAlign(TextAlign.Center)
        }.id('stats-empty').width('100%').padding({ top: 80, bottom: 80, left: 24, right: 24 })
      } else {
        ForEach(this.rows, (row: StatsListRow, index: number): void => {
          StatsListItem({ row: this.rows[index], play: this.pagodaPlay, delay: index * PAGODA_STAGGER_MS,
            onOpen: (): void => this.openRow(row) })
        }, (row: StatsListRow): string => row.key)
      }
    }
  }

  build() {
    Stack({ alignContent: Alignment.Bottom }) {
      Column() {
        // 顶部固定区铺宣纸底并加细分隔线；下方列表暂保现状（待双列莲谱精修后统一重塑）。
        Column() {
          Row() {
            Text('统计').fontFamily(this.fonts.title).fontSize(FS_TAB_TITLE).fontColor($r('app.color.text')).layoutWeight(1)
              .maxFontScale(CHROME_MAX_FONT_SCALE)
              .maxLines(1).minFontSize(FS_SECTION).maxFontSize(FS_TAB_TITLE)
              .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)
          }.width('100%').padding({ top: 12, bottom: 4 })
          this.days()
        }.width('100%').alignItems(HorizontalAlign.Start)
          .padding({ left: TAB_GUTTER, right: TAB_GUTTER, top: this.safeArea.top, bottom: SPACE_XS })
          .backgroundColor($r('app.color.paper'))
          .border({ width: { bottom: 1 }, color: $r('app.color.rule') })
        Scroll(this.listScroller) {
          Column() {
            if (this.loadError !== null) {
              LoadFailure({ message: this.loadError, onRetry: (): void => { this.reload(); } })
            }
            this.content()
          }.width('100%').alignItems(HorizontalAlign.Start)
            .padding({ left: TAB_GUTTER, right: TAB_GUTTER,
              bottom: tabBarHeight(TABBAR_HEIGHT, FS_META, this.textScale.fontScale) + this.safeArea.bottom + SPACE_L })
            .onAreaChange((oldArea: Area, newArea: Area): void => {
              this.scrollContentHeight = Number(newArea.height);
              this.updateFog();
            })
        }.id('stats-list-scroll').width('100%').layoutWeight(1)
          .scrollBar(BarState.Off).align(Alignment.Top)
          .backgroundColor(this.model !== null && this.model.empty ? $r('app.color.paper') : $r('app.color.surface'))
          .onDidScroll((): void => this.updateFog())
          .onAreaChange((oldArea: Area, newArea: Area): void => {
            this.scrollViewportHeight = Number(newArea.height);
            this.updateFog();
          })
      }.width('100%').height('100%').backgroundColor($r('app.color.paper'))
      Column() {
        EdgeFog({ edge: 'BOTTOM', active: this.bottomFog })
      }.width('100%').height(tabBarHeight(TABBAR_HEIGHT, FS_META, this.textScale.fontScale) + this.safeArea.bottom + FOG_TAIL)
        .hitTestBehavior(HitTestMode.None)
    }.width('100%').height('100%').backgroundColor($r('app.color.paper'))
  }
}
