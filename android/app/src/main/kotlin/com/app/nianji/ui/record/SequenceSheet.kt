package com.app.nianji.ui.record

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.app.nianji.application.DayTask
import com.app.nianji.application.DayView
import com.app.nianji.application.SequencePreview
import com.app.nianji.domain.LocalDate
import com.app.nianji.infrastructure.AppServices
import com.app.nianji.presentation.ImpactButtonTone
import com.app.nianji.presentation.SequenceSheetContext
import com.app.nianji.presentation.SequenceSheetFlow
import com.app.nianji.presentation.SequenceSheetServices
import com.app.nianji.presentation.SequenceSheetState
import com.app.nianji.presentation.SequenceSheetView
import com.app.nianji.presentation.impactActions
import com.app.nianji.presentation.sequenceDeleteTitle
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.components.LoadFailure
import com.app.nianji.ui.components.NianjiHapticKind
import com.app.nianji.ui.components.NianjiOutlineWideButton
import com.app.nianji.ui.components.NianjiPrimaryButton
import com.app.nianji.ui.components.NianjiSoftButton
import com.app.nianji.ui.components.SheetDeleteConfirm
import com.app.nianji.ui.components.nianjiClickable
import com.app.nianji.ui.components.nianjiInlineActionClickable
import com.app.nianji.ui.components.rememberNianjiHaptics
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.launch

/** 顺序通读记录面板：绑定 SequenceSheetFlow 状态机，渲染编辑、影响预览、过期刷新与冲突态。 */
@Composable
fun SequenceSheetContent(
    services: AppServices,
    task: DayTask,
    date: LocalDate,
    today: LocalDate,
    titles: List<String>,
    scriptureTitle: String,
    session: Int,
    onBusyChange: (Boolean) -> Unit = {},
    onDone: (saved: Boolean, session: Int, taskId: String) -> Unit,
    onSwitchToFree: (date: LocalDate, scriptureId: String, session: Int) -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)
    val reduced = NianjiTheme.reducedMotion
    val haptics = rememberNianjiHaptics()
    val scope = rememberCoroutineScope()

    var sheetState by remember(session) { mutableStateOf<SequenceSheetState?>(null) }
    var showNextBook by remember(session) { mutableStateOf(false) }
    var nextBookToggleSeq by remember(session) { mutableStateOf(0) }

    val flow = remember(session) {
        SequenceSheetFlow(
            context = SequenceSheetContext(
                task = task,
                date = date,
                today = today,
                titles = titles,
                scriptureTitle = scriptureTitle,
                session = session,
            ),
            services = object : SequenceSheetServices {
                override suspend fun previewDay(taskId: String, date: LocalDate, quantity: Int): SequencePreview =
                    services.sequences.previewDay(taskId, date, quantity)

                override suspend fun confirmEdit(preview: SequencePreview, reaffirmed: Boolean) {
                    services.sequences.confirmEdit(preview, reaffirmed)
                }

                override suspend fun dayView(date: LocalDate): DayView =
                    services.days.dayView(date)
            },
            onDone = { saved, sid, taskId ->
                if (saved) haptics.perform(NianjiHapticKind.CONFIRM)
                onDone(saved, sid, taskId)
            },
            onChange = { next ->
                sheetState = next
                onBusyChange(next.busy)
                if (next.picker?.spansNextBook == true) showNextBook = true
            },
            onSwitchToFree = { targetDate, scriptureId ->
                onSwitchToFree(targetDate, scriptureId, session)
            },
        )
    }

    LaunchedEffect(session) {
        sheetState = flow.state
        flow.start()
    }
    DisposableEffect(session) {
        onDispose { flow.dispose() }
    }

    val current = sheetState ?: flow.state
    val inImpact = current.view == SequenceSheetView.IMPACT || current.view == SequenceSheetView.STALE
    val canSave = current.action.enabled && !current.busy && current.view == SequenceSheetView.EDIT

    val headerBlock: @Composable () -> Unit = {
        SequenceHeader(
            task = task,
            date = date,
            today = today,
            scriptureTitle = scriptureTitle,
            inImpact = inImpact,
            canDelete = task.actual != null && current.view == SequenceSheetView.EDIT,
            busy = current.busy,
            onDelete = { flow.requestDelete() },
            onClose = { flow.close() },
        )
    }

    val editorOrConflictBody: @Composable () -> Unit = {
        if (current.view == SequenceSheetView.CONFLICT) {
            Text(
                text = "这部经的顺序记录前后对不上，暂时不能修改",
                fontFamily = fonts.title,
                fontSize = NianjiDimens.FsSection,
                color = colors.text,
                modifier = Modifier.padding(bottom = NianjiDimens.SpaceM),
            )
            Text(text = "其他日课照常记录，已有记录都没有改动。", fontSize = NianjiDimens.FsBody, color = colors.text)
            Text(
                text = "可在设置里从备份恢复，或在帮助与反馈里告诉开发者。",
                fontSize = NianjiDimens.FsBody,
                color = colors.muted,
                modifier = Modifier.padding(top = NianjiDimens.SpaceS),
            )
            current.conflicts.forEach { line ->
                Text(
                    text = line,
                    fontSize = NianjiDimens.FsBody,
                    color = colors.muted,
                    modifier = Modifier.padding(top = NianjiDimens.SpaceM),
                )
            }
            if (current.failure != null) {
                LoadFailure(
                    message = current.failure!!,
                    showRetry = true,
                    canRetry = !current.busy,
                    onRetry = { scope.launch { flow.retryConflict() } },
                    modifier = Modifier.padding(top = NianjiDimens.SpaceM),
                )
            }
        } else {
            val editorAlpha by animateFloatAsState(
                targetValue = if (current.view == SequenceSheetView.CONFIRM_DELETE) 0f else 1f,
                animationSpec = tween(if (reduced) 0 else 180),
                label = "seqEditorAlpha",
            )
            Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                val confirmingDelete = current.view == SequenceSheetView.CONFIRM_DELETE
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .alpha(editorAlpha)
                        .then(if (confirmingDelete) Modifier.clearAndSetSemantics {} else Modifier),
                ) {
                    SequenceChapterGrid(
                        picker = current.picker,
                        totalChapters = titles.size,
                        unit = task.unit,
                        showNextBook = showNextBook,
                        userToggleSeq = nextBookToggleSeq,
                        enabled = !current.busy && current.view == SequenceSheetView.EDIT,
                        hasFailure = current.failure != null,
                        onToggleNextBook = {
                            val opening = !showNextBook
                            showNextBook = opening
                            if (opening) nextBookToggleSeq++
                        },
                        onSelectChip = { chip -> flow.selectChapter(chip) },
                    )

                    Spacer(modifier = Modifier.height(NianjiDimens.SpaceM))

                    SequenceSummaryAndStepper(
                        task = task,
                        state = current,
                        enabled = !current.busy && current.view == SequenceSheetView.EDIT,
                        onChangeText = { flow.changeQuantity(it) },
                        onStep = { delta -> flow.step(delta) },
                    )

                    Spacer(modifier = Modifier.height(NianjiDimens.SpaceL))
                    NianjiPrimaryButton(
                        label = if (current.busy) current.busyText else current.action.label,
                        enabled = canSave,
                        onClick = { scope.launch { flow.save() } },
                        modifier = Modifier.fillMaxWidth(),
                    )

                    if (current.failure != null && current.view != SequenceSheetView.CONFIRM_DELETE) {
                        LoadFailure(
                            message = current.failure!!,
                            showRetry = current.canRetry,
                            canRetry = !current.busy,
                            onRetry = { scope.launch { flow.retry() } },
                            modifier = Modifier.padding(top = NianjiDimens.SpaceM),
                        )
                    }
                }

                androidx.compose.animation.AnimatedVisibility(
                    visible = current.view == SequenceSheetView.CONFIRM_DELETE && task.actual != null,
                    enter = fadeIn(tween(if (reduced) 0 else 180)),
                    exit = fadeOut(tween(if (reduced) 0 else 120)),
                ) {
                    SheetDeleteConfirm(
                        title = sequenceDeleteTitle(date, today, task.actual ?: 0L, task.unit),
                        note = current.deleteNote,
                        canAct = !current.busy,
                        failure = current.failure,
                        onCancel = { scope.launch { flow.back() } },
                        onConfirm = { scope.launch { flow.remove() } },
                    )
                }
            }
        }
    }

    when {
        inImpact && current.impact != null -> {
            val impact = current.impact!!
            val actions = impactActions(impact.needsReaffirmation)
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = NianjiDimens.Gutter, end = NianjiDimens.Gutter, top = NianjiDimens.SpaceS, bottom = 28.dp),
            ) {
                headerBlock()
                ImpactTitle(
                    title = impact.title,
                    subtitle = impact.subtitle,
                    modifier = Modifier.padding(bottom = NianjiDimens.SpaceM),
                )
                if (current.view == SequenceSheetView.STALE) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(bottom = NianjiDimens.SpaceM)
                            .clip(RoundedCornerShape(NianjiDimens.RadiusField))
                            .background(colors.notice)
                            .padding(horizontal = 14.dp, vertical = 10.dp),
                        horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "这条记录刚在别处更新过，请重新查看影响",
                            fontSize = NianjiDimens.FsBody,
                            color = colors.text,
                            modifier = Modifier.weight(1f),
                        )
                        Box(
                            modifier = Modifier
                                .defaultMinSize(minWidth = NianjiDimens.MinTouch, minHeight = NianjiDimens.MinTouch)
                                .clip(RoundedCornerShape(NianjiDimens.RadiusField))
                                .nianjiClickable(enabled = !current.busy, role = Role.Button) {
                                    scope.launch { flow.refresh() }
                                }
                                .padding(horizontal = 8.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = "重新查看",
                                fontSize = NianjiDimens.FsBody,
                                fontWeight = FontWeight.Medium,
                                color = colors.ink,
                            )
                        }
                    }
                }
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .then(
                            if (stacked) Modifier.weight(1f, fill = false)
                            else Modifier.heightIn(max = 320.dp),
                        )
                        .verticalScroll(rememberScrollState()),
                ) {
                    ImpactPreview(
                        impact = impact,
                        dimmed = current.view == SequenceSheetView.STALE,
                        summaryBg = colors.surface,
                    )
                    if (current.view == SequenceSheetView.IMPACT && impact.needsReaffirmation) {
                        Box(
                            modifier = Modifier
                                .padding(top = NianjiDimens.SpaceS)
                                .nianjiInlineActionClickable(
                                    enabled = !current.busy,
                                    role = Role.Button,
                                    expandHorizontal = 8.dp,
                                    expandVertical = 6.dp,
                                ) { flow.switchToFree() },
                            contentAlignment = Alignment.CenterStart,
                        ) {
                            Text(text = "改用自由选品记录", fontSize = NianjiDimens.FsBody, color = colors.ink)
                        }
                    }
                }
                if (current.failure != null) {
                    LoadFailure(
                        message = current.failure!!,
                        showRetry = current.canRetry,
                        canRetry = !current.busy,
                        onRetry = { scope.launch { flow.retry() } },
                        modifier = Modifier.padding(top = NianjiDimens.SpaceM),
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth().padding(top = NianjiDimens.SpaceL),
                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                ) {
                    val confirmEnabled = !current.busy && current.view == SequenceSheetView.IMPACT
                    if (actions.confirm.tone == ImpactButtonTone.SOLID) {
                        NianjiPrimaryButton(
                            label = actions.confirm.label,
                            fontSize = NianjiDimens.FsBody,
                            enabled = confirmEnabled,
                            onClick = { scope.launch { flow.confirmImpact() } },
                            modifier = Modifier.weight(1f),
                        )
                    } else {
                        NianjiOutlineWideButton(
                            label = actions.confirm.label,
                            minHeight = NianjiDimens.WideButtonHeight,
                            enabled = confirmEnabled,
                            onClick = { scope.launch { flow.confirmImpact() } },
                            modifier = Modifier.weight(1f),
                        )
                    }
                    NianjiSoftButton(
                        label = actions.back.label,
                        enabled = !current.busy,
                        onClick = { scope.launch { flow.back() } },
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }

        stacked -> {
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
                    editorOrConflictBody()
                }
            }
        }

        else -> {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(start = NianjiDimens.Gutter, end = NianjiDimens.Gutter, top = NianjiDimens.SpaceS, bottom = 28.dp),
            ) {
                headerBlock()
                editorOrConflictBody()
            }
        }
    }
}
