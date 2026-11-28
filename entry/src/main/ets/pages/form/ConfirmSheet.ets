import { AnimatorResult } from '@kit.ArkUI';
import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { motionReduced, screenReaderOn } from '../../infrastructure/Feedback';
import { safeAreaSignal } from '../../infrastructure/SafeAreaSignal';
import { textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import { pressFeedback } from '../PressFeedback';
import { appearEffect } from '../Motion';
import {
  FS_BODY, FS_META, FS_NOTE, FS_SECTION, FS_VALUE, GUTTER, HOLD_DELETE_MS, MIN_TOUCH, RADIUS_PILL,
  SPACE_L, SPACE_M, SPACE_S, SPACE_XS, WIDE_BUTTON_HEIGHT
} from '../Theme';
import { FieldNote, HOLD_DELETE_LABEL } from './FormParts';

/** 编辑页表单末尾的极简行动行：不带跳转箭头，点击弹出底部轻确认面板。 */
@ComponentV2
export struct ActionRow {
  @Require @Param rowId: string;
  @Require @Param title: string;
  @Param note: string = '';
  @Param danger: boolean = false;
  @Event onOpen: () => void = (): void => {};

  build() {
    Column({ space: SPACE_XS }) {
      Text(this.title)
        .fontSize(FS_BODY)
        .fontWeight(FontWeight.Medium)
        .fontColor(this.danger ? $r('app.color.danger') : $r('app.color.text'))
      if (this.note !== '') {
        Text(this.note)
          .fontSize(FS_META)
          .fontColor($r('app.color.muted'))
      }
    }
    .id(this.rowId)
    .width('calc(100% + 20vp)')
    .margin({ left: -10, right: -10 })
    .alignItems(HorizontalAlign.Start)
    .constraintSize({ minHeight: MIN_TOUCH })
    .padding({ left: 10, right: 10, top: 10, bottom: 10 })
    .onClick((): void => this.onOpen())
    .attributeModifier(pressFeedback)
  }
}

/**
 * 底部轻确认面板正文（归档、取消归档、删除日课、删除经典共用）：
 * - 无历史数据删除与归档：左确认（危险为朱砂红细边、常规为实心灰绿），右无框浅实底“取消”；
 * - 含历史数据删除（hold = true）：上通栏红框“按住删除”（1 秒进度走满触发，提前松手轻提示），下通栏无框浅实底“取消”。
 */
@ComponentV2
export struct ConfirmSheetBody {
  @Local fonts: FontSignal = fontSignal;
  @Require @Param title: string;
  @Require @Param note: string;
  @Require @Param confirmLabel: string;
  @Param cancelLabel: string = '取消';
  @Param confirmId: string = '';
  @Param cancelId: string = '';
  @Param danger: boolean = false;
  @Param hold: boolean = false;
  @Param canAct: boolean = true;
  @Param failure: string | null = null;
  @Event onCancel: () => void = (): void => {};
  @Event onConfirm: () => void = (): void => {};
  @Local holdProgress: number = 0;
  @Local holdHint: string | null = null;
  private holdAnimator: AnimatorResult | null = null;

  aboutToDisappear(): void {
    this.holdAnimator?.cancel();
  }

  private startHold(): void {
    if (!this.canAct || this.holdAnimator !== null) return;
    this.holdHint = null;
    const animator: AnimatorResult = this.getUIContext().createAnimator({
      duration: HOLD_DELETE_MS, easing: 'linear', delay: 0, fill: 'forwards', direction: 'normal', iterations: 1, begin: 0, end: 1
    });
    animator.onFrame = (value: number): void => { this.holdProgress = value; };
    animator.onFinish = (): void => {
      this.holdAnimator = null;
      this.holdProgress = 0;
      this.onConfirm();
    };
    this.holdAnimator = animator;
    animator.play();
  }

  private stopHold(): void {
    if (this.holdAnimator === null) return;
    const animator: AnimatorResult = this.holdAnimator;
    this.holdAnimator = null;
    animator.onFinish = (): void => {};
    animator.cancel();
    this.holdProgress = 0;
    this.holdHint = '需按住不松约 1 秒';
  }

  build() {
    Column() {
      Text(this.title)
        .fontFamily(this.fonts.title)
        .fontSize(FS_SECTION)
        .fontColor($r('app.color.text'))
        .textAlign(TextAlign.Center)
        .width('100%')
      Text(this.note)
        .fontSize(FS_NOTE)
        .fontColor($r('app.color.muted'))
        .textAlign(TextAlign.Center)
        .width('100%')
        .margin({ top: SPACE_S })
      if (this.failure !== null) {
        FieldNote({ text: this.failure, tone: 'ERROR' }).margin({ top: SPACE_S })
      }
      if (this.hold) {
        Column({ space: SPACE_S }) {
          Button(HOLD_DELETE_LABEL)
            .id(this.confirmId === '' ? undefined : this.confirmId)
            .type(ButtonType.Capsule)
            .width('100%')
            .height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
            .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
            .padding({ left: 16, right: 16, top: stackedAt(textScaleSignal.fontScale) ? 12 : 0,
              bottom: stackedAt(textScaleSignal.fontScale) ? 12 : 0 })
            .fontSize(FS_VALUE)
            .fontWeight(FontWeight.Medium)
            .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_VALUE })
            .fontColor($r('app.color.danger'))
            .backgroundColor(Color.Transparent)
            .stateEffect(false)
            .linearGradient({ direction: GradientDirection.Right, colors: [
              [$r('app.color.danger_wash'), 0],
              [$r('app.color.danger_wash'), this.holdProgress],
              [Color.Transparent, this.holdProgress],
              [Color.Transparent, 1]
            ] })
            .border({ width: 1.2, color: $r('app.color.danger'), radius: RADIUS_PILL })
            .enabled(this.canAct)
            .onTouch((event: TouchEvent): void => {
              if (event.type === TouchType.Down) this.startHold();
              else if (event.type === TouchType.Up || event.type === TouchType.Cancel) this.stopHold();
            })
            .onClick((): void => { if (screenReaderOn()) this.onConfirm(); })
          if (this.holdHint !== null) {
            Text(this.holdHint)
              .fontSize(FS_META)
              .fontColor($r('app.color.muted'))
              .textAlign(TextAlign.Center)
              .width('100%')
              .transition(appearEffect())
          }
          Button(this.cancelLabel)
            .id(this.cancelId === '' ? undefined : this.cancelId)
            .type(ButtonType.Capsule)
            .width('100%')
            .height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
            .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
            .padding({ left: 16, right: 16, top: stackedAt(textScaleSignal.fontScale) ? 12 : 0,
              bottom: stackedAt(textScaleSignal.fontScale) ? 12 : 0 })
            .fontSize(FS_VALUE)
            .fontWeight(FontWeight.Medium)
            .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_VALUE })
            .fontColor($r('app.color.text'))
            .backgroundColor($r('app.color.soft_btn'))
            .enabled(this.canAct)
            .onClick((): void => this.onCancel())
        }
        .width('100%')
        .margin({ top: SPACE_L })
      } else {
        Row({ space: SPACE_S }) {
          Button(this.confirmLabel)
            .id(this.confirmId === '' ? undefined : this.confirmId)
            .type(ButtonType.Capsule)
            .layoutWeight(1)
            .height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
            .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
            .padding(stackedAt(textScaleSignal.fontScale) ? 12 : undefined)
            .fontSize(FS_BODY)
            .fontWeight(FontWeight.Medium)
            .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
            .fontColor(this.danger ? $r('app.color.danger') : $r('app.color.on_ink'))
            .backgroundColor(this.danger ? Color.Transparent : $r('app.color.ink_fill'))
            .border({ width: this.danger ? 1.2 : 0, color: $r('app.color.danger'), radius: RADIUS_PILL })
            .enabled(this.canAct)
            .onClick((): void => this.onConfirm())
          Button(this.cancelLabel)
            .id(this.cancelId === '' ? undefined : this.cancelId)
            .type(ButtonType.Capsule)
            .layoutWeight(1)
            .height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
            .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
            .padding(stackedAt(textScaleSignal.fontScale) ? 12 : undefined)
            .fontSize(FS_BODY)
            .fontWeight(FontWeight.Medium)
            .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
            .fontColor($r('app.color.text'))
            .backgroundColor($r('app.color.soft_btn'))
            .enabled(this.canAct)
            .onClick((): void => this.onCancel())
        }
        .width('100%')
        .margin({ top: SPACE_L })
      }
    }
    .width('100%')
    .alignItems(HorizontalAlign.Center)
    .padding({ top: 24, left: GUTTER, right: GUTTER, bottom: 20 + safeAreaSignal.bottom })
  }
}

/**
 * 记录面板素面零跳动删除确认正文（数量、分项、顺序通读、自由选品共用）：
 * 叠放在锁定的原主体高度内居中展示，先看后果、后点按钮，左朱砂红细边“确认删除”，右无框浅实底“取消”。
 */
@ComponentV2
export struct SheetDeleteConfirm {
  @Local fonts: FontSignal = fontSignal;
  @Require @Param title: string;
  @Require @Param note: string;
  @Param confirmId: string = 'record-delete-confirm';
  @Param cancelId: string = 'record-delete-cancel';
  @Param canAct: boolean = true;
  @Param failure: string | null = null;
  @Event onCancel: () => void = (): void => {};
  @Event onConfirm: () => void = (): void => {};

  build() {
    Column() {
      Text(this.title)
        .fontFamily(this.fonts.title)
        .fontSize(FS_SECTION)
        .fontColor($r('app.color.text'))
        .textAlign(TextAlign.Center)
        .width('100%')
      Text(this.note)
        .fontSize(FS_NOTE)
        .fontColor($r('app.color.muted'))
        .textAlign(TextAlign.Center)
        .width('100%')
        .margin({ top: SPACE_S })
      if (this.failure !== null) {
        FieldNote({ text: this.failure, tone: 'ERROR' }).margin({ top: SPACE_S })
      }
      Row({ space: SPACE_S }) {
        Button('确认删除')
          .id(this.confirmId)
          .type(ButtonType.Capsule)
          .layoutWeight(1)
          .height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
          .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
          .padding(stackedAt(textScaleSignal.fontScale) ? 12 : undefined)
          .fontSize(FS_BODY)
          .fontWeight(FontWeight.Medium)
          .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
          .fontColor($r('app.color.danger'))
          .backgroundColor(Color.Transparent)
          .border({ width: 1.2, color: $r('app.color.danger'), radius: RADIUS_PILL })
          .enabled(this.canAct)
          .onClick((): void => this.onConfirm())
        Button('取消')
          .id(this.cancelId)
          .type(ButtonType.Capsule)
          .layoutWeight(1)
          .height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
          .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
          .padding(stackedAt(textScaleSignal.fontScale) ? 12 : undefined)
          .fontSize(FS_BODY)
          .fontWeight(FontWeight.Medium)
          .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
          .fontColor($r('app.color.text'))
          .backgroundColor($r('app.color.soft_btn'))
          .enabled(this.canAct)
          .onClick((): void => this.onCancel())
      }
      .width('100%')
      .margin({ top: SPACE_L })
    }
    .width('100%')
    .justifyContent(FlexAlign.Center)
    .alignItems(HorizontalAlign.Center)
    .padding({ top: SPACE_M, bottom: SPACE_M })
    .transition(motionReduced() ? TransitionEffect.IDENTITY : appearEffect())
  }
}
