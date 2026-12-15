package com.app.nianji.ui.today

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.app.nianji.application.DayTask
import com.app.nianji.application.OffPlanReason
import com.app.nianji.presentation.amount
import com.app.nianji.presentation.offPlanGroupTitle
import com.app.nianji.presentation.offPlanReasonNote
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.components.ExpandChevron
import com.app.nianji.ui.components.NianjiCard
import com.app.nianji.ui.components.NianjiCardRule
import com.app.nianji.ui.components.nianjiClickable
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme

/** 今日页与历史页共用的“不在计划内 / 已暂停”默认折叠分组，暂停项支持在今日页直接恢复。 */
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

    Column(modifier = modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                .clip(RoundedCornerShape(NianjiDimens.RadiusField))
                .nianjiClickable(enabled = !busy, role = Role.Button) { expanded = !expanded }
                .semantics(mergeDescendants = true) {
                    contentDescription = "$title，${if (expanded) "已展开" else "已收起"}"
                }
                .padding(horizontal = 4.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = title,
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
            NianjiCard(backgroundColor = colors.surfaceDone) {
                tasks.forEachIndexed { index, task ->
                    if (index > 0) NianjiCardRule(insetHorizontal = 14.dp)
                    val subtitle = offPlanReasonNote(task)
                    val actualText = task.actual?.let { amount(it, task.unit) }
                    val canResume = allowResume && task.offPlanReason == OffPlanReason.PAUSED

                    val rowContent: @Composable () -> Unit = {
                        Column(
                            modifier = Modifier.weight(1f),
                            verticalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            Text(
                                text = task.name,
                                fontFamily = fonts.name,
                                fontSize = NianjiDimens.FsBody,
                                color = colors.label,
                                maxLines = if (stacked) 2 else 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                text = if (actualText != null) "$subtitle · 已记 $actualText" else subtitle,
                                fontSize = NianjiDimens.FsMeta,
                                color = colors.muted,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        if (canResume) {
                            Box(
                                modifier = Modifier
                                    .defaultMinSize(minWidth = NianjiDimens.MinTouch, minHeight = NianjiDimens.MinTouch)
                                    .clip(RoundedCornerShape(NianjiDimens.RadiusField))
                                    .nianjiClickable(enabled = !busy, role = Role.Button) {
                                        onResumeTask(task.taskId)
                                    }
                                    .padding(horizontal = 8.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    text = "恢复",
                                    fontSize = NianjiDimens.FsNote,
                                    fontWeight = FontWeight.Medium,
                                    color = colors.ink,
                                )
                            }
                        }
                    }

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                            .nianjiClickable(enabled = !busy, role = Role.Button) { onOpenTask(task.taskId) }
                            .padding(horizontal = 14.dp, vertical = 10.dp),
                        horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        rowContent()
                    }
                }
            }
        }
    }
}
