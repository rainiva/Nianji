package com.app.nianji.ui.theme

import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.Easing
import androidx.compose.animation.core.FiniteAnimationSpec
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween

/**
 * 念迹统一动效真源（东方宣纸语言：起手干脆、落墨收锋、零过冲）。
 * 空间转场与半屏面板统一使用临界阻尼物理弹簧（dampingRatio = 1.0），自动继承手势初速度且无机械急刹；
 * 当系统开启「移除动画」时全部退化为 snap()，零等待。
 */
object NianjiMotion {
    /** 柔和收锋曲线：用于菜单舒展、标签轻淡与微交互。 */
    val SoftOutEasing: Easing = CubicBezierEasing(0.22f, 1f, 0.36f, 1f)

    /** 退场轻收曲线：用于快速消散的遮罩与局部收缩。 */
    val QuickExitEasing: Easing = CubicBezierEasing(0.32f, 0f, 0.67f, 0f)

    const val MENU_ENTER_MS: Int = 180
    const val MENU_EXIT_MS: Int = 130
    const val SWITCH_COLOR_MS: Int = 180

    fun routeEnterSpec(reduced: Boolean): FiniteAnimationSpec<Float> =
        if (reduced) snap() else spring(
            dampingRatio = Spring.DampingRatioNoBouncy,
            stiffness = 380f,
            visibilityThreshold = 0.001f,
        )

    fun routeExitSpec(reduced: Boolean): FiniteAnimationSpec<Float> =
        if (reduced) snap() else spring(
            dampingRatio = Spring.DampingRatioNoBouncy,
            stiffness = 460f,
            visibilityThreshold = 0.001f,
        )

    fun routeCancelSpec(reduced: Boolean): FiniteAnimationSpec<Float> =
        if (reduced) snap() else spring(
            dampingRatio = Spring.DampingRatioNoBouncy,
            stiffness = 500f,
            visibilityThreshold = 0.001f,
        )

    fun sheetEnterSpec(reduced: Boolean): FiniteAnimationSpec<Float> =
        if (reduced) snap() else spring(
            dampingRatio = Spring.DampingRatioNoBouncy,
            stiffness = 420f,
            visibilityThreshold = 0.001f,
        )

    fun sheetExitSpec(reduced: Boolean): FiniteAnimationSpec<Float> =
        if (reduced) snap() else spring(
            dampingRatio = Spring.DampingRatioNoBouncy,
            stiffness = 520f,
            visibilityThreshold = 0.001f,
        )

    fun sheetSettlePxSpec(reduced: Boolean): FiniteAnimationSpec<Float> =
        if (reduced) snap() else spring(
            dampingRatio = Spring.DampingRatioNoBouncy,
            stiffness = 480f,
            visibilityThreshold = 0.5f,
        )

    fun switchThumbSpec(reduced: Boolean): FiniteAnimationSpec<Float> =
        if (reduced) snap() else spring(
            dampingRatio = Spring.DampingRatioNoBouncy,
            stiffness = 620f,
            visibilityThreshold = 0.002f,
        )

    fun softFadeSpec(reduced: Boolean, durationMillis: Int): FiniteAnimationSpec<Float> =
        if (reduced) snap() else tween(durationMillis = durationMillis, easing = SoftOutEasing)
}
