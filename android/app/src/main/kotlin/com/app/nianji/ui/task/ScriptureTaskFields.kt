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
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import com.app.nianji.domain.LocalDate
import com.app.nianji.presentation.FieldError
import com.app.nianji.presentation.TaskField
import com.app.nianji.presentation.chapterLabel
import com.app.nianji.presentation.duplicateNameHint
import com.app.nianji.presentation.largeNumberHint
import com.app.nianji.presentation.stackedAt
import com.app.nianji.presentation.targetHint
import com.app.nianji.ui.components.FieldLabel
import com.app.nianji.ui.components.FieldNote
import com.app.nianji.ui.components.MoreSettingsRow
import com.app.nianji.ui.components.NianjiIcon
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.components.NianjiTextField
import com.app.nianji.ui.components.NoteTone
import com.app.nianji.ui.components.nianjiClickable
import com.app.nianji.ui.navigation.ScripturePickResult
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme

/** 顺序通读表单字段：经典选择、名称、每日目标、重复周期及可折叠的长期目标/使用前进度/开始日期。 */
@Composable
fun SequenceTaskFields(
    draft: SequenceFormDraft,
    selection: ScripturePickResult?,
    today: LocalDate,
    existingNames: List<String>,
    errors: List<FieldError>,
    editMode: Boolean = false,
    baselineDirty: Boolean = false,
    enabled: Boolean = true,
    startNote: String? = null,
    scheduleNote: String? = null,
    onChange: (SequenceFormDraft) -> Unit,
    onPickScripture: () -> Unit = {},
    onSchedule: () -> Unit,
    onStartDate: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val stacked = stackedAt(NianjiTheme.fontScale)
    val reduced = NianjiTheme.reducedMotion
    val shape = RoundedCornerShape(NianjiDimens.RadiusField)

    Column(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.fillMaxWidth().padding(bottom = NianjiDimens.SpaceM)) {
            FieldLabel(title = "经典")
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = NianjiDimens.FieldHeight)
                    .clip(shape)
                    .then(if (editMode) Modifier else Modifier.border(BorderStroke(0.5.dp, colors.control), shape))
                    .nianjiClickable(enabled = !editMode && enabled, role = Role.Button, onClick = onPickScripture)
                    .padding(horizontal = if (editMode) 0.dp else 14.dp, vertical = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = if (selection == null) "选择经典" else "${selection.title} · ${draft.chapterCount} ${draft.segmentUnit}",
                    fontSize = NianjiDimens.FsValue,
                    color = if (selection == null) colors.placeholder else colors.text,
                    modifier = Modifier.weight(1f),
                )
                if (!editMode) {
                    NianjiIcon(glyph = NianjiIcons.Chevron, size = 18.dp, color = colors.muted)
                }
            }
            FieldNote(text = errors.messageFor(TaskField.SCRIPTURE), tone = NoteTone.ERROR)
        }

        Column(modifier = Modifier.fillMaxWidth().padding(bottom = NianjiDimens.SpaceM)) {
            FieldLabel(title = "名称")
            NianjiTextField(
                value = draft.name,
                onValueChange = { onChange(draft.copy(name = it)) },
                placeholder = "选经典后自动填入，可修改",
                enabled = enabled,
            )
            FieldNote(text = errors.messageFor(TaskField.NAME), tone = NoteTone.ERROR)
            FieldNote(text = duplicateNameHint(draft.name, existingNames), tone = NoteTone.INFO)
        }

        Column(modifier = Modifier.fillMaxWidth().padding(bottom = NianjiDimens.SpaceM)) {
            FieldLabel(title = "每日目标", optional = true)
            NianjiTextField(
                value = draft.dailyTarget,
                onValueChange = { onChange(draft.copy(dailyTarget = it)) },
                placeholder = "不填则不设目标",
                numeric = true,
                suffix = draft.segmentUnit,
                enabled = enabled,
            )
            FieldNote(text = targetHint(draft.dailyTarget, draft.segmentUnit, emptyList()), tone = NoteTone.INK)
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
            note = "长期目标、使用前进度、开始日期",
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
                Column(modifier = Modifier.fillMaxWidth().padding(bottom = NianjiDimens.SpaceM)) {
                    FieldLabel(title = "长期目标", optional = true)
                    NianjiTextField(
                        value = draft.longGoal,
                        onValueChange = { onChange(draft.copy(longGoal = it)) },
                        placeholder = "如 3",
                        numeric = true,
                        suffix = "部",
                        enabled = enabled,
                    )
                    val err = errors.messageFor(TaskField.LONG_GOAL)
                    FieldNote(text = if (err == null) largeNumberHint(draft.longGoal, "部") else null, tone = NoteTone.HELP)
                    FieldNote(text = err, tone = NoteTone.ERROR)
                }

                Column(modifier = Modifier.fillMaxWidth().padding(bottom = NianjiDimens.SpaceM)) {
                    FieldLabel(title = "使用前进度", bottomGap = NianjiDimens.SpaceS)
                    val booksInput: @Composable (Modifier) -> Unit = { mod ->
                        Column(modifier = mod, verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs)) {
                            Text(text = "已完成", fontSize = NianjiDimens.FsNote, color = colors.muted)
                            NianjiTextField(
                                value = draft.baselineBooks,
                                onValueChange = { onChange(draft.copy(baselineBooks = it)) },
                                placeholder = "0",
                                numeric = true,
                                suffix = "部",
                                enabled = enabled,
                            )
                        }
                    }
                    val progressInput: @Composable (Modifier) -> Unit = { mod ->
                        Column(modifier = mod, verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs)) {
                            Text(text = "这一轮已读", fontSize = NianjiDimens.FsNote, color = colors.muted)
                            NianjiTextField(
                                value = draft.baselineProgress,
                                onValueChange = { onChange(draft.copy(baselineProgress = it)) },
                                placeholder = "0",
                                numeric = true,
                                suffix = draft.segmentUnit,
                                enabled = enabled,
                            )
                        }
                    }
                    if (stacked) {
                        Column(verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceM)) {
                            booksInput(Modifier.fillMaxWidth())
                            progressInput(Modifier.fillMaxWidth())
                        }
                    } else {
                        Row(horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceM)) {
                            booksInput(Modifier.weight(1f))
                            progressInput(Modifier.weight(1f))
                        }
                    }
                    FieldNote(text = "这一轮还没开始填 0（从第1${draft.segmentUnit}起）", tone = NoteTone.HELP)
                    val baseErr = errors.messageFor(TaskField.BASELINE)
                    FieldNote(text = baseErr, tone = NoteTone.ERROR)
                    if (editMode && baselineDirty && baseErr == null) {
                        FieldNote(text = "点底部“保存”时将核对对已有记录的影响", tone = NoteTone.INFO)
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
            }
        }
    }
}

/** 固定品表单字段：绑定经与品，其余沿用普通日课字段且不开放子任务。 */
@Composable
fun FixedTaskFields(
    draft: CountFormDraft,
    selection: ScripturePickResult?,
    today: LocalDate,
    existingNames: List<String>,
    errors: List<FieldError>,
    editMode: Boolean = false,
    enabled: Boolean = true,
    startNote: String? = null,
    scheduleNote: String? = null,
    onChange: (CountFormDraft) -> Unit,
    onPickChapter: () -> Unit = {},
    onSchedule: () -> Unit,
    onStartDate: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val shape = RoundedCornerShape(NianjiDimens.RadiusField)

    Column(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.fillMaxWidth().padding(bottom = NianjiDimens.SpaceM)) {
            FieldLabel(title = "经与品")
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = NianjiDimens.FieldHeight)
                    .clip(shape)
                    .then(if (editMode) Modifier else Modifier.border(BorderStroke(0.5.dp, colors.control), shape))
                    .nianjiClickable(enabled = !editMode && enabled, role = Role.Button, onClick = onPickChapter)
                    .padding(horizontal = if (editMode) 0.dp else 14.dp, vertical = 10.dp),
                horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                val summary = if (selection == null) {
                    "选择经典与品"
                } else {
                    "${selection.title} · ${chapterLabel(selection.chapterOrdinal ?: 1, selection.chapterTitle.orEmpty(), selection.segmentUnit)}"
                }
                Text(
                    text = summary,
                    fontSize = NianjiDimens.FsValue,
                    color = if (selection == null) colors.placeholder else colors.text,
                    modifier = Modifier.weight(1f),
                )
                if (!editMode) {
                    NianjiIcon(glyph = NianjiIcons.Chevron, size = 18.dp, color = colors.muted)
                }
            }
            FieldNote(text = errors.messageFor(TaskField.SCRIPTURE), tone = NoteTone.ERROR)
        }
        CountTaskFields(
            draft = draft,
            today = today,
            existingNames = existingNames,
            errors = errors,
            fixed = true,
            enabled = enabled,
            startNote = startNote,
            scheduleNote = scheduleNote,
            onChange = onChange,
            onSchedule = onSchedule,
            onStartDate = onStartDate,
        )
    }
}
