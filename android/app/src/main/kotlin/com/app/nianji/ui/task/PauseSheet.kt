package com.app.nianji.ui.task

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.PauseSpan
import com.app.nianji.domain.addDays
import com.app.nianji.presentation.defaultPauseStart
import com.app.nianji.presentation.monthDay
import com.app.nianji.presentation.normalizePauseDates
import com.app.nianji.presentation.pausePreviewSentence
import com.app.nianji.ui.components.FieldNote
import com.app.nianji.ui.components.NianjiCard
import com.app.nianji.ui.components.NianjiCardRule
import com.app.nianji.ui.components.NianjiDatePickerDialog
import com.app.nianji.ui.components.NianjiIcon
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.components.NianjiPrimaryButton
import com.app.nianji.ui.components.NianjiSoftButton
import com.app.nianji.ui.components.NoteTone
import com.app.nianji.ui.components.SheetHeader
import com.app.nianji.ui.components.nianjiClickable
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme

private enum class PauseDatePickTarget {
    NONE,
    START,
    RESUME,
}

/** 暂停日课半屏面板：开始暂停日期 + 到期自动恢复开关 + 动态结论句 + 确认/恢复按钮。 */
@Composable
fun PauseSheetContent(
    today: LocalDate,
    existing: PauseSpan?,
    hasTodayRecord: Boolean,
    busy: Boolean,
    failure: String?,
    onSave: (startDate: LocalDate, resumeDate: LocalDate?) -> Unit,
    onClearPause: () -> Unit,
    onCancel: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val reduced = NianjiTheme.reducedMotion

    val initialStart = remember(today, existing, hasTodayRecord) {
        if (existing != null && existing.startDate >= today) existing.startDate
        else defaultPauseStart(hasTodayRecord, today)
    }
    var startDate by remember(initialStart) { mutableStateOf(initialStart) }
    var autoResume by remember(existing, initialStart) {
        mutableStateOf(existing != null && existing.resumeDate != null && existing.resumeDate!! > initialStart)
    }
    var resumeDate by remember(existing, initialStart) {
        mutableStateOf(
            if (existing != null && existing.resumeDate != null && existing.resumeDate!! > initialStart) {
                existing.resumeDate!!
            } else {
                addDays(initialStart, 7)
            },
        )
    }
    var pickerTarget by remember { mutableStateOf(PauseDatePickTarget.NONE) }

    val maxDate = remember(today) {
        val year = today.substring(0, 4).toInt() + 10
        "$year-12-31"
    }
    val startLabel = when (startDate) {
        today -> "${monthDay(startDate)}（今天）"
        addDays(today, 1) -> "${monthDay(startDate)}（明天）"
        else -> monthDay(startDate)
    }
    val clearLabel = if (existing != null && existing.startDate > today) "取消已安排暂停" else "立即恢复日课"

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(
                start = NianjiDimens.Gutter,
                end = NianjiDimens.Gutter,
                top = NianjiDimens.SpaceL,
                bottom = NianjiDimens.SpaceM,
            ),
    ) {
        SheetHeader(title = "暂停日课", onClose = onCancel, busy = busy)

        NianjiCard {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                    .nianjiClickable(enabled = !busy, role = Role.Button) {
                        pickerTarget = PauseDatePickTarget.START
                    }
                    .padding(horizontal = NianjiDimens.SpaceM, vertical = 14.dp),
                horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "开始暂停",
                    fontSize = NianjiDimens.FsValue,
                    color = colors.text,
                    modifier = Modifier.weight(1f),
                )
                Text(text = startLabel, fontSize = NianjiDimens.FsBody, color = colors.ink)
                NianjiIcon(glyph = NianjiIcons.Chevron, size = 18.dp, color = colors.muted)
            }

            NianjiCardRule(insetHorizontal = NianjiDimens.SpaceM)

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                    .padding(horizontal = NianjiDimens.SpaceM, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "到期自动恢复",
                    fontSize = NianjiDimens.FsValue,
                    color = colors.text,
                    modifier = Modifier.weight(1f),
                )
                Switch(
                    checked = autoResume,
                    enabled = !busy,
                    onCheckedChange = { checked ->
                        autoResume = checked
                        if (checked) {
                            resumeDate = normalizePauseDates(startDate, resumeDate) ?: addDays(startDate, 7)
                        }
                    },
                    colors = SwitchDefaults.colors(
                        checkedThumbColor = colors.onInk,
                        checkedTrackColor = colors.inkFill,
                        uncheckedThumbColor = colors.surface,
                        uncheckedTrackColor = colors.control,
                        uncheckedBorderColor = colors.control,
                    ),
                )
            }

            AnimatedVisibility(
                visible = autoResume,
                enter = fadeIn(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)) +
                    expandVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
                exit = fadeOut(tween(if (reduced) 0 else NianjiDimens.EXPAND_FADE_OUT_MS)) +
                    shrinkVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
            ) {
                Column(modifier = Modifier.fillMaxWidth()) {
                    NianjiCardRule(insetHorizontal = NianjiDimens.SpaceM)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                            .nianjiClickable(enabled = !busy, role = Role.Button) {
                                pickerTarget = PauseDatePickTarget.RESUME
                            }
                            .padding(horizontal = NianjiDimens.SpaceM, vertical = 14.dp),
                        horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "恢复日期",
                            fontSize = NianjiDimens.FsValue,
                            color = colors.text,
                            modifier = Modifier.weight(1f),
                        )
                        Text(text = monthDay(resumeDate), fontSize = NianjiDimens.FsBody, color = colors.ink)
                        NianjiIcon(glyph = NianjiIcons.Chevron, size = 18.dp, color = colors.muted)
                    }
                }
            }
        }

        Text(
            text = pausePreviewSentence(startDate, autoResume, if (autoResume) resumeDate else null, today),
            fontSize = NianjiDimens.FsNote,
            color = colors.muted,
            modifier = Modifier.padding(top = NianjiDimens.SpaceM),
        )

        FieldNote(text = failure, tone = NoteTone.ERROR)

        Spacer(modifier = Modifier.height(NianjiDimens.SpaceL))

        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
        ) {
            NianjiPrimaryButton(
                label = "确认暂停",
                enabled = !busy,
                onClick = { onSave(startDate, if (autoResume) resumeDate else null) },
                modifier = Modifier.fillMaxWidth(),
            )
            if (existing != null) {
                NianjiSoftButton(
                    label = clearLabel,
                    enabled = !busy,
                    onClick = onClearPause,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }

    when (pickerTarget) {
        PauseDatePickTarget.START -> {
            NianjiDatePickerDialog(
                initialDate = startDate,
                minDate = today,
                maxDate = maxDate,
                onDismiss = { pickerTarget = PauseDatePickTarget.NONE },
                onConfirm = { picked ->
                    startDate = if (picked < today) today else picked
                    val normalized = normalizePauseDates(startDate, resumeDate)
                    if (normalized != null) resumeDate = normalized
                    pickerTarget = PauseDatePickTarget.NONE
                },
            )
        }

        PauseDatePickTarget.RESUME -> {
            val minResume = addDays(startDate, 1)
            NianjiDatePickerDialog(
                initialDate = if (resumeDate > startDate) resumeDate else minResume,
                minDate = minResume,
                maxDate = maxDate,
                onDismiss = { pickerTarget = PauseDatePickTarget.NONE },
                onConfirm = { picked ->
                    resumeDate = if (picked <= startDate) minResume else picked
                    pickerTarget = PauseDatePickTarget.NONE
                },
            )
        }

        PauseDatePickTarget.NONE -> Unit
    }
}
