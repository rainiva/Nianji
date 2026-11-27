import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { LengthMetrics, window } from '@kit.ArkUI';
import type { DayTask, DayView } from '../../application/DayQueryService';
import type { SequencePreview } from '../../application/SequenceService';
import { appServices } from '../../infrastructure/AppServices';
import { textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import { sequenceDeleteWarning, SaveAction } from '../../presentation/RecordPanel';
import {
  impactActions, ImpactActions, ImpactView, parseChapters, sequenceTitleSegments, SequencePicker, SequencePickerBook, SequenceChapterChip
} from '../../presentation/SequencePanel';
import { SequenceSheetFlow, SequenceSheetState, SheetView } from '../../presentation/SequenceSheetFlow';
import { Icon, ICON_CLOSE } from '../Icon';
import { ImpactPreview, ImpactTitle } from '../record/ImpactPreview';
import { appearEffect } from '../Motion';
import {
  ChoiceFrame, ConfirmActions, FIELD_FRAME_FOCUSED, FIELD_FRAME_REST, LoadFailure, revealInScroll, SegmentLine
} from '../form/FormParts';
import {
  FS_BODY, FS_NOTE, FS_SECTION, FS_VALUE, GUTTER, MIN_TOUCH,
  CHIP_GRID_HEIGHT, CHIP_PITCH, RADIUS_FIELD, RADIUS_PILL, SPACE_L, SPACE_M, SPACE_S, SPACE_XS, WIDE_BUTTON_HEIGHT
} from '../Theme';

/** 界面只绑定展示层状态机并渲染；窗口与键盘监听由页面持有。 */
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
  @Local conflicts: string[] = [];
  @Local busy: boolean = false;
  @Local busyLabel: string = '';
  @Local failure: string | null = null;
  @Local canRetry: boolean = false;
  @Local renderedValue: number | null = null;
  @Local renderedAction: SaveAction = { label: '', enabled: false, danger: false };
  @Local renderedImpact: ImpactView | null = null;
  @Local renderedPicker: SequencePicker | null = null;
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

  private focusInput(): void {
    this.inputFocused = true;
  }

  private releaseInput(): void {
    this.inputFocused = false;
  }

  @Builder
  quantityInput(): void {
    Row({ space: SPACE_XS }) {
      Text('共').fontSize(FS_BODY).fontColor($r('app.color.muted'))
      TextInput({ text: this.quantityText }).id('sequence-count').type(InputType.Number)
      .fontSize(FS_BODY).fontWeight(FontWeight.Medium).textAlign(TextAlign.Center)
      .fontColor($r('app.color.ink')).backgroundColor(Color.Transparent)
      .height(MIN_TOUCH).width(112).padding({ left: 8, right: 8 })
      .accessibilityText(this.quantityText === '' ? '未填数量，点此输入当天总数'
        : `共${this.quantityText}${this.task.unit}，点此输入当天总数`)
      .attributeModifier(this.inputFocused ? FIELD_FRAME_FOCUSED : FIELD_FRAME_REST)
      .onFocus((): void => this.focusInput())
      .onBlur((): void => this.releaseInput())
      .onDisAppear((): void => this.releaseInput())
      .enabled(!this.busy && this.view === 'EDIT')
      .onChange((text: string): void => this.changeQuantity(text))
      Text(this.task.unit).fontSize(FS_BODY).fontColor($r('app.color.muted'))
    }.margin({ top: SPACE_S, bottom: SPACE_S })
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
        // 同一部经可建多项顺序通读，标题用日课名；经名不同时在下方注明。影响预览时日课名退居次要小字，把视觉层级留给结论标题。
        Text(this.task.name).id('record-title').fontFamily(this.fonts.name)
          .fontSize(this.inImpact() ? FS_NOTE : FS_SECTION)
          .fontColor(this.inImpact() ? $r('app.color.muted') : $r('app.color.text'))
          .margin({ top: SPACE_XS, bottom: this.task.name === this.scriptureTitle ? (this.inImpact() ? SPACE_S : SPACE_M) : 0 })
        if (this.task.name !== this.scriptureTitle) {
          Text(this.scriptureTitle).fontFamily(this.fonts.name).fontSize(FS_NOTE)
            .fontColor($r('app.color.muted')).margin({ top: SPACE_XS, bottom: this.inImpact() ? SPACE_S : SPACE_M })
        }
      }.alignItems(HorizontalAlign.Start).layoutWeight(1)
      Button({ type: ButtonType.Circle }) {
        Icon({ fixed: true, path: ICON_CLOSE, color: $r('app.color.text') })
      }
      .id('record-close').width(MIN_TOUCH).height(MIN_TOUCH).margin({ top: -12, right: -12 })
      .backgroundColor(Color.Transparent).accessibilityText('关闭').onClick((): void => this.close())
    }.width('100%').alignItems(VerticalAlign.Top)
  }

  @Builder
  chapterGrid(): void {
    if (this.renderedPicker !== null) {
      Text(`起点：${this.renderedPicker.books[0].heading} · 第${this.renderedPicker.books[0].chapters.find((chip: SequenceChapterChip): boolean => chip.start)?.ordinal ?? 1}${this.task.unit}`)
        .fontSize(FS_NOTE).fontColor($r('app.color.muted')).margin({ bottom: SPACE_S })
      Scroll(this.chapterScroller) {
        Column() {
          ForEach(this.renderedPicker.books, (book: SequencePickerBook, index: number): void => {
            if (index === 1) {
              Text(book.heading).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
                .width('100%').margin({ top: SPACE_S, bottom: SPACE_S })
            }
            Flex({ wrap: FlexWrap.Wrap }) {
              ForEach(book.chapters, (chip: SequenceChapterChip): void => {
                Button(`${chip.ordinal}`).id(chip.id).width(MIN_TOUCH).height(MIN_TOUCH).padding(0)
                  .margin({ right: SPACE_S, bottom: SPACE_S }).fontSize(FS_BODY)
                  .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
                  .fontColor(chip.selected ? $r('app.color.ink') : $r('app.color.text'))
                  .fontWeight(chip.selected ? FontWeight.Medium : FontWeight.Normal)
                  .attributeModifier(new ChoiceFrame(chip.selected, RADIUS_FIELD, chip.end))
                  .opacity(chip.state === 'READ' ? 0.4 : 1)
                  .accessibilityText(chip.accessibility).accessibilityDescription(chip.end ? '读到这里' : (chip.start ? '当天起点' : ''))
                  .enabled(chip.state !== 'READ' && !this.busy && this.view === 'EDIT')
                  .onClick((): void => {
                    this.flow?.selectChapter(chip);
                    // 点在渐隐区里的方块：网格滚一点，让这一行完整露出，选中反馈不被淡化
                    revealInScroll(this.getUIContext(), this.chapterScroller, 'sequence-grid', chip.id, CHIP_GRID_HEIGHT);
                  })
              }, (chip: SequenceChapterChip): string => chip.id)
            }.width('100%')
          // TS 模型不是深层可观察对象；品数或起点变时刷新闭包，测试 id 保持不变。
          }, (book: SequencePickerBook): string => `${book.heading}:${this.renderedValue}:${book.chapters[0].quantity}`)
        }.width('100%').alignItems(HorizontalAlign.Start)
      }.id('sequence-grid').width('100%').height(CHIP_GRID_HEIGHT)
        // 不画滚动条：还有下文的一侧淡出，滚到尽头恢复清晰
        .fadingEdge(true, { fadingEdgeLength: LengthMetrics.vp(SPACE_L) })
        .scrollBar(BarState.Off).align(Alignment.Top)
        .nestedScroll({ scrollForward: NestedScrollMode.PARENT_FIRST, scrollBackward: NestedScrollMode.SELF_FIRST })
        .onAreaChange((oldArea: Area, area: Area): void => { this.scrollToStart(Number(area.width)); })
    } else if (this.failure === null) {
      Text('正在推算…').fontSize(FS_BODY).fontColor($r('app.color.muted')).height(CHIP_GRID_HEIGHT)
    }
  }

  private scrollToStart(width: number): void {
    if (this.startScrolled || width <= 0 || this.renderedPicker === null) return;
    const start = this.renderedPicker.books[0].chapters.findIndex((chip: SequenceChapterChip): boolean => chip.start);
    const columns = Math.max(1, Math.floor(width / CHIP_PITCH));
    // 与方块的 CHIP_PITCH 一致；首次布局后定位，不在每次选择时拉回起点。
    this.chapterScroller.scrollTo({ xOffset: 0, yOffset: Math.floor(start / columns) * CHIP_PITCH });
    this.startScrolled = true;
  }

  @Builder
  editor(): void {
    this.chapterGrid()
    this.quantityInput()
    // 默认字号固定区间区，选到下一部时按钮也不随文案换行移动。
    Column() {
      if (parseChapters(this.quantityText, this.task.actual !== null).error !== null) {
        Text(parseChapters(this.quantityText, this.task.actual !== null).error ?? '')
          .fontSize(FS_NOTE).fontColor($r('app.color.danger'))
      } else if (this.value() === 0) {
        Text('删除后这天不再有记录').fontSize(FS_BODY).fontColor($r('app.color.muted'))
      } else if (this.value() !== null && this.value() !== 0) {
        Text(this.renderedPicker?.range ?? '').fontSize(FS_BODY).fontColor($r('app.color.ink'))
        Text(this.renderedPicker?.titles ?? '').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
      }
    }.width('100%').height(stackedAt(textScaleSignal.fontScale) ? undefined : 52).alignItems(HorizontalAlign.Start)
    // 普通字号保留结果行避免按钮跳动；大字号不以固定行高裁掉结果。
    // “读完一部”接在读完后同一行，不再为它常留一整行空白；下次位置紧跟其下。
    Column() {
      Flex({ wrap: FlexWrap.Wrap, alignItems: ItemAlign.Baseline, space: { main: LengthMetrics.vp(SPACE_S) } }) {
        Text(this.renderedPicker?.after ?? '').fontSize(FS_BODY).fontColor($r('app.color.text'))
        if ((this.renderedPicker?.finished ?? '') !== '') {
          Text(this.renderedPicker?.finished ?? '').fontSize(FS_BODY).fontColor($r('app.color.gold_text'))
        }
      }.width('100%').constraintSize({ minHeight: 24 })
      Text(this.renderedPicker?.next ?? '').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        .height(stackedAt(textScaleSignal.fontScale) ? undefined : 18).margin({ top: SPACE_XS })
    }.width('100%').alignItems(HorizontalAlign.Start).padding({ top: SPACE_M })
    Button(this.busy ? this.busyLabel : this.saveAction().label).id('sequence-save')
      .width('100%').height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
      .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
      .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_VALUE })
      .padding(stackedAt(textScaleSignal.fontScale) ? { left: 16, right: 16, top: 12, bottom: 12 } : undefined)
      .margin({ top: SPACE_L }).borderRadius(RADIUS_PILL)
      .fontSize(FS_VALUE).fontWeight(FontWeight.Medium)
      .fontColor(this.saveAction().danger ? $r('app.color.danger') : $r('app.color.on_ink'))
      .backgroundColor(this.saveAction().danger ? Color.Transparent : $r('app.color.ink_fill'))
      .border({ width: this.saveAction().danger ? 1.2 : 0, color: $r('app.color.danger'), radius: RADIUS_PILL })
      .enabled(this.saveAction().enabled && !this.busy && this.view === 'EDIT')
      .onClick((): void => { this.save(); })
    if (this.view === 'CONFIRM_DELETE') {
      Row({ space: SPACE_S }) {
        Column({ space: SPACE_S }) {
          Text(sequenceDeleteWarning(this.date, this.today))
            .fontSize(FS_BODY).fontColor($r('app.color.text')).width('100%')
          ConfirmActions({ confirmLabel: '删除', cancelId: 'record-delete-cancel', confirmId: 'record-delete-confirm',
            danger: true, canAct: !this.busy,
            onCancel: (): void => this.back(), onConfirm: (): void => { this.remove(); } })
        }.width('100%').alignItems(HorizontalAlign.Start)
      }.width('100%').padding({ left: 14, right: 14, top: 12, bottom: 12 }).margin({ top: SPACE_M })
        .borderRadius(RADIUS_FIELD).backgroundColor($r('app.color.notice'))
        .transition(appearEffect())
    }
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
        ImpactPreview({ impact: this.renderedImpact as ImpactView, dimmed: this.view === 'STALE' })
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
      Flex({ direction: FlexDirection.Row }) {
        // 保留按钮自身标签供无障碍与 UI 测试读取；单行标签在空间不足时缩小。
        Button(this.currentImpactActions().confirm.label)
          .id('impact-confirm').accessibilityText(this.currentImpactActions().confirm.accessibility)
          .layoutWeight(1).height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
          .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
          .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
          .padding(stackedAt(textScaleSignal.fontScale) ? 12 : undefined)
          .fontSize(FS_BODY)
          .fontColor(this.currentImpactActions().confirm.tone === 'SOLID' ? $r('app.color.on_ink') : $r('app.color.ink'))
          .margin({ right: SPACE_S })
          .backgroundColor(this.currentImpactActions().confirm.tone === 'SOLID' ? $r('app.color.ink_fill') : Color.Transparent)
          .borderRadius(RADIUS_PILL)
          .border({ width: this.currentImpactActions().confirm.tone === 'OUTLINE' ? 1 : 0,
            color: $r('app.color.ink'), radius: RADIUS_PILL })
          .enabled(!this.busy && this.view === 'IMPACT').onClick((): void => { this.confirmImpact(); })
        Button(this.currentImpactActions().back.label)
          .id('impact-back').accessibilityText(this.currentImpactActions().back.accessibility).layoutWeight(1)
          .height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
          .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
          .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
          .padding(stackedAt(textScaleSignal.fontScale) ? 12 : undefined)
          .fontSize(FS_BODY)
          .fontColor(this.currentImpactActions().back.tone === 'SOLID' ? $r('app.color.on_ink') : $r('app.color.ink'))
          .backgroundColor(this.currentImpactActions().back.tone === 'SOLID' ? $r('app.color.ink_fill') : Color.Transparent)
          .borderRadius(RADIUS_PILL)
          .border({ width: this.currentImpactActions().back.tone === 'OUTLINE' ? 1 : 0,
            color: $r('app.color.ink'), radius: RADIUS_PILL })
          .enabled(!this.busy).onClick((): void => this.back())
      }.width('100%').margin({ top: SPACE_M })
    }
  }

  @Builder
  failureRow(): void {
    if (this.failure !== null) {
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
          ImpactTitle({ title: (this.renderedImpact as ImpactView).title }).margin({ bottom: SPACE_M })
        }
        this.impactStaleBanner()
        Scroll() {
          this.impactScrollBody()
        }.id('sequence-scroll').width('100%').scrollBar(BarState.Off).align(Alignment.Top)
          .layoutWeight(stackedAt(textScaleSignal.fontScale) ? 1 : 0)
          .constraintSize(stackedAt(textScaleSignal.fontScale) ? {} : { maxHeight: 320 })
        this.failureRow()
        this.impactButtons()
      }.width('100%').height(stackedAt(textScaleSignal.fontScale) ? '100%' : undefined)
        .alignItems(HorizontalAlign.Start)
        .padding({ top: 24, left: GUTTER, right: GUTTER, bottom: 28 })
    } else if (stackedAt(textScaleSignal.fontScale)) {
      Column() {
        Column() { this.header() }.width('100%')
        // 标题留在滚动区外，正文占满 LARGE 面板的剩余高度。
        Scroll() {
          Column() { this.body() }.width('100%').alignItems(HorizontalAlign.Start)
            .padding({ bottom: 24 + (this.keyboardHeight > 0 ? this.keyboardHeight + 16 : 0) })
        }.id('sequence-scroll').width('100%').scrollBar(BarState.Off).align(Alignment.Top)
          .layoutWeight(1)
      }.width('100%').height('100%').alignItems(HorizontalAlign.Start)
        .padding({ top: 24, left: GUTTER, right: GUTTER, bottom: 28 })
    } else {
      Column() {
        this.header()
        this.body()
      }.width('100%').alignItems(HorizontalAlign.Start)
        .padding({ top: 24, left: GUTTER, right: GUTTER, bottom: this.keyboardHeight > 0 ? this.keyboardHeight + 16 : 28 })
    }
  }
}
