package com.app.nianji.ui.stats

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.app.nianji.presentation.ArchivedLine
import com.app.nianji.presentation.ChapterRow
import com.app.nianji.presentation.ChapterTable
import com.app.nianji.presentation.TaskSection
import com.app.nianji.presentation.grouped
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.components.AutoFitSingleLineText
import com.app.nianji.ui.components.NianjiCard
import com.app.nianji.ui.components.nianjiInlineActionClickable
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlin.math.max

/** 各品次数明细表：默认“品名 + N 次”两列精简，点“展开详情”查看顺序/固定/自由/合计四列（大字号段式折行）。 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun StatsChapterTable(
    table: ChapterTable,
    showTitle: Boolean = true,
    modifier: Modifier = Modifier,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)
    val reduced = NianjiTheme.reducedMotion
    var showSources by remember(table.scriptureId) { mutableStateOf(false) }

    Column(modifier = modifier.fillMaxWidth().padding(top = NianjiDimens.SpaceL)) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(bottom = if (showSources) 0.dp else NianjiDimens.SpaceXs),
            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (showTitle) {
                Text(
                    text = table.sectionHeading,
                    fontFamily = fonts.title,
                    fontSize = NianjiDimens.FsName,
                    color = colors.text,
                    modifier = Modifier.weight(1f),
                )
            } else {
                Text(
                    text = "按品统计",
                    fontSize = NianjiDimens.FsNote,
                    color = colors.muted,
                    modifier = Modifier.weight(1f),
                )
            }
            Box(
                modifier = Modifier
                    .nianjiInlineActionClickable(
                        role = Role.Button,
                        expandHorizontal = 8.dp,
                        expandVertical = 6.dp,
                    ) { showSources = !showSources },
                contentAlignment = Alignment.CenterEnd,
            ) {
                Text(
                    text = if (showSources) "收起详情" else "展开详情",
                    fontSize = NianjiDimens.FsNote,
                    color = colors.ink,
                    maxLines = 1,
                )
            }
        }

        AnimatedVisibility(
            visible = showSources,
            enter = fadeIn(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)) +
                expandVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
            exit = fadeOut(tween(if (reduced) 0 else NianjiDimens.EXPAND_FADE_OUT_MS)) +
                shrinkVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                Text(
                    text = table.note,
                    fontSize = NianjiDimens.FsNote,
                    color = colors.muted,
                    modifier = Modifier.padding(top = NianjiDimens.SpaceXs, bottom = NianjiDimens.SpaceS),
                )
                if (!stacked) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 6.dp),
                    ) {
                        Text(text = table.unit, fontSize = NianjiDimens.FsMeta, color = colors.muted, modifier = Modifier.weight(0.48f))
                        Text(text = "顺序", fontSize = NianjiDimens.FsMeta, color = colors.muted, textAlign = TextAlign.End, modifier = Modifier.weight(0.13f))
                        Text(text = "固定", fontSize = NianjiDimens.FsMeta, color = colors.muted, textAlign = TextAlign.End, modifier = Modifier.weight(0.13f))
                        Text(text = "自由", fontSize = NianjiDimens.FsMeta, color = colors.muted, textAlign = TextAlign.End, modifier = Modifier.weight(0.13f))
                        Text(text = "合计", fontSize = NianjiDimens.FsMeta, color = colors.muted, textAlign = TextAlign.End, modifier = Modifier.weight(0.13f))
                    }
                    Box(modifier = Modifier.fillMaxWidth().height(0.5.dp).background(colors.rule))
                }
            }
        }

        table.rows.forEach { row ->
            StatsChapterRowView(row = row, expanded = showSources, stacked = stacked)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun StatsChapterRowView(
    row: ChapterRow,
    expanded: Boolean,
    stacked: Boolean,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts

    Column(modifier = Modifier.fillMaxWidth()) {
        when {
            !expanded -> Row(
                modifier = Modifier.fillMaxWidth().padding(vertical = 10.dp),
                horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                ) {
                    if (row.ordinal.isNotEmpty()) {
                        Text(text = row.ordinal, fontSize = NianjiDimens.FsMeta, color = colors.muted)
                    }
                    Text(text = row.title, fontFamily = fonts.name, fontSize = NianjiDimens.FsName, color = colors.text)
                }
                Text(
                    text = "${grouped(row.total)} 次",
                    fontSize = NianjiDimens.FsBody,
                    fontWeight = FontWeight.Medium,
                    color = colors.text,
                    textAlign = TextAlign.End,
                )
            }

            stacked -> Column(
                modifier = Modifier.fillMaxWidth().padding(vertical = 9.dp),
                verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
            ) {
                if (row.ordinal.isNotEmpty()) {
                    Text(text = row.ordinal, fontSize = NianjiDimens.FsMeta, color = colors.muted)
                }
                Text(text = row.title, fontFamily = fonts.name, fontSize = NianjiDimens.FsName, color = colors.text)
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    row.sourceSegments.forEach { seg ->
                        Text(text = seg, fontSize = NianjiDimens.FsBody, color = colors.text)
                    }
                }
            }

            else -> Row(
                modifier = Modifier.fillMaxWidth().padding(vertical = 9.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(
                    modifier = Modifier.weight(0.48f).padding(end = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                ) {
                    if (row.ordinal.isNotEmpty()) {
                        Text(text = row.ordinal, fontSize = NianjiDimens.FsMeta, color = colors.muted)
                    }
                    Text(text = row.title, fontFamily = fonts.name, fontSize = NianjiDimens.FsName, color = colors.text)
                }
                Text(text = grouped(row.sequential), fontSize = NianjiDimens.FsBody, color = colors.text, textAlign = TextAlign.End, modifier = Modifier.weight(0.13f))
                Text(text = grouped(row.fixed), fontSize = NianjiDimens.FsBody, color = colors.text, textAlign = TextAlign.End, modifier = Modifier.weight(0.13f))
                Text(text = grouped(row.free), fontSize = NianjiDimens.FsBody, color = colors.text, textAlign = TextAlign.End, modifier = Modifier.weight(0.13f))
                Text(
                    text = grouped(row.total),
                    fontSize = NianjiDimens.FsBody,
                    fontWeight = FontWeight.Bold,
                    color = colors.text,
                    textAlign = TextAlign.End,
                    modifier = Modifier.weight(0.13f),
                )
            }
        }
        Box(modifier = Modifier.fillMaxWidth().height(0.5.dp).background(colors.rule))
    }
}

/** 日课统计详情主体：顶部居中宋画单莲 + 中轴主数据 + 纯净润玉卡 + 宣纸平铺明细 + 可选各品次数表。 */
@Composable
fun StatsTaskSectionView(
    section: TaskSection,
    onNewGoal: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)

    Column(modifier = modifier.fillMaxWidth().padding(top = 4.dp, bottom = 8.dp)) {
        if (section.headNote.isNotEmpty()) {
            Text(text = section.headNote, fontSize = NianjiDimens.FsNote, color = colors.muted)
        }

        LotusDetailHero(
            stage = section.lotus.stage,
            seed = section.taskId,
            subProgress = section.lotus.subProgress,
            totalGrowth = section.lotus.totalGrowth,
            modifier = Modifier.padding(top = NianjiDimens.SpaceXs),
        )

        val valueBlock: @Composable () -> Unit = {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs, Alignment.CenterHorizontally),
                verticalAlignment = Alignment.Bottom,
            ) {
                AutoFitSingleLineText(
                    text = section.value,
                    maxFontSize = NianjiDimens.FsInput,
                    minFontSize = NianjiDimens.FsNote,
                    fontWeight = FontWeight.Medium,
                    color = colors.text,
                    modifier = Modifier.weight(1f, fill = false),
                )
                Text(
                    text = section.unit,
                    fontSize = NianjiDimens.FsBody,
                    color = colors.muted,
                    maxLines = 1,
                    modifier = Modifier.padding(bottom = 3.dp),
                )
            }
        }

        val newGoalBtn: @Composable () -> Unit = {
            if (section.newGoalAction) {
                Box(
                    modifier = Modifier
                        .padding(top = NianjiDimens.SpaceXs)
                        .nianjiInlineActionClickable(
                            role = Role.Button,
                            expandHorizontal = 10.dp,
                            expandVertical = 6.dp,
                            onClick = onNewGoal,
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    AutoFitSingleLineText(
                        text = "设定新目标",
                        maxFontSize = NianjiDimens.FsBody,
                        minFontSize = NianjiDimens.FsNote,
                        color = colors.ink,
                    )
                }
            }
        }

        section.goal?.let { goal ->
            Column(modifier = Modifier.fillMaxWidth().padding(top = NianjiDimens.SpaceS)) {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                ) {
                    valueBlock()
                    if (goal.heroSubText.isNotEmpty()) {
                        Text(
                            text = goal.heroSubText,
                            fontSize = NianjiDimens.FsNote,
                            color = if (goal.reached) colors.goldText else colors.muted,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    newGoalBtn()
                }

                NianjiCard(modifier = Modifier.padding(top = NianjiDimens.SpaceM)) {
                    if (stacked) {
                        Column(
                            modifier = Modifier.fillMaxWidth().padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceM),
                        ) {
                            Column(verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs)) {
                                Text(text = "本年", fontSize = NianjiDimens.FsMeta, color = colors.muted)
                                Text(text = goal.thisYearValue, fontSize = NianjiDimens.FsValue, fontWeight = FontWeight.Medium, color = colors.text)
                            }
                            Box(modifier = Modifier.fillMaxWidth().height(0.5.dp).background(colors.rule))
                            Column(verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs)) {
                                Text(text = "本月", fontSize = NianjiDimens.FsMeta, color = colors.muted)
                                Text(text = goal.thisMonthValue, fontSize = NianjiDimens.FsValue, fontWeight = FontWeight.Medium, color = colors.text)
                            }
                        }
                    } else {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 16.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(
                                modifier = Modifier.weight(1f).padding(start = 4.dp, end = 8.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                            ) {
                                Text(text = "本年", fontSize = NianjiDimens.FsMeta, color = colors.muted)
                                AutoFitSingleLineText(
                                    text = goal.thisYearValue,
                                    maxFontSize = NianjiDimens.FsValue,
                                    minFontSize = NianjiDimens.FsNote,
                                    fontWeight = FontWeight.Medium,
                                    color = colors.text,
                                )
                            }
                            Box(modifier = Modifier.width(0.5.dp).height(36.dp).background(colors.rule))
                            Column(
                                modifier = Modifier.weight(1f).padding(start = 8.dp, end = 4.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                            ) {
                                Text(text = "本月", fontSize = NianjiDimens.FsMeta, color = colors.muted)
                                AutoFitSingleLineText(
                                    text = goal.thisMonthValue,
                                    maxFontSize = NianjiDimens.FsValue,
                                    minFontSize = NianjiDimens.FsNote,
                                    fontWeight = FontWeight.Medium,
                                    color = colors.text,
                                )
                            }
                        }
                    }
                }

                if (goal.yearRows.isNotEmpty()) {
                    if (stacked) {
                        Column(
                            modifier = Modifier.fillMaxWidth().padding(top = NianjiDimens.SpaceL, bottom = NianjiDimens.SpaceS),
                            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                        ) {
                            Text(text = "年度累计", fontFamily = fonts.title, fontSize = NianjiDimens.FsName, color = colors.text)
                            Text(text = goal.recordedDaysText, fontSize = NianjiDimens.FsNote, color = colors.muted)
                        }
                    } else {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(top = NianjiDimens.SpaceL, bottom = NianjiDimens.SpaceS),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(text = "年度累计", fontFamily = fonts.title, fontSize = NianjiDimens.FsName, color = colors.text)
                            Text(text = goal.recordedDaysText, fontSize = NianjiDimens.FsNote, color = colors.muted)
                        }
                    }
                    goal.yearRows.forEach { row ->
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(vertical = 10.dp),
                            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                        ) {
                            Text(text = row.label, fontSize = NianjiDimens.FsBody, color = colors.muted, modifier = Modifier.weight(1f))
                            Text(text = row.value, fontSize = NianjiDimens.FsBody, fontWeight = FontWeight.Medium, color = colors.text)
                        }
                        Box(modifier = Modifier.fillMaxWidth().height(0.5.dp).background(colors.rule))
                    }
                    if (goal.baselineFooterText.isNotEmpty()) {
                        Text(
                            text = goal.baselineFooterText,
                            fontSize = NianjiDimens.FsMeta,
                            color = colors.muted,
                            modifier = Modifier.padding(top = NianjiDimens.SpaceS),
                        )
                    }
                }
            }
        }

        section.sequence?.let { seq ->
            Column(modifier = Modifier.fillMaxWidth().padding(top = NianjiDimens.SpaceS)) {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                ) {
                    valueBlock()
                    Text(text = seq.split, fontSize = NianjiDimens.FsNote, color = colors.muted, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
                    if (seq.goalText.isNotEmpty()) {
                        Text(
                            text = seq.goalText,
                            fontSize = NianjiDimens.FsNote,
                            color = if (seq.reached) colors.goldText else colors.muted,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    if (section.reachedText.isNotEmpty()) {
                        Text(
                            text = section.reachedText,
                            fontSize = NianjiDimens.FsNote,
                            color = colors.goldText,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    newGoalBtn()
                }

                NianjiCard(modifier = Modifier.padding(top = NianjiDimens.SpaceM)) {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                    ) {
                        if (stacked) {
                            Column(verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs)) {
                                Text(text = seq.detailHeading, fontFamily = fonts.title, fontSize = NianjiDimens.FsName, color = colors.text)
                                Text(text = seq.roundCountText, fontSize = NianjiDimens.FsNote, color = colors.muted)
                            }
                        } else {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(text = seq.detailHeading, fontFamily = fonts.title, fontSize = NianjiDimens.FsName, color = colors.text)
                                Text(text = seq.roundCountText, fontSize = NianjiDimens.FsNote, color = colors.muted)
                            }
                        }
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(3.5.dp)
                                .clip(RoundedCornerShape(NianjiDimens.RadiusPill))
                                .background(colors.rule)
                                .semantics(mergeDescendants = true) { contentDescription = seq.accessibility },
                        ) {
                            if (seq.roundRatio > 0f) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth(max(0.02f, seq.roundRatio.coerceIn(0f, 1f)))
                                        .height(3.5.dp)
                                        .clip(RoundedCornerShape(NianjiDimens.RadiusPill))
                                        .background(colors.inkFill),
                                )
                            }
                        }
                        Text(text = seq.nextText, fontSize = NianjiDimens.FsNote, color = colors.muted)
                    }
                }

                if (seq.completions.isNotEmpty()) {
                    Text(
                        text = "各部完成日期",
                        fontFamily = fonts.title,
                        fontSize = NianjiDimens.FsName,
                        color = colors.text,
                        modifier = Modifier.padding(top = NianjiDimens.SpaceL, bottom = NianjiDimens.SpaceS),
                    )
                    seq.completions.forEach { line ->
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(vertical = 9.dp),
                            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                        ) {
                            Text(text = line.book, fontSize = NianjiDimens.FsBody, color = colors.text, modifier = Modifier.weight(1f))
                            Text(text = line.date, fontSize = NianjiDimens.FsBody, color = colors.muted)
                        }
                        Box(modifier = Modifier.fillMaxWidth().height(0.5.dp).background(colors.rule))
                    }
                }
            }
        }

        section.chapters?.let { table ->
            StatsChapterTable(table = table)
        }
    }
}

/** 已归档统计只读列表：宣纸通底发丝账册，项间 0.5dp 横线引导，右侧数值相对双行居中，次墨阶梯区分主次。 */
@Composable
fun StatsArchivedLinesView(
    lines: List<ArchivedLine>,
    modifier: Modifier = Modifier,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(top = NianjiDimens.SpaceXs),
    ) {
        lines.forEachIndexed { index, line ->
            val spoken = "${line.name}，${line.value}，${line.note}"
            if (index > 0) {
                Box(modifier = Modifier.fillMaxWidth().height(0.5.dp).background(colors.rule))
            }
            if (stacked) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .semantics(mergeDescendants = true) { contentDescription = spoken }
                        .padding(vertical = 14.dp),
                    verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                ) {
                    Text(
                        text = line.name,
                        fontFamily = fonts.name,
                        fontSize = NianjiDimens.FsName,
                        color = colors.label,
                        maxLines = 3,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(text = line.value, fontSize = NianjiDimens.FsValue, color = colors.label)
                    line.note.split(" · ").forEach { part ->
                        Text(text = part, fontSize = NianjiDimens.FsNote, color = colors.muted)
                    }
                }
            } else {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .semantics(mergeDescendants = true) { contentDescription = spoken }
                        .padding(vertical = 14.dp),
                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceM),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(
                        modifier = Modifier.weight(1f),
                        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                    ) {
                        Text(
                            text = line.name,
                            fontFamily = fonts.name,
                            fontSize = NianjiDimens.FsName,
                            color = colors.label,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(text = line.note, fontSize = NianjiDimens.FsNote, color = colors.muted)
                    }
                    Text(
                        text = line.value,
                        fontSize = NianjiDimens.FsValue,
                        color = colors.label,
                        maxLines = 1,
                    )
                }
            }
        }
    }
}
