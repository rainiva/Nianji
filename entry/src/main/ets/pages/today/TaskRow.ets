import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { motionReduced } from '../../infrastructure/Feedback';
import { curves, LengthMetrics } from '@kit.ArkUI';
import type { TaskRowModel } from '../../presentation/TodayView';
import { textScaleSignal, TextScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import { ARCHIVE_NOTE } from '../../presentation/TaskEditForm';
import { Icon, ICON_CHEVRON } from '../Icon';
import {
  FS_BODY, FS_META, FS_NAME, FS_NOTE, MIN_TOUCH, RADIUS_CARD, RADIUS_PILL, SEQUENCE_TRACK_DELAY_MS,
  SEQUENCE_TRACK_MS, SPACE_S, SPACE_XS, TODAY_BUTTON_HEIGHT, TODAY_BUTTON_MIN_WIDTH, TODAY_CARD_MIN_HEIGHT,
  TODAY_CARD_TALL_MIN_HEIGHT, TODAY_TOUCH_REGION
} from '../Theme';
import { CountCirclesView } from './CountCirclesView';
import { cardDoneFeedback, cardRestFeedback, noPressFeedback, pillPressFeedback, pressFeedback } from '../PressFeedback';

/**
 * 今日页独立润玉轻卡（方案 B 等高对称网格 + B2 按钮语义分治）：
 * - 未记录快捷直记（RECORD_TARGET）：左右分栏，右侧通透空心绿框胶囊垂直居中于整卡右端；
 *   普通记数左列严格两行（名称 + 记数圈），隐去“每圈 N 单位”注脚保持所有未记录卡严格等高（点开记录面板可见完整换算）。
 * - 未记录打开面板（OPEN_PANEL，顺序通读与无目标日课）：右上改为无框深灰绿文字配右箭头（“记录品数 >”/“记录 >”），
 *   与一键直记胶囊明确区隔，同时解放第 2 行全宽以从容展示长经品目；顺序通读底缘配 3vp 柔和经卷推进轨与同行部次坐标。
 * - 已记录常规字号：数字回流第 1 行右上角，第 2 行通宽展开；未达标普通日课在右下角保留“每圈 N 单位”，已达标实底微退并收净注脚。
 * - 大字号下按钮、底轨坐标与副行自动上下堆叠不裁切。
 */
@ComponentV2
export struct TaskRow {
  @Local fonts: FontSignal = fontSignal;
  @Require @Param row: TaskRowModel;
  @Param rowId: string = '';
  @Param animate: boolean = false;
  @Param busy: boolean = false;
  @Param lifted: boolean = false;
  @Param preview: boolean = false;
  @Event onPrimary: () => void = (): void => {};
  @Event onOpen: () => void = (): void => {};
  @Event onEdit: () => void = (): void => {};
  @Event onOrder: () => void = (): void => {};
  @Event onArchiveRequest: () => void = (): void => {};
  @Local accessibleMenu: boolean = false;
  @Local textScale: TextScaleSignal = textScaleSignal;

  // 长按交给列表拖动；读屏仍可通过“更多操作”打开菜单，先收起再导航或弹窗。
  @Builder
  taskMenu(): void {
    Column() {
      Text('编辑').id('today-menu-edit').width('100%').constraintSize({ minHeight: 56 })
        .padding({ left: 16, right: 16 }).fontSize(FS_BODY).fontColor($r('app.color.text'))
        .onClick((): void => { this.accessibleMenu = false; this.onEdit(); })
      Column({ space: SPACE_XS }) {
        Text('归档').fontSize(FS_BODY).fontColor($r('app.color.text'))
        Text(ARCHIVE_NOTE).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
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

  private inlineScaleNote(): boolean {
    if (this.row.circles === null || this.row.scaleNote === null || this.row.subtaskNote !== null) return false;
    if (this.row.circles.overflowText !== null || this.row.circles.segments.length > 1) return false;
    return this.row.circleCount <= 5 ? this.row.scaleNote.length <= 16 : this.row.scaleNote.length <= 10;
  }

  private showScaleNote(): boolean {
    return this.row.scaleNote !== null && this.row.recorded && !this.row.reached;
  }

  @Builder
  primaryActionButton(): void {
    if (this.row.primaryLabel !== null) {
      Button(this.row.primaryLabel)
        .type(ButtonType.Capsule)
        .height(stackedAt(this.textScale.fontScale) ? undefined : TODAY_BUTTON_HEIGHT)
        .constraintSize({
          minWidth: stackedAt(this.textScale.fontScale) ? undefined : TODAY_BUTTON_MIN_WIDTH,
          minHeight: stackedAt(this.textScale.fontScale) ? MIN_TOUCH : TODAY_BUTTON_HEIGHT,
        })
        .width(stackedAt(this.textScale.fontScale) ? '100%' : undefined)
        .padding({ left: 12, right: 12 })
        .borderRadius(RADIUS_PILL)
        .fontSize(FS_NOTE)
        .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_NOTE })
        .fontWeight(FontWeight.Medium)
        // 全圆胶囊通透细描边（80% ink）：外方内圆呼应记数圆圈与全应用弹窗按钮，不抢润玉卡面焦点。
        .fontColor($r('app.color.ink'))
        .border({ width: 1, color: $r('app.color.ink_border_btn'), radius: RADIUS_PILL })
        .stateEffect(false)
        .attributeModifier(pillPressFeedback)
        .responseRegion(stackedAt(this.textScale.fontScale)
          ? { x: 0, y: 0, width: '100%', height: '100%' } : TODAY_TOUCH_REGION)
        .flexShrink(0)
        .enabled(!this.busy)
        .hitTestBehavior(this.preview ? HitTestMode.None : HitTestMode.Default)
        .onClick((): void => this.onPrimary())
    }
  }

  /** 无框打开面板轻入口（B2：顺序通读“记录品数 >”与无目标日课“记录 >”，与一键直记胶囊清晰区分）。 */
  @Builder
  panelActionTrigger(): void {
    if (this.row.primaryLabel !== null) {
      Row({ space: SPACE_XS }) {
        Text(this.row.primaryLabel)
          .fontSize(FS_NOTE)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.ink'))
          .maxLines(1)
        Icon({ path: ICON_CHEVRON, iconSize: 15, color: $r('app.color.ink') })
          .accessibilityLevel('no')
          .flexShrink(0)
      }
      .alignItems(VerticalAlign.Center)
      .justifyContent(stackedAt(this.textScale.fontScale) ? FlexAlign.Center : FlexAlign.End)
      .width(stackedAt(this.textScale.fontScale) ? '100%' : undefined)
      .constraintSize({ minHeight: stackedAt(this.textScale.fontScale) ? MIN_TOUCH : undefined })
      .padding({ left: SPACE_S, right: SPACE_XS, top: SPACE_XS, bottom: SPACE_XS })
      .margin(stackedAt(this.textScale.fontScale) ? 0 : { top: -SPACE_XS, bottom: -SPACE_XS, right: -SPACE_XS })
      .borderRadius(RADIUS_PILL)
      .attributeModifier(pressFeedback)
      .responseRegion(stackedAt(this.textScale.fontScale)
        ? { x: 0, y: 0, width: '100%', height: '100%' } : TODAY_TOUCH_REGION)
      .flexShrink(0)
      .enabled(!this.busy)
      .hitTestBehavior(this.preview ? HitTestMode.None : HitTestMode.Default)
      .onClick((): void => this.onPrimary())
    }
  }

  @Builder
  sequenceTrackLine(): void {
    // 内缩圆头 2vp 极细经卷推进轨：常驻同一节点不随未记/已记重建；保存后微延迟 120ms 避开面板退场，520ms 强缓出落墨收锋。
    Stack({ alignContent: Alignment.Start }) {
      Column()
        .width(`${Math.round(this.row.sequenceProgressRatio * 100)}%`)
        .height('100%')
        .borderRadius(RADIUS_PILL)
        .backgroundColor(this.row.reached ? $r('app.color.ink_fill') : $r('app.color.ink'))
        .animation({
          duration: motionReduced() ? 0 : SEQUENCE_TRACK_MS,
          delay: !motionReduced() && this.animate ? SEQUENCE_TRACK_DELAY_MS : 0,
          curve: curves.cubicBezierCurve(0.22, 1, 0.36, 1),
        })
    }
    .width(stackedAt(this.textScale.fontScale) ? '100%' : undefined)
    .layoutWeight(stackedAt(this.textScale.fontScale) ? 0 : 1)
    .height(3)
    .borderRadius(RADIUS_PILL)
    .backgroundColor($r('app.color.track_bg'))
    .clip(true)
    .accessibilityLevel('no')
  }

  @Builder
  sequenceTrackBar(): void {
    // L3 经卷推进轨与紧凑部次坐标同行绑定（大字号自动改为上下两行），解放第 2 行全宽并保证打卡零跳动。
    if (stackedAt(this.textScale.fontScale)) {
      Column({ space: SPACE_XS }) {
        if (this.row.sequenceProgressText !== null) {
          Text(this.row.sequenceProgressText)
            .fontSize(FS_META)
            .fontColor($r('app.color.muted'))
            .width('100%')
        }
        this.sequenceTrackLine()
      }
      .width('100%')
      .alignItems(HorizontalAlign.Start)
      .margin({ top: SPACE_S })
    } else {
      Row({ space: SPACE_S }) {
        this.sequenceTrackLine()
        if (this.row.sequenceProgressText !== null) {
          Text(this.row.sequenceProgressText)
            .fontSize(FS_META)
            .fontColor($r('app.color.muted'))
            .maxLines(1)
            .textAlign(TextAlign.End)
            .constraintSize({ minWidth: TODAY_BUTTON_MIN_WIDTH })
            .flexShrink(0)
        }
      }
      .width('100%')
      .alignItems(VerticalAlign.Center)
      .margin({ top: SPACE_S })
    }
  }

  @Builder
  recordedValue(): void {
    Row({ space: SPACE_XS }) {
      Text(this.row.valueText)
        .fontSize(FS_BODY)
        .fontWeight(FontWeight.Medium)
        .fontColor(this.row.reached ? $r('app.color.muted') : $r('app.color.text'))
      if (this.row.valueSuffix !== null) {
        Text(this.row.valueSuffix)
          .fontSize(FS_NOTE)
          .fontColor(this.row.valueTone === 'GOLD' ? $r('app.color.gold_text') : $r('app.color.muted'))
      }
      Icon({ path: ICON_CHEVRON, iconSize: 15, color: $r('app.color.muted') })
    }
    .alignItems(VerticalAlign.Center)
    .padding({ top: stackedAt(this.textScale.fontScale) ? 0 : 2 })
    .flexShrink(0)
  }

  /** 常规字号未记录快捷直记态（方案 B）：左右分栏，按钮垂直居中于卡片右端，普通日课左列严格两行（隐去换算注脚）。 */
  @Builder
  unrecordedCompactBody(): void {
    Row({ space: SPACE_S }) {
      Column({ space: SPACE_XS }) {
        Text(this.row.name)
          .fontFamily(this.fonts.name)
          .fontSize(FS_NAME)
          .fontColor($r('app.color.text'))
          .maxLines(2)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .width('100%')

        if (this.row.cardKind === 'FIXED') {
          if (this.row.fixedSource !== null) {
            Text(this.row.fixedSource)
              .fontSize(FS_NOTE)
              .fontColor($r('app.color.muted'))
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
              .width('100%')
          }
          if (this.row.circles !== null && this.row.circleCount >= 2) {
            CountCirclesView({ circles: this.row.circles, animate: this.animate, reached: this.row.reached })
              .width('100%')
              .margin({ top: SPACE_XS })
          }
        } else if (this.row.circles !== null) {
          CountCirclesView({ circles: this.row.circles, animate: this.animate, reached: this.row.reached })
            .width('100%')
        }
      }
      .layoutWeight(1)
      .alignItems(HorizontalAlign.Start)

      this.primaryActionButton()
    }
    .width('100%')
    .alignItems(VerticalAlign.Center)
  }

  @Builder
  topRow(): void {
    Flex({
      direction: stackedAt(this.textScale.fontScale) ? FlexDirection.Column : FlexDirection.Row,
      alignItems: ItemAlign.Start,
      justifyContent: FlexAlign.SpaceBetween,
      space: { main: LengthMetrics.vp(SPACE_S) },
    }) {
      Text(this.row.name)
        .fontFamily(this.fonts.name)
        .fontSize(FS_NAME)
        .fontColor(this.row.reached ? $r('app.color.muted') : $r('app.color.text'))
        .maxLines(stackedAt(this.textScale.fontScale) ? 3 : 2)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .layoutWeight(stackedAt(this.textScale.fontScale) ? 0 : 1)
        .width(stackedAt(this.textScale.fontScale) ? '100%' : undefined)
      if (this.row.recorded) {
        this.recordedValue()
      } else if (this.row.primaryAction === 'OPEN_PANEL' && !stackedAt(this.textScale.fontScale)) {
        this.panelActionTrigger()
      }
    }
    .width('100%')
  }

  @Builder
  sequentialFingerprint(): void {
    if (this.row.sequenceFinishedTag !== null) {
      if (stackedAt(this.textScale.fontScale)) {
        Flex({ wrap: FlexWrap.Wrap, alignItems: ItemAlign.Center, space: { main: LengthMetrics.vp(SPACE_XS), cross: LengthMetrics.vp(SPACE_XS) } }) {
          if (this.row.note !== null) {
            Text(`${this.row.note} ·`)
              .fontSize(FS_NOTE)
              .fontColor($r('app.color.muted'))
          }
          Text(this.row.sequenceFinishedTag)
            .fontSize(FS_NOTE)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.ink'))
        }
        .width('100%')
        .margin({ top: SPACE_XS })
      } else {
        Row({ space: SPACE_XS }) {
          if (this.row.note !== null) {
            Text(this.row.note)
              .fontSize(FS_NOTE)
              .fontColor($r('app.color.muted'))
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
              .flexShrink(1)
            Text('·')
              .fontSize(FS_NOTE)
              .fontColor($r('app.color.muted'))
              .flexShrink(0)
          }
          Text(this.row.sequenceFinishedTag)
            .fontSize(FS_NOTE)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.ink'))
            .maxLines(1)
            .flexShrink(0)
        }
        .width('100%')
        .alignItems(VerticalAlign.Center)
        .margin({ top: SPACE_XS })
      }
    } else if (this.row.note !== null) {
      Text(this.row.note)
        .fontSize(FS_NOTE)
        .fontColor($r('app.color.muted'))
        .maxLines(stackedAt(this.textScale.fontScale) ? 2 : 1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .width('100%')
        .margin({ top: SPACE_XS })
    }
  }

  @Builder
  fixedFingerprint(): void {
    if (this.row.fixedSource !== null) {
      Row({ space: SPACE_S }) {
        Text(this.row.fixedSource)
          .fontSize(FS_NOTE)
          .fontColor($r('app.color.muted'))
          .maxLines(stackedAt(this.textScale.fontScale) ? 2 : 1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .layoutWeight(1)
        if (this.row.inlineCircles && this.row.circles !== null && !stackedAt(this.textScale.fontScale)) {
          CountCirclesView({ circles: this.row.circles, animate: this.animate, reached: this.row.reached })
            .flexShrink(0)
        }
      }
      .width('100%')
      .alignItems(VerticalAlign.Center)
      .margin({ top: SPACE_XS })
    }
    if (this.row.circles !== null && this.row.circleCount >= 2 && (!this.row.inlineCircles || stackedAt(this.textScale.fontScale))) {
      CountCirclesView({ circles: this.row.circles, animate: this.animate, reached: this.row.reached })
        .width('100%')
        .margin({ top: SPACE_S })
    }
  }

  @Builder
  countFingerprint(): void {
    if (this.row.circles !== null) {
      if (this.row.subtaskNote !== null) {
        CountCirclesView({ circles: this.row.circles, animate: this.animate, reached: this.row.reached })
          .width('100%')
          .margin({ top: SPACE_S })
        if (stackedAt(this.textScale.fontScale)) {
          Text(this.row.subtaskNote)
            .fontSize(FS_NOTE)
            .fontColor($r('app.color.muted'))
            .width('100%')
            .margin({ top: SPACE_XS })
          if (this.showScaleNote()) {
            Text(this.row.scaleNote!)
              .fontSize(FS_META)
              .fontColor($r('app.color.muted'))
              .width('100%')
              .margin({ top: SPACE_XS })
          }
        } else {
          // 子任务当日分项（L2）在左，纯圈换算注脚（L3）在右，与历史页顺序行同构；达标后自动收净换算注脚。
          Row({ space: SPACE_S }) {
            Text(this.row.subtaskNote)
              .fontSize(FS_NOTE)
              .fontColor($r('app.color.muted'))
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
              .layoutWeight(1)
            if (this.showScaleNote()) {
              Text(this.row.scaleNote!)
                .fontSize(FS_META)
                .fontColor($r('app.color.muted'))
                .maxLines(1)
                .flexShrink(0)
            }
          }
          .width('100%')
          .alignItems(VerticalAlign.Center)
          .margin({ top: SPACE_XS })
        }
      } else if (!stackedAt(this.textScale.fontScale) && this.showScaleNote() && this.inlineScaleNote()) {
        Row({ space: SPACE_S }) {
          Row() {
            CountCirclesView({ circles: this.row.circles, animate: this.animate, reached: this.row.reached })
          }.layoutWeight(1)
          Text(this.row.scaleNote!)
            .fontSize(FS_META)
            .fontColor($r('app.color.muted'))
            .flexShrink(0)
        }
        .width('100%')
        .alignItems(VerticalAlign.Center)
        .margin({ top: SPACE_S })
      } else {
        CountCirclesView({ circles: this.row.circles, animate: this.animate, reached: this.row.reached })
          .width('100%')
          .margin({ top: SPACE_S })
        if (this.showScaleNote()) {
          Text(this.row.scaleNote!)
            .fontSize(FS_META)
            .fontColor($r('app.color.muted'))
            .width('100%')
            .margin({ top: SPACE_XS })
        }
      }
    }
  }

  build() {
    Column() {
      if (!this.row.recorded && this.row.primaryAction === 'RECORD_TARGET' && !stackedAt(this.textScale.fontScale)) {
        this.unrecordedCompactBody()
      } else {
        this.topRow()
        if (this.row.cardKind === 'SEQUENTIAL') {
          this.sequentialFingerprint()
        } else if (this.row.cardKind === 'FIXED') {
          this.fixedFingerprint()
        } else {
          this.countFingerprint()
        }
      }
      if (this.row.cardKind === 'SEQUENTIAL') {
        this.sequenceTrackBar()
      }
      if (!this.row.recorded && stackedAt(this.textScale.fontScale)) {
        Column() {
          if (this.row.primaryAction === 'OPEN_PANEL') {
            this.panelActionTrigger()
          } else {
            this.primaryActionButton()
          }
        }.width('100%').margin({ top: SPACE_S })
      }
    }
    .id(this.rowId)
    .width('100%')
    .constraintSize({
      minHeight: stackedAt(this.textScale.fontScale) ? MIN_TOUCH
        : (this.row.tallCard && this.row.cardKind !== 'SEQUENTIAL' ? TODAY_CARD_TALL_MIN_HEIGHT : TODAY_CARD_MIN_HEIGHT),
    })
    .justifyContent(FlexAlign.Center)
    .alignItems(HorizontalAlign.Start)
    .padding({
      left: 14,
      right: 14,
      top: this.row.cardKind === 'SEQUENTIAL' ? 11 : 12,
      bottom: this.row.cardKind === 'SEQUENTIAL' ? 10 : 12,
    })
    .borderRadius(RADIUS_CARD)
    .border({ width: 1, color: $r('app.color.card_border'), radius: RADIUS_CARD })
    .attributeModifier(this.lifted ? noPressFeedback : (this.row.reached ? cardDoneFeedback : cardRestFeedback))
    .hitTestBehavior(this.preview ? HitTestMode.None : HitTestMode.Default)
    .accessibilityGroup(true)
    .accessibilityText(this.row.accessibilityText)
    .onClick((): void => { if (!this.busy && !this.lifted && !this.accessibleMenu) this.onOpen(); })
    .accessibilityCustomActions([{ name: '更多操作', onAction: (): void => {
      if (!this.busy) this.accessibleMenu = true;
    } }])
    .bindMenu(this.accessibleMenu, this.taskMenu(), {
      backgroundColor: $r('app.color.surface'), backgroundBlurStyle: BlurStyle.NONE,
      onDisappear: (): void => { this.accessibleMenu = false; },
    })
  }
}
