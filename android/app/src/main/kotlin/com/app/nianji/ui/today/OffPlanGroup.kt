package com.app.nianji.ui.today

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
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.app.nianji.application.DayTask
import com.app.nianji.application.OffPlanReason
import com.app.nianji.presentation.amount
import com.app.nianji.presentation.offPlanGroupTitle
import com.app.nianji.presentation.offPlanReasonNote
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.components.ExpandChevron
import com.app.nianji.ui.components.NianjiCompactOutlineButton
import com.app.nianji.ui.components.nianjiFlatRowClickable
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme

/** 今日页与历史页共用的“不在计划内 / 已暂停”默认折叠分组：宣纸通底平铺、暂停项胶囊恢复、非暂停项补记提示。 */
@Composable
fun OffPlanGroup(
    tasks: List<DayTask>,
    allowResume: Boolean,
    busy: Boolean,
    onOpenTask: (String) -> Unit,
    onResumeTask: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    if (tasks.isEmpty()) return
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)
    val reduced = NianjiTheme.reducedMotion
    var expanded by remember { mutableStateOf(false) }
    val title = offPlanGroupTitle(tasks)

    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(top = NianjiDimens.SpaceS, bottom = NianjiDimens.SpaceM),
    ) {
        Column(modifier = Modifier.fillMaxWidth()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                    .nianjiFlatRowClickable(enabled = !busy, role = Role.Button) { expanded = !expanded }
                    .semantics(mergeDescendants = true) {
                        contentDescription = "$title，${if (expanded) "已展开" else "已收起"}"
                    },
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = title,
                    fontSize = NianjiDimens.FsNote,
                    color = colors.muted,
                )
                Row(
                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = if (expanded) "收起" else "展开",
                        fontSize = NianjiDimens.FsNote,
                        color = colors.muted,
                    )
                    ExpandChevron(expanded = expanded, color = colors.muted)
                }
            }
            Box(modifier = Modifier.fillMaxWidth().height(0.5.dp).background(colors.rule))
        }

        AnimatedVisibility(
            visible = expanded,
            enter = fadeIn(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)) +
                expandVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
            exit = fadeOut(tween(if (reduced) 0 else NianjiDimens.EXPAND_FADE_OUT_MS)) +
                shrinkVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                tasks.forEachIndexed { index, task ->
                    if (index > 0) {
                        Box(modifier = Modifier.fillMaxWidth().height(0.5.dp).background(colors.rule))
                    }
                    val subtitle = offPlanReasonNote(task)
                    val actualText = task.actual?.let { amount(it, task.unit) }
                    val canResume = allowResume && task.offPlanReason == OffPlanReason.PAUSED

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                            .nianjiFlatRowClickable(enabled = !busy, role = Role.Button) { onOpenTask(task.taskId) }
                            .padding(vertical = 12.dp),
                        horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(
                            modifier = Modifier.weight(1f),
                            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                        ) {
                            Text(
                                text = task.name,
                                fontFamily = fonts.name,
                                fontSize = NianjiDimens.FsName,
                                color = colors.text,
                                maxLines = if (stacked) 3 else 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                text = subtitle,
                                fontSize = NianjiDimens.FsMeta,
                                color = colors.muted,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        if (canResume) {
                            NianjiCompactOutlineButton(
                                label = "恢复",
                                minHeight = NianjiDimens.TodayButtonHeight,
                                softBorder = false,
                                enabled = !busy,
                                onClick = { onResumeTask(task.taskId) },
                            )
                        } else {
                            Text(
                                text = actualText ?: "补记",
                                fontSize = NianjiDimens.FsNote,
                                fontWeight = if (actualText != null) FontWeight.Medium else FontWeight.Normal,
                                color = if (actualText != null) colors.text else colors.ink,
                                maxLines = 1,
                            )
                        }
                    }
                }
            }
        }
    }
}
