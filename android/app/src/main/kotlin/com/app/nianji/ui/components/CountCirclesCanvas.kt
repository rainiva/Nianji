package com.app.nianji.ui.components

import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.app.nianji.presentation.RowCircles
import com.app.nianji.presentation.circleGroupBefore
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme

private const val CIRCLE_FILL_DURATION_MS: Int = 90
private const val CIRCLE_STAGGER_DELAY_MS: Int = 25

/**
 * 一组记数圈：每圈按填充比例自下而上硬边填实；
 * 纯空圈线用 inkBorderBtn，未达标半满液面用 circlePartial + ink 圈线，未达标满圈实心 ink，
 * 已达标行整体柔化为 inkFill（不转金）；分段变化时按 layoutSignature 重建，颜色按目标值稳定绘制无末帧跳闪。
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun CountCirclesCanvas(
    circles: RowCircles,
    modifier: Modifier = Modifier,
    reached: Boolean = false,
    animate: Boolean = false,
    circleSize: Dp = NianjiDimens.Circle,
    circleGap: Dp = NianjiDimens.CircleGap,
) {
    val colors = NianjiTheme.colors
    val reducedMotion = NianjiTheme.reducedMotion
    val layoutSignature = remember(circles.segments) {
        circles.segments.joinToString("+") { it.fills.size.toString() }
    }

    FlowRow(
        modifier = modifier.clearAndSetSemantics {},
        horizontalArrangement = Arrangement.spacedBy(circleGap),
        verticalArrangement = Arrangement.spacedBy(circleGap),
    ) {
        circles.segments.forEachIndexed { segmentIndex, segment ->
            segment.fills.forEachIndexed { index, rawFill ->
                val order = segment.startIndex + index
                val gapBefore = segmentIndex > 0 && index == 0
                val groupBefore = circleGroupBefore(circles.segments, order)
                val extraStartPadding = when {
                    gapBefore -> circleGap * 2
                    groupBefore -> circleGap
                    else -> 0.dp
                }
                key("$layoutSignature-$order") {
                    SingleCountCircle(
                        targetFill = rawFill.toFloat().coerceIn(0f, 1f),
                        order = order,
                        reached = reached,
                        animate = animate && !reducedMotion,
                        circleSize = circleSize,
                        modifier = Modifier
                            .align(Alignment.CenterVertically)
                            .padding(start = extraStartPadding),
                    )
                }
            }
        }
        val overflow = circles.overflowText
        if (overflow != null) {
            Text(
                text = overflow,
                fontSize = NianjiDimens.FsNote,
                fontFamily = NianjiTheme.fonts.body,
                color = colors.ink,
                modifier = Modifier
                    .align(Alignment.CenterVertically)
                    .padding(start = NianjiDimens.SpaceXs),
            )
        }
    }
}

@Composable
private fun SingleCountCircle(
    targetFill: Float,
    order: Int,
    reached: Boolean,
    animate: Boolean,
    circleSize: Dp,
    modifier: Modifier = Modifier,
) {
    val colors = NianjiTheme.colors
    var currentTarget by remember { mutableFloatStateOf(if (animate) 0f else targetFill) }
    LaunchedEffect(targetFill) {
        currentTarget = targetFill
    }
    val displayedFill by animateFloatAsState(
        targetValue = currentTarget,
        animationSpec = tween(
            durationMillis = if (animate) CIRCLE_FILL_DURATION_MS else 0,
            delayMillis = if (animate) order * CIRCLE_STAGGER_DELAY_MS else 0,
            easing = LinearOutSlowInEasing,
        ),
        label = "countCircleFill",
    )

    // 颜色按目标状态判定，避免填实动画前 89ms 与末帧发生颜色跳闪。
    val fillColor: Color = when {
        reached -> colors.inkFill
        targetFill >= 1f -> colors.ink
        else -> colors.circlePartial
    }
    val strokeColor: Color = when {
        targetFill <= 0f -> colors.inkBorderBtn
        reached && targetFill >= 1f -> colors.inkFill
        else -> colors.ink
    }

    Spacer(
        modifier = modifier
            .size(circleSize)
            .drawWithCache {
                val diameter = size.minDimension
                val strokePx = 1.dp.toPx()
                val stroke = Stroke(width = strokePx)
                val center = Offset(diameter / 2f, diameter / 2f)
                val radius = (diameter - strokePx) / 2f
                val ovalPath = Path().apply {
                    addOval(Rect(0f, 0f, diameter, diameter))
                }
                onDrawBehind {
                    val fillFraction = displayedFill.coerceIn(0f, 1f)
                    if (fillFraction > 0f) {
                        val fillHeight = diameter * fillFraction
                        clipPath(ovalPath) {
                            drawRect(
                                color = fillColor,
                                topLeft = Offset(0f, diameter - fillHeight),
                                size = Size(diameter, fillHeight),
                            )
                        }
                    }
                    drawCircle(
                        color = strokeColor,
                        radius = radius,
                        center = center,
                        style = stroke,
                    )
                }
            },
    )
}
