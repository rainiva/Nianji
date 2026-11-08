import { motionReduced } from '../infrastructure/Feedback';

/** 面板里条件出现的一行共用淡入淡出；减弱动效时直接显示，避免额外等待。 */
export function appearEffect(): TransitionEffect {
  return TransitionEffect.OPACITY.animation({ duration: motionReduced() ? 0 : 150, curve: Curve.EaseOut });
}

/** 日课行继承 reload 的动画参数，首次加载不自行动画；减少动效时显式清零。 */
export function rowEnterExitEffect(): TransitionEffect {
  const effect = TransitionEffect.OPACITY.combine(TransitionEffect.translate({ y: 8 }));
  return motionReduced() ? effect.animation({ duration: 0 }) : effect;
}
