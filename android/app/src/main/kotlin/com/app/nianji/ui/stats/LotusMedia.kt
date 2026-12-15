package com.app.nianji.ui.stats

import android.content.Context
import android.content.res.Configuration
import android.graphics.BitmapFactory
import android.util.LruCache
import androidx.annotation.DrawableRes
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.platform.LocalContext
import com.app.nianji.R
import com.app.nianji.presentation.PondStemSlot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sqrt

private const val LOTUS_CACHE_MAX_BYTES: Int = 16 * 1024 * 1024

private val LOTUS_BITMAP_CACHE = object : LruCache<Long, ImageBitmap>(LOTUS_CACHE_MAX_BYTES) {
    override fun sizeOf(key: Long, value: ImageBitmap): Int =
        (value.width * value.height * 4).coerceAtLeast(1)
}

@DrawableRes
fun lotusStageRes(stage: Int): Int = when (stage) {
    1 -> R.drawable.lotus_stage_1
    2 -> R.drawable.lotus_stage_2
    3 -> R.drawable.lotus_stage_3
    4 -> R.drawable.lotus_stage_4
    5 -> R.drawable.lotus_stage_5
    else -> R.drawable.lotus_stage_6
}

@DrawableRes
fun pondLeafRes(leaf: Int): Int = when (leaf) {
    1 -> R.drawable.lotus_leaf_1
    2 -> R.drawable.lotus_leaf_2
    3 -> R.drawable.lotus_leaf_3
    else -> R.drawable.lotus_leaf_4
}

@DrawableRes
fun detailLeafRes(leaf: Int): Int = when (leaf) {
    1 -> R.drawable.lotus_detail_leaf_1
    2 -> R.drawable.lotus_detail_leaf_2
    3 -> R.drawable.lotus_detail_leaf_3
    else -> R.drawable.lotus_detail_leaf_4
}

private fun decodeThemedBitmap(context: Context, @DrawableRes resId: Int, dark: Boolean): ImageBitmap? {
    val cacheKey = (resId.toLong() shl 1) or (if (dark) 1L else 0L)
    synchronized(LOTUS_BITMAP_CACHE) { LOTUS_BITMAP_CACHE.get(cacheKey) }?.let { return it }
    val appCtx = context.applicationContext
    val baseConfig = appCtx.resources.configuration
    val nightBits = if (dark) Configuration.UI_MODE_NIGHT_YES else Configuration.UI_MODE_NIGHT_NO
    val themedConfig = Configuration(baseConfig).apply {
        uiMode = (uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or nightBits
    }
    val themedRes = appCtx.createConfigurationContext(themedConfig).resources
    val opts = BitmapFactory.Options().apply { inScaled = false }
    val bitmap = runCatching { BitmapFactory.decodeResource(themedRes, resId, opts) }.getOrNull() ?: return null
    val image = bitmap.asImageBitmap()
    synchronized(LOTUS_BITMAP_CACHE) { LOTUS_BITMAP_CACHE.put(cacheKey, image) }
    return image
}

/** 按应用当前浅宣纸/夜墨深色精确解码对应透明 WebP 莲花与荷叶（不受系统外观覆盖漂移影响）。 */
@Composable
fun rememberThemedLotusBitmap(@DrawableRes resId: Int, dark: Boolean): ImageBitmap? {
    val context = LocalContext.current
    return remember(resId, dark) { decodeThemedBitmap(context, resId, dark) }
}

private fun DrawScope.drawWaterRippleFilament(
    x0: Float,
    y0: Float,
    length: Float,
    arch: Float,
    lineWidth: Float,
    colorMid: Color,
) {
    val x1 = x0 + length
    val mx = x0 + length * 0.5f
    val path = Path().apply {
        moveTo(x0, y0)
        quadraticTo(mx, y0 + arch, x1, y0)
    }
    val brush = Brush.linearGradient(
        0f to Color.Transparent,
        0.24f to colorMid,
        0.76f to colorMid,
        1f to Color.Transparent,
        start = Offset(x0, y0),
        end = Offset(x1, y0),
    )
    drawPath(
        path = path,
        brush = brush,
        style = Stroke(width = lineWidth, cap = StrokeCap.Round),
    )
}

/** 绘真实细腻的宋画清池水面：宽幅主水晕 + 池底深浅韵层 + 黄金分割微风波光丝缕。 */
fun DrawScope.drawPondWaterBackdrop(
    dark: Boolean,
    subtle: Boolean,
    rippleMinX: Float = 0.14f,
    rippleMaxX: Float = 0.86f,
) {
    val w = size.width
    val h = size.height
    if (w <= 0f || h <= 0f) return
    val px = density

    val cx = w * 0.5f
    val cy = h * (if (subtle) 0.78f else 0.70f)
    val rx = w * (if (subtle) 0.46f else 0.57f)
    val ry = h * (if (subtle) 0.24f else 0.34f)
    val mainStops = if (dark) {
        arrayOf(
            0f to Color(25, 41, 37, if (subtle) 133 else 194),
            0.55f to Color(22, 35, 31, if (subtle) 56 else 87),
            1f to Color(19, 23, 22, 0),
        )
    } else {
        arrayOf(
            0f to Color(if (subtle) 212 else 208, if (subtle) 228 else 225, if (subtle) 220 else 216, if (subtle) 128 else 189),
            0.56f to Color(if (subtle) 224 else 222, if (subtle) 234 else 233, if (subtle) 227 else 226, if (subtle) 56 else 87),
            1f to Color(243, 238, 226, 0),
        )
    }
    withTransform({
        translate(left = cx, top = cy)
        scale(scaleX = 1f, scaleY = ry / max(1f, rx), pivot = Offset.Zero)
    }) {
        drawCircle(
            brush = Brush.radialGradient(colorStops = mainStops, center = Offset.Zero, radius = max(1f, rx)),
            radius = rx,
            center = Offset.Zero,
        )
    }

    val pockets = if (subtle) {
        arrayOf(
            floatArrayOf(0.36f, 0.84f, 0.24f, 0.10f),
            floatArrayOf(0.66f, 0.85f, 0.22f, 0.09f),
        )
    } else {
        arrayOf(
            floatArrayOf(0.24f, 0.78f, 0.22f, 0.13f),
            floatArrayOf(0.54f, 0.83f, 0.25f, 0.12f),
            floatArrayOf(0.78f, 0.76f, 0.22f, 0.13f),
        )
    }
    val pocketColor = if (dark) Color(32, 50, 44, 77) else Color(190, 214, 202, 82)
    for (pk in pockets) {
        val pxCenter = pk[0] * w
        val pyCenter = pk[1] * h
        val prx = pk[2] * w
        val pry = pk[3] * h
        withTransform({
            translate(left = pxCenter, top = pyCenter)
            scale(scaleX = 1f, scaleY = pry / max(1f, prx), pivot = Offset.Zero)
        }) {
            drawCircle(
                brush = Brush.radialGradient(
                    0f to pocketColor,
                    1f to Color.Transparent,
                    center = Offset.Zero,
                    radius = max(1f, prx),
                ),
                radius = prx,
                center = Offset.Zero,
            )
        }
    }

    val glintHi = if (dark) Color(148, 188, 170, 33) else Color(254, 251, 245, 173)
    val glintSoft = if (dark) Color(126, 166, 148, 20) else Color(250, 247, 240, 117)
    val shadeWave = if (dark) Color(10, 16, 14, 71) else Color(118, 154, 136, 41)
    val minPx = max(16f * px, min(w * 0.45f, rippleMinX * w))
    val maxPx = min(w - 16f * px, max(w * 0.55f, rippleMaxX * w))
    val spanPx = max(0f, maxPx - minPx)
    val spanDp = spanPx / max(0.5f, px)
    val count = if (subtle) 5 else max(8, (spanDp / 42f).roundToInt())
    val yMin = if (subtle) 0.78f else 0.76f
    val ySpan = if (subtle) 0.15f else 0.18f

    for (i in 0 until count) {
        val fx = ((i * 0.6180339887) % 1.0).toFloat()
        val fy = ((i * 0.3819660113 + 0.17) % 1.0).toFloat()
        val y = (yMin + fy * ySpan) * h
        val depth = ((y / h - yMin) / max(0.01f, ySpan))
        val len = min(spanPx * 0.45f, (20f + ((i * 19) % 24)) * (0.72f + 0.42f * depth) * px)
        if (spanPx <= len + 4f * px) continue
        val x0 = minPx + fx * (spanPx - len)
        val arch = (if (i % 2 == 0) 1f else -1f) * (0.6f + 0.5f * depth) * px
        val lw = (0.65f + 0.55f * depth) * px
        val isShade = i % 3 == 2
        val color = if (isShade) shadeWave else if (i % 2 == 0) glintHi else glintSoft
        drawWaterRippleFilament(x0, y, len, arch, lw, color)
        if (!subtle && i % 4 == 0) {
            drawWaterRippleFilament(x0 + len * 0.12f, y + 1.8f * px, len * 0.72f, arch * 0.8f, lw * 0.85f, shadeWave)
        }
    }
}

/** 绘宋画抗锯齿圆柱横向渐变嫩茎 + 水下倒影虚影与入水双翼波光 + 顶端花底柔影 + 底端没入水雾。 */
fun DrawScope.drawStemsLayer(
    stems: List<PondStemSlot>,
    dark: Boolean,
    detailTone: Boolean,
) {
    if (stems.isEmpty()) return
    val w = size.width
    val h = size.height
    if (w <= 0f || h <= 0f) return
    val px = density

    val cHi = if (dark) Color(0xFF5F7B6C) else if (detailTone) Color(0xFF9AB8A4) else Color(0xFFA4C0AD)
    val cMid = if (dark) Color(0xFF476255) else if (detailTone) Color(0xFF789883) else Color(0xFF82A18D)
    val cSh = if (dark) Color(0xFF33493E) else if (detailTone) Color(0xFF5C7B68) else Color(0xFF678673)
    val cEdge = if (dark) Color(41, 58, 50, 107) else if (detailTone) Color(100, 128, 111, 97) else Color(116, 142, 126, 97)
    val cTopSh = if (dark) Color(18, 26, 22, 128) else Color(66, 92, 78, 71)
    val cWaterFade = if (dark) Color(22, 33, 29, 224) else Color(224, 234, 227, 224)

    for (s in stems) {
        val alpha = s.opacity.toFloat().coerceIn(0f, 1f)
        val xb = (s.xb * w).toFloat()
        val yw = (s.yw * h).toFloat()
        val xt = (s.xt * w).toFloat()
        val yt = (s.yt * h).toFloat()
        val cxM = (xb + xt) * 0.5f + (s.bend * h).toFloat()
        val cyM = (yw + yt) * 0.5f
        val wBot = max(1.4f * px, (s.widthBottom * h).toFloat())
        val wTop = max(1.1f * px, (s.widthTop * h).toFloat())

        if (s.ripple) {
            val refLen = max(9f * px, min(14f * px, wBot * 5.2f))
            val refPath = Path().apply {
                moveTo(xb, yw + 0.5f * px)
                quadraticTo(
                    xb + (if (s.bend >= 0.0) -1.4f else 1.4f) * px,
                    yw + refLen * 0.52f,
                    xb,
                    yw + refLen,
                )
            }
            val refBrush = Brush.linearGradient(
                0f to (if (dark) Color(54, 84, 70) else Color(84, 122, 102)).copy(alpha = alpha * (if (dark) 0.34f else 0.24f)),
                0.55f to (if (dark) Color(42, 66, 55) else Color(100, 138, 118)).copy(alpha = alpha * (if (dark) 0.12f else 0.08f)),
                1f to Color.Transparent,
                start = Offset(xb, yw),
                end = Offset(xb, yw + refLen),
            )
            drawPath(
                path = refPath,
                brush = refBrush,
                style = Stroke(width = max(1.2f * px, wBot * 0.92f), cap = StrokeCap.Round),
            )

            val rxW = max(8.0f * px, wBot * 3.6f)
            val ryW = max(2.2f * px, wBot * 0.85f)
            withTransform({
                translate(left = xb, top = yw + 0.5f * px)
                scale(scaleX = 1f, scaleY = ryW / max(1f, rxW), pivot = Offset.Zero)
            }) {
                drawCircle(
                    brush = Brush.radialGradient(
                        0f to (if (dark) Color(38, 62, 52) else Color(98, 136, 116)).copy(alpha = alpha * (if (dark) 0.32f else 0.20f)),
                        0.55f to (if (dark) Color(32, 50, 42) else Color(114, 150, 132)).copy(alpha = alpha * (if (dark) 0.10f else 0.06f)),
                        1f to Color.Transparent,
                        center = Offset.Zero,
                        radius = rxW,
                    ),
                    radius = rxW,
                    center = Offset.Zero,
                )
            }

            val wingLight = (if (dark) Color(148, 188, 170) else Color(253, 250, 244)).copy(alpha = alpha * (if (dark) 0.16f else 0.58f))
            val wingShade = (if (dark) Color(14, 24, 20) else Color(96, 134, 114)).copy(alpha = alpha * (if (dark) 0.30f else 0.18f))
            val wingSpan = max(6.5f * px, wBot * 3.1f)
            drawWaterRippleFilament(xb - wingSpan - 1.5f * px, yw + 0.8f * px, wingSpan, 0.5f * px, 0.72f * px, wingLight)
            drawWaterRippleFilament(xb + 1.5f * px, yw + 0.8f * px, wingSpan, 0.5f * px, 0.72f * px, wingLight)
            drawWaterRippleFilament(xb - wingSpan * 0.75f, yw + 2.2f * px, wingSpan * 1.5f, 0.6f * px, 0.65f * px, wingShade)
        }

        val steps = 22
        val leftX = FloatArray(steps + 1)
        val leftY = FloatArray(steps + 1)
        val rightX = FloatArray(steps + 1)
        val rightY = FloatArray(steps + 1)
        for (i in 0..steps) {
            val t = i.toFloat() / steps.toFloat()
            val u = 1f - t
            val pxPt = u * u * xb + 2f * u * t * cxM + t * t * xt
            val pyPt = u * u * yw + 2f * u * t * cyM + t * t * yt
            val tx = 2f * u * (cxM - xb) + 2f * t * (xt - cxM)
            val ty = 2f * u * (cyM - yw) + 2f * t * (yt - cyM)
            val len = max(0.0001f, sqrt(tx * tx + ty * ty))
            val nx = -ty / len
            val ny = tx / len
            val rHalf = 0.5f * (wBot * (1f - t) + wTop * t)
            leftX[i] = pxPt + nx * rHalf
            leftY[i] = pyPt + ny * rHalf
            rightX[i] = pxPt - nx * rHalf
            rightY[i] = pyPt - ny * rHalf
        }

        val stemPath = Path().apply {
            moveTo(leftX[0], leftY[0])
            for (i in 1..steps) lineTo(leftX[i], leftY[i])
            for (i in steps downTo 0) lineTo(rightX[i], rightY[i])
            close()
        }

        val gx0 = min(xb, xt) - wBot
        val gx1 = max(xb, xt) + wBot
        val horizBrush = Brush.linearGradient(
            0f to cHi.copy(alpha = alpha),
            0.48f to cMid.copy(alpha = alpha),
            1f to cSh.copy(alpha = alpha),
            start = Offset(gx0, 0f),
            end = Offset(gx1, 0f),
        )
        drawPath(path = stemPath, brush = horizBrush)
        drawPath(
            path = stemPath,
            color = cEdge.copy(alpha = cEdge.alpha * alpha),
            style = Stroke(width = 0.45f * px, join = StrokeJoin.Round),
        )

        val vertBrush = Brush.linearGradient(
            0f to cTopSh.copy(alpha = cTopSh.alpha * alpha),
            0.28f to Color.Transparent,
            0.74f to Color.Transparent,
            1f to cWaterFade.copy(alpha = cWaterFade.alpha * alpha),
            start = Offset(0f, yt),
            end = Offset(0f, yw),
        )
        drawPath(path = stemPath, brush = vertBrush)
    }
}

/** 画卷选中花朵时围绕花冠的宋画没骨柔光晕（无硬边、无虚线）。 */
fun DrawScope.drawSelectedLotusGlow(dark: Boolean, gold: Boolean) {
    val w = size.width
    val h = size.height
    if (w <= 0f || h <= 0f) return
    val center = Offset(w * 0.5f, h * 0.52f)
    val radius = min(w, h) * 0.5f
    val stops = if (dark) {
        if (gold) {
            arrayOf(
                0f to Color(222, 188, 120, 87),
                0.46f to Color(198, 164, 98, 36),
                1f to Color(198, 164, 98, 0),
            )
        } else {
            arrayOf(
                0f to Color(154, 206, 182, 82),
                0.46f to Color(128, 178, 156, 31),
                1f to Color(128, 178, 156, 0),
            )
        }
    } else {
        if (gold) {
            arrayOf(
                0f to Color(196, 154, 82, 92),
                0.46f to Color(208, 170, 104, 41),
                1f to Color(208, 170, 104, 0),
            )
        } else {
            arrayOf(
                0f to Color(98, 144, 120, 87),
                0.46f to Color(128, 168, 146, 38),
                1f to Color(128, 168, 146, 0),
            )
        }
    }
    drawCircle(
        brush = Brush.radialGradient(colorStops = stops, center = center, radius = max(1f, radius)),
        radius = radius,
        center = center,
    )
}
