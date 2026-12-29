package com.app.nianji.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.snapping.SnapPosition
import androidx.compose.foundation.gestures.snapping.rememberSnapFlingBehavior
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.addDays
import com.app.nianji.domain.daysBetween
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlin.math.abs
import kotlinx.coroutines.launch

private const val UTC_EPOCH_DATE: LocalDate = "1970-01-01"
private const val MILLIS_PER_DAY: Long = 86_400_000L
private const val WHEEL_VISIBLE_ROWS: Int = 5

internal fun localDateToUtcMidnightMillis(date: LocalDate): Long =
    daysBetween(UTC_EPOCH_DATE, date).toLong() * MILLIS_PER_DAY

internal fun utcMidnightMillisToLocalDate(millis: Long): LocalDate =
    addDays(UTC_EPOCH_DATE, Math.floorDiv(millis, MILLIS_PER_DAY).toInt())

internal fun normalizeDateRange(minDate: LocalDate, maxDate: LocalDate): Pair<LocalDate, LocalDate> =
    if (minDate <= maxDate) minDate to maxDate else maxDate to maxDate

internal fun daysInCalendarMonth(year: Int, month: Int): Int = when (month) {
    1, 3, 5, 7, 8, 10, 12 -> 31
    4, 6, 9, 11 -> 30
    2 -> if (year % 4 == 0 && (year % 100 != 0 || year % 400 == 0)) 29 else 28
    else -> 30
}

private fun parseYmd(date: LocalDate): Triple<Int, Int, Int> = Triple(
    date.substring(0, 4).toInt(),
    date.substring(5, 7).toInt(),
    date.substring(8, 10).toInt(),
)

private fun formatYmd(year: Int, month: Int, day: Int): LocalDate =
    "${year.toString().padStart(4, '0')}-${month.toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}"

internal fun validMonthsForYear(year: Int, minDate: LocalDate, maxDate: LocalDate): List<Int> {
    val (minY, minM, _) = parseYmd(minDate)
    val (maxY, maxM, _) = parseYmd(maxDate)
    val start = if (year == minY) minM else 1
    val end = if (year == maxY) maxM else 12
    return (start..end.coerceAtLeast(start)).toList()
}

internal fun validDaysForYearMonth(year: Int, month: Int, minDate: LocalDate, maxDate: LocalDate): List<Int> {
    val (minY, minM, minD) = parseYmd(minDate)
    val (maxY, maxM, maxD) = parseYmd(maxDate)
    val maxMonthDay = daysInCalendarMonth(year, month)
    val start = if (year == minY && month == minM) minD else 1
    val end = if (year == maxY && month == maxM) minOf(maxD, maxMonthDay) else maxMonthDay
    return (start..end.coerceAtLeast(start)).toList()
}

internal fun clampWheelDate(
    year: Int,
    month: Int,
    day: Int,
    minDate: LocalDate,
    maxDate: LocalDate,
): Triple<Int, Int, Int> {
    val (safeMin, safeMax) = normalizeDateRange(minDate, maxDate)
    val (minY, _, _) = parseYmd(safeMin)
    val (maxY, _, _) = parseYmd(safeMax)
    val y = year.coerceIn(minY, maxY)
    val months = validMonthsForYear(y, safeMin, safeMax)
    val m = month.coerceIn(months.first(), months.last())
    val days = validDaysForYearMonth(y, m, safeMin, safeMax)
    val d = day.coerceIn(days.first(), days.last())
    return Triple(y, m, d)
}

/** 宣纸润玉三列磁吸滚轮日期选择器（对齐鸿蒙 showDatePickerDialog），自动限制闭区间并处理闰年大小月。 */
@Composable
fun NianjiDatePickerDialog(
    initialDate: LocalDate,
    minDate: LocalDate,
    maxDate: LocalDate,
    onDismiss: () -> Unit,
    onConfirm: (LocalDate) -> Unit,
) {
    val colors = NianjiTheme.colors
    val stacked = stackedAt(NianjiTheme.fontScale)
    val (safeMin, safeMax) = remember(minDate, maxDate) { normalizeDateRange(minDate, maxDate) }
    val clampedInitial = remember(initialDate, safeMin, safeMax) {
        val (iy, im, id) = parseYmd(initialDate)
        clampWheelDate(iy, im, id, safeMin, safeMax)
    }

    var selectedYear by remember(clampedInitial, safeMin, safeMax) { mutableIntStateOf(clampedInitial.first) }
    var selectedMonth by remember(clampedInitial, safeMin, safeMax) { mutableIntStateOf(clampedInitial.second) }
    var selectedDay by remember(clampedInitial, safeMin, safeMax) { mutableIntStateOf(clampedInitial.third) }

    val (minY, _, _) = remember(safeMin) { parseYmd(safeMin) }
    val (maxY, _, _) = remember(safeMax) { parseYmd(safeMax) }
    val years = remember(minY, maxY) { (minY..maxY).toList() }
    val months = remember(selectedYear, safeMin, safeMax) { validMonthsForYear(selectedYear, safeMin, safeMax) }
    val days = remember(selectedYear, selectedMonth, safeMin, safeMax) {
        validDaysForYearMonth(selectedYear, selectedMonth, safeMin, safeMax)
    }

    val itemHeight = if (stacked) 48.dp else 44.dp
    val wheelHeight = itemHeight * WHEEL_VISIBLE_ROWS

    NianjiModalSheet(
        onDismissRequest = onDismiss,
        containerColor = colors.surface,
        showDragHandle = false,
    ) {
        val smoothDismiss = LocalNianjiSheetDismiss.current
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = 12.dp, bottom = 20.dp),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = NianjiDimens.SpaceM, vertical = 4.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    modifier = Modifier
                        .defaultMinSize(minWidth = NianjiDimens.MinTouch, minHeight = NianjiDimens.MinTouch)
                        .clip(RoundedCornerShape(NianjiDimens.RadiusPill))
                        .nianjiClickable(role = Role.Button) {
                            if (smoothDismiss != null) smoothDismiss(onDismiss) else onDismiss()
                        }
                        .padding(horizontal = 12.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = "取消",
                        fontSize = NianjiDimens.FsBody,
                        color = colors.muted,
                    )
                }

                AutoFitSingleLineText(
                    text = "${selectedYear}年${selectedMonth}月${selectedDay}日",
                    maxFontSize = NianjiDimens.FsBody,
                    minFontSize = NianjiDimens.FsMeta,
                    fontWeight = FontWeight.Medium,
                    color = colors.text,
                    textAlign = TextAlign.Center,
                    modifier = Modifier
                        .weight(1f)
                        .padding(horizontal = 4.dp),
                )

                Box(
                    modifier = Modifier
                        .defaultMinSize(minWidth = NianjiDimens.MinTouch, minHeight = NianjiDimens.MinTouch)
                        .clip(RoundedCornerShape(NianjiDimens.RadiusPill))
                        .nianjiClickable(role = Role.Button) {
                            val (cy, cm, cd) = clampWheelDate(selectedYear, selectedMonth, selectedDay, safeMin, safeMax)
                            val picked = formatYmd(cy, cm, cd)
                            if (smoothDismiss != null) {
                                smoothDismiss { onConfirm(picked) }
                            } else {
                                onConfirm(picked)
                            }
                        }
                        .padding(horizontal = 12.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = "确定",
                        fontSize = NianjiDimens.FsBody,
                        fontWeight = FontWeight.Medium,
                        color = colors.ink,
                    )
                }
            }

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = NianjiDimens.Gutter, vertical = 8.dp)
                    .height(wheelHeight),
                contentAlignment = Alignment.Center,
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(itemHeight)
                        .clip(RoundedCornerShape(NianjiDimens.RadiusField))
                        .background(colors.inkSoft),
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    DateWheelColumn(
                        items = years,
                        selectedValue = selectedYear,
                        itemHeight = itemHeight,
                        formatItem = { "${it}年" },
                        onSelected = { nextYear ->
                            val (cy, cm, cd) = clampWheelDate(nextYear, selectedMonth, selectedDay, safeMin, safeMax)
                            selectedYear = cy
                            selectedMonth = cm
                            selectedDay = cd
                        },
                        modifier = Modifier.weight(1.2f),
                    )
                    DateWheelColumn(
                        items = months,
                        selectedValue = selectedMonth,
                        itemHeight = itemHeight,
                        formatItem = { "${it}月" },
                        onSelected = { nextMonth ->
                            val (cy, cm, cd) = clampWheelDate(selectedYear, nextMonth, selectedDay, safeMin, safeMax)
                            selectedYear = cy
                            selectedMonth = cm
                            selectedDay = cd
                        },
                        modifier = Modifier.weight(1f),
                    )
                    DateWheelColumn(
                        items = days,
                        selectedValue = selectedDay,
                        itemHeight = itemHeight,
                        formatItem = { "${it}日" },
                        onSelected = { nextDay ->
                            val (cy, cm, cd) = clampWheelDate(selectedYear, selectedMonth, nextDay, safeMin, safeMax)
                            selectedYear = cy
                            selectedMonth = cm
                            selectedDay = cd
                        },
                        modifier = Modifier.weight(1f),
                    )
                }

                Box(
                    modifier = Modifier
                        .align(Alignment.TopCenter)
                        .fillMaxWidth()
                        .height(itemHeight * 1.4f)
                        .background(
                            Brush.verticalGradient(
                                colors = listOf(colors.surface, colors.surface.copy(alpha = 0f)),
                            ),
                        ),
                )
                Box(
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .fillMaxWidth()
                        .height(itemHeight * 1.4f)
                        .background(
                            Brush.verticalGradient(
                                colors = listOf(colors.surface.copy(alpha = 0f), colors.surface),
                            ),
                        ),
                )
            }
        }
    }
}

private fun centerItemIndex(listState: LazyListState, itemCount: Int): Int {
    if (itemCount <= 0) return 0
    val info = listState.layoutInfo
    val visible = info.visibleItemsInfo
    if (visible.isEmpty()) return listState.firstVisibleItemIndex.coerceIn(0, itemCount - 1)
    val viewportCenter = (info.viewportStartOffset + info.viewportEndOffset) / 2
    var bestIndex = visible[0].index
    var bestDist = Int.MAX_VALUE
    for (item in visible) {
        val itemCenter = item.offset + item.size / 2
        val dist = abs(itemCenter - viewportCenter)
        if (dist < bestDist) {
            bestDist = dist
            bestIndex = item.index
        }
    }
    return bestIndex.coerceIn(0, itemCount - 1)
}

@Composable
private fun DateWheelColumn(
    items: List<Int>,
    selectedValue: Int,
    itemHeight: Dp,
    formatItem: (Int) -> String,
    onSelected: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NianjiTheme.colors
    val reduced = NianjiTheme.reducedMotion
    val scope = rememberCoroutineScope()
    val latestOnSelected by rememberUpdatedState(onSelected)
    val latestItems by rememberUpdatedState(items)
    val latestSelectedValue by rememberUpdatedState(selectedValue)

    val initialIndex = remember { items.indexOf(selectedValue).coerceAtLeast(0) }
    val listState = rememberLazyListState(initialFirstVisibleItemIndex = initialIndex)
    val snapFling = rememberSnapFlingBehavior(lazyListState = listState, snapPosition = SnapPosition.Center)
    var programmaticTarget by remember { mutableStateOf<Int?>(null) }

    val centerIndex by remember(items.size) {
        derivedStateOf { centerItemIndex(listState, items.size) }
    }

    LaunchedEffect(centerIndex, listState.isScrollInProgress) {
        if (programmaticTarget != null) return@LaunchedEffect
        val cur = latestItems.getOrNull(centerIndex) ?: return@LaunchedEffect
        if (listState.isScrollInProgress && cur != latestSelectedValue) {
            latestOnSelected(cur)
        }
    }

    LaunchedEffect(listState.isScrollInProgress) {
        if (!listState.isScrollInProgress) {
            val target = programmaticTarget
            if (target != null) {
                programmaticTarget = null
                if (target != latestSelectedValue) {
                    latestOnSelected(target)
                }
            } else {
                val settled = centerItemIndex(listState, latestItems.size)
                val cur = latestItems.getOrNull(settled)
                if (cur != null && cur != latestSelectedValue) {
                    latestOnSelected(cur)
                }
            }
        }
    }

    LaunchedEffect(items, selectedValue) {
        if (programmaticTarget != null) return@LaunchedEffect
        val target = items.indexOf(selectedValue)
        if (target >= 0 && !listState.isScrollInProgress) {
            val currentCenter = centerItemIndex(listState, items.size)
            if (currentCenter != target || listState.firstVisibleItemScrollOffset != 0) {
                listState.scrollToItem(target, 0)
            }
        }
    }

    LazyColumn(
        state = listState,
        flingBehavior = snapFling,
        contentPadding = PaddingValues(vertical = itemHeight * 2),
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = modifier.height(itemHeight * WHEEL_VISIBLE_ROWS),
    ) {
        itemsIndexed(
            items = items,
            key = { _, value -> value },
        ) { index, value ->
            val distance = abs(index - centerIndex)
            val isCenter = distance == 0
            val label = formatItem(value)
            val interaction = remember { MutableInteractionSource() }
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(itemHeight)
                    .clickable(
                        interactionSource = interaction,
                        indication = null,
                        role = Role.Button,
                    ) {
                        programmaticTarget = value
                        scope.launch {
                            try {
                                if (reduced) listState.scrollToItem(index, 0)
                                else listState.animateScrollToItem(index, 0)
                                if (programmaticTarget == value && value != latestSelectedValue) {
                                    latestOnSelected(value)
                                }
                            } finally {
                                if (programmaticTarget == value) {
                                    programmaticTarget = null
                                }
                            }
                        }
                    }
                    .semantics {
                        contentDescription = label
                        selected = isCenter
                    }
                    .graphicsLayer {
                        val scale = when (distance) {
                            0 -> 1f
                            1 -> 0.92f
                            else -> 0.86f
                        }
                        scaleX = scale
                        scaleY = scale
                        alpha = when (distance) {
                            0 -> 1f
                            1 -> 0.62f
                            else -> 0.34f
                        }
                    },
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = label,
                    fontSize = if (isCenter) NianjiDimens.FsValue else NianjiDimens.FsBody,
                    fontWeight = if (isCenter) FontWeight.Medium else FontWeight.Normal,
                    color = if (isCenter) colors.text else colors.muted,
                    textAlign = TextAlign.Center,
                    maxLines = 1,
                )
            }
        }
    }
}
