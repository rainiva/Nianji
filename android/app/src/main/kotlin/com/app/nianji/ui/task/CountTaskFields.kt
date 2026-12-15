package com.app.nianji.ui.task

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import com.app.nianji.domain.EVERY_DAY_SCHEDULE
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.ScheduleSpec
import com.app.nianji.presentation.FieldError
import com.app.nianji.presentation.SequenceForm
import com.app.nianji.presentation.SubtaskRow
import com.app.nianji.presentation.SubtaskSumState
import com.app.nianji.presentation.SubtaskSumTone
import com.app.nianji.presentation.TaskField
import com.app.nianji.presentation.TaskForm
import com.app.nianji.presentation.UNIT_CHOICES
import com.app.nianji.presentation.duplicateNameHint
import com.app.nianji.presentation.largeNumberHint
import com.app.nianji.presentation.scheduleSummary
import com.app.nianji.presentation.stackedAt
import com.app.nianji.presentation.startDateText
import com.app.nianji.presentation.subtaskSumState
import com.app.nianji.presentation.targetHint
import com.app.nianji.ui.components.FieldLabel
import com.app.nianji.ui.components.FieldNote
import com.app.nianji.ui.components.HeaderIconButton
import com.app.nianji.ui.components.MoreSettingsRow
import com.app.nianji.ui.components.NianjiCompactOutlineButton
import com.app.nianji.ui.components.NianjiIcon
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.components.NianjiTextField
import com.app.nianji.ui.components.NoteTone
import com.app.nianji.ui.components.UnitChip
import com.app.nianji.ui.components.nianjiClickable
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme

@Immutable
data class SubtaskDraftRow(
    val id: Int,
    val key: String? = null,
    val name: String = "",
    val target: String = "",
) {
    fun toSubtaskRow(): SubtaskRow = SubtaskRow(key = key, name = name, target = target)
}

@Immutable
data class CountFormDraft(
    val name: String = "",
    val unit: String = "",
    val dailyTarget: String = "",
    val longGoal: String = "",
    val baseline: String = "",
    val activeFrom: LocalDate = "",
    val subtasks: List<SubtaskDraftRow> = emptyList(),
    val schedule: ScheduleSpec = EVERY_DAY_SCHEDULE,
    val customUnit: Boolean = false,
    val more: Boolean = false,
) {
    fun toTaskForm(): TaskForm = TaskForm(
        name = name,
        unit = unit,
        dailyTarget = dailyTarget,
        longGoal = longGoal,
        baseline = baseline,
        activeFrom = activeFrom,
        subtasks = subtasks.map { it.toSubtaskRow() },
        schedule = schedule,
    )
}

@Immutable
data class SequenceFormDraft(
    val name: String = "",
    val scriptureId: String? = null,
    val chapterCount: Int = 0,
    val segmentUnit: String = "品",
    val dailyTarget: String = "",
    val longGoal: String = "",
    val baselineBooks: String = "",
    val baselineProgress: String = "",
    val activeFrom: LocalDate = "",
    val schedule: ScheduleSpec = EVERY_DAY_SCHEDULE,
    val more: Boolean = false,
) {
    fun toSequenceForm(): SequenceForm = SequenceForm(
        name = name,
        scriptureId = scriptureId,
        chapterCount = chapterCount,
        segmentUnit = segmentUnit,
        dailyTarget = dailyTarget,
        longGoal = longGoal,
        baselineBooks = baselineBooks,
        baselineProgress = baselineProgress,
        activeFrom = activeFrom,
        schedule = schedule,
    )
}

internal fun List<FieldError>.messageFor(field: TaskField): String? = firstOrNull { it.field == field }?.message

private fun subtaskToneOf(state: SubtaskSumState?): NoteTone = when (state?.tone) {
    SubtaskSumTone.MATCH -> NoteTone.INK
    SubtaskSumTone.OVER -> NoteTone.ERROR
    null -> NoteTone.HELP
    else -> NoteTone.INFO
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun CountTaskFields(
    draft: CountFormDraft,
    today: LocalDate,
    existingNames: List<String>,
    errors: List<FieldError>,
    fixed: Boolean = false,
    enabled: Boolean = true,
    startNote: String? = null,
    scheduleNote: String? = null,
    onChange: (CountFormDraft) -> Unit,
    onSchedule: () -> Unit,
    onStartDate: () -> Unit,
    onAddSubtask: () -> Unit = {},
) {
    val colors = NianjiTheme.colors
    val stacked = stackedAt(NianjiTheme.fontScale)
    val reduced = NianjiTheme.reducedMotion
    val rows = draft.subtasks.map { it.toSubtaskRow() }

    Column(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.fillMaxWidth().padding(bottom = NianjiDimens.SpaceM)) {
            FieldLabel(title = "名称")
            NianjiTextField(
                value = draft.name,
                onValueChange = { onChange(draft.copy(name = it)) },
                placeholder = if (fixed) "选品后自动填入，可修改" else "如：念佛",
                enabled = enabled,
            )
            FieldNote(text = errors.messageFor(TaskField.NAME), tone = NoteTone.ERROR)
            FieldNote(text = duplicateNameHint(draft.name, existingNames), tone = NoteTone.INFO)
        }

        Column(modifier = Modifier.fillMaxWidth().padding(bottom = NianjiDimens.SpaceM)) {
            FieldLabel(title = "单位")
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                UNIT_CHOICES.forEach { choice ->
                    UnitChip(
                        label = choice,
                        selected = !draft.customUnit && draft.unit == choice,
                        enabled = enabled,
                        onSelect = { onChange(draft.copy(customUnit = false, unit = choice)) },
                    )
                }
                UnitChip(
                    label = "自填",
                    selected = draft.customUnit,
                    enabled = enabled,
                    onSelect = { onChange(draft.copy(customUnit = true, unit = "")) },
                )
            }
            AnimatedVisibility(
                visible = draft.customUnit,
                enter = fadeIn(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)) +
                    expandVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
                exit = fadeOut(tween(if (reduced) 0 else NianjiDimens.EXPAND_FADE_OUT_MS)) +
                    shrinkVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
            ) {
                NianjiTextField(
                    value = draft.unit,
                    onValueChange = { onChange(draft.copy(unit = it)) },
                    placeholder = "填写单位",
                    enabled = enabled,
                    modifier = Modifier.padding(top = NianjiDimens.SpaceS),
                )
            }
            FieldNote(text = errors.messageFor(TaskField.UNIT), tone = NoteTone.ERROR)
        }

        Column(modifier = Modifier.fillMaxWidth().padding(bottom = NianjiDimens.SpaceM)) {
            FieldLabel(title = "每日目标", optional = true)
            NianjiTextField(
                value = draft.dailyTarget,
                onValueChange = { onChange(draft.copy(dailyTarget = it)) },
                placeholder = "不填则不设目标",
                numeric = true,
                suffix = draft.unit,
                enabled = enabled,
            )
            FieldNote(text = targetHint(draft.dailyTarget, draft.unit, rows), tone = NoteTone.INK)
            FieldNote(text = errors.messageFor(TaskField.DAILY_TARGET), tone = NoteTone.ERROR)
        }

        SchedulePickerField(
            schedule = draft.schedule,
            scheduleNote = scheduleNote,
            enabled = enabled,
            onClick = onSchedule,
        )

        MoreSettingsRow(
            expanded = draft.more,
            note = if (fixed) "长期目标、使用前累计、开始日期" else "长期目标、使用前累计、开始日期、子项",
            onToggle = { onChange(draft.copy(more = !draft.more)) },
        )

        AnimatedVisibility(
            visible = draft.more,
            enter = fadeIn(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)) +
                expandVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
            exit = fadeOut(tween(if (reduced) 0 else NianjiDimens.EXPAND_FADE_OUT_MS)) +
                shrinkVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
        ) {
            Column(modifier = Modifier.fillMaxWidth().padding(top = NianjiDimens.SpaceS)) {
                val longGoalField: @Composable (Modifier) -> Unit = { mod ->
                    Column(modifier = mod) {
                        FieldLabel(title = "长期目标", optional = true)
                        NianjiTextField(
                            value = draft.longGoal,
                            onValueChange = { onChange(draft.copy(longGoal = it)) },
                            placeholder = if (fixed) "如 100" else "如 10000",
                            numeric = true,
                            suffix = draft.unit,
                            enabled = enabled,
                        )
                        val err = errors.messageFor(TaskField.LONG_GOAL)
                        FieldNote(text = if (err == null) largeNumberHint(draft.longGoal, draft.unit) else null, tone = NoteTone.HELP)
                        FieldNote(text = err, tone = NoteTone.ERROR)
                    }
                }
                val baselineField: @Composable (Modifier) -> Unit = { mod ->
                    Column(modifier = mod) {
                        FieldLabel(title = "使用前累计")
                        NianjiTextField(
                            value = draft.baseline,
                            onValueChange = { onChange(draft.copy(baseline = it)) },
                            placeholder = "0",
                            numeric = true,
                            suffix = draft.unit,
                            enabled = enabled,
                        )
                        val err = errors.messageFor(TaskField.BASELINE)
                        FieldNote(text = if (err == null) largeNumberHint(draft.baseline, draft.unit) else null, tone = NoteTone.HELP)
                        FieldNote(text = err, tone = NoteTone.ERROR)
                    }
                }

                if (stacked) {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(bottom = NianjiDimens.SpaceM),
                        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceM),
                    ) {
                        longGoalField(Modifier.fillMaxWidth())
                        baselineField(Modifier.fillMaxWidth())
                    }
                } else {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(bottom = NianjiDimens.SpaceM),
                        horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceM),
                    ) {
                        longGoalField(Modifier.weight(1f))
                        baselineField(Modifier.weight(1f))
                    }
                }

                StartDatePickerField(
                    activeFrom = draft.activeFrom,
                    today = today,
                    startNote = startNote,
                    error = errors.messageFor(TaskField.ACTIVE_FROM),
                    enabled = enabled,
                    onClick = onStartDate,
                )

                if (!fixed) {
                    Column(modifier = Modifier.fillMaxWidth().padding(bottom = NianjiDimens.SpaceM)) {
                        FieldLabel(title = "子项", optional = true)
                        draft.subtasks.forEach { row ->
                            val removeBtn: @Composable () -> Unit = {
                                HeaderIconButton(
                                    glyph = NianjiIcons.Close,
                                    contentDescription = "删除这项",
                                    color = colors.muted,
                                    enabled = enabled,
                                    onClick = {
                                        onChange(draft.copy(subtasks = draft.subtasks.filterNot { it.id == row.id }))
                                    },
                                )
                            }
                            if (stacked) {
                                Column(
                                    modifier = Modifier.fillMaxWidth().padding(bottom = NianjiDimens.SpaceS),
                                    verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                                ) {
                                    NianjiTextField(
                                        value = row.name,
                                        onValueChange = { value ->
                                            onChange(
                                                draft.copy(
                                                    subtasks = draft.subtasks.map {
                                                        if (it.id == row.id) it.copy(name = value) else it
                                                    },
                                                ),
                                            )
                                        },
                                        placeholder = "子项名称",
                                        enabled = enabled,
                                    )
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        NianjiTextField(
                                            value = row.target,
                                            onValueChange = { value ->
                                                onChange(
                                                    draft.copy(
                                                        subtasks = draft.subtasks.map {
                                                            if (it.id == row.id) it.copy(target = value) else it
                                                        },
                                                    ),
                                                )
                                            },
                                            placeholder = "目标",
                                            numeric = true,
                                            suffix = draft.unit,
                                            enabled = enabled,
                                            modifier = Modifier.weight(1f),
                                        )
                                        removeBtn()
                                    }
                                }
                            } else {
                                Row(
                                    modifier = Modifier.fillMaxWidth().padding(bottom = NianjiDimens.SpaceS),
                                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    NianjiTextField(
                                        value = row.name,
                                        onValueChange = { value ->
                                            onChange(
                                                draft.copy(
                                                    subtasks = draft.subtasks.map {
                                                        if (it.id == row.id) it.copy(name = value) else it
                                                    },
                                                ),
                                            )
                                        },
                                        placeholder = "子项名称",
                                        enabled = enabled,
                                        modifier = Modifier.weight(1f),
                                    )
                                    NianjiTextField(
                                        value = row.target,
                                        onValueChange = { value ->
                                            onChange(
                                                draft.copy(
                                                    subtasks = draft.subtasks.map {
                                                        if (it.id == row.id) it.copy(target = value) else it
                                                    },
                                                ),
                                            )
                                        },
                                        placeholder = "目标",
                                        numeric = true,
                                        suffix = draft.unit,
                                        enabled = enabled,
                                        modifier = Modifier.width(116.dp),
                                    )
                                    removeBtn()
                                }
                            }
                        }
                        val sumState = subtaskSumState(draft.dailyTarget, rows)
                        FieldNote(text = sumState?.text, tone = subtaskToneOf(sumState))
                        FieldNote(text = errors.messageFor(TaskField.SUBTASKS), tone = NoteTone.ERROR)
                        NianjiCompactOutlineButton(
                            label = "添加子项",
                            icon = NianjiIcons.Plus,
                            enabled = enabled,
                            onClick = onAddSubtask,
                            modifier = Modifier.padding(top = NianjiDimens.SpaceS),
                        )
                    }
                }
            }
        }
    }
}

@Composable
internal fun SchedulePickerField(
    schedule: ScheduleSpec,
    scheduleNote: String?,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val shape = RoundedCornerShape(NianjiDimens.RadiusField)
    Column(modifier = Modifier.fillMaxWidth().padding(bottom = NianjiDimens.SpaceM)) {
        FieldLabel(title = "重复周期")
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = NianjiDimens.FieldHeight)
                .clip(shape)
                .border(BorderStroke(0.5.dp, colors.control), shape = shape)
                .nianjiClickable(enabled = enabled, role = Role.Button, onClick = onClick)
                .padding(horizontal = 14.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = scheduleSummary(schedule),
                fontSize = NianjiDimens.FsValue,
                color = colors.text,
                modifier = Modifier.weight(1f),
            )
            NianjiIcon(glyph = NianjiIcons.Chevron, size = 18.dp, color = colors.muted)
        }
        FieldNote(text = scheduleNote, tone = NoteTone.INFO)
    }
}

@Composable
internal fun StartDatePickerField(
    activeFrom: LocalDate,
    today: LocalDate,
    startNote: String?,
    error: String?,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val shape = RoundedCornerShape(NianjiDimens.RadiusField)
    Column(modifier = Modifier.fillMaxWidth().padding(bottom = NianjiDimens.SpaceM)) {
        FieldLabel(title = "开始日期")
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = NianjiDimens.FieldHeight)
                .clip(shape)
                .border(BorderStroke(0.5.dp, colors.control), shape = shape)
                .nianjiClickable(enabled = enabled, role = Role.Button, onClick = onClick)
                .padding(horizontal = 14.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = if (activeFrom.isEmpty()) "" else startDateText(activeFrom, today),
                fontSize = NianjiDimens.FsValue,
                color = colors.text,
                modifier = Modifier.weight(1f),
            )
            NianjiIcon(glyph = NianjiIcons.Chevron, size = 18.dp, color = colors.muted)
        }
        FieldNote(text = "可以提前，用于补记建日课之前的日子", tone = NoteTone.HELP)
        FieldNote(text = startNote, tone = NoteTone.HELP)
        FieldNote(text = error, tone = NoteTone.ERROR)
    }
}
