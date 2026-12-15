package com.app.nianji.presentation

import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.min

/** 路径源自品牌矢量源稿：五瓣由后往前排，LOTUS_CENTER 为中瓣。 */
const val LOTUS_BOX_WIDTH: Float = 456f
const val LOTUS_BOX_HEIGHT: Float = 389f
const val LOTUS_STROKE: Float = 22f
const val LOTUS_SEAM: Float = 20.2f
const val LOTUS_CENTER_SEAM: Float = 42.7f
const val LOTUS_CENTER: Int = 4

/** 空心线描莲花在大尺寸空状态下的光学线宽上限（dp），避免等比撑粗导致底部五线汇交结块；小尺寸按原比例绘制。 */
const val LOTUS_EMPTY_MAX_STROKE_DP: Float = 1.8f

/** 单片莲瓣的结构化三次贝塞尔路径（原点 -> 第一段三次贝塞尔 -> 第二段三次贝塞尔 -> 闭合），供 Compose Canvas 零解析直绘。 */
data class LotusPetalBezier(
    val moveX: Float,
    val moveY: Float,
    val c1x1: Float,
    val c1y1: Float,
    val c1x2: Float,
    val c1y2: Float,
    val c1x: Float,
    val c1y: Float,
    val c2x1: Float,
    val c2y1: Float,
    val c2x2: Float,
    val c2y2: Float,
    val c2x: Float,
    val c2y: Float,
)

val LOTUS_PETAL_BEZIERS: List<LotusPetalBezier> = listOf(
    LotusPetalBezier(228.0f, 352.3f, 159.1f, 410.6f, 30.2f, 367.4f, 11.0f, 237.0f, 129.9f, 180.0f, 237.7f, 262.6f, 228.0f, 352.3f),
    LotusPetalBezier(228.0f, 352.3f, 218.3f, 262.6f, 326.1f, 180.0f, 445.0f, 237.0f, 425.8f, 367.4f, 296.9f, 410.6f, 228.0f, 352.3f),
    LotusPetalBezier(228.0f, 352.3f, 119.1f, 370.0f, 11.3f, 243.6f, 73.3f, 94.9f, 233.7f, 110.0f, 294.7f, 264.5f, 228.0f, 352.3f),
    LotusPetalBezier(228.0f, 352.3f, 161.3f, 264.5f, 222.3f, 110.0f, 382.7f, 94.9f, 444.7f, 243.6f, 336.9f, 370.0f, 228.0f, 352.3f),
    LotusPetalBezier(228.0f, 352.3f, 111.6f, 305.8f, 80.6f, 119.6f, 228.0f, 11.0f, 375.4f, 119.6f, 344.4f, 305.8f, 228.0f, 352.3f),
)

val PETALS: List<String> = listOf(
    "M228.0 352.3 C159.1 410.6 30.2 367.4 11.0 237.0 C129.9 180.0 237.7 262.6 228.0 352.3 Z",
    "M228.0 352.3 C218.3 262.6 326.1 180.0 445.0 237.0 C425.8 367.4 296.9 410.6 228.0 352.3 Z",
    "M228.0 352.3 C119.1 370.0 11.3 243.6 73.3 94.9 C233.7 110.0 294.7 264.5 228.0 352.3 Z",
    "M228.0 352.3 C161.3 264.5 222.3 110.0 382.7 94.9 C444.7 243.6 336.9 370.0 228.0 352.3 Z",
    "M228.0 352.3 C111.6 305.8 80.6 119.6 228.0 11.0 C375.4 119.6 344.4 305.8 228.0 352.3 Z",
)

/**
 * 每片花瓣的切缝宽（px）：实心两态全站统一用品牌比例（中瓣加宽至 LOTUS_CENTER_SEAM，其余瓣为 LOTUS_SEAM）；
 * 空心线描态返回 0（仅垫底色内遮罩、不外扩白缝），使五瓣线条顺滑相接。
 */
fun lotusSeamPx(empty: Boolean, index: Int, pathScale: Float): Float {
    if (empty) return 0f
    return (if (index == LOTUS_CENTER) LOTUS_CENTER_SEAM else LOTUS_SEAM) * pathScale
}

/** 空心线描的物理线宽（px）：小尺寸按 LOTUS_STROKE 等比保持清晰，大尺寸封顶 maxStrokePx。 */
fun lotusEmptyStrokePx(pathScale: Float, maxStrokePx: Float): Float =
    min(LOTUS_STROKE * pathScale, maxStrokePx)

private val PATH_NUMBER_RE = Regex("[+-]?(?:[0-9]+\\.?[0-9]*|\\.[0-9]+)(?:[eE][+-]?[0-9]+)?")

private fun formatFixed2(value: Double): String {
    val scaled = floor(abs(value) * 100.0 + 0.5).toLong()
    if (scaled == 0L) return "0.00"
    val sign = if (value < 0.0) "-" else ""
    val whole = scaled / 100L
    val frac = (scaled % 100L).toString().padStart(2, '0')
    return "$sign$whole.$frac"
}

fun scalePathCommands(commands: String, factor: Double): String =
    PATH_NUMBER_RE.replace(commands) { match ->
        formatFixed2(match.value.toDouble() * factor)
    }
