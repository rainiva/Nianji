package com.app.nianji.ui.components

import android.os.SystemClock
import androidx.compose.foundation.IndicationNodeFactory
import androidx.compose.foundation.clickable
import androidx.compose.foundation.indication
import androidx.compose.foundation.interaction.InteractionSource
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.PressInteraction
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.ContentDrawScope
import androidx.compose.ui.layout.layout
import androidx.compose.ui.node.DelegatableNode
import androidx.compose.ui.node.DrawModifierNode
import androidx.compose.ui.node.invalidateDraw
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.offset
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private const val MIN_PRESS_VISIBLE_MS = 60L

/**
 * 即时淡墨按压态（对标鸿蒙 PressFeedback）：
 * 基于 Modifier.Node / IndicationNodeFactory，零 Modifier.composed 重组开销、无 Material 慢速波纹拖影；
 * 使用单调时钟防壁钟回拨卡亮，滑动取消即时熄灭，支持绘制层外扩呼吸底色且不改变外部对齐线。
 */
@Immutable
data class NianjiPressIndication(
    val color: Color,
    val cornerRadius: Dp = 0.dp,
    val pill: Boolean = false,
    val expandHorizontal: Dp = 0.dp,
    val expandVertical: Dp = 0.dp,
) : IndicationNodeFactory {
    override fun create(interactionSource: InteractionSource): DelegatableNode =
        NianjiPressNode(
            interactionSource = interactionSource,
            color = color,
            cornerRadius = cornerRadius,
            pill = pill,
            expandHorizontal = expandHorizontal,
            expandVertical = expandVertical,
        )
}

private class NianjiPressNode(
    private val interactionSource: InteractionSource,
    private val color: Color,
    private val cornerRadius: Dp,
    private val pill: Boolean,
    private val expandHorizontal: Dp,
    private val expandVertical: Dp,
) : Modifier.Node(), DrawModifierNode {
    private var activePress: PressInteraction.Press? = null
    private var pressed = false
    private var pressedAtMs = 0L
    private var releaseJob: Job? = null

    override fun onAttach() {
        coroutineScope.launch {
            interactionSource.interactions.collect { interaction ->
                when (interaction) {
                    is PressInteraction.Press -> {
                        releaseJob?.cancel()
                        releaseJob = null
                        activePress = interaction
                        pressedAtMs = SystemClock.uptimeMillis()
                        if (!pressed) {
                            pressed = true
                            invalidateDraw()
                        }
                    }

                    is PressInteraction.Release -> {
                        if (activePress != null && activePress != interaction.press) return@collect
                        activePress = null
                        val elapsed = (SystemClock.uptimeMillis() - pressedAtMs).coerceAtLeast(0L)
                        val remain = (MIN_PRESS_VISIBLE_MS - elapsed).coerceIn(0L, MIN_PRESS_VISIBLE_MS)
                        if (remain == 0L) {
                            if (pressed) {
                                pressed = false
                                invalidateDraw()
                            }
                        } else {
                            releaseJob?.cancel()
                            releaseJob = coroutineScope.launch {
                                delay(remain)
                                if (pressed && activePress == null) {
                                    pressed = false
                                    invalidateDraw()
                                }
                            }
                        }
                    }

                    is PressInteraction.Cancel -> {
                        if (activePress != null && activePress != interaction.press) return@collect
                        activePress = null
                        releaseJob?.cancel()
                        releaseJob = null
                        if (pressed) {
                            pressed = false
                            invalidateDraw()
                        }
                    }
                }
            }
        }
    }

    override fun onDetach() {
        releaseJob?.cancel()
        releaseJob = null
        activePress = null
        pressed = false
    }

    override fun ContentDrawScope.draw() {
        if (pressed) {
            val ex = expandHorizontal.toPx()
            val ey = expandVertical.toPx()
            val rectW = size.width + ex * 2f
            val rectH = size.height + ey * 2f
            val r = if (pill) minOf(rectW, rectH) / 2f else cornerRadius.toPx()
            drawRoundRect(
                color = color,
                topLeft = Offset(-ex, -ey),
                size = Size(rectW, rectH),
                cornerRadius = CornerRadius(r, r),
            )
        }
        drawContent()
    }
}

/**
 * 零布局占位的触控外扩框（对标鸿蒙 responseRegion）：
 * 将内部子测量区沿水平/垂直各放宽 extraH / extraV 供 clickable 命中，
 * 同时向父布局汇报原始紧凑视觉宽高并居中负偏移放置，既不撑高行距又不缩进对齐线。
 */
fun Modifier.compactTouchFrame(
    extraHorizontal: Dp = 0.dp,
    extraVertical: Dp = 0.dp,
): Modifier = layout { measurable, constraints ->
    val ex = extraHorizontal.roundToPx()
    val ey = extraVertical.roundToPx()
    val childConstraints = constraints.offset(horizontal = ex * 2, vertical = ey * 2)
    val placeable = measurable.measure(childConstraints)
    val layoutW = (placeable.width - ex * 2).coerceIn(constraints.minWidth, constraints.maxWidth)
    val layoutH = (placeable.height - ey * 2).coerceIn(constraints.minHeight, constraints.maxHeight)
    layout(layoutW, layoutH) {
        placeable.placeRelative(-ex, -ey)
    }
}

/** 统一即时淡墨点击修饰符（替代重开销 Modifier.composed 与慢扩散 ripple）。 */
@Composable
fun Modifier.nianjiClickable(
    enabled: Boolean = true,
    role: Role? = null,
    cornerRadius: Dp = 0.dp,
    pill: Boolean = false,
    expandHorizontal: Dp = 0.dp,
    expandVertical: Dp = 0.dp,
    onClick: () -> Unit,
): Modifier {
    val wash = NianjiTheme.colors.pressWash
    val interaction = remember { MutableInteractionSource() }
    val indication = remember(wash, cornerRadius, pill, expandHorizontal, expandVertical) {
        NianjiPressIndication(
            color = wash,
            cornerRadius = cornerRadius,
            pill = pill,
            expandHorizontal = expandHorizontal,
            expandVertical = expandVertical,
        )
    }
    return clickable(
        enabled = enabled,
        role = role,
        interactionSource = interaction,
        indication = indication,
        onClick = onClick,
    )
}

/** 宣纸平铺列表行点击态：文字零缩进，按压淡墨底色自动向左右外扩 10dp 带 10dp 圆角（对齐鸿蒙平铺行）。 */
@Composable
fun Modifier.nianjiFlatRowClickable(
    enabled: Boolean = true,
    role: Role? = Role.Button,
    expandHorizontal: Dp = 10.dp,
    expandVertical: Dp = 0.dp,
    onClick: () -> Unit,
): Modifier = nianjiClickable(
    enabled = enabled,
    role = role,
    cornerRadius = 10.dp,
    expandHorizontal = expandHorizontal,
    expandVertical = expandVertical,
    onClick = onClick,
)

/**
 * 行内轻文字入口点击态：
 * 对外保持文字自然行高不撑松间距，真实触控热区向上下各无声外扩 12dp（总计 ~44dp+）、左右各外扩 8dp，
 * 按压淡墨底色精准停在文字四周柔和呼吸圆角内，绝不贴字边、绝不缩进右缘。
 */
@Composable
fun Modifier.nianjiInlineActionClickable(
    enabled: Boolean = true,
    role: Role? = Role.Button,
    expandHorizontal: Dp = 8.dp,
    expandVertical: Dp = 6.dp,
    touchExtraVertical: Dp = 12.dp,
    onClick: () -> Unit,
): Modifier {
    val wash = NianjiTheme.colors.pressWash
    val interaction = remember { MutableInteractionSource() }
    val indication = remember(wash, expandHorizontal, expandVertical) {
        NianjiPressIndication(
            color = wash,
            cornerRadius = 10.dp,
            expandHorizontal = expandHorizontal,
            expandVertical = expandVertical,
        )
    }
    return this
        .compactTouchFrame(extraHorizontal = expandHorizontal, extraVertical = touchExtraVertical)
        .clickable(
            enabled = enabled,
            role = role,
            interactionSource = interaction,
            indication = null,
            onClick = onClick,
        )
        .padding(horizontal = expandHorizontal, vertical = touchExtraVertical)
        .indication(interaction, indication)
}
