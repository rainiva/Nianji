import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { CHROME_MAX_FONT_SCALE, iconSizeAt, stackedAt } from '../../presentation/TextScale';
import { AnimatorResult, LengthMetrics } from '@kit.ArkUI';
import { motionReduced, screenReaderOn } from '../../infrastructure/Feedback';
import { TextPart } from '../../presentation/TodayView';
import { Icon, ICON_ALERT, ICON_CHEVRON, ICON_CLOSE, ICON_INFO } from '../Icon';
import { flatPressFeedback, pressFeedback } from '../PressFeedback';
import {
  BUTTON_HEIGHT, FIELD_HEIGHT, FS_BODY, FS_META, FS_NAME, FS_NOTE, FS_VALUE, HOLD_DELETE_MS, MIN_TOUCH,
  OUTLINE_ICON_SIZE, RADIUS_CARD, RADIUS_FIELD, RADIUS_PILL, SPACE_L, SPACE_M, SPACE_S, SPACE_XS, TOUCH_REGION
} from '../Theme';
import { appearEffect, expandAnimation, ExpandChevron, expandEffect } from '../Motion';

export type NoteTone = 'HELP' | 'INFO' | 'INK' | 'ERROR';

/** 全站表单字段主标题：中阶墨 label + Medium；“（选填）”与次要附注退为 muted，右侧可附字数计数。 */
@ComponentV2
export struct FieldLabel {
  @Require @Param title: string;
  @Param optional: boolean = false;
  @Param detail: string = '';
  @Param count: string = '';
  @Param bottomGap: number = SPACE_XS;

  build() {
    Row() {
      Text() {
        Span(this.title)
        if (this.optional) {
          Span('（选填）').fontColor($r('app.color.muted')).fontWeight(FontWeight.Normal)
        }
        if (this.detail !== '') {
          Span(this.detail).fontColor($r('app.color.muted')).fontWeight(FontWeight.Normal)
        }
      }
      .fontSize(FS_NOTE)
      .fontWeight(FontWeight.Medium)
      .fontColor($r('app.color.label'))
      .layoutWeight(1)
      if (this.count !== '') {
        Text(this.count).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
      }
    }
    .width('100%')
    .margin({ bottom: this.bottomGap })
  }
}

/** 优先整段换行；单段超过可用宽度时允许段内换行，避免放大文字被裁切。 */
@ComponentV2
export struct SegmentLine {
  @Param segments: string[] = [];
  @Param styledSegments: TextPart[][] = [];
  @Require @Param fontSize: number;
  @Require @Param fontColor: ResourceColor;
  @Param fontFamily: string | Resource | undefined = undefined;
  @Param containerId: string | undefined = undefined;
  @Param firstSegmentId: string | undefined = undefined;
  @Param lastColor: ResourceColor | undefined = undefined; // 末段另用此色，如今日页可点的农历

  build() {
    Flex({ wrap: FlexWrap.Wrap, space: { main: LengthMetrics.vp(SPACE_XS) } }) {
      if (this.styledSegments.length > 0) {
        // 一段只建一个 Text，让标签与数字优先一起换行，超宽时仍可在段内折行。
        ForEach(this.styledSegments, (segment: TextPart[], index: number): void => {
          Text() {
            ForEach(segment, (part: TextPart): void => {
              Span(part.text)
                .fontColor(part.gold ? $r('app.color.gold_text') : this.fontColor)
                .fontWeight(part.strong ? FontWeight.Medium : FontWeight.Normal)
            }, (part: TextPart, partIndex: number): string => `${partIndex}-${part.text}`)
          }.id(index === 0 ? this.firstSegmentId : undefined)
            .fontSize(this.fontSize).fontColor(this.fontColor).fontFamily(this.fontFamily)
            .constraintSize({ maxWidth: '100%' }).flexShrink(0)
        }, (segment: TextPart[], index: number): string => `${index}-${segment.map((part: TextPart): string => part.text).join('')}`)
      } else {
        ForEach(this.segments, (segment: string, index: number): void => {
          Text(segment).id(index === 0 ? this.firstSegmentId : undefined)
            .fontSize(this.fontSize)
            .fontColor(this.lastColor !== undefined && index === this.segments.length - 1 ? this.lastColor : this.fontColor).fontFamily(this.fontFamily)
            .constraintSize({ maxWidth: '100%' }).flexShrink(0)
        }, (segment: string, index: number): string => `${index}-${segment}`)
      }
    }.id(this.containerId).width('100%').accessibilityGroup(true).accessibilityText(this.styledSegments.length > 0
      ? this.styledSegments.map((segment: TextPart[]): string => segment.map((part: TextPart): string => part.text).join('')).join(' ')
      : this.segments.join(' '))
  }
}

/** 输入框外框：平时 0.5 细边；聚焦时墨绿 1 边，不加外环。所有输入框共用这两种。 */
class FieldFrame implements AttributeModifier<CommonAttribute> {
  private focused: boolean;

  constructor(focused: boolean) { this.focused = focused; }

  applyNormalAttribute(instance: CommonAttribute): void {
    instance.border({ width: this.focused ? 1 : 0.5, color: this.focused ? $r('app.color.ink') : $r('app.color.control'), radius: RADIUS_FIELD });
  }
}

/**
 * 把内层滚动区里的一项完整滚进可视区：上下各避开边缘渐隐的 SPACE_L（滚到尽头处没有渐隐，由滚动区自行收住）。
 * 已在清晰区内就不动。方块网格点选、已选列表新增一品时共用。
 */
export function revealInScroll(ui: UIContext, scroller: Scroller, scrollId: string, itemId: string, viewport: number): void {
  const utils = ui.getComponentUtils();
  const box = utils.getRectangleById(scrollId);
  const item = utils.getRectangleById(itemId);
  const top = ui.px2vp(item.windowOffset.y - box.windowOffset.y);
  const bottom = top + ui.px2vp(item.size.height);
  const offset = scroller.currentOffset().yOffset;
  let target = offset;
  if (bottom > viewport - SPACE_L) target = offset + bottom - viewport + SPACE_L;
  if (top < (offset > 0 ? SPACE_L : 0)) target = offset + top - SPACE_L;
  if (target === offset) return;
  scroller.scrollTo({ xOffset: 0, yOffset: Math.max(0, target), animation: !motionReduced() });
}

/**
 * 底部保存栏：不用常驻上边线；表单内容还压在栏下（没滚到底）时浮起一层淡投影，滚到底或不满一屏时与纸面齐平。
 */
class SaveBarFrame implements AttributeModifier<CommonAttribute> {
  private raised: boolean;

  constructor(raised: boolean) { this.raised = raised; }

  applyNormalAttribute(instance: CommonAttribute): void {
    instance.backgroundColor($r('app.color.paper'))
      .shadow(this.raised ? { radius: 16, color: $r('app.color.shadow'), offsetY: -4 } : { radius: 0, color: Color.Transparent });
  }
}

export const SAVE_BAR_FLAT: SaveBarFrame = new SaveBarFrame(false);
export const SAVE_BAR_RAISED: SaveBarFrame = new SaveBarFrame(true);

export const FIELD_FRAME_REST: FieldFrame = new FieldFrame(false);
export const FIELD_FRAME_FOCUSED: FieldFrame = new FieldFrame(true);

/**
 * 拖动行只切换外观，拖动状态仍由各页面按业务 id 持有。
 * 提起卡片必须与所在列表同底色（日课管理页用 paper，今日页双纸层正文用 surface），
 * 否则按下到提起之间会出现底色跳变（2026-11-08 真机发现，提交 7535dc7）。
 * 不加自定义阴影，依赖系统拖动阴影。
 */
class LiftedItemFrame implements AttributeModifier<CommonAttribute> {
  private lifted: boolean;
  private surface: ResourceColor;
  private radius: number;
  private inset: boolean;

  constructor(lifted: boolean, surface: ResourceColor = $r('app.color.paper'),
    radius: number = RADIUS_FIELD, inset: boolean = true) {
    this.lifted = lifted;
    this.surface = surface;
    this.radius = radius;
    this.inset = inset;
  }

  applyNormalAttribute(instance: CommonAttribute): void {
    // The system drag shadow seems to capture the shape at long-press, before lifted applies, so keep the radius at rest.
    instance.borderRadius(this.radius)
      .backgroundColor(this.lifted ? this.surface : Color.Transparent)
      .padding({ left: this.lifted && this.inset ? 12 : 0, right: this.lifted && this.inset ? 12 : 0 })
      .clip(this.lifted);
  }
}

export const LIFTED_CARD: LiftedItemFrame = new LiftedItemFrame(true, $r('app.color.paper'), RADIUS_FIELD, true);
/** 今日页独立圆角润玉轻卡：本身已有 12vp 圆角与内边距，拖起时不加左右内边距挤压宽度。 */
export const LIFTED_SURFACE_CARD: LiftedItemFrame = new LiftedItemFrame(true, $r('app.color.surface'), RADIUS_CARD, false);
export const RESTING_ITEM: LiftedItemFrame = new LiftedItemFrame(false, $r('app.color.paper'), RADIUS_FIELD, false);
export const RESTING_SURFACE_CARD: LiftedItemFrame = new LiftedItemFrame(false, $r('app.color.surface'), RADIUS_CARD, false);

export const HOLD_DELETE_LABEL: string = '按住删除';

/**
 * 取消始终位于拇指侧，确认或删除留在远侧；业务状态和动作仍由调用页持有。
 * hold：删日课、删经典这类连带全部记录且不能恢复的删除，须按住确认按钮走满进度才生效，点一下不算；屏幕朗读开启时双击即删。
 */
@ComponentV2
export struct ConfirmActions {
  @Param cancelLabel: string = '取消';
  @Require @Param confirmLabel: string;
  @Param confirmId: string = '';
  @Param cancelId: string = '';
  @Param danger: boolean = false;
  @Param canAct: boolean = true;
  @Param hold: boolean = false;
  @Local holdProgress: number = 0;
  @Event onCancel: () => void = (): void => {};
  @Event onConfirm: () => void = (): void => {};
  private holdAnimator: AnimatorResult | null = null;

  aboutToDisappear(): void {
    this.holdAnimator?.cancel();
  }

  // 进度由逐帧回调推进，走满才删；渐变底色不经 animateTo 插值，所以不用它。
  private startHold(): void {
    if (!this.canAct || this.holdAnimator !== null) return;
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
  }

  build() {
    Flex({ direction: FlexDirection.Row,
      alignItems: ItemAlign.Center, justifyContent: FlexAlign.End, space: { main: LengthMetrics.vp(SPACE_S) } }) {
      if (this.hold) {
        // 按住时浅 danger 底从左向右铺开作进度。
        Button(HOLD_DELETE_LABEL).id(this.confirmId === '' ? undefined : this.confirmId).type(ButtonType.Capsule)
          .height(stackedAt(textScaleSignal.fontScale) ? undefined : BUTTON_HEIGHT)
          .constraintSize({ minHeight: stackedAt(textScaleSignal.fontScale) ? MIN_TOUCH : BUTTON_HEIGHT }).padding({ left: 14, right: 14 }).fontSize(FS_BODY)
          .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
          .fontColor($r('app.color.danger')).backgroundColor(Color.Transparent).stateEffect(false)
          .linearGradient({ direction: GradientDirection.Right, colors: [[$r('app.color.danger_wash'), 0],
            [$r('app.color.danger_wash'), this.holdProgress], [Color.Transparent, this.holdProgress], [Color.Transparent, 1]] })
          .border({ width: 1, color: $r('app.color.danger'), radius: RADIUS_PILL })
          .responseRegion(stackedAt(textScaleSignal.fontScale)
            ? { x: 0, y: 0, width: '100%', height: '100%' } : TOUCH_REGION).enabled(this.canAct)
          .onTouch((event: TouchEvent): void => {
            if (event.type === TouchType.Down) this.startHold();
            else if (event.type === TouchType.Up || event.type === TouchType.Cancel) this.stopHold();
          })
          // 点一下不删；读屏的双击无法按住，只在读屏开启时把点按当作确认。
          .onClick((): void => { if (screenReaderOn()) this.onConfirm(); })
      } else {
      Button(this.confirmLabel).id(this.confirmId === '' ? undefined : this.confirmId).type(ButtonType.Capsule)
        .height(stackedAt(textScaleSignal.fontScale) ? undefined : BUTTON_HEIGHT)
        .constraintSize({ minHeight: stackedAt(textScaleSignal.fontScale) ? MIN_TOUCH : BUTTON_HEIGHT }).padding({ left: 14, right: 14 }).fontSize(FS_BODY)
        .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
        .fontColor(this.danger ? $r('app.color.danger') : $r('app.color.text'))
        .backgroundColor(Color.Transparent)
        .border({ width: 1, color: this.danger ? $r('app.color.danger') : $r('app.color.control'), radius: RADIUS_PILL })
        .responseRegion(stackedAt(textScaleSignal.fontScale)
          ? { x: 0, y: 0, width: '100%', height: '100%' } : TOUCH_REGION).enabled(this.canAct).onClick((): void => this.onConfirm())
      }
      Button(this.cancelLabel).id(this.cancelId === '' ? undefined : this.cancelId)
        .height(stackedAt(textScaleSignal.fontScale) ? undefined : BUTTON_HEIGHT)
        .constraintSize({ minHeight: stackedAt(textScaleSignal.fontScale) ? MIN_TOUCH : BUTTON_HEIGHT }).padding({ left: 8, right: 8 }).fontSize(FS_BODY)
        .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
        .fontColor($r('app.color.ink')).backgroundColor(Color.Transparent)
        .responseRegion(stackedAt(textScaleSignal.fontScale)
          ? { x: 0, y: 0, width: '100%', height: '100%' } : TOUCH_REGION).enabled(this.canAct).onClick((): void => this.onCancel())
    }.width('100%') // 主轴末端随方向换边，保证取消贴近握持侧，而不只是排在确认旁边。
  }
}

/** 行尾摘要是响应式输入，不能通过带参数的 Builder 捕获初次读取的值。 */
@ComponentV2
export struct LinkRow {
  @Local fonts: FontSignal = fontSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Require @Param rowId: string;
  @Require @Param title: string;
  @Param note: string = '';
  @Param detail: string = '';
  @Param danger: boolean = false;
  @Param inCard: boolean = false;
  @Event onOpen: () => void = (): void => {};

  build() {
    Row({ space: SPACE_S }) {
      Column({ space: SPACE_XS }) {
        Text(this.title).fontFamily(this.fonts.name).fontSize(FS_NAME)
          .fontColor(this.danger ? $r('app.color.danger') : $r('app.color.text'))
        if (this.note !== '') {
          Text(this.note).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        }
        if (stackedAt(this.textScale.fontScale) && this.detail !== '') {
          Text(this.detail).fontSize(FS_NOTE).fontColor($r('app.color.muted')).width('100%')
            .maxLines(1).minFontSize(FS_NOTE / 2).maxFontSize(FS_NOTE)
            .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)
        }
      }.layoutWeight(1).alignItems(HorizontalAlign.Start)
      if (!stackedAt(this.textScale.fontScale) && this.detail !== '') {
        Text(this.detail).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
      }
      // 卡片内取 18vp 并做右侧光学补偿（对齐原生 Toggle 约 2vp 的内缩右缘），使 > 与 Toggle 严格同垂线。
      Icon({ path: ICON_CHEVRON, iconSize: this.inCard ? 18 : 20, color: $r('app.color.muted') })
        .flexShrink(0)
        .margin(this.inCard ? { right: -4 } : 0)
    }.id(this.rowId)
      .width(this.inCard ? '100%' : 'calc(100% + 20vp)')
      .margin(this.inCard ? 0 : { left: -10, right: -10 })
      .constraintSize({ minHeight: MIN_TOUCH })
      // 卡片内直接贴满卡片宽度并由外层圆角裁切；平铺行显式加宽后补回内边距以扩大按下底色。
      .padding(this.inCard ? { left: 16, right: 16, top: 12, bottom: 12 } : { left: 10, right: 10, top: 8, bottom: 8 })
      .onClick((): void => this.onOpen())
      .attributeModifier(this.inCard ? flatPressFeedback : pressFeedback)
  }
}

/**
 * 新建与编辑日课表单的“更多设置”展开行。始终左右排列：文字只占箭头以外的宽度，
 * 大字号下也不能占满整行，否则箭头被挤出页边距贴到屏幕边上（2026-11-21 真机发现）。
 */
@ComponentV2
export struct MoreSettingsRow {
  @Require @Param expanded: boolean;
  @Require @Param note: string;
  @Event onToggle: () => void = (): void => {};

  build() {
    Column() {
      // 上方字段已带 SPACE_M 底距，补 SPACE_S 后与发丝线共同构成主区与进阶区的 SPACE_L 分组呼吸。
      Row().width('100%').height(1).backgroundColor($r('app.color.rule')).margin({ top: SPACE_S, bottom: SPACE_S })
      Row({ space: SPACE_S }) {
        Column({ space: SPACE_XS }) {
          Text('更多设置').fontSize(FS_BODY).fontWeight(FontWeight.Medium).fontColor($r('app.color.text'))
          // 只在收起时预告里面有什么；展开后各项就在下面，不再重复
          if (!this.expanded) {
            Text(this.note).fontSize(FS_META).fontColor($r('app.color.muted')).transition(expandEffect())
          }
        }
        .alignItems(HorizontalAlign.Start)
        .layoutWeight(1)
        ExpandChevron({ expanded: this.expanded, color: this.expanded ? $r('app.color.ink') : $r('app.color.muted') }).flexShrink(0)
      }
      .id('task-more')
      .width('100%')
      .constraintSize({ minHeight: MIN_TOUCH })
      .padding({ top: 8, bottom: 8 })
      .accessibilityGroup(true)
      .accessibilityText(this.expanded ? '更多设置，已展开' : '更多设置，已收起')
      .onClick((): void => { this.getUIContext().animateTo(expandAnimation(), (): void => this.onToggle()); })
    }.width('100%')
  }
}

/** 页面与记录面板失败的统一提示；页面继续持有重试入口及忙碌状态。 */
@ComponentV2
export struct LoadFailure {
  @Require @Param message: string;
  @Param retryId: string = 'load-retry';
  @Param showRetry: boolean = true;
  @Param canRetry: boolean = true;
  @Event onRetry: () => void = (): void => {};

  build() {
    Row({ space: SPACE_S }) {
      Icon({ path: ICON_ALERT, iconSize: 20, color: $r('app.color.text') })
      Text(this.message).fontSize(FS_BODY).fontColor($r('app.color.text')).layoutWeight(1)
      if (this.showRetry) {
        Button('重试').id(this.retryId).height(stackedAt(textScaleSignal.fontScale) ? undefined : BUTTON_HEIGHT)
          .constraintSize({ minHeight: stackedAt(textScaleSignal.fontScale) ? MIN_TOUCH : BUTTON_HEIGHT })
          .padding({ left: 8, right: 8 }).fontSize(FS_BODY)
          .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
          .fontColor($r('app.color.ink')).backgroundColor(Color.Transparent)
          .responseRegion(stackedAt(textScaleSignal.fontScale)
            ? { x: 0, y: 0, width: '100%', height: '100%' } : TOUCH_REGION).enabled(this.canRetry).onClick((): void => this.onRetry())
      }
    }.width('100%').padding({ left: 14, right: 14, top: 12, bottom: 12 })
      .borderRadius(RADIUS_FIELD).backgroundColor($r('app.color.notice'))
      .transition(appearEffect())
  }
}

export interface SegmentOption {
  label: string;
  value: string;
  id: string;
}

/** 只呈现选择状态；页面保有选择及切换确认的所有权。 */
@ComponentV2
export struct SegmentSwitch {
  @Require @Param options: SegmentOption[];
  @Require @Param selected: string;
  @Param canSelect: boolean = true;
  @Param compact: boolean = false;
  @Event onSelect: (value: string) => void = (value: string): void => {};
  @Local innerWidth: number = 0;

  private selectedIndex(): number {
    return Math.max(0, this.options.findIndex((option: SegmentOption): boolean => option.value === this.selected));
  }

  private duration(): number {
    return this.innerWidth === 0 || motionReduced() ? 0 : 220;
  }

  private itemHeight(): number {
    return this.compact ? 32 : 42;
  }

  build() {
    Row() {
      Stack({ alignContent: Alignment.Start }) {
        Row()
          .width(`${100 / this.options.length}%`).height(this.itemHeight()).borderRadius(RADIUS_PILL)
          .backgroundColor($r('app.color.seg_thumb'))
          .border({ width: 0.5, color: $r('app.color.undo_border'), radius: RADIUS_PILL })
          .shadow({ radius: 4, color: $r('app.color.undo_shadow'), offsetY: 1 })
          // 百分比位移以滑块自身宽度为基准，首帧就落在选中格；测量后几何位置保持一致。
          .translate({ x: this.innerWidth === 0 ? `${this.selectedIndex() * 100}%`
            : this.selectedIndex() * this.innerWidth / this.options.length })
          .animation({ duration: this.duration(), curve: Curve.FastOutSlowIn })
        Row() {
          ForEach(this.options, (option: SegmentOption): void => {
            Row() {
              Text(option.label).id(option.id).width('100%').textAlign(TextAlign.Center)
                .fontSize(this.compact ? FS_NOTE : FS_BODY)
                .maxFontScale(CHROME_MAX_FONT_SCALE).maxLines(1)
                .minFontSize(this.compact ? FS_META : FS_NOTE).maxFontSize(this.compact ? FS_NOTE : FS_BODY)
                .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)
                .fontWeight(this.selected === option.value ? FontWeight.Medium : FontWeight.Normal)
                .fontColor(this.selected === option.value ? $r('app.color.ink') : $r('app.color.muted'))
                .animation({ duration: this.duration(), curve: Curve.FastOutSlowIn })
                .backgroundColor(Color.Transparent)
            }.id(`${option.id}-capsule`).layoutWeight(1).height(this.itemHeight()).alignItems(VerticalAlign.Center)
              .accessibilityGroup(true)
              .accessibilityText(this.selected === option.value ? `${option.label}，已选中` : option.label)
              .onClick((): void => this.onSelect(option.value))
          }, (option: SegmentOption): string => option.id)
        }.width('100%')
      }.width('100%').height(this.itemHeight())
        .onAreaChange((oldArea: Area, newArea: Area): void => { this.innerWidth = Number(newArea.width); })
    }.width('100%').padding(3).borderRadius(RADIUS_PILL)
      .backgroundColor($r('app.color.seg_track'))
      .enabled(this.canSelect)
  }
}

/** 通栏次要入口共用描边样式，避免历史补记与新建经典的外观分叉。 */
@ComponentV2
export struct OutlineWideButton {
  @Require @Param label: string;
  @Require @Param buttonId: string;
  @Param icon: string = '';
  @Param canTap: boolean = true;
  @Event onTap: () => void = (): void => {};

  build() {
    if (this.icon !== '') {
      Button({ type: ButtonType.Capsule }) {
        Row({ space: SPACE_XS }) {
          Icon({ path: this.icon, iconSize: OUTLINE_ICON_SIZE, color: $r('app.color.ink') })
          Text(this.label).fontSize(FS_BODY).fontColor($r('app.color.ink'))
            .maxLines(1).minFontSize(FS_NOTE).maxFontSize(FS_BODY)
            .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST).flexShrink(1)
        }.width('100%').justifyContent(FlexAlign.Center)
      }.id(this.buttonId).width('100%').height(stackedAt(textScaleSignal.fontScale) ? undefined : MIN_TOUCH)
      .constraintSize({ minHeight: MIN_TOUCH })
        .backgroundColor(Color.Transparent)
        .border({ width: 1, color: $r('app.color.ink'), radius: RADIUS_PILL })
        // 图标只作装饰，整枚按钮仍以完整标签作为读屏入口。
        .accessibilityGroup(true).accessibilityText(this.label)
        .enabled(this.canTap).onClick((): void => this.onTap())
    } else {
      Button(this.label).id(this.buttonId).type(ButtonType.Capsule)
        .width('100%').height(stackedAt(textScaleSignal.fontScale) ? undefined : MIN_TOUCH).constraintSize({ minHeight: MIN_TOUCH }).fontSize(FS_BODY)
        .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY }).fontColor($r('app.color.ink'))
        .backgroundColor(Color.Transparent)
        .border({ width: 1, color: $r('app.color.ink'), radius: RADIUS_PILL })
        .enabled(this.canTap).onClick((): void => this.onTap())
    }
  }
}

/** 左对齐紧凑空心胶囊：用于表单内“+ 添加子项”等轻量添加动作，不拉成通栏抢主按钮权重。 */
@ComponentV2
export struct OutlineCompactButton {
  @Require @Param label: string;
  @Require @Param buttonId: string;
  @Param icon: string = '';
  @Param canTap: boolean = true;
  @Event onTap: () => void = (): void => {};

  build() {
    Button({ type: ButtonType.Capsule }) {
      Row({ space: SPACE_XS }) {
        if (this.icon !== '') {
          Icon({ path: this.icon, iconSize: 16, color: $r('app.color.ink') })
        }
        Text(this.label).fontSize(FS_NOTE).fontWeight(FontWeight.Medium).fontColor($r('app.color.ink'))
          .maxLines(1).minFontSize(FS_META).maxFontSize(FS_NOTE)
          .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)
      }
      .alignItems(VerticalAlign.Center)
    }
    .id(this.buttonId)
    .height(stackedAt(textScaleSignal.fontScale) ? undefined : BUTTON_HEIGHT)
    .constraintSize({ minHeight: stackedAt(textScaleSignal.fontScale) ? MIN_TOUCH : BUTTON_HEIGHT })
    .padding({ left: 14, right: 16, top: stackedAt(textScaleSignal.fontScale) ? 8 : 0,
      bottom: stackedAt(textScaleSignal.fontScale) ? 8 : 0 })
    .backgroundColor(Color.Transparent)
    .border({ width: 0.75, color: $r('app.color.ink_border_soft'), radius: RADIUS_PILL })
    .responseRegion(stackedAt(textScaleSignal.fontScale)
      ? { x: 0, y: 0, width: '100%', height: '100%' } : TOUCH_REGION)
    .accessibilityGroup(true).accessibilityText(this.label)
    .enabled(this.canTap).onClick((): void => this.onTap())
  }
}

/** 字段下方的一行小字；text 为 null 时不显示。用子组件而不是带参数的 @Builder：按值传给 @Builder 的参数变了不会刷新界面（2026-11-06 设备实测）。 */
@ComponentV2
export struct FieldNote {
  @Param text: string | null = null;
  @Param tone: NoteTone = 'HELP';
  @Param topGap: number = SPACE_XS;

  build() {
    Column() {
      if (this.text !== null) {
        if (this.tone === 'INFO') {
          Row({ space: SPACE_XS }) {
            Row() {
              Icon({ path: ICON_INFO, iconSize: 14, color: $r('app.color.ink') })
            }
            .padding({ top: 2 })
            .flexShrink(0)
            Text(this.text)
              .fontSize(FS_NOTE)
              .fontColor($r('app.color.label'))
              .layoutWeight(1)
          }
          .width('100%')
          .alignItems(VerticalAlign.Top)
          .margin({ top: this.topGap })
          .transition(appearEffect())
        } else {
          Text(this.text)
            .fontSize(this.tone === 'HELP' ? FS_META : FS_NOTE)
            .fontColor(this.tone === 'ERROR' ? $r('app.color.danger') : (this.tone === 'INK' ? $r('app.color.ink') : $r('app.color.muted')))
            .margin({ top: this.topGap })
            .transition(appearEffect())
        }
      }
    }
    .alignItems(HorizontalAlign.Start)
  }
}

/** 选择只改变浅底和边框；终点加粗边框，日期的未选中格保留透明底，自由选品支持润玉浮牌与极淡 card_border。 */
export class ChoiceFrame implements AttributeModifier<CommonAttribute> {
  private selected: boolean;
  private radius: number;
  private end: boolean;
  private plain: boolean;
  private restingColor: ResourceColor;
  private restingBorder: ResourceColor;
  private selectedBorderWidth: number;
  private restingBorderWidth: number;
  private selectedBorder: ResourceColor;

  constructor(selected: boolean, radius: number, end: boolean = false, plain: boolean = false,
    restingColor: ResourceColor = $r('app.color.paper'),
    restingBorder: ResourceColor = $r('app.color.control'),
    selectedBorderWidth: number = 1,
    restingBorderWidth: number = 0.5,
    selectedBorder: ResourceColor = $r('app.color.ink')) {
    this.selected = selected;
    this.radius = radius;
    this.end = end;
    this.plain = plain;
    this.restingColor = restingColor;
    this.restingBorder = restingBorder;
    this.selectedBorderWidth = selectedBorderWidth;
    this.restingBorderWidth = restingBorderWidth;
    this.selectedBorder = selectedBorder;
  }

  applyNormalAttribute(instance: CommonAttribute): void {
    instance.backgroundColor(this.selected ? $r('app.color.ink_soft') : (this.plain ? Color.Transparent : this.restingColor))
      .border({ width: this.selected ? (this.end ? 1.4 : this.selectedBorderWidth) : (this.plain ? 0 : this.restingBorderWidth),
        color: this.selected ? (this.end ? $r('app.color.ink') : this.selectedBorder) : this.restingBorder, radius: this.radius });
  }
}

@ComponentV2
export struct UnitChip {
  @Require @Param label: string;
  @Require @Param chipId: string;
  @Param selected: boolean = false;
  @Event onSelect: () => void = (): void => {};

  build() {
    Button(this.label)
      .id(this.chipId)
      .type(ButtonType.Capsule)
      .height(stackedAt(textScaleSignal.fontScale) ? undefined : BUTTON_HEIGHT)
      .constraintSize({ minHeight: stackedAt(textScaleSignal.fontScale) ? MIN_TOUCH : BUTTON_HEIGHT })
      .padding({ left: 14, right: 14 })
      .fontSize(FS_BODY)
      .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
      .fontWeight(this.selected ? FontWeight.Medium : FontWeight.Normal)
      .fontColor(this.selected ? $r('app.color.ink') : $r('app.color.text'))
      .attributeModifier(new ChoiceFrame(this.selected, RADIUS_PILL)) // 未选中与页面同底，只留细边
      .responseRegion(stackedAt(textScaleSignal.fontScale)
        ? { x: 0, y: 0, width: '100%', height: '100%' } : TOUCH_REGION)
      .accessibilityText(this.selected ? `${this.label}，已选中` : this.label)
      .onClick((): void => this.onSelect())
  }
}

const CLEAR_BUTTON_SIZE: number = 20;
const CLEAR_TOUCH_REGION: Rectangle = { x: -10, y: -14, width: 40, height: MIN_TOUCH };

// 输入框使用共用聚焦外框与面板底色；suffix 为框内右侧的单位。
// 纯文本无后缀输入框在聚焦且有内容时，右侧动态显示温润圆形清除钮，不抢焦点、不收起键盘。
@ComponentV2
export struct FormField {
  @Require @Param fieldId: string;
  @Param text: string = '';
  @Param placeholder: string = '';
  @Param numeric: boolean = false;
  @Param suffix: string = '';
  @Local focused: boolean = false;
  @Event onInput: (value: string) => void = (value: string): void => {};

  private showClear(): boolean {
    return !this.numeric && this.suffix === '' && this.focused && this.text.length > 0;
  }

  build() {
    Row() {
      TextInput({ text: this.text, placeholder: this.placeholder })
        .id(this.fieldId)
        .type(this.numeric ? InputType.Number : InputType.Normal)
        .fontSize(FS_VALUE)
        .fontColor($r('app.color.text'))
        .caretColor($r('app.color.ink'))
        .placeholderColor($r('app.color.placeholder'))
        .backgroundColor(Color.Transparent)
        .borderRadius(0)
        .padding(0)
        .layoutWeight(1)
        .height('100%')
        .onFocus((): void => {
          this.focused = true;
        })
        .onBlur((): void => {
          this.focused = false;
        })
        .onChange((value: string): void => this.onInput(value))
      if (this.showClear()) {
        Button({ type: ButtonType.Circle }) {
          Icon({ path: ICON_CLOSE, iconSize: 12, color: $r('app.color.muted') })
        }
        .id(`${this.fieldId}-clear`)
        .width(iconSizeAt(CLEAR_BUTTON_SIZE, textScaleSignal.fontScale))
        .height(iconSizeAt(CLEAR_BUTTON_SIZE, textScaleSignal.fontScale))
        .backgroundColor($r('app.color.rule'))
        .margin({ left: SPACE_S })
        .responseRegion(CLEAR_TOUCH_REGION)
        .focusable(false)
        .focusOnTouch(false)
        .accessibilityText('清空')
        .flexShrink(0)
        .onClick((): void => this.onInput(''))
      }
      if (this.suffix !== '') {
        Text(this.suffix).fontSize(FS_BODY).fontColor($r('app.color.muted')).margin({ left: SPACE_S })
      }
    }
    .height(stackedAt(textScaleSignal.fontScale)
      ? Math.max(FIELD_HEIGHT, Math.round(FS_VALUE * textScaleSignal.fontScale + 26)) : FIELD_HEIGHT)
    .padding({ left: 14, right: 14 })
    .backgroundColor(Color.Transparent) // 输入框与所在底色同底，只靠细边区分
    .attributeModifier(this.focused ? FIELD_FRAME_FOCUSED : FIELD_FRAME_REST)
  }
}
