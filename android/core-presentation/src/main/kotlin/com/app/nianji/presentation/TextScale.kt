package com.app.nianji.presentation

import kotlin.math.max
import kotlin.math.min

/** 大字号时改为上下排列的统一阈值（1.25× 保持左右并排，>= 1.45× 及最大 1.8× 统一上下堆叠）。 */
const val STACK_FONT_SCALE: Float = 1.45f

/** 固定导航区域保留放大，同时为相邻图标和内容留出空间。 */
const val CHROME_MAX_FONT_SCALE: Float = 1.5f

/** 内容图标与按钮外形使用同一上限；导航图标由调用方显式固定。 */
fun iconSizeAt(base: Float, scale: Float): Float =
    base * max(1f, min(scale, CHROME_MAX_FONT_SCALE))

fun tabBarHeight(baseHeight: Float, labelFontSize: Float, fontScale: Float): Float {
    val capped = max(1f, min(fontScale, CHROME_MAX_FONT_SCALE))
    return baseHeight + labelFontSize * (capped - 1f) * 1.4f
}

fun stackedAt(scale: Float): Boolean = scale >= STACK_FONT_SCALE
