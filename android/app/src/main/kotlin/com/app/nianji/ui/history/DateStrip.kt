package com.app.nianji.ui.history

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.app.nianji.domain.LocalDate
import com.app.nianji.presentation.CHROME_MAX_FONT_SCALE
import com.app.nianji.presentation.DayCell
import com.app.nianji.presentation.DayState
import com.app.nianji.presentation.StripRow
import com.app.nianji.presentation.WEEKDAY_NAMES
import com.app.nianji.presentation.dateStrip
import com.app.nianji.presentation.dayCellText
import com.app.nianji.presentation.maxNavigableDate
import com.app.nianji.presentation.weekRange
import com.app.nianji.ui.components.nianjiClickable
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlin.math.abs
import kotlin.math.min

/** 独立日期格：保留固定 5dp 圆点位高度，选日或记录变化时数字不跳动；纯灰绿单色不做打卡墙。 */
@Composable
private fun DateCellView(
    day: DayCell,
    hidden: Boolean,
    opacity: Float,
    enabled: Boolean,
    onSelect: (LocalDate) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NianjiTheme.colors
    val chromeRatio = min(CHROME_MAX_FONT_SCALE, NianjiTheme.fontScale) / NianjiTheme.fontScale
    val dayFontSize = NianjiDimens.FsValue * chromeRatio
    val textColor = when {
        day.selected -> colors.ink
        day.state != DayState.FUTURE -> colors.text
        else -> colors.placeholder
    }
    val shape = RoundedCornerShape(NianjiDimens.RadiusField)
    val clickable = !hidden && enabled && day.state != DayState.FUTURE
    val spoken = dayCellText(day)

    Column(
        modifier = modifier
            .alpha(opacity)
            .defaultMinSize(minHeight = NianjiDimens.MinTouch)
            .clip(shape)
            .then(
                if (day.selected) {
                    Modifier
                        .background(colors.inkSoft)
                        .border(BorderStroke(0.75.dp, colors.inkBorderBtn), shape)
                } else {
                    Modifier
                },
            )
            .then(
                if (hidden) {
                    Modifier
                        .focusProperties { canFocus = false }
                        .clearAndSetSemantics {}
                } else {
                    Modifier
                        .nianjiClickable(enabled = clickable, role = Role.Button) { onSelect(day.date) }
                        .semantics(mergeDescendants = true) { contentDescription = spoken }
                },
            )
            .padding(vertical = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs, Alignment.CenterVertically),
    ) {
        Text(
            text = day.day,
            fontSize = dayFontSize,
            fontWeight = if (day.selected) FontWeight.Medium else FontWeight.Normal,
            color = textColor,
            maxLines = 1,
        )
        Box(
            modifier = Modifier
                .size(5.dp)
                .clearAndSetSemantics {},
            contentAlignment = Alignment.Center,
        ) {
            if (day.state == DayState.RECORDED || day.state == DayState.FUTURE_RECORDED) {
                Box(
                    modifier = Modifier
                        .size(5.dp)
                        .clip(CircleShape)
                        .background(colors.ink),
                )
            }
        }
    }
}

@Composable
private fun StripWeekRow(
    row: StripRow,
    expanded: Boolean,
    openRatio: Float,
    enabled: Boolean,
    onSelect: (LocalDate) -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(modifier = modifier.fillMaxWidth()) {
        row.cells.forEach { cell ->
            if (cell != null) {
                val hidden = if (row.selected) expanded && !cell.inMonth else !expanded
                val opacity = if (row.selected) {
                    if (cell.inMonth) 1f else (1f - openRatio * 1.4f).coerceIn(0f, 1f)
                } else {
                    ((openRatio - 0.2f) / 0.8f).coerceIn(0f, 1f)
                }
                DateCellView(
                    day = cell.day,
                    hidden = hidden,
                    opacity = opacity,
                    enabled = enabled,
                    onSelect = onSelect,
                    modifier = Modifier.weight(1f),
                )
            } else {
                Spacer(modifier = Modifier.weight(1f))
            }
        }
    }
}

/**
 * 历史页七列平分日期条：选中周锚定展开为整月（上方贴底滑出、下方贴顶露出），
 * 支持外部连续 openRatio（0..1）驱动轻跟手拖拽与平滑展开，收起态支持水平轻滑切上下周。
 */
@Composable
fun DateStrip(
    selected: LocalDate,
    today: LocalDate,
    recordedDates: List<LocalDate>,
    expanded: Boolean,
    openRatio: Float,
    enabled: Boolean,
    onSelect: (LocalDate) -> Unit,
    onShift: (Int) -> Unit,
    onRowHeightChange: (rowHeight: Dp, extraRows: Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NianjiTheme.colors
    val density = LocalDensity.current
    val chromeRatio = min(CHROME_MAX_FONT_SCALE, NianjiTheme.fontScale) / NianjiTheme.fontScale
    val weekdaySize = NianjiDimens.FsNote * chromeRatio
    var measuredRowHeight by remember { mutableStateOf(56.dp) }

    val model = remember(selected, today, recordedDates) {
        if (selected.isNotEmpty() && today.isNotEmpty()) {
            dateStrip(selected, today, recordedDates)
        } else {
            null
        }
    }
    val nextEnabled = remember(selected, today, recordedDates) {
        selected.isNotEmpty() && today.isNotEmpty() &&
            weekRange(selected).from < weekRange(maxNavigableDate(today, recordedDates)).from
    }

    val latestExpanded by rememberUpdatedState(expanded)
    val latestEnabled by rememberUpdatedState(enabled)
    val latestNextEnabled by rememberUpdatedState(nextEnabled)
    val latestOnShift by rememberUpdatedState(onShift)
    val horizontalThresholdPx = with(density) { 40.dp.toPx() }

    Column(
        modifier = modifier
            .fillMaxWidth()
            .clipToBounds()
            .pointerInput(Unit) {
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false)
                    var totalX = 0f
                    var totalY = 0f
                    var decidedHorizontal = false
                    var aborted = false
                    while (!aborted) {
                        val event = awaitPointerEvent()
                        val change = event.changes.firstOrNull { it.id == down.id } ?: break
                        if (!change.pressed) break
                        val delta = change.positionChange()
                        totalX += delta.x
                        totalY += delta.y
                        if (!decidedHorizontal) {
                            if (abs(totalY) > viewConfiguration.touchSlop && abs(totalY) > abs(totalX)) {
                                aborted = true
                            } else if (!latestExpanded && abs(totalX) > viewConfiguration.touchSlop && abs(totalX) > abs(totalY)) {
                                decidedHorizontal = true
                                change.consume()
                            }
                        } else {
                            change.consume()
                        }
                    }
                    if (!aborted && decidedHorizontal && !latestExpanded && latestEnabled) {
                        if (totalX >= horizontalThresholdPx) latestOnShift(-1)
                        else if (totalX <= -horizontalThresholdPx && latestNextEnabled) latestOnShift(1)
                    }
                }
            },
    ) {
        val weekdays = model?.weekdays ?: WEEKDAY_NAMES
        Row(modifier = Modifier.fillMaxWidth()) {
            weekdays.forEach { name ->
                Text(
                    text = name,
                    fontSize = weekdaySize,
                    color = colors.muted,
                    textAlign = TextAlign.Center,
                    modifier = Modifier
                        .weight(1f)
                        .padding(vertical = 6.dp),
                )
            }
        }

        if (model != null) {
            val selectedIdx = model.rows.indexOfFirst { it.selected }.coerceAtLeast(0)
            val rowsAbove = model.rows.subList(0, selectedIdx)
            val selectedRow = model.rows[selectedIdx]
            val rowsBelow = if (selectedIdx + 1 < model.rows.size) {
                model.rows.subList(selectedIdx + 1, model.rows.size)
            } else {
                emptyList()
            }
            val safeRatio = openRatio.coerceIn(0f, 1f)
            val extraRows = (model.rows.size - 1).coerceAtLeast(1)

            if (rowsAbove.isNotEmpty()) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(measuredRowHeight * (rowsAbove.size * safeRatio))
                        .clipToBounds()
                        .focusProperties { canFocus = expanded }
                        .then(if (!expanded) Modifier.clearAndSetSemantics {} else Modifier),
                    contentAlignment = Alignment.BottomStart,
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(measuredRowHeight * rowsAbove.size),
                    ) {
                        rowsAbove.forEach { row ->
                            StripWeekRow(
                                row = row,
                                expanded = expanded,
                                openRatio = safeRatio,
                                enabled = enabled && expanded,
                                onSelect = onSelect,
                            )
                        }
                    }
                }
            }

            StripWeekRow(
                row = selectedRow,
                expanded = expanded,
                openRatio = safeRatio,
                enabled = enabled,
                onSelect = onSelect,
                modifier = Modifier.onSizeChanged { sz ->
                    val h = with(density) { sz.height.toDp() }
                    if (h > 0.dp && abs(h.value - measuredRowHeight.value) > 0.5f) {
                        measuredRowHeight = h
                        onRowHeightChange(h, extraRows)
                    } else if (h > 0.dp) {
                        onRowHeightChange(h, extraRows)
                    }
                },
            )

            if (rowsBelow.isNotEmpty()) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(measuredRowHeight * (rowsBelow.size * safeRatio))
                        .clipToBounds()
                        .focusProperties { canFocus = expanded }
                        .then(if (!expanded) Modifier.clearAndSetSemantics {} else Modifier),
                    contentAlignment = Alignment.TopStart,
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(measuredRowHeight * rowsBelow.size),
                    ) {
                        rowsBelow.forEach { row ->
                            StripWeekRow(
                                row = row,
                                expanded = expanded,
                                openRatio = safeRatio,
                                enabled = enabled && expanded,
                                onSelect = onSelect,
                            )
                        }
                    }
                }
            }
        } else {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                    .padding(vertical = 8.dp)
                    .alpha(0f)
                    .clearAndSetSemantics {}
                    .onSizeChanged { sz ->
                        val h = with(density) { sz.height.toDp() }
                        if (h > 0.dp) {
                            measuredRowHeight = h
                            onRowHeightChange(h, 4)
                        }
                    },
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs, Alignment.CenterVertically),
            ) {
                Text(text = "0", fontSize = NianjiDimens.FsValue * chromeRatio)
                Spacer(modifier = Modifier.size(5.dp))
            }
        }
    }
}
