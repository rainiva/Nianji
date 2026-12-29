package com.app.nianji.ui.today

import android.content.Context
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.app.nianji.application.DayTask
import com.app.nianji.application.FreeDayLine
import com.app.nianji.application.RecordTarget
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.defaultArchiveDate
import com.app.nianji.infrastructure.AppServices
import com.app.nianji.presentation.ErrorContext
import com.app.nianji.presentation.LotusState
import com.app.nianji.presentation.QuickUndo
import com.app.nianji.presentation.archiveConfirm
import com.app.nianji.presentation.backupNoteIsError
import com.app.nianji.presentation.errorMessage
import com.app.nianji.presentation.freeSummaryLine
import com.app.nianji.presentation.freeSummaryRows
import com.app.nianji.presentation.quickUndoFailure
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.components.FieldNote
import com.app.nianji.ui.components.LocalNianjiSheetPortal
import com.app.nianji.ui.components.LotusMarkCanvas
import com.app.nianji.ui.components.NianjiHapticKind
import com.app.nianji.ui.components.NianjiHaptics
import com.app.nianji.ui.components.NianjiIcon
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.components.NianjiOutlineWideButton
import com.app.nianji.ui.components.NianjiPrimaryButton
import com.app.nianji.ui.components.NoteTone
import com.app.nianji.ui.components.QuickUndoBar
import com.app.nianji.ui.components.isScreenReaderActive
import com.app.nianji.ui.components.nianjiClickable
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
internal fun EmptyTodayBlock(
    busy: Boolean,
    restoreNotice: String?,
    onCreateTask: () -> Unit,
    onRestoreBackup: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 56.dp),
    ) {
        LotusMarkCanvas(
            state = LotusState.EMPTY,
            label = "还没有日课",
            markSize = 64.dp,
            seamColor = colors.paper,
        )
        Text(
            text = "从一项日课开始",
            fontFamily = fonts.title,
            fontSize = NianjiDimens.FsSection,
            color = colors.text,
            modifier = Modifier.padding(top = NianjiDimens.SpaceL, bottom = NianjiDimens.SpaceM),
        )
        Text(
            text = "建好每日功课，做完回来记一笔。",
            fontSize = NianjiDimens.FsValue,
            lineHeight = (NianjiDimens.FsValue.value * 1.7f).sp,
            color = colors.text,
            modifier = Modifier.padding(bottom = NianjiDimens.SpaceL),
        )
        NianjiPrimaryButton(
            label = "新建日课",
            enabled = !busy,
            onClick = onCreateTask,
            modifier = Modifier.fillMaxWidth(),
        )
        Spacer(modifier = Modifier.height(NianjiDimens.SpaceM))
        NianjiOutlineWideButton(
            label = "从备份恢复",
            enabled = !busy,
            onClick = onRestoreBackup,
        )
        if (restoreNotice != null) {
            FieldNote(
                text = restoreNotice,
                tone = if (backupNoteIsError(restoreNotice)) NoteTone.ERROR else NoteTone.INK,
                topGap = NianjiDimens.SpaceM,
            )
        }
    }
}

@Composable
internal fun TodayFreeSection(
    freeDays: List<FreeDayLine>,
    busy: Boolean,
    onOpenFree: (String) -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)
    val cardShape = RoundedCornerShape(NianjiDimens.RadiusCard)

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = NianjiDimens.SpaceM),
        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
    ) {
        Text(
            text = "今天的自由选品",
            fontSize = NianjiDimens.FsNote,
            color = colors.muted,
        )
        freeDays.forEach { line ->
            val rows = freeSummaryRows(line)
            val spoken = freeSummaryLine(line)
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = NianjiDimens.TodayCardMinHeight)
                    .clip(cardShape)
                    .background(colors.surface)
                    .border(BorderStroke(0.75.dp, colors.cardBorder), shape = cardShape)
                    .nianjiClickable(enabled = !busy, role = Role.Button) { onOpenFree(line.scriptureId) }
                    .semantics(mergeDescendants = true) { contentDescription = spoken }
                    .padding(horizontal = 14.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs, Alignment.CenterVertically),
            ) {
                if (stacked) {
                    Text(
                        text = rows.scriptureTitle,
                        fontFamily = fonts.name,
                        fontSize = NianjiDimens.FsName,
                        color = colors.text,
                        maxLines = 3,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = rows.countText,
                            fontSize = NianjiDimens.FsBody,
                            fontWeight = FontWeight.Medium,
                            color = colors.text,
                        )
                        NianjiIcon(glyph = NianjiIcons.Chevron, size = 15.dp, color = colors.muted)
                    }
                } else {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = rows.scriptureTitle,
                            fontFamily = fonts.name,
                            fontSize = NianjiDimens.FsName,
                            color = colors.text,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier
                                .weight(1f)
                                .padding(end = NianjiDimens.SpaceS),
                        )
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = rows.countText,
                                fontSize = NianjiDimens.FsBody,
                                fontWeight = FontWeight.Medium,
                                color = colors.text,
                                maxLines = 1,
                            )
                            NianjiIcon(glyph = NianjiIcons.Chevron, size = 15.dp, color = colors.muted)
                        }
                    }
                }
                if (rows.detail.isNotEmpty()) {
                    Text(
                        text = rows.detail,
                        fontSize = NianjiDimens.FsNote,
                        color = colors.muted,
                        maxLines = if (stacked) Int.MAX_VALUE else 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}

/** 今日页左滑「归档」流程的完整状态所有权与二次确认半屏面板。 */
@Stable
internal class TodayArchiveController(
    private val services: AppServices,
    private val scope: CoroutineScope,
    private val haptics: NianjiHaptics,
    private val isBusy: () -> Boolean,
    private val setActionBusy: (Boolean) -> Unit,
    private val setActionError: (String?) -> Unit,
    private val reload: suspend () -> Unit,
) {
    var candidate by mutableStateOf<DayTask?>(null)
        private set
    var archiveDate by mutableStateOf("")
        private set
    var archiveToday by mutableStateOf("")
        private set
    var lastRecordDate by mutableStateOf<LocalDate?>(null)
        private set
    var failure by mutableStateOf<String?>(null)
        private set

    fun clear() {
        candidate = null
        failure = null
    }

    fun request(task: DayTask) {
        if (isBusy()) return
        failure = null
        setActionBusy(true)
        scope.launch {
            try {
                val authoritativeToday = services.settings.today()
                val detail = services.tasks.getTask(task.taskId)
                archiveToday = authoritativeToday
                lastRecordDate = detail.lastRecordDate
                archiveDate = defaultArchiveDate(detail.lastRecordDate, authoritativeToday, detail.task.activeFrom)
                candidate = task
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                setActionError(errorMessage(e, ErrorContext.TASK_EDIT))
            } finally {
                setActionBusy(false)
            }
        }
    }

    fun confirm() {
        val target = candidate ?: return
        if (isBusy()) return
        setActionBusy(true)
        failure = null
        scope.launch {
            try {
                services.tasks.archiveTask(target.taskId, archiveDate)
                haptics.perform(NianjiHapticKind.CONFIRM)
                candidate = null
                reload()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                failure = errorMessage(e, ErrorContext.TASK_EDIT)
            } finally {
                setActionBusy(false)
            }
        }
    }
}

/** 今日页左滑归档居中轻提示框（1:1 对齐鸿蒙 showAlertDialog：单段正文 + 底部居中左右文字按钮，零跨窗口闪跳）。 */
@Composable
internal fun TodayArchiveConfirmHost(
    controller: TodayArchiveController,
    busy: Boolean,
) {
    val candidate = controller.candidate ?: return
    val portal = LocalNianjiSheetPortal.current
    val fullConfirm = archiveConfirm(
        name = candidate.name,
        archivedFrom = controller.archiveDate,
        today = controller.archiveToday,
        lastRecordDate = controller.lastRecordDate,
    )
    val failure = controller.failure

    val overlayContent: @Composable () -> Unit = {
        TodayArchiveCenterDialogOverlay(
            message = fullConfirm,
            failure = failure,
            busy = busy,
            onDismiss = { if (!busy) controller.clear() },
            onConfirm = { controller.confirm() },
        )
    }

    if (portal != null) {
        val ownerId = remember { portal.allocateId() }
        SideEffect {
            portal.setDialogOverlay(ownerId, overlayContent)
        }
        DisposableEffect(portal, ownerId) {
            onDispose { portal.clearDialogOverlay(ownerId) }
        }
    } else {
        overlayContent()
    }
}

@Composable
private fun TodayArchiveCenterDialogOverlay(
    message: String,
    failure: String?,
    busy: Boolean,
    onDismiss: () -> Unit,
    onConfirm: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val dark = NianjiTheme.dark
    val reduced = NianjiTheme.reducedMotion
    val reveal = remember { Animatable(if (reduced) 1f else 0f) }

    LaunchedEffect(Unit) {
        if (!reduced) {
            reveal.animateTo(1f, tween(durationMillis = 160, easing = FastOutSlowInEasing))
        }
    }

    BackHandler(enabled = true) {
        if (!busy) onDismiss()
    }

    val dialogShape = RoundedCornerShape(20.dp)
    Box(
        modifier = Modifier.fillMaxSize(),
        contentAlignment = Alignment.Center,
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .graphicsLayer { alpha = reveal.value }
                .background(colors.scrim)
                .pointerInput(Unit) {
                    awaitPointerEventScope {
                        while (true) {
                            val event = awaitPointerEvent(PointerEventPass.Final)
                            event.changes.forEach { it.consume() }
                        }
                    }
                }
                .pointerInput(busy) {
                    detectTapGestures { if (!busy) onDismiss() }
                },
        )
        Column(
            modifier = Modifier
                .padding(horizontal = 32.dp)
                .widthIn(max = 320.dp)
                .fillMaxWidth()
                .graphicsLayer {
                    val p = reveal.value
                    alpha = p
                    val s = 0.96f + 0.04f * p
                    scaleX = s
                    scaleY = s
                }
                .shadow(
                    elevation = if (dark) 18.dp else 14.dp,
                    shape = dialogShape,
                    ambientColor = colors.shadow,
                    spotColor = colors.shadow,
                )
                .clip(dialogShape)
                .background(colors.surface)
                .pointerInput(Unit) { detectTapGestures { } },
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 360.dp)
                    .verticalScroll(rememberScrollState())
                    .padding(start = 24.dp, end = 24.dp, top = 24.dp, bottom = 16.dp),
            ) {
                Text(
                    text = message,
                    fontSize = NianjiDimens.FsBody,
                    lineHeight = (NianjiDimens.FsBody.value * 1.6f).sp,
                    color = colors.text,
                    modifier = Modifier.fillMaxWidth(),
                )
                if (failure != null) {
                    FieldNote(text = failure, tone = NoteTone.ERROR, topGap = NianjiDimens.SpaceS)
                }
            }
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                        .clip(RoundedCornerShape(NianjiDimens.RadiusPill))
                        .nianjiClickable(enabled = !busy, role = Role.Button, onClick = onDismiss),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = "取消",
                        fontSize = NianjiDimens.FsBody,
                        color = if (busy) colors.muted.copy(alpha = 0.45f) else colors.muted,
                    )
                }
                Box(
                    modifier = Modifier
                        .width(0.5.dp)
                        .height(20.dp)
                        .background(colors.rule),
                )
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                        .clip(RoundedCornerShape(NianjiDimens.RadiusPill))
                        .nianjiClickable(enabled = !busy, role = Role.Button, onClick = onConfirm),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = "归档",
                        fontSize = NianjiDimens.FsBody,
                        fontWeight = FontWeight.Medium,
                        color = if (busy) colors.ink.copy(alpha = 0.45f) else colors.ink,
                    )
                }
            }
        }
    }
}

@Composable
internal fun AllOffPlanNotice() {
    val colors = NianjiTheme.colors
    Column(
        modifier = Modifier.fillMaxWidth().padding(vertical = NianjiDimens.SpaceM),
        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
    ) {
        Text(
            text = "今天没有安排计划内日课",
            fontSize = NianjiDimens.FsBody,
            fontWeight = FontWeight.Medium,
            color = colors.text,
        )
        Text(
            text = "展开下方分组可随时临时补记或恢复日课。",
            fontSize = NianjiDimens.FsNote,
            color = colors.muted,
        )
    }
}

/** 今日页快记撤销浮签状态机：负责定时淡出、重入重置与按版本安全撤销。 */
@Stable
internal class TodayUndoController(
    private val context: Context,
    private val services: AppServices,
    private val scope: CoroutineScope,
    private val haptics: NianjiHaptics,
    private val isBusy: () -> Boolean,
    private val setActionBusy: (Boolean) -> Unit,
    private val setActionError: (String?) -> Unit,
    private val reload: suspend () -> Unit,
) {
    var notice by mutableStateOf<QuickUndo?>(null)
        private set
    private var timerJob: Job? = null

    fun clear() {
        timerJob?.cancel()
        timerJob = null
        notice = null
    }

    fun show(next: QuickUndo) {
        clear()
        notice = next
        val holdMs = if (isScreenReaderActive(context)) 8000L else NianjiDimens.NOTICE_MS
        timerJob = scope.launch {
            delay(holdMs)
            if (notice == next) notice = null
        }
    }

    fun undo() {
        val target = notice ?: return
        if (isBusy()) return
        clear()
        setActionBusy(true)
        setActionError(null)
        scope.launch {
            try {
                services.records.deleteDailyRecord(
                    RecordTarget(taskId = target.taskId, date = target.date, expected = target.version),
                )
                haptics.perform(NianjiHapticKind.LIGHT)
                reload()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                setActionError(quickUndoFailure(e))
                reload()
            } finally {
                setActionBusy(false)
            }
        }
    }
}

@Composable
internal fun TodayUndoOverlay(
    undo: QuickUndo?,
    tabBarDp: Dp,
    onUndo: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val reduced = NianjiTheme.reducedMotion
    var renderedUndo by remember { mutableStateOf(undo) }
    if (undo != null) renderedUndo = undo
    AnimatedVisibility(
        visible = undo != null,
        enter = fadeIn(tween(if (reduced) 0 else 150)),
        exit = fadeOut(tween(if (reduced) 0 else 120)),
        modifier = modifier
            .navigationBarsPadding()
            .padding(
                start = NianjiDimens.TabGutter,
                end = NianjiDimens.TabGutter,
                bottom = tabBarDp + NianjiDimens.SpaceS,
            ),
    ) {
        val active = renderedUndo
        if (active != null) {
            QuickUndoBar(undo = active, onUndo = onUndo)
        }
    }
}
