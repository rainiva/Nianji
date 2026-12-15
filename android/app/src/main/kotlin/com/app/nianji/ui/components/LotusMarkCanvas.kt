package com.app.nianji.ui.components

import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.app.nianji.presentation.LOTUS_BOX_HEIGHT
import com.app.nianji.presentation.LOTUS_BOX_WIDTH
import com.app.nianji.presentation.LOTUS_CENTER
import com.app.nianji.presentation.LOTUS_EMPTY_MAX_STROKE_DP
import com.app.nianji.presentation.LOTUS_PETAL_BEZIERS
import com.app.nianji.presentation.LotusState
import com.app.nianji.presentation.lotusEmptyStrokePx
import com.app.nianji.presentation.lotusSeamPx
import com.app.nianji.ui.theme.NianjiTheme

private fun buildScaledPetalPath(
    moveX: Float,
    moveY: Float,
    c1x1: Float,
    c1y1: Float,
    c1x2: Float,
    c1y2: Float,
    c1x: Float,
    c1y: Float,
    c2x1: Float,
    c2y1: Float,
    c2x2: Float,
    c2y2: Float,
    c2x: Float,
    c2y: Float,
    scale: Float,
): Path = Path().apply {
    moveTo(moveX * scale, moveY * scale)
    cubicTo(
        c1x1 * scale,
        c1y1 * scale,
        c1x2 * scale,
        c1y2 * scale,
        c1x * scale,
        c1y * scale,
    )
    cubicTo(
        c2x1 * scale,
        c2y1 * scale,
        c2x2 * scale,
        c2y2 * scale,
        c2x * scale,
        c2y * scale,
    )
    close()
}

/**
 * 三档莲花：未记录为空心描边（大尺寸线宽封顶）；部分记录两侧灰绿、中瓣墨绿；全部达标为两侧半透明的淡金。
 * 使用 drawWithCache 缓存按尺寸缩放后的 5 片花瓣 Path，避免绘制帧重复分配。
 */
@Composable
fun LotusMarkCanvas(
    state: LotusState,
    modifier: Modifier = Modifier,
    markSize: Dp = 26.dp,
    label: String = "",
    seamColor: Color = NianjiTheme.colors.paper,
) {
    val colors = NianjiTheme.colors
    val heightDp = remember(markSize) { markSize * (LOTUS_BOX_HEIGHT / LOTUS_BOX_WIDTH) }
    val semanticsModifier = if (label.isNotEmpty()) {
        Modifier.semantics { contentDescription = label }
    } else {
        Modifier
    }

    Spacer(
        modifier = modifier
            .then(semanticsModifier)
            .size(width = markSize, height = heightDp)
            .drawWithCache {
                val pathScale = size.width / LOTUS_BOX_WIDTH
                val isEmpty = state == LotusState.EMPTY
                val emptyStroke = Stroke(
                    width = lotusEmptyStrokePx(pathScale, LOTUS_EMPTY_MAX_STROKE_DP.dp.toPx()),
                    join = StrokeJoin.Round,
                )
                val paths = LOTUS_PETAL_BEZIERS.map { b ->
                    buildScaledPetalPath(
                        b.moveX, b.moveY,
                        b.c1x1, b.c1y1, b.c1x2, b.c1y2, b.c1x, b.c1y,
                        b.c2x1, b.c2y1, b.c2x2, b.c2y2, b.c2x, b.c2y,
                        pathScale,
                    )
                }
                val seamStrokes = List(paths.size) { index ->
                    val w = lotusSeamPx(isEmpty, index, pathScale)
                    if (w > 0f) Stroke(width = w, join = StrokeJoin.Round) else null
                }
                onDrawBehind {
                    paths.forEachIndexed { index, path ->
                        drawPath(path = path, color = seamColor)
                        seamStrokes[index]?.let { stroke ->
                            drawPath(path = path, color = seamColor, style = stroke)
                        }
                        if (isEmpty) {
                            drawPath(path = path, color = colors.control, style = emptyStroke)
                        } else {
                            val petalColor = when {
                                state == LotusState.FULL && index == LOTUS_CENTER -> colors.goldFill
                                state == LotusState.FULL -> colors.goldFill.copy(alpha = 0.5f)
                                index == LOTUS_CENTER -> colors.ink
                                else -> colors.sage
                            }
                            drawPath(path = path, color = petalColor)
                        }
                    }
                }
            },
    )
}
