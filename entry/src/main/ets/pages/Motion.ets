import { curves } from '@kit.ArkUI';
import { motionReduced } from '../infrastructure/Feedback';
import { Icon, ICON_EXPAND } from './Icon';
import { EXPAND_FADE_OUT_MS, EXPAND_MS, UNFOLD_MS } from './Theme';

/** 面板里条件出现的一行共用淡入淡出；减弱动效时直接显示，避免额外等待。 */
export function appearEffect(): TransitionEffect {
  return TransitionEffect.OPACITY.animation({ duration: motionReduced() ? 0 : 150, curve: Curve.EaseOut });
}

/**
 * 列表行增减：入场柔和淡入（无多余位移防连点晃动），退场 100ms 原地极速淡出，
 * 在下方行补位前先消散，彻底避免两行文字半空重影撞车；减少动效时显式清零。
 */
export function rowEnterExitEffect(): TransitionEffect {
  if (motionReduced()) return TransitionEffect.OPACITY.animation({ duration: 0 });
  return TransitionEffect.asymmetric(
    TransitionEffect.OPACITY,
    TransitionEffect.OPACITY.animation({ duration: EXPAND_FADE_OUT_MS, curve: Curve.EaseOut })
  );
}

/** 展开收起的状态改动放进同一个动画，下方内容随之平滑让位；减少动效时直接变。 */
export function expandAnimation(): AnimateParam {
  return { duration: motionReduced() ? 0 : EXPAND_MS, curve: Curve.FastOutSlowIn };
}

/** 历史页整月拉开收起：行高、邻月格的淡入淡出与箭头都在这一个动画里温润舒卷；减少动效时直接变。 */
export function unfoldAnimation(): AnimateParam {
  return { duration: motionReduced() ? 0 : UNFOLD_MS, curve: curves.cubicBezierCurve(0.25, 0.1, 0.25, 1) };
}

/** 展开出现的内容随 expandAnimation 淡入；收起时先快速淡出，不与上移的内容叠在一起。 */
export function expandEffect(): TransitionEffect {
  return TransitionEffect.asymmetric(TransitionEffect.OPACITY,
    TransitionEffect.OPACITY.animation({ duration: motionReduced() ? 0 : EXPAND_FADE_OUT_MS, curve: Curve.EaseOut }));
}

/** 展开箭头：同一个向下箭头转 180°，在 expandAnimation 里随状态转过去，不换图标。 */
@ComponentV2
export struct ExpandChevron {
  @Param expanded: boolean = false;
  @Param fixed: boolean = false;
  @Param color: ResourceColor = $r('app.color.text');

  build() {
    Stack() {
      Icon({ fixed: this.fixed, path: ICON_EXPAND, iconSize: 18, color: this.color })
    }.rotate({ angle: this.expanded ? 180 : 0 })
  }
}
