/**
 * 暂停日课半屏面板：宣纸托 2 行润玉卡（开始暂停 + 到期自动恢复开关），打开开关平滑展开「恢复日期」，
 * 卡下仅 1 句动态人话结论，底部通栏确认按钮；若已处于暂停或待生效暂停，同时提供「立即恢复 / 取消暂停」。
 */
import { safeAreaSignal } from '../../infrastructure/SafeAreaSignal';
import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { stackedAt } from '../../presentation/TextScale';
import { addDays, type LocalDate } from '../../domain/LocalDate';
import type { PauseSpan } from '../../domain/Schedule';
import { localDate, monthDay } from '../../presentation/Format';
import {
  defaultPauseStart, normalizePauseDates, pausePreviewSentence
} from '../../presentation/ScheduleForm';
import { Icon, ICON_CHEVRON } from '../Icon';
import { FieldNote } from '../form/FormParts';
import { SheetHeader } from '../form/SheetHeader';
import { expandAnimation, expandEffect } from '../Motion';
import { flatPressFeedback } from '../PressFeedback';
import {
  FS_BODY, FS_META, FS_NOTE, FS_SECTION, FS_VALUE, GUTTER, MIN_TOUCH, RADIUS_CARD, RADIUS_PILL,
  SPACE_L, SPACE_M, SPACE_S, SPACE_XS, WIDE_BUTTON_HEIGHT
} from '../Theme';

@ComponentV2
export struct PauseSheet {
  @Local fonts: FontSignal = fontSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Require @Param today: LocalDate;
  @Param existing: PauseSpan | null = null;
  @Param hasTodayRecord: boolean = false;
  @Param busy: boolean = false;
  @Param failure: string | null = null;
  @Event onSave: (startDate: LocalDate, resumeDate: LocalDate | null) => void =
    (startDate: LocalDate, resumeDate: LocalDate | null): void => {};
  @Event onClearPause: () => void = (): void => {};
  @Event onCancel: () => void = (): void => {};

  @Local startDate: LocalDate = '';
  @Local autoResume: boolean = false;
  @Local resumeDate: LocalDate = '';

  aboutToAppear(): void {
    const initialStart = this.existing !== null && this.existing.startDate >= this.today
      ? this.existing.startDate
      : defaultPauseStart(this.hasTodayRecord, this.today);
    this.startDate = initialStart;
    if (this.existing !== null && this.existing.resumeDate !== null && this.existing.resumeDate > initialStart) {
      this.autoResume = true;
      this.resumeDate = this.existing.resumeDate;
    } else {
      this.autoResume = false;
      this.resumeDate = addDays(initialStart, 7);
    }
  }

  private toDate(iso: LocalDate): Date {
    const parts = iso.split('-').map((p: string): number => Number(p));
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  private maxPickerDate(): Date {
    const parts = this.today.split('-').map((p: string): number => Number(p));
    return new Date(parts[0] + 10, 11, 31);
  }

  private pickStartDate(): void {
    this.getUIContext().showDatePickerDialog({
      start: this.toDate(this.today),
      end: this.maxPickerDate(),
      selected: this.toDate(this.startDate),
      onDateAccept: (value: Date): void => {
        const picked = localDate(value.getFullYear(), value.getMonth() + 1, value.getDate());
        this.startDate = picked < this.today ? this.today : picked;
        const normalized = normalizePauseDates(this.startDate, this.resumeDate);
        if (normalized !== null) this.resumeDate = normalized;
      },
    });
  }

  private pickResumeDate(): void {
    const minResume = addDays(this.startDate, 1);
    const selected = this.resumeDate > this.startDate ? this.resumeDate : minResume;
    this.getUIContext().showDatePickerDialog({
      start: this.toDate(minResume),
      end: this.maxPickerDate(),
      selected: this.toDate(selected),
      onDateAccept: (value: Date): void => {
        const picked = localDate(value.getFullYear(), value.getMonth() + 1, value.getDate());
        this.resumeDate = picked <= this.startDate ? minResume : picked;
      },
    });
  }

  private startLabel(): string {
    if (this.startDate === this.today) return `${monthDay(this.startDate)}（今天）`;
    if (this.startDate === addDays(this.today, 1)) return `${monthDay(this.startDate)}（明天）`;
    return monthDay(this.startDate);
  }

  private clearActionLabel(): string {
    if (this.existing !== null && this.existing.startDate > this.today) return '取消已安排暂停';
    return '立即恢复日课';
  }

  build() {
    Column() {
      Column() {
        SheetHeader({
          title: '暂停日课',
          closeId: 'pause-sheet-close',
          onClose: (): void => this.onCancel(),
        })
      }
      .width('100%')
      .padding({ left: GUTTER, right: GUTTER, top: SPACE_L })

      Scroll() {
        Column() {
          Column() {
            Row({ space: SPACE_S }) {
              Text('开始暂停').fontSize(FS_VALUE).fontColor($r('app.color.text')).layoutWeight(1)
              Text(this.startLabel()).fontSize(FS_BODY).fontColor($r('app.color.ink'))
              Icon({ path: ICON_CHEVRON, iconSize: 18, color: $r('app.color.muted') }).flexShrink(0)
            }
            .id('pause-start-row')
            .width('100%')
            .constraintSize({ minHeight: MIN_TOUCH })
            .padding({ left: SPACE_M, right: SPACE_M, top: 14, bottom: 14 })
            .alignItems(VerticalAlign.Center)
            .attributeModifier(flatPressFeedback)
            .onClick((): void => this.pickStartDate())

            Row() {
              Row().width('100%').height(0.5).backgroundColor($r('app.color.rule')).animation(null)
            }.width('100%').padding({ left: SPACE_M, right: SPACE_M })

            Row({ space: SPACE_S }) {
              Text('到期自动恢复').fontSize(FS_VALUE).fontColor($r('app.color.text')).layoutWeight(1)
              Toggle({ type: ToggleType.Switch, isOn: this.autoResume })
                .id('pause-auto-toggle')
                .selectedColor($r('app.color.ink_fill'))
                .onChange((isOn: boolean): void => {
                  this.getUIContext().animateTo(expandAnimation(), (): void => {
                    this.autoResume = isOn;
                    if (isOn) {
                      const normalized = normalizePauseDates(this.startDate, this.resumeDate);
                      this.resumeDate = normalized ?? addDays(this.startDate, 7);
                    }
                  });
                })
            }
            .width('100%')
            .constraintSize({ minHeight: MIN_TOUCH })
            .padding({ left: SPACE_M, right: SPACE_M, top: 10, bottom: 10 })
            .alignItems(VerticalAlign.Center)

            if (this.autoResume) {
              Column() {
                Row() {
                  Row().width('100%').height(0.5).backgroundColor($r('app.color.rule')).animation(null)
                }.width('100%').padding({ left: SPACE_M, right: SPACE_M })
                Row({ space: SPACE_S }) {
                  Text('恢复日期').fontSize(FS_VALUE).fontColor($r('app.color.text')).layoutWeight(1)
                  Text(monthDay(this.resumeDate)).fontSize(FS_BODY).fontColor($r('app.color.ink'))
                  Icon({ path: ICON_CHEVRON, iconSize: 18, color: $r('app.color.muted') }).flexShrink(0)
                }
                .id('pause-resume-row')
                .width('100%')
                .constraintSize({ minHeight: MIN_TOUCH })
                .padding({ left: SPACE_M, right: SPACE_M, top: 14, bottom: 14 })
                .alignItems(VerticalAlign.Center)
                .attributeModifier(flatPressFeedback)
                .onClick((): void => this.pickResumeDate())
              }
              .width('100%')
              .transition(expandEffect())
            }
          }
          .width('100%')
          .backgroundColor($r('app.color.surface'))
          .borderRadius(RADIUS_CARD)
          .border({ width: 0.75, color: $r('app.color.card_border') })
          .clip(true)

          Text(pausePreviewSentence(this.startDate, this.autoResume, this.autoResume ? this.resumeDate : null, this.today))
            .id('pause-preview-text')
            .fontSize(FS_NOTE)
            .fontColor($r('app.color.muted'))
            .width('100%')
            .margin({ top: SPACE_M })

          FieldNote({ text: this.failure, tone: 'ERROR' })
        }
        .width('100%')
        .padding({ left: GUTTER, right: GUTTER, top: SPACE_XS, bottom: SPACE_M })
      }
      .id('pause-sheet-scroll')
      .width('100%')
      .layoutWeight(stackedAt(this.textScale.fontScale) ? 1 : 0)
      .scrollBar(BarState.Off)
      .edgeEffect(EdgeEffect.Spring)
      .align(Alignment.Top)

      Column({ space: SPACE_S }) {
        Button('确认暂停')
          .id('pause-sheet-confirm')
          .width('100%')
          .height(stackedAt(this.textScale.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
          .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
          .borderRadius(RADIUS_PILL)
          .fontSize(FS_VALUE)
          .fontWeight(FontWeight.Medium)
          .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_VALUE })
          .fontColor($r('app.color.on_ink'))
          .backgroundColor($r('app.color.ink_fill'))
          .enabled(!this.busy)
          .onClick((): void => {
            this.onSave(this.startDate, this.autoResume ? this.resumeDate : null);
          })

        if (this.existing !== null) {
          Button(this.clearActionLabel())
            .id('pause-sheet-clear')
            .width('100%')
            .height(stackedAt(this.textScale.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
            .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
            .borderRadius(RADIUS_PILL)
            .fontSize(FS_BODY)
            .fontWeight(FontWeight.Medium)
            .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
            .fontColor($r('app.color.text'))
            .backgroundColor($r('app.color.soft_btn'))
            .enabled(!this.busy)
            .onClick((): void => this.onClearPause())
        }
      }
      .width('100%')
      .padding({ left: GUTTER, right: GUTTER, top: SPACE_S, bottom: SPACE_M + safeAreaSignal.bottom })
    }
    .width('100%')
    .height(stackedAt(this.textScale.fontScale) ? '100%' : undefined)
    .backgroundColor($r('app.color.paper'))
  }
}
