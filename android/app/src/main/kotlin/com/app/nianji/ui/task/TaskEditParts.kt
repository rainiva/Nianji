package com.app.nianji.ui.task

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.app.nianji.application.GoalStart
import com.app.nianji.application.TaskView
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.ScheduleSpec
import com.app.nianji.domain.TaskKind
import com.app.nianji.presentation.EditConfirmAction
import com.app.nianji.presentation.EditDraft
import com.app.nianji.presentation.EditInitial
import com.app.nianji.presentation.FieldError
import com.app.nianji.presentation.ImpactButtonTone
import com.app.nianji.presentation.ImpactView
import com.app.nianji.presentation.TaskField
import com.app.nianji.presentation.archiveNote
import com.app.nianji.presentation.archivedSummary
import com.app.nianji.presentation.baselineChanged
import com.app.nianji.presentation.deleteNote
import com.app.nianji.presentation.deleteRequiresHold
import com.app.nianji.presentation.editActions
import com.app.nianji.presentation.editConfirmButton
import com.app.nianji.presentation.editConfirmTitle
import com.app.nianji.presentation.impactActions
import com.app.nianji.presentation.pauseActionRow
import com.app.nianji.presentation.pendingScheduleNote
import com.app.nianji.presentation.stackedAt
import com.app.nianji.presentation.startDateNote
import com.app.nianji.presentation.unarchiveNote
import com.app.nianji.ui.components.ActionRow
import com.app.nianji.ui.components.ConfirmSheetBody
import com.app.nianji.ui.components.FieldLabel
import com.app.nianji.ui.components.FieldNote
import com.app.nianji.ui.components.LoadFailure
import com.app.nianji.ui.components.NianjiModalSheet
import com.app.nianji.ui.components.NianjiOutlineWideButton
import com.app.nianji.ui.components.NianjiFogBox
import com.app.nianji.ui.components.NianjiPageHeader
import com.app.nianji.ui.components.isTopFogActive
import com.app.nianji.ui.components.nianjiFogSource
import com.app.nianji.ui.components.nianjiSpringOverscroll
import com.app.nianji.ui.components.rememberNianjiSpringOverscroll
import com.app.nianji.ui.components.NianjiPrimaryButton
import com.app.nianji.ui.components.NianjiSoftButton
import com.app.nianji.ui.components.NianjiTextField
import com.app.nianji.ui.components.NoteTone
import com.app.nianji.ui.components.SegmentOption
import com.app.nianji.ui.components.SegmentSwitch
import com.app.nianji.ui.components.nianjiFooterTopShadow
import com.app.nianji.ui.navigation.ScripturePickResult
import com.app.nianji.ui.record.ImpactPreview
import com.app.nianji.ui.record.ImpactTitle
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme

internal enum class TaskEditSheetKind {
    NONE,
    ARCHIVE,
    UNARCHIVE,
    DELETE,
    IMPACT,
    SCHEDULE,
    PAUSE,
}

@Composable
internal fun TaskEditFormBody(
    view: TaskView,
    initial: EditInitial,
    draft: EditDraft?,
    countDraft: CountFormDraft,
    sequenceDraft: SequenceFormDraft,
    selection: ScripturePickResult?,
    today: LocalDate,
    isArchived: Boolean,
    errors: List<FieldError>,
    enabled: Boolean,
    onCountChange: (CountFormDraft) -> Unit,
    onSequenceChange: (SequenceFormDraft) -> Unit,
    onSchedule: () -> Unit,
    onStartDate: () -> Unit,
    onAddSubtask: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val dateNote = startDateNote(
        if (initial.kind == TaskKind.SEQUENTIAL) sequenceDraft.activeFrom else countDraft.activeFrom,
        view.task.activeFrom,
    )
    val scheduleHint = pendingScheduleNote(view, today)

    when {
        isArchived -> {
            FieldLabel(title = "名称")
            NianjiTextField(
                value = if (initial.kind == TaskKind.SEQUENTIAL) sequenceDraft.name else countDraft.name,
                onValueChange = { value ->
                    if (initial.kind == TaskKind.SEQUENTIAL) onSequenceChange(sequenceDraft.copy(name = value))
                    else onCountChange(countDraft.copy(name = value))
                },
                placeholder = "日课名称",
                enabled = enabled,
            )
            FieldNote(text = errors.firstOrNull { it.field == TaskField.NAME }?.message, tone = NoteTone.ERROR)
            Text(
                text = archivedSummary(view),
                fontSize = NianjiDimens.FsNote,
                color = colors.muted,
                modifier = Modifier.padding(top = NianjiDimens.SpaceXs, bottom = NianjiDimens.SpaceM),
            )
        }

        initial.kind == TaskKind.SEQUENTIAL -> SequenceTaskFields(
            draft = sequenceDraft,
            selection = selection,
            today = today,
            existingNames = emptyList(),
            errors = errors,
            editMode = true,
            baselineDirty = draft != null && baselineChanged(draft),
            enabled = enabled,
            startNote = dateNote,
            scheduleNote = scheduleHint,
            onChange = onSequenceChange,
            onSchedule = onSchedule,
            onStartDate = onStartDate,
        )

        view.task.definition.fixedChapterId != null -> FixedTaskFields(
            draft = countDraft,
            selection = selection,
            today = today,
            existingNames = emptyList(),
            errors = errors,
            editMode = true,
            enabled = enabled,
            startNote = dateNote,
            scheduleNote = scheduleHint,
            onChange = onCountChange,
            onSchedule = onSchedule,
            onStartDate = onStartDate,
        )

        else -> CountTaskFields(
            draft = countDraft,
            today = today,
            existingNames = emptyList(),
            errors = errors,
            enabled = enabled,
            startNote = dateNote,
            scheduleNote = scheduleHint,
            onChange = onCountChange,
            onSchedule = onSchedule,
            onStartDate = onStartDate,
            onAddSubtask = onAddSubtask,
        )
    }
}

@Composable
internal fun TaskEditActionRows(
    view: TaskView,
    today: LocalDate,
    isArchived: Boolean,
    enabled: Boolean,
    onPauseClick: () -> Unit,
    onArchiveClick: () -> Unit,
    onUnarchiveClick: () -> Unit,
    onDeleteClick: () -> Unit,
) {
    val colors = NianjiTheme.colors
    Column(modifier = Modifier.fillMaxWidth().padding(top = NianjiDimens.SpaceL)) {
        Box(modifier = Modifier.fillMaxWidth().height(0.5.dp).background(colors.rule))
        if (!isArchived) {
            val pauseModel = pauseActionRow(view.activePause, today)
            ActionRow(title = pauseModel.title, note = pauseModel.note, enabled = enabled, onOpen = onPauseClick)
            Box(modifier = Modifier.fillMaxWidth().height(0.5.dp).background(colors.rule))
        }
        val actions = editActions(view, today)
        if (actions.archive) {
            ActionRow(title = "归档日课", note = archiveNote(view, today), enabled = enabled, onOpen = onArchiveClick)
        } else {
            ActionRow(title = "取消归档", note = unarchiveNote(view, today), enabled = enabled, onOpen = onUnarchiveClick)
        }
        if (actions.delete) {
            Box(modifier = Modifier.fillMaxWidth().height(0.5.dp).background(colors.rule))
            ActionRow(title = "删除日课", note = deleteNote(view.recordCount), danger = true, enabled = enabled, onOpen = onDeleteClick)
        }
    }
}

@Composable
internal fun TaskEditFooter(
    raised: Boolean,
    showGoalStart: Boolean,
    effectiveStartTitle: String,
    goalStart: GoalStart,
    onGoalStartChange: (GoalStart) -> Unit,
    unitLine: String?,
    sheetShown: Boolean,
    failure: String?,
    canRetry: Boolean,
    canSave: Boolean,
    busy: Boolean,
    onRetry: () -> Unit,
    onSave: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val stacked = stackedAt(NianjiTheme.fontScale)

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .nianjiFooterTopShadow(raised)
            .background(colors.paper)
            .navigationBarsPadding()
            .padding(start = NianjiDimens.Gutter, end = NianjiDimens.Gutter, top = 12.dp, bottom = 20.dp),
        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
    ) {
        if (showGoalStart) {
            val toggle: @Composable (Modifier) -> Unit = { mod ->
                SegmentSwitch(
                    options = listOf(
                        SegmentOption("明天起", GoalStart.TOMORROW.name),
                        SegmentOption("今天起", GoalStart.TODAY.name),
                    ),
                    selected = goalStart.name,
                    enabled = !busy,
                    compact = true,
                    onSelect = { onGoalStartChange(GoalStart.valueOf(it)) },
                    modifier = mod,
                )
            }
            if (stacked) {
                Column(verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS)) {
                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(text = effectiveStartTitle, fontSize = NianjiDimens.FsBody, fontWeight = FontWeight.Medium, color = colors.text)
                        Text(text = "不影响历史记录", fontSize = NianjiDimens.FsMeta, color = colors.muted)
                    }
                    toggle(Modifier.fillMaxWidth())
                }
            } else {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceM),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(text = effectiveStartTitle, fontSize = NianjiDimens.FsBody, fontWeight = FontWeight.Medium, color = colors.text)
                        Text(text = "不影响历史记录", fontSize = NianjiDimens.FsMeta, color = colors.muted)
                    }
                    toggle(Modifier.width(148.dp))
                }
            }
        }
        FieldNote(text = unitLine, tone = NoteTone.INFO, topGap = 0.dp)
        if (!sheetShown && failure != null) {
            if (canRetry) LoadFailure(message = failure, canRetry = !busy, onRetry = onRetry)
            else FieldNote(text = failure, tone = NoteTone.ERROR, topGap = 0.dp)
        }
        NianjiPrimaryButton(
            label = if (unitLine == null) "保存" else "仍然保存",
            enabled = canSave,
            onClick = onSave,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

@Composable
internal fun TaskEditSheetHost(
    sheetKind: TaskEditSheetKind,
    view: TaskView,
    today: LocalDate,
    currentSchedule: ScheduleSpec,
    confirmLine: String,
    impact: ImpactView?,
    canConfirmImpact: Boolean,
    busy: Boolean,
    failure: String?,
    canRetry: Boolean,
    onDismiss: () -> Unit,
    onScheduleConfirm: (ScheduleSpec) -> Unit,
    onSavePause: (LocalDate, LocalDate?) -> Unit,
    onClearPause: () -> Unit,
    onConfirmImpact: () -> Unit,
    onConfirmAction: () -> Unit,
    onRetry: () -> Unit,
) {
    if (sheetKind == TaskEditSheetKind.NONE) return
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val bg = when (sheetKind) {
        TaskEditSheetKind.IMPACT, TaskEditSheetKind.SCHEDULE, TaskEditSheetKind.PAUSE -> colors.paper
        else -> colors.surface
    }
    NianjiModalSheet(
        onDismissRequest = onDismiss,
        containerColor = bg,
        dismissible = !busy,
    ) {
        when (sheetKind) {
            TaskEditSheetKind.SCHEDULE -> ScheduleSheetContent(
                initial = currentSchedule,
                onConfirm = onScheduleConfirm,
                onCancel = onDismiss,
            )

            TaskEditSheetKind.PAUSE -> PauseSheetContent(
                today = today,
                existing = view.activePause,
                hasTodayRecord = view.lastRecordDate == today,
                busy = busy,
                failure = failure,
                onSave = onSavePause,
                onClearPause = onClearPause,
                onCancel = onDismiss,
            )

            TaskEditSheetKind.IMPACT -> {
                if (impact != null) {
                    val actions = impactActions(impact.needsReaffirmation)
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .verticalScroll(rememberScrollState())
                            .padding(
                                start = NianjiDimens.Gutter,
                                end = NianjiDimens.Gutter,
                                top = NianjiDimens.SpaceS,
                                bottom = 20.dp,
                            ),
                    ) {
                        Text(
                            text = view.task.definition.name,
                            fontFamily = fonts.name,
                            fontSize = NianjiDimens.FsNote,
                            color = colors.muted,
                            modifier = Modifier.padding(bottom = NianjiDimens.SpaceXs),
                        )
                        ImpactTitle(
                            title = impact.title,
                            subtitle = impact.subtitle,
                            modifier = Modifier.padding(bottom = NianjiDimens.SpaceM),
                        )
                        ImpactPreview(impact = impact, summaryBg = colors.surface)
                        if (failure != null) {
                            LoadFailure(
                                message = failure,
                                showRetry = canRetry,
                                canRetry = !busy,
                                onRetry = onRetry,
                                modifier = Modifier.padding(top = NianjiDimens.SpaceM),
                            )
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(top = NianjiDimens.SpaceL),
                            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                        ) {
                            if (actions.confirm.tone == ImpactButtonTone.SOLID) {
                                NianjiPrimaryButton(
                                    label = actions.confirm.label,
                                    fontSize = NianjiDimens.FsBody,
                                    enabled = !busy && canConfirmImpact,
                                    onClick = onConfirmImpact,
                                    modifier = Modifier.weight(1f),
                                )
                            } else {
                                NianjiOutlineWideButton(
                                    label = actions.confirm.label,
                                    minHeight = NianjiDimens.WideButtonHeight,
                                    enabled = !busy && canConfirmImpact,
                                    onClick = onConfirmImpact,
                                    modifier = Modifier.weight(1f),
                                )
                            }
                            NianjiSoftButton(
                                label = actions.back.label,
                                enabled = !busy,
                                onClick = onDismiss,
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                }
            }

            TaskEditSheetKind.ARCHIVE, TaskEditSheetKind.UNARCHIVE, TaskEditSheetKind.DELETE -> {
                val confirmAction = when (sheetKind) {
                    TaskEditSheetKind.ARCHIVE -> EditConfirmAction.ARCHIVE
                    TaskEditSheetKind.UNARCHIVE -> EditConfirmAction.UNARCHIVE
                    else -> EditConfirmAction.DELETE
                }
                ConfirmSheetBody(
                    title = editConfirmTitle(confirmAction, view.task.definition.name),
                    note = confirmLine,
                    confirmLabel = editConfirmButton(confirmAction),
                    danger = confirmAction == EditConfirmAction.DELETE,
                    hold = confirmAction == EditConfirmAction.DELETE && deleteRequiresHold(view.recordCount),
                    canAct = !busy,
                    failure = failure,
                    onCancel = { if (!busy) onDismiss() },
                    onConfirm = onConfirmAction,
                )
            }

            TaskEditSheetKind.NONE -> Unit
        }
    }
}

@Composable
internal fun TaskEditPageScaffold(
    scrollState: ScrollState,
    headerHeight: Dp,
    onHeaderHeight: (Dp) -> Unit,
    isArchived: Boolean,
    busy: Boolean,
    onBack: () -> Unit,
    bodyContent: @Composable ColumnScope.() -> Unit,
    footerContent: @Composable () -> Unit,
) {
    val colors = NianjiTheme.colors
    val overscroll = rememberNianjiSpringOverscroll()
    val topFog by remember { derivedStateOf { isTopFogActive(scrollState, overscroll) } }
    Column(modifier = Modifier.fillMaxSize().background(colors.paper).imePadding()) {
        NianjiFogBox(modifier = Modifier.weight(1f).fillMaxWidth()) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .nianjiFogSource(scrollState, overscroll)
                    .nianjiSpringOverscroll(overscroll)
                    .verticalScroll(scrollState)
                    .padding(horizontal = NianjiDimens.Gutter),
            ) {
                Spacer(modifier = Modifier.height(headerHeight + NianjiDimens.SpaceXs))
                bodyContent()
                Spacer(modifier = Modifier.height(NianjiDimens.SpaceM))
            }

            NianjiPageHeader(
                title = if (isArchived) "已归档的日课" else "编辑日课",
                onBack = onBack,
                canBack = !busy,
                fog = true,
                topFog = topFog,
                onHeaderHeight = onHeaderHeight,
            )
        }
        footerContent()
    }
}
