package com.app.nianji.ui.today

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.horizontalDrag
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import com.app.nianji.presentation.RowAction
import com.app.nianji.presentation.TaskRowModel
import com.app.nianji.presentation.TodayCardKind
import com.app.nianji.presentation.ValueTone
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.components.CountCirclesCanvas
import com.app.nianji.ui.components.NianjiCompactOutlineButton
import com.app.nianji.ui.components.NianjiIcon
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.components.nianjiClickable
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.roundToInt

private val SWIPE_ACTION_WIDTH = 108.dp

/**
 * 今日页带左滑双圆钮（编辑 / 归档）的日课轻卡：
 * 未展开时仅响应明确向左的水平拖拽，绝不抢占列表竖滚；未展开时底层圆钮不进入点击与读屏树。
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
) {
    val colors = NianjiTheme.colors
    val reduced = NianjiTheme.reducedMotion
    val density = LocalDensity.current
    val maxOffsetPx = with(density) { SWIPE_ACTION_WIDTH.toPx() }
    val offsetX = remember(row.taskId) { Animatable(0f) }
    val scope = rememberCoroutineScope()

    val latestRevealed by rememberUpdatedState(revealed)
    val latestReduced by rememberUpdatedState(reduced)
    val latestOnRevealChange by rememberUpdatedState(onRevealChange)
    val latestMaxOffsetPx by rememberUpdatedState(maxOffsetPx)

    LaunchedEffect(revealed) {
        val target = if (revealed) -maxOffsetPx else 0f
        if (reduced) offsetX.snapTo(target)
        else offsetX.animateTo(target, tween(180, easing = FastOutSlowInEasing))
    }

    val actionsVisible = offsetX.value < -1f

    Box(modifier = modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .align(Alignment.CenterEnd)
                .width(SWIPE_ACTION_WIDTH)
                .padding(start = NianjiDimens.SpaceS)
                .then(if (!actionsVisible) Modifier.clearAndSetSemantics {} else Modifier),
            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS, Alignment.End),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .size(NianjiDimens.MinTouch)
                    .clip(CircleShape)
                    .background(colors.surface)
                    .border(BorderStroke(0.75.dp, colors.cardBorder), CircleShape)
                    .nianjiClickable(enabled = actionsVisible && !busy, role = Role.Button) {
                        onRevealChange(false)
                        onEdit()
                    }
                    .semantics { contentDescription = "编辑 ${row.name}" },
                contentAlignment = Alignment.Center,
            ) {
                NianjiIcon(glyph = NianjiIcons.Edit, size = 20.dp, color = colors.text)
            }
            Box(
                modifier = Modifier
                    .size(NianjiDimens.MinTouch)
                    .clip(CircleShape)
                    .background(colors.surface)
                    .border(BorderStroke(0.75.dp, colors.cardBorder), CircleShape)
                    .nianjiClickable(enabled = actionsVisible && !busy, role = Role.Button) {
                        onRevealChange(false)
                        onArchiveRequest()
                    }
                    .semantics { contentDescription = "归档 ${row.name}" },
                contentAlignment = Alignment.Center,
            ) {
                NianjiIcon(glyph = NianjiIcons.Archive, size = 20.dp, color = colors.muted)
            }
        }

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .offset { IntOffset(offsetX.value.roundToInt(), 0) }
                .pointerInput(row.taskId, busy) {
                    if (busy) return@pointerInput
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
                        val completed = horizontalDrag(down.id) { change ->
                            val dx = change.positionChange().x
                            if (dx != 0f) {
                                change.consume()
                                dragOffset = (dragOffset + dx).coerceIn(-latestMaxOffsetPx, 0f)
                                val snap = dragOffset
                                scope.launch { offsetX.snapTo(snap) }
                            }
                        }
                        val shouldReveal = if (completed) {
                            dragOffset < -latestMaxOffsetPx * 0.4f
                        } else {
                            latestRevealed
                        }
                        latestOnRevealChange(shouldReveal)
                        scope.launch {
                            val target = if (shouldReveal) -latestMaxOffsetPx else 0f
                            if (latestReduced) offsetX.snapTo(target)
                            else offsetX.animateTo(target, tween(180, easing = FastOutSlowInEasing))
                        }
                    }
                },
        ) {
            TaskRowCard(
                row = row,
                animate = animate,
                busy = busy,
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

/**
 * 今日页日课卡片（严格对齐鸿蒙 TaskRow.ets 三类独立形态，零重复注脚）：
 * 普通计数：名称 + 记数圈 + 子项分项/换算轻注（未记录与已达标收净换算注脚）；
 * 顺序通读：名称 + 续读或完成品目 + 3dp 经卷推进轨与紧凑部次；
 * 固定品：名称 + 经与品出处 + 可选记数圈。
 */
@Composable
fun TaskRowCard(
    row: TaskRowModel,
    animate: Boolean,
    busy: Boolean,
    onPrimary: () -> Unit,
    onOpen: () -> Unit,
    onEdit: () -> Unit,
    onOrder: () -> Unit,
    onArchiveRequest: () -> Unit,
    modifier: Modifier = Modifier,
    preview: Boolean = false,
) {
    val colors = NianjiTheme.colors
    val stacked = stackedAt(NianjiTheme.fontScale)
    val reduced = NianjiTheme.reducedMotion
    val cardShape = RoundedCornerShape(NianjiDimens.RadiusCard)

    val bgColor by animateColorAsState(
        targetValue = if (row.reached) colors.surfaceDone else colors.surface,
        animationSpec = tween(if (reduced) 0 else NianjiDimens.ROW_SETTLE_MS),
        label = "taskCardBg",
    )
    val minHeight = if (row.tallCard) NianjiDimens.TodayCardTallMinHeight else NianjiDimens.TodayCardMinHeight
    val trackRatio by animateFloatAsState(
        targetValue = row.sequenceProgressRatio.coerceIn(0f, 1f),
        animationSpec = tween(
            durationMillis = if (reduced || !animate) 0 else NianjiDimens.SEQUENCE_TRACK_MS,
            delayMillis = if (reduced || !animate) 0 else NianjiDimens.SEQUENCE_TRACK_DELAY_MS,
            easing = FastOutSlowInEasing,
        ),
        label = "sequenceTrackRatio",
    )

    Column(
        modifier = modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = minHeight)
            .clip(cardShape)
            .background(bgColor)
            .border(BorderStroke(0.75.dp, colors.cardBorder), shape = cardShape)
            .then(
                if (preview) {
                    Modifier
                } else {
                    Modifier
                        .nianjiClickable(enabled = !busy, role = Role.Button, onClick = onOpen)
                        .semantics(mergeDescendants = true) {
                            contentDescription = row.accessibilityText
                            customActions = listOf(
                                CustomAccessibilityAction("编辑日课") { onEdit(); true },
                                CustomAccessibilityAction("调整顺序") { onOrder(); true },
                                CustomAccessibilityAction("归档日课") { onArchiveRequest(); true },
                            )
                        }
                },
            )
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.Center,
    ) {
        if (!row.recorded && row.primaryAction == RowAction.RECORD_TARGET && !stacked) {
            UnrecordedCompactRow(
                row = row,
                animate = animate,
                busy = busy,
                preview = preview,
                onPrimary = onPrimary,
            )
        } else {
            CardTopRow(
                row = row,
                stacked = stacked,
                busy = busy,
                preview = preview,
                onPrimary = onPrimary,
            )
            when (row.cardKind) {
                TodayCardKind.SEQUENTIAL -> SequentialFingerprint(row = row, stacked = stacked)
                TodayCardKind.FIXED -> FixedFingerprint(row = row, animate = animate, stacked = stacked)
                TodayCardKind.COUNT -> CountFingerprint(row = row, animate = animate, stacked = stacked)
            }
        }

        if (row.cardKind == TodayCardKind.SEQUENTIAL) {
            SequenceTrackBar(row = row, trackRatio = trackRatio, stacked = stacked)
        }

        if (!row.recorded && stacked && row.primaryLabel != null) {
            Spacer(modifier = Modifier.height(NianjiDimens.SpaceS))
            NianjiCompactOutlineButton(
                label = row.primaryLabel!!,
                enabled = !busy,
                interactive = !preview,
                softBorder = row.primaryAction != RowAction.RECORD_TARGET,
                minHeight = NianjiDimens.TodayButtonHeight,
                onClick = onPrimary,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@Composable
private fun UnrecordedCompactRow(
    row: TaskRowModel,
    animate: Boolean,
    busy: Boolean,
    preview: Boolean,
    onPrimary: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
        ) {
            Text(
                text = row.name,
                fontFamily = fonts.name,
                fontSize = NianjiDimens.FsName,
                color = colors.text,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            if (row.cardKind == TodayCardKind.FIXED) {
                if (!row.fixedSource.isNullOrEmpty()) {
                    Text(
                        text = row.fixedSource!!,
                        fontSize = NianjiDimens.FsNote,
                        color = colors.muted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                if (row.circles != null && row.circleCount >= 2) {
                    TaskCircles(row = row, animate = animate)
                }
            } else if (row.circles != null) {
                TaskCircles(row = row, animate = animate)
            }
        }
        if (row.primaryLabel != null) {
            NianjiCompactOutlineButton(
                label = row.primaryLabel!!,
                enabled = !busy,
                interactive = !preview,
                softBorder = false,
                minHeight = NianjiDimens.TodayButtonHeight,
                minWidth = NianjiDimens.TodayButtonMinWidth,
                onClick = onPrimary,
            )
        }
    }
}

@Composable
private fun CardTopRow(
    row: TaskRowModel,
    stacked: Boolean,
    busy: Boolean,
    preview: Boolean,
    onPrimary: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val titleColor = if (row.reached) colors.muted else colors.text

    val valueBlock: @Composable () -> Unit = {
        Row(
            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = row.valueText,
                fontSize = NianjiDimens.FsBody,
                fontWeight = FontWeight.Medium,
                color = if (row.reached) colors.muted else colors.text,
                maxLines = 1,
            )
            if (!row.valueSuffix.isNullOrEmpty()) {
                Text(
                    text = row.valueSuffix!!,
                    fontSize = NianjiDimens.FsNote,
                    color = if (row.valueTone == ValueTone.GOLD) colors.goldText else colors.muted,
                    maxLines = 1,
                )
            }
            NianjiIcon(glyph = NianjiIcons.Chevron, size = 15.dp, color = colors.muted)
        }
    }

    if (stacked) {
        Column(verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs)) {
            Text(
                text = row.name,
                fontFamily = fonts.name,
                fontSize = NianjiDimens.FsName,
                color = titleColor,
                maxLines = 3,
                overflow = TextOverflow.Ellipsis,
            )
            if (row.recorded) valueBlock()
        }
    } else {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = row.name,
                fontFamily = fonts.name,
                fontSize = NianjiDimens.FsName,
                color = titleColor,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            when {
                row.recorded -> valueBlock()
                row.primaryAction == RowAction.OPEN_PANEL && row.primaryLabel != null -> {
                    NianjiCompactOutlineButton(
                        label = row.primaryLabel!!,
                        enabled = !busy,
                        interactive = !preview,
                        softBorder = true,
                        minHeight = NianjiDimens.TodayButtonHeight,
                        minWidth = NianjiDimens.TodayButtonMinWidth,
                        onClick = onPrimary,
                    )
                }
            }
        }
    }
}

@Composable
private fun SequentialFingerprint(row: TaskRowModel, stacked: Boolean) {
    val colors = NianjiTheme.colors
    if (!row.sequenceFinishedTag.isNullOrEmpty()) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(top = NianjiDimens.SpaceXs),
            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (!row.note.isNullOrEmpty()) {
                Text(
                    text = row.note!!,
                    fontSize = NianjiDimens.FsNote,
                    color = colors.muted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                Text(text = "·", fontSize = NianjiDimens.FsNote, color = colors.muted)
            }
            Text(
                text = row.sequenceFinishedTag!!,
                fontSize = NianjiDimens.FsNote,
                fontWeight = FontWeight.Medium,
                color = colors.ink,
                maxLines = 1,
            )
        }
    } else if (!row.note.isNullOrEmpty()) {
        Text(
            text = row.note!!,
            fontSize = NianjiDimens.FsNote,
            color = colors.muted,
            maxLines = if (stacked) 2 else 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.fillMaxWidth().padding(top = NianjiDimens.SpaceXs),
        )
    }
}

@Composable
private fun FixedFingerprint(row: TaskRowModel, animate: Boolean, stacked: Boolean) {
    val colors = NianjiTheme.colors
    if (!row.fixedSource.isNullOrEmpty()) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(top = NianjiDimens.SpaceXs),
            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = row.fixedSource!!,
                fontSize = NianjiDimens.FsNote,
                color = colors.muted,
                maxLines = if (stacked) 2 else 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            if (row.inlineCircles && row.circles != null && !stacked) {
                TaskCircles(row = row, animate = animate)
            }
        }
    }
    if (row.circles != null && row.circleCount >= 2 && (!row.inlineCircles || stacked)) {
        Spacer(modifier = Modifier.height(NianjiDimens.SpaceS))
        TaskCircles(row = row, animate = animate)
    }
}

@Composable
private fun CountFingerprint(row: TaskRowModel, animate: Boolean, stacked: Boolean) {
    val colors = NianjiTheme.colors
    if (row.circles == null) return
    val showScale = row.recorded && !row.reached && !row.scaleNote.isNullOrEmpty()
    val inlineScale = row.circleCount <= 10

    if (!row.subtaskNote.isNullOrEmpty()) {
        Spacer(modifier = Modifier.height(NianjiDimens.SpaceS))
        TaskCircles(row = row, animate = animate)
        if (stacked) {
            Text(
                text = row.subtaskNote!!,
                fontSize = NianjiDimens.FsNote,
                color = colors.muted,
                modifier = Modifier.padding(top = NianjiDimens.SpaceXs),
            )
            if (showScale) {
                Text(
                    text = row.scaleNote!!,
                    fontSize = NianjiDimens.FsMeta,
                    color = colors.muted,
                    modifier = Modifier.padding(top = NianjiDimens.SpaceXs),
                )
            }
        } else {
            Row(
                modifier = Modifier.fillMaxWidth().padding(top = NianjiDimens.SpaceXs),
                horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = row.subtaskNote!!,
                    fontSize = NianjiDimens.FsNote,
                    color = colors.muted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                if (showScale) {
                    Text(text = row.scaleNote!!, fontSize = NianjiDimens.FsMeta, color = colors.muted, maxLines = 1)
                }
            }
        }
    } else if (!stacked && showScale && inlineScale) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(top = NianjiDimens.SpaceS),
            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(modifier = Modifier.weight(1f)) {
                TaskCircles(row = row, animate = animate)
            }
            Text(text = row.scaleNote!!, fontSize = NianjiDimens.FsMeta, color = colors.muted, maxLines = 1)
        }
    } else {
        Spacer(modifier = Modifier.height(NianjiDimens.SpaceS))
        TaskCircles(row = row, animate = animate)
        if (showScale) {
            Text(
                text = row.scaleNote!!,
                fontSize = NianjiDimens.FsMeta,
                color = colors.muted,
                modifier = Modifier.padding(top = NianjiDimens.SpaceXs),
            )
        }
    }
}

@Composable
private fun TaskCircles(row: TaskRowModel, animate: Boolean) {
    val circles = row.circles ?: return
    val small = row.circleCount > 10
    CountCirclesCanvas(
        circles = circles,
        reached = row.reached,
        animate = animate,
        circleSize = if (small) NianjiDimens.CircleSmall else NianjiDimens.Circle,
        circleGap = if (small) NianjiDimens.CircleSmallColumnGap else NianjiDimens.CircleGap,
    )
}

@Composable
private fun SequenceTrackBar(row: TaskRowModel, trackRatio: Float, stacked: Boolean) {
    val colors = NianjiTheme.colors
    val trackLine: @Composable (Modifier) -> Unit = { mod ->
        Box(
            modifier = mod
                .height(3.dp)
                .clip(RoundedCornerShape(NianjiDimens.RadiusPill))
                .background(colors.trackBg)
                .clearAndSetSemantics {},
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(trackRatio)
                    .fillMaxHeight()
                    .clip(RoundedCornerShape(NianjiDimens.RadiusPill))
                    .background(if (row.reached) colors.inkFill else colors.ink),
            )
        }
    }

    if (stacked) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(top = NianjiDimens.SpaceS),
            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
        ) {
            if (!row.sequenceProgressText.isNullOrEmpty()) {
                Text(text = row.sequenceProgressText!!, fontSize = NianjiDimens.FsMeta, color = colors.muted)
            }
            trackLine(Modifier.fillMaxWidth())
        }
    } else {
        Row(
            modifier = Modifier.fillMaxWidth().padding(top = NianjiDimens.SpaceS),
            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            trackLine(Modifier.weight(1f))
            if (!row.sequenceProgressText.isNullOrEmpty()) {
                Text(
                    text = row.sequenceProgressText!!,
                    fontSize = NianjiDimens.FsMeta,
                    color = colors.muted,
                    maxLines = 1,
                    textAlign = TextAlign.End,
                    modifier = Modifier.widthIn(min = NianjiDimens.TodayButtonMinWidth),
                )
            }
        }
    }
}
