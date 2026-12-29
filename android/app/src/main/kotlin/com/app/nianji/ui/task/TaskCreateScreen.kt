package com.app.nianji.ui.task

import androidx.activity.compose.BackHandler
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.ScheduleSpec
import com.app.nianji.infrastructure.AppServices
import com.app.nianji.presentation.DEFAULT_COUNT_UNIT
import com.app.nianji.presentation.ErrorContext
import com.app.nianji.presentation.FIXED_DEFAULTS
import com.app.nianji.presentation.FieldError
import com.app.nianji.presentation.NewTaskKind
import com.app.nianji.presentation.TaskField
import com.app.nianji.presentation.buildFixedTask
import com.app.nianji.presentation.buildNewTask
import com.app.nianji.presentation.buildSequenceTask
import com.app.nianji.presentation.errorMessage
import com.app.nianji.presentation.kindHint
import com.app.nianji.presentation.taskErrorField
import com.app.nianji.ui.components.NianjiDatePickerDialog
import com.app.nianji.ui.components.NianjiHapticKind
import com.app.nianji.ui.components.NianjiModalSheet
import com.app.nianji.ui.components.NianjiFogBox
import com.app.nianji.ui.components.NianjiPageHeader
import com.app.nianji.ui.components.isTopFogActive
import com.app.nianji.ui.components.nianjiFogSource
import com.app.nianji.ui.components.nianjiSpringOverscroll
import com.app.nianji.ui.components.rememberNianjiSpringOverscroll
import com.app.nianji.ui.components.NianjiPrimaryButton
import com.app.nianji.ui.components.SegmentOption
import com.app.nianji.ui.components.SegmentSwitch
import com.app.nianji.ui.components.nianjiFooterTopShadow
import com.app.nianji.ui.components.rememberNianjiHaptics
import com.app.nianji.ui.navigation.NianjiNavigator
import com.app.nianji.ui.navigation.NianjiRoute
import com.app.nianji.ui.navigation.ScripturePickMode
import com.app.nianji.ui.navigation.ScripturePickResult
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/** 新建日课页：普通日课 / 顺序通读 / 固定品三段切换，通过保活 entryId 接收选经结果不丢草稿。 */
@Composable
fun TaskCreateScreen(
    services: AppServices,
    entryId: Long,
    navigator: NianjiNavigator,
    onBack: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val haptics = rememberNianjiHaptics()
    val scope = rememberCoroutineScope()
    val scrollState = rememberScrollState()

    var kind by remember { mutableStateOf(NewTaskKind.COUNT) }
    var countDraft by remember { mutableStateOf(CountFormDraft(unit = DEFAULT_COUNT_UNIT)) }
    var sequenceDraft by remember { mutableStateOf(SequenceFormDraft()) }
    var fixedDraft by remember {
        mutableStateOf(CountFormDraft(unit = FIXED_DEFAULTS.unit, dailyTarget = FIXED_DEFAULTS.dailyTarget))
    }
    var sequencePick by remember { mutableStateOf<ScripturePickResult?>(null) }
    var fixedPick by remember { mutableStateOf<ScripturePickResult?>(null) }
    var sequenceAutoName by remember { mutableStateOf("") }
    var fixedAutoName by remember { mutableStateOf("") }
    var nextSubtaskId by remember { mutableIntStateOf(0) }

    var today by remember { mutableStateOf<LocalDate>("") }
    var existingNames by remember { mutableStateOf<List<String>>(emptyList()) }
    var errors by remember { mutableStateOf<List<FieldError>>(emptyList()) }
    var failure by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var scheduleShown by remember { mutableStateOf(false) }
    var startDateShown by remember { mutableStateOf(false) }
    var headerHeight by remember { mutableStateOf(64.dp) }

    BackHandler(enabled = busy) {}

    LaunchedEffect(Unit) {
        try {
            val t = services.settings.today()
            today = t
            if (countDraft.activeFrom.isEmpty()) countDraft = countDraft.copy(activeFrom = t)
            if (sequenceDraft.activeFrom.isEmpty()) sequenceDraft = sequenceDraft.copy(activeFrom = t)
            if (fixedDraft.activeFrom.isEmpty()) fixedDraft = fixedDraft.copy(activeFrom = t)
            existingNames = services.tasks.listTasks().map { it.definition.name }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            failure = errorMessage(e, ErrorContext.LOAD)
        }
    }

    val deliveredPick = navigator.pendingScripturePick
    LaunchedEffect(deliveredPick, navigator.currentEntry?.id) {
        if (deliveredPick != null && deliveredPick.targetEntryId == entryId && navigator.currentEntry?.id == entryId) {
            val picked = navigator.consumeScripturePick(entryId) ?: return@LaunchedEffect
            if (picked.chapterId != null) {
                fixedPick = picked
                val chTitle = picked.chapterTitle.orEmpty()
                val nextName = if (fixedDraft.name.trim().isEmpty() || fixedDraft.name == fixedAutoName) {
                    chTitle
                } else {
                    fixedDraft.name
                }
                fixedAutoName = chTitle
                fixedDraft = fixedDraft.copy(name = nextName)
            } else {
                sequencePick = picked
                val nextName = if (sequenceDraft.name.trim().isEmpty() || sequenceDraft.name == sequenceAutoName) {
                    picked.title
                } else {
                    sequenceDraft.name
                }
                sequenceAutoName = picked.title
                sequenceDraft = sequenceDraft.copy(
                    name = nextName,
                    scriptureId = picked.scriptureId,
                    chapterCount = picked.chapterCount,
                    segmentUnit = picked.segmentUnit,
                )
            }
        }
    }

    fun revealErrors(list: List<FieldError>) {
        val inMore = list.any {
            it.field == TaskField.SUBTASKS || it.field == TaskField.LONG_GOAL ||
                it.field == TaskField.BASELINE || it.field == TaskField.ACTIVE_FROM
        }
        if (inMore) {
            when (kind) {
                NewTaskKind.COUNT -> countDraft = countDraft.copy(more = true)
                NewTaskKind.SEQUENTIAL -> sequenceDraft = sequenceDraft.copy(more = true)
                NewTaskKind.FIXED -> fixedDraft = fixedDraft.copy(more = true)
            }
        }
    }

    fun currentSchedule(): ScheduleSpec = when (kind) {
        NewTaskKind.COUNT -> countDraft.schedule
        NewTaskKind.SEQUENTIAL -> sequenceDraft.schedule
        NewTaskKind.FIXED -> fixedDraft.schedule
    }

    fun setSchedule(spec: ScheduleSpec) {
        when (kind) {
            NewTaskKind.COUNT -> countDraft = countDraft.copy(schedule = spec)
            NewTaskKind.SEQUENTIAL -> sequenceDraft = sequenceDraft.copy(schedule = spec)
            NewTaskKind.FIXED -> fixedDraft = fixedDraft.copy(schedule = spec)
        }
    }

    fun currentActiveFrom(): LocalDate = when (kind) {
        NewTaskKind.COUNT -> countDraft.activeFrom
        NewTaskKind.SEQUENTIAL -> sequenceDraft.activeFrom
        NewTaskKind.FIXED -> fixedDraft.activeFrom
    }

    fun setActiveFrom(date: LocalDate) {
        when (kind) {
            NewTaskKind.COUNT -> countDraft = countDraft.copy(activeFrom = date)
            NewTaskKind.SEQUENTIAL -> sequenceDraft = sequenceDraft.copy(activeFrom = date)
            NewTaskKind.FIXED -> fixedDraft = fixedDraft.copy(activeFrom = date)
        }
    }

    fun save() {
        if (busy || today.isEmpty()) return
        val result = when (kind) {
            NewTaskKind.COUNT -> buildNewTask(countDraft.toTaskForm())
            NewTaskKind.SEQUENTIAL -> buildSequenceTask(sequenceDraft.toSequenceForm())
            NewTaskKind.FIXED -> buildFixedTask(
                fixedDraft.toTaskForm(),
                fixedPick?.scriptureId,
                fixedPick?.chapterId,
            )
        }
        errors = result.errors
        failure = null
        val newTask = result.task
        if (newTask == null) {
            revealErrors(result.errors)
            return
        }
        busy = true
        scope.launch {
            try {
                services.tasks.createTask(newTask)
                haptics.perform(NianjiHapticKind.CONFIRM)
                onBack()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                val field = taskErrorField(e, newTask.goal.subtasks.isNotEmpty())
                val msg = errorMessage(e, ErrorContext.TASK)
                if (field == null) {
                    failure = msg
                } else {
                    val list = listOf(FieldError(field, msg))
                    errors = list
                    revealErrors(list)
                }
            } finally {
                busy = false
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.paper)
            .imePadding(),
    ) {
        val overscroll = rememberNianjiSpringOverscroll()
        val topFog by remember { derivedStateOf { isTopFogActive(scrollState, overscroll) } }
        NianjiFogBox(modifier = Modifier.weight(1f).fillMaxWidth()) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .nianjiFogSource(scrollState, overscroll)
                    .nianjiSpringOverscroll(overscroll)
                    .verticalScroll(scrollState)
                    .padding(horizontal = NianjiDimens.Gutter),
            ) {
                Spacer(modifier = Modifier.height(headerHeight + 4.dp))

                SegmentSwitch(
                    options = listOf(
                        SegmentOption("普通日课", NewTaskKind.COUNT.name),
                        SegmentOption("顺序通读", NewTaskKind.SEQUENTIAL.name),
                        SegmentOption("固定品", NewTaskKind.FIXED.name),
                    ),
                    selected = kind.name,
                    enabled = !busy,
                    onSelect = { next ->
                        kind = NewTaskKind.valueOf(next)
                        errors = emptyList()
                        failure = null
                    },
                )

                val hint = kindHint(kind)
                if (hint != null) {
                    Text(
                        text = hint,
                        fontSize = NianjiDimens.FsMeta,
                        color = colors.muted,
                        modifier = Modifier.padding(top = NianjiDimens.SpaceS, bottom = NianjiDimens.SpaceL),
                    )
                } else {
                    Spacer(modifier = Modifier.height(NianjiDimens.SpaceL))
                }

                val reduced = NianjiTheme.reducedMotion
                Crossfade(
                    targetState = kind,
                    animationSpec = tween(if (reduced) 0 else 160),
                    label = "taskKindCrossfade",
                ) { activeKind ->
                    when (activeKind) {
                        NewTaskKind.COUNT -> CountTaskFields(
                            draft = countDraft,
                            today = today,
                            existingNames = existingNames,
                            errors = errors,
                            enabled = !busy,
                            onChange = { countDraft = it },
                            onSchedule = { if (!busy) scheduleShown = true },
                            onStartDate = { if (!busy && today.isNotEmpty()) startDateShown = true },
                            onAddSubtask = {
                                countDraft = countDraft.copy(
                                    subtasks = countDraft.subtasks + SubtaskDraftRow(id = nextSubtaskId++),
                                )
                            },
                        )

                        NewTaskKind.SEQUENTIAL -> SequenceTaskFields(
                            draft = sequenceDraft,
                            selection = sequencePick,
                            today = today,
                            existingNames = existingNames,
                            errors = errors,
                            enabled = !busy,
                            onChange = { sequenceDraft = it },
                            onPickScripture = {
                                if (!busy) {
                                    navigator.push(
                                        NianjiRoute.ScripturePick(
                                            mode = ScripturePickMode.SCRIPTURE,
                                            callerEntryId = entryId,
                                        ),
                                    )
                                }
                            },
                            onSchedule = { if (!busy) scheduleShown = true },
                            onStartDate = { if (!busy && today.isNotEmpty()) startDateShown = true },
                        )

                        NewTaskKind.FIXED -> FixedTaskFields(
                            draft = fixedDraft,
                            selection = fixedPick,
                            today = today,
                            existingNames = existingNames,
                            errors = errors,
                            enabled = !busy,
                            onChange = { fixedDraft = it },
                            onPickChapter = {
                                if (!busy) {
                                    navigator.push(
                                        NianjiRoute.ScripturePick(
                                            mode = ScripturePickMode.CHAPTER,
                                            callerEntryId = entryId,
                                        ),
                                    )
                                }
                            },
                            onSchedule = { if (!busy) scheduleShown = true },
                            onStartDate = { if (!busy && today.isNotEmpty()) startDateShown = true },
                        )
                    }
                }

                Spacer(modifier = Modifier.height(16.dp))
            }

            NianjiPageHeader(
                title = "新建日课",
                onBack = onBack,
                canBack = !busy,
                fog = true,
                topFog = topFog,
                onHeaderHeight = { headerHeight = it },
            )
        }

        val raised = scrollState.canScrollForward
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .nianjiFooterTopShadow(raised)
                .background(colors.paper)
                .navigationBarsPadding()
                .padding(start = NianjiDimens.Gutter, end = NianjiDimens.Gutter, top = 12.dp, bottom = 20.dp),
        ) {
            if (failure != null) {
                Text(
                    text = failure!!,
                    fontSize = NianjiDimens.FsBody,
                    color = colors.danger,
                    modifier = Modifier.padding(bottom = NianjiDimens.SpaceM),
                )
            }
            NianjiPrimaryButton(
                label = "保存",
                enabled = !busy && today.isNotEmpty(),
                onClick = { save() },
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }

    if (scheduleShown) {
        NianjiModalSheet(
            onDismissRequest = { scheduleShown = false },
            containerColor = colors.paper,
        ) {
            ScheduleSheetContent(
                initial = currentSchedule(),
                onConfirm = { spec ->
                    setSchedule(spec)
                    scheduleShown = false
                },
                onCancel = { scheduleShown = false },
            )
        }
    }

    if (startDateShown && today.isNotEmpty()) {
        NianjiDatePickerDialog(
            initialDate = currentActiveFrom().ifEmpty { today },
            minDate = "2000-01-01",
            maxDate = today,
            onDismiss = { startDateShown = false },
            onConfirm = { picked ->
                setActiveFrom(picked)
                startDateShown = false
            },
        )
    }
}
