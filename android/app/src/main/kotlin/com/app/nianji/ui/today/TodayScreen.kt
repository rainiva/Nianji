package com.app.nianji.ui.today

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.app.nianji.application.DayTask
import com.app.nianji.application.DayView
import com.app.nianji.application.RecordTarget
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.defaultArchiveDate
import com.app.nianji.infrastructure.AppContainer
import com.app.nianji.infrastructure.AppServices
import com.app.nianji.presentation.ErrorContext
import com.app.nianji.presentation.QuickUndo
import com.app.nianji.presentation.RowAction
import com.app.nianji.presentation.SheetKind
import com.app.nianji.presentation.SheetRequest
import com.app.nianji.presentation.TodayRead
import com.app.nianji.presentation.TodayReadPort
import com.app.nianji.presentation.backupNoteIsError
import com.app.nianji.presentation.errorMessage
import com.app.nianji.presentation.quickUndoFailure
import com.app.nianji.presentation.quickUndoOf
import com.app.nianji.presentation.tabBarHeight
import com.app.nianji.presentation.taskRow
import com.app.nianji.presentation.todayHeader
import com.app.nianji.presentation.todayPreviewHead
import com.app.nianji.presentation.withLunar
import com.app.nianji.ui.components.EdgeFog
import com.app.nianji.ui.components.FieldNote
import com.app.nianji.ui.components.FogEdge
import com.app.nianji.ui.components.LoadFailure
import com.app.nianji.ui.components.NianjiHapticKind
import com.app.nianji.ui.components.NoteTone
import com.app.nianji.ui.components.QuickUndoBar
import com.app.nianji.ui.components.isScreenReaderActive
import com.app.nianji.ui.components.rememberNianjiHaptics
import com.app.nianji.ui.navigation.MainTab
import com.app.nianji.ui.navigation.NianjiNavigator
import com.app.nianji.ui.navigation.NianjiRoute
import com.app.nianji.ui.record.DaySheetHost
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** 今日页：三类日课润玉轻卡、按目标直记 + 撤销浮签、左滑双圆钮、跨日界全入口校验与自由选品/回向。 */
@Composable
fun TodayScreen(
    container: AppContainer,
    services: AppServices,
    navigator: NianjiNavigator,
    restoreNotice: String?,
    onClearRestoreNotice: () -> Unit,
    onRequestRestoreBackup: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val reduced = NianjiTheme.reducedMotion
    val context = LocalContext.current
    val haptics = rememberNianjiHaptics()
    val scope = rememberCoroutineScope()

    val settings by container.settings.collectAsState()
    val dataVersion by container.dataVersion.collectAsState()
    val foregroundTick by container.foregroundTick.collectAsState()
    val widgetLaunch by container.widgetLaunch.collectAsState()

    val reader = remember(services) { TodayRead() }
    var view by remember { mutableStateOf<DayView?>(null) }
    var loadError by remember { mutableStateOf<String?>(null) }
    var actionError by remember { mutableStateOf<String?>(null) }
    var systemRestoreNotice by remember { mutableStateOf<String?>(null) }
    var noticeSerial by remember { mutableIntStateOf(0) }
    var dismissingNotice by remember { mutableStateOf(false) }
    var sheetBusy by remember { mutableStateOf(false) }
    var actionBusy by remember { mutableStateOf(false) }
    val busy = sheetBusy || actionBusy

    var menuExpanded by remember { mutableStateOf(false) }
    var revealedTaskId by remember { mutableStateOf<String?>(null) }
    var animateTaskId by remember { mutableStateOf<String?>(null) }
    var pendingAnimateId by remember { mutableStateOf<String?>(null) }
    var undoNotice by remember { mutableStateOf<QuickUndo?>(null) }
    var undoTimerJob by remember { mutableStateOf<Job?>(null) }
    var sheetRequest by remember { mutableStateOf<SheetRequest?>(null) }
    var sheetSerial by remember { mutableIntStateOf(0) }
    var archiveCandidate by remember { mutableStateOf<DayTask?>(null) }
    var archiveDate by remember { mutableStateOf("") }
    var archiveToday by remember { mutableStateOf("") }
    var archiveLastRecordDate by remember { mutableStateOf<LocalDate?>(null) }
    var archiveFailure by remember { mutableStateOf<String?>(null) }
    var headerHeight by remember { mutableStateOf(96.dp) }

    val listState = rememberLazyListState()
    val topFog by remember {
        derivedStateOf { listState.firstVisibleItemIndex > 0 || listState.firstVisibleItemScrollOffset > 6 }
    }
    val bottomFog by remember {
        derivedStateOf { listState.canScrollForward }
    }

    fun clearUndo() {
        undoTimerJob?.cancel()
        undoTimerJob = null
        undoNotice = null
    }

    fun showUndo(next: QuickUndo) {
        clearUndo()
        undoNotice = next
        val holdMs = if (isScreenReaderActive(context)) 8000L else NianjiDimens.NOTICE_MS
        undoTimerJob = scope.launch {
            delay(holdMs)
            if (undoNotice == next) undoNotice = null
        }
    }

    suspend fun reloadSuspend(animatedId: String? = null) {
        if (animatedId != null) pendingAnimateId = animatedId
        val reqNoticeSerial = ++noticeSerial
        try {
            val read = reader.read {
                object : TodayReadPort {
                    override suspend fun today(): LocalDate = services.settings.today()
                    override suspend fun dayView(date: LocalDate): DayView = services.days.dayView(date)
                }
            } ?: return
            if (view != null && view?.date != read.date) clearUndo()
            view = read
            loadError = null
            val nextAnim = pendingAnimateId
            pendingAnimateId = null
            animateTaskId = nextAnim
            val notice = try {
                services.backups.readSystemRestoreNotice()?.text
            } catch (e: CancellationException) {
                throw e
            } catch (_: Throwable) {
                null
            }
            if (reqNoticeSerial == noticeSerial) systemRestoreNotice = notice
            val launchReq = container.widgetLaunch.value
            if (launchReq != null && navigator.selectedTab == MainTab.TODAY && navigator.currentRoute == null) {
                val targetId = launchReq.taskId
                val targetTask = if (targetId.isNullOrEmpty()) null else read.tasks.firstOrNull { it.taskId == targetId && !it.archived }
                if (targetTask == null) {
                    container.consumeWidgetLaunch(launchReq.serial)
                } else if (!busy) {
                    container.consumeWidgetLaunch(launchReq.serial)
                    archiveCandidate = null
                    menuExpanded = false
                    revealedTaskId = null
                    clearUndo()
                    sheetRequest = SheetRequest(
                        id = ++sheetSerial,
                        kind = SheetKind.TASK,
                        date = read.date,
                        task = targetTask,
                        dayScriptureIds = read.freeDays.map { it.scriptureId },
                    )
                }
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            loadError = errorMessage(e, ErrorContext.LOAD)
        }
    }

    fun reload(animatedId: String? = null) {
        scope.launch { reloadSuspend(animatedId) }
    }

    LaunchedEffect(dataVersion, foregroundTick) {
        reloadSuspend()
    }

    val readyWidgetSerial = if (
        widgetLaunch != null && !busy &&
        navigator.selectedTab == MainTab.TODAY && navigator.currentRoute == null
    ) {
        widgetLaunch?.serial
    } else {
        null
    }
    LaunchedEffect(readyWidgetSerial) {
        if (readyWidgetSerial != null) reloadSuspend()
    }

    val reopenReq = navigator.pendingFreeReopen
    LaunchedEffect(reopenReq, navigator.currentRoute, navigator.selectedTab) {
        if (reopenReq != null &&
            reopenReq.targetTab == MainTab.TODAY &&
            navigator.selectedTab == MainTab.TODAY &&
            navigator.currentRoute == null
        ) {
            val target = navigator.consumeFreeReopen(MainTab.TODAY)
            if (target != null) {
                val dayIds = view?.freeDays?.map { it.scriptureId } ?: emptyList()
                sheetRequest = SheetRequest(
                    id = ++sheetSerial,
                    kind = SheetKind.FREE,
                    date = target.date,
                    scriptureId = target.scriptureId,
                    dayScriptureIds = dayIds,
                )
            }
        }
    }

    suspend fun stillToday(expectedDate: LocalDate): Boolean {
        val currentToday = services.settings.today()
        if (currentToday != expectedDate) {
            clearUndo()
            actionError = "已跨过今日日界，页面已刷新为新的一天"
            reloadSuspend()
            return false
        }
        return true
    }

    fun guardAndOpen(expectedDate: LocalDate, onVerified: () -> Unit) {
        if (busy) return
        actionBusy = true
        actionError = null
        revealedTaskId = null
        clearUndo()
        scope.launch {
            try {
                if (stillToday(expectedDate)) onVerified()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                actionError = errorMessage(e, ErrorContext.LOAD)
            } finally {
                actionBusy = false
            }
        }
    }

    fun openTaskSheet(taskId: String) {
        val current = view ?: return
        val task = current.tasks.firstOrNull { it.taskId == taskId } ?: return
        guardAndOpen(current.date) {
            sheetRequest = SheetRequest(
                id = ++sheetSerial,
                kind = SheetKind.TASK,
                date = current.date,
                task = task,
                dayScriptureIds = current.freeDays.map { it.scriptureId },
            )
        }
    }

    fun openFreeSheet(scriptureId: String? = null) {
        val current = view ?: return
        guardAndOpen(current.date) {
            sheetRequest = SheetRequest(
                id = ++sheetSerial,
                kind = SheetKind.FREE,
                date = current.date,
                scriptureId = scriptureId,
                dayScriptureIds = current.freeDays.map { it.scriptureId },
            )
        }
    }

    fun openNoteSheet() {
        val current = view ?: return
        guardAndOpen(current.date) {
            sheetRequest = SheetRequest(id = ++sheetSerial, kind = SheetKind.NOTE, date = current.date)
        }
    }

    fun recordTargetQuick(taskId: String) {
        val current = view ?: return
        val task = current.tasks.firstOrNull { it.taskId == taskId } ?: return
        if (busy) return
        if (taskRow(task).primaryAction != RowAction.RECORD_TARGET) {
            openTaskSheet(taskId)
            return
        }
        actionBusy = true
        actionError = null
        revealedTaskId = null
        scope.launch {
            try {
                if (!stillToday(current.date)) return@launch
                val version = services.recordTarget(task, current.date)
                haptics.perform(NianjiHapticKind.CONFIRM)
                if (version != null) showUndo(quickUndoOf(task, current.date, version))
                reloadSuspend(animatedId = taskId)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                actionError = errorMessage(e, ErrorContext.RECORD)
                reloadSuspend()
            } finally {
                actionBusy = false
            }
        }
    }

    fun undoQuickRecord() {
        val undo = undoNotice ?: return
        if (busy) return
        clearUndo()
        actionBusy = true
        actionError = null
        scope.launch {
            try {
                services.records.deleteDailyRecord(
                    RecordTarget(taskId = undo.taskId, date = undo.date, expected = undo.version),
                )
                haptics.perform(NianjiHapticKind.LIGHT)
                reloadSuspend()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                actionError = quickUndoFailure(e)
                reloadSuspend()
            } finally {
                actionBusy = false
            }
        }
    }

    fun resumePausedTask(taskId: String) {
        if (busy) return
        actionBusy = true
        actionError = null
        scope.launch {
            try {
                services.tasks.resumeTask(taskId)
                haptics.perform(NianjiHapticKind.CONFIRM)
                reloadSuspend()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                actionError = errorMessage(e, ErrorContext.TASK_EDIT)
            } finally {
                actionBusy = false
            }
        }
    }

    fun requestArchive(taskId: String) {
        val current = view ?: return
        val task = current.tasks.firstOrNull { it.taskId == taskId } ?: return
        if (busy) return
        revealedTaskId = null
        archiveFailure = null
        actionBusy = true
        scope.launch {
            try {
                val authoritativeToday = services.settings.today()
                val detail = services.tasks.getTask(taskId)
                archiveToday = authoritativeToday
                archiveLastRecordDate = detail.lastRecordDate
                archiveDate = defaultArchiveDate(detail.lastRecordDate, authoritativeToday, detail.task.activeFrom)
                archiveCandidate = task
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                actionError = errorMessage(e, ErrorContext.TASK_EDIT)
            } finally {
                actionBusy = false
            }
        }
    }

    fun confirmArchive() {
        val target = archiveCandidate ?: return
        if (busy) return
        actionBusy = true
        archiveFailure = null
        scope.launch {
            try {
                services.tasks.archiveTask(target.taskId, archiveDate)
                haptics.perform(NianjiHapticKind.CONFIRM)
                archiveCandidate = null
                reloadSuspend()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                archiveFailure = errorMessage(e, ErrorContext.TASK_EDIT)
            } finally {
                actionBusy = false
            }
        }
    }

    val currentView = view
    val nowReading = remember(currentView?.date, foregroundTick) { services.clockReading() }
    val previewHead = remember(nowReading, settings.dayStartHour) {
        todayPreviewHead(nowReading, settings.dayStartHour)
    }
    val header = remember(currentView, nowReading) {
        currentView?.let { todayHeader(it, nowReading) }
    }
    val lunarLines = remember(currentView?.date, settings.lunarMarks, header?.dateText) {
        if (currentView != null && settings.lunarMarks) {
            withLunar(listOf(header?.dateText ?: currentView.date), services.lunar.lunarOf(currentView.date))
        } else {
            null
        }
    }
    val plannedRows = remember(currentView) {
        currentView?.tasks?.filter { it.planned }?.map { taskRow(it) } ?: emptyList()
    }
    val offPlanTasks = remember(currentView) {
        currentView?.tasks?.filter { !it.planned } ?: emptyList()
    }
    val tabBarDp = tabBarHeight(NianjiDimens.TabBarHeight.value, NianjiDimens.FsMeta.value, NianjiTheme.fontScale).dp
    val navBottomInset = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()

    DaySheetHost(
        services = services,
        today = currentView?.date ?: "",
        request = sheetRequest,
        onRequestHandled = { sheetRequest = null },
        onSaved = { taskId -> reload(animatedId = taskId) },
        onBusyChange = { sheetBusy = it },
        onLoadError = { msg -> actionError = msg },
        onCreateScripture = { originDate ->
            navigator.push(NianjiRoute.ScriptureEdit(scriptureId = null, freeReopenDate = originDate))
        },
    ) {
        Box(modifier = Modifier.fillMaxSize().background(colors.paper)) {
            LazyColumn(
                state = listState,
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(
                    start = NianjiDimens.TabGutter,
                    end = NianjiDimens.TabGutter,
                    top = headerHeight + NianjiDimens.SpaceXs,
                    bottom = tabBarDp + navBottomInset + NianjiDimens.SpaceL,
                ),
                verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
            ) {
                if (actionError != null) {
                    item(key = "action-error") {
                        LoadFailure(
                            message = actionError!!,
                            showRetry = false,
                            modifier = Modifier.padding(bottom = NianjiDimens.SpaceXs),
                        )
                    }
                }

                if (restoreNotice != null && currentView != null && currentView.tasks.isNotEmpty()) {
                    item(key = "restore-notice") {
                        FieldNote(
                            text = restoreNotice,
                            tone = if (backupNoteIsError(restoreNotice)) NoteTone.ERROR else NoteTone.INK,
                            topGap = 0.dp,
                            modifier = Modifier.padding(bottom = NianjiDimens.SpaceXs),
                        )
                    }
                }

                when {
                    loadError != null -> item(key = "load-error") {
                        LoadFailure(message = loadError!!, onRetry = { reload() })
                    }

                    currentView != null && currentView.tasks.isEmpty() -> item(key = "empty-today") {
                        EmptyTodayBlock(
                            busy = busy,
                            restoreNotice = restoreNotice,
                            onCreateTask = {
                                onClearRestoreNotice()
                                navigator.push(NianjiRoute.TaskCreate)
                            },
                            onRestoreBackup = onRequestRestoreBackup,
                        )
                    }

                    currentView != null -> {
                        if (header?.allOffPlan == true) {
                            item(key = "all-off-plan") {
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
                        }

                        items(plannedRows, key = { it.taskId }) { row ->
                            SwipeableTaskRowCard(
                                row = row,
                                animate = row.taskId == animateTaskId,
                                busy = busy,
                                revealed = revealedTaskId == row.taskId,
                                onRevealChange = { open -> revealedTaskId = if (open) row.taskId else null },
                                onPrimary = { recordTargetQuick(row.taskId) },
                                onOpen = { openTaskSheet(row.taskId) },
                                onEdit = { navigator.push(NianjiRoute.TaskEdit(row.taskId)) },
                                onOrder = { navigator.push(NianjiRoute.TaskManage) },
                                onArchiveRequest = { requestArchive(row.taskId) },
                            )
                        }
                    }
                }

                if (loadError == null && offPlanTasks.isNotEmpty()) {
                    item(key = "off-plan-group") {
                        OffPlanGroup(
                            tasks = offPlanTasks,
                            allowResume = true,
                            busy = busy,
                            onOpenTask = { openTaskSheet(it) },
                            onResumeTask = { resumePausedTask(it) },
                        )
                    }
                }

                if (loadError == null && currentView != null && currentView.freeDays.isNotEmpty()) {
                    item(key = "free-section") {
                        TodayFreeSection(
                            freeDays = currentView.freeDays,
                            busy = busy,
                            onOpenFree = { scriptureId -> openFreeSheet(scriptureId) },
                        )
                    }
                }

                if (loadError == null && currentView != null && !currentView.note.isNullOrBlank()) {
                    item(key = "daily-note") {
                        DailyNoteStrip(
                            content = currentView.note!!,
                            busy = busy,
                            onOpen = { openNoteSheet() },
                            modifier = Modifier.padding(top = NianjiDimens.SpaceS),
                        )
                    }
                }
            }

            EdgeFog(
                edge = FogEdge.TOP,
                active = topFog,
                height = headerHeight + NianjiDimens.FogTail,
                modifier = Modifier.align(Alignment.TopCenter),
            )

            TodayHeaderSection(
                header = header,
                previewHead = previewHead,
                lunarLines = lunarLines,
                systemRestoreNotice = systemRestoreNotice,
                dismissingNotice = dismissingNotice,
                menuExpanded = menuExpanded,
                busy = busy,
                onMenuExpandedChange = { menuExpanded = it },
                onOpenFree = { openFreeSheet(null) },
                onCreateTask = {
                    onClearRestoreNotice()
                    navigator.push(NianjiRoute.TaskCreate)
                },
                onOpenNote = { openNoteSheet() },
                onOpenSettings = {
                    onClearRestoreNotice()
                    navigator.push(NianjiRoute.Settings)
                },
                onOpenMemorials = {
                    val date = currentView?.date ?: return@TodayHeaderSection
                    navigator.push(NianjiRoute.Memorials(date))
                },
                onDismissRestoreNotice = {
                    if (dismissingNotice) return@TodayHeaderSection
                    dismissingNotice = true
                    val dismissSeq = ++noticeSerial
                    scope.launch {
                        try {
                            services.backups.clearSystemRestoreNotice()
                            if (dismissSeq == noticeSerial) systemRestoreNotice = null
                        } catch (e: CancellationException) {
                            throw e
                        } catch (e: Throwable) {
                            actionError = errorMessage(e, ErrorContext.SETTINGS)
                        } finally {
                            dismissingNotice = false
                        }
                    }
                },
                onHeaderHeight = { headerHeight = it },
                modifier = Modifier.align(Alignment.TopCenter),
            )

            EdgeFog(
                edge = FogEdge.BOTTOM,
                active = bottomFog,
                height = tabBarDp + navBottomInset + NianjiDimens.FogTail,
                modifier = Modifier.align(Alignment.BottomCenter),
            )

            AnimatedVisibility(
                visible = undoNotice != null,
                enter = fadeIn(tween(if (reduced) 0 else 150)),
                exit = fadeOut(tween(if (reduced) 0 else 120)),
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .navigationBarsPadding()
                    .padding(
                        start = NianjiDimens.TabGutter,
                        end = NianjiDimens.TabGutter,
                        bottom = tabBarDp + NianjiDimens.SpaceS,
                    ),
            ) {
                val activeUndo = undoNotice
                if (activeUndo != null) {
                    QuickUndoBar(undo = activeUndo, onUndo = { undoQuickRecord() })
                }
            }
        }

        val candidate = archiveCandidate
        if (candidate != null) {
            TodayArchiveConfirmSheet(
                candidate = candidate,
                archiveDate = archiveDate,
                archiveToday = archiveToday,
                lastRecordDate = archiveLastRecordDate,
                busy = actionBusy,
                failure = archiveFailure,
                onDismiss = { archiveCandidate = null },
                onConfirm = { confirmArchive() },
            )
        }
    }
}
