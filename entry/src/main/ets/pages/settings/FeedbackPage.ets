import { textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { gripSideAdapter } from '../../infrastructure/GripSideAdapter';
import { LengthMetrics } from '@kit.ArkUI';
import { bundleManager } from '@kit.AbilityKit';
import { photoAccessHelper } from '@kit.MediaLibraryKit';
import {
  draftProblem, feedbackBody, feedbackMessage, FEEDBACK_LIMITS, FeedbackDraft, FeedbackShot, hasUnsent, problemField,
  sendOutcome
} from '../../presentation/Feedback';
import { VERSION_READ_FAILED, PHOTO_PICK_FAILED } from '../../presentation/Errors';
import { grouped } from '../../presentation/Format';
import { compressShot } from '../../infrastructure/ShotCompressor';
import { sendFeedback } from '../../infrastructure/FeedbackSender';
import {
  ConfirmActions, FIELD_FRAME_FOCUSED, FIELD_FRAME_REST, FieldNote, FormField, LoadFailure, SAVE_BAR_FLAT, SAVE_BAR_RAISED
} from '../form/FormParts';
import { appearEffect } from '../Motion';
import { Icon, ICON_BACK, ICON_CLOSE } from '../Icon';
import {
  FS_BODY, FS_NOTE, FS_SECTION, FS_VALUE, GUTTER, MIN_TOUCH, NOTICE_MS, RADIUS_FIELD, RADIUS_PILL, SPACE_L, SPACE_M, SPACE_S,
  SPACE_XS, WIDE_BUTTON_HEIGHT
} from '../Theme';

const SHOT_WIDTH: number = 74;
const SHOT_HEIGHT: number = 154;

interface ShownShot {
  uri: string;      // 只用于显示缩略图
  shot: FeedbackShot;
}

/** 字段标题与右侧计数；计数会随输入变，所以用子组件而不是带参数的 @Builder。 */
@ComponentV2
struct FieldLabel {
  @Require @Param title: string;
  @Param count: string = '';

  build() {
    Row() {
      Text(this.title).fontSize(FS_NOTE).fontColor($r('app.color.muted')).layoutWeight(1)
      if (this.count !== '') {
        Text(this.count).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
      }
    }.width('100%').margin({ bottom: SPACE_S })
  }
}

/** 问题反馈（产品“设置 · 关于”，ADR-031）：规则在 presentation/Feedback，联网只经 FeedbackSender。 */
@ComponentV2
export struct FeedbackPage {
  @Local fonts: FontSignal = fontSignal;
  @Param stack: NavPathStack = new NavPathStack();
  @Local text: string = '';
  @Local contact: string = '';
  @Local shots: ShownShot[] = [];
  @Local version: string = '';
  @Local sending: boolean = false;
  @Local picking: boolean = false;
  @Local textNote: string | null = null;     // 校验提示按栏显示在出问题的那一栏下方
  @Local contactNote: string | null = null;
  @Local shotNote: string | null = null;     // 截图过大、读取失败
  @Local failure: string | null = null;   // 发送失败，可重试
  @Local done: string | null = null;      // 发送成功的提示
  @Local confirmingLeave: boolean = false;
  @Local textFocused: boolean = false;
  @Local barRaised: boolean = false;
  private formScroller: Scroller = new Scroller();
  private gripToken: number | null = null;
  private doneTimer: number | null = null;

  aboutToAppear(): void {
    try {
      this.version = bundleManager.getBundleInfoForSelfSync(bundleManager.BundleFlag.GET_BUNDLE_INFO_DEFAULT).versionName;
    } catch (_) {
      this.failure = VERSION_READ_FAILED;
    }
  }

  aboutToDisappear(): void {
    this.releaseGrip();
    this.clearDone();
  }

  /** 收起成功提示；停留计时一并取消。 */
  private clearDone(): void {
    if (this.doneTimer !== null) {
      clearTimeout(this.doneTimer);
      this.doneTimer = null;
    }
    this.done = null;
  }

  private releaseGrip(): void {
    this.textFocused = false;
    if (this.gripToken === null) return;
    gripSideAdapter.release(this.gripToken);
    this.gripToken = null;
  }

  private raiseBar(): void {
    this.barRaised = !this.formScroller.isAtEnd();
  }

  private draft(): FeedbackDraft {
    return { text: this.text, contact: this.contact, shots: this.shots.map((s: ShownShot): FeedbackShot => s.shot) };
  }

  private edited(): void {
    this.clearDone();
    this.confirmingLeave = false;
  }

  /** 输入框的 onChange 在程序改值（发送成功后清空）时也可能触发；值没变就不算编辑，免得刚出现的成功提示被清掉。 */
  private editText(value: string): void {
    if (value === this.text) return;
    this.edited();
    this.textNote = null;
    this.text = value;
  }

  private editContact(value: string): void {
    if (value === this.contact) return;
    this.edited();
    this.contactNote = null;
    this.contact = value;
  }

  private async pickShots(): Promise<void> {
    const room = FEEDBACK_LIMITS.maxShots - this.shots.length;
    if (room <= 0 || this.picking) return;
    this.edited();
    this.shotNote = null;
    this.picking = true;
    try {
      const options = new photoAccessHelper.PhotoSelectOptions();
      options.MIMEType = photoAccessHelper.PhotoViewMIMETypes.IMAGE_TYPE;
      options.maxSelectNumber = room;
      const result = await new photoAccessHelper.PhotoViewPicker().select(options);
      for (const uri of result.photoUris) {
        try {
          const shot = await compressShot(uri);
          if (shot.bytes > FEEDBACK_LIMITS.maxShotBytes) {
            this.shotNote = feedbackMessage('SHOT_TOO_LARGE');
          } else {
            this.shots = this.shots.concat([{ uri, shot }]);
          }
        } catch (_) {
          this.shotNote = feedbackMessage('SHOT_TOO_LARGE');
        }
      }
    } catch (_) {
      this.shotNote = PHOTO_PICK_FAILED;
    } finally {
      this.picking = false;
    }
  }

  private removeShot(index: number): void {
    this.edited();
    this.shotNote = null;
    this.shots = this.shots.filter((_: ShownShot, i: number): boolean => i !== index);
  }

  private async send(): Promise<void> {
    if (this.sending || this.version === '') return;
    this.confirmingLeave = false;
    const problem = draftProblem(this.draft());
    this.textNote = null;
    this.contactNote = null;
    this.shotNote = null;
    if (problem !== null) {
      const field = problemField(problem);
      if (field === 'TEXT') this.textNote = feedbackMessage(problem);
      else if (field === 'CONTACT') this.contactNote = feedbackMessage(problem);
      else this.shotNote = feedbackMessage(problem);
      return;
    }
    this.failure = null;
    this.clearDone();
    this.sending = true;
    const outcome = sendOutcome(await sendFeedback(feedbackBody(this.draft(), this.version)));
    this.sending = false;
    if (outcome === 'OK') {
      this.text = '';
      this.contact = '';
      this.shots = [];
      this.done = feedbackMessage('OK');
      // 停留几秒后淡出（提示行带 appearEffect），不常驻。
      this.doneTimer = setTimeout((): void => {
        this.doneTimer = null;
        this.done = null;
      }, NOTICE_MS);
      // 成功提示在表单顶部；带截图时点发送的人多半已滚到下方。
      this.formScroller.scrollEdge(Edge.Top);
    } else {
      this.failure = feedbackMessage(outcome);
    }
  }

  private back(): void {
    if (this.sending) return;
    if (hasUnsent(this.draft())) {
      this.confirmingLeave = true;
      return;
    }
    this.stack.pop('back');
  }

  build() {
    NavDestination() {
      Column() {
        Row({ space: SPACE_XS }) {
          Button({ type: ButtonType.Circle }) { Icon({ fixed: true, path: ICON_BACK }) }
            .id('feedback-back').width(MIN_TOUCH).height(MIN_TOUCH)
            .backgroundColor(Color.Transparent).accessibilityText('返回')
            .onClick((): void => this.back())
          Text('问题反馈').id('feedback-title').fontFamily(this.fonts.title).fontSize(FS_SECTION)
            .fontColor($r('app.color.text')).layoutWeight(1)
        }.width('100%').padding({ left: 0, right: 12, top: 4, bottom: 8 })

        Scroll(this.formScroller) {
          Column() {
            Text('用着不顺手、遇到问题，或有什么建议，都可以写在这里。开发者每条都会看。')
              .fontSize(FS_NOTE).fontColor($r('app.color.muted')).lineHeight(FS_NOTE * 1.6).width('100%')
              .margin({ bottom: SPACE_M })
            if (this.failure !== null) {
              LoadFailure({ message: this.failure, retryId: 'feedback-retry', canRetry: !this.sending && this.version !== '',
                onRetry: (): void => { this.send(); } })
                .margin({ bottom: SPACE_M })
            }
            if (this.done !== null) {
              Row({ space: SPACE_S }) {
                Text(this.done).id('feedback-done').fontSize(FS_BODY).fontColor($r('app.color.text')).layoutWeight(1)
              }.width('100%').padding({ left: 14, right: 14, top: 12, bottom: 12 })
                .borderRadius(RADIUS_FIELD).backgroundColor($r('app.color.notice'))
                .margin({ bottom: SPACE_M }).transition(appearEffect())
            }

            FieldLabel({ title: '反馈内容', count:
              this.text.length > 0 ? `${grouped(this.text.trim().length)} / ${grouped(FEEDBACK_LIMITS.maxTextChars)}` : '' })
            TextArea({ text: this.text, placeholder: '写下问题或建议；出错的话，说说在哪一页、做了什么' })
              .id('feedback-text').width('100%').constraintSize({ minHeight: 132 })
              .barState(BarState.Off)
              .fontSize(FS_BODY).fontColor($r('app.color.text')).backgroundColor(Color.Transparent)
              .attributeModifier(this.textFocused ? FIELD_FRAME_FOCUSED : FIELD_FRAME_REST)
              .onFocus((): void => {
                this.textFocused = true;
                if (this.gripToken === null) this.gripToken = gripSideAdapter.hold();
              })
              .onBlur((): void => this.releaseGrip())
              .onChange((value: string): void => this.editText(value))
            FieldNote({ text: this.textNote, tone: 'ERROR' }).width('100%')

            Column() {
              FieldLabel({ title: '联系方式（选填）' })
              FormField({ fieldId: 'feedback-contact', text: this.contact, placeholder: '想收到回复可留邮箱或微信号',
                onInput: (value: string): void => this.editContact(value) })
                .width('100%')
              FieldNote({ text: this.contactNote, tone: 'ERROR' }).width('100%')
            }.width('100%').margin({ top: SPACE_L })

            Column() {
              FieldLabel({ title: '截图（选填）', count:
                this.shots.length > 0 ? `${this.shots.length} / ${FEEDBACK_LIMITS.maxShots}` : '' })
              Flex({ wrap: FlexWrap.Wrap, space: { main: LengthMetrics.vp(SPACE_M), cross: LengthMetrics.vp(SPACE_M) } }) {
                ForEach(this.shots, (item: ShownShot, index: number): void => {
                  Stack({ alignContent: Alignment.TopEnd }) {
                    Image(item.uri).width(SHOT_WIDTH).height(SHOT_HEIGHT).objectFit(ImageFit.Cover)
                      .accessibilityText(`第 ${index + 1} 张截图`)
                    Button({ type: ButtonType.Circle }) {
                      Icon({ path: ICON_CLOSE, iconSize: 14, color: Color.White })
                    }
                    .id(`feedback-shot-remove-${index}`).width(22).height(22).margin(SPACE_XS)
                    .backgroundColor($r('app.color.scrim'))
                    .responseRegion({ x: -13, y: -13, width: MIN_TOUCH, height: MIN_TOUCH })
                    .accessibilityText(`移除第 ${index + 1} 张截图`)
                    .enabled(!this.sending)
                    .onClick((): void => this.removeShot(index))
                  }
                  .width(SHOT_WIDTH).height(SHOT_HEIGHT).borderRadius(RADIUS_FIELD).clip(true)
                  .backgroundColor($r('app.color.surface'))
                  .border({ width: 0.5, color: $r('app.color.control'), radius: RADIUS_FIELD })
                }, (item: ShownShot): string => item.uri)
                if (this.shots.length < FEEDBACK_LIMITS.maxShots) {
                  // 加号与“添加”分两行：格子固定 74 宽，最大字号下一行放不下。
                  Column({ space: SPACE_XS }) {
                    Text('＋').fontSize(FS_NOTE).fontColor($r('app.color.ink'))
                    Text('添加').fontSize(FS_NOTE).fontColor($r('app.color.ink'))
                  }
                  .id('feedback-add-shot').width(SHOT_WIDTH).height(SHOT_HEIGHT).justifyContent(FlexAlign.Center)
                  .border({ width: 1, style: BorderStyle.Dashed, color: $r('app.color.ink'), radius: RADIUS_FIELD })
                  .accessibilityGroup(true).accessibilityText('添加截图')
                  .enabled(!this.sending && !this.picking)
                  .onClick((): void => { this.pickShots(); })
                }
              }.width('100%')
              FieldNote({ text: this.shotNote, tone: 'ERROR' }).width('100%')
              Text('截图会原样发送，可能含你的修习记录')
                .fontSize(FS_NOTE).fontColor($r('app.color.muted')).width('100%')
                .padding({ left: SPACE_S }).margin({ top: SPACE_S })
                .border({ width: { left: 2 }, color: $r('app.color.control') })
            }.width('100%').margin({ top: SPACE_L })
          }
          .width('100%').alignItems(HorizontalAlign.Start)
          .padding({ left: GUTTER, right: GUTTER, bottom: SPACE_M })
          .onAreaChange((): void => this.raiseBar())
        }
        .id('feedback-form').layoutWeight(1).scrollBar(BarState.Off).align(Alignment.Top)
        .onDidScroll((): void => this.raiseBar()).onAreaChange((): void => this.raiseBar())

        Column() {
          if (this.confirmingLeave) {
            Text('放弃这条反馈？').id('feedback-leave-title').fontSize(FS_BODY).fontColor($r('app.color.text'))
              .width('100%').textAlign(TextAlign.Center).margin({ bottom: SPACE_S })
            ConfirmActions({ confirmLabel: '放弃', confirmId: 'feedback-leave-confirm', cancelId: 'feedback-leave-cancel',
              danger: true, onConfirm: (): void => { this.stack.pop('back'); },
              onCancel: (): void => { this.confirmingLeave = false; } })
          } else {
            Text(this.version === '' ? '发送时仅附上版本号' : `发送时仅附上版本号 ${this.version}`).id('feedback-version')
              .fontSize(FS_NOTE).fontColor($r('app.color.muted')).width('100%').textAlign(TextAlign.Center)
              .margin({ bottom: SPACE_M })
            Button(this.sending ? '正在发送…' : '发送').id('feedback-send').width('100%')
              .height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
              .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
              .borderRadius(RADIUS_PILL).fontSize(FS_VALUE)
              .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_VALUE }).fontWeight(FontWeight.Medium)
              .fontColor($r('app.color.on_ink')).backgroundColor($r('app.color.ink_fill'))
              .enabled(!this.sending && this.version !== '')
              .onClick((): void => { this.send(); })
          }
        }
        .width('100%')
        .padding({ left: GUTTER, right: GUTTER, top: 12, bottom: 28 })
        .attributeModifier(this.barRaised ? SAVE_BAR_RAISED : SAVE_BAR_FLAT)
      }.width('100%').height('100%')
    }.hideTitleBar(true).backgroundColor($r('app.color.paper'))
      .onBackPressed((): boolean => { this.back(); return true; })
  }
}
