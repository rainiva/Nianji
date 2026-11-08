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

export const pressFeedback: PressFeedback = new PressFeedback();
export const pillPressFeedback: PressFeedback = new PressFeedback(RADIUS_PILL);
