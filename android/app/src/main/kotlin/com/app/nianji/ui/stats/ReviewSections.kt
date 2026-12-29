package com.app.nianji.ui.stats

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.indication
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.RangeNoteItem
import com.app.nianji.domain.RangeTaskItem
import com.app.nianji.presentation.CUSTOM_PRESETS
import com.app.nianji.presentation.CustomPreset
import com.app.nianji.presentation.CustomPresetOption
import com.app.nianji.presentation.ReviewTab
import com.app.nianji.presentation.matchingCustomPreset
import com.app.nianji.presentation.monthDay
import com.app.nianji.presentation.periodHeading
import com.app.nianji.presentation.rangeTaskRowText
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.components.AutoFitSingleLineText
import com.app.nianji.ui.components.ExpandChevron
import com.app.nianji.ui.components.HeaderIconButton
import com.app.nianji.ui.components.NianjiCardRule
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.components.NianjiPressIndication
import com.app.nianji.ui.components.compactTouchFrame
import com.app.nianji.ui.components.nianjiClickable
import com.app.nianji.ui.components.nianjiFlatRowClickable
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme

/** 回顾页周期选择器：月度/年度步进器，或自定义快捷刻度与起止日期入口。 */
@Composable
internal fun ReviewPeriodSelector(
    tab: ReviewTab,
    year: Int,
    month: Int,
    today: LocalDate,
    customFrom: LocalDate,
    customTo: LocalDate,
    viewRangePrefix: String?,
    canStepNext: Boolean,
    onStep: (Int) -> Unit,
    onSelectPreset: (CustomPreset) -> Unit,
    onPickFrom: () -> Unit,
    onPickTo: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)
    val fieldShape = RoundedCornerShape(NianjiDimens.RadiusField)

    if (tab == ReviewTab.CUSTOM) {
        val matched = if (today.isEmpty()) null else matchingCustomPreset(customFrom, customTo, today)
        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceM),
        ) {
            if (stacked) {
                val rows: List<List<CustomPresetOption>> = listOf(
                    CUSTOM_PRESETS.subList(0, 2),
                    CUSTOM_PRESETS.subList(2, 4),
                )
                Column(verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS)) {
                    rows.forEach { row ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                        ) {
                            row.forEach { opt ->
                                ReviewPresetChip(
                                    label = opt.label,
                                    selected = matched == opt.preset,
                                    onSelect = { onSelectPreset(opt.preset) },
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }
                    }
                }
            } else {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                ) {
                    CUSTOM_PRESETS.forEach { opt ->
                        ReviewPresetChip(
                            label = opt.label,
                            selected = matched == opt.preset,
                            onSelect = { onSelectPreset(opt.preset) },
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }

            if (stacked) {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    ReviewDateFieldBox(
                        dateText = customFrom,
                        label = "开始日期",
                        shape = fieldShape,
                        onClick = onPickFrom,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Text(text = "至", fontSize = NianjiDimens.FsNote, color = colors.muted)
                    ReviewDateFieldBox(
                        dateText = customTo,
                        label = "结束日期",
                        shape = fieldShape,
                        onClick = onPickTo,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            } else {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    ReviewDateFieldBox(
                        dateText = customFrom,
                        label = "开始日期",
                        shape = fieldShape,
                        onClick = onPickFrom,
                        modifier = Modifier.weight(1f),
                    )
                    Text(text = "至", fontSize = NianjiDimens.FsNote, color = colors.muted)
                    ReviewDateFieldBox(
                        dateText = customTo,
                        label = "结束日期",
                        shape = fieldShape,
                        onClick = onPickTo,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    } else {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            HeaderIconButton(
                glyph = NianjiIcons.ChevronLeft,
                contentDescription = if (tab == ReviewTab.MONTH) "上一个月" else "上一年",
                iconSize = 20.dp,
                onClick = { onStep(-1) },
            )
            Column(
                modifier = Modifier.weight(1f),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
            ) {
                Text(
                    text = periodHeading(tab, year, month),
                    fontFamily = fonts.title,
                    fontSize = NianjiDimens.FsDayTitle,
                    color = colors.text,
                    maxLines = 1,
                )
                if (viewRangePrefix != null) {
                    Text(text = viewRangePrefix, fontSize = NianjiDimens.FsMeta, color = colors.muted, maxLines = 1)
                }
            }
            HeaderIconButton(
                glyph = NianjiIcons.Chevron,
                contentDescription = if (tab == ReviewTab.MONTH) "下一个月" else "下一年",
                enabled = canStepNext,
                iconSize = 20.dp,
                color = if (canStepNext) colors.text else colors.muted.copy(alpha = 0.35f),
                onClick = { onStep(1) },
            )
        }
    }
}

/** 回顾页自定义快捷刻度胶囊：窄屏 4 枚同排与大字号 2×2 等宽饱满平铺。 */
@Composable
private fun ReviewPresetChip(
    label: String,
    selected: Boolean,
    onSelect: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NianjiTheme.colors
    val stacked = stackedAt(NianjiTheme.fontScale)
    val shape = RoundedCornerShape(NianjiDimens.RadiusPill)
    val interaction = remember { MutableInteractionSource() }
    val chipIndication = remember(colors.pressWash) {
        NianjiPressIndication(color = colors.pressWash, pill = true)
    }
    val visualHeight = if (stacked) NianjiDimens.MinTouch else 32.dp
    val touchExtraV = if (stacked) 0.dp else 6.dp

    Box(
        modifier = modifier
            .fillMaxWidth()
            .compactTouchFrame(extraVertical = touchExtraV)
            .selectable(
                selected = selected,
                role = Role.RadioButton,
                interactionSource = interaction,
                indication = null,
                onClick = onSelect,
            )
            .padding(vertical = touchExtraV),
        contentAlignment = Alignment.Center,
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = visualHeight)
                .clip(shape)
                .background(if (selected) colors.inkSoft else Color.Transparent)
                .border(
                    BorderStroke(
                        width = if (selected) 1.dp else 0.5.dp,
                        color = if (selected) colors.ink else colors.control,
                    ),
                    shape = shape,
                )
                .indication(interaction, chipIndication)
                .padding(horizontal = 8.dp, vertical = if (stacked) 8.dp else 0.dp),
            contentAlignment = Alignment.Center,
        ) {
            AutoFitSingleLineText(
                text = label,
                maxFontSize = NianjiDimens.FsNote,
                minFontSize = NianjiDimens.FsMeta,
                fontWeight = if (selected) FontWeight.Medium else FontWeight.Normal,
                color = if (selected) colors.ink else colors.text,
            )
        }
    }
}

@Composable
private fun ReviewDateFieldBox(
    dateText: LocalDate,
    label: String,
    shape: RoundedCornerShape,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NianjiTheme.colors
    Box(
        modifier = modifier
            .defaultMinSize(minHeight = NianjiDimens.MinTouch)
            .clip(shape)
            .background(colors.surface)
            .border(BorderStroke(0.75.dp, colors.cardBorder), shape)
            .nianjiClickable(role = Role.Button, onClick = onClick)
            .semantics(mergeDescendants = true) { contentDescription = "$label $dateText" }
            .padding(horizontal = NianjiDimens.SpaceS),
        contentAlignment = Alignment.Center,
    ) {
        AutoFitSingleLineText(
            text = dateText,
            maxFontSize = NianjiDimens.FsBody,
            minFontSize = NianjiDimens.FsNote,
            color = colors.text,
        )
    }
}

/** 回顾页润玉卡内单条日课汇总行（无右箭头，大字号自动上下堆叠）。 */
@Composable
internal fun ReviewTaskRowView(
    item: RangeTaskItem,
    showRule: Boolean,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)
    val rowText = rangeTaskRowText(item)
    val mainColor = if (item.archived) colors.muted else colors.text

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .semantics(mergeDescendants = true) {
                contentDescription = "${item.name}，${rowText.value}，${rowText.note}"
            },
    ) {
        if (showRule) NianjiCardRule(insetHorizontal = NianjiDimens.SpaceM)
        if (stacked) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = NianjiDimens.SpaceM, vertical = 14.dp),
                verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
            ) {
                Text(text = item.name, fontFamily = fonts.name, fontSize = NianjiDimens.FsName, color = mainColor, maxLines = 3)
                Text(text = rowText.value, fontSize = NianjiDimens.FsValue, fontWeight = FontWeight.Medium, color = mainColor)
                Text(text = rowText.note, fontSize = NianjiDimens.FsNote, color = colors.muted)
            }
        } else {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                    .padding(horizontal = NianjiDimens.SpaceM, vertical = 14.dp),
                horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                ) {
                    Text(
                        text = item.name,
                        fontFamily = fonts.name,
                        fontSize = NianjiDimens.FsName,
                        color = mainColor,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = rowText.note,
                        fontSize = NianjiDimens.FsNote,
                        color = colors.muted,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Text(
                    text = rowText.value,
                    fontSize = NianjiDimens.FsValue,
                    fontWeight = FontWeight.Medium,
                    color = mainColor,
                    maxLines = 1,
                )
            }
        }
    }
}

/** 回顾页底部的可折叠「当期回向与备注」区块。 */
@Composable
internal fun ReviewNotesSection(
    notes: List<RangeNoteItem>,
    expanded: Boolean,
    onToggle: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val stacked = stackedAt(NianjiTheme.fontScale)
    val reduced = NianjiTheme.reducedMotion

    val bodyTopGap = if (stacked) NianjiDimens.SpaceS else NianjiDimens.SpaceM
    Column(modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = if (stacked) NianjiDimens.MinTouch else 36.dp)
                .nianjiFlatRowClickable(role = Role.Button, onClick = onToggle)
                .semantics(mergeDescendants = true) {
                    contentDescription = "当期回向与备注，共 ${notes.size} 条，${if (expanded) "已展开" else "已收起"}"
                }
                .padding(vertical = NianjiDimens.SpaceXs),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = "当期回向与备注（${notes.size}）",
                fontSize = NianjiDimens.FsNote,
                color = colors.muted,
            )
            ExpandChevron(expanded = expanded, color = colors.muted)
        }

        AnimatedVisibility(
            visible = expanded,
            enter = fadeIn(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)) +
                expandVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
            exit = fadeOut(tween(if (reduced) 0 else NianjiDimens.EXPAND_FADE_OUT_MS)) +
                shrinkVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = bodyTopGap),
                verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceM),
            ) {
                notes.forEach { note ->
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .semantics(mergeDescendants = true) {
                                contentDescription = "${monthDay(note.date)}，${note.content}"
                            },
                        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                    ) {
                        Text(text = monthDay(note.date), fontSize = NianjiDimens.FsMeta, color = colors.muted)
                        Row(
                            modifier = Modifier.fillMaxWidth().height(IntrinsicSize.Min),
                            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                        ) {
                            Box(
                                modifier = Modifier
                                    .width(2.dp)
                                    .fillMaxHeight()
                                    .background(colors.rule),
                            )
                            Text(
                                text = note.content,
                                fontSize = NianjiDimens.FsBody,
                                color = colors.text,
                                lineHeight = (NianjiDimens.FsBody.value * 1.55f).sp,
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                }
            }
        }
    }
}
