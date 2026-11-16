import { DayCell, dayCellText, maxNavigableDate, monthGrid, weekRange, weekStrip } from '../../presentation/HistoryView';
import { CHROME_MAX_FONT_SCALE } from '../../presentation/TextScale';
import {
  FS_NOTE, FS_VALUE, MIN_TOUCH, RADIUS_FIELD, SPACE_XS
} from '../Theme';
import { ChoiceFrame } from '../form/FormParts';
import { expandEffect } from '../Motion';

/** 独立日期格使 V2 的选中态与记录状态随 @Param 刷新，不把状态传入带参数的构建器。 */
@ComponentV2
struct DateCell {
  @Require @Param day: DayCell;
  @Param showWeekday: boolean = true;
  @Event onSelect: (date: string) => void = (date: string): void => {};

  private color(): ResourceColor {
    if (this.day.selected) return $r('app.color.ink');
    if (this.day.state !== 'FUTURE') return $r('app.color.text');
    return $r('app.color.control');
  }

  build() {
    Column({ space: SPACE_XS }) {
      if (this.showWeekday) {
        Text(this.day.weekday).fontSize(FS_NOTE).maxFontScale(CHROME_MAX_FONT_SCALE).fontColor(this.color())
          .fontWeight(this.day.selected ? FontWeight.Medium : FontWeight.Normal)
      }
      Text(this.day.day).fontSize(FS_VALUE).maxFontScale(CHROME_MAX_FONT_SCALE).fontColor(this.color())
        .fontWeight(this.day.selected ? FontWeight.Medium : FontWeight.Normal)
      // 空日保留同样的点位高度，记录状态变化时日期数字不会上下跳动。
      Row() {
        if (this.day.state === 'RECORDED' || this.day.state === 'FUTURE_RECORDED') {
          Circle().width(5).height(5)
            .fill($r('app.color.ink'))
            .id(`history-dot-${this.day.date}`)
            .accessibilityLevel('no')
        }
      }.width(5).height(5).accessibilityLevel('no')
    }
    .id(`history-day-${this.day.date}`)
    .width('100%')
    .constraintSize({ minWidth: MIN_TOUCH, minHeight: MIN_TOUCH })
    .padding({ top: 8, bottom: 8 })
    .justifyContent(FlexAlign.Center)
    .borderRadius(RADIUS_FIELD)
    .attributeModifier(new ChoiceFrame(this.day.selected, RADIUS_FIELD, false, true))
    .opacity(this.day.state === 'FUTURE' ? 0.4 : 1)
    .enabled(this.day.state !== 'FUTURE')
    .accessibilityGroup(true)
    .accessibilityText(dayCellText(this.day))
    .onClick((): void => { if (this.day.state !== 'FUTURE') this.onSelect(this.day.date); })
  }
}

/** 七列各保留 48vp；箭头由页头承载，日期条只负责选日与周滑动。 */
@ComponentV2
export struct DateStrip {
  @Param selected: string = '';
  @Param today: string = '';
  @Param recordedDates: string[] = [];
  @Param expanded: boolean = false;
  @Event onSelect: (date: string) => void = (date: string): void => {};
  @Event onShift: (weeks: number) => void = (weeks: number): void => {};

  private nextEnabled(): boolean {
    return this.selected !== '' && this.today !== ''
      && weekRange(this.selected).from < weekRange(maxNavigableDate(this.today, this.recordedDates)).from;
  }

  build() {
    Column() {
      if (this.selected !== '' && this.today !== '') {
        if (!this.expanded) {
          Row() {
            // 保存后记录状态、选日后选中态都会变；键包含两者，避免复用旧格子的闭包数据。
            ForEach(weekStrip(this.selected, this.today, this.recordedDates).days, (day: DayCell): void => {
              DateCell({ day: day, onSelect: (date: string): void => this.onSelect(date) }).layoutWeight(1)
            }, (day: DayCell): string => `${day.date}-${day.state}-${day.selected}`)
          }.width('100%').transition(expandEffect())
        } else {
          Column() {
            Row() {
              ForEach(monthGrid(this.selected, this.today, this.recordedDates).weekdays, (name: string): void => {
                Text(name).fontSize(FS_NOTE).maxFontScale(CHROME_MAX_FONT_SCALE).fontColor($r('app.color.control'))
                  .layoutWeight(1).textAlign(TextAlign.Center)
                  .constraintSize({ minWidth: MIN_TOUCH }).padding({ top: 8, bottom: 8 })
              }, (name: string): string => name)
            }.width('100%')
            ForEach(monthGrid(this.selected, this.today, this.recordedDates).weeks, (week: (DayCell | null)[]): void => {
              Row() {
                ForEach(week, (day: DayCell | null): void => {
                  if (day !== null) {
                    DateCell({ day: day, showWeekday: false, onSelect: (date: string): void => this.onSelect(date) }).layoutWeight(1)
                  } else {
                    Blank().layoutWeight(1).constraintSize({ minWidth: MIN_TOUCH })
                  }
                }, (day: DayCell | null, index: number): string => day === null ? `blank-${index}` : `${day.date}-${day.state}-${day.selected}`)
              }.width('100%')
            }, (week: (DayCell | null)[], index: number): string => `${index}-${week.map((day: DayCell | null): string => day === null ? '' : `${day.date}-${day.state}-${day.selected}`).join(',')}`)
          }.width('100%').transition(expandEffect())
        }
      }
    }
    .width('100%')
    // 高度在 expandAnimation 里变化；裁掉还没让出位置的整月格子，看起来是向下拉开。
    .clip(true)
    .gesture(
      PanGesture({ direction: PanDirection.Horizontal, distance: 40 })
        .onActionEnd((event: GestureEvent): void => {
          if (!this.expanded && event.offsetX >= 40) this.onShift(-1);
          else if (!this.expanded && event.offsetX <= -40 && this.nextEnabled()) this.onShift(1);
        })
    )
  }
}
