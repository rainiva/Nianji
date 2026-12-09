/**
 * 重复周期半屏面板：宣纸底托起静稳 5 项润玉单选大卡（复刻「日界时间」基因），
 * 选中「每周」展开 7 枚无框星期钮，选中「自选农历日」展开 5×6 逢五逢十齐整无框网格并自动滚入视野。
 */
import { safeAreaSignal } from '../../infrastructure/SafeAreaSignal';
import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import type { ScheduleKind, ScheduleSpec } from '../../domain/Schedule';
import {
  buildDraftSchedule, LUNAR_CUSTOM_THIRTY_NOTE, lunarDayLabel, SCHEDULE_OPTIONS, ScheduleOptionItem,
  toggleLunarDay, toggleWeekday, WEEKDAY_LABELS
} from '../../presentation/ScheduleForm';
import { Icon, ICON_CHECK } from '../Icon';
import { SheetHeader } from '../form/SheetHeader';
import { expandAnimation, expandEffect } from '../Motion';
import { flatPressFeedback } from '../PressFeedback';
import {
  FS_BODY, FS_META, FS_NOTE, FS_VALUE, GUTTER, MIN_TOUCH, RADIUS_CARD, RADIUS_FIELD,
  RADIUS_PILL, SPACE_L, SPACE_M, SPACE_S, SPACE_XS, WIDE_BUTTON_HEIGHT
} from '../Theme';

const LUNAR_ROWS: number[][] = [
  [1, 2, 3, 4, 5],
  [6, 7, 8, 9, 10],
  [11, 12, 13, 14, 15],
  [16, 17, 18, 19, 20],
  [21, 22, 23, 24, 25],
  [26, 27, 28, 29, 30],
];

const WEEKDAY_NUMS: number[] = [1, 2, 3, 4, 5, 6, 7];

/**
 * 星期与农历日格子的单一外观修饰器：彻底避免 .backgroundColor 与 pressFeedback 互相覆写导致的白底灰框残留。
 * 选中为淡绿实底 + 柔和绿框；未选为完全透明无框；按压时只柔化底色、保持对应边框不变。
 */
class ScheduleCellFrame implements AttributeModifier<CommonAttribute> {
  private selected: boolean;

  constructor(selected: boolean) {
    this.selected = selected;
  }

  applyNormalAttribute(instance: CommonAttribute): void {
    instance
      .borderRadius(RADIUS_FIELD)
      .backgroundColor(this.selected ? $r('app.color.ink_soft') : Color.Transparent)
      .border({
        width: this.selected ? 1 : 0,
        color: this.selected ? $r('app.color.ink_border_btn') : Color.Transparent,
        radius: RADIUS_FIELD,
      });
  }

  applyPressedAttribute(instance: CommonAttribute): void {
    instance
      .borderRadius(RADIUS_FIELD)
      .backgroundColor($r('app.color.press_wash'))
      .border({
        width: this.selected ? 1 : 0,
        color: this.selected ? $r('app.color.ink_border_btn') : Color.Transparent,
        radius: RADIUS_FIELD,
      });
  }
}

const CELL_SELECTED: ScheduleCellFrame = new ScheduleCellFrame(true);
const CELL_UNSELECTED: ScheduleCellFrame = new ScheduleCellFrame(false);

@ComponentV2
export struct ScheduleSheet {
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Require @Param initial: ScheduleSpec;
  @Event onConfirm: (spec: ScheduleSpec) => void = (spec: ScheduleSpec): void => {};
  @Event onCancel: () => void = (): void => {};
  @Local kind: ScheduleKind = 'EVERY_DAY';
  @Local weekdays: number[] = [6, 7];
  @Local lunarDays: number[] = [1, 15];
  private scroller: Scroller = new Scroller();

  aboutToAppear(): void {
    this.kind = this.initial.kind;
    if (this.initial.weekdays !== undefined && this.initial.weekdays.length > 0) {
      this.weekdays = this.initial.weekdays.slice();
    }
    if (this.initial.lunarDays !== undefined && this.initial.lunarDays.length > 0) {
      this.lunarDays = this.initial.lunarDays.slice();
    }
  }

  private selectKind(next: ScheduleKind): void {
    this.getUIContext().animateTo(expandAnimation(), (): void => {
      this.kind = next;
    });
    if (next === 'LUNAR_CUSTOM') {
      setTimeout((): void => {
        this.scroller.scrollEdge(Edge.Bottom);
      }, 120);
    }
  }

  private confirm(): void {
    this.onConfirm(buildDraftSchedule(this.kind, this.weekdays, this.lunarDays));
  }

  build() {
    Column() {
      Column() {
        SheetHeader({
          title: '重复周期',
          closeId: 'schedule-sheet-close',
          onClose: (): void => this.onCancel(),
        })
      }
      .width('100%')
      .padding({ left: GUTTER, right: GUTTER, top: SPACE_L })

      Scroll(this.scroller) {
        Column() {
          Column() {
            ForEach(SCHEDULE_OPTIONS, (option: ScheduleOptionItem, index: number): void => {
              Column() {
                if (index > 0) {
                  Row() {
                    Row().width('100%').height(0.5).backgroundColor($r('app.color.rule')).animation(null)
                  }.width('100%').padding({ left: SPACE_M, right: SPACE_M })
                }
                Row({ space: SPACE_S }) {
                  Column({ space: SPACE_XS }) {
                    Text(option.title)
                      .fontSize(FS_VALUE)
                      .fontWeight(this.kind === option.kind ? FontWeight.Medium : FontWeight.Normal)
                      .fontColor(this.kind === option.kind ? $r('app.color.ink') : $r('app.color.text'))
                    if (option.subtitle !== null) {
                      Text(option.subtitle)
                        .fontSize(FS_NOTE)
                        .fontColor($r('app.color.muted'))
                    }
                  }
                  .layoutWeight(1)
                  .alignItems(HorizontalAlign.Start)
                  Icon({ path: ICON_CHECK, iconSize: 18, color: $r('app.color.ink') })
                    .opacity(this.kind === option.kind ? 1 : 0)
                    .flexShrink(0)
                }
                .id(`schedule-option-${option.kind}`)
                .width('100%')
                .constraintSize({ minHeight: MIN_TOUCH })
                .padding({ left: SPACE_M, right: SPACE_M, top: 14, bottom: 14 })
                .alignItems(VerticalAlign.Center)
                .attributeModifier(flatPressFeedback)
                .accessibilityGroup(true)
                .accessibilityText(option.subtitle === null ? option.title : `${option.title}，${option.subtitle}`)
                .onClick((): void => this.selectKind(option.kind))

                if (option.kind === 'WEEKLY' && this.kind === 'WEEKLY') {
                  Row({ space: SPACE_XS }) {
                    ForEach(WEEKDAY_NUMS, (day: number): void => {
                      Column() {
                        Text(WEEKDAY_LABELS[day - 1])
                          .fontSize(FS_BODY)
                          .fontWeight(this.weekdays.includes(day) ? FontWeight.Medium : FontWeight.Normal)
                          .fontColor(this.weekdays.includes(day) ? $r('app.color.ink') : $r('app.color.text'))
                      }
                      .id(`schedule-weekday-${day}`)
                      .layoutWeight(1)
                      .constraintSize({ minHeight: MIN_TOUCH })
                      .justifyContent(FlexAlign.Center)
                      .alignItems(HorizontalAlign.Center)
                      .attributeModifier(this.weekdays.includes(day) ? CELL_SELECTED : CELL_UNSELECTED)
                      .accessibilityText(`周${WEEKDAY_LABELS[day - 1]}${this.weekdays.includes(day) ? '，已选' : ''}`)
                      .onClick((): void => {
                        this.weekdays = toggleWeekday(this.weekdays, day);
                      })
                    }, (day: number): string => `${day}-${this.weekdays.includes(day)}`)
                  }
                  .width('100%')
                  .padding({ left: SPACE_M, right: SPACE_M, top: SPACE_S, bottom: SPACE_M })
                  .transition(expandEffect())
                }

                if (option.kind === 'LUNAR_CUSTOM' && this.kind === 'LUNAR_CUSTOM') {
                  Column({ space: SPACE_XS }) {
                    ForEach(LUNAR_ROWS, (row: number[], rowIndex: number): void => {
                      Row({ space: SPACE_XS }) {
                        ForEach(row, (day: number): void => {
                          Column() {
                            Text(lunarDayLabel(day))
                              .fontSize(FS_NOTE)
                              .fontWeight(this.lunarDays.includes(day) ? FontWeight.Medium : FontWeight.Normal)
                              .fontColor(this.lunarDays.includes(day) ? $r('app.color.ink') : $r('app.color.text'))
                              .maxLines(1)
                          }
                          .id(`schedule-lunar-${day}`)
                          .layoutWeight(1)
                          .constraintSize({ minHeight: MIN_TOUCH })
                          .justifyContent(FlexAlign.Center)
                          .alignItems(HorizontalAlign.Center)
                          .attributeModifier(this.lunarDays.includes(day) ? CELL_SELECTED : CELL_UNSELECTED)
                          .accessibilityText(`农历${lunarDayLabel(day)}${this.lunarDays.includes(day) ? '，已选' : ''}`)
                          .onClick((): void => {
                            this.lunarDays = toggleLunarDay(this.lunarDays, day);
                          })
                        }, (day: number): string => `${day}-${this.lunarDays.includes(day)}`)
                      }.width('100%')
                    }, (row: number[], rowIndex: number): string => `${rowIndex}`)

                    if (this.lunarDays.includes(30)) {
                      Text(LUNAR_CUSTOM_THIRTY_NOTE)
                        .fontSize(FS_META)
                        .fontColor($r('app.color.muted'))
                        .width('100%')
                        .margin({ top: SPACE_S })
                        .transition(expandEffect())
                    }
                  }
                  .width('100%')
                  .padding({ left: SPACE_M, right: SPACE_M, top: SPACE_S, bottom: SPACE_M })
                  .transition(expandEffect())
                }
              }.width('100%')
            }, (option: ScheduleOptionItem): string => option.kind)
          }
          .width('100%')
          .backgroundColor($r('app.color.surface'))
          .borderRadius(RADIUS_CARD)
          .border({ width: 0.75, color: $r('app.color.card_border') })
          .clip(true)
        }
        .width('100%')
        .padding({ left: GUTTER, right: GUTTER, top: SPACE_XS, bottom: SPACE_M })
      }
      .id('schedule-sheet-scroll')
      .width('100%')
      .layoutWeight(stackedAt(this.textScale.fontScale) ? 1 : 0)
      .constraintSize(stackedAt(this.textScale.fontScale) ? {} : { maxHeight: 460 })
      .scrollBar(BarState.Off)
      .edgeEffect(EdgeEffect.Spring)
      .align(Alignment.Top)

      Column() {
        Button('确定')
          .id('schedule-sheet-confirm')
          .width('100%')
          .height(stackedAt(this.textScale.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
          .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
          .borderRadius(RADIUS_PILL)
          .fontSize(FS_VALUE)
          .fontWeight(FontWeight.Medium)
          .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_VALUE })
          .fontColor($r('app.color.on_ink'))
          .backgroundColor($r('app.color.ink_fill'))
          .onClick((): void => this.confirm())
      }
      .width('100%')
      .padding({ left: GUTTER, right: GUTTER, top: SPACE_S, bottom: SPACE_M + safeAreaSignal.bottom })
    }
    .width('100%')
    .height(stackedAt(this.textScale.fontScale) ? '100%' : undefined)
    .backgroundColor($r('app.color.paper'))
  }
}
