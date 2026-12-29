package com.app.nianji.ui.today

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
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
import androidx.compose.ui.unit.dp
import com.app.nianji.application.DayView
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.practiceDate
import com.app.nianji.infrastructure.AppContainer
import com.app.nianji.infrastructure.AppServices
import com.app.nianji.presentation.ErrorContext
import com.app.nianji.presentation.RowAction
import com.app.nianji.presentation.SheetKind
import com.app.nianji.presentation.SheetRequest
import com.app.nianji.presentation.TodayRead
import com.app.nianji.presentation.TodayReadPort
import com.app.nianji.presentation.backupNoteIsError
import com.app.nianji.presentation.errorMessage
import com.app.nianji.presentation.moveItem
import com.app.nianji.presentation.quickUndoOf
import com.app.nianji.presentation.tabBarHeight
import com.app.nianji.presentation.taskRow
import com.app.nianji.presentation.todayHeader
import com.app.nianji.presentation.todayPreviewHead
import com.app.nianji.presentation.todayReorder
import com.app.nianji.presentation.withLunar
import com.app.nianji.ui.components.EdgeFog
import com.app.nianji.ui.components.FieldNote
import com.app.nianji.ui.components.FogEdge
import com.app.nianji.ui.components.LoadFailure
import com.app.nianji.ui.components.NianjiFogBox
import com.app.nianji.ui.components.NianjiHapticKind
import com.app.nianji.ui.components.NoteTone
import com.app.nianji.ui.components.dragReorderContainer
import com.app.nianji.ui.components.dragReorderItem
import com.app.nianji.ui.components.isTopFogActive
import com.app.nianji.ui.components.nianjiFogSource
import com.app.nianji.ui.components.nianjiSpringOverscroll
import com.app.nianji.ui.components.rememberDragReorderState
import com.app.nianji.ui.components.rememberNianjiHaptics
import com.app.nianji.ui.components.rememberNianjiSpringOverscroll
import com.app.nianji.ui.navigation.MainTab
import com.app.nianji.ui.navigation.NianjiNavigator
import com.app.nianji.ui.navigation.NianjiRoute
import com.app.nianji.ui.record.DaySheetHost
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/** 今日页：三类日课润玉轻卡、按目标直记 + 撤销浮签、左滑双圆钮、跨日界全入口校验与自由选品/回向。 */
@Composable
fun TodayScreen(
    container: AppContainer,
    services: AppServices,
    navigator: NianjiNavigator,
    active: Boolean = true,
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
    var dragOrder by remember { mutableStateOf<List<String>?>(null) }
    var animateTaskId by remember { mutableStateOf<String?>(null) }
    var pendingAnimateId by remember { mutableStateOf<String?>(null) }
    var sheetRequest by remember { mutableStateOf<SheetRequest?>(null) }
    var sheetSerial by remember { mutableIntStateOf(0) }
    var headerHeight by remember { mutableStateOf(96.dp) }

    val listState = rememberLazyListState()
    val overscroll = rememberNianjiSpringOverscroll()
    val topFog by remember { derivedStateOf { isTopFogActive(listState, overscroll) } }
    val bottomFog by remember { derivedStateOf { listState.canScrollForward } }

    var dragInProgress by remember { mutableStateOf(false) }
    var reorderPending by remember { mutableStateOf(false) }

    lateinit var reloadSuspend: suspend (String?) -> Unit

    val undoController = remember(context, services, scope, haptics) {
        TodayUndoController(
            context = context,
            services = services,
            scope = scope,
            haptics = haptics,
            isBusy = { sheetBusy || actionBusy },
            setActionBusy = { actionBusy = it },
            setActionError = { actionError = it },
            reload = { reloadSuspend(null) },
        )
    }

    val archiveController = remember(services, scope, haptics) {
        TodayArchiveController(
            services = services,
            scope = scope,
            haptics = haptics,
            isBusy = { sheetBusy || actionBusy },
            setActionBusy = { actionBusy = it },
            setActionError = { actionError = it },
            reload = { reloadSuspend(null) },
        )
    }

    reloadSuspend = { animatedId ->
        if (animatedId != null) pendingAnimateId = animatedId
        val reqNoticeSerial = ++noticeSerial
        try {
            val read = reader.read {
                object : TodayReadPort {
                    override suspend fun today(): LocalDate = services.settings.today()
                    override suspend fun dayView(date: LocalDate): DayView = services.days.dayView(date)
                }
            }
            if (read != null) {
                if (view != null && view?.date != read.date) undoController.clear()
                view = read
                if (!dragInProgress && !reorderPending) dragOrder = null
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
                    } else if (!(sheetBusy || actionBusy)) {
                        container.consumeWidgetLaunch(launchReq.serial)
                        archiveController.clear()
                        menuExpanded = false
                        revealedTaskId = null
                        undoController.clear()
                        sheetRequest = SheetRequest(
                            id = ++sheetSerial,
                            kind = SheetKind.TASK,
                            date = read.date,
                            task = targetTask,
                            dayScriptureIds = read.freeDays.map { it.scriptureId },
                        )
                    }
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

    var loadedStamp by remember { mutableStateOf<Pair<Long, Long>?>(null) }
    val currentStamp = dataVersion to foregroundTick
    LaunchedEffect(active, currentStamp) {
        if (active && loadedStamp != currentStamp) {
            reloadSuspend(null)
            if (loadError == null) loadedStamp = currentStamp
        }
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
        if (readyWidgetSerial != null) reloadSuspend(null)
    }

    LaunchedEffect(active, busy, navigator.currentRoute) { if (!active || busy || navigator.currentRoute != null) menuExpanded = false }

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

    fun isStillTodaySync(expectedDate: LocalDate): Boolean =
        practiceDate(services.clock.localNow(), container.settings.value.dayStartHour) == expectedDate

    suspend fun stillToday(expectedDate: LocalDate): Boolean {
        val currentToday = services.settings.today()
        if (currentToday != expectedDate) {
            undoController.clear()
            actionError = "已跨过今日日界，页面已刷新为新的一天"
            reloadSuspend(null)
            return false
        }
        return true
    }

    fun guardAndOpen(expectedDate: LocalDate, onVerified: () -> Unit) {
        if (busy) return
        actionError = null
        revealedTaskId = null
        undoController.clear()
        if (isStillTodaySync(expectedDate)) {
            onVerified()
            return
        }
        actionBusy = true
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
                if (version != null) undoController.show(quickUndoOf(task, current.date, version))
                reloadSuspend(taskId)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                actionError = errorMessage(e, ErrorContext.RECORD)
                reloadSuspend(null)
            } finally {
                actionBusy = false
            }
        }
    }

    fun resumePausedTask(taskId: String) {
        if (busy) return
        revealedTaskId = null
        actionBusy = true
        actionError = null
        scope.launch {
            try {
                services.tasks.resumeTask(taskId)
                haptics.perform(NianjiHapticKind.CONFIRM)
                reloadSuspend(null)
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
        val task = view?.tasks?.firstOrNull { it.taskId == taskId } ?: return
        revealedTaskId = null
        archiveController.request(task)
    }

    val currentView = view
    val nowReading = remember(currentView?.date, foregroundTick) { services.clockReading() }
    val previewHead = remember(nowReading, settings.dayStartHour) { todayPreviewHead(nowReading, settings.dayStartHour) }
    val header = remember(currentView, nowReading) { currentView?.let { todayHeader(it, nowReading) } }
    val lunarLines = remember(currentView?.date, settings.lunarMarks, header?.dateText) {
        if (currentView != null && settings.lunarMarks) withLunar(listOf(header?.dateText ?: currentView.date), services.lunar.lunarOf(currentView.date)) else null
    }
    val basePlannedRows = remember(currentView) { currentView?.tasks?.filter { it.planned }?.map { taskRow(it) } ?: emptyList() }
    val plannedRows = remember(basePlannedRows, dragOrder) {
        val custom = dragOrder
        if (custom == null || custom.size != basePlannedRows.size) {
            basePlannedRows
        } else {
            val byId = basePlannedRows.associateBy { it.taskId }
            val ordered = custom.mapNotNull { byId[it] }
            if (ordered.size == basePlannedRows.size) ordered else basePlannedRows
        }
    }
    val plannedKeys = remember(plannedRows) { plannedRows.map { it.taskId } }
    val dragState = rememberDragReorderState(
        listState = listState,
        keys = plannedKeys,
        enabled = !busy && plannedKeys.size > 1,
        onRevert = {
            dragInProgress = false
            dragOrder = null
        },
    )
    LaunchedEffect(listState.isScrollInProgress) {
        if (listState.isScrollInProgress && revealedTaskId != null) {
            revealedTaskId = null
        }
    }
    fun commitReorder() {
        dragInProgress = false
        val nextOrder = dragOrder ?: return
        val baseIds = basePlannedRows.map { it.taskId }
        if (busy || nextOrder == baseIds) {
            dragOrder = null
            return
        }
        actionBusy = true
        reorderPending = true
        actionError = null
        scope.launch {
            try {
                val allTasks = services.tasks.listTasks()
                val authoritativeToday = services.settings.today()
                services.tasks.reorderTasks(todayReorder(allTasks, nextOrder, authoritativeToday, baseIds))
                reorderPending = false
                reloadSuspend(null)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                reorderPending = false
                dragOrder = null
                actionError = errorMessage(e, ErrorContext.TASK_EDIT)
                reloadSuspend(null)
            } finally {
                reorderPending = false
                actionBusy = false
            }
        }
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
        NianjiFogBox(modifier = Modifier.fillMaxSize().background(colors.paper)) {
            LazyColumn(
                state = listState,
                userScrollEnabled = !dragState.isDragging,
                modifier = Modifier
                    .fillMaxSize()
                    .nianjiFogSource(listState, overscroll)
                    .nianjiSpringOverscroll(overscroll, enabled = !dragState.isDragging)
                    .dragReorderContainer(
                        state = dragState,
                        keys = plannedKeys,
                        enabled = !busy && plannedKeys.size > 1,
                        onStart = {
                            dragInProgress = true
                            revealedTaskId = null
                            undoController.clear()
                            haptics.perform(NianjiHapticKind.LIGHT)
                        },
                        onMove = { from, to ->
                            dragOrder = moveItem(plannedKeys, from, to)
                        },
                        onCommit = { _, _ -> commitReorder() },
                        onRevert = {
                            dragInProgress = false
                            dragOrder = null
                        },
                    ),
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
                            item(key = "all-off-plan") { AllOffPlanNotice() }
                        }

                        items(plannedRows, key = { it.taskId }) { row ->
                            val isDragged = dragState.draggingKey == row.taskId || dragState.settlingKey == row.taskId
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
                                dragging = dragState.isDragging,
                                modifier = Modifier
                                    .then(if (!isDragged && !reduced) Modifier.animateItem() else Modifier)
                                    .dragReorderItem(dragState, row.taskId),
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
                onMenuExpandedChange = {
                    if (it) revealedTaskId = null
                    menuExpanded = it
                },
                onOpenFree = { openFreeSheet(null) },
                onCreateTask = {
                    if (busy) return@TodayHeaderSection
                    revealedTaskId = null
                    onClearRestoreNotice()
                    navigator.push(NianjiRoute.TaskCreate)
                },
                onOpenNote = { openNoteSheet() },
                onOpenSettings = {
                    revealedTaskId = null
                    onClearRestoreNotice()
                    navigator.push(NianjiRoute.Settings)
                },
                onOpenMemorials = {
                    revealedTaskId = null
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

            TodayUndoOverlay(
                undo = undoController.notice,
                tabBarDp = tabBarDp,
                onUndo = { undoController.undo() },
                modifier = Modifier.align(Alignment.BottomCenter),
            )
        }

        TodayArchiveConfirmHost(controller = archiveController, busy = actionBusy)
    }
}
