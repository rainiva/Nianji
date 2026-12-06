import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { motionReduced } from '../../infrastructure/Feedback';
import { LengthMetrics, window } from '@kit.ArkUI';
import type { DayTask, DayView } from '../../application/DayQueryService';
import type { SequencePreview } from '../../application/SequenceService';
import { appServices } from '../../infrastructure/AppServices';
import { textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import { SaveAction } from '../../presentation/RecordPanel';
import {
  impactActions, ImpactActions, ImpactView, parseChapters, sequenceDeleteTitle, sequenceTitleSegments, SequencePicker,
  SequencePickerBook, SequenceChapterChip
} from '../../presentation/SequencePanel';
import { SequenceSheetFlow, SequenceSheetState, SheetView } from '../../presentation/SequenceSheetFlow';
import { Icon, ICON_CLOSE, ICON_PLUS, ICON_TRASH } from '../Icon';
import { SheetDeleteConfirm } from '../form/ConfirmSheet';
import { ImpactPreview, ImpactTitle } from '../record/ImpactPreview';
import { appearEffect, expandAnimation } from '../Motion';
import {
  ChoiceFrame, LoadFailure, revealInScroll, SegmentLine
} from '../form/FormParts';
import {
  BUTTON_HEIGHT, CHIP_GRID_HEIGHT, CHIP_PITCH, FS_BODY, FS_NOTE, FS_SECTION, FS_VALUE, GUTTER, MIN_TOUCH,
  RADIUS_FIELD, RADIUS_PILL, SPACE_L, SPACE_M, SPACE_S, SPACE_XS, TOUCH_REGION, WIDE_BUTTON_HEIGHT
} from '../Theme';

/**
 * 顺序通读记录面板（宣纸通底 + 5 列均分润玉浮牌 + 去套娃裸排步进直输 + 右上角静音删除）：
 * 界面只绑定展示层状态机并渲染；窗口与键盘监听由页面持有。
 */
@ComponentV2
export struct SequenceSheet {
  @Local fonts: FontSignal = fontSignal;
  @Require @Param task: DayTask;
  @Require @Param date: string;
  @Require @Param today: string;
  @Require @Param titles: string[];
  @Require @Param scriptureTitle: string;
  @Require @Param session: number;
  @Event onDone: (saved: boolean, session: number, taskId: string) => void =
    (saved: boolean, session: number, taskId: string): void => {};
  @Event onSwitchToFree: (date: string, scriptureId: string, session: number) => void =
    (date: string, scriptureId: string, session: number): void => {};
  @Local view: SheetView = 'EDIT';
  @Local quantityText: string = '';
  @Local inputFocused: boolean = false;
  @Local showNextBook: boolean = false;
  @Local conflicts: string[] = [];
  @Local busy: boolean = false;
  @Local busyLabel: string = '';
  @Local failure: string | null = null;
  @Local canRetry: boolean = false;
  @Local renderedValue: number | null = null;
  @Local renderedAction: SaveAction = { label: '', enabled: false, danger: false };
  @Local renderedImpact: ImpactView | null = null;
  @Local renderedPicker: SequencePicker | null = null;
  @Local deleteNote: string = '';
  @Local keyboardHeight: number = 0;
  private flow: SequenceSheetFlow | null = null;
  private alive: boolean = true;
  private appWindow: window.Window | null = null;
  private chapterScroller: Scroller = new Scroller();
  private startScrolled: boolean = false;
  private onKeyboard = (height: number): void => {
    this.keyboardHeight = this.getUIContext().px2vp(height);
  };

  aboutToAppear(): void {
    this.alive = true;
    this.flow = new SequenceSheetFlow({
      task: this.task, date: this.date, today: this.today, titles: this.titles,
      scriptureTitle: this.scriptureTitle, session: this.session,
    }, {
      previewDay: async (taskId: string, date: string, quantity: number): Promise<SequencePreview> => {
        const services = await appServices();
        return services.sequences.previewDay(taskId, date, quantity);
      },
      confirmEdit: async (preview: SequencePreview, reaffirmed: boolean): Promise<void> => {
        const services = await appServices();
        await services.sequences.confirmEdit(preview, reaffirmed);
      },
      dayView: async (date: string): Promise<DayView> => {
        const services = await appServices();
        return services.days.dayView(date);
      },
    }, (saved: boolean, session: number, taskId: string): void => {
      this.inputFocused = false;
      this.onDone(saved, session, taskId);
    },
    (state: SequenceSheetState): void => {
      // 普通 TS 状态不能深层观察；逐字段替换 @Local 保证异步结果触发渲染。
      this.view = state.view;
      this.quantityText = state.quantityText;
      this.conflicts = state.conflicts;
      this.busy = state.busy;
      this.busyLabel = state.busyText;
      this.failure = state.failure;
      this.canRetry = state.canRetry;
      this.renderedValue = state.value;
      this.renderedAction = state.action;
      this.renderedImpact = state.impact;
      this.renderedPicker = state.picker;
      this.deleteNote = state.deleteNote;
      if (state.picker !== null && state.picker.spansNextBook) this.showNextBook = true;
    }, (date: string, scriptureId: string): void => {
      this.inputFocused = false;
      this.onSwitchToFree(date, scriptureId, this.session);
    });
    window.getLastWindow(this.getUIContext().getHostContext() as Context).then((win: window.Window): void => {
      if (!this.alive) return;
      this.appWindow = win;
      win.on('keyboardHeightChange', this.onKeyboard);
    });
    this.flow.start();
  }

  aboutToDisappear(): void {
    this.inputFocused = false;
    this.alive = false;
    this.flow?.dispose();
    if (this.appWindow !== null) this.appWindow.off('keyboardHeightChange', this.onKeyboard);
  }

  private close(): void {
    this.inputFocused = false;
    this.alive = false;
    this.flow?.close();
  }

  private value(): number | null { return this.renderedValue; }
  private saveAction(): SaveAction { return this.renderedAction; }
  private changeQuantity(text: string): void { this.flow?.changeQuantity(text); }
  private save(): void { this.flow?.save(); }
  private remove(): void { this.flow?.remove(); }
  private confirmImpact(): void { this.flow?.confirmImpact(); }
  private refresh(): void { this.flow?.refresh(); }
  private back(): void { this.flow?.back(); }
  private retry(): void { this.flow?.retry(); }
  private impact(): ImpactView | null { return this.renderedImpact; }

  private inImpact(): boolean {
    return this.view === 'IMPACT' || this.view === 'STALE';
  }

  private nextBookVisible(): boolean {
    return this.showNextBook || (this.renderedPicker?.spansNextBook ?? false);
  }

  private visibleBooks(): SequencePickerBook[] {
    if (this.renderedPicker === null) return [];
    return this.nextBookVisible() ? this.renderedPicker.books : [this.renderedPicker.books[0]];
  }

  private chapterRows(chapters: SequenceChapterChip[]): SequenceChapterChip[][] {
    const rows: SequenceChapterChip[][] = [];
    for (let i: number = 0; i < chapters.length; i += 5) {
      rows.push(chapters.slice(i, i + 5));
    }
    return rows;
  }

  private trailingBlanks(count: number): number[] {
    const blanks: number[] = [];
    for (let i: number = count; i < 5; i++) blanks.push(i);
    return blanks;
  }

  /** 短经（≤ 15 品）常态不限死三行高度也关闭假渐隐；长经或展开下一部封顶 3 行开启真实 fadingEdge。 */
  private gridHeight(): number {
    const picker = this.renderedPicker;
    const count = picker !== null ? picker.chapterCount : this.titles.length;
    if (picker !== null && this.nextBookVisible()) return CHIP_GRID_HEIGHT;
    const rows = Math.max(1, Math.ceil(Math.max(1, count) / 5));
    return Math.min(CHIP_GRID_HEIGHT, rows * CHIP_PITCH - SPACE_S);
  }

  /** 常规字号核对行左栏固定容纳主行与单行品名，避免跨品、报错或清空时半屏面板上下跳动。 */
  private summaryMinHeight(): number {
    return Math.max(44, Math.ceil((FS_VALUE + FS_NOTE) * textScaleSignal.fontScale * 1.35 + SPACE_XS));
  }

  private gridNeedsFade(): boolean {
    const picker = this.renderedPicker;
    if (picker === null || stackedAt(textScaleSignal.fontScale)) return false;
    return this.nextBookVisible() || picker.chapterCount > 15;
  }

  private scrollToStart(): void {
    if (this.startScrolled || this.renderedPicker === null) return;
    const start = this.renderedPicker.books[0].chapters.findIndex((chip: SequenceChapterChip): boolean => chip.start);
    if (start >= 0) {
      this.chapterScroller.scrollTo({ xOffset: 0, yOffset: Math.floor(start / 5) * CHIP_PITCH });
    }
    this.startScrolled = true;
  }

  private toggleNextBook(): void {
    const opening = !this.showNextBook;
    this.getUIContext().animateTo(expandAnimation(), (): void => {
      this.showNextBook = opening;
    });
    if (opening && this.renderedPicker !== null) {
      const currentRows = Math.ceil(this.renderedPicker.chapterCount / 5);
      setTimeout((): void => {
        if (!this.alive) return;
        this.chapterScroller.scrollTo({ xOffset: 0, yOffset: Math.max(0, (currentRows - 1) * CHIP_PITCH), animation: !motionReduced() });
      }, 60);
    }
  }

  private canSave(): boolean {
    return this.saveAction().enabled && !this.busy && this.view === 'EDIT';
  }

  @Builder
  header(): void {
    Row() {
      Column() {
        if (stackedAt(textScaleSignal.fontScale)) {
          SegmentLine({ segments: sequenceTitleSegments(this.date, this.today, this.task.unit), fontSize: FS_NOTE,
            fontColor: $r('app.color.muted') })
        } else {
          Text(sequenceTitleSegments(this.date, this.today, this.task.unit).join(' '))
            .fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        }
        // 同一部经可建多项顺序通读，标题用日课名；经名不同时在下方注明。影响预览时日课名退居次要小字。
        Text(this.task.name).id('record-title').fontFamily(this.fonts.name)
          .fontSize(this.inImpact() ? FS_NOTE : FS_SECTION)
          .fontColor(this.inImpact() ? $r('app.color.muted') : $r('app.color.text'))
          .margin({ top: SPACE_XS, bottom: this.task.name === this.scriptureTitle ? (this.inImpact() ? SPACE_S : SPACE_M) : 0 })
        if (this.task.name !== this.scriptureTitle) {
          Text(this.scriptureTitle).fontFamily(this.fonts.name).fontSize(FS_NOTE)
            .fontColor($r('app.color.muted')).margin({ top: SPACE_XS, bottom: this.inImpact() ? SPACE_S : SPACE_M })
        }
      }.alignItems(HorizontalAlign.Start).layoutWeight(1)
      Row() {
        if (this.task.actual !== null && this.view === 'EDIT') {
          Button({ type: ButtonType.Circle }) {
            Icon({ fixed: true, path: ICON_TRASH, color: $r('app.color.muted') })
          }
          .id('record-delete-trigger')
          .width(MIN_TOUCH)
          .height(MIN_TOUCH)
          .backgroundColor(Color.Transparent)
          .accessibilityText('删除当天记录')
          .enabled(!this.busy)
          .onClick((): void => {
            this.inputFocused = false;
            this.getUIContext().animateTo(expandAnimation(), (): void => { this.flow?.requestDelete(); });
          })
        }
        Button({ type: ButtonType.Circle }) {
          Icon({ fixed: true, path: ICON_CLOSE, color: $r('app.color.text') })
        }
        .id('record-close').width(MIN_TOUCH).height(MIN_TOUCH)
        .backgroundColor(Color.Transparent).accessibilityText('关闭').onClick((): void => this.close())
      }
      .margin({ top: -12, right: -12 })
      .flexShrink(0)
    }.width('100%').alignItems(VerticalAlign.Top)
  }

  @Builder
  chapterGrid(): void {
    if (this.renderedPicker !== null) {
      Flex({ direction: stackedAt(textScaleSignal.fontScale) ? FlexDirection.Column : FlexDirection.Row,
        alignItems: stackedAt(textScaleSignal.fontScale) ? ItemAlign.Start : ItemAlign.Center,
        justifyContent: FlexAlign.SpaceBetween,
        space: { main: LengthMetrics.vp(SPACE_S) } }) {
        Text(`第 ${this.renderedPicker.startBook} 部 · 第 ${this.renderedPicker.startChapter} ${this.task.unit}起`)
          .fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        if (!this.renderedPicker.spansNextBook) {
          Button(this.showNextBook
            ? `收起第 ${this.renderedPicker.nextBookNumber} 部`
            : `+ 续读第 ${this.renderedPicker.nextBookNumber} 部`)
            .id('sequence-next-book-toggle')
            .height(stackedAt(textScaleSignal.fontScale) ? undefined : BUTTON_HEIGHT)
            .constraintSize({ minHeight: stackedAt(textScaleSignal.fontScale) ? MIN_TOUCH : BUTTON_HEIGHT })
            .padding({ left: 6, right: 0 })
            .fontSize(FS_NOTE)
            .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_NOTE })
            .fontColor($r('app.color.muted'))
            .backgroundColor(Color.Transparent)
            .responseRegion(stackedAt(textScaleSignal.fontScale)
              ? { x: 0, y: 0, width: '100%', height: '100%' } : TOUCH_REGION)
            .enabled(!this.busy && this.view === 'EDIT')
            .onClick((): void => this.toggleNextBook())
        }
      }
      .width('100%')
      .constraintSize({ minHeight: stackedAt(textScaleSignal.fontScale) ? 0 : BUTTON_HEIGHT })
      .margin({ bottom: SPACE_S })

      Scroll(this.chapterScroller) {
        Column({ space: SPACE_S }) {
          ForEach(this.visibleBooks(), (book: SequencePickerBook, bookIndex: number): void => {
            if (bookIndex === 1) {
              Text(book.heading)
                .fontSize(FS_NOTE)
                .fontWeight(FontWeight.Medium)
                .fontColor($r('app.color.label'))
                .width('100%')
                .margin({ top: SPACE_S })
            }
            ForEach(this.chapterRows(book.chapters), (row: SequenceChapterChip[]): void => {
              Row({ space: SPACE_S }) {
                ForEach(row, (chip: SequenceChapterChip): void => {
                  Button(`${chip.ordinal}`)
                    .id(chip.id)
                    .layoutWeight(1)
                    .height(stackedAt(textScaleSignal.fontScale) ? undefined : MIN_TOUCH)
                    .constraintSize({ minHeight: MIN_TOUCH })
                    .padding(0)
                    .fontSize(FS_BODY)
                    .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
                    .borderRadius(RADIUS_FIELD)
                    .fontColor(chip.selected ? $r('app.color.ink') : $r('app.color.text'))
                    .fontWeight(chip.selected ? FontWeight.Medium : FontWeight.Normal)
                    .attributeModifier(new ChoiceFrame(chip.selected, RADIUS_FIELD, chip.end, false,
                      $r('app.color.surface'), $r('app.color.card_border'), 0.75, 0.75, $r('app.color.ink_border_btn')))
                    .opacity(chip.state === 'READ' ? 0.38 : 1)
                    .accessibilityText(chip.accessibility)
                    .accessibilityDescription(chip.end ? '读到这里' : (chip.start ? '当天起点' : ''))
                    .enabled(chip.state !== 'READ' && !this.busy && this.view === 'EDIT')
                    .onClick((): void => {
                      this.flow?.selectChapter(chip);
                      if (this.gridNeedsFade()) {
                        revealInScroll(this.getUIContext(), this.chapterScroller, 'sequence-grid', chip.id, this.gridHeight());
                      }
                    })
                }, (chip: SequenceChapterChip): string => chip.id)
                ForEach(this.trailingBlanks(row.length), (): void => {
                  Row().layoutWeight(1)
                }, (slot: number): string => `blank-${slot}`)
              }.width('100%')
            }, (row: SequenceChapterChip[]): string => `${row[0].id}:${this.renderedValue}`)
          }, (book: SequencePickerBook): string => `${book.heading}:${this.renderedValue}:${book.chapters[0].quantity}`)
        }.width('100%').alignItems(HorizontalAlign.Start)
      }
      .id('sequence-grid')
      .width('100%')
      .height(stackedAt(textScaleSignal.fontScale) ? undefined : this.gridHeight())
      .scrollable(stackedAt(textScaleSignal.fontScale) ? ScrollDirection.None : (this.gridNeedsFade() ? ScrollDirection.Vertical : ScrollDirection.None))
      .fadingEdge(this.gridNeedsFade(), { fadingEdgeLength: LengthMetrics.vp(SPACE_L) })
      .scrollBar(BarState.Off)
      .edgeEffect(EdgeEffect.Spring)
      .align(Alignment.Top)
      .nestedScroll({ scrollForward: NestedScrollMode.PARENT_FIRST, scrollBackward: NestedScrollMode.SELF_FIRST })
      .onAreaChange((): void => { this.scrollToStart(); })
    } else if (this.failure === null) {
      Column() {
        Text('正在推算…').fontSize(FS_BODY).fontColor($r('app.color.muted'))
      }
      .width('100%')
      .height(stackedAt(textScaleSignal.fontScale) ? CHIP_GRID_HEIGHT : this.gridHeight() + BUTTON_HEIGHT + SPACE_S)
      .justifyContent(FlexAlign.Center)
      .alignItems(HorizontalAlign.Start)
    }
  }

  @Builder
  stepperCapsule(): void {
    Row() {
      Button({ type: ButtonType.Circle }) {
        Icon({ path: 'M5 12 L19 12', color: (this.value() ?? 0) > 1 ? $r('app.color.text') : $r('app.color.muted'), iconSize: 18 })
      }
      .id('sequence-minus')
      .width(40)
      .height(44)
      .backgroundColor(Color.Transparent)
      .accessibilityText(`减少一${this.task.unit}`)
      .enabled(!this.busy && this.view === 'EDIT' && (this.value() ?? 0) > 1)
      .onClick((): void => { this.flow?.step(-1); })

      Row({ space: SPACE_XS }) {
        Column() {
          TextInput({ text: this.quantityText })
            .id('sequence-count')
            .type(InputType.Number)
            .fontSize(FS_VALUE)
            .fontWeight(FontWeight.Medium)
            .textAlign(TextAlign.Center)
            .fontColor($r('app.color.text'))
            .caretColor($r('app.color.ink'))
            .backgroundColor(Color.Transparent)
            .borderRadius(0)
            .width(stackedAt(textScaleSignal.fontScale) ? Math.round(42 * Math.min(1.6, textScaleSignal.fontScale)) : 42)
            .height(stackedAt(textScaleSignal.fontScale) ? Math.round(FS_VALUE * textScaleSignal.fontScale + 20) : 34)
            .padding(0)
            .accessibilityText(this.quantityText === '' ? '未填数量，点此输入当天总数'
              : `共${this.quantityText}${this.task.unit}，点此输入当天总数`)
            .onFocus((): void => { this.inputFocused = true; })
            .onBlur((): void => { this.inputFocused = false; })
            .onDisAppear((): void => { this.inputFocused = false; })
            .enabled(!this.busy && this.view === 'EDIT')
            .onChange((text: string): void => this.changeQuantity(text))
          Row()
            .width(30)
            .height(1)
            .border({ width: { bottom: 1 }, color: this.inputFocused ? $r('app.color.ink') : $r('app.color.rule') })
        }
        .alignItems(HorizontalAlign.Center)
        Text(this.task.unit).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
      }
      .alignItems(VerticalAlign.Center)

      Button({ type: ButtonType.Circle }) {
        Icon({ path: ICON_PLUS, color: $r('app.color.text'), iconSize: 18 })
      }
      .id('sequence-plus')
      .width(40)
      .height(44)
      .backgroundColor(Color.Transparent)
      .accessibilityText(`增加一${this.task.unit}`)
      .enabled(!this.busy && this.view === 'EDIT')
      .onClick((): void => { this.flow?.step(1); })
    }
    .height(stackedAt(textScaleSignal.fontScale) ? Math.max(44, Math.round(FS_VALUE * textScaleSignal.fontScale + 30)) : 44)
    .padding({ left: 2, right: 2 })
    .borderRadius(RADIUS_PILL)
    .backgroundColor($r('app.color.surface'))
    .border({ width: 1, color: this.inputFocused ? $r('app.color.ink') : $r('app.color.card_border'), radius: RADIUS_PILL })
    .flexShrink(0)
  }

  @Builder
  editorContent(): void {
    Column() {
      this.chapterGrid()

      // 去套娃裸排核对行：左品目区间（读完一部金字同行轻点）+ 副行品名，右单枚润玉步进兼直输胶囊。
      Flex({ direction: stackedAt(textScaleSignal.fontScale) ? FlexDirection.Column : FlexDirection.Row,
        alignItems: stackedAt(textScaleSignal.fontScale) ? ItemAlign.Start : ItemAlign.Center,
        justifyContent: FlexAlign.SpaceBetween,
        space: { main: LengthMetrics.vp(SPACE_M) } }) {
        Column({ space: SPACE_XS }) {
          if (parseChapters(this.quantityText, this.task.actual !== null).error !== null) {
            Text(parseChapters(this.quantityText, this.task.actual !== null).error ?? '')
              .fontSize(FS_NOTE).fontColor($r('app.color.danger'))
              .maxLines(stackedAt(textScaleSignal.fontScale) ? 3 : 1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
          } else if (this.value() !== null && this.value() !== 0) {
            if (stackedAt(textScaleSignal.fontScale)) {
              Flex({ wrap: FlexWrap.Wrap, alignItems: ItemAlign.Baseline, space: { main: LengthMetrics.vp(SPACE_XS) } }) {
                Text(this.renderedPicker?.range ?? '')
                  .fontSize(FS_VALUE)
                  .fontWeight(FontWeight.Medium)
                  .fontColor($r('app.color.text'))
                if ((this.renderedPicker?.finished ?? '') !== '') {
                  Text(`· ${this.renderedPicker?.finished ?? ''}`)
                    .fontSize(FS_NOTE)
                    .fontWeight(FontWeight.Medium)
                    .fontColor($r('app.color.gold_text'))
                }
              }
            } else {
              Text() {
                Span(this.renderedPicker?.range ?? '')
                  .fontWeight(FontWeight.Medium)
                  .fontColor($r('app.color.text'))
                if ((this.renderedPicker?.finished ?? '') !== '') {
                  Span(` · ${this.renderedPicker?.finished ?? ''}`)
                    .fontSize(FS_NOTE)
                    .fontWeight(FontWeight.Medium)
                    .fontColor($r('app.color.gold_text'))
                }
              }
              .fontSize(FS_VALUE)
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
            }
            Text(this.renderedPicker?.titles ?? '')
              .fontSize(FS_NOTE)
              .fontColor($r('app.color.muted'))
              .maxLines(stackedAt(textScaleSignal.fontScale) ? 2 : 1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
          } else {
            Text(`点选品目或填写${this.task.unit}数`)
              .fontSize(FS_NOTE).fontColor($r('app.color.muted'))
              .maxLines(stackedAt(textScaleSignal.fontScale) ? 3 : 1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
          }
        }
        .justifyContent(FlexAlign.Center)
        .alignItems(HorizontalAlign.Start)
        .layoutWeight(stackedAt(textScaleSignal.fontScale) ? 0 : 1)
        .width(stackedAt(textScaleSignal.fontScale) ? '100%' : undefined)
        .constraintSize({ minHeight: stackedAt(textScaleSignal.fontScale) ? 0 : this.summaryMinHeight() })

        this.stepperCapsule()
      }
      .width('100%')
      .margin({ top: SPACE_M })

      Button(this.busy ? this.busyLabel : this.saveAction().label).id('sequence-save')
        .width('100%').height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
        .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
        .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_VALUE })
        .padding(stackedAt(textScaleSignal.fontScale) ? { left: 16, right: 16, top: 12, bottom: 12 } : undefined)
        .margin({ top: SPACE_L }).borderRadius(RADIUS_PILL)
        .fontSize(FS_VALUE).fontWeight(FontWeight.Medium)
        .fontColor(this.canSave() ? $r('app.color.on_ink') : $r('app.color.text'))
        .backgroundColor(this.canSave() ? $r('app.color.ink_fill') : $r('app.color.soft_btn'))
        .enabled(this.canSave())
        .onClick((): void => { this.save(); })
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
    .opacity(this.view === 'CONFIRM_DELETE' ? 0 : 1)
    .animation({ duration: motionReduced() ? 0 : 180, curve: Curve.FastOutSlowIn })
    .hitTestBehavior(this.view === 'CONFIRM_DELETE' ? HitTestMode.None : HitTestMode.Default)
    .enabled(this.view === 'EDIT')
  }

  @Builder
  editor(): void {
    // 方案 2 零跳动整面淡切：删除确认叠放在锁定高度的 Stack 中央。
    Stack({ alignContent: Alignment.Center }) {
      this.editorContent()
      if (this.view === 'CONFIRM_DELETE' && this.task.actual !== null) {
        SheetDeleteConfirm({
          title: sequenceDeleteTitle(this.date, this.today, this.task.actual, this.task.unit),
          note: this.deleteNote,
          confirmId: 'record-delete-confirm',
          cancelId: 'record-delete-cancel',
          canAct: !this.busy,
          failure: this.failure,
          onCancel: (): void => this.back(),
          onConfirm: (): void => { this.remove(); },
        })
      }
    }
    .width('100%')
  }

  private currentImpactActions(): ImpactActions {
    return impactActions(this.impact()?.needsReaffirmation ?? false);
  }

  @Builder
  impactStaleBanner(): void {
    if (this.view === 'STALE') {
      Row({ space: SPACE_S }) {
        Text('这条记录刚在别处更新过，请重新查看影响').fontSize(FS_BODY)
          .fontColor($r('app.color.text')).layoutWeight(1)
        Button('重新查看').id('impact-refresh').height(stackedAt(textScaleSignal.fontScale) ? undefined : MIN_TOUCH).constraintSize({ minHeight: MIN_TOUCH }).fontSize(FS_BODY)
        .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
          .fontColor($r('app.color.ink')).backgroundColor(Color.Transparent).enabled(!this.busy)
          .onClick((): void => { this.refresh(); })
      }.padding(14).borderRadius(RADIUS_FIELD).backgroundColor($r('app.color.notice')).margin({ bottom: SPACE_M })
        .transition(appearEffect())
    }
  }

  @Builder
  impactScrollBody(): void {
    if (this.impact() !== null) {
      Column() {
        ImpactPreview({ impact: this.renderedImpact as ImpactView, dimmed: this.view === 'STALE', summaryBg: $r('app.color.surface') })
        if (this.view === 'IMPACT' && this.impact()?.needsReaffirmation) {
          Button('改用自由选品记录').id('impact-free')
            .height(stackedAt(textScaleSignal.fontScale) ? undefined : MIN_TOUCH)
            .constraintSize({ minHeight: MIN_TOUCH })
            .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
            .padding({ left: 0, right: 8 })
            .fontSize(FS_BODY)
            .fontColor($r('app.color.ink')).backgroundColor(Color.Transparent).enabled(!this.busy)
            .margin({ top: SPACE_S })
            .onClick((): void => { this.flow?.switchToFree(); })
        }
      }.width('100%').alignItems(HorizontalAlign.Start)
    }
  }

  @Builder
  impactButtons(): void {
    if (this.impact() !== null) {
      Row({ space: SPACE_S }) {
        // 保留按钮自身标签供无障碍与 UI 测试读取；单行标签在空间不足时缩小。
        Button(this.currentImpactActions().confirm.label)
          .id('impact-confirm').accessibilityText(this.currentImpactActions().confirm.accessibility)
          .type(ButtonType.Capsule)
          .layoutWeight(1).height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
          .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
          .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
          .padding(stackedAt(textScaleSignal.fontScale) ? 12 : undefined)
          .fontSize(FS_BODY).fontWeight(FontWeight.Medium)
          .fontColor(this.currentImpactActions().confirm.tone === 'SOLID' ? $r('app.color.on_ink') : $r('app.color.ink'))
          .backgroundColor(this.currentImpactActions().confirm.tone === 'SOLID' ? $r('app.color.ink_fill') : Color.Transparent)
          .border({ width: this.currentImpactActions().confirm.tone === 'OUTLINE' ? 1 : 0,
            color: $r('app.color.ink'), radius: RADIUS_PILL })
          .enabled(!this.busy && this.view === 'IMPACT').onClick((): void => { this.confirmImpact(); })
        Button(this.currentImpactActions().back.label)
          .id('impact-back').accessibilityText(this.currentImpactActions().back.accessibility)
          .type(ButtonType.Capsule)
          .layoutWeight(1)
          .height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
          .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
          .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
          .padding(stackedAt(textScaleSignal.fontScale) ? 12 : undefined)
          .fontSize(FS_BODY).fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text'))
          .backgroundColor($r('app.color.soft_btn'))
          .enabled(!this.busy).onClick((): void => this.back())
      }.width('100%').margin({ top: SPACE_L })
    }
  }

  @Builder
  failureRow(): void {
    if (this.failure !== null && this.view !== 'CONFIRM_DELETE') {
      LoadFailure({
        message: this.failure,
        retryId: this.view === 'CONFLICT' ? 'conflict-retry' : 'record-retry',
        showRetry: this.canRetry || this.view === 'CONFLICT',
        canRetry: !this.busy,
        onRetry: (): void => {
          if (this.view === 'CONFLICT') this.flow?.retryConflict();
          else this.retry();
        },
      }).margin({ top: SPACE_M })
    }
  }

  @Builder
  body(): void {
    if (this.view === 'CONFLICT') {
      Text('这部经的顺序记录前后对不上，暂时不能修改').fontFamily(this.fonts.title)
        .fontSize(FS_SECTION).fontColor($r('app.color.text')).margin({ bottom: SPACE_M })
      Text('其他日课照常记录，已有记录都没有改动。').fontSize(FS_BODY).fontColor($r('app.color.text'))
      Text('可在设置里从备份恢复，或在帮助与反馈里告诉开发者。').fontSize(FS_BODY).fontColor($r('app.color.muted'))
        .margin({ top: SPACE_S })
      ForEach(this.conflicts, (text: string): void => {
        Text(text).fontSize(FS_BODY).fontColor($r('app.color.muted')).margin({ top: SPACE_M })
      }, (text: string): string => text)
    } else {
      this.editor()
    }
    this.failureRow()
  }

  build() {
    if (this.inImpact()) {
      Column() {
        Column() { this.header() }.width('100%')
        if (this.impact() !== null) {
          ImpactTitle({ title: (this.renderedImpact as ImpactView).title, subtitle: (this.renderedImpact as ImpactView).subtitle })
            .margin({ bottom: SPACE_M })
        }
        this.impactStaleBanner()
        Scroll() {
          this.impactScrollBody()
        }.id('sequence-scroll').width('100%').scrollBar(BarState.Off).edgeEffect(EdgeEffect.Spring).align(Alignment.Top)
          .layoutWeight(stackedAt(textScaleSignal.fontScale) ? 1 : 0)
          .constraintSize(stackedAt(textScaleSignal.fontScale) ? {} : { maxHeight: 320 })
        this.failureRow()
        this.impactButtons()
      }.width('100%').height(stackedAt(textScaleSignal.fontScale) ? '100%' : undefined)
        .alignItems(HorizontalAlign.Start)
        .padding({ top: 24, left: GUTTER, right: GUTTER, bottom: 28 })
    } else if (stackedAt(textScaleSignal.fontScale)) {
      Column() {
        Column() { this.header() }.width('100%').padding({ left: GUTTER, right: GUTTER })
        // 标题留在滚动区外，左右 GUTTER 放进滚动区内避免内部细边框紧贴 Scroll 边界被裁切。
        Scroll() {
          Column() { this.body() }.width('100%').alignItems(HorizontalAlign.Start)
            .padding({ left: GUTTER, right: GUTTER, bottom: 24 + (this.keyboardHeight > 0 ? this.keyboardHeight + 16 : 0) })
        }.id('sequence-scroll').width('100%').scrollBar(BarState.Off).edgeEffect(EdgeEffect.Spring).align(Alignment.Top)
          .layoutWeight(1)
      }.width('100%').height('100%').alignItems(HorizontalAlign.Start)
        .padding({ top: 24, bottom: 28 })
    } else {
      Column() {
        this.header()
        this.body()
      }.width('100%').alignItems(HorizontalAlign.Start)
        .padding({ top: 24, left: GUTTER, right: GUTTER, bottom: this.keyboardHeight > 0 ? this.keyboardHeight + 16 : 28 })
    }
  }
}
