package com.app.nianji.ui.components

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.BlurEffect
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.layer.CompositingStrategy
import androidx.compose.ui.graphics.layer.GraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import com.app.nianji.ui.theme.NianjiColorScheme
import kotlin.math.min
import kotlin.math.roundToInt

// 精准校准至鸿蒙 backdropBlur(22px) 细腻磨砂核：浅焦 4dp 消除尾段尖字双影，主体 9dp 保留润玉光影流动。
internal val SOFT_BLUR_RADIUS = 4.dp
internal val CORE_BLUR_RADIUS = 9.dp
internal val BLUR_SAMPLE_PAD = 12.dp

internal class EdgeBrushCache {
    var stripH: Int = -1
    var tailPx: Float = -1f
    var dark: Boolean = false
    var paperArgb: Int = 0
    var softMaskBrush: Brush? = null
    var coreMaskBrush: Brush? = null
    var tintBrush: Brush? = null

    fun ensure(
        edge: FogEdge,
        stripH: Int,
        tailPx: Float,
        colors: NianjiColorScheme,
        dark: Boolean,
    ): Triple<Brush, Brush, Brush> {
        val argb = colors.paper.hashCode()
        val cachedSoft = softMaskBrush
        val cachedCore = coreMaskBrush
        val cachedTint = tintBrush
        if (cachedSoft != null && cachedCore != null && cachedTint != null &&
            this.stripH == stripH && this.tailPx == tailPx &&
            this.dark == dark && this.paperArgb == argb
        ) {
            return Triple(cachedSoft, cachedCore, cachedTint)
        }
        val stripHf = stripH.toFloat()
        val solidEnd = if (stripHf > 1f) ((stripHf - tailPx) / stripHf).coerceIn(0.42f, 0.92f) else 0.72f
        val tailSpan = (1f - solidEnd).coerceAtLeast(0.08f)

        val nextSoftMask = if (edge == FogEdge.TOP) {
            Brush.verticalGradient(
                0f to Color.Black,
                solidEnd to Color.Black,
                (solidEnd + tailSpan * 0.45f) to Color.Black.copy(alpha = 0.62f),
                (solidEnd + tailSpan * 0.80f) to Color.Black.copy(alpha = 0.18f),
                1f to Color.Transparent,
                startY = 0f,
                endY = stripHf,
            )
        } else {
            val revStart = 1f - solidEnd
            Brush.verticalGradient(
                0f to Color.Transparent,
                (revStart * 0.20f) to Color.Black.copy(alpha = 0.18f),
                (revStart * 0.55f) to Color.Black.copy(alpha = 0.62f),
                revStart to Color.Black,
                1f to Color.Black,
                startY = 0f,
                endY = stripHf,
            )
        }

        val nextCoreMask = if (edge == FogEdge.TOP) {
            Brush.verticalGradient(
                0f to Color.Black,
                (solidEnd * 0.90f) to Color.Black,
                solidEnd to Color.Black.copy(alpha = 0.76f),
                (solidEnd + tailSpan * 0.42f) to Color.Black.copy(alpha = 0.18f),
                (solidEnd + tailSpan * 0.72f) to Color.Transparent,
                1f to Color.Transparent,
                startY = 0f,
                endY = stripHf,
            )
        } else {
            val revStart = 1f - solidEnd
            Brush.verticalGradient(
                0f to Color.Transparent,
                (revStart * 0.28f) to Color.Transparent,
                (revStart * 0.58f) to Color.Black.copy(alpha = 0.18f),
                revStart to Color.Black.copy(alpha = 0.76f),
                (revStart + solidEnd * 0.10f) to Color.Black,
                1f to Color.Black,
                startY = 0f,
                endY = stripHf,
            )
        }

        // 用微提半度的 surface 润玉色与通透配比（46%-56%），保留下方滚动卡片与墨绿按钮的柔焦光影流动。
        val edgeColor = colors.paper.copy(alpha = if (dark) 0.86f else 0.84f)
        val glassUpper = colors.surface.copy(alpha = if (dark) 0.60f else 0.54f)
        val glassLower = colors.paper.copy(alpha = if (dark) 0.50f else 0.46f)
        val rimColor = colors.paper.copy(alpha = if (dark) 0.34f else 0.32f)
        val tailMid = colors.paper.copy(alpha = if (dark) 0.12f else 0.10f)

        val nextTint = if (edge == FogEdge.TOP) {
            Brush.verticalGradient(
                0f to edgeColor,
                (solidEnd * 0.42f) to glassUpper,
                (solidEnd * 0.88f) to glassLower,
                solidEnd to rimColor,
                (solidEnd + tailSpan * 0.52f) to tailMid,
                1f to colors.paperFogZero,
                startY = 0f,
                endY = stripHf,
            )
        } else {
            val revStart = 1f - solidEnd
            Brush.verticalGradient(
                0f to colors.paperFogZero,
                (revStart * 0.48f) to tailMid,
                revStart to rimColor,
                (revStart + solidEnd * 0.12f) to glassLower,
                (revStart + solidEnd * 0.58f) to glassUpper,
                1f to edgeColor,
                startY = 0f,
                endY = stripHf,
            )
        }

        this.stripH = stripH
        this.tailPx = tailPx
        this.dark = dark
        this.paperArgb = argb
        this.softMaskBrush = nextSoftMask
        this.coreMaskBrush = nextCoreMask
        this.tintBrush = nextTint
        return Triple(nextSoftMask, nextCoreMask, nextTint)
    }
}

internal class ProgressiveEdgeLayers(
    val softBlurLayer: GraphicsLayer,
    val coreBlurLayer: GraphicsLayer,
    val softFeatherLayer: GraphicsLayer,
    val coreFeatherLayer: GraphicsLayer,
)

internal fun DrawScope.drawProgressiveBlurredEdge(
    edge: FogEdge,
    sourceLayer: GraphicsLayer,
    layers: ProgressiveEdgeLayers,
    brushCache: EdgeBrushCache,
    softEffect: BlurEffect,
    coreEffect: BlurEffect,
    totalWidth: Int,
    totalHeight: Int,
    stripHeightPx: Float,
    tailPx: Float,
    samplePadPx: Int,
    alpha: Float,
    colors: NianjiColorScheme,
    dark: Boolean,
) {
    val stripH = stripHeightPx.roundToInt().coerceIn(1, totalHeight)
    val blurH = min(totalHeight, stripH + samplePadPx)
    val stripHf = stripH.toFloat()

    // 1. 浅焦缓冲层（4dp）：柔化进入尾段的文字与卡片边缘，消灭单层过渡区“尖字+糊影”双影发脏。
    layers.softBlurLayer.clip = true
    layers.softBlurLayer.renderEffect = softEffect
    layers.softBlurLayer.record(size = IntSize(totalWidth, blurH)) {
        drawRect(colors.paper)
        if (edge == FogEdge.TOP) {
            drawLayer(sourceLayer)
        } else {
            translate(top = -(totalHeight - blurH).toFloat()) {
                drawLayer(sourceLayer)
            }
        }
    }

    // 2. 润玉磨砂核心层（9dp）：精准复刻鸿蒙 backdropBlur(22px) 细腻磨砂光影，既遮干扰笔画又显流动玉韵。
    layers.coreBlurLayer.clip = true
    layers.coreBlurLayer.renderEffect = coreEffect
    layers.coreBlurLayer.record(size = IntSize(totalWidth, blurH)) {
        drawRect(colors.paper)
        if (edge == FogEdge.TOP) {
            drawLayer(sourceLayer)
        } else {
            translate(top = -(totalHeight - blurH).toFloat()) {
                drawLayer(sourceLayer)
            }
        }
    }

    val (softMaskBrush, coreMaskBrush, tintBrush) = brushCache.ensure(edge, stripH, tailPx, colors, dark)

    layers.softFeatherLayer.clip = true
    layers.softFeatherLayer.compositingStrategy = CompositingStrategy.Offscreen
    layers.softFeatherLayer.alpha = alpha
    layers.softFeatherLayer.record(size = IntSize(totalWidth, stripH)) {
        if (edge == FogEdge.TOP) {
            drawLayer(layers.softBlurLayer)
        } else {
            translate(top = -(blurH - stripH).toFloat()) {
                drawLayer(layers.softBlurLayer)
            }
        }
        drawRect(brush = softMaskBrush, blendMode = BlendMode.DstIn)
    }

    layers.coreFeatherLayer.clip = true
    layers.coreFeatherLayer.compositingStrategy = CompositingStrategy.Offscreen
    layers.coreFeatherLayer.alpha = alpha
    layers.coreFeatherLayer.record(size = IntSize(totalWidth, stripH)) {
        if (edge == FogEdge.TOP) {
            drawLayer(layers.coreBlurLayer)
        } else {
            translate(top = -(blurH - stripH).toFloat()) {
                drawLayer(layers.coreBlurLayer)
            }
        }
        drawRect(brush = coreMaskBrush, blendMode = BlendMode.DstIn)
    }

    val drawTopY = if (edge == FogEdge.TOP) 0f else (totalHeight - stripH).toFloat()
    translate(top = drawTopY) {
        drawLayer(layers.softFeatherLayer)
        drawLayer(layers.coreFeatherLayer)
        drawRect(
            brush = tintBrush,
            topLeft = Offset.Zero,
            size = Size(totalWidth.toFloat(), stripHf),
            alpha = alpha,
        )
    }
}

internal fun DrawScope.drawFallbackFog(
    edge: FogEdge,
    stripHeightPx: Float,
    tailPx: Float,
    alpha: Float,
    colors: NianjiColorScheme,
) {
    val solidEnd = if (stripHeightPx > 1f) ((stripHeightPx - tailPx) / stripHeightPx).coerceIn(0.45f, 0.92f) else 0.75f
    val tailSpan = (1f - solidEnd).coerceAtLeast(0.08f)
    val cEdge = colors.paper.copy(alpha = 0.98f)
    val cBody = colors.paper.copy(alpha = 0.95f)
    val cRim = colors.paper.copy(alpha = 0.86f)
    val cMid = colors.paper.copy(alpha = 0.46f)
    val cZero = colors.paperFogZero

    val topY = if (edge == FogEdge.TOP) 0f else (size.height - stripHeightPx).coerceAtLeast(0f)
    val brush = if (edge == FogEdge.TOP) {
        Brush.verticalGradient(
            0f to cEdge,
            (solidEnd * 0.85f) to cBody,
            solidEnd to cRim,
            (solidEnd + tailSpan * 0.5f) to cMid,
            1f to cZero,
            startY = topY,
            endY = topY + stripHeightPx,
        )
    } else {
        val revStart = 1f - solidEnd
        Brush.verticalGradient(
            0f to cZero,
            (revStart * 0.5f) to cMid,
            revStart to cRim,
            (revStart + solidEnd * 0.15f) to cBody,
            1f to cEdge,
            startY = topY,
            endY = topY + stripHeightPx,
        )
    }
    drawRect(
        brush = brush,
        topLeft = Offset(0f, topY),
        size = Size(size.width, stripHeightPx),
        alpha = alpha,
    )
}
