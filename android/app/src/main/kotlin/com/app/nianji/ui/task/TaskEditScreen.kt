package com.app.nianji.ui.task

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.app.nianji.application.GoalStart
import com.app.nianji.application.SequencePreview
import com.app.nianji.application.TaskEdit
import com.app.nianji.application.TaskView
import com.app.nianji.domain.Baseline
import com.app.nianji.domain.EVERY_DAY_SCHEDULE
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.RuleViolation
import com.app.nianji.domain.TaskKind
import com.app.nianji.domain.defaultArchiveDate
import com.app.nianji.infrastructure.AppServices
import com.app.nianji.presentation.EditConfirmAction
import com.app.nianji.presentation.EditDraft
import com.app.nianji.presentation.EditInitial
import com.app.nianji.presentation.ErrorContext
import com.app.nianji.presentation.FieldError
import com.app.nianji.presentation.ImpactView
import com.app.nianji.presentation.PauseActionMode
import com.app.nianji.presentation.TaskField
import com.app.nianji.presentation.UNIT_CHOICES
import com.app.nianji.presentation.afterBaselineSaved
import com.app.nianji.presentation.baselineImpactView
import com.app.nianji.presentation.buildTaskEdit
import com.app.nianji.presentation.editConfirmNote
import com.app.nianji.presentation.editInitial
import com.app.nianji.presentation.errorMessage
import com.app.nianji.presentation.isArchivedEdit
import com.app.nianji.presentation.pauseActionRow
import com.app.nianji.presentation.retryable
import com.app.nianji.presentation.showsBookChange
import com.app.nianji.presentation.taskErrorField
import com.app.nianji.ui.components.NianjiDatePickerDialog
import com.app.nianji.ui.components.NianjiHapticKind
import com.app.nianji.ui.components.NianjiPageHeader
import com.app.nianji.ui.components.rememberNianjiHaptics
import com.app.nianji.ui.navigation.ScripturePickResult
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

private enum class TaskEditRetryKind {
    LOAD,
    RELOAD_VIEW,
    SAVE,
    CONFIRM,
    REFRESH_IMPACT,
    ACTION,
    RESUME_MANUAL,
}

/** 编辑日课页：在修全量编辑 / 已归档只改名，配套生效日切换、单位确认与基线影响预览。 */
@Composable
fun TaskEditScreen(
    services: AppServices,
    taskId: String,
    expandMore: Boolean,
    onBack: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val haptics = rememberNianjiHaptics()
    val scope = rememberCoroutineScope()
    val scrollState = rememberScrollState()

    var view by remember(taskId) { mutableStateOf<TaskView?>(null) }
    var initial by remember(taskId) { mutableStateOf<EditInitial?>(null) }
    var countDraft by remember(taskId) { mutableStateOf(CountFormDraft(more = expandMore)) }
    var sequenceDraft by remember(taskId) { mutableStateOf(SequenceFormDraft(more = expandMore)) }
    var selection by remember(taskId) { mutableStateOf<ScripturePickResult?>(null) }
    var chapterTitles by remember(taskId) { mutableStateOf<List<String>>(emptyList()) }
    var today by remember(taskId) { mutableStateOf<LocalDate>("") }
    var nextRowId by remember(taskId) { mutableIntStateOf(0) }
    var goalStart by remember(taskId) { mutableStateOf(GoalStart.TOMORROW) }
    var unitConfirmed by remember(taskId) { mutableStateOf(false) }
    var unitLine by remember(taskId) { mutableStateOf<String?>(null) }
    var errors by remember(taskId) { mutableStateOf<List<FieldError>>(emptyList()) }
    var busy by remember(taskId) { mutableStateOf(false) }
    var failure by remember(taskId) { mutableStateOf<String?>(null) }
    var canRetry by remember(taskId) { mutableStateOf(false) }
    var retryKind by remember(taskId) { mutableStateOf(TaskEditRetryKind.LOAD) }
    var sheetKind by remember(taskId) { mutableStateOf(TaskEditSheetKind.NONE) }
    var archiveDate by remember(taskId) { mutableStateOf<LocalDate>("") }
    var confirmLine by remember(taskId) { mutableStateOf("") }
    var pendingPreview by remember(taskId) { mutableStateOf<SequencePreview?>(null) }
    var pendingEdit by remember(taskId) { mutableStateOf<TaskEdit?>(null) }
    var pendingBaseline by remember(taskId) { mutableStateOf<Baseline?>(null) }
    var impactView by remember(taskId) { mutableStateOf<ImpactView?>(null) }
    var impactStale by remember(taskId) { mutableStateOf(false) }
    var startDateShown by remember(taskId) { mutableStateOf(false) }
    var headerHeight by remember(taskId) { mutableStateOf(64.dp) }

    BackHandler(enabled = busy) {}

    fun markFailed(error: Throwable, kind: TaskEditRetryKind) {
        failure = errorMessage(error, ErrorContext.TASK_EDIT)
        canRetry = retryable(error, ErrorContext.TASK_EDIT)
        retryKind = kind
    }

    suspend fun reloadViewOnly() {
        val loadedView = services.tasks.getTask(taskId)
        today = services.settings.today()
        view = loadedView
    }

    fun reloadView() {
        if (busy) return
        busy = true
        failure = null
        canRetry = false
        scope.launch {
            try {
                reloadViewOnly()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                markFailed(e, TaskEditRetryKind.RELOAD_VIEW)
            } finally {
                busy = false
            }
        }
    }

    fun syncSavedBaseline(draft: EditDraft, baseline: Baseline) {
        val updated = afterBaselineSaved(draft, baseline)
        initial = updated.initial
        updated.sequence?.let { seq ->
            sequenceDraft = sequenceDraft.copy(
                baselineBooks = seq.baselineBooks,
                baselineProgress = seq.baselineProgress,
            )
        }
    }

    fun load() {
        scope.launch {
            busy = true
            failure = null
            canRetry = false
            try {
                val loadedView = services.tasks.getTask(taskId)
                val sid = loadedView.task.definition.scriptureId
                val scripture = if (sid == null) null else services.scriptures.getScripture(sid)
                val currentToday = services.settings.today()
                val init = editInitial(loadedView, scripture)
                today = currentToday
                initial = init
                if (init.count != null) {
                    val rows = init.count!!.subtasks.mapIndexed { idx, row ->
                        SubtaskDraftRow(id = idx, key = row.key, name = row.name, target = row.target)
                    }
                    nextRowId = rows.size
                    countDraft = CountFormDraft(
                        name = init.count!!.name,
                        unit = init.count!!.unit,
                        dailyTarget = init.count!!.dailyTarget,
                        longGoal = init.count!!.longGoal,
                        baseline = init.count!!.baseline,
                        activeFrom = init.count!!.activeFrom,
                        subtasks = rows,
                        schedule = init.count!!.schedule ?: EVERY_DAY_SCHEDULE,
                        customUnit = init.count!!.unit !in UNIT_CHOICES,
                        more = countDraft.more,
                    )
                }
                if (init.sequence != null) {
                    sequenceDraft = SequenceFormDraft(
                        name = init.sequence!!.name,
                        scriptureId = init.sequence!!.scriptureId,
                        chapterCount = init.sequence!!.chapterCount,
                        segmentUnit = init.sequence!!.segmentUnit,
                        dailyTarget = init.sequence!!.dailyTarget,
                        longGoal = init.sequence!!.longGoal,
                        baselineBooks = init.sequence!!.baselineBooks,
                        baselineProgress = init.sequence!!.baselineProgress,
                        activeFrom = init.sequence!!.activeFrom,
                        schedule = init.sequence!!.schedule ?: EVERY_DAY_SCHEDULE,
                        more = sequenceDraft.more,
                    )
                }
                if (scripture != null) {
                    val rec = scripture.scripture
                    val ch = rec.chapters.firstOrNull { it.id == loadedView.task.definition.fixedChapterId }
                    selection = ScripturePickResult(
                        scriptureId = rec.id,
                        title = rec.title,
                        segmentUnit = rec.segmentUnit,
                        chapterCount = rec.chapters.size,
                        chapterId = ch?.id,
                        chapterOrdinal = ch?.ordinal,
                        chapterTitle = ch?.title,
                    )
                    chapterTitles = rec.chapters.map { it.title }
                }
                view = loadedView
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                markFailed(e, TaskEditRetryKind.LOAD)
            } finally {
                busy = false
            }
        }
    }

    LaunchedEffect(taskId) { load() }

    fun buildDraft(): EditDraft? {
        val init = initial ?: return null
        return EditDraft(
            initial = init,
            count = if (init.kind == TaskKind.COUNT) countDraft.toTaskForm() else null,
            sequence = if (init.kind == TaskKind.SEQUENTIAL) sequenceDraft.toSequenceForm() else null,
            goalStart = goalStart,
            unitConfirmed = unitConfirmed,
        )
    }

    fun revealErrors(list: List<FieldError>) {
        val inMore = list.any {
            it.field == TaskField.SUBTASKS || it.field == TaskField.LONG_GOAL ||
                it.field == TaskField.BASELINE || it.field == TaskField.ACTIVE_FROM
        }
        if (inMore) {
            if (initial?.kind == TaskKind.SEQUENTIAL) sequenceDraft = sequenceDraft.copy(more = true)
            else countDraft = countDraft.copy(more = true)
        }
    }

    fun closeSheet() {
        sheetKind = TaskEditSheetKind.NONE
        pendingPreview = null
        pendingEdit = null
        pendingBaseline = null
        impactView = null
        impactStale = false
        failure = null
        canRetry = false
    }

    suspend fun fetchRefreshedImpact(target: Baseline) {
        val refreshed = services.sequences.previewBaseline(taskId, target)
        pendingPreview = refreshed
        impactView = baselineImpactView(refreshed, chapterTitles, sequenceDraft.segmentUnit)
        impactStale = false
        failure = "影响已更新，请再次确认"
        canRetry = false
    }

    fun refreshImpact() {
        val target = pendingBaseline ?: return
        if (busy) return
        busy = true
        failure = null
        canRetry = false
        scope.launch {
            try {
                fetchRefreshedImpact(target)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                pendingPreview = null
                impactStale = true
                markFailed(e, TaskEditRetryKind.REFRESH_IMPACT)
            } finally {
                busy = false
            }
        }
    }

    fun save() {
        val currentDraftBase = buildDraft() ?: return
        if (busy) return
        val nextConfirmed = unitConfirmed || unitLine != null
        unitConfirmed = nextConfirmed
        val workingDraft = currentDraftBase.copy(unitConfirmed = nextConfirmed)
        val res = buildTaskEdit(workingDraft, today)
        errors = res.errors
        unitLine = res.unitConfirmLine
        failure = null
        canRetry = false
        val edit = res.edit
        if (edit == null) {
            revealErrors(res.errors)
            return
        }
        busy = true
        scope.launch {
            try {
                val baseline = res.baseline
                if (baseline != null) {
                    val preview = services.sequences.previewBaseline(taskId, baseline)
                    if (preview.impact.requiresReaffirmation || showsBookChange(preview)) {
                        pendingPreview = preview
                        pendingEdit = edit
                        pendingBaseline = baseline
                        impactView = baselineImpactView(preview, chapterTitles, sequenceDraft.segmentUnit)
                        impactStale = false
                        sheetKind = TaskEditSheetKind.IMPACT
                        return@launch
                    }
                    services.sequences.confirmEdit(preview, false)
                    syncSavedBaseline(workingDraft, baseline)
                }
                services.tasks.editTask(taskId, edit)
                haptics.perform(NianjiHapticKind.CONFIRM)
                onBack()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                val field = taskErrorField(e, countDraft.subtasks.isNotEmpty())
                if (field == null) markFailed(e, TaskEditRetryKind.SAVE)
                else {
                    val list = listOf(FieldError(field, errorMessage(e, ErrorContext.TASK_EDIT)))
                    errors = list
                    revealErrors(list)
                }
            } finally {
                busy = false
            }
        }
    }

    fun confirmImpactSave() {
        val preview = pendingPreview ?: return
        val currentDraft = buildDraft() ?: return
        if (busy || impactStale) return
        busy = true
        failure = null
        canRetry = false
        scope.launch {
            var baselineApplied = false
            var stale = false
            try {
                services.sequences.confirmEdit(preview, preview.impact.requiresReaffirmation)
                baselineApplied = true
                preview.edit.baseline?.let { syncSavedBaseline(currentDraft, it) }
                pendingPreview = null
                pendingBaseline = null
                impactStale = false
                pendingEdit?.let {
                    services.tasks.editTask(taskId, it)
                    pendingEdit = null
                }
                haptics.perform(NianjiHapticKind.CONFIRM)
                closeSheet()
                onBack()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                val field = taskErrorField(e, countDraft.subtasks.isNotEmpty())
                if (field != null) {
                    closeSheet()
                    val list = listOf(FieldError(field, errorMessage(e, ErrorContext.TASK_EDIT)))
                    errors = list
                    revealErrors(list)
                } else if (baselineApplied) {
                    closeSheet()
                    markFailed(e, TaskEditRetryKind.SAVE)
                } else if (e is RuleViolation && e.code == "STALE_PREVIEW") {
                    stale = true
                    pendingPreview = null
                    impactStale = true
                    markFailed(e, TaskEditRetryKind.REFRESH_IMPACT)
                } else {
                    markFailed(e, TaskEditRetryKind.CONFIRM)
                }
            } finally {
                busy = false
            }
            val refreshTarget = pendingBaseline ?: preview.edit.baseline
            if (stale && refreshTarget != null) {
                busy = true
                try {
                    fetchRefreshedImpact(refreshTarget)
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Throwable) {
                    pendingPreview = null
                    impactStale = true
                    markFailed(e, TaskEditRetryKind.REFRESH_IMPACT)
                } finally {
                    busy = false
                }
            }
        }
    }

    fun resumeManual() {
        if (busy) return
        busy = true
        failure = null
        canRetry = false
        scope.launch {
            var resumed = false
            try {
                services.tasks.resumeTask(taskId)
                resumed = true
                reloadViewOnly()
                haptics.perform(NianjiHapticKind.CONFIRM)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                markFailed(e, if (resumed) TaskEditRetryKind.RELOAD_VIEW else TaskEditRetryKind.RESUME_MANUAL)
            } finally {
                busy = false
            }
        }
    }

    fun confirmSheetAction() {
        if (busy) return
        busy = true
        failure = null
        scope.launch {
            try {
                when (sheetKind) {
                    TaskEditSheetKind.ARCHIVE -> services.tasks.archiveTask(taskId, archiveDate)
                    TaskEditSheetKind.UNARCHIVE -> services.tasks.unarchiveTask(taskId)
                    TaskEditSheetKind.DELETE -> services.tasks.deleteTask(taskId)
                    else -> return@launch
                }
                haptics.perform(NianjiHapticKind.CONFIRM)
                closeSheet()
                onBack()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                markFailed(e, TaskEditRetryKind.ACTION)
            } finally {
                busy = false
            }
        }
    }

    fun retry() {
        when (retryKind) {
            TaskEditRetryKind.LOAD -> load()
            TaskEditRetryKind.RELOAD_VIEW -> reloadView()
            TaskEditRetryKind.SAVE -> save()
            TaskEditRetryKind.CONFIRM -> confirmImpactSave()
            TaskEditRetryKind.REFRESH_IMPACT -> refreshImpact()
            TaskEditRetryKind.ACTION -> confirmSheetAction()
            TaskEditRetryKind.RESUME_MANUAL -> resumeManual()
        }
    }

    val currentView = view
    val currentInitial = initial
    val isArchived = currentView != null && isArchivedEdit(currentView, today)
    val currentDraft = buildDraft()
    val previewResult = if (currentDraft != null && today.isNotEmpty()) buildTaskEdit(currentDraft, today) else null

    Column(modifier = Modifier.fillMaxSize().background(colors.paper).imePadding()) {
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(scrollState)
                    .padding(horizontal = NianjiDimens.Gutter),
            ) {
                Spacer(modifier = Modifier.height(headerHeight + 4.dp))

                if (currentView != null && currentInitial != null) {
                    TaskEditFormBody(
                        view = currentView,
                        initial = currentInitial,
                        draft = currentDraft,
                        countDraft = countDraft,
                        sequenceDraft = sequenceDraft,
                        selection = selection,
                        today = today,
                        isArchived = isArchived,
                        errors = errors,
                        enabled = !busy,
                        onCountChange = { updated ->
                            if (updated.unit != countDraft.unit) {
                                unitConfirmed = false
                                unitLine = null
                            }
                            countDraft = updated
                        },
                        onSequenceChange = { sequenceDraft = it },
                        onSchedule = { if (!busy) sheetKind = TaskEditSheetKind.SCHEDULE },
                        onStartDate = { if (!busy && today.isNotEmpty()) startDateShown = true },
                        onAddSubtask = {
                            countDraft = countDraft.copy(
                                subtasks = countDraft.subtasks + SubtaskDraftRow(id = nextRowId++),
                            )
                        },
                    )

                    TaskEditActionRows(
                        view = currentView,
                        today = today,
                        isArchived = isArchived,
                        enabled = !busy,
                        onPauseClick = {
                            if (busy) return@TaskEditActionRows
                            val pauseModel = pauseActionRow(currentView.activePause, today)
                            if (pauseModel.mode == PauseActionMode.RESUME_MANUAL) {
                                resumeManual()
                            } else {
                                failure = null
                                canRetry = false
                                sheetKind = TaskEditSheetKind.PAUSE
                            }
                        },
                        onArchiveClick = {
                            if (busy) return@TaskEditActionRows
                            archiveDate = defaultArchiveDate(currentView.lastRecordDate, today, currentView.task.activeFrom)
                            confirmLine = editConfirmNote(EditConfirmAction.ARCHIVE, currentView, archiveDate, today)
                            failure = null
                            canRetry = false
                            sheetKind = TaskEditSheetKind.ARCHIVE
                        },
                        onUnarchiveClick = {
                            if (busy) return@TaskEditActionRows
                            val refDate = currentView.task.archivedFrom ?: today
                            confirmLine = editConfirmNote(EditConfirmAction.UNARCHIVE, currentView, refDate, today)
                            failure = null
                            canRetry = false
                            sheetKind = TaskEditSheetKind.UNARCHIVE
                        },
                        onDeleteClick = {
                            if (busy) return@TaskEditActionRows
                            val refDate = currentView.task.archivedFrom ?: today
                            confirmLine = editConfirmNote(EditConfirmAction.DELETE, currentView, refDate, today)
                            failure = null
                            canRetry = false
                            sheetKind = TaskEditSheetKind.DELETE
                        },
                    )
                }

                Spacer(modifier = Modifier.height(16.dp))
            }

            NianjiPageHeader(
                title = if (isArchived) "已归档的日课" else "编辑日课",
                onBack = onBack,
                canBack = !busy,
                fog = true,
                topFog = scrollState.value > 2,
                onHeaderHeight = { headerHeight = it },
            )
        }

        TaskEditFooter(
            raised = scrollState.canScrollForward,
            showGoalStart = previewResult?.showGoalStart == true,
            effectiveStartTitle = previewResult?.effectiveStartTitle ?: "新目标生效",
            goalStart = goalStart,
            onGoalStartChange = { goalStart = it },
            unitLine = unitLine,
            sheetShown = sheetKind != TaskEditSheetKind.NONE,
            failure = failure,
            canRetry = canRetry,
            canSave = currentView != null && !busy,
            busy = busy,
            onRetry = { retry() },
            onSave = { save() },
        )
    }

    if (currentView != null) {
        TaskEditSheetHost(
            sheetKind = sheetKind,
            view = currentView,
            today = today,
            currentSchedule = if (currentInitial?.kind == TaskKind.SEQUENTIAL) sequenceDraft.schedule else countDraft.schedule,
            confirmLine = confirmLine,
            impact = impactView,
            canConfirmImpact = pendingPreview != null && !impactStale,
            busy = busy,
            failure = failure,
            canRetry = canRetry,
            onDismiss = { closeSheet() },
            onScheduleConfirm = { spec ->
                if (currentInitial?.kind == TaskKind.SEQUENTIAL) sequenceDraft = sequenceDraft.copy(schedule = spec)
                else countDraft = countDraft.copy(schedule = spec)
                closeSheet()
            },
            onSavePause = { start, resume ->
                if (busy) return@TaskEditSheetHost
                busy = true
                failure = null
                canRetry = false
                scope.launch {
                    var saved = false
                    try {
                        services.tasks.pauseTask(taskId, start, resume)
                        saved = true
                        haptics.perform(NianjiHapticKind.CONFIRM)
                        closeSheet()
                        reloadViewOnly()
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Throwable) {
                        if (saved) markFailed(e, TaskEditRetryKind.RELOAD_VIEW)
                        else failure = errorMessage(e, ErrorContext.TASK_EDIT)
                    } finally {
                        busy = false
                    }
                }
            },
            onClearPause = {
                val existingPause = currentView.activePause ?: return@TaskEditSheetHost
                if (busy) return@TaskEditSheetHost
                busy = true
                failure = null
                canRetry = false
                scope.launch {
                    var cleared = false
                    try {
                        if (existingPause.startDate > today) services.tasks.cancelPause(taskId)
                        else services.tasks.resumeTask(taskId)
                        cleared = true
                        haptics.perform(NianjiHapticKind.CONFIRM)
                        closeSheet()
                        reloadViewOnly()
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Throwable) {
                        if (cleared) markFailed(e, TaskEditRetryKind.RELOAD_VIEW)
                        else failure = errorMessage(e, ErrorContext.TASK_EDIT)
                    } finally {
                        busy = false
                    }
                }
            },
            onConfirmImpact = { confirmImpactSave() },
            onConfirmAction = { confirmSheetAction() },
            onRetry = { retry() },
        )
    }

    if (startDateShown && today.isNotEmpty()) {
        val currentStart = if (currentInitial?.kind == TaskKind.SEQUENTIAL) sequenceDraft.activeFrom else countDraft.activeFrom
        NianjiDatePickerDialog(
            initialDate = currentStart.ifEmpty { today },
            minDate = "2000-01-01",
            maxDate = today,
            onDismiss = { startDateShown = false },
            onConfirm = { picked ->
                if (currentInitial?.kind == TaskKind.SEQUENTIAL) sequenceDraft = sequenceDraft.copy(activeFrom = picked)
                else countDraft = countDraft.copy(activeFrom = picked)
                startDateShown = false
            },
        )
    }
}
