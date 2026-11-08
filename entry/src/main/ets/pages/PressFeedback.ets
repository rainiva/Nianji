import { RADIUS_PILL } from './Theme';

/** 透明交互区域共用淡墨圆角反馈；两种状态保持同一圆角，避免按下时改变按钮轮廓。 */
export class PressFeedback implements AttributeModifier<CommonAttribute> {
  private radius: number;

  constructor(radius: number = 10) {
    this.radius = radius;
  }

  applyNormalAttribute(instance: CommonAttribute): void {
    instance.backgroundColor(Color.Transparent).borderRadius(this.radius);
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
export const pillPressFeedback: PressFeedback = new PressFeedback(RADIUS_PILL);
