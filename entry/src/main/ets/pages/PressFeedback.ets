import { MIN_TOUCH, RADIUS_CARD, RADIUS_PILL } from './Theme';

/** 透明交互区域共用淡墨圆角反馈；两种状态保持同一圆角，避免按下时改变按钮轮廓。 */
export class PressFeedback implements AttributeModifier<CommonAttribute> {
  private radius: number | BorderRadiuses;

  constructor(radius: number | BorderRadiuses = 10) {
    this.radius = radius;
  }

  applyNormalAttribute(instance: CommonAttribute): void {
    instance.backgroundColor(Color.Transparent).borderRadius(this.radius);
  }

  applyPressedAttribute(instance: CommonAttribute): void {
    instance.backgroundColor($r('app.color.press_wash')).borderRadius(this.radius);
  }
}

/** 润玉圆角卡片按压态：常态保持卡片实底与描边，按下叠加淡墨微沉且不失圆角。 */
export class CardPressFeedback implements AttributeModifier<CommonAttribute> {
  private surface: ResourceColor;
  private radius: number;

  constructor(surface: ResourceColor, radius: number = RADIUS_CARD) {
    this.surface = surface;
    this.radius = radius;
  }

  applyNormalAttribute(instance: CommonAttribute): void {
    instance.backgroundColor(this.surface).borderRadius(this.radius);
  }

  applyPressedAttribute(instance: CommonAttribute): void {
    instance.backgroundColor($r('app.color.press_wash')).borderRadius(this.radius);
  }
}

/** 拖起后手指仍按着；显式清除按压底色，避免与浮起卡片叠加。 */
class NoPressFeedback extends PressFeedback {
  applyPressedAttribute(instance: CommonAttribute): void {
    this.applyNormalAttribute(instance);
  }
}

export const noPressFeedback: PressFeedback = new NoPressFeedback();
export const pressFeedback: PressFeedback = new PressFeedback();
/** 润玉分组卡片内列表行按压态：圆角为 0，由外层卡片 clip(true) 裁出首尾行圆角。 */
export const flatPressFeedback: PressFeedback = new PressFeedback(0);
export const cardRestFeedback: CardPressFeedback = new CardPressFeedback($r('app.color.surface'));
export const cardDoneFeedback: CardPressFeedback = new CardPressFeedback($r('app.color.surface_done'));
export const pillPressFeedback: PressFeedback = new PressFeedback(RADIUS_PILL);
/** 页头 48vp 圆形图标按钮（新建、设置、翻周/月）共用淡墨圆形按压反馈。 */
export const circlePressFeedback: PressFeedback = new PressFeedback(MIN_TOUCH / 2);
