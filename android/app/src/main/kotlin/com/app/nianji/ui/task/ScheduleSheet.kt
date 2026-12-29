package com.app.nianji.ui.task

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.app.nianji.domain.ScheduleKind
import com.app.nianji.domain.ScheduleSpec
import com.app.nianji.presentation.LUNAR_CUSTOM_THIRTY_NOTE
import com.app.nianji.presentation.SCHEDULE_OPTIONS
import com.app.nianji.presentation.WEEKDAY_LABELS
import com.app.nianji.presentation.buildDraftSchedule
import com.app.nianji.presentation.lunarDayLabel
import com.app.nianji.presentation.stackedAt
import com.app.nianji.presentation.toggleLunarDay
import com.app.nianji.presentation.toggleWeekday
import com.app.nianji.ui.components.AutoFitSingleLineText
import com.app.nianji.ui.components.NianjiCard
import com.app.nianji.ui.components.NianjiCardRule
import com.app.nianji.ui.components.NianjiIcon
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.components.NianjiPrimaryButton
import com.app.nianji.ui.components.SheetHeader
import com.app.nianji.ui.components.nianjiClickable
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.delay

private val WEEKDAY_NUMS = listOf(1, 2, 3, 4, 5, 6, 7)
private val LUNAR_ROWS = (1..30).chunked(5)

/** 重复周期半屏面板：宣纸底托 5 项润玉单选大卡，支持每周 7 格与农历 5x6 三十日格。 */
@Composable
fun ScheduleSheetContent(
    initial: ScheduleSpec,
    onConfirm: (ScheduleSpec) -> Unit,
    onCancel: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val reduced = NianjiTheme.reducedMotion
    val stacked = stackedAt(NianjiTheme.fontScale)
    val scrollState = rememberScrollState()

    var kind by remember(initial) { mutableStateOf(initial.kind) }
    var weekdays by remember(initial) {
        mutableStateOf(initial.weekdays?.takeIf { it.isNotEmpty() } ?: listOf(6, 7))
    }
    var lunarDays by remember(initial) {
        mutableStateOf(initial.lunarDays?.takeIf { it.isNotEmpty() } ?: listOf(1, 15))
    }

    LaunchedEffect(kind) {
        if (kind == ScheduleKind.LUNAR_CUSTOM) {
            if (!reduced) delay(NianjiDimens.EXPAND_MS.toLong() + 32L)
            if (scrollState.maxValue > 0) {
                if (reduced) scrollState.scrollTo(scrollState.maxValue)
                else scrollState.animateScrollTo(scrollState.maxValue)
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = NianjiDimens.SpaceS, bottom = NianjiDimens.SpaceM),
    ) {
        SheetHeader(
            title = "重复周期",
            onClose = onCancel,
            modifier = Modifier.padding(horizontal = NianjiDimens.Gutter),
        )

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .then(
                    if (stacked) Modifier.weight(1f, fill = false)
                    else Modifier.heightIn(max = 460.dp),
                )
                .verticalScroll(scrollState)
                .padding(horizontal = NianjiDimens.Gutter, vertical = NianjiDimens.SpaceXs),
        ) {
            NianjiCard {
                SCHEDULE_OPTIONS.forEachIndexed { index, option ->
                    if (index > 0) NianjiCardRule(insetHorizontal = NianjiDimens.SpaceM)
                    val selected = kind == option.kind
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                            .nianjiClickable(role = Role.RadioButton) { kind = option.kind }
                            .semantics(mergeDescendants = true) {
                                contentDescription = if (option.subtitle == null) option.title else "${option.title}，${option.subtitle}"
                            }
                            .padding(horizontal = NianjiDimens.SpaceM, vertical = 14.dp),
                        horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(
                            modifier = Modifier.weight(1f),
                            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                        ) {
                            Text(
                                text = option.title,
                                fontSize = NianjiDimens.FsValue,
                                fontWeight = if (selected) FontWeight.Medium else FontWeight.Normal,
                                color = if (selected) colors.ink else colors.text,
                            )
                            if (option.subtitle != null) {
                                Text(
                                    text = option.subtitle!!,
                                    fontSize = NianjiDimens.FsNote,
                                    color = colors.muted,
                                )
                            }
                        }
                        NianjiIcon(
                            glyph = NianjiIcons.Check,
                            size = 18.dp,
                            color = colors.ink,
                            modifier = Modifier.alpha(if (selected) 1f else 0f),
                        )
                    }

                    AnimatedVisibility(
                        visible = option.kind == ScheduleKind.WEEKLY && kind == ScheduleKind.WEEKLY,
                        enter = fadeIn(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)) +
                            expandVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
                        exit = fadeOut(tween(if (reduced) 0 else NianjiDimens.EXPAND_FADE_OUT_MS)) +
                            shrinkVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(
                                    start = NianjiDimens.SpaceM,
                                    end = NianjiDimens.SpaceM,
                                    top = NianjiDimens.SpaceS,
                                    bottom = NianjiDimens.SpaceM,
                                ),
                            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                        ) {
                            WEEKDAY_NUMS.forEach { day ->
                                val picked = day in weekdays
                                val label = WEEKDAY_LABELS[day - 1]
                                ScheduleCell(
                                    label = label,
                                    spoken = "周$label${if (picked) "，已选" else ""}",
                                    selected = picked,
                                    compact = false,
                                    onClick = { weekdays = toggleWeekday(weekdays, day) },
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }
                    }

                    AnimatedVisibility(
                        visible = option.kind == ScheduleKind.LUNAR_CUSTOM && kind == ScheduleKind.LUNAR_CUSTOM,
                        enter = fadeIn(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)) +
                            expandVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
                        exit = fadeOut(tween(if (reduced) 0 else NianjiDimens.EXPAND_FADE_OUT_MS)) +
                            shrinkVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(
                                    start = NianjiDimens.SpaceM,
                                    end = NianjiDimens.SpaceM,
                                    top = NianjiDimens.SpaceS,
                                    bottom = NianjiDimens.SpaceM,
                                ),
                            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                        ) {
                            LUNAR_ROWS.forEach { row ->
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                                ) {
                                    row.forEach { day ->
                                        val picked = day in lunarDays
                                        val label = lunarDayLabel(day)
                                        ScheduleCell(
                                            label = label,
                                            spoken = "农历$label${if (picked) "，已选" else ""}",
                                            selected = picked,
                                            compact = true,
                                            onClick = { lunarDays = toggleLunarDay(lunarDays, day) },
                                            modifier = Modifier.weight(1f),
                                        )
                                    }
                                }
                            }
                            if (30 in lunarDays) {
                                Text(
                                    text = LUNAR_CUSTOM_THIRTY_NOTE,
                                    fontSize = NianjiDimens.FsMeta,
                                    color = colors.muted,
                                    modifier = Modifier.padding(top = NianjiDimens.SpaceS),
                                )
                            }
                        }
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(NianjiDimens.SpaceM))
        NianjiPrimaryButton(
            label = "确定",
            onClick = { onConfirm(buildDraftSchedule(kind, weekdays, lunarDays)) },
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = NianjiDimens.Gutter),
        )
    }
}

@Composable
private fun ScheduleCell(
    label: String,
    spoken: String,
    selected: Boolean,
    compact: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NianjiTheme.colors
    val shape = RoundedCornerShape(NianjiDimens.RadiusField)
    Box(
        modifier = modifier
            .defaultMinSize(minHeight = NianjiDimens.MinTouch)
            .clip(shape)
            .background(if (selected) colors.inkSoft else Color.Transparent)
            .then(
                if (selected) Modifier.border(BorderStroke(1.dp, colors.inkBorderBtn), shape)
                else Modifier,
            )
            .nianjiClickable(role = Role.Checkbox, onClick = onClick)
            .semantics { contentDescription = spoken },
        contentAlignment = Alignment.Center,
    ) {
        AutoFitSingleLineText(
            text = label,
            maxFontSize = if (compact) NianjiDimens.FsNote else NianjiDimens.FsBody,
            minFontSize = NianjiDimens.FsMeta,
            fontWeight = if (selected) FontWeight.Medium else FontWeight.Normal,
            color = if (selected) colors.ink else colors.text,
            textAlign = TextAlign.Center,
        )
    }
}
