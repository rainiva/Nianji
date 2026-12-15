package com.app.nianji.ui.components

import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.Dp
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme

enum class FogEdge {
    TOP,
    BOTTOM,
}

/**
 * 顶/底宣纸渐进羽化雾：静止时全透明（0 雾清透且跳过绘制），列表压入栏下时平滑起雾。
 * 四段柔坡宣纸渐变与 docs/design/design.css 同源，不拦截触摸、隐藏于读屏。
 */
@Composable
fun EdgeFog(
    edge: FogEdge,
    active: Boolean,
    height: Dp,
    modifier: Modifier = Modifier,
) {
    val colors = NianjiTheme.colors
    val reduced = NianjiTheme.reducedMotion
    val alpha by animateFloatAsState(
        targetValue = if (active) 1f else 0f,
        animationSpec = tween(
            durationMillis = if (reduced) 0 else NianjiDimens.FOG_FADE_MS,
            easing = LinearOutSlowInEasing,
        ),
        label = "edgeFogAlpha",
    )

    Spacer(
        modifier = modifier
            .fillMaxWidth()
            .height(height)
            .clearAndSetSemantics {}
            .drawWithCache {
                val brush = if (edge == FogEdge.TOP) {
                    Brush.verticalGradient(
                        0f to colors.paperFogEdge,
                        0.35f to colors.paperFogHi,
                        0.62f to colors.paperFogHi,
                        0.80f to colors.paperFogMid,
                        1f to colors.paperFogZero,
                    )
                } else {
                    Brush.verticalGradient(
                        0f to colors.paperFogZero,
                        0.20f to colors.paperFogMid,
                        0.38f to colors.paperFogHi,
                        0.65f to colors.paperFogHi,
                        1f to colors.paperFogEdge,
                    )
                }
                onDrawBehind {
                    if (alpha > 0f) {
                        drawRect(brush = brush, alpha = alpha)
                    }
                }
            },
    )
}
