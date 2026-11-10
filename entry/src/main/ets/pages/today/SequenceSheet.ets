import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { window } from '@kit.ArkUI';
import type { DayTask, DayView } from '../../application/DayQueryService';
import type { SequencePreview } from '../../application/SequenceService';
import { appServices } from '../../infrastructure/AppServices';
import { gripSideAdapter } from '../../infrastructure/GripSideAdapter';
import { textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import { deleteWarning, SaveAction } from '../../presentation/RecordPanel';
import {
  ImpactView, parseChapters, ReadingLines, sequenceTitleSegments
} from '../../presentation/SequencePanel';
import { SequenceSheetFlow, SequenceSheetState, SheetView } from '../../presentation/SequenceSheetFlow';
import { Icon, ICON_ALERT, ICON_CLOSE, ICON_PLUS } from '../Icon';
import { ImpactPreview } from '../record/ImpactPreview';
import { appearEffect } from '../Motion';
import { ConfirmActions, FIELD_FRAME_FOCUSED, FIELD_FRAME_REST, SegmentLine } from '../form/FormParts';
import {
  BUTTON_HEIGHT, FS_BODY, FS_INPUT, FS_NOTE, FS_SECTION, FS_VALUE, GUTTER, MIN_TOUCH, STEPPER_LARGE,
  RADIUS_FIELD, RADIUS_PILL, TOUCH_REGION, WIDE_BUTTON_HEIGHT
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
  @Local failure: string | null = null;
  @Local canRetry: boolean = false;
  @Local renderedValue: number | null = null;
  @Local renderedAction: SaveAction = { label: '', enabled: false, danger: false };
  @Local renderedReading: ReadingLines | null = null;
  @Local renderedImpact: ImpactView | null = null;
  @Local keyboardHeight: number = 0;
  private flow: SequenceSheetFlow | null = null;
  private alive: boolean = true;
  private sheetHold: number | null = null;
  private inputHold: number | null = null;
  private appWindow: window.Window | null = null;
  private onKeyboard = (height: number): void => {
    this.keyboardHeight = this.getUIContext().px2vp(height);
  };

  aboutToAppear(): void {
    if (this.sheetHold === null) this.sheetHold = gripSideAdapter.hold();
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
      schedule: (callback: () => void, delay: number): number => setTimeout(callback, delay),
      cancel: (timer: number): void => clearTimeout(timer),
    }, (saved: boolean, session: number, taskId: string): void => {
      this.releaseSheet();
      this.onDone(saved, session, taskId);
    },
    (state: SequenceSheetState): void => {
      // 普通 TS 状态不能深层观察；逐字段替换 @Local 保证异步结果触发渲染。
      this.view = state.view;
      this.quantityText = state.quantityText;
      this.conflicts = state.conflicts;
      this.busy = state.busy;
      this.failure = state.failure;
      this.canRetry = state.canRetry;
      this.renderedValue = state.value;
      this.renderedAction = state.action;
      this.renderedReading = state.reading;
      this.renderedImpact = state.impact;
    }, (date: string, scriptureId: string): void => {
      this.releaseSheet();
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
    this.releaseSheet();
    this.alive = false;
    this.flow?.dispose();
    if (this.appWindow !== null) this.appWindow.off('keyboardHeightChange', this.onKeyboard);
  }

  private releaseSheet(): void {
    this.releaseInput();
    if (this.sheetHold !== null) {
      gripSideAdapter.release(this.sheetHold);
      this.sheetHold = null;
    }
  }

  private close(): void {
    this.releaseSheet();
    this.alive = false;
    this.flow?.close();
  }

  private focusInput(): void {
    this.inputFocused = true;
    if (this.inputHold === null) this.inputHold = gripSideAdapter.hold();
  }

  private releaseInput(): void {
    this.inputFocused = false;
    if (this.inputHold === null) return;
    gripSideAdapter.release(this.inputHold);
    this.inputHold = null;
  }

  @Builder
  quantityInput(): void {
    TextInput({ text: this.quantityText }).id('sequence-input').type(InputType.Number)
      .fontSize(FS_INPUT).fontWeight(FontWeight.Medium).textAlign(TextAlign.Center)
      .backgroundColor(Color.Transparent).layoutWeight(stackedAt(textScaleSignal.fontScale) ? 0 : 1)
      .height(stackedAt(textScaleSignal.fontScale) ? FS_INPUT * textScaleSignal.fontScale + 24 : 64)
      .width(stackedAt(textScaleSignal.fontScale) ? '100%' : undefined)
      .accessibilityText(`当天${this.task.unit}数`)
      .attributeModifier(this.inputFocused ? FIELD_FRAME_FOCUSED : FIELD_FRAME_REST)
      .onFocus((): void => this.focusInput())
      .onBlur((): void => this.releaseInput())
      .onDisAppear((): void => this.releaseInput())
      .enabled(!this.busy && this.view === 'EDIT')
      .onChange((text: string): void => this.changeQuantity(text))
  }

  private value(): number | null { return this.renderedValue; }
  private saveAction(): SaveAction { return this.renderedAction; }
  private changeQuantity(text: string): void { this.flow?.changeQuantity(text); }
  private step(delta: number): void { this.flow?.step(delta); }
  private save(): void { this.flow?.save(); }
  private remove(): void { this.flow?.remove(); }
  private confirmImpact(): void { this.flow?.confirmImpact(); }
  private refresh(): void { this.flow?.refresh(); }
  private back(): void { this.flow?.back(); }
  private retry(): void { this.flow?.retry(); }
  private reading(): ReadingLines | null { return this.renderedReading; }
  private impact(): ImpactView | null { return this.renderedImpact; }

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
        Text(this.scriptureTitle).fontFamily(this.fonts.name).fontSize(FS_SECTION)
          .fontColor($r('app.color.text')).margin({ top: 2, bottom: 14 })
      }.alignItems(HorizontalAlign.Start).layoutWeight(1)
      Button({ type: ButtonType.Circle }) {
        Icon({ fixed: true, path: ICON_CLOSE, color: $r('app.color.text') })
      }
      .id('record-close').width(MIN_TOUCH).height(MIN_TOUCH).margin({ top: -12, right: -12 })
      .backgroundColor(Color.Transparent).accessibilityText('关闭').onClick((): void => this.close())
    }.width('100%').alignItems(VerticalAlign.Top)
  }

  @Builder
  editor(): void {
    if (stackedAt(textScaleSignal.fontScale)) {
      this.quantityInput()
    }
    Row({ space: 18 }) {
      Button({ type: ButtonType.Circle }) {
        Icon({ path: 'M5 12 L19 12' })
      }.id('sequence-minus')
        .width(stackedAt(textScaleSignal.fontScale) ? STEPPER_LARGE : MIN_TOUCH)
        .height(stackedAt(textScaleSignal.fontScale) ? STEPPER_LARGE : MIN_TOUCH)
        .border({ width: stackedAt(textScaleSignal.fontScale) ? 1 : 0, color: $r('app.color.control'), radius: stackedAt(textScaleSignal.fontScale) ? STEPPER_LARGE / 2 : undefined }).backgroundColor($r('app.color.paper'))
        .accessibilityText(`减一${this.task.unit}`).onClick((): void => this.step(-1))
      if (!stackedAt(textScaleSignal.fontScale)) {
        this.quantityInput()
      }
      Button({ type: ButtonType.Circle }) {
        Icon({ path: ICON_PLUS })
      }.id('sequence-plus')
        .width(stackedAt(textScaleSignal.fontScale) ? STEPPER_LARGE : MIN_TOUCH)
        .height(stackedAt(textScaleSignal.fontScale) ? STEPPER_LARGE : MIN_TOUCH)
        .border({ width: stackedAt(textScaleSignal.fontScale) ? 1 : 0, color: $r('app.color.control'), radius: stackedAt(textScaleSignal.fontScale) ? STEPPER_LARGE / 2 : undefined }).backgroundColor($r('app.color.paper'))
        .accessibilityText(`加一${this.task.unit}`).onClick((): void => this.step(1))
    }.width('100%').justifyContent(FlexAlign.Center).enabled(!this.busy && this.view === 'EDIT')
      .margin({ top: stackedAt(textScaleSignal.fontScale) ? 12 : undefined })
    Text('点数字可直接输入').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
      .width('100%').textAlign(TextAlign.Center).margin({ top: 8, bottom: 16 })
    // 普通字号保留固定预览区以稳定步进器；大字号让正文展开并由面板正文滚动。
    Column() {
      if (parseChapters(this.quantityText, this.task.actual !== null).error !== null) {
        Text(parseChapters(this.quantityText, this.task.actual !== null).error ?? '')
          .fontSize(FS_NOTE).fontColor($r('app.color.danger'))
      } else if (this.value() === 0) {
        Text('删除后这天不再有记录').fontSize(FS_BODY).fontColor($r('app.color.muted'))
      } else if (this.value() !== null) {
        if (this.reading() === null) {
          Text('正在推算…').fontSize(FS_BODY).fontColor($r('app.color.muted'))
        } else {
          Text('按顺序推定的品目').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
          Scroll() {
            Column() {
              ForEach(this.reading()?.chapters ?? [], (text: string): void => {
                Text(text).fontFamily(this.fonts.name).fontSize(FS_VALUE).fontColor($r('app.color.text'))
                  .lineHeight(stackedAt(textScaleSignal.fontScale) ? undefined : 24)
                  .width('100%').padding({ top: 8, bottom: 8 })
                  .border({ width: { bottom: 1 }, color: $r('app.color.rule') })
              }, (text: string, index: number): string => `${index}:${text}`)
            }.width('100%').alignItems(HorizontalAlign.Start)
          }.width('100%').height(stackedAt(textScaleSignal.fontScale) ? undefined : 120)
          .constraintSize({ maxHeight: stackedAt(textScaleSignal.fontScale) ? undefined : 120 })
            .scrollable(stackedAt(textScaleSignal.fontScale) ? ScrollDirection.None : ScrollDirection.Vertical)
            .scrollBar(BarState.Off).align(Alignment.Top)
          if (this.reading()?.more !== null) {
            Text(this.reading()?.more ?? '').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
          }
        }
      }
    }.width('100%').height(stackedAt(textScaleSignal.fontScale) ? undefined : 170).alignItems(HorizontalAlign.Start)
    // 普通字号保留结果行避免按钮跳动；大字号不以固定行高裁掉结果。
    Column() {
      Text(this.reading()?.after ?? '').fontSize(FS_BODY).fontColor($r('app.color.text'))
        .height(stackedAt(textScaleSignal.fontScale) ? undefined : 24)
      Text(this.reading()?.finished ?? '').fontSize(FS_BODY).fontColor($r('app.color.gold_text'))
        .height(stackedAt(textScaleSignal.fontScale) ? undefined : 24).margin({ top: 6 })
      Text(this.reading()?.next ?? '').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        .height(stackedAt(textScaleSignal.fontScale) ? undefined : 18).margin({ top: 6 })
    }.width('100%').height(stackedAt(textScaleSignal.fontScale) ? undefined : 90)
      .alignItems(HorizontalAlign.Start).padding({ top: 12 })
    Button(this.busy ? '正在保存…' : this.saveAction().label).id('sequence-save')
      .width('100%').height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
      .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
      .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_VALUE })
      .padding(stackedAt(textScaleSignal.fontScale) ? { left: 16, right: 16, top: 12, bottom: 12 } : undefined)
      .margin({ top: 16 }).borderRadius(RADIUS_PILL)
      .fontSize(FS_VALUE).fontWeight(FontWeight.Medium)
      .fontColor(this.saveAction().danger ? $r('app.color.danger') : $r('app.color.on_ink'))
      .backgroundColor(this.saveAction().danger ? Color.Transparent : $r('app.color.ink'))
      .border({ width: this.saveAction().danger ? 1.2 : 0, color: $r('app.color.danger'), radius: RADIUS_PILL })
      .enabled(this.saveAction().enabled && !this.busy && this.view === 'EDIT')
      .onClick((): void => { this.save(); })
    if (this.view === 'CONFIRM_DELETE') {
      Row({ space: 10 }) {
        Column({ space: 10 }) {
          Text(deleteWarning(this.date, this.today, this.task.actual ?? 0, this.task.unit))
            .fontSize(FS_BODY).fontColor($r('app.color.text')).width('100%')
          ConfirmActions({ confirmLabel: '删除', cancelId: 'record-delete-cancel', confirmId: 'record-delete-confirm',
            danger: true, canAct: !this.busy,
            onCancel: (): void => this.back(), onConfirm: (): void => { this.remove(); } })
        }.width('100%').alignItems(HorizontalAlign.Start)
      }.width('100%').padding({ left: 14, right: 14, top: 12, bottom: 12 }).margin({ top: 12 })
        .borderRadius(RADIUS_FIELD).backgroundColor($r('app.color.notice'))
        .transition(appearEffect())
    }
  }

  @Builder
  impactContent(): void {
    if (this.view === 'STALE') {
      Row({ space: 10 }) {
        Text('这条记录刚在别处更新过，请重新查看影响').fontSize(FS_BODY)
          .fontColor($r('app.color.text')).layoutWeight(1)
        Button('重新查看').id('impact-refresh').height(stackedAt(textScaleSignal.fontScale) ? undefined : MIN_TOUCH).constraintSize({ minHeight: MIN_TOUCH }).fontSize(FS_BODY)
        .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
          .fontColor($r('app.color.ink')).backgroundColor(Color.Transparent).enabled(!this.busy)
          .onClick((): void => { this.refresh(); })
      }.padding(14).borderRadius(RADIUS_FIELD).backgroundColor($r('app.color.notice')).margin({ bottom: 14 })
        .transition(appearEffect())
    }
    if (this.impact() !== null) {
      ImpactPreview({ impact: this.renderedImpact as ImpactView, unit: this.task.unit, dimmed: this.view === 'STALE' })
      Flex({ direction: gripSideAdapter.side === 'LEFT' ? FlexDirection.RowReverse : FlexDirection.Row }) {
        // 保留按钮自身标签供无障碍与 UI 测试读取；单行标签在空间不足时缩小。
        Button(this.impact()?.needsReaffirmation ? '确认调整记录' : '保存').id('impact-confirm')
          .layoutWeight(1).height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
          .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
          .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
          .padding(stackedAt(textScaleSignal.fontScale) ? 12 : undefined)
          .fontSize(FS_BODY).fontColor($r('app.color.ink'))
          .margin({ left: gripSideAdapter.side === 'LEFT' ? 12 : 0, right: gripSideAdapter.side === 'LEFT' ? 0 : 12 })
          .backgroundColor(Color.Transparent).borderRadius(RADIUS_PILL)
          .border({ width: 1, color: $r('app.color.control'), radius: RADIUS_PILL })
          .enabled(!this.busy && this.view === 'IMPACT').onClick((): void => { this.confirmImpact(); })
        Button('返回修改').id('impact-back').layoutWeight(1)
          .height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
          .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
          .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
          .padding(stackedAt(textScaleSignal.fontScale) ? 12 : undefined)
          .fontSize(FS_BODY)
          .fontColor($r('app.color.on_ink')).backgroundColor($r('app.color.ink')).borderRadius(RADIUS_PILL)
          .enabled(!this.busy).onClick((): void => this.back())
      }.width('100%').margin({ top: 18 })
      if (this.view === 'IMPACT' && this.impact()?.needsReaffirmation) {
        Button('改用自由选品记录').id('impact-free').width('100%')
          .height(stackedAt(textScaleSignal.fontScale) ? undefined : MIN_TOUCH)
          .constraintSize({ minHeight: stackedAt(textScaleSignal.fontScale) ? WIDE_BUTTON_HEIGHT : MIN_TOUCH })
          .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
          .padding(stackedAt(textScaleSignal.fontScale) ? { left: 16, right: 16, top: 12, bottom: 12 } : undefined)
          .fontSize(FS_BODY)
          .fontColor($r('app.color.ink')).backgroundColor(Color.Transparent).enabled(!this.busy)
          .onClick((): void => { this.flow?.switchToFree(); })
      }
    }
  }

  @Builder
  failureRow(): void {
    if (this.failure !== null) {
      Row({ space: 10 }) {
        Icon({ path: ICON_ALERT, iconSize: 20, color: $r('app.color.text') })
        Text(this.failure).fontSize(FS_BODY).fontColor($r('app.color.text')).layoutWeight(1)
        if (this.canRetry || this.view === 'CONFLICT') {
          Button('重试').id(this.view === 'CONFLICT' ? 'conflict-retry' : 'record-retry')
            .height(stackedAt(textScaleSignal.fontScale) ? undefined : BUTTON_HEIGHT)
            .constraintSize({ minHeight: stackedAt(textScaleSignal.fontScale) ? MIN_TOUCH : BUTTON_HEIGHT }).padding({ left: 8, right: 8 })
            .fontSize(FS_BODY)
            .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY }).fontColor($r('app.color.ink')).backgroundColor(Color.Transparent)
            .responseRegion(stackedAt(textScaleSignal.fontScale)
              ? { x: 0, y: 0, width: '100%', height: '100%' } : TOUCH_REGION).enabled(!this.busy).onClick((): void => {
              if (this.view === 'CONFLICT') this.flow?.retryConflict();
              else this.retry();
            })
        }
      }.width('100%').padding({ left: 14, right: 14, top: 12, bottom: 12 }).margin({ top: 14 })
        .borderRadius(RADIUS_FIELD).backgroundColor($r('app.color.notice'))
        .transition(appearEffect())
    }
  }

  @Builder
  body(): void {
        if (this.view === 'CONFLICT') {
          Text('这部经的顺序记录前后对不上，暂时不能修改').fontFamily(this.fonts.title)
            .fontSize(FS_SECTION).fontColor($r('app.color.text')).margin({ bottom: 12 })
          Text('其他日课照常记录，已有记录都没有改动。').fontSize(FS_BODY).fontColor($r('app.color.text'))
          ForEach(this.conflicts, (text: string): void => {
            Text(text).fontSize(FS_BODY).fontColor($r('app.color.muted')).margin({ top: 12 })
          }, (text: string): string => text)
        } else if (this.view === 'IMPACT' || this.view === 'STALE') {
          this.impactContent()
        } else {
          this.editor()
        }
        this.failureRow()
  }

  build() {
    if (stackedAt(textScaleSignal.fontScale)) {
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
