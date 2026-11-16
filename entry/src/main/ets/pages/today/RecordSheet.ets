import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { LengthMetrics, window } from '@kit.ArkUI';
import type { DayTask, SubtaskLine } from '../../application/DayQueryService';
import type { RecordTarget } from '../../application/DailyRecordService';
import { appServices } from '../../infrastructure/AppServices';
import { GripSideAdapter, gripSideAdapter } from '../../infrastructure/GripSideAdapter';
import { textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import { errorMessage, retryable } from '../../presentation/Errors';
import {
  afterSaveText, deleteWarning, EntryMode, panelPrefill, panelTitle, panelTitleSegments, parseQuantity, partTarget, previousText,
  quantitySaveAction, SaveAction, subtaskSaveAction, subtaskSum, subtaskTotalParts, subtaskValues,
  SWITCH_PENDING_HINT, switchWarning, targetShortcut
} from '../../presentation/RecordPanel';
import type { TextPart } from '../../presentation/TodayView';
import { Icon, ICON_ALERT, ICON_CLOSE } from '../Icon';
import { ConfirmActions, FIELD_FRAME_FOCUSED, FIELD_FRAME_REST, SegmentLine, SegmentSwitch } from '../form/FormParts';
import { appearEffect, expandAnimation, expandEffect } from '../Motion';
import {
  BUTTON_HEIGHT, FIELD_HEIGHT, FS_BODY, FS_INPUT, FS_NAME, FS_NOTE, FS_SECTION, FS_VALUE, GUTTER, MIN_TOUCH,
  RADIUS_FIELD, RADIUS_PILL, SPACE_M, SPACE_S, SPACE_XS, TOUCH_REGION, WIDE_BUTTON_HEIGHT
} from '../Theme';

type Write = 'SAVE' | 'DELETE';

/**
 * 数量与子任务的记录面板（底部半屏，只有一层）。写的是当天总量（SET），按钮直接写结果。
 * 清空已有数量后主按钮改为删除，展开就地确认，说明累计减少的量。成功后由今日页关闭面板并重读。
 * date 是打开面板时的那天，之后不变；today 是当前的修习日，跨过日界会变，按钮随之写出日期而不是“今日”。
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
  @Local grip: GripSideAdapter = gripSideAdapter;
  @Local quantityText: string = '';
  @Local focusedInput: string | null = null;
  @Local subtaskTexts: string[] = [];
  @Local pendingMode: EntryMode | null = null;
  @Local confirmDelete: boolean = false;
  @Local busy: boolean = false;
  @Local failure: string | null = null;
  @Local canRetry: boolean = false;
  private lastWrite: Write = 'SAVE';
  private sheetHold: number | null = null;
  private inputHolds: Map<string, number> = new Map<string, number>();

  @Local keyboardHeight: number = 0; // vp；键盘弹出时面板底部留出这么高，整块面板露在键盘上方
  private appWindow: window.Window | null = null;
  private onKeyboard = (height: number): void => {
    this.keyboardHeight = this.getUIContext().px2vp(height);
  };

  aboutToDisappear(): void {
    this.releaseSheet();
    if (this.appWindow !== null) this.appWindow.off('keyboardHeightChange', this.onKeyboard);
  }

  private releaseSheet(): void {
    this.focusedInput = null;
    this.inputHolds.forEach((token: number): void => gripSideAdapter.release(token));
    this.inputHolds.clear();
    if (this.sheetHold !== null) {
      gripSideAdapter.release(this.sheetHold);
      this.sheetHold = null;
    }
  }

  aboutToAppear(): void {
    if (this.sheetHold === null) this.sheetHold = gripSideAdapter.hold();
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
    if (!this.inputHolds.has(key)) this.inputHolds.set(key, gripSideAdapter.hold());
  }

  private releaseInput(key: string): void {
    // 旧输入框的失焦或移除回调不能清掉新输入框的聚焦状态。
    if (this.focusedInput === key) this.focusedInput = null;
    const token = this.inputHolds.get(key);
    if (token === undefined) return;
    gripSideAdapter.release(token);
    this.inputHolds.delete(key);
  }

  private saveAction(): SaveAction {
    if (this.mode === 'SUBTASK') {
      return subtaskSaveAction(this.date, this.today, subtaskSum(this.subtaskTexts), this.task.unit, this.task.actual !== null);
    }
    return quantitySaveAction(this.date, this.today, parseQuantity(this.quantityText, this.task.actual !== null),
      this.task.unit, this.task.actual !== null);
  }

  private canSave(): boolean {
    return this.saveAction().enabled && !this.busy && this.pendingMode === null && !this.confirmDelete;
  }

  private newDayTotal(): number | null {
    const total = this.mode === 'SUBTASK' ? subtaskSum(this.subtaskTexts).total : (parseQuantity(this.quantityText).value ?? 0);
    return total > 0 ? total : null;
  }

  private requestMode(mode: EntryMode): void {
    if (mode === this.mode) return;
    // 输入区整块换掉或提示条插入时，下方内容随面板平滑让位。
    this.getUIContext().animateTo(expandAnimation(), (): void => {
      if (switchWarning(this.task.mode, mode, this.date, this.today) === null) this.mode = mode;
      else this.pendingMode = mode;
    });
  }

  private async run(kind: Write, write: () => Promise<void>): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.failure = null;
    this.lastWrite = kind;
    try {
      await write();
      this.releaseSheet();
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

  @Builder
  chip(label: string, id: string, action: () => void): void {
    Button(label)
      .id(id)
      .type(ButtonType.Capsule)
      .width(stackedAt(textScaleSignal.fontScale) ? '100%' : undefined)
      .height(stackedAt(textScaleSignal.fontScale) ? undefined : BUTTON_HEIGHT)
      .constraintSize({ minHeight: stackedAt(textScaleSignal.fontScale) ? WIDE_BUTTON_HEIGHT : BUTTON_HEIGHT })
      .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
      .padding({ left: 14, right: 14, top: stackedAt(textScaleSignal.fontScale) ? 12 : 0,
        bottom: stackedAt(textScaleSignal.fontScale) ? 12 : 0 })
      .fontSize(FS_BODY)
      .fontColor($r('app.color.text'))
      .backgroundColor($r('app.color.surface'))
      .border({ width: 1, color: $r('app.color.control'), radius: RADIUS_PILL })
      .responseRegion(stackedAt(textScaleSignal.fontScale)
        ? { x: 0, y: 0, width: '100%', height: '100%' } : TOUCH_REGION)
      .onClick(action)
  }

  @Builder
  directInput(): void {
    Row() {
      TextInput({ text: this.quantityText, placeholder: '当天累计总量' })
        .id('record-input')
        .type(InputType.Number)
        .defaultFocus(true)
        .fontSize(FS_INPUT)
        .fontWeight(FontWeight.Medium)
        .placeholderFont({ size: FS_VALUE })
        .backgroundColor(Color.Transparent)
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
    .height(stackedAt(textScaleSignal.fontScale) ? FS_INPUT * textScaleSignal.fontScale + 24 : 56)
    .padding({ left: 18, right: 18 })
    .borderRadius(RADIUS_FIELD)
    .backgroundColor($r('app.color.paper'))
    .attributeModifier(this.focusedInput === 'quantity' ? FIELD_FRAME_FOCUSED : FIELD_FRAME_REST)
    if (parseQuantity(this.quantityText, this.task.actual !== null).error !== null) {
      Text(parseQuantity(this.quantityText, this.task.actual !== null).error ?? '')
        .fontSize(FS_NOTE).fontColor($r('app.color.danger')).margin({ top: SPACE_XS })
    }
    Flex({ direction: stackedAt(textScaleSignal.fontScale) ? FlexDirection.Column
      : (this.grip.side === 'RIGHT' ? FlexDirection.RowReverse : FlexDirection.Row),
      alignItems: stackedAt(textScaleSignal.fontScale) ? ItemAlign.Start : ItemAlign.Center,
      space: { main: LengthMetrics.vp(SPACE_S) } }) {
      if (this.task.target !== null) {
        this.chip(targetShortcut(this.task.target), 'record-target', (): void => {
          this.quantityText = String(this.task.target);
        })
      }
      if (previousText(this.task) !== null) {
        // 与“按目标”同行时垂直居中，并靠远离按钮的一侧，与左右手镜像。
        Text(previousText(this.task) ?? '').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
          .layoutWeight(stackedAt(textScaleSignal.fontScale) ? 0 : 1)
          .textAlign(this.grip.side === 'LEFT' && this.task.target !== null && !stackedAt(textScaleSignal.fontScale) ? TextAlign.End : TextAlign.Start)
      }
    }
    .width('100%')
    .margin({ top: SPACE_M })
  }

  @Builder
  subtaskInputs(): void {
    ForEach(this.task.subtasks, (line: SubtaskLine, index: number): void => {
      Flex({ direction: stackedAt(textScaleSignal.fontScale) ? FlexDirection.Column : FlexDirection.Row,
        alignItems: ItemAlign.Center }) {
        Text(line.name).fontFamily(this.fonts.name).fontSize(FS_NAME).fontColor($r('app.color.text'))
          .layoutWeight(stackedAt(textScaleSignal.fontScale) ? 0 : 1)
        Text(partTarget(line.target)).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
          .margin({ left: stackedAt(textScaleSignal.fontScale) ? 0 : SPACE_S, right: stackedAt(textScaleSignal.fontScale) ? 0 : SPACE_S })
        TextInput({ text: this.subtaskTexts[index], placeholder: '未填' })
          .id(`record-subtask-${index}`)
          .type(InputType.Number)
          .width(104)
          .height(FIELD_HEIGHT)
          .textAlign(TextAlign.End)
          .fontSize(FS_VALUE)
          .fontWeight(FontWeight.Medium)
          .borderRadius(RADIUS_FIELD)
          .backgroundColor($r('app.color.paper'))
          .attributeModifier(this.focusedInput === line.key ? FIELD_FRAME_FOCUSED : FIELD_FRAME_REST)
          .onFocus((): void => this.focusInput(line.key))
          .onBlur((): void => this.releaseInput(line.key))
          .onDisAppear((): void => this.releaseInput(line.key))
          .onChange((value: string): void => {
            const texts = this.subtaskTexts.slice();
            texts[index] = value;
            this.subtaskTexts = texts;
          })
      }
      .width('100%')
      .padding({ top: 10, bottom: 10 })
      .border({ width: { bottom: 1 }, color: $r('app.color.rule') })
    }, (line: SubtaskLine): string => line.key)
    Flex({ direction: stackedAt(textScaleSignal.fontScale) ? FlexDirection.Column
      : (this.grip.side === 'LEFT' ? FlexDirection.RowReverse : FlexDirection.Row) }) {
      Row() {
        ForEach(subtaskTotalParts(subtaskSum(this.subtaskTexts), this.task.unit), (part: TextPart): void => {
          Text(part.text)
            .fontSize(FS_BODY)
            .fontColor($r('app.color.text'))
            .fontWeight(part.strong ? FontWeight.Medium : FontWeight.Normal)
        }, (part: TextPart, index: number): string => `${index}-${part.text}`)
      }
      .layoutWeight(stackedAt(textScaleSignal.fontScale) ? 0 : 1)
      this.chip('全部按目标', 'record-all-target', (): void => {
        this.subtaskTexts = this.task.subtasks.map((line: SubtaskLine): string => String(line.target));
      })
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
            .fontFamily(this.fonts.name).fontSize(FS_SECTION).fontColor($r('app.color.text')).margin({ top: SPACE_XS, bottom: SPACE_M })
        }
        .alignItems(HorizontalAlign.Start)
        .layoutWeight(1)
        Button({ type: ButtonType.Circle }) {
          Icon({ fixed: true, path: ICON_CLOSE, color: $r('app.color.text') })
        }
        .id('record-close')
        .width(MIN_TOUCH)
        .height(MIN_TOUCH)
        .margin({ top: -12, right: -12 })
        .backgroundColor(Color.Transparent)
        .accessibilityText('关闭')
        .onClick((): void => { this.releaseSheet(); this.onDone(false, this.session, this.task.taskId); })
      }
      .width('100%')
      .alignItems(VerticalAlign.Top)
  }

  @Builder
  body(): void {
      if (this.task.subtasks.length > 0) {
        SegmentSwitch({
          options: [
            { label: '分项填写', value: 'SUBTASK', id: 'record-mode-subtask' },
            { label: '直接填总量', value: 'DIRECT', id: 'record-mode-direct' }
          ],
          selected: this.mode, canSelect: !this.busy && !this.confirmDelete,
          onSelect: (value: string): void => this.requestMode(value as EntryMode)
        })
        if (this.pendingMode !== null) {
          Row({ space: SPACE_S }) {
            Column({ space: SPACE_S }) {
              Text(switchWarning(this.task.mode, this.pendingMode, this.date, this.today) ?? '')
                .fontSize(FS_BODY).fontColor($r('app.color.text')).width('100%')
              ConfirmActions({ confirmLabel: '切换', confirmId: 'record-mode-confirm',
                onCancel: (): void => {
                  this.getUIContext().animateTo(expandAnimation(), (): void => { this.pendingMode = null; });
                }, onConfirm: (): void => {
                  this.getUIContext().animateTo(expandAnimation(), (): void => {
                    this.mode = this.pendingMode as EntryMode;
                    this.pendingMode = null;
                  });
                } })
            }.width('100%').alignItems(HorizontalAlign.Start)
          }
          .width('100%')
          .padding({ left: 14, right: 14, top: 12, bottom: 12 })
          .margin({ top: SPACE_M, bottom: SPACE_XS })
          .borderRadius(RADIUS_FIELD)
          .backgroundColor($r('app.color.notice'))
          .transition(appearEffect())
        }
      }

      // 切换或删除待确认时冻结输入，避免确认期间保存另一份尚未确认的内容。
      Column() {
        if (this.mode === 'DIRECT') {
          Column() { this.directInput() }.width('100%').alignItems(HorizontalAlign.Start).transition(expandEffect())
        } else {
          Column() { this.subtaskInputs() }.width('100%').alignItems(HorizontalAlign.Start).transition(expandEffect())
        }
      }
      .width('100%')
      .alignItems(HorizontalAlign.Start)
      .margin({ top: this.task.subtasks.length > 0 ? SPACE_S : 0 })
      .opacity(this.pendingMode === null && !this.confirmDelete ? 1 : 0.6)
      .enabled(this.pendingMode === null && !this.confirmDelete && !this.busy)

      if (this.failure !== null) {
        Row({ space: SPACE_S }) {
          Icon({ path: ICON_ALERT, iconSize: 20, color: $r('app.color.text') })
          Text(this.failure).fontSize(FS_BODY).fontColor($r('app.color.text')).layoutWeight(1)
          if (this.canRetry) {
            Button('重试')
              .id('record-retry')
              .height(stackedAt(textScaleSignal.fontScale) ? undefined : BUTTON_HEIGHT)
              .constraintSize({ minHeight: stackedAt(textScaleSignal.fontScale) ? MIN_TOUCH : BUTTON_HEIGHT })
              .padding({ left: 8, right: 8 })
              .fontSize(FS_BODY)
              .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
              .fontColor($r('app.color.ink'))
              .backgroundColor(Color.Transparent)
              .responseRegion(stackedAt(textScaleSignal.fontScale)
                ? { x: 0, y: 0, width: '100%', height: '100%' } : TOUCH_REGION)
              .enabled(!this.busy && this.pendingMode === null && (!this.confirmDelete || this.lastWrite === 'DELETE'))
              .onClick((): void => this.retry())
          }
        }
        .width('100%')
        .padding({ left: 14, right: 14, top: 12, bottom: 12 })
        .margin({ top: SPACE_M })
        .borderRadius(RADIUS_FIELD)
        .backgroundColor($r('app.color.notice'))
        .transition(appearEffect())
      }

      Button(this.saveAction().label)
        .id('record-save')
        .width('100%')
        // 大字号保留单行标签并放开高度，避免放大的文字被裁掉。
        .height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
        .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
        .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_VALUE })
        .padding(stackedAt(textScaleSignal.fontScale) ? { left: 16, right: 16, top: 12, bottom: 12 } : undefined)
        .margin({ top: SPACE_M })
        .borderRadius(RADIUS_PILL)
        .fontSize(FS_VALUE)
        .fontWeight(FontWeight.Medium)
        .fontColor(this.saveAction().danger ? $r('app.color.danger')
          : (this.canSave() ? $r('app.color.on_ink') : $r('app.color.muted')))
        .backgroundColor(this.saveAction().danger ? Color.Transparent
          : (this.canSave() ? $r('app.color.ink_fill') : $r('app.color.rule')))
        .border({ width: this.saveAction().danger ? 1.2 : 0, color: $r('app.color.danger'), radius: RADIUS_PILL })
        .enabled(this.canSave())
        .onClick((): void => {
          if (this.saveAction().danger) this.getUIContext().animateTo(expandAnimation(), (): void => { this.confirmDelete = true; });
          else this.save();
        })
      Text(this.pendingMode === null
        ? afterSaveText(this.savedTotal, this.task.actual, this.newDayTotal(), this.task.unit, this.saveAction().danger)
        : SWITCH_PENDING_HINT)
        .width('100%')
        .textAlign(TextAlign.Center)
        .fontSize(FS_NOTE)
        .fontColor($r('app.color.muted'))
        .margin({ top: SPACE_S })
      if (this.task.actual !== null) {
        if (this.confirmDelete) {
          Row({ space: SPACE_S }) {
            Column({ space: SPACE_S }) {
              Text(deleteWarning(this.date, this.today, this.task.actual, this.task.unit))
                .fontSize(FS_BODY).fontColor($r('app.color.text')).width('100%')
              ConfirmActions({ confirmLabel: '删除', confirmId: 'record-delete-confirm', danger: true, canAct: !this.busy,
                onCancel: (): void => { this.getUIContext().animateTo(expandAnimation(), (): void => { this.confirmDelete = false; }); },
                onConfirm: (): void => this.remove() })
            }.width('100%').alignItems(HorizontalAlign.Start)
          }
          .width('100%')
          .padding({ left: 14, right: 14, top: 12, bottom: 12 })
          .margin({ top: SPACE_M })
          .borderRadius(RADIUS_FIELD)
          .backgroundColor($r('app.color.notice'))
          .transition(appearEffect())
        }
      }
  }

  build() {
    Column() {
      Column() { this.header() }.width('100%')
      if (stackedAt(textScaleSignal.fontScale)) {
        // 标题留在滚动区外，正文占满 LARGE 面板的剩余高度。
        Scroll() {
          Column() { this.body() }.width('100%').alignItems(HorizontalAlign.Start)
            .padding({ bottom: 24 + (this.keyboardHeight > 0 ? this.keyboardHeight + 16 : 0) })
        }.id('record-scroll').width('100%').scrollBar(BarState.Off).align(Alignment.Top)
          .layoutWeight(1)
      } else {
        this.body()
      }
    }.alignItems(HorizontalAlign.Start)
      .height(stackedAt(textScaleSignal.fontScale) ? '100%' : undefined)
      .padding({ top: 24, left: GUTTER, right: GUTTER,
        bottom: !stackedAt(textScaleSignal.fontScale) && this.keyboardHeight > 0 ? this.keyboardHeight + 16 : 28 })
  }
}
