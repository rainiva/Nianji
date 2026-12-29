package com.app.nianji.ui.record

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.app.nianji.application.DayTask
import com.app.nianji.application.RecordTarget
import com.app.nianji.domain.LocalDate
import com.app.nianji.infrastructure.AppServices
import com.app.nianji.presentation.EntryMode
import com.app.nianji.presentation.ErrorContext
import com.app.nianji.presentation.afterSaveText
import com.app.nianji.presentation.errorMessage
import com.app.nianji.presentation.panelPrefill
import com.app.nianji.presentation.panelTitle
import com.app.nianji.presentation.parseQuantity
import com.app.nianji.presentation.recordDeleteNote
import com.app.nianji.presentation.recordDeleteTitle
import com.app.nianji.presentation.retryable
import com.app.nianji.presentation.stackedAt
import com.app.nianji.presentation.subtaskSaveAction
import com.app.nianji.presentation.subtaskSum
import com.app.nianji.presentation.subtaskValues
import com.app.nianji.presentation.switchReplaceHint
import com.app.nianji.presentation.quantitySaveAction
import com.app.nianji.ui.components.HeaderIconButton
import com.app.nianji.ui.components.LoadFailure
import com.app.nianji.ui.components.LocalNianjiSheetDismiss
import com.app.nianji.ui.components.NianjiHapticKind
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.components.NianjiPrimaryButton
import com.app.nianji.ui.components.SegmentOption
import com.app.nianji.ui.components.SegmentSwitch
import com.app.nianji.ui.components.SheetDeleteConfirm
import com.app.nianji.ui.components.rememberNianjiHaptics
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

private enum class RecordWriteKind { SAVE, DELETE }

/** 数量与子项记录面板：总量与分项双草稿自由切换，右上角垃圾桶原地零跳动淡切删除确认。 */
@Composable
fun RecordSheetContent(
    services: AppServices,
    task: DayTask,
    date: LocalDate,
    today: LocalDate,
    savedTotal: Long,
    session: Int,
    onBusyChange: (Boolean) -> Unit = {},
    onDone: (saved: Boolean, session: Int, taskId: String) -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)
    val reduced = NianjiTheme.reducedMotion
    val density = LocalDensity.current
    val smoothDismiss = LocalNianjiSheetDismiss.current
    val haptics = rememberNianjiHaptics()
    val scope = rememberCoroutineScope()

    val prefill = remember(task.taskId, date, session) { panelPrefill(task) }
    var mode by remember(session) { mutableStateOf(prefill.mode) }
    var quantityText by remember(session) { mutableStateOf(prefill.quantityText) }
    var subtaskTexts by remember(session) { mutableStateOf(prefill.subtaskTexts) }
    var stageMinHeight by remember(session) { mutableStateOf(0.dp) }
    var confirmDelete by remember(session) { mutableStateOf(false) }
    var busy by remember(session) { mutableStateOf(false) }
    var failure by remember(session) { mutableStateOf<String?>(null) }
    var canRetry by remember(session) { mutableStateOf(false) }
    var lastWrite by remember(session) { mutableStateOf(RecordWriteKind.SAVE) }
    val directFocusRequester = remember { FocusRequester() }

    LaunchedEffect(session) {
        if (task.subtasks.isEmpty() && mode == EntryMode.DIRECT) {
            runCatching { directFocusRequester.requestFocus() }
        }
    }

    val parsedDirect = parseQuantity(quantityText, task.actual != null)
    val sum = subtaskSum(subtaskTexts)
    val saveAction = if (mode == EntryMode.SUBTASK) {
        subtaskSaveAction(date, today, sum, task.unit, task.actual != null)
    } else {
        quantitySaveAction(date, today, parsedDirect, task.unit, task.actual != null)
    }
    val canSave = saveAction.enabled && !busy && !confirmDelete
    val newDayTotal: Long? = if (mode == EntryMode.SUBTASK) {
        if (sum.total > 0L) sum.total else null
    } else {
        parsedDirect.value?.toLong()
    }

    fun target(): RecordTarget = RecordTarget(taskId = task.taskId, date = date, expected = task.version)

    fun runWrite(kind: RecordWriteKind, block: suspend () -> Unit) {
        if (busy) return
        busy = true
        onBusyChange(true)
        failure = null
        canRetry = false
        lastWrite = kind
        scope.launch {
            try {
                block()
                haptics.perform(NianjiHapticKind.CONFIRM)
                onDone(true, session, task.taskId)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                failure = errorMessage(e, ErrorContext.RECORD)
                canRetry = retryable(e, ErrorContext.RECORD)
            } finally {
                busy = false
                onBusyChange(false)
            }
        }
    }

    fun save() = runWrite(RecordWriteKind.SAVE) {
        if (mode == EntryMode.SUBTASK) {
            services.records.replaceDailySubtasks(target(), subtaskValues(task.subtasks, subtaskTexts))
        } else {
            val value = parsedDirect.value ?: return@runWrite
            services.records.setDailyQuantity(target(), value)
        }
    }

    fun remove() = runWrite(RecordWriteKind.DELETE) {
        services.records.deleteDailyRecord(target())
    }

    val editorAlpha by animateFloatAsState(
        targetValue = if (confirmDelete) 0f else 1f,
        animationSpec = tween(if (reduced) 0 else 180),
        label = "recordEditorAlpha",
    )
    val replaceHint = switchReplaceHint(task.mode, mode, date, today)

    val headerBlock: @Composable () -> Unit = {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.Top,
        ) {
            Column(
                modifier = Modifier
                    .weight(1f)
                    .padding(bottom = NianjiDimens.SpaceM),
                verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
            ) {
                Text(text = panelTitle(date), fontSize = NianjiDimens.FsNote, color = colors.muted)
                Text(text = task.name, fontFamily = fonts.name, fontSize = NianjiDimens.FsSection, color = colors.text)
            }
            Row(
                modifier = Modifier.layout { measurable, constraints ->
                    val placeable = measurable.measure(constraints)
                    val trim = 12.dp.roundToPx()
                    layout((placeable.width - trim).coerceAtLeast(0), (placeable.height - trim).coerceAtLeast(0)) {
                        placeable.placeRelative(0, -trim)
                    }
                },
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (task.actual != null && !confirmDelete) {
                    HeaderIconButton(
                        glyph = NianjiIcons.Trash,
                        contentDescription = "删除当天记录",
                        color = colors.muted,
                        enabled = !busy,
                        onClick = {
                            failure = null
                            canRetry = false
                            confirmDelete = true
                        },
                    )
                }
                HeaderIconButton(
                    glyph = NianjiIcons.Close,
                    contentDescription = "关闭",
                    color = colors.text,
                    enabled = !busy,
                    onClick = {
                        if (smoothDismiss != null) smoothDismiss { onDone(false, session, task.taskId) }
                        else onDone(false, session, task.taskId)
                    },
                )
            }
        }
    }

    val bodyBlock: @Composable () -> Unit = {
        Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .alpha(editorAlpha)
                    .then(if (confirmDelete) Modifier.clearAndSetSemantics {} else Modifier),
            ) {
                if (task.subtasks.isNotEmpty()) {
                    SegmentSwitch(
                        options = listOf(
                            SegmentOption("分项填写", EntryMode.SUBTASK.name),
                            SegmentOption("直接填总量", EntryMode.DIRECT.name),
                        ),
                        selected = mode.name,
                        enabled = !busy && !confirmDelete,
                        onSelect = { nextName ->
                            val next = EntryMode.valueOf(nextName)
                            if (next != mode && !busy && !confirmDelete) {
                                if (next == EntryMode.DIRECT && quantityText.trim().isEmpty()) {
                                    if (sum.error == null && sum.total > 0L) quantityText = sum.total.toString()
                                }
                                mode = next
                            }
                        },
                        modifier = Modifier.padding(bottom = NianjiDimens.SpaceM),
                    )
                }

                val lockHeight = task.subtasks.isNotEmpty() && !stacked
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .defaultMinSize(minHeight = if (lockHeight) stageMinHeight else 0.dp)
                        .onSizeChanged { sz ->
                            if (lockHeight) {
                                val h = with(density) { sz.height.toDp() }
                                if (h > stageMinHeight) stageMinHeight = h
                            }
                        },
                ) {
                    if (mode == EntryMode.DIRECT) {
                        DirectQuantitySection(
                            task = task,
                            date = date,
                            today = today,
                            quantityText = quantityText,
                            error = parsedDirect.error,
                            replaceHint = replaceHint,
                            enabled = !busy && !confirmDelete,
                            focusRequester = directFocusRequester,
                            onValueChange = { quantityText = it },
                        )
                    } else {
                        SubtaskQuantitySection(
                            task = task,
                            date = date,
                            today = today,
                            subtaskTexts = subtaskTexts,
                            replaceHint = replaceHint,
                            enabled = !busy && !confirmDelete,
                            onChangeAt = { idx, value ->
                                val updated = subtaskTexts.toMutableList()
                                if (idx in updated.indices) updated[idx] = value
                                subtaskTexts = updated
                            },
                            onFillAllTargets = {
                                subtaskTexts = task.subtasks.map { it.target.toString() }
                            },
                        )
                    }
                }

                if (failure != null && !confirmDelete) {
                    LoadFailure(
                        message = failure!!,
                        showRetry = canRetry,
                        canRetry = !busy,
                        onRetry = { if (lastWrite == RecordWriteKind.DELETE) remove() else save() },
                        modifier = Modifier.padding(top = NianjiDimens.SpaceM),
                    )
                }

                Spacer(modifier = Modifier.height(NianjiDimens.SpaceM))
                NianjiPrimaryButton(
                    label = saveAction.label,
                    enabled = canSave,
                    onClick = { save() },
                    modifier = Modifier.fillMaxWidth(),
                )
                Text(
                    text = afterSaveText(savedTotal, task.actual, newDayTotal, task.unit, false),
                    fontSize = NianjiDimens.FsNote,
                    color = colors.muted,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth().padding(top = NianjiDimens.SpaceS),
                )
            }

            androidx.compose.animation.AnimatedVisibility(
                visible = confirmDelete && task.actual != null,
                enter = fadeIn(tween(if (reduced) 0 else 180)),
                exit = fadeOut(tween(if (reduced) 0 else 120)),
            ) {
                val actualValue = task.actual ?: 0L
                SheetDeleteConfirm(
                    title = recordDeleteTitle(date, today, actualValue, task.unit),
                    note = recordDeleteNote(actualValue, task.unit),
                    canAct = !busy,
                    failure = failure,
                    onCancel = {
                        if (!busy) {
                            failure = null
                            canRetry = false
                            confirmDelete = false
                        }
                    },
                    onConfirm = { remove() },
                )
            }
        }
    }

    if (stacked) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = NianjiDimens.SpaceS, bottom = 28.dp),
        ) {
            Box(modifier = Modifier.fillMaxWidth().padding(horizontal = NianjiDimens.Gutter)) {
                headerBlock()
            }
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f, fill = false)
                    .verticalScroll(rememberScrollState())
                    .padding(start = NianjiDimens.Gutter, end = NianjiDimens.Gutter, bottom = NianjiDimens.SpaceS),
            ) {
                bodyBlock()
            }
        }
    } else {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = NianjiDimens.Gutter, end = NianjiDimens.Gutter, top = NianjiDimens.SpaceS, bottom = 28.dp),
        ) {
            headerBlock()
            bodyBlock()
        }
    }
}
