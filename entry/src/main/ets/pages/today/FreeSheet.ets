import { LengthMetrics } from '@kit.ArkUI';
import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import {
  ChapterChoice, ScriptureChoice, FREE_CARD_HEIGHT, FREE_EMPTY_LIBRARY, FreePickerLayout, chapterHeadLabel,
  chapterRowCount, freeCardGridHeight, freeCardSubtitle, freeDeleteNote, freeDeleteTitle, freeDateSegments,
  freeCaptionSegments, freePickerColumns, freePickerLayout, isLongChapterLibrary
} from '../../presentation/FreePanel';
import { textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import { FreeSheetFlow, FreeSheetState, FreeSheetView } from '../../presentation/FreeSheetFlow';
import { chapterLabel } from '../../presentation/Format';
import { SaveAction } from '../../presentation/RecordPanel';
import { SheetDeleteConfirm } from '../form/ConfirmSheet';
import { ChoiceFrame, LoadFailure, OutlineWideButton, revealInScroll, SegmentLine } from '../form/FormParts';
import { expandAnimation, rowEnterExitEffect } from '../Motion';
import { pillPressFeedback } from '../PressFeedback';
import { Icon, ICON_CLOSE, ICON_PLUS, ICON_TRASH } from '../Icon';
import {
  BUTTON_HEIGHT, CHIP_GRID_HEIGHT, CHIP_PITCH, FS_BODY, FS_META, FS_NOTE, FS_SECTION, FS_VALUE, GUTTER, MIN_TOUCH,
  RADIUS_CARD, RADIUS_FIELD, RADIUS_PILL, SPACE_L, SPACE_M, SPACE_S, SPACE_XS, STEPPER_LARGE, TOUCH_REGION,
  WIDE_BUTTON_HEIGHT
} from '../Theme';
import { motionReduced } from '../../infrastructure/Feedback';
import { rowSetChanged } from '../../presentation/RowSetChanged';
import { ROW_ENTER_EXIT_MS } from '../Theme';

// 已选品目列表的可视高度（普通字号）：跨短品名与长卷名两层轻注保持恒定高度，完整容纳 3 项且切经零跳高；大字号不限高，由面板正文滚动
const SELECTED_LIST_HEIGHT: number = 156;

/** 自由选品只绑定流程状态；读取、草稿、保存与素面删除确认均由 FreeSheetFlow 持有。 */
@ComponentV2
export struct FreeSheet {
  @Local fonts: FontSignal = fontSignal;
  @Require @Param date: string;
  @Require @Param today: string;
  @Require @Param session: number;
  @Require @Param flow: FreeSheetFlow;
  @Require @Param state: FreeSheetState;
  @Event onCreateScripture: (session: number) => void = (session: number): void => {};
  @Local view: FreeSheetView = 'EDIT';
  @Local scriptures: ScriptureChoice[] = [];
  @Local selectedScriptureId: string | null = null;
  @Local segmentUnit: string = '';
  @Local chapters: ChapterChoice[] = [];
  @Local maxChapters: number = 0;
  @Local longTitles: boolean = false;
  @Local selectedChapters: ChapterChoice[] = [];
  @Local counts: Map<string, number> = new Map<string, number>();
  @Local hasExisting: boolean = false;
  @Local existingInstances: number = 0;
  @Local totalText: string = '共 0 品次';
  @Local action: SaveAction = { label: '选择品目后保存', enabled: false, danger: false };
  @Local busy: boolean = true;
  @Local busyLabel: string = '正在读取…';
  @Local failure: string | null = null;
  @Local canRetry: boolean = false;
  @Local empty: boolean = false;
  @Local tabOffset: number = 0;
  @Local tabOpacity: number = 1;
  private gridScroller: Scroller = new Scroller();
  private listScroller: Scroller = new Scroller();
  // 刚在方块里新点的一品：它在已选列表里出现后滚进可视区
  private revealId: string | null = null;
  // 面板刚打开时已选列表直接显示，之后的增减才带动画。
  private listShown: boolean = false;

  aboutToAppear(): void {
    this.stateChanged();
  }

  @Monitor('state')
  stateChanged(): void {
    const state = this.state;
    const prevId = this.selectedScriptureId;
    const switched = prevId !== null && state.scriptureId !== null && prevId !== state.scriptureId;
    const prevIndex = switched ? state.scriptures.findIndex((item: ScriptureChoice): boolean => item.id === prevId) : -1;
    const nextIndex = switched ? state.scriptures.findIndex((item: ScriptureChoice): boolean => item.id === state.scriptureId) : -1;
    // 普通 TS 对象不深层观察；宿主整体替换状态，面板逐字段绑定 @Local。
    this.view = state.view;
    this.scriptures = state.scriptures;
    this.selectedScriptureId = state.scriptureId;
    this.segmentUnit = state.segmentUnit;
    this.chapters = state.chapters;
    this.maxChapters = state.maxChapters;
    this.longTitles = isLongChapterLibrary(state.chapters);
    this.counts = state.counts;
    this.hasExisting = state.existing !== null;
    this.existingInstances = state.existingInstances;
    const selected = state.chapters.filter((chapter: ChapterChoice): boolean => state.counts.has(chapter.id));
    // 点一品加入或移出已选列表时，被移出行极速淡出、其余行跟手补位、新行柔和淡入；切经或只改次数时直接更新。
    if (switched) {
      this.selectedChapters = selected;
    } else if (this.listShown && !motionReduced() && rowSetChanged(this.selectedChapters.map((chapter: ChapterChoice): string => chapter.id),
      selected.map((chapter: ChapterChoice): string => chapter.id))) {
      this.getUIContext().animateTo({ duration: ROW_ENTER_EXIT_MS, curve: Curve.FastOutSlowIn }, (): void => {
        this.selectedChapters = selected;
      });
    } else {
      this.selectedChapters = selected;
    }
    this.listShown = true;
    this.totalText = state.totalText;
    this.action = state.action;
    this.busy = state.busy;
    this.busyLabel = state.busyText;
    this.failure = state.failure;
    this.canRetry = state.canRetry;
    this.empty = state.empty;
    // 切换经典时：新经品目区滚回顶部，并以方向性短距微滑（±18vp）配合淡入过渡，减少动效时直切。
    if (switched) {
      this.gridScroller.scrollEdge(Edge.Top);
      if (!motionReduced()) {
        const direction = nextIndex >= prevIndex ? 1 : -1;
        this.tabOffset = direction * 18;
        this.tabOpacity = 0;
        this.getUIContext().animateTo({ duration: 200, curve: Curve.FastOutSlowIn }, (): void => {
          this.tabOffset = 0;
          this.tabOpacity = 1;
        });
      } else {
        this.tabOffset = 0;
        this.tabOpacity = 1;
      }
    }
  }

  aboutToDisappear(): void {
    this.flow?.dispose();
  }

  private pickerLayout(): FreePickerLayout {
    return freePickerLayout(this.chapters, this.segmentUnit, stackedAt(textScaleSignal.fontScale));
  }

  // 常规字号下：无自定义品名按最大行数锁 5 列方格（1～3行）；有品名按 2 列/1 列玉牌高度，> 3 行封顶 216vp 微露第 4 行提示可滚。
  private gridHeight(): number {
    const layout = this.pickerLayout();
    if (layout === 'COMPACT_GRID') {
      return Math.min(CHIP_GRID_HEIGHT, chapterRowCount(this.maxChapters) * CHIP_PITCH - SPACE_S);
    }
    return freeCardGridHeight(this.chapters.length, layout);
  }

  private chapterRows(): ChapterChoice[][] {
    const cols = freePickerColumns(this.pickerLayout());
    const rows: ChapterChoice[][] = [];
    for (let i: number = 0; i < this.chapters.length; i += cols) {
      rows.push(this.chapters.slice(i, i + cols));
    }
    return rows;
  }

  private trailingBlanks(count: number): number[] {
    const cols = freePickerColumns(this.pickerLayout());
    const blanks: number[] = [];
    for (let i: number = count; i < cols; i++) blanks.push(i);
    return blanks;
  }

  private toggleChapterTile(chapter: ChapterChoice): void {
    if (!this.counts.has(chapter.id)) this.revealId = chapter.id;
    this.flow?.toggle(chapter.id);
    // 点在渐隐区里的品目牌：网格滚一点，让这一行完整露出，选中反馈不被淡化
    if (!stackedAt(textScaleSignal.fontScale)) {
      revealInScroll(this.getUIContext(), this.gridScroller, 'free-chapter-grid', `free-chapter-${chapter.ordinal}`,
        this.gridHeight());
    }
  }

  private canSave(): boolean {
    return this.action.enabled && this.view === 'EDIT';
  }

  @Builder
  header(): void {
    Row() {
      if (stackedAt(textScaleSignal.fontScale)) {
        Column({ space: SPACE_XS }) {
          Text('自由选品').fontFamily(this.fonts.title).fontSize(FS_SECTION).fontColor($r('app.color.text'))
          SegmentLine({ segments: freeDateSegments(this.date), fontSize: FS_BODY,
            fontColor: $r('app.color.muted') })
        }.alignItems(HorizontalAlign.Start).layoutWeight(1)
      } else {
        Row({ space: SPACE_S }) {
          Text('自由选品').fontFamily(this.fonts.title).fontSize(FS_SECTION).fontColor($r('app.color.text'))
          Text(freeDateSegments(this.date).join(' ')).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        }.alignItems(VerticalAlign.Bottom).layoutWeight(1)
      }
      Row() {
        if (this.hasExisting && this.view === 'EDIT') {
          Button({ type: ButtonType.Circle }) {
            Icon({ fixed: true, path: ICON_TRASH, color: $r('app.color.muted') })
          }
          .id('record-delete-trigger')
          .width(MIN_TOUCH)
          .height(MIN_TOUCH)
          .backgroundColor(Color.Transparent)
          .accessibilityText('删除当天自由选品')
          .enabled(!this.busy)
          .onClick((): void => {
            this.getUIContext().animateTo(expandAnimation(), (): void => { this.flow?.requestDelete(); });
          })
        }
        Button({ type: ButtonType.Circle }) {
          Icon({ fixed: true, path: ICON_CLOSE, color: $r('app.color.text') })
        }
        .id('record-close').width(MIN_TOUCH).height(MIN_TOUCH)
        .backgroundColor(Color.Transparent).accessibilityText('关闭')
        .onClick((): void => { this.flow?.close(); })
      }
      .margin({ top: -12, right: -12 })
      .flexShrink(0)
    }.width('100%').alignItems(VerticalAlign.Top).margin({ bottom: SPACE_S })
  }

  @Builder
  scriptureChoices(): void {
    if (this.scriptures.length === 1) {
      Row({ space: SPACE_S }) {
        Text(this.scriptures[0].title)
          .id('free-scripture-0')
          .fontFamily(this.fonts.name)
          .fontSize(FS_BODY)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text'))
        Text(`${this.chapters.length} ${this.segmentUnit}`)
          .fontSize(FS_META)
          .fontColor($r('app.color.muted'))
      }
      .width('100%')
      .alignItems(VerticalAlign.Bottom)
      .margin({ top: SPACE_XS, bottom: SPACE_M })
    } else {
      Scroll() {
        Row({ space: SPACE_XS }) {
          ForEach(this.scriptures, (scripture: ScriptureChoice, index: number): void => {
            Stack({ alignContent: Alignment.Bottom }) {
              Button(scripture.title)
                .id(`free-scripture-${index}`)
                .height(stackedAt(textScaleSignal.fontScale) ? undefined : BUTTON_HEIGHT)
                .constraintSize({ minHeight: stackedAt(textScaleSignal.fontScale) ? MIN_TOUCH : BUTTON_HEIGHT })
                .padding(stackedAt(textScaleSignal.fontScale)
                  ? { left: 10, right: 10, top: 6, bottom: 6 }
                  : { left: 10, right: 10 })
                .fontFamily(this.fonts.name)
                .fontSize(FS_BODY)
                .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
                .backgroundColor(Color.Transparent)
                .stateEffect(false)
                .attributeModifier(pillPressFeedback)
                .fontColor(this.selectedScriptureId === scripture.id ? $r('app.color.text') : $r('app.color.muted'))
                .fontWeight(this.selectedScriptureId === scripture.id ? FontWeight.Medium : FontWeight.Normal)
                .accessibilityText(`${scripture.title}，${this.selectedScriptureId === scripture.id ? '已选中' : '未选'}`)
                .responseRegion(stackedAt(textScaleSignal.fontScale)
                  ? { x: 0, y: 0, width: '100%', height: '100%' } : TOUCH_REGION)
                .enabled(!this.busy && this.view === 'EDIT')
                .onClick((): void => { this.flow?.selectScripture(scripture.id); })
              Row()
                .width(20)
                .height(2)
                .borderRadius(RADIUS_PILL)
                .backgroundColor($r('app.color.ink'))
                .opacity(this.selectedScriptureId === scripture.id ? 1 : 0)
                .animation({ duration: motionReduced() ? 0 : 160, curve: Curve.FastOutSlowIn })
                .hitTestBehavior(HitTestMode.None)
            }
          }, (scripture: ScriptureChoice): string => scripture.id)
        }
      }.width('calc(100% + 20vp)').scrollable(ScrollDirection.Horizontal).scrollBar(BarState.Off)
        .edgeEffect(EdgeEffect.Spring)
        .align(Alignment.Start)
        .fadingEdge(!stackedAt(textScaleSignal.fontScale), { fadingEdgeLength: LengthMetrics.vp(SPACE_L) })
        .margin({ left: -10, right: -10, bottom: SPACE_S })
    }
  }

  // 新点的一品出现在已选列表后，若不在可视区就滚到它，让人看到列表会动、还能滑。
  private reveal(chapter: ChapterChoice): void {
    if (chapter.id !== this.revealId || stackedAt(textScaleSignal.fontScale)) return;
    this.revealId = null;
    revealInScroll(this.getUIContext(), this.listScroller, 'free-selected-list', `free-row-${chapter.ordinal}`, SELECTED_LIST_HEIGHT);
  }

  @Builder
  chapterChoices(): void {
    // 普通字号保留紧凑可视高度；大字号释放内层滚动限制，由面板正文滚动完整展示。
    Scroll(this.gridScroller) {
      Column({ space: SPACE_S }) {
        ForEach(this.chapterRows(), (row: ChapterChoice[]): void => {
          Row({ space: SPACE_S }) {
            ForEach(row, (chapter: ChapterChoice): void => {
              if (this.pickerLayout() === 'COMPACT_GRID') {
                Button(`${chapter.ordinal}`)
                  .id(`free-chapter-${chapter.ordinal}`)
                  .layoutWeight(1)
                  .height(stackedAt(textScaleSignal.fontScale) ? undefined : MIN_TOUCH)
                  .constraintSize({ minHeight: MIN_TOUCH })
                  .padding(0)
                  .fontSize(FS_BODY)
                  .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
                  .borderRadius(RADIUS_FIELD)
                  .fontColor(this.counts.has(chapter.id) ? $r('app.color.ink') : $r('app.color.text'))
                  .fontWeight(this.counts.has(chapter.id) ? FontWeight.Medium : FontWeight.Normal)
                  .attributeModifier(new ChoiceFrame(this.counts.has(chapter.id), RADIUS_FIELD, false, false,
                    $r('app.color.surface'), $r('app.color.card_border'), 0.75, 0.75, $r('app.color.ink_border_btn')))
                  .accessibilityText(`${chapterLabel(chapter.ordinal, chapter.title, this.segmentUnit)}，${this.counts.has(chapter.id) ? '已选中' : '未选'}`)
                  .enabled(!this.busy && this.view === 'EDIT')
                  .onClick((): void => { this.toggleChapterTile(chapter); })
              } else {
                Button({ type: ButtonType.Normal }) {
                  Column({ space: SPACE_XS }) {
                    Text(chapterHeadLabel(chapter.ordinal, this.segmentUnit))
                      .fontSize(FS_META)
                      .fontColor(this.counts.has(chapter.id) ? $r('app.color.ink') : $r('app.color.muted'))
                      .maxLines(1)
                    if (freeCardSubtitle(chapter, this.segmentUnit) !== '') {
                      Text(freeCardSubtitle(chapter, this.segmentUnit))
                        .fontFamily(this.fonts.name)
                        .fontSize(FS_BODY)
                        .fontWeight(this.counts.has(chapter.id) ? FontWeight.Medium : FontWeight.Normal)
                        .fontColor(this.counts.has(chapter.id) ? $r('app.color.ink') : $r('app.color.text'))
                        .maxLines(this.pickerLayout() === 'ONE_COLUMN_CARDS' ? 2 : 1)
                        .textOverflow({ overflow: TextOverflow.Ellipsis })
                    }
                  }
                  .width('100%')
                  .alignItems(HorizontalAlign.Start)
                  .justifyContent(FlexAlign.Center)
                }
                .id(`free-chapter-${chapter.ordinal}`)
                .layoutWeight(1)
                .height(stackedAt(textScaleSignal.fontScale) ? undefined : FREE_CARD_HEIGHT)
                .constraintSize({ minHeight: MIN_TOUCH })
                .padding({ left: 12, right: 12, top: 7, bottom: 7 })
                .borderRadius(RADIUS_CARD)
                .attributeModifier(new ChoiceFrame(this.counts.has(chapter.id), RADIUS_CARD, false, false,
                  $r('app.color.surface'), $r('app.color.card_border'), 0.75, 0.75, $r('app.color.ink_border_btn')))
                .accessibilityText(`${chapterLabel(chapter.ordinal, chapter.title, this.segmentUnit)}，${this.counts.has(chapter.id) ? '已选中' : '未选'}`)
                .enabled(!this.busy && this.view === 'EDIT')
                .onClick((): void => { this.toggleChapterTile(chapter); })
              }
            }, (chapter: ChapterChoice): string => chapter.id)
            ForEach(this.trailingBlanks(row.length), (): void => {
              Row().layoutWeight(1)
            }, (slot: number): string => `blank-${slot}`)
          }.width('100%')
        }, (row: ChapterChoice[]): string => `${this.pickerLayout()}-${row[0].id}`)
      }.width('100%')
    }.id('free-chapter-grid').width('100%').height(stackedAt(textScaleSignal.fontScale) ? undefined : this.gridHeight())
      .scrollable(stackedAt(textScaleSignal.fontScale) ? ScrollDirection.None : ScrollDirection.Vertical)
      .scrollBar(BarState.Off).edgeEffect(EdgeEffect.Spring).align(Alignment.Top)
      // 不画滚动条：还有下文的一侧淡出，滚到尽头恢复清晰
      .fadingEdge(!stackedAt(textScaleSignal.fontScale), { fadingEdgeLength: LengthMetrics.vp(SPACE_L) })
    // 品目牌与下方裸排已选列表形态反差已足够清晰，不加硬分隔线破坏底部羽化，以 SPACE_M 留白自然分界。
    Scroll(this.listScroller) {
      Column() {
        if (this.selectedChapters.length === 0) {
          Text('未选品目').fontSize(FS_BODY).fontColor($r('app.color.muted')).padding({ top: 16, bottom: 16 })
            .transition(rowEnterExitEffect())
        }
        ForEach(this.selectedChapters, (chapter: ChapterChoice, index: number): void => {
          Flex({ direction: stackedAt(textScaleSignal.fontScale) ? FlexDirection.Column : FlexDirection.Row,
            alignItems: ItemAlign.Center }) {
            if (this.longTitles) {
              Column({ space: SPACE_XS }) {
                Text(chapterHeadLabel(chapter.ordinal, this.segmentUnit))
                  .fontFamily(this.fonts.name)
                  .fontSize(FS_BODY)
                  .fontWeight(FontWeight.Medium)
                  .fontColor($r('app.color.text'))
                  .textAlign(TextAlign.Start)
                if (chapter.title !== '') {
                  Text(chapter.title)
                    .fontSize(FS_META)
                    .fontColor($r('app.color.muted'))
                    .maxLines(stackedAt(textScaleSignal.fontScale) ? 2 : 1)
                    .textOverflow({ overflow: TextOverflow.Ellipsis })
                    .textAlign(TextAlign.Start)
                }
              }
              .alignItems(HorizontalAlign.Start)
              .layoutWeight(stackedAt(textScaleSignal.fontScale) ? 0 : 1)
              .width(stackedAt(textScaleSignal.fontScale) ? '100%' : undefined)
              .accessibilityGroup(true)
              .accessibilityText(chapterLabel(chapter.ordinal, chapter.title, this.segmentUnit))
            } else {
              Text(chapterLabel(chapter.ordinal, chapter.title, this.segmentUnit))
                .fontFamily(this.fonts.name)
                .fontSize(FS_BODY)
                .fontColor($r('app.color.text'))
                .maxLines(stackedAt(textScaleSignal.fontScale) ? 3 : 2)
                .textOverflow({ overflow: TextOverflow.Ellipsis })
                .layoutWeight(stackedAt(textScaleSignal.fontScale) ? 0 : 1)
                .textAlign(TextAlign.Start)
            }
            if (stackedAt(textScaleSignal.fontScale)) {
              Text(`${this.counts.get(chapter.id) ?? 1}`).id(`free-count-${chapter.ordinal}`)
                .fontSize(FS_BODY).fontWeight(FontWeight.Medium).fontColor($r('app.color.text'))
            }
            Row({ space: stackedAt(textScaleSignal.fontScale) ? SPACE_L : 0 }) {
              Button({ type: ButtonType.Circle }) {
                Icon({
                  path: 'M5 12 L19 12',
                  color: (this.counts.get(chapter.id) ?? 1) > 1 ? $r('app.color.text') : $r('app.color.muted'),
                  iconSize: 16,
                })
              }.id(`free-minus-${chapter.ordinal}`).width(stackedAt(textScaleSignal.fontScale) ? STEPPER_LARGE : 36)
                .height(stackedAt(textScaleSignal.fontScale) ? STEPPER_LARGE : BUTTON_HEIGHT)
                .border({ width: stackedAt(textScaleSignal.fontScale) ? 1 : 0, color: $r('app.color.control'), radius: stackedAt(textScaleSignal.fontScale) ? STEPPER_LARGE / 2 : undefined })
                .fontSize(FS_VALUE).fontColor($r('app.color.text')).backgroundColor(Color.Transparent)
                .accessibilityText(`${chapterLabel(chapter.ordinal, chapter.title, this.segmentUnit)}减少一次`)
                .responseRegion(stackedAt(textScaleSignal.fontScale)
                  ? { x: 0, y: 0, width: '100%', height: '100%' } : TOUCH_REGION)
                .enabled(!this.busy && this.view === 'EDIT' && (this.counts.get(chapter.id) ?? 1) > 1)
                .onClick((): void => { this.flow?.step(chapter.id, -1); })
              if (!stackedAt(textScaleSignal.fontScale)) {
                Text(`${this.counts.get(chapter.id) ?? 1}`).id(`free-count-${chapter.ordinal}`)
                  .fontSize(FS_BODY).fontWeight(FontWeight.Medium).fontColor($r('app.color.text'))
                  .constraintSize({ minWidth: 24 }).textAlign(TextAlign.Center)
              }
              Button({ type: ButtonType.Circle }) {
                Icon({ path: ICON_PLUS, color: $r('app.color.text'), iconSize: 16 })
              }.id(`free-plus-${chapter.ordinal}`).width(stackedAt(textScaleSignal.fontScale) ? STEPPER_LARGE : 36)
                .height(stackedAt(textScaleSignal.fontScale) ? STEPPER_LARGE : BUTTON_HEIGHT)
                .border({ width: stackedAt(textScaleSignal.fontScale) ? 1 : 0, color: $r('app.color.control'), radius: stackedAt(textScaleSignal.fontScale) ? STEPPER_LARGE / 2 : undefined })
                .fontSize(FS_VALUE).fontColor($r('app.color.text')).backgroundColor(Color.Transparent)
                .accessibilityText(`${chapterLabel(chapter.ordinal, chapter.title, this.segmentUnit)}增加一次`)
                .responseRegion(stackedAt(textScaleSignal.fontScale)
                  ? { x: 0, y: 0, width: '100%', height: '100%' } : TOUCH_REGION).enabled(!this.busy && this.view === 'EDIT')
                .onClick((): void => { this.flow?.step(chapter.id, 1); })
            }.width(stackedAt(textScaleSignal.fontScale) ? '100%' : undefined)
              .height(stackedAt(textScaleSignal.fontScale) ? undefined : BUTTON_HEIGHT)
              .padding(stackedAt(textScaleSignal.fontScale) ? 0 : { left: 2, right: 2 })
              .borderRadius(stackedAt(textScaleSignal.fontScale) ? 0 : RADIUS_PILL)
              .backgroundColor(stackedAt(textScaleSignal.fontScale) ? Color.Transparent : $r('app.color.surface'))
              .border(stackedAt(textScaleSignal.fontScale)
                ? { width: 0 }
                : { width: 0.75, color: $r('app.color.card_border'), radius: RADIUS_PILL })
              .justifyContent(FlexAlign.Center)
              .alignItems(VerticalAlign.Center)
              .flexShrink(0)
              .margin({ left: stackedAt(textScaleSignal.fontScale) ? 0 : SPACE_S })
          }.id(`free-row-${chapter.ordinal}`).width('100%')
            .padding({ top: 6, bottom: 6 })
            // 分隔线只画在行与行之间：列表结尾不留横线，滚到底撤掉渐隐时也不会冒出一条线
            // 线画在除第一行外每行的上沿：不依赖行号，行增减时保留原节点，补位动画不闪
            .border({ width: { top: this.selectedChapters[0]?.id === chapter.id ? 0 : 1 }, color: $r('app.color.rule') })
            .onAreaChange((): void => this.reveal(chapter))
            .transition(rowEnterExitEffect())
        }, (chapter: ChapterChoice): string => chapter.id)
      }.width('100%').alignItems(HorizontalAlign.Start)
    }.id('free-selected-list').width('100%').height(stackedAt(textScaleSignal.fontScale) ? undefined : SELECTED_LIST_HEIGHT)
      .fadingEdge(!stackedAt(textScaleSignal.fontScale), { fadingEdgeLength: LengthMetrics.vp(SPACE_L) })
      .scrollable(stackedAt(textScaleSignal.fontScale) ? ScrollDirection.None : ScrollDirection.Vertical)
      .scrollBar(BarState.Off).align(Alignment.Top).margin({ top: SPACE_M }).edgeEffect(EdgeEffect.Spring)
  }

  @Builder
  editorContent(): void {
    Column() {
      // 切经本机读取极快，不在已有经典列表上方闪插一行「正在读取…」顶跳布局；仅首次加载或保存/删除时显示。
      if (this.busy && (this.scriptures.length === 0 || this.busyLabel !== '正在读取…')) {
        Text(this.busyLabel).fontSize(FS_NOTE).fontColor($r('app.color.muted')).margin({ bottom: SPACE_S })
      }
      if (this.empty) {
        Text(FREE_EMPTY_LIBRARY)
          .fontSize(FS_BODY).fontColor($r('app.color.muted')).margin({ bottom: SPACE_M })
        OutlineWideButton({
          label: '新建经典', icon: ICON_PLUS, buttonId: 'free-create-scripture',
          onTap: (): void => { this.onCreateScripture(this.session); },
        })
      } else if (this.scriptures.length > 0) {
        this.scriptureChoices()
        Column() {
          this.chapterChoices()
        }
        .width('100%')
        .translate({ x: this.tabOffset })
        .opacity(this.tabOpacity)
        .clip(true)
        if (stackedAt(textScaleSignal.fontScale)) {
          SegmentLine({ segments: freeCaptionSegments(this.totalText), fontSize: FS_BODY,
            fontColor: $r('app.color.muted') }).margin({ top: SPACE_M, bottom: SPACE_M })
        } else {
          Text() {
            Span(this.totalText).fontColor($r('app.color.text')).fontWeight(FontWeight.Medium)
            Span(' · 不计入顺序通读').fontColor($r('app.color.muted'))
          }
          .fontSize(FS_NOTE)
          .margin({ top: SPACE_M, bottom: SPACE_M })
        }
        Button(this.action.label).id('free-save').width('100%')
          .height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
          .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
          .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_VALUE })
          .padding(stackedAt(textScaleSignal.fontScale) ? { left: 16, right: 16, top: 12, bottom: 12 } : undefined)
          .fontSize(FS_VALUE).fontWeight(FontWeight.Medium).borderRadius(RADIUS_PILL)
          .fontColor(this.canSave() ? $r('app.color.on_ink') : $r('app.color.text'))
          .backgroundColor(this.canSave() ? $r('app.color.ink_fill') : $r('app.color.soft_btn'))
          .enabled(this.canSave())
          .onClick((): void => { this.flow?.primary(); })
      }
      if (this.failure !== null && this.view !== 'CONFIRM_DELETE') {
        LoadFailure({
          message: this.failure,
          retryId: 'record-retry',
          showRetry: this.canRetry,
          canRetry: !this.busy,
          onRetry: (): void => { this.flow?.retry(); },
        }).margin({ top: SPACE_M })
      }
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
    .opacity(this.view === 'CONFIRM_DELETE' ? 0 : 1)
    .animation({ duration: motionReduced() ? 0 : 180, curve: Curve.FastOutSlowIn })
    .hitTestBehavior(this.view === 'CONFIRM_DELETE' ? HitTestMode.None : HitTestMode.Default)
    .enabled(this.view === 'EDIT')
  }

  @Builder
  body(): void {
    // 方案 2 零跳动整面淡切：删除确认叠放在锁定高度的 Stack 中央。
    Stack({ alignContent: Alignment.Center }) {
      this.editorContent()
      if (this.view === 'CONFIRM_DELETE') {
        SheetDeleteConfirm({
          title: freeDeleteTitle(this.date, this.today, this.existingInstances),
          note: freeDeleteNote(this.existingInstances),
          confirmId: 'record-delete-confirm',
          cancelId: 'record-delete-cancel',
          canAct: !this.busy,
          failure: this.failure,
          onCancel: (): void => { this.flow?.cancelDelete(); },
          onConfirm: (): void => { this.flow?.confirmDelete(); },
        })
      }
    }
    .width('100%')
  }

  build() {
    if (stackedAt(textScaleSignal.fontScale)) {
      Column() {
        Column() { this.header() }.width('100%').alignItems(HorizontalAlign.Start).padding({ left: GUTTER, right: GUTTER })
        // 标题留在滚动区外，左右 GUTTER 放进滚动区内避免内部细边框紧贴 Scroll 边界被裁切。
        Scroll() {
          Column() { this.body() }.width('100%').alignItems(HorizontalAlign.Start)
            .padding({ left: GUTTER, right: GUTTER, bottom: 24 })
        }.id('free-scroll').width('100%').scrollBar(BarState.Off).edgeEffect(EdgeEffect.Spring).align(Alignment.Top)
          .layoutWeight(1)
      }.width('100%').height('100%').alignItems(HorizontalAlign.Start)
        .padding({ top: 24, bottom: 28 })
    } else {
      Column() {
        this.header()
        this.body()
      }.width('100%').alignItems(HorizontalAlign.Start)
        .padding({ top: 24, left: GUTTER, right: GUTTER, bottom: 28 })
    }
  }
}
