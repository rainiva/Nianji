package com.app.nianji.ui.history

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.layout
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.app.nianji.application.DayTask
import com.app.nianji.application.DayView
import com.app.nianji.domain.LocalDate
import com.app.nianji.presentation.CHROME_MAX_FONT_SCALE
import com.app.nianji.presentation.HistoryDayGroups
import com.app.nianji.presentation.LunarLines
import com.app.nianji.presentation.dayMainTitle
import com.app.nianji.presentation.daySubTitle
import com.app.nianji.presentation.dayTitleSegments
import com.app.nianji.presentation.freeSummaryLine
import com.app.nianji.presentation.freeSummaryRows
import com.app.nianji.presentation.historyLunarText
import com.app.nianji.presentation.stackedAt
import com.app.nianji.presentation.visibleRecordedRows
import com.app.nianji.ui.components.AutoFitSingleLineText
import com.app.nianji.ui.components.ExpandChevron
import com.app.nianji.ui.components.HeaderIconButton
import com.app.nianji.ui.components.NianjiCard
import com.app.nianji.ui.components.NianjiCardRule
import com.app.nianji.ui.components.NianjiIcon
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.components.nianjiClickable
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import com.app.nianji.ui.today.DailyNoteStrip
import com.app.nianji.ui.today.OffPlanGroup
import kotlin.math.min

/** 历史页顶栏：左大标题「历史」，右侧周/月步进箭头与整月舒卷月份胶囊。 */
@Composable
internal fun HistoryPageHead(
    monthTitle: String,
    expanded: Boolean,
    canStepPrev: Boolean,
    canToggleMonth: Boolean,
    canStepNext: Boolean,
    onPrev: () -> Unit,
    onToggleMonth: () -> Unit,
    onNext: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val chromeRatio = min(CHROME_MAX_FONT_SCALE, NianjiTheme.fontScale) / NianjiTheme.fontScale

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = NianjiDimens.TabGutter, end = 4.dp, top = 12.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        AutoFitSingleLineText(
            text = "历史",
            maxFontSize = NianjiDimens.FsTabTitle * chromeRatio,
            minFontSize = NianjiDimens.FsSection * chromeRatio,
            fontFamily = fonts.title,
            color = colors.text,
            modifier = Modifier.weight(1f),
        )
        HeaderIconButton(
            glyph = NianjiIcons.Back,
            contentDescription = if (expanded) "上一月" else "上一周",
            enabled = canStepPrev,
            onClick = onPrev,
        )
        Row(
            modifier = Modifier
                .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                .clip(RoundedCornerShape(NianjiDimens.RadiusPill))
                .nianjiClickable(enabled = canToggleMonth, role = Role.Button, onClick = onToggleMonth)
                .semantics(mergeDescendants = true) {
                    contentDescription = "$monthTitle，${if (expanded) "收起整月" else "展开整月"}"
                }
                .padding(horizontal = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            AutoFitSingleLineText(
                text = monthTitle,
                maxFontSize = NianjiDimens.FsBody * chromeRatio,
                minFontSize = NianjiDimens.FsNote * chromeRatio,
                color = colors.text,
            )
            ExpandChevron(expanded = expanded, color = colors.text, fixed = true)
        }
        HeaderIconButton(
            glyph = NianjiIcons.Chevron,
            contentDescription = if (expanded) "下一月" else "下一周",
            enabled = canStepNext,
            color = if (canStepNext) colors.text else colors.muted.copy(alpha = 0.45f),
            onClick = onNext,
        )
    }
}

/** 历史单日详情区块：日期双行抬头 + 农历入口 + 已记录润玉卡 + 未记录折叠区 + 计划外 + 自由选品 + 回向。 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun HistoryDayContent(
    view: DayView,
    today: LocalDate,
    dateLines: LunarLines?,
    tasks: List<DayTask>,
    groups: HistoryDayGroups,
    recExpanded: Boolean,
    unrecExpanded: Boolean,
    busy: Boolean,
    onToggleRecExpanded: () -> Unit,
    onToggleUnrecExpanded: () -> Unit,
    onOpenTask: (Int) -> Unit,
    onOpenTaskById: (String) -> Unit,
    onOpenFree: (String?) -> Unit,
    onOpenNote: () -> Unit,
    onOpenMemorials: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)
    val reduced = NianjiTheme.reducedMotion

    Column(modifier = Modifier.fillMaxWidth()) {
        FlowRow(
            modifier = Modifier.fillMaxWidth().padding(bottom = NianjiDimens.SpaceL),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
        ) {
            if (stacked) {
                FlowRow(
                    modifier = Modifier.align(Alignment.Bottom),
                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    dayTitleSegments(view.date, today).forEach { seg ->
                        Text(
                            text = seg,
                            fontFamily = fonts.title,
                            fontSize = NianjiDimens.FsDayTitle,
                            color = colors.text,
                        )
                    }
                }
            } else {
                Row(
                    modifier = Modifier.align(Alignment.Bottom),
                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                    verticalAlignment = Alignment.Bottom,
                ) {
                    Text(
                        text = dayMainTitle(view.date),
                        fontFamily = fonts.title,
                        fontSize = NianjiDimens.FsDayTitle,
                        color = colors.text,
                    )
                    Text(
                        text = daySubTitle(view.date, today),
                        fontSize = NianjiDimens.FsNote,
                        color = colors.muted,
                    )
                }
            }

            if (dateLines != null) {
                val lunarText = historyLunarText(dateLines)
                Row(
                    modifier = Modifier
                        .align(Alignment.Bottom)
                        .then(
                            if (stacked) {
                                Modifier
                            } else {
                                Modifier.layout { measurable, constraints ->
                                    val placeable = measurable.measure(constraints)
                                    val layoutH = 24.dp.roundToPx().coerceAtMost(placeable.height)
                                    layout(placeable.width, layoutH) {
                                        placeable.placeRelative(0, (layoutH - placeable.height) / 2)
                                    }
                                }
                            },
                        )
                        .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                        .clip(RoundedCornerShape(NianjiDimens.RadiusField))
                        .nianjiClickable(enabled = !busy, role = Role.Button, onClick = onOpenMemorials)
                        .semantics(mergeDescendants = true) {
                            contentDescription = "$lunarText，打开佛菩萨纪念日"
                        }
                        .padding(horizontal = 6.dp),
                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = lunarText,
                        fontSize = NianjiDimens.FsNote,
                        fontWeight = FontWeight.Medium,
                        color = colors.ink,
                    )
                    NianjiIcon(glyph = NianjiIcons.Chevron, size = 14.dp, color = colors.ink, fixed = true)
                }
            }
        }

        if (tasks.isEmpty()) {
            Text(
                text = "这一天还没有日课",
                fontSize = NianjiDimens.FsBody,
                color = colors.muted,
                modifier = Modifier.padding(bottom = NianjiDimens.SpaceM),
            )
        } else if (groups.recordedCount > 0) {
            val summarySpoken = when {
                groups.allReached -> "已记录 ${groups.recordedCount} 项，全部达标"
                groups.reachedCount > 0 -> "已记录 ${groups.recordedCount} 项，达标 ${groups.reachedCount} 项"
                else -> "已记录 ${groups.recordedCount} 项"
            }
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = NianjiDimens.SpaceS)
                    .semantics(mergeDescendants = true) { contentDescription = summarySpoken },
                horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(text = "已记录", fontSize = NianjiDimens.FsNote, color = colors.muted)
                Text(
                    text = groups.recordedCount.toString(),
                    fontSize = NianjiDimens.FsNote,
                    fontWeight = FontWeight.Medium,
                    color = colors.text,
                )
                if (groups.allReached) {
                    Text(text = "·", fontSize = NianjiDimens.FsNote, color = colors.muted)
                    Text(
                        text = "全部达标",
                        fontSize = NianjiDimens.FsNote,
                        fontWeight = FontWeight.Medium,
                        color = colors.goldText,
                    )
                } else if (groups.reachedCount > 0) {
                    Text(text = "·", fontSize = NianjiDimens.FsNote, color = colors.muted)
                    Text(text = "达标", fontSize = NianjiDimens.FsNote, color = colors.muted)
                    Text(
                        text = groups.reachedCount.toString(),
                        fontSize = NianjiDimens.FsNote,
                        fontWeight = FontWeight.Medium,
                        color = colors.goldText,
                    )
                }
            }

            NianjiCard(
                modifier = Modifier.padding(bottom = if (groups.unrecorded.isNotEmpty()) NianjiDimens.SpaceS else NianjiDimens.SpaceL),
            ) {
                visibleRecordedRows(groups.recorded, recExpanded).forEachIndexed { index, row ->
                    HistoryRowItem(
                        row = row,
                        showTopDivider = index > 0,
                        enabled = !busy,
                        onOpen = { onOpenTask(row.taskIndex) },
                    )
                }
                if (groups.collapsible) {
                    NianjiCardRule(insetHorizontal = 0.dp)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                            .nianjiClickable(role = Role.Button, onClick = onToggleRecExpanded)
                            .semantics(mergeDescendants = true) {
                                contentDescription = if (recExpanded) "收起已记录日课" else "展开其余 ${groups.hiddenCount} 项已记录日课"
                            },
                        horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs, Alignment.CenterHorizontally),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = if (recExpanded) "收起" else "展开其余 ${groups.hiddenCount} 项",
                            fontSize = NianjiDimens.FsNote,
                            fontWeight = FontWeight.Medium,
                            color = colors.ink,
                        )
                        ExpandChevron(expanded = recExpanded, color = colors.ink)
                    }
                }
            }
        } else {
            Text(
                text = if (view.date == today) "今天还没有日课记录" else "这一天还没有日课记录，可直接在下方补记",
                fontSize = NianjiDimens.FsNote,
                color = colors.muted,
                modifier = Modifier.padding(bottom = NianjiDimens.SpaceS),
            )
        }

        if (groups.unrecorded.isNotEmpty()) {
            Column(modifier = Modifier.fillMaxWidth().padding(bottom = NianjiDimens.SpaceL)) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                        .clip(RoundedCornerShape(NianjiDimens.RadiusField))
                        .nianjiClickable(role = Role.Button, onClick = onToggleUnrecExpanded)
                        .semantics(mergeDescendants = true) {
                            contentDescription = "未记录 ${groups.unrecorded.size} 项，${if (unrecExpanded) "已展开" else "已收起"}"
                        },
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(text = "未记录 ${groups.unrecorded.size}", fontSize = NianjiDimens.FsNote, color = colors.muted)
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = if (unrecExpanded) "收起" else "展开",
                            fontSize = NianjiDimens.FsNote,
                            color = colors.muted,
                        )
                        ExpandChevron(expanded = unrecExpanded, color = colors.muted)
                    }
                }
                AnimatedVisibility(
                    visible = unrecExpanded,
                    enter = fadeIn(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)) +
                        expandVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
                    exit = fadeOut(tween(if (reduced) 0 else NianjiDimens.EXPAND_FADE_OUT_MS)) +
                        shrinkVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
                ) {
                    Column(modifier = Modifier.fillMaxWidth()) {
                        groups.unrecorded.forEach { row ->
                            HistoryRowItem(
                                row = row,
                                showTopDivider = false,
                                enabled = !busy,
                                onOpen = { onOpenTask(row.taskIndex) },
                            )
                        }
                    }
                }
            }
        }

        if (groups.offPlan.isNotEmpty()) {
            OffPlanGroup(
                tasks = tasks.filter { it.actual == null && !it.planned },
                allowResume = false,
                busy = busy,
                onOpenTask = onOpenTaskById,
                onResumeTask = {},
                modifier = Modifier.padding(bottom = NianjiDimens.SpaceL),
            )
        }

        if (view.freeDays.isNotEmpty() || view.date <= today) {
            HistoryFreeSection(
                view = view,
                today = today,
                busy = busy,
                stacked = stacked,
                onOpenFree = onOpenFree,
            )
        }

        if (view.note != null) {
            DailyNoteStrip(
                content = view.note!!,
                busy = busy,
                onOpen = onOpenNote,
                modifier = Modifier.padding(bottom = NianjiDimens.SpaceM),
            )
        } else if (view.date <= today) {
            FlowRow(
                modifier = Modifier.fillMaxWidth().padding(bottom = NianjiDimens.SpaceM),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
            ) {
                Text(
                    text = "回向与备注",
                    fontSize = NianjiDimens.FsNote,
                    color = colors.muted,
                    modifier = Modifier.align(Alignment.CenterVertically),
                )
                Row(
                    modifier = Modifier
                        .align(Alignment.CenterVertically)
                        .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                        .clip(RoundedCornerShape(NianjiDimens.RadiusPill))
                        .nianjiClickable(enabled = !busy, role = Role.Button, onClick = onOpenNote)
                        .semantics(mergeDescendants = true) { contentDescription = "添加回向与备注" }
                        .padding(horizontal = NianjiDimens.SpaceS),
                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    NianjiIcon(glyph = NianjiIcons.Plus, size = 14.dp, color = colors.ink, fixed = true)
                    Text(
                        text = "添加",
                        fontSize = NianjiDimens.FsNote,
                        fontWeight = FontWeight.Medium,
                        color = colors.ink,
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun HistoryFreeSection(
    view: DayView,
    today: LocalDate,
    busy: Boolean,
    stacked: Boolean,
    onOpenFree: (String?) -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts

    Column(
        modifier = Modifier.fillMaxWidth().padding(bottom = NianjiDimens.SpaceL),
        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
    ) {
        FlowRow(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
        ) {
            Text(
                text = if (view.freeDays.isNotEmpty()) "自由选品 ${view.freeDays.size}" else "自由选品",
                fontSize = NianjiDimens.FsNote,
                color = colors.muted,
                modifier = Modifier.align(Alignment.CenterVertically),
            )
            if (view.date <= today) {
                val freeActionLabel = if (view.date == today) "记录" else "补记"
                Row(
                    modifier = Modifier
                        .align(Alignment.CenterVertically)
                        .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                        .clip(RoundedCornerShape(NianjiDimens.RadiusPill))
                        .nianjiClickable(enabled = !busy, role = Role.Button) { onOpenFree(null) }
                        .semantics(mergeDescendants = true) {
                            contentDescription = "${freeActionLabel}自由选品"
                        }
                        .padding(horizontal = NianjiDimens.SpaceS),
                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    NianjiIcon(glyph = NianjiIcons.Plus, size = 14.dp, color = colors.ink, fixed = true)
                    Text(
                        text = freeActionLabel,
                        fontSize = NianjiDimens.FsNote,
                        fontWeight = FontWeight.Medium,
                        color = colors.ink,
                    )
                }
            }
        }

        if (view.freeDays.isNotEmpty()) {
            NianjiCard {
                view.freeDays.forEachIndexed { index, line ->
                    if (index > 0) NianjiCardRule(insetHorizontal = NianjiDimens.SpaceS)
                    val summary = freeSummaryRows(line)
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                            .nianjiClickable(enabled = !busy, role = Role.Button) { onOpenFree(line.scriptureId) }
                            .semantics(mergeDescendants = true) { contentDescription = freeSummaryLine(line) }
                            .padding(horizontal = 14.dp, vertical = 12.dp),
                        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                    ) {
                        if (stacked) {
                            Text(
                                text = summary.scriptureTitle,
                                fontFamily = fonts.name,
                                fontSize = NianjiDimens.FsName,
                                color = colors.text,
                                maxLines = 3,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Row(
                                horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = summary.countText,
                                    fontSize = NianjiDimens.FsBody,
                                    fontWeight = FontWeight.Medium,
                                    color = colors.text,
                                )
                                NianjiIcon(glyph = NianjiIcons.Chevron, size = 16.dp, color = colors.muted, fixed = true)
                            }
                        } else {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                                verticalAlignment = Alignment.Top,
                            ) {
                                Text(
                                    text = summary.scriptureTitle,
                                    fontFamily = fonts.name,
                                    fontSize = NianjiDimens.FsName,
                                    color = colors.text,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f),
                                )
                                Row(
                                    modifier = Modifier.padding(top = 2.dp),
                                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        text = summary.countText,
                                        fontSize = NianjiDimens.FsBody,
                                        fontWeight = FontWeight.Medium,
                                        color = colors.text,
                                    )
                                    NianjiIcon(glyph = NianjiIcons.Chevron, size = 16.dp, color = colors.muted, fixed = true)
                                }
                            }
                        }
                        if (summary.detail.isNotEmpty()) {
                            Text(
                                text = summary.detail,
                                fontSize = NianjiDimens.FsNote,
                                color = colors.muted,
                                maxLines = if (stacked) Int.MAX_VALUE else 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }
            }
        }
    }
}
