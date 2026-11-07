import type { TaskRowModel } from '../../presentation/TodayView';
import type { HistoryRowModel } from '../../presentation/HistoryView';
import { Icon, ICON_CHEVRON } from '../Icon';
import { BUTTON_HEIGHT, FONT_KAI, FS_BODY, FS_NAME, FS_NOTE, FS_VALUE, RADIUS_PILL, TOUCH_REGION } from '../Theme';
import { CountCirclesView } from './CountCirclesView';

/**
 * 记数台账的一行：左名称、右当日数值；中间记数圈；下方小字说明，行尾为主按钮（未记录）或灰色箭头（已记录）。
 * 除主按钮外整行是一个读屏焦点，读整句；点整行打开记录面板。主按钮叠在右下角，单独可点、单独可读。
 */
@ComponentV2
export struct TaskRow {
  @Require @Param row: TaskRowModel | HistoryRowModel;
  @Param rowId: string = '';
  @Param animate: boolean = false;
  @Param busy: boolean = false;
  @Event onPrimary: () => void = (): void => {};
  @Event onOpen: () => void = (): void => {};
  @Local buttonWidth: number = 0;

  private archivedTag(): string | null {
    // 今日行没有归档字段；历史行沿用同一台账，只增加一个轻量标签。
    return (this.row as HistoryRowModel).archivedTag ?? null;
  }

  private valueColor(): ResourceColor {
    if (this.row.valueTone === 'GOLD') return $r('app.color.gold_text');
    if (this.row.valueTone === 'MUTED') return $r('app.color.muted');
    return $r('app.color.text');
  }

  build() {
    Stack({ alignContent: Alignment.BottomEnd }) {
      Column() {
        Row({ space: 12 }) {
          Row({ space: 8 }) {
            Text(this.row.name)
              .fontFamily(FONT_KAI).fontSize(FS_NAME).fontColor($r('app.color.text')).maxLines(2)
              .flexShrink(1)
            if (this.row.nameNote !== null) {
              Text(this.row.nameNote).fontSize(FS_NOTE).fontColor($r('app.color.muted')).flexShrink(1)
            }
            if (this.archivedTag() !== null) {
              Text(this.archivedTag() ?? '').fontSize(FS_NOTE).fontColor($r('app.color.muted')).flexShrink(1)
            }
          }.layoutWeight(1).alignItems(VerticalAlign.Bottom)
          Row({ space: 4 }) {
            Text(this.row.valueText)
              .fontSize(FS_VALUE)
              .fontWeight(this.row.valueTone === 'MUTED' ? FontWeight.Normal : FontWeight.Medium)
              .fontColor(this.valueColor())
            if (this.row.valueSuffix !== null) {
              Text(this.row.valueSuffix).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
            }
          }
          .alignItems(VerticalAlign.Bottom)
        }
        .width('100%')
        .alignItems(VerticalAlign.Bottom)
        if (this.row.circles !== null) {
          CountCirclesView({ circles: this.row.circles, animate: this.animate }).margin({ top: 9 })
        }
        Row({ space: 12 }) {
          Text(this.row.note).fontSize(FS_NOTE).fontColor($r('app.color.muted')).layoutWeight(1)
          if (this.row.primaryLabel === null) {
            Icon({ path: ICON_CHEVRON, iconSize: 20, color: $r('app.color.muted') })
          }
        }
        .width('100%')
        .constraintSize({ minHeight: this.row.primaryLabel !== null ? BUTTON_HEIGHT : 0 })
        .margin({ top: 8 })
        .padding({ right: this.row.primaryLabel === null ? 0 : this.buttonWidth + 12 })
      }
      .id(this.rowId)
      .width('100%')
      .padding({ top: 14, bottom: 12 })
      .accessibilityGroup(true)
      .accessibilityText(this.row.accessibilityText)
      .onClick((): void => this.onOpen())

      if (this.row.primaryLabel !== null) {
        Button(this.row.primaryLabel)
          .type(ButtonType.Capsule)
          .height(BUTTON_HEIGHT)
          .padding({ left: 14, right: 14 })
          .borderRadius(RADIUS_PILL)
          .fontSize(FS_BODY)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.on_ink'))
          .backgroundColor($r('app.color.ink'))
          .responseRegion(TOUCH_REGION)
          .margin({ bottom: 12 })
          .enabled(!this.busy)
          .onAreaChange((oldArea: Area, newArea: Area): void => {
            this.buttonWidth = Number(newArea.width);
          })
          .onClick((): void => this.onPrimary())
      }
    }
    .width('100%')
    .border({ width: { bottom: 1 }, color: $r('app.color.rule') })
  }
}
