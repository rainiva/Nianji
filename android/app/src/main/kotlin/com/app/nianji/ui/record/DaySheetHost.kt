package com.app.nianji.ui.record

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import com.app.nianji.application.DayTask
import com.app.nianji.application.FreeDayTarget
import com.app.nianji.application.FreeDayView
import com.app.nianji.application.FreeItemInput
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.TaskKind
import com.app.nianji.infrastructure.AppServices
import com.app.nianji.presentation.ChapterChoice
import com.app.nianji.presentation.ErrorContext
import com.app.nianji.presentation.FreeSheetContext
import com.app.nianji.presentation.FreeSheetFlow
import com.app.nianji.presentation.FreeSheetServices
import com.app.nianji.presentation.FreeSheetState
import com.app.nianji.presentation.ScriptureChoiceWithChapters
import com.app.nianji.presentation.SheetKind
import com.app.nianji.presentation.SheetRequest
import com.app.nianji.presentation.SheetSessions
import com.app.nianji.presentation.errorMessage
import com.app.nianji.ui.components.NianjiHapticKind
import com.app.nianji.ui.components.NianjiModalSheet
import com.app.nianji.ui.components.rememberNianjiHaptics
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

private enum class ActiveSheetType {
    NONE,
    RECORD,
    SEQUENCE,
    FREE,
    NOTE,
}

/**
 * 统一记录面板宿主（今日页与历史页共用）：
 * 复用 SheetSessions 串行会话状态机，重入请求时主动清理旧会话并衔接 pending 杜绝死锁；
 * 异步读前与子面板写入中分别管控加载态与 dismissible，加载失败通过 onLoadError 反馈用户。
 */
@Composable
fun DaySheetHost(
    services: AppServices,
    today: LocalDate,
    request: SheetRequest?,
    onRequestHandled: () -> Unit,
    onSaved: (taskId: String?) -> Unit,
    onBusyChange: (Boolean) -> Unit,
    onLoadError: (String) -> Unit,
    onCreateScripture: (date: LocalDate) -> Unit,
    content: @Composable () -> Unit,
) {
    val colors = NianjiTheme.colors
    val haptics = rememberNianjiHaptics()
    val scope = rememberCoroutineScope()

    val sessions = remember { SheetSessions() }
    var alive by remember { mutableStateOf(true) }
    var internalReqSeq by remember { mutableIntStateOf(-1) }
    var loadJob by remember { mutableStateOf<Job?>(null) }
    var loadingSheet by remember { mutableStateOf(false) }
    var sheetVisible by remember { mutableStateOf(false) }
    var sheetWritingBusy by remember { mutableStateOf(false) }
    var activeType by remember { mutableStateOf(ActiveSheetType.NONE) }
    var activeSession by remember { mutableIntStateOf(0) }
    var activeDate by remember { mutableStateOf("") }
    var activeTask by remember { mutableStateOf<DayTask?>(null) }
    var activeSavedTotal by remember { mutableLongStateOf(0L) }
    var activeTitles by remember { mutableStateOf<List<String>>(emptyList()) }
    var activeScriptureTitle by remember { mutableStateOf("") }
    var activeInitialNote by remember { mutableStateOf<String?>(null) }
    var activeFreeFlow by remember { mutableStateOf<FreeSheetFlow?>(null) }
    var activeFreeState by remember { mutableStateOf<FreeSheetState?>(null) }
    var pendingCreateSession by remember { mutableStateOf<Int?>(null) }
    var pendingOrigin by remember { mutableStateOf<SheetRequest?>(null) }

    fun resetActiveState() {
        loadJob?.cancel()
        loadJob = null
        activeFreeFlow?.dispose()
        activeFreeFlow = null
        activeFreeState = null
        activeType = ActiveSheetType.NONE
        activeTask = null
        activeTitles = emptyList()
        activeScriptureTitle = ""
        activeInitialNote = null
        pendingCreateSession = null
        pendingOrigin = null
        loadingSheet = false
        sheetWritingBusy = false
    }

    fun releaseLoadIfOwned(session: Int) {
        if (alive && (sessions.current == session || sessions.current == null)) {
            loadingSheet = false
        }
    }

    lateinit var openRequest: (SheetRequest) -> Unit

    fun finishClose(session: Int) {
        val decision = sessions.finishClose(
            session = session,
            alive = alive,
            createSession = pendingCreateSession,
            origin = pendingOrigin,
            cleanup = { resetActiveState() },
        ) ?: return
        sheetVisible = false
        decision.open?.let { openRequest(it) }
        decision.create?.let { origin -> onCreateScripture(origin.date) }
    }

    openRequest = { req ->
        val existingSession = sessions.current
        val session = sessions.open(req)
        if (session == null) {
            if (existingSession != null && !sheetWritingBusy) {
                finishClose(existingSession)
            }
        } else {
            activeSession = session
            activeDate = req.date
            pendingOrigin = req
            sheetWritingBusy = false
            when (req.kind) {
                SheetKind.TASK -> {
                    val task = req.task
                    if (task == null) {
                        finishClose(session)
                    } else if (task.kind == TaskKind.SEQUENTIAL) {
                        val sid = task.scriptureId
                        if (sid == null) {
                            finishClose(session)
                        } else {
                            loadingSheet = true
                            loadJob = scope.launch {
                                try {
                                    val view = services.scriptures.getScripture(sid)
                                    if (!alive || sessions.current != session) return@launch
                                    activeTask = task
                                    activeTitles = view.scripture.chapters.map { it.title }
                                    activeScriptureTitle = view.scripture.title
                                    activeType = ActiveSheetType.SEQUENCE
                                    sheetVisible = true
                                } catch (e: CancellationException) {
                                    if (alive && sessions.current == session) finishClose(session)
                                    throw e
                                } catch (e: Throwable) {
                                    if (alive && sessions.current == session) {
                                        onLoadError(errorMessage(e, ErrorContext.LOAD))
                                        finishClose(session)
                                    }
                                } finally {
                                    releaseLoadIfOwned(session)
                                }
                            }
                        }
                    } else {
                        loadingSheet = true
                        loadJob = scope.launch {
                            try {
                                val total = services.stats.savedTotal(task.taskId)
                                if (!alive || sessions.current != session) return@launch
                                activeTask = task
                                activeSavedTotal = total
                                activeType = ActiveSheetType.RECORD
                                sheetVisible = true
                            } catch (e: CancellationException) {
                                if (alive && sessions.current == session) finishClose(session)
                                throw e
                            } catch (e: Throwable) {
                                if (alive && sessions.current == session) {
                                    onLoadError(errorMessage(e, ErrorContext.LOAD))
                                    finishClose(session)
                                }
                            } finally {
                                releaseLoadIfOwned(session)
                            }
                        }
                    }
                }

                SheetKind.FREE -> {
                    lateinit var flow: FreeSheetFlow
                    flow = FreeSheetFlow(
                        context = FreeSheetContext(
                            date = req.date,
                            today = today,
                            dayScriptureIds = req.dayScriptureIds,
                            initialScriptureId = req.scriptureId,
                            session = session,
                        ),
                        services = object : FreeSheetServices {
                            override suspend fun listScriptures(): List<ScriptureChoiceWithChapters> =
                                services.scriptures.listScriptures().map { view ->
                                    ScriptureChoiceWithChapters(
                                        id = view.scripture.id,
                                        title = view.scripture.title,
                                        segmentUnit = view.scripture.segmentUnit,
                                        chapters = view.scripture.chapters.map { ch ->
                                            ChapterChoice(id = ch.id, ordinal = ch.ordinal, title = ch.title)
                                        },
                                    )
                                }

                            override suspend fun scripturesByRecentUse(): List<String> =
                                services.freeDays.scripturesByRecentUse()

                            override suspend fun getFreeChapterDay(scriptureId: String, date: LocalDate): FreeDayView? =
                                services.freeDays.getFreeChapterDay(scriptureId, date)

                            override suspend fun replaceFreeChapterDay(target: FreeDayTarget, items: List<FreeItemInput>) {
                                services.freeDays.replaceFreeChapterDay(target, items)
                            }

                            override suspend fun deleteFreeChapterDay(target: FreeDayTarget) {
                                services.freeDays.deleteFreeChapterDay(target)
                            }
                        },
                        onDone = { saved, sid ->
                            if (saved) {
                                haptics.perform(NianjiHapticKind.CONFIRM)
                                onSaved(null)
                            }
                            if (sessions.close(sid)) finishClose(sid)
                        },
                        onChange = { next ->
                            if (alive && sessions.current == session) {
                                activeFreeState = next
                                sheetWritingBusy = flow.isWriting
                            }
                        },
                    )
                    activeFreeFlow = flow
                    activeFreeState = flow.state
                    loadingSheet = true
                    loadJob = scope.launch {
                        try {
                            flow.start()
                            if (!alive || sessions.current != session) return@launch
                            activeFreeState = flow.state
                            activeType = ActiveSheetType.FREE
                            sheetVisible = true
                        } catch (e: CancellationException) {
                            if (alive && sessions.current == session) finishClose(session)
                            throw e
                        } catch (e: Throwable) {
                            if (alive && sessions.current == session) {
                                onLoadError(errorMessage(e, ErrorContext.LOAD))
                                finishClose(session)
                            }
                        } finally {
                            releaseLoadIfOwned(session)
                        }
                    }
                }

                SheetKind.NOTE -> {
                    loadingSheet = true
                    loadJob = scope.launch {
                        try {
                            val existing = services.notes.getNote(req.date)
                            if (!alive || sessions.current != session) return@launch
                            activeInitialNote = existing
                            activeType = ActiveSheetType.NOTE
                            sheetVisible = true
                        } catch (e: CancellationException) {
                            if (alive && sessions.current == session) finishClose(session)
                            throw e
                        } catch (e: Throwable) {
                            if (alive && sessions.current == session) {
                                onLoadError(errorMessage(e, ErrorContext.LOAD))
                                finishClose(session)
                            }
                        } finally {
                            releaseLoadIfOwned(session)
                        }
                    }
                }
            }
        }
    }

    LaunchedEffect(loadingSheet, sheetVisible, sheetWritingBusy) {
        onBusyChange(loadingSheet || sheetVisible || sheetWritingBusy)
    }

    LaunchedEffect(request?.id) {
        if (request != null) {
            openRequest(request)
            onRequestHandled()
        }
    }

    DisposableEffect(Unit) {
        alive = true
        onDispose {
            alive = false
            resetActiveState()
            onBusyChange(false)
        }
    }

    Box(modifier = Modifier.fillMaxSize()) {
        content()
        if (sheetVisible && activeType != ActiveSheetType.NONE) {
            val containerColor = when (activeType) {
                ActiveSheetType.SEQUENCE, ActiveSheetType.FREE -> colors.paper
                else -> colors.surface
            }
            val currentSession = activeSession
            NianjiModalSheet(
                onDismissRequest = { if (!sheetWritingBusy) finishClose(currentSession) },
                containerColor = containerColor,
                dismissible = !sheetWritingBusy,
            ) {
                when (activeType) {
                    ActiveSheetType.RECORD -> {
                        val task = activeTask
                        if (task != null) {
                            RecordSheetContent(
                                services = services,
                                task = task,
                                date = activeDate,
                                today = today,
                                savedTotal = activeSavedTotal,
                                session = currentSession,
                                onBusyChange = { sheetWritingBusy = it },
                                onDone = { saved, sid, taskId ->
                                    if (saved) onSaved(taskId)
                                    if (sessions.close(sid)) finishClose(sid)
                                },
                            )
                        }
                    }

                    ActiveSheetType.SEQUENCE -> {
                        val task = activeTask
                        if (task != null) {
                            SequenceSheetContent(
                                services = services,
                                task = task,
                                date = activeDate,
                                today = today,
                                titles = activeTitles,
                                scriptureTitle = activeScriptureTitle,
                                session = currentSession,
                                onBusyChange = { sheetWritingBusy = it },
                                onDone = { saved, sid, taskId ->
                                    if (saved) onSaved(taskId)
                                    if (sessions.close(sid)) finishClose(sid)
                                },
                                onSwitchToFree = { targetDate, scriptureId, sid ->
                                    if (sessions.current == sid) {
                                        val nextReq = SheetRequest(
                                            id = internalReqSeq--,
                                            kind = SheetKind.FREE,
                                            date = targetDate,
                                            scriptureId = scriptureId,
                                            dayScriptureIds = pendingOrigin?.dayScriptureIds.orEmpty(),
                                        )
                                        sessions.open(nextReq)
                                        finishClose(sid)
                                    }
                                },
                            )
                        }
                    }

                    ActiveSheetType.FREE -> {
                        val flow = activeFreeFlow
                        val freeState = activeFreeState
                        if (flow != null && freeState != null) {
                            FreeSheetContent(
                                date = activeDate,
                                today = today,
                                session = currentSession,
                                flow = flow,
                                state = freeState,
                                onCreateScripture = { sid ->
                                    pendingCreateSession = sid
                                    if (sessions.close(sid)) finishClose(sid)
                                },
                            )
                        }
                    }

                    ActiveSheetType.NOTE -> {
                        NoteSheetContent(
                            services = services,
                            date = activeDate,
                            today = today,
                            initialNote = activeInitialNote,
                            session = currentSession,
                            onBusyChange = { sheetWritingBusy = it },
                            onDone = { saved, sid ->
                                if (saved) onSaved(null)
                                if (sessions.close(sid)) finishClose(sid)
                            },
                        )
                    }

                    ActiveSheetType.NONE -> Unit
                }
            }
        }
    }
}
