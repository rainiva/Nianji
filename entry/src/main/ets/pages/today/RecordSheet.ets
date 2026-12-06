import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { motionReduced } from '../../infrastructure/Feedback';
import { LengthMetrics, window } from '@kit.ArkUI';
import type { DayTask, SubtaskLine } from '../../application/DayQueryService';
import type { RecordTarget } from '../../application/DailyRecordService';
import { appServices } from '../../infrastructure/AppServices';
import { textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import { errorMessage, retryable } from '../../presentation/Errors';
import {
  afterSaveText, allSubtasksAtTarget, EntryMode, panelPrefill, panelTitle, panelTitleSegments, parseQuantity,
  partTarget, previousText, quantityPlaceholder, quantitySaveAction, recordDeleteNote, recordDeleteTitle, SaveAction,
  subtaskProgress, subtaskSaveAction, subtaskSum, subtaskValues, switchReplaceHint, targetShortcut
} from '../../presentation/RecordPanel';
import { Icon, ICON_CLOSE, ICON_TRASH } from '../Icon';
import { SheetDeleteConfirm } from '../form/ConfirmSheet';
import { FIELD_FRAME_FOCUSED, FIELD_FRAME_REST, FieldNote, LoadFailure, SegmentLine, SegmentSwitch } from '../form/FormParts';
import { expandAnimation, expandEffect } from '../Motion';
import {
  BUTTON_HEIGHT, FIELD_HEIGHT, FS_BODY, FS_INPUT, FS_META, FS_NOTE, FS_SECTION, FS_VALUE, GUTTER, MIN_TOUCH,
  RADIUS_FIELD, RADIUS_PILL, SPACE_M, SPACE_S, SPACE_XS, TOUCH_REGION, WIDE_BUTTON_HEIGHT
} from '../Theme';

type Write = 'SAVE' | 'DELETE';

/**
 * 数量与子项的记录面板（底部半屏，只有一层）。写的是当天总量（SET），按钮直接写结果。
 * 已有记录时右上角 × 左侧静置线性垃圾桶图标，点击后锁定高度零跳动切换为素面删除确认；
 * 分项与直接填总量之间无阻塞自由切换、双草稿互不丢失。成功后由今日页关闭面板并重读。
 */
@ComponentV2
export struct RecordSheet {
  @Local fonts: FontSignal = fontSignal;
  @Require @Param task: DayTask;
  @Require @Param date: string;
  @Require @Param today: string;
  @Require @Param savedTotal: number;
  @Require @Param session: number; // 今日页给这次打开的编号，随结果交回，迟到的结果不会关掉后来的面板
  @Event onDone: (saved: boolean, session: number, taskId: string) => void =
    (saved: boolean, session: number, taskId: string): void => {};
  @Local mode: EntryMode = 'DIRECT';
  @Local quantityText: string = '';
  @Local focusedInput: string | null = null;
  @Local subtaskTexts: string[] = [];
  @Local confirmDelete: boolean = false;
  @Local stageMinHeight: number = 0;
  @Local busy: boolean = false;
  @Local failure: string | null = null;
  @Local canRetry: boolean = false;
  private lastWrite: Write = 'SAVE';

  @Local keyboardHeight: number = 0; // vp；键盘弹出时面板底部留出这么高，整块面板露在键盘上方
  private appWindow: window.Window | null = null;
  private onKeyboard = (height: number): void => {
    this.keyboardHeight = this.getUIContext().px2vp(height);
  };

  aboutToDisappear(): void {
    this.focusedInput = null;
    if (this.appWindow !== null) this.appWindow.off('keyboardHeightChange', this.onKeyboard);
  }

  aboutToAppear(): void {
    window.getLastWindow(this.getUIContext().getHostContext() as Context).then((win: window.Window): void => {
      this.appWindow = win;
      win.on('keyboardHeightChange', this.onKeyboard);
    });
    const prefill = panelPrefill(this.task);
    this.mode = prefill.mode;
    this.quantityText = prefill.quantityText;
    this.subtaskTexts = prefill.subtaskTexts;
  }

  private target(): RecordTarget {
    const target: RecordTarget = { taskId: this.task.taskId, date: this.date, expected: this.task.version };
    return target;
  }

  private focusInput(key: string): void {
    this.focusedInput = key;
  }

  private releaseInput(key: string): void {
    // 旧输入框的失焦或移除回调不能清掉新输入框的聚焦状态。
    if (this.focusedInput === key) this.focusedInput = null;
  }

  private saveAction(): SaveAction {
    if (this.mode === 'SUBTASK') {
      return subtaskSaveAction(this.date, this.today, subtaskSum(this.subtaskTexts), this.task.unit, this.task.actual !== null);
    }
    return quantitySaveAction(this.date, this.today, parseQuantity(this.quantityText, this.task.actual !== null),
      this.task.unit, this.task.actual !== null);
  }

  private canSave(): boolean {
    return this.saveAction().enabled && !this.busy && !this.confirmDelete;
  }

  private newDayTotal(): number | null {
    const total = this.mode === 'SUBTASK' ? subtaskSum(this.subtaskTexts).total : (parseQuantity(this.quantityText).value ?? 0);
    return total > 0 ? total : null;
  }

  /** 无阻塞自由切换：两份草稿互不丢失；首次切到直接填总量时若为空则带入当前分项合计。 */
  private switchMode(next: EntryMode): void {
    if (next === this.mode || this.busy || this.confirmDelete) return;
    if (next === 'DIRECT' && this.quantityText.trim() === '') {
      const sum = subtaskSum(this.subtaskTexts);
      if (sum.error === null && sum.total > 0) this.quantityText = String(sum.total);
    }
    this.getUIContext().animateTo(expandAnimation(), (): void => {
      this.mode = next;
    });
  }

  private openDeleteConfirm(): void {
    if (this.busy || this.task.actual === null || this.confirmDelete) return;
    this.focusedInput = null;
    this.failure = null;
    this.canRetry = false;
    this.getUIContext().animateTo(expandAnimation(), (): void => {
      this.confirmDelete = true;
    });
  }

  private closeDeleteConfirm(): void {
    if (this.busy || !this.confirmDelete) return;
    this.failure = null;
    this.canRetry = false;
    this.getUIContext().animateTo(expandAnimation(), (): void => {
      this.confirmDelete = false;
    });
  }

  private async run(kind: Write, write: () => Promise<void>): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.failure = null;
    this.lastWrite = kind;
    try {
      await write();
      this.focusedInput = null;
      this.onDone(true, this.session, this.task.taskId);
    } catch (error) {
      this.failure = errorMessage(error as Error, 'RECORD');
      this.canRetry = retryable(error as Error);
    } finally {
      this.busy = false;
    }
  }

  private save(): void {
    this.run('SAVE', async (): Promise<void> => {
      const services = await appServices();
      if (this.mode === 'SUBTASK') {
        await services.records.replaceDailySubtasks(this.target(), subtaskValues(this.task.subtasks, this.subtaskTexts));
      } else {
        await services.records.setDailyQuantity(this.target(), parseQuantity(this.quantityText).value as number);
      }
    });
  }

  private remove(): void {
    this.run('DELETE', async (): Promise<void> => {
      const services = await appServices();
      await services.records.deleteDailyRecord(this.target());
    });
  }

  private retry(): void {
    if (this.lastWrite === 'DELETE') this.remove();
    else this.save();
  }

  private showTargetShortcut(): boolean {
    if (this.task.target === null) return false;
    return parseQuantity(this.quantityText).value !== this.task.target;
  }

  @Builder
  directInput(): void {
    Row() {
      TextInput({ text: this.quantityText, placeholder: quantityPlaceholder(this.date, this.today) })
        .id('record-input')
        .type(InputType.Number)
        .defaultFocus(this.task.subtasks.length === 0)
        .fontSize(FS_INPUT)
        .fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.text'))
        .caretColor($r('app.color.ink'))
        .placeholderColor($r('app.color.placeholder'))
        .placeholderFont({ size: FS_VALUE })
        .backgroundColor(Color.Transparent)
        .borderRadius(0)
        .padding(0)
        .layoutWeight(1)
        .height('100%')
        .onFocus((): void => this.focusInput('quantity'))
        .onBlur((): void => this.releaseInput('quantity'))
        .onDisAppear((): void => this.releaseInput('quantity'))
        .onChange((value: string): void => {
          this.quantityText = value;
        })
      Text(this.task.unit).fontSize(FS_VALUE).fontColor($r('app.color.muted')).margin({ left: SPACE_S })
    }
    .height(stackedAt(textScaleSignal.fontScale) ? Math.round(FS_INPUT * textScaleSignal.fontScale + 32) : 56)
    .padding({ left: 18, right: 18 })
    .borderRadius(RADIUS_FIELD)
    .backgroundColor(Color.Transparent)
    .attributeModifier(this.focusedInput === 'quantity' ? FIELD_FRAME_FOCUSED : FIELD_FRAME_REST)
    if (parseQuantity(this.quantityText, this.task.actual !== null).error !== null) {
      Text(parseQuantity(this.quantityText, this.task.actual !== null).error ?? '')
        .fontSize(FS_NOTE).fontColor($r('app.color.danger')).margin({ top: SPACE_XS })
    }
    FieldNote({ text: switchReplaceHint(this.task.mode, this.mode, this.date, this.today), tone: 'INFO' })
    if (this.showTargetShortcut() || previousText(this.task) !== null) {
      Flex({ direction: stackedAt(textScaleSignal.fontScale) ? FlexDirection.Column : FlexDirection.Row,
        alignItems: stackedAt(textScaleSignal.fontScale) ? ItemAlign.Start : ItemAlign.Center,
        justifyContent: FlexAlign.SpaceBetween,
        space: { main: LengthMetrics.vp(SPACE_S) } }) {
        if (previousText(this.task) !== null) {
          Text(previousText(this.task) ?? '').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
            .layoutWeight(stackedAt(textScaleSignal.fontScale) ? 0 : 1)
            .textAlign(TextAlign.Start)
        } else if (!stackedAt(textScaleSignal.fontScale)) {
          Row().layoutWeight(1)
        }
        if (this.showTargetShortcut() && this.task.target !== null) {
          Button(targetShortcut(this.task.target))
            .id('record-target')
            .type(ButtonType.Capsule)
            .width(stackedAt(textScaleSignal.fontScale) ? '100%' : undefined)
            .height(stackedAt(textScaleSignal.fontScale) ? undefined : BUTTON_HEIGHT)
            .constraintSize({ minHeight: stackedAt(textScaleSignal.fontScale) ? WIDE_BUTTON_HEIGHT : BUTTON_HEIGHT })
            .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
            .padding({ left: 14, right: 14, top: stackedAt(textScaleSignal.fontScale) ? 12 : 0,
              bottom: stackedAt(textScaleSignal.fontScale) ? 12 : 0 })
            .fontSize(FS_BODY)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.ink'))
            .backgroundColor(Color.Transparent)
            .border({ width: 1, color: $r('app.color.ink_border_btn'), radius: RADIUS_PILL })
            .responseRegion(stackedAt(textScaleSignal.fontScale)
              ? { x: 0, y: 0, width: '100%', height: '100%' } : TOUCH_REGION)
            .onClick((): void => {
              this.quantityText = String(this.task.target);
            })
        }
      }
      .width('100%')
      .margin({ top: SPACE_M })
    }
  }

  @Builder
  subtaskInputs(): void {
    ForEach(this.task.subtasks, (line: SubtaskLine, index: number): void => {
      Flex({ direction: stackedAt(textScaleSignal.fontScale) ? FlexDirection.Column : FlexDirection.Row,
        alignItems: stackedAt(textScaleSignal.fontScale) ? ItemAlign.Start : ItemAlign.Center,
        space: { main: LengthMetrics.vp(SPACE_S) } }) {
        Column({ space: SPACE_XS }) {
          Text(line.name)
            .fontSize(FS_BODY)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text'))
          Text(partTarget(line.target, this.task.unit))
            .fontSize(FS_META)
            .fontColor($r('app.color.muted'))
        }
        .alignItems(HorizontalAlign.Start)
        .layoutWeight(stackedAt(textScaleSignal.fontScale) ? 0 : 1)
        .width(stackedAt(textScaleSignal.fontScale) ? '100%' : undefined)
        Row() {
          TextInput({ text: this.subtaskTexts[index], placeholder: '0' })
            .id(`record-subtask-${index}`)
            .type(InputType.Number)
            .textAlign(TextAlign.End)
            .fontSize(FS_VALUE)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text'))
            .caretColor($r('app.color.ink'))
            .placeholderColor($r('app.color.placeholder'))
            .backgroundColor(Color.Transparent)
            .borderRadius(0)
            .padding(0)
            .layoutWeight(1)
            .height('100%')
            .onFocus((): void => this.focusInput(line.key))
            .onBlur((): void => this.releaseInput(line.key))
            .onDisAppear((): void => this.releaseInput(line.key))
            .onChange((value: string): void => {
              const texts = this.subtaskTexts.slice();
              texts[index] = value;
              this.subtaskTexts = texts;
            })
        }
        .width(stackedAt(textScaleSignal.fontScale) ? '100%' : 112)
        .height(stackedAt(textScaleSignal.fontScale) ? Math.max(FIELD_HEIGHT, Math.round(FS_VALUE * textScaleSignal.fontScale + 26)) : FIELD_HEIGHT)
        .padding({ left: 12, right: 12 })
        .borderRadius(RADIUS_FIELD)
        .backgroundColor(Color.Transparent)
        .attributeModifier(this.focusedInput === line.key ? FIELD_FRAME_FOCUSED : FIELD_FRAME_REST)
      }
      .width('100%')
      .padding({ top: 10, bottom: 10 })
      .border({ width: { bottom: 1 }, color: $r('app.color.rule') })
    }, (line: SubtaskLine): string => line.key)
    FieldNote({ text: switchReplaceHint(this.task.mode, this.mode, this.date, this.today), tone: 'INFO' })
    Flex({ direction: stackedAt(textScaleSignal.fontScale) ? FlexDirection.Column : FlexDirection.Row,
      alignItems: stackedAt(textScaleSignal.fontScale) ? ItemAlign.Start : ItemAlign.Center,
      space: { main: LengthMetrics.vp(SPACE_S) } }) {
      Text(subtaskProgress(subtaskSum(this.subtaskTexts), this.task.target, this.task.unit, this.date, this.today).text)
        .fontSize(FS_NOTE)
        .fontWeight(FontWeight.Medium)
        .fontColor(subtaskProgress(subtaskSum(this.subtaskTexts), this.task.target, this.task.unit, this.date, this.today).reached
          ? $r('app.color.ink') : $r('app.color.label'))
        .layoutWeight(stackedAt(textScaleSignal.fontScale) ? 0 : 1)
      if (!allSubtasksAtTarget(this.task.subtasks, this.subtaskTexts)) {
        Button('全部按目标')
          .id('record-all-target')
          .type(ButtonType.Capsule)
          .width(stackedAt(textScaleSignal.fontScale) ? '100%' : undefined)
          .height(stackedAt(textScaleSignal.fontScale) ? undefined : BUTTON_HEIGHT)
          .constraintSize({ minHeight: stackedAt(textScaleSignal.fontScale) ? WIDE_BUTTON_HEIGHT : BUTTON_HEIGHT })
          .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
          .padding({ left: 14, right: 14, top: stackedAt(textScaleSignal.fontScale) ? 12 : 0,
            bottom: stackedAt(textScaleSignal.fontScale) ? 12 : 0 })
          .fontSize(FS_BODY)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.ink'))
          .backgroundColor(Color.Transparent)
          .border({ width: 1, color: $r('app.color.ink_border_btn'), radius: RADIUS_PILL })
          .responseRegion(stackedAt(textScaleSignal.fontScale)
            ? { x: 0, y: 0, width: '100%', height: '100%' } : TOUCH_REGION)
          .onClick((): void => {
            this.subtaskTexts = this.task.subtasks.map((line: SubtaskLine): string => String(line.target));
          })
      }
    }
    .width('100%')
    .margin({ top: SPACE_M })
    if (subtaskSum(this.subtaskTexts).error !== null) {
      Text(subtaskSum(this.subtaskTexts).error ?? '').fontSize(FS_NOTE).fontColor($r('app.color.danger')).margin({ top: SPACE_XS })
    }
  }

  @Builder
  header(): void {
    Row() {
      Column() {
        if (stackedAt(textScaleSignal.fontScale)) {
          SegmentLine({ segments: panelTitleSegments(this.date), fontSize: FS_NOTE, fontColor: $r('app.color.muted') })
        } else {
          Text(panelTitle(this.date)).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        }
        Text(this.task.name)
          .id('record-title')
          .fontFamily(this.fonts.name).fontSize(FS_SECTION).fontColor($r('app.color.text')).margin({ top: SPACE_XS, bottom: SPACE_M })
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
      Row() {
        if (this.task.actual !== null && !this.confirmDelete) {
          Button({ type: ButtonType.Circle }) {
            Icon({ fixed: true, path: ICON_TRASH, color: $r('app.color.muted') })
          }
          .id('record-delete-trigger')
          .width(MIN_TOUCH)
          .height(MIN_TOUCH)
          .backgroundColor(Color.Transparent)
          .accessibilityText('删除当天记录')
          .enabled(!this.busy)
          .onClick((): void => this.openDeleteConfirm())
        }
        Button({ type: ButtonType.Circle }) {
          Icon({ fixed: true, path: ICON_CLOSE, color: $r('app.color.text') })
        }
        .id('record-close')
        .width(MIN_TOUCH)
        .height(MIN_TOUCH)
        .backgroundColor(Color.Transparent)
        .accessibilityText('关闭')
        .onClick((): void => { this.focusedInput = null; this.onDone(false, this.session, this.task.taskId); })
      }
      .margin({ top: -12, right: -12 })
      .flexShrink(0)
    }
    .width('100%')
    .alignItems(VerticalAlign.Top)
  }

  @Builder
  editorContent(): void {
    Column() {
      if (this.task.subtasks.length > 0) {
        SegmentSwitch({
          options: [
            { label: '分项填写', value: 'SUBTASK', id: 'record-mode-subtask' },
            { label: '直接填总量', value: 'DIRECT', id: 'record-mode-direct' }
          ],
          selected: this.mode, canSelect: !this.busy && !this.confirmDelete,
          onSelect: (value: string): void => this.switchMode(value as EntryMode)
        })
      }

      Column() {
        if (this.mode === 'DIRECT') {
          Column() { this.directInput() }.width('100%').alignItems(HorizontalAlign.Start).transition(expandEffect())
        } else {
          Column() { this.subtaskInputs() }.width('100%').alignItems(HorizontalAlign.Start).transition(expandEffect())
        }
      }
      .width('100%')
      .alignItems(HorizontalAlign.Start)
      .margin({ top: this.task.subtasks.length > 0 ? SPACE_M : 0 })
      .constraintSize({ minHeight: this.task.subtasks.length > 0 && !stackedAt(textScaleSignal.fontScale) ? this.stageMinHeight : 0 })
      .onAreaChange((_oldArea: Area, newArea: Area): void => {
        if (this.task.subtasks.length > 0 && !stackedAt(textScaleSignal.fontScale)) {
          const height = Number(newArea.height);
          if (height > this.stageMinHeight) this.stageMinHeight = height;
        }
      })
      .enabled(!this.confirmDelete && !this.busy)

      if (this.failure !== null && !this.confirmDelete) {
        LoadFailure({
          message: this.failure,
          retryId: 'record-retry',
          showRetry: this.canRetry,
          canRetry: !this.busy,
          onRetry: (): void => this.retry(),
        }).margin({ top: SPACE_M })
      }

      Button(this.saveAction().label)
        .id('record-save')
        .width('100%')
        .height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
        .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
        .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_VALUE })
        .padding(stackedAt(textScaleSignal.fontScale) ? { left: 16, right: 16, top: 12, bottom: 12 } : undefined)
        .margin({ top: SPACE_M })
        .borderRadius(RADIUS_PILL)
        .fontSize(FS_VALUE)
        .fontWeight(FontWeight.Medium)
        .fontColor(this.canSave() ? $r('app.color.on_ink') : $r('app.color.text'))
        .backgroundColor(this.canSave() ? $r('app.color.ink_fill') : $r('app.color.soft_btn'))
        .enabled(this.canSave())
        .onClick((): void => this.save())

      Text(afterSaveText(this.savedTotal, this.task.actual, this.newDayTotal(), this.task.unit, false))
        .width('100%')
        .textAlign(TextAlign.Center)
        .fontSize(FS_NOTE)
        .fontColor($r('app.color.muted'))
        .margin({ top: SPACE_S })
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
    .opacity(this.confirmDelete ? 0 : 1)
    .animation({ duration: motionReduced() ? 0 : 180, curve: Curve.FastOutSlowIn })
    .hitTestBehavior(this.confirmDelete ? HitTestMode.None : HitTestMode.Default)
    .enabled(!this.confirmDelete)
  }

  @Builder
  body(): void {
    // 方案 2 零跳动整面淡切：删除确认叠放在锁定高度的 Stack 中央，不撑高也不塌缩面板。
    Stack({ alignContent: Alignment.Center }) {
      this.editorContent()
      if (this.confirmDelete && this.task.actual !== null) {
        SheetDeleteConfirm({
          title: recordDeleteTitle(this.date, this.today, this.task.actual, this.task.unit),
          note: recordDeleteNote(this.task.actual, this.task.unit),
          confirmId: 'record-delete-confirm',
          cancelId: 'record-delete-cancel',
          canAct: !this.busy,
          failure: this.failure,
          onCancel: (): void => this.closeDeleteConfirm(),
          onConfirm: (): void => this.remove(),
        })
      }
    }
    .width('100%')
  }

  build() {
    if (stackedAt(textScaleSignal.fontScale)) {
      Column() {
        Column() { this.header() }.width('100%').padding({ left: GUTTER, right: GUTTER })
        // 标题留在滚动区外，左右 GUTTER 放进滚动区内避免内部 0.5vp 细边框紧贴 Scroll 边界被裁切。
        Scroll() {
          Column() { this.body() }.width('100%').alignItems(HorizontalAlign.Start)
            .padding({ left: GUTTER, right: GUTTER, bottom: 24 + (this.keyboardHeight > 0 ? this.keyboardHeight + 16 : 0) })
        }.id('record-scroll').width('100%').scrollBar(BarState.Off).edgeEffect(EdgeEffect.Spring).align(Alignment.Top)
          .layoutWeight(1)
      }.alignItems(HorizontalAlign.Start)
        .height('100%')
        .padding({ top: 24, bottom: 28 })
    } else {
      Column() {
        Column() { this.header() }.width('100%')
        this.body()
      }.alignItems(HorizontalAlign.Start)
        .padding({ top: 24, left: GUTTER, right: GUTTER,
          bottom: this.keyboardHeight > 0 ? this.keyboardHeight + 16 : 28 })
    }
  }
}
