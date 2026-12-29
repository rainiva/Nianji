package com.app.nianji.ui.today

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.horizontalDrag
import androidx.compose.foundation.indication
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import com.app.nianji.presentation.TaskRowModel
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.components.NianjiIcon
import com.app.nianji.ui.components.NianjiIconGlyph
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.components.NianjiPressIndication
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.roundToInt

private val SWIPE_ACTION_WIDTH_COMPACT = 116.dp
private val SWIPE_ACTION_WIDTH_STACKED = 148.dp

/**
 * 今日页带左滑双圆钮（编辑 / 归档）的日课轻卡：
 * 未展开时仅响应明确向左的水平拖拽，绝不抢占列表竖滚；拖拽排序中禁用水平滑开。
 */
@Composable
fun SwipeableTaskRowCard(
    row: TaskRowModel,
    animate: Boolean,
    busy: Boolean,
    revealed: Boolean,
    onRevealChange: (Boolean) -> Unit,
    onPrimary: () -> Unit,
    onOpen: () -> Unit,
    onEdit: () -> Unit,
    onOrder: () -> Unit,
    onArchiveRequest: () -> Unit,
    modifier: Modifier = Modifier,
    dragging: Boolean = false,
) {
    val colors = NianjiTheme.colors
    val reduced = NianjiTheme.reducedMotion
    val stacked = stackedAt(NianjiTheme.fontScale)
    val density = LocalDensity.current
    val swipeWidth = if (stacked) SWIPE_ACTION_WIDTH_STACKED else SWIPE_ACTION_WIDTH_COMPACT
    val circleSize = if (stacked) 44.dp else 40.dp
    val colWidth = if (stacked) 64.dp else NianjiDimens.MinTouch
    val maxOffsetPx = with(density) { swipeWidth.toPx() }
    val offsetX = remember(row.taskId) { Animatable(0f) }
    val scope = rememberCoroutineScope()

    val latestRevealed by rememberUpdatedState(revealed)
    val latestReduced by rememberUpdatedState(reduced)
    val latestOnRevealChange by rememberUpdatedState(onRevealChange)
    val latestMaxOffsetPx by rememberUpdatedState(maxOffsetPx)

    LaunchedEffect(revealed, maxOffsetPx, dragging, busy) {
        val target = if (revealed && !dragging && !busy) -maxOffsetPx else 0f
        if (reduced || dragging) offsetX.snapTo(target)
        else offsetX.animateTo(target, tween(180, easing = FastOutSlowInEasing))
    }

    val actionsVisible = offsetX.value < -1f && !dragging && !busy

    Box(modifier = modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .align(Alignment.CenterEnd)
                .width(swipeWidth)
                .padding(start = 12.dp)
                .then(if (!actionsVisible) Modifier.clearAndSetSemantics {} else Modifier),
            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS, Alignment.End),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            SwipeCircleAction(
                label = "编辑",
                description = "编辑 ${row.name}",
                glyph = NianjiIcons.Edit,
                circleSize = circleSize,
                colWidth = colWidth,
                bgColor = colors.inkSoft,
                borderColor = colors.inkBorderSoft,
                iconColor = colors.ink,
                labelColor = colors.ink,
                labelWeight = FontWeight.Medium,
                enabled = actionsVisible && !busy,
                onClick = {
                    onRevealChange(false)
                    onEdit()
                },
            )
            SwipeCircleAction(
                label = "归档",
                description = "归档 ${row.name}",
                glyph = NianjiIcons.Archive,
                circleSize = circleSize,
                colWidth = colWidth,
                bgColor = colors.surface,
                borderColor = colors.cardBorder,
                iconColor = colors.muted,
                labelColor = colors.muted,
                labelWeight = FontWeight.Normal,
                enabled = actionsVisible && !busy,
                onClick = {
                    onRevealChange(false)
                    onArchiveRequest()
                },
            )
        }

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .offset { IntOffset(offsetX.value.roundToInt(), 0) }
                .pointerInput(row.taskId, busy, dragging) {
                    if (busy || dragging) return@pointerInput
                    val slop = viewConfiguration.touchSlop
                    awaitEachGesture {
                        val down = awaitFirstDown(requireUnconsumed = false)
                        var totalX = 0f
                        var totalY = 0f
                        var horizontalLocked = false
                        var aborted = false
                        while (!horizontalLocked && !aborted) {
                            val event = awaitPointerEvent()
                            val change = event.changes.firstOrNull { it.id == down.id } ?: break
                            if (!change.pressed) {
                                aborted = true
                                break
                            }
                            val delta = change.positionChange()
                            totalX += delta.x
                            totalY += delta.y
                            if (abs(totalY) > slop && abs(totalY) > abs(totalX)) {
                                aborted = true
                            } else if (abs(totalX) > slop) {
                                if (!latestRevealed && totalX > 0f) {
                                    aborted = true
                                } else {
                                    horizontalLocked = true
                                    change.consume()
                                }
                            }
                        }
                        if (!horizontalLocked) return@awaitEachGesture
                        var dragOffset = offsetX.value
                        var completed = false
                        try {
                            completed = horizontalDrag(down.id) { change ->
                                val dx = change.positionChange().x
                                if (dx != 0f) {
                                    change.consume()
                                    dragOffset = (dragOffset + dx).coerceIn(-latestMaxOffsetPx, 0f)
                                    val snap = dragOffset
                                    scope.launch { offsetX.snapTo(snap) }
                                }
                            }
                        } finally {
                            val shouldReveal = if (completed) {
                                dragOffset < -latestMaxOffsetPx * 0.4f
                            } else {
                                false
                            }
                            latestOnRevealChange(shouldReveal)
                            scope.launch {
                                val target = if (shouldReveal) -latestMaxOffsetPx else 0f
                                if (latestReduced) offsetX.snapTo(target)
                                else offsetX.animateTo(target, tween(180, easing = FastOutSlowInEasing))
                            }
                        }
                    }
                },
        ) {
            TaskRowCard(
                row = row,
                animate = animate,
                busy = busy,
                dragging = dragging,
                onPrimary = {
                    if (revealed) onRevealChange(false) else onPrimary()
                },
                onOpen = {
                    if (revealed) onRevealChange(false) else onOpen()
                },
                onEdit = onEdit,
                onOrder = onOrder,
                onArchiveRequest = onArchiveRequest,
            )
        }
    }
}

@Composable
private fun SwipeCircleAction(
    label: String,
    description: String,
    glyph: NianjiIconGlyph,
    circleSize: Dp,
    colWidth: Dp,
    bgColor: Color,
    borderColor: Color,
    iconColor: Color,
    labelColor: Color,
    labelWeight: FontWeight,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    Column(
        modifier = Modifier
            .width(colWidth)
            .defaultMinSize(minHeight = 64.dp)
            .clickable(
                interactionSource = interactionSource,
                indication = null,
                enabled = enabled,
                role = Role.Button,
                onClick = onClick,
            )
            .semantics(mergeDescendants = true) { contentDescription = description },
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs, Alignment.CenterVertically),
    ) {
        Box(
            modifier = Modifier
                .size(circleSize)
                .clip(CircleShape)
                .background(bgColor)
                .border(BorderStroke(1.dp, borderColor), CircleShape)
                .indication(interactionSource, NianjiPressIndication(color = colors.pressWash, pill = true)),
            contentAlignment = Alignment.Center,
        ) {
            NianjiIcon(glyph = glyph, size = 17.dp, color = iconColor)
        }
        Text(
            text = label,
            fontSize = NianjiDimens.FsMeta,
            fontWeight = labelWeight,
            color = labelColor,
            maxLines = 1,
            modifier = Modifier.clearAndSetSemantics {},
        )
    }
}
