package com.app.nianji.ui.today

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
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
import com.app.nianji.ui.components.nianjiInlineActionClickable
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme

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
    dragging: Boolean = false,
) {
    val colors = NianjiTheme.colors
    val stacked = stackedAt(NianjiTheme.fontScale)
    val reduced = NianjiTheme.reducedMotion
    val cardShape = RoundedCornerShape(NianjiDimens.RadiusCard)
    val interactive = !preview && !dragging

    val bgColor by animateColorAsState(
        targetValue = if (row.reached) colors.surfaceDone else colors.surface,
        animationSpec = tween(if (reduced) 0 else NianjiDimens.ROW_SETTLE_MS),
        label = "taskCardBg",
    )
    val minHeight = when {
        stacked -> NianjiDimens.MinTouch
        row.tallCard && row.cardKind != TodayCardKind.SEQUENTIAL -> NianjiDimens.TodayCardTallMinHeight
        else -> NianjiDimens.TodayCardMinHeight
    }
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
                if (!interactive) {
                    Modifier
                } else {
                    Modifier
                        .nianjiClickable(enabled = !busy, role = Role.Button, onClick = onOpen)
                        .semantics(mergeDescendants = true) {
                            contentDescription = row.accessibilityText
                            customActions = listOf(
                                CustomAccessibilityAction("编辑日课") { if (!busy) onEdit(); true },
                                CustomAccessibilityAction("调整顺序") { if (!busy) onOrder(); true },
                                CustomAccessibilityAction("归档日课") { if (!busy) onArchiveRequest(); true },
                            )
                        }
                },
            )
            .padding(
                start = 14.dp,
                end = 14.dp,
                top = if (row.cardKind == TodayCardKind.SEQUENTIAL) 11.dp else 12.dp,
                bottom = if (row.cardKind == TodayCardKind.SEQUENTIAL) 10.dp else 12.dp,
            ),
        verticalArrangement = Arrangement.Center,
    ) {
        if (!row.recorded && row.primaryAction == RowAction.RECORD_TARGET && !stacked) {
            UnrecordedCompactRow(
                row = row,
                animate = animate,
                busy = busy,
                preview = !interactive,
                onPrimary = onPrimary,
            )
        } else {
            CardTopRow(
                row = row,
                stacked = stacked,
                busy = busy,
                preview = !interactive,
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
            if (row.primaryAction == RowAction.RECORD_TARGET) {
                NianjiCompactOutlineButton(
                    label = row.primaryLabel!!,
                    enabled = !busy,
                    interactive = interactive,
                    softBorder = false,
                    minHeight = NianjiDimens.MinTouch,
                    onClick = onPrimary,
                    modifier = Modifier.fillMaxWidth(),
                )
            } else {
                PanelActionTrigger(
                    label = row.primaryLabel!!,
                    stacked = true,
                    enabled = !busy,
                    interactive = interactive,
                    onClick = onPrimary,
                )
            }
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
                    TaskCircles(
                        row = row,
                        animate = animate,
                        modifier = Modifier.padding(top = NianjiDimens.SpaceXs),
                    )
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
            modifier = Modifier.padding(top = if (stacked) 0.dp else 2.dp),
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
            verticalAlignment = Alignment.Top,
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
                    PanelActionTrigger(
                        label = row.primaryLabel!!,
                        stacked = false,
                        enabled = !busy,
                        interactive = !preview,
                        onClick = onPrimary,
                        modifier = Modifier.padding(top = 2.dp),
                    )
                }
            }
        }
    }
}

/** B2 语义分治：无边框墨绿文字+箭头用于打开面板（顺序通读/无目标日课），与一键直记描边胶囊清晰区分。 */
@Composable
private fun PanelActionTrigger(
    label: String,
    stacked: Boolean,
    enabled: Boolean,
    interactive: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NianjiTheme.colors
    val triggerMod = if (stacked) {
        modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = NianjiDimens.MinTouch)
            .clip(RoundedCornerShape(NianjiDimens.RadiusPill))
            .then(
                if (interactive) {
                    Modifier.nianjiClickable(
                        enabled = enabled,
                        role = Role.Button,
                        pill = true,
                        onClick = onClick,
                    )
                } else {
                    Modifier
                },
            )
            .padding(horizontal = NianjiDimens.SpaceS, vertical = NianjiDimens.SpaceXs)
    } else {
        modifier.then(
            if (interactive) {
                Modifier.nianjiInlineActionClickable(
                    enabled = enabled,
                    role = Role.Button,
                    expandHorizontal = 8.dp,
                    expandVertical = 6.dp,
                    onClick = onClick,
                )
            } else {
                Modifier
            },
        )
    }

    Row(
        modifier = triggerMod,
        horizontalArrangement = Arrangement.spacedBy(
            NianjiDimens.SpaceXs,
            if (stacked) Alignment.CenterHorizontally else Alignment.End,
        ),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = label,
            fontSize = NianjiDimens.FsNote,
            fontWeight = FontWeight.Medium,
            color = colors.ink,
            maxLines = 1,
        )
        NianjiIcon(glyph = NianjiIcons.Chevron, size = 15.dp, color = colors.ink)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SequentialFingerprint(row: TaskRowModel, stacked: Boolean) {
    val colors = NianjiTheme.colors
    if (!row.sequenceFinishedTag.isNullOrEmpty()) {
        if (stacked) {
            FlowRow(
                modifier = Modifier.fillMaxWidth().padding(top = NianjiDimens.SpaceXs),
                horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                if (!row.note.isNullOrEmpty()) {
                    Text(text = row.note!!, fontSize = NianjiDimens.FsNote, color = colors.muted)
                    Text(text = "·", fontSize = NianjiDimens.FsNote, color = colors.muted)
                }
                Text(
                    text = row.sequenceFinishedTag!!,
                    fontSize = NianjiDimens.FsNote,
                    fontWeight = FontWeight.Medium,
                    color = colors.ink,
                )
            }
        } else {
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
    val circles = row.circles ?: return
    val scaleNote = row.scaleNote
    val showScale = row.recorded && !row.reached && !scaleNote.isNullOrEmpty()
    val inlineScale = showScale &&
        row.subtaskNote.isNullOrEmpty() &&
        circles.overflowText == null &&
        circles.segments.size <= 1 &&
        (if (row.circleCount <= 5) scaleNote!!.length <= 16 else scaleNote!!.length <= 10)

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
private fun TaskCircles(
    row: TaskRowModel,
    animate: Boolean,
    modifier: Modifier = Modifier,
) {
    val circles = row.circles ?: return
    CountCirclesCanvas(
        circles = circles,
        modifier = modifier,
        reached = row.reached,
        animate = animate,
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
