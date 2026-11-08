import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { LengthMetrics } from '@kit.ArkUI';
import type { TaskRowModel } from '../../presentation/TodayView';
import { gripSideAdapter, GripSideAdapter } from '../../infrastructure/GripSideAdapter';
import { textScaleSignal, TextScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import { Icon, ICON_CHEVRON } from '../Icon';
import {
  BUTTON_HEIGHT, FS_BODY, FS_NAME, FS_NOTE, FS_VALUE, RADIUS_PILL,
  ROW_PAD_BOTTOM, ROW_PAD_BOTTOM_DONE, ROW_PAD_TOP, ROW_PAD_TOP_DONE, TOUCH_REGION
} from '../Theme';
import { CountCirclesView } from './CountCirclesView';
import { noPressFeedback, pressFeedback } from '../PressFeedback';

/**
 * 记数台账的一行：左名称、右当日数值；中间记数圈；下方小字说明，行尾为主按钮（未记录）或灰色箭头（已记录）。
 * 除主按钮外整行是一个读屏焦点，读整句；点整行打开记录面板。主按钮靠握持侧，大字号时移到主体下方，单独可点、单独可读。
 */
@ComponentV2
export struct TaskRow {
  @Local fonts: FontSignal = fontSignal;
  @Require @Param row: TaskRowModel;
  @Param rowId: string = '';
  @Param animate: boolean = false;
  @Param busy: boolean = false;
  @Param lifted: boolean = false;
  @Event onPrimary: () => void = (): void => {};
  @Event onOpen: () => void = (): void => {};
  @Event onEdit: () => void = (): void => {};
  @Event onOrder: () => void = (): void => {};
  @Event onArchiveRequest: () => void = (): void => {};
  @Local buttonWidth: number = 0;
  @Local accessibleMenu: boolean = false;
  @Local grip: GripSideAdapter = gripSideAdapter;
  @Local textScale: TextScaleSignal = textScaleSignal;
  // 长按交给列表拖动；读屏仍可通过“更多操作”打开菜单，先收起再导航或弹窗。
  @Builder
  taskMenu(): void {
    Column() {
      Text('编辑').id('today-menu-edit').width('100%').constraintSize({ minHeight: 56 })
        .padding({ left: 16, right: 16 }).fontSize(FS_BODY).fontColor($r('app.color.text'))
        .onClick((): void => { this.accessibleMenu = false; this.onEdit(); })
      Column({ space: 2 }) {
        Text('归档').fontSize(FS_BODY).fontColor($r('app.color.text'))
        Text('今后不再出现，历史保留').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
      }.id('today-menu-archive').width('100%').constraintSize({ minHeight: 56 })
        .alignItems(HorizontalAlign.Start).justifyContent(FlexAlign.Center)
        .padding({ left: 16, right: 16, top: 8, bottom: 8 })
        .border({ width: { top: 1 }, color: $r('app.color.rule') })
        .onClick((): void => { this.accessibleMenu = false; this.onArchiveRequest(); })
      Text('调整顺序').id('today-menu-order').width('100%').constraintSize({ minHeight: 56 })
        .padding({ left: 16, right: 16 }).fontSize(FS_BODY).fontColor($r('app.color.text'))
        .border({ width: { top: 1 }, color: $r('app.color.rule') })
        .onClick((): void => { this.accessibleMenu = false; this.onOrder(); })
    }.width(220).alignItems(HorizontalAlign.Start)
      .padding({ top: 6, bottom: 6 }).enabled(!this.busy)
  }

  private valueColor(): ResourceColor {
    if (this.row.valueTone === 'GOLD') return $r('app.color.gold_text');
    if (this.row.valueTone === 'MUTED') return $r('app.color.muted');
    return $r('app.color.text');
  }

  @Builder
  rowContent(): void {
      Column() {
        Flex({ direction: stackedAt(this.textScale.fontScale) ? FlexDirection.Column : FlexDirection.Row,
          alignItems: stackedAt(this.textScale.fontScale) ? ItemAlign.Start : ItemAlign.End,
          space: { main: LengthMetrics.vp(stackedAt(this.textScale.fontScale) ? 0 : 12) } }) {
          if (stackedAt(this.textScale.fontScale)) {
            Column() {
              Text(this.row.name)
                .fontFamily(this.fonts.name).fontSize(FS_NAME)
                .fontColor(this.row.recorded ? $r('app.color.muted') : $r('app.color.text')).maxLines(2)
              if (this.row.nameNote !== null) {
                Text(this.row.nameNote).fontSize(FS_NOTE).fontColor($r('app.color.muted')).width('100%')
              }
            }.width('100%').alignItems(HorizontalAlign.Start)
          } else {
            Row({ space: 8 }) {
              Text(this.row.name)
                .fontFamily(this.fonts.name).fontSize(FS_NAME)
                .fontColor(this.row.recorded ? $r('app.color.muted') : $r('app.color.text')).maxLines(2)
                .flexShrink(1)
              if (this.row.nameNote !== null) {
                Text(this.row.nameNote).fontSize(FS_NOTE).fontColor($r('app.color.muted')).flexShrink(1)
              }
            }.layoutWeight(1).alignItems(VerticalAlign.Bottom)
          }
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
        if (this.row.circles !== null) {
          CountCirclesView({ circles: this.row.circles, animate: this.animate }).margin({ top: 9 })
        }
        Row({ space: 12 }) {
          Text(this.row.note).fontSize(FS_NOTE).fontColor($r('app.color.muted')).layoutWeight(1)
            .textAlign(this.grip.side === 'LEFT' && this.row.primaryLabel !== null && !stackedAt(this.textScale.fontScale)
              ? TextAlign.End : TextAlign.Start)
          if (this.row.primaryLabel === null) {
            Icon({ path: ICON_CHEVRON, iconSize: 20, color: $r('app.color.muted') })
          }
        }
        .width('100%')
        .constraintSize({ minHeight: this.row.primaryLabel !== null && !stackedAt(this.textScale.fontScale) ? BUTTON_HEIGHT : 0 })
        .margin({ top: 8 })
        .padding({
          left: this.row.primaryLabel !== null && !stackedAt(this.textScale.fontScale) && this.grip.side === 'LEFT'
            ? this.buttonWidth + 12 : 0,
          right: this.row.primaryLabel !== null && !stackedAt(this.textScale.fontScale) && this.grip.side === 'RIGHT'
            ? this.buttonWidth + 12 : 0,
        })
      }
      .id(this.rowId)
      // ListItem 已预留这 10vp；只有按下区域外扩，按钮与分隔线仍使用原内容宽度。
      .width('calc(100% + 20vp)').margin({ left: -10, right: -10 })
      .padding({
        left: 10, right: 10,
        top: this.row.recorded ? ROW_PAD_TOP_DONE : ROW_PAD_TOP,
        bottom: this.row.recorded ? ROW_PAD_BOTTOM_DONE : ROW_PAD_BOTTOM,
      })
      .accessibilityGroup(true)
      .accessibilityText(this.row.accessibilityText)
      .attributeModifier(this.lifted ? noPressFeedback : pressFeedback)
      .onClick((): void => { if (!this.busy && !this.lifted && !this.accessibleMenu) this.onOpen(); })
      .accessibilityCustomActions([{ name: '更多操作', onAction: (): void => {
        if (!this.busy) this.accessibleMenu = true;
      } }])
      .bindMenu(this.accessibleMenu, this.taskMenu(), {
        backgroundColor: $r('app.color.surface'), backgroundBlurStyle: BlurStyle.NONE,
        onDisappear: (): void => { this.accessibleMenu = false; },
      })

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

  build() {
    if (stackedAt(this.textScale.fontScale)) {
      Column() { this.rowContent() }
        .alignItems(this.grip.side === 'LEFT' ? HorizontalAlign.Start : HorizontalAlign.End)
        .width('100%')
        .border({ width: { bottom: this.lifted ? 0 : 1 }, color: $r('app.color.rule') })
    } else {
      Stack({ alignContent: this.grip.side === 'LEFT' ? Alignment.BottomStart : Alignment.BottomEnd }) {
        this.rowContent()
      }.width('100%').border({ width: { bottom: this.lifted ? 0 : 1 }, color: $r('app.color.rule') })
    }
  }
}
