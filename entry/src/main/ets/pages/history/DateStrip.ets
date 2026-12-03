import {
  DayCell, dateStrip, dayCellText, maxNavigableDate, StripCell, StripRow, WEEKDAY_NAMES, weekRange
} from '../../presentation/HistoryView';
import { CHROME_MAX_FONT_SCALE } from '../../presentation/TextScale';
import {
  FS_NOTE, FS_VALUE, MIN_TOUCH, RADIUS_FIELD, SPACE_XS
} from '../Theme';
import { ChoiceFrame } from '../form/FormParts';

/** 独立日期格使 V2 的选中态与记录状态随 @Param 刷新，不把状态传入带参数的构建器。 */
@ComponentV2
struct DateCell {
  @Require @Param day: DayCell;
  // 收起的行与整月时的邻月格：换掉查找 ID，读屏与点按都跳过；淡出由日期条在拉开收起的同一动画里做。
  @Param hidden: boolean = false;
  @Event onSelect: (date: string) => void = (date: string): void => {};

  private color(): ResourceColor {
    if (this.day.selected) return $r('app.color.ink');
    if (this.day.state !== 'FUTURE') return $r('app.color.text');
    return $r('app.color.control');
  }

  build() {
    Column({ space: SPACE_XS }) {
      Text(this.day.day).fontSize(FS_VALUE).maxFontScale(CHROME_MAX_FONT_SCALE).fontColor(this.color())
        .fontWeight(this.day.selected ? FontWeight.Medium : FontWeight.Normal)
      // 空日保留同样的点位高度，记录状态变化时日期数字不会上下跳动；坚持纯灰绿单色，不做打卡墙。
      Row() {
        if (this.day.state === 'RECORDED' || this.day.state === 'FUTURE_RECORDED') {
          Circle().width(5).height(5)
            .fill($r('app.color.ink'))
            .id(this.hidden ? `history-hidden-dot-${this.day.date}` : `history-dot-${this.day.date}`)
            .accessibilityLevel('no')
        }
      }.width(5).height(5).accessibilityLevel('no')
    }
    .id(this.hidden ? `history-hidden-${this.day.date}` : `history-day-${this.day.date}`)
    .width('100%')
    // 宽度只随七列平分，不设最小宽：窄屏上 7×48vp 放不下，强设会让格子互相重叠，最右一格被裁掉。
    .constraintSize({ minHeight: MIN_TOUCH })
    .padding({ top: 8, bottom: 8 })
    .justifyContent(FlexAlign.Center)
    .borderRadius(RADIUS_FIELD)
    .attributeModifier(new ChoiceFrame(this.day.selected, RADIUS_FIELD, false, true,
      $r('app.color.paper'), $r('app.color.control'), 0.75, 0.5, $r('app.color.ink_border_btn')))
    .opacity(this.day.state === 'FUTURE' ? 0.4 : 1)
    .enabled(!this.hidden && this.day.state !== 'FUTURE')
    .accessibilityLevel(this.hidden ? 'no-hide-descendants' : 'auto')
    .accessibilityGroup(true)
    .accessibilityText(dayCellText(this.day))
    .onClick((): void => { if (!this.hidden && this.day.state !== 'FUTURE') this.onSelect(this.day.date); })
  }
}


/** 七列平分宽度；箭头由页头承载，日期条负责选日、周滑动及轻跟手两档拖拽时的选中周锚定展开。 */
@ComponentV2
export struct DateStrip {
  @Param selected: string = '';
  @Param today: string = '';
  @Param recordedDates: string[] = [];
  @Param expanded: boolean = false;
  @Param dragProgress: number | null = null; // 垂直轻跟手拖拽时的实时进度 0..1；非拖拽为 null
  @Event onSelect: (date: string) => void = (date: string): void => {};
  @Event onShift: (weeks: number) => void = (weeks: number): void => {};
  @Event onRowHeightChange: (height: number, extraRows: number) => void =
    (height: number, extraRows: number): void => {};
  @Local rowHeight: number = 0;

  private openRatio(): number {
    if (this.dragProgress !== null) return Math.max(0, Math.min(1, this.dragProgress));
    return this.expanded ? 1 : 0;
  }

  private nextEnabled(): boolean {
    return this.selected !== '' && this.today !== ''
      && weekRange(this.selected).from < weekRange(maxNavigableDate(this.today, this.recordedDates)).from;
  }

  private rows(): StripRow[] {
    return dateStrip(this.selected, this.today, this.recordedDates).rows;
  }

  private selectedIndex(): number {
    return this.rows().findIndex((row: StripRow): boolean => row.selected);
  }

  private rowsAbove(): StripRow[] {
    return this.rows().slice(0, this.selectedIndex());
  }

  private selectedRows(): StripRow[] {
    return this.rows().slice(this.selectedIndex(), this.selectedIndex() + 1);
  }

  private rowsBelow(): StripRow[] {
    return this.rows().slice(this.selectedIndex() + 1);
  }

  private cellHidden(row: StripRow, cell: StripCell): boolean {
    return row.selected ? this.expanded && !cell.inMonth : !this.expanded;
  }

  private cellOpacity(row: StripRow, cell: StripCell): number {
    const ratio = this.openRatio();
    if (row.selected) return cell.inMonth ? 1 : Math.max(0, 1 - ratio * 1.4);
    // 温和提前淡出：最后 20% 靠近底部发丝线前已彻底隐形防穿字，前 80% 顺着 400ms 动画从容渐隐。
    return Math.max(0, (ratio - 0.2) / 0.8);
  }

  /** 整月里的一周。透明度写在日期条这一层，与行块高度在同一个动画里变；写进子组件参数会在动画外才生效。 */
  @Builder
  weekRow(row: StripRow): void {
    Row() {
      ForEach(row.cells, (cell: StripCell | null): void => {
        if (cell !== null) {
          DateCell({ day: cell.day, hidden: this.cellHidden(row, cell), onSelect: (date: string): void => this.onSelect(date) })
            .layoutWeight(1)
            .opacity(this.cellOpacity(row, cell))
        } else {
          Blank().layoutWeight(1)
        }
      }, (cell: StripCell | null, index: number): string => cell === null ? `blank-${index}`
        : `${cell.day.date}-${cell.day.state}-${cell.day.selected}`)
    }.width('100%')
  }

  /** 键只含格子内容，不含展开状态：拉开收起时各行原地不动；换周、选日、记录变化时整行重建，不会上下滑。 */
  private rowKey(row: StripRow): string {
    return row.cells.map((cell: StripCell | null): string =>
      cell === null ? '' : `${cell.day.date}-${cell.day.state}-${cell.day.selected}`).join(',');
  }

  build() {
    Column() {
      if (this.selected !== '' && this.today !== '') {
        Row() {
          ForEach(dateStrip(this.selected, this.today, this.recordedDates).weekdays, (name: string): void => {
            Text(name).fontSize(FS_NOTE).maxFontScale(CHROME_MAX_FONT_SCALE).fontColor($r('app.color.muted'))
              .layoutWeight(1).textAlign(TextAlign.Center)
              .padding({ top: 6, bottom: 6 })
          }, (name: string): string => name)
        }.width('100%')
        // 选中周上方的几周是一整块：收起时高度为零，拉开或轻跟手下拉时贴着底边从星期行下面整块滑出。
        Stack({ alignContent: Alignment.Bottom }) {
          Column() {
            ForEach(this.rowsAbove(), (row: StripRow): void => {
              this.weekRow(row)
            }, (row: StripRow): string => this.rowKey(row))
          }.width('100%').height(this.rowsAbove().length * this.rowHeight)
        }
        .width('100%')
        .height(this.rowsAbove().length * this.rowHeight * this.openRatio())
        .clip(true)
        .hitTestBehavior(this.expanded ? HitTestMode.Default : HitTestMode.None)
        .accessibilityLevel(this.expanded ? 'auto' : 'no-hide-descendants')
        // 选中周始终露出，它的自然高度就是每一周的行高。
        ForEach(this.selectedRows(), (row: StripRow): void => {
          Column() {
            this.weekRow(row)
          }
          .width('100%')
          .onSizeChange((oldValue: SizeOptions, newValue: SizeOptions): void => {
            const h = newValue.height as number;
            this.rowHeight = h;
            this.onRowHeightChange(h, Math.max(1, this.rows().length - 1));
          })
        }, (row: StripRow): string => this.rowKey(row))
        // 下方的几周也是一整块，随窗口变高从上往下露出。
        Stack({ alignContent: Alignment.Top }) {
          Column() {
            ForEach(this.rowsBelow(), (row: StripRow): void => {
              this.weekRow(row)
            }, (row: StripRow): string => this.rowKey(row))
          }.width('100%').height(this.rowsBelow().length * this.rowHeight)
        }
        .width('100%')
        .height(this.rowsBelow().length * this.rowHeight * this.openRatio())
        .clip(true)
        .hitTestBehavior(this.expanded ? HitTestMode.Default : HitTestMode.None)
        .accessibilityLevel(this.expanded ? 'auto' : 'no-hide-descendants')
      } else {
        // 兜底保留与周条严格等高的星期行和隐形占位行，避免未就绪时高度塌成 0 再骤然撑开。
        Row() {
          ForEach(WEEKDAY_NAMES, (name: string): void => {
            Text(name).fontSize(FS_NOTE).maxFontScale(CHROME_MAX_FONT_SCALE).fontColor($r('app.color.muted'))
              .layoutWeight(1).textAlign(TextAlign.Center)
              .padding({ top: 6, bottom: 6 })
          }, (name: string): string => name)
        }.width('100%')
        Column({ space: SPACE_XS }) {
          Text('0').fontSize(FS_VALUE).maxFontScale(CHROME_MAX_FONT_SCALE)
          Row().width(5).height(5)
        }
        .width('100%')
        .constraintSize({ minHeight: MIN_TOUCH })
        .padding({ top: 8, bottom: 8 })
        .opacity(0)
        .accessibilityLevel('no-hide-descendants')
        .onSizeChange((oldValue: SizeOptions, newValue: SizeOptions): void => {
          const h = newValue.height as number;
          if (h > 0) {
            this.rowHeight = h;
            this.onRowHeightChange(h, 4);
          }
        })
      }
    }
    .width('100%')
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
