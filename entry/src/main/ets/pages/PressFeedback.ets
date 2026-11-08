/** 整行可点处共用浅底按下反馈；只用于原本透明的交互区域。 */
export class PressFeedback implements AttributeModifier<CommonAttribute> {
  applyNormalAttribute(instance: CommonAttribute): void {
    instance.backgroundColor(Color.Transparent);
  }

  applyPressedAttribute(instance: CommonAttribute): void {
    instance.backgroundColor($r('app.color.ink_soft'));
  }
}

export const pressFeedback: PressFeedback = new PressFeedback();
