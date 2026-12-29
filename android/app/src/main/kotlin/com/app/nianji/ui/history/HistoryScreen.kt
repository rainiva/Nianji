package com.app.nianji.ui.history

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Velocity
import androidx.compose.ui.unit.dp
import com.app.nianji.application.DayTask
import com.app.nianji.application.DayView
import com.app.nianji.domain.LocalDate
import com.app.nianji.infrastructure.AppContainer
import com.app.nianji.infrastructure.AppServices
import com.app.nianji.presentation.ErrorContext
import com.app.nianji.presentation.HistoryBody
import com.app.nianji.presentation.HistoryDayGroups
import com.app.nianji.presentation.HistoryRead
import com.app.nianji.presentation.HistoryReadPort
import com.app.nianji.presentation.LunarLines
import com.app.nianji.presentation.SheetKind
import com.app.nianji.presentation.SheetRequest
import com.app.nianji.presentation.dateStrip
import com.app.nianji.presentation.dayTitleSegments
import com.app.nianji.presentation.errorMessage
import com.app.nianji.presentation.historyBody
import com.app.nianji.presentation.historyDayGroups
import com.app.nianji.presentation.historyTasks
import com.app.nianji.presentation.initialHistoryDate
import com.app.nianji.presentation.maxNavigableDate
import com.app.nianji.presentation.shiftMonth
import com.app.nianji.presentation.shiftWeek
import com.app.nianji.presentation.tabBarHeight
import com.app.nianji.presentation.weekRange
import com.app.nianji.presentation.weekStrip
import com.app.nianji.presentation.withLunar
import com.app.nianji.ui.components.EdgeFog
import com.app.nianji.ui.components.FogEdge
import com.app.nianji.ui.components.NianjiFogBox
import com.app.nianji.ui.components.isTopFogActive
import com.app.nianji.ui.components.nianjiFogSource
import com.app.nianji.ui.components.nianjiSpringOverscroll
import com.app.nianji.ui.components.rememberNianjiSpringOverscroll
import com.app.nianji.ui.components.LoadFailure
import com.app.nianji.ui.navigation.MainTab
import com.app.nianji.ui.navigation.NianjiNavigator
import com.app.nianji.ui.navigation.NianjiRoute
import com.app.nianji.ui.record.DaySheetHost
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.max

@Immutable
private data class HistoryDaySnapshot(
    val view: DayView,
    val today: LocalDate,
    val dateLines: LunarLines?,
    val tasks: List<DayTask>,
    val groups: HistoryDayGroups,
)

/** 历史页宿主：周/月舒卷日历手势、并发读取生命周期、共享 DaySheetHost 补记与顶底羽化雾。 */
@Composable
fun HistoryScreen(
    container: AppContainer,
    services: AppServices,
    navigator: NianjiNavigator,
    active: Boolean = true,
) {
    val colors = NianjiTheme.colors
    val reduced = NianjiTheme.reducedMotion
    val density = LocalDensity.current
    val scope = rememberCoroutineScope()
    val scrollState = rememberScrollState()

    val dataVersion by container.dataVersion.collectAsState()
    val foregroundTick by container.foregroundTick.collectAsState()
    val settings by container.settings.collectAsState()

    val reader = remember { HistoryRead() }
    val previewDate = remember { initialHistoryDate(services.clock.localNow(), settings.dayStartHour) }
    var selected by remember { mutableStateOf<LocalDate>("") }
    var today by remember { mutableStateOf<LocalDate>("") }
    var recordedDates by remember { mutableStateOf<List<LocalDate>>(emptyList()) }
    var snapshot by remember { mutableStateOf<HistoryDaySnapshot?>(null) }
    var expanded by remember { mutableStateOf(false) }
    var draggingCalendar by remember { mutableStateOf(false) }
    val unfoldAnim = remember { Animatable(0f) }
    val unfoldEasing = remember { CubicBezierEasing(0.25f, 0.1f, 0.25f, 1f) }
    var recExpanded by remember { mutableStateOf(false) }
    var unrecExpanded by remember { mutableStateOf(false) }
    var loading by remember { mutableStateOf(true) }
    var loadError by remember { mutableStateOf<String?>(null) }
    var actionError by remember { mutableStateOf<String?>(null) }
    var sheetBusy by remember { mutableStateOf(false) }
    var sheetRequest by remember { mutableStateOf<SheetRequest?>(null) }
    var sheetSerial by remember { mutableIntStateOf(0) }
    var readSeq by remember { mutableIntStateOf(0) }
    var collapsedChromeHeight by remember { mutableStateOf(224.dp) }
    var calRowHeight by remember { mutableStateOf(56.dp) }
    var extraRowsCount by remember { mutableIntStateOf(4) }

    val displayDate = selected.ifEmpty { previewDate }
    val displayToday = today.ifEmpty { previewDate }
    val actualExtraRows = remember(selected, today, recordedDates, extraRowsCount) {
        if (selected.isEmpty() || today.isEmpty()) extraRowsCount
        else (dateStrip(selected, today, recordedDates).rows.size - 1).coerceAtLeast(0)
    }

    val latestReduced by rememberUpdatedState(reduced)
    val openRatio = unfoldAnim.value.coerceIn(0f, 1f)
    val currentChromeHeight = collapsedChromeHeight + calRowHeight * (actualExtraRows * openRatio)

    fun animateCalendarExpanded(target: Boolean) {
        expanded = target
        val dest = if (target) 1f else 0f
        scope.launch {
            if (latestReduced) {
                unfoldAnim.snapTo(dest)
            } else {
                val dist = abs(dest - unfoldAnim.value).coerceIn(0.2f, 1f)
                val duration = (NianjiDimens.UNFOLD_MS * dist).toInt().coerceAtLeast(140)
                unfoldAnim.animateTo(dest, tween(durationMillis = duration, easing = unfoldEasing))
            }
        }
    }

    suspend fun reloadSuspend(targetDate: LocalDate = selected, seq: Int = ++readSeq) {
        loading = true
        loadError = null
        try {
            val result = reader.read(targetDate) {
                object : HistoryReadPort {
                    override suspend fun today(): LocalDate = services.settings.today()
                    override suspend fun recordedDates(from: LocalDate, to: LocalDate): List<LocalDate> =
                        services.days.recordedDates(from, to)
                    override suspend fun dayView(date: LocalDate): DayView = services.days.dayView(date)
                }
            } ?: return
            fun matchesSelected(): Boolean = if (targetDate.isEmpty()) {
                selected.isEmpty() || selected == result.date
            } else {
                targetDate == selected
            }
            if (seq != readSeq || !matchesSelected()) return
            val lunarShown = services.settings.getSettings().lunarMarks
            if (seq != readSeq || !matchesSelected()) return
            val lunar = if (lunarShown) {
                withLunar(dayTitleSegments(result.view.date, result.today), services.lunar.lunarOf(result.view.date))
            } else {
                null
            }
            val dayChanged = snapshot == null || snapshot?.view?.date != result.view.date
            val nextTasks = historyTasks(result.view, result.today)
            val nextGroups = historyDayGroups(result.view, result.today)
            selected = result.date
            today = result.today
            recordedDates = result.recordedDates
            snapshot = HistoryDaySnapshot(
                view = result.view,
                today = result.today,
                dateLines = lunar,
                tasks = nextTasks,
                groups = nextGroups,
            )
            if (dayChanged) {
                recExpanded = false
                unrecExpanded = nextGroups.defaultUnrecordedOpen
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            if (seq == readSeq) {
                loadError = errorMessage(e, ErrorContext.LOAD)
            }
        } finally {
            if (seq == readSeq) {
                loading = false
            }
        }
    }

    fun reload(targetDate: LocalDate = selected) {
        val seq = ++readSeq
        scope.launch { reloadSuspend(targetDate, seq) }
    }

    var loadedStamp by remember { mutableStateOf<Pair<Long, Long>?>(null) }
    val currentStamp = dataVersion to foregroundTick
    LaunchedEffect(active, currentStamp) {
        if (active && loadedStamp != currentStamp) {
            reloadSuspend(selected, ++readSeq)
            if (loadError == null) loadedStamp = currentStamp
        }
    }

    val reopenReq = navigator.pendingFreeReopen
    LaunchedEffect(reopenReq, navigator.currentRoute, navigator.selectedTab) {
        if (reopenReq != null &&
            reopenReq.targetTab == MainTab.HISTORY &&
            navigator.selectedTab == MainTab.HISTORY &&
            navigator.currentRoute == null
        ) {
            val target = navigator.consumeFreeReopen(MainTab.HISTORY) ?: return@LaunchedEffect
            val curView = snapshot?.view
            val dayIds = if (curView?.date == target.date) curView.freeDays.map { it.scriptureId } else emptyList()
            sheetRequest = SheetRequest(
                id = ++sheetSerial,
                kind = SheetKind.FREE,
                date = target.date,
                scriptureId = target.scriptureId,
                dayScriptureIds = dayIds,
            )
        }
    }

    val nextEnabled = remember(selected, today, recordedDates, expanded, sheetBusy) {
        if (selected.isEmpty() || today.isEmpty() || sheetBusy) false
        else {
            val maxDate = maxNavigableDate(today, recordedDates)
            if (expanded) selected.substring(0, 7) < maxDate.substring(0, 7)
            else weekRange(selected).from < weekRange(maxDate).from
        }
    }

    fun selectDate(date: LocalDate) {
        if (sheetBusy) return
        actionError = null
        selected = date
        reload(date)
    }

    fun shift(steps: Int) {
        if (selected.isEmpty() || today.isEmpty() || sheetBusy) return
        if (steps > 0 && !nextEnabled) return
        actionError = null
        val moved = if (expanded) {
            shiftMonth(selected, steps, today, recordedDates)
        } else {
            shiftWeek(selected, steps, today, recordedDates)
        }
        selected = moved
        reload(moved)
    }

    fun openTask(index: Int) {
        val snap = snapshot ?: return
        val cur = snap.view
        if (cur.date != selected || loading || sheetBusy || loadError != null) return
        val task = snap.tasks.getOrNull(index) ?: return
        if (cur.date > today && task.actual == null) return
        actionError = null
        sheetRequest = SheetRequest(
            id = ++sheetSerial,
            kind = SheetKind.TASK,
            date = cur.date,
            task = task,
            dayScriptureIds = cur.freeDays.map { it.scriptureId },
        )
    }

    fun openFree(scriptureId: String?) {
        val cur = snapshot?.view ?: return
        if (cur.date != selected || loading || sheetBusy || loadError != null) return
        if (cur.date > today && (scriptureId == null || cur.freeDays.none { it.scriptureId == scriptureId })) return
        actionError = null
        sheetRequest = SheetRequest(
            id = ++sheetSerial,
            kind = SheetKind.FREE,
            date = cur.date,
            scriptureId = scriptureId,
            dayScriptureIds = cur.freeDays.map { it.scriptureId },
        )
    }

    fun openNote() {
        val cur = snapshot?.view ?: return
        if (cur.date != selected || loading || sheetBusy || loadError != null) return
        if (cur.date > today && cur.note == null) return
        actionError = null
        sheetRequest = SheetRequest(
            id = ++sheetSerial,
            kind = SheetKind.NOTE,
            date = cur.date,
            dayScriptureIds = cur.freeDays.map { it.scriptureId },
        )
    }

    val foldThresholdPx = with(density) { 24.dp.toPx() }
    val latestExpanded by rememberUpdatedState(expanded)
    val latestDragging by rememberUpdatedState(draggingCalendar)
    val foldConnection = remember(foldThresholdPx) {
        object : NestedScrollConnection {
            private var upwardPx = 0f

            override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
                if (latestExpanded && !latestDragging) {
                    if (available.y < 0f) {
                        upwardPx += -available.y
                        if (upwardPx >= foldThresholdPx) {
                            animateCalendarExpanded(false)
                            upwardPx = 0f
                        }
                    } else if (available.y > 0f) {
                        upwardPx = 0f
                    }
                } else {
                    upwardPx = 0f
                }
                return Offset.Zero
            }

            override suspend fun onPostFling(consumed: Velocity, available: Velocity): Velocity {
                upwardPx = 0f
                return Velocity.Zero
            }
        }
    }

    val navBottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
    val bottomBarSpace = tabBarHeight(
        NianjiDimens.TabBarHeight.value,
        NianjiDimens.FsMeta.value,
        NianjiTheme.fontScale,
    ).dp + navBottom
    val overscroll = rememberNianjiSpringOverscroll()
    val topFog by remember { derivedStateOf { isTopFogActive(scrollState, overscroll) } }
    val bottomFog by remember { derivedStateOf { scrollState.canScrollForward } }

    DaySheetHost(
        services = services,
        today = today,
        request = sheetRequest,
        onRequestHandled = { sheetRequest = null },
        onSaved = { reload() },
        onBusyChange = { sheetBusy = it },
        onLoadError = { actionError = it },
        onCreateScripture = { originDate ->
            navigator.push(
                NianjiRoute.ScriptureEdit(
                    scriptureId = null,
                    freeReopenDate = originDate,
                    freeReopenTab = MainTab.HISTORY,
                ),
            )
        },
    ) {
        NianjiFogBox(modifier = Modifier.fillMaxSize().background(colors.paper)) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .nianjiFogSource(scrollState, overscroll)
                    .nianjiSpringOverscroll(overscroll, enabled = !draggingCalendar && !expanded && openRatio < 0.01f)
                    .nestedScroll(foldConnection)
                    .verticalScroll(scrollState)
                    .padding(
                        start = NianjiDimens.TabGutter,
                        end = NianjiDimens.TabGutter,
                        bottom = bottomBarSpace + NianjiDimens.SpaceL,
                    ),
            ) {
                Spacer(modifier = Modifier.height(currentChromeHeight + NianjiDimens.SpaceM))

                if (actionError != null) {
                    LoadFailure(
                        message = actionError!!,
                        showRetry = false,
                        modifier = Modifier.padding(bottom = NianjiDimens.SpaceM),
                    )
                }

                when (historyBody(loadError, snapshot?.view)) {
                    HistoryBody.ERROR -> LoadFailure(
                        message = loadError.orEmpty(),
                        onRetry = { reload() },
                    )

                    HistoryBody.LOADING -> Text(
                        text = "正在读取…",
                        fontSize = NianjiDimens.FsBody,
                        color = colors.muted,
                    )

                    HistoryBody.DAY -> {
                        val currentSnap = snapshot
                        if (currentSnap != null) {
                            AnimatedContent(
                                targetState = currentSnap,
                                contentKey = { it.view.date },
                                transitionSpec = {
                                    fadeIn(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)) togetherWith
                                        fadeOut(tween(if (reduced) 0 else NianjiDimens.EXPAND_FADE_OUT_MS))
                                },
                                label = "historyDayFade",
                            ) { snap ->
                                HistoryDayContent(
                                    view = snap.view,
                                    today = snap.today,
                                    dateLines = snap.dateLines,
                                    tasks = snap.tasks,
                                    groups = snap.groups,
                                    recExpanded = recExpanded,
                                    unrecExpanded = unrecExpanded,
                                    busy = sheetBusy,
                                    onToggleRecExpanded = { recExpanded = !recExpanded },
                                    onToggleUnrecExpanded = { unrecExpanded = !unrecExpanded },
                                    onOpenTask = ::openTask,
                                    onOpenTaskById = { id ->
                                        val idx = snap.tasks.indexOfFirst { it.taskId == id }
                                        if (idx >= 0) openTask(idx)
                                    },
                                    onOpenFree = ::openFree,
                                    onOpenNote = ::openNote,
                                    onOpenMemorials = {
                                        if (!sheetBusy) navigator.push(NianjiRoute.Memorials(snap.view.date))
                                    },
                                )
                            }
                        }
                    }
                }
            }

            EdgeFog(
                edge = FogEdge.TOP,
                active = topFog,
                height = currentChromeHeight + NianjiDimens.FogTail,
                modifier = Modifier.align(Alignment.TopCenter),
            )

            val latestSelected by rememberUpdatedState(selected)
            val latestBusy by rememberUpdatedState(sheetBusy)
            val latestDragSpanPx by rememberUpdatedState(
                with(density) { max(96f, calRowHeight.value * max(1, actualExtraRows)).dp.toPx() },
            )
            val latestThresholdPx by rememberUpdatedState(with(density) { 28.dp.toPx() })
            var dragAccumulatedY by remember { mutableFloatStateOf(0f) }
            var dragStartRatio by remember { mutableFloatStateOf(0f) }
            var currentDragRatio by remember { mutableFloatStateOf(0f) }

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .align(Alignment.TopCenter)
                    .onSizeChanged { sz ->
                        if (!expanded && !draggingCalendar && openRatio < 0.001f) {
                            val next = with(density) { sz.height.toDp() }
                            if (next > 0.dp && abs(next.value - collapsedChromeHeight.value) > 0.5f) {
                                collapsedChromeHeight = next
                            }
                        }
                    }
                    .statusBarsPadding(),
            ) {
                HistoryPageHead(
                    monthTitle = if (displayDate.isEmpty()) "月份" else weekStrip(displayDate, displayToday, recordedDates).monthTitle,
                    expanded = expanded,
                    canStepPrev = selected.isNotEmpty() && today.isNotEmpty() && !sheetBusy,
                    canToggleMonth = selected.isNotEmpty() && !sheetBusy,
                    canStepNext = nextEnabled,
                    onPrev = { shift(-1) },
                    onToggleMonth = {
                        if (!sheetBusy) {
                            draggingCalendar = false
                            animateCalendarExpanded(!expanded)
                        }
                    },
                    onNext = { shift(1) },
                )

                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .pointerInput(Unit) {
                            try {
                                detectVerticalDragGestures(
                                    onDragStart = {
                                        if (latestBusy || latestSelected.isEmpty()) return@detectVerticalDragGestures
                                        draggingCalendar = true
                                        dragAccumulatedY = 0f
                                        dragStartRatio = unfoldAnim.value.coerceIn(0f, 1f)
                                        currentDragRatio = dragStartRatio
                                        scope.launch(start = CoroutineStart.UNDISPATCHED) { unfoldAnim.stop() }
                                    },
                                    onVerticalDrag = { _, dragAmount ->
                                        if (!draggingCalendar || latestBusy || latestSelected.isEmpty()) return@detectVerticalDragGestures
                                        dragAccumulatedY += dragAmount
                                        val nextRatio = (dragStartRatio + dragAccumulatedY / latestDragSpanPx).coerceIn(0f, 1f)
                                        currentDragRatio = nextRatio
                                        scope.launch(start = CoroutineStart.UNDISPATCHED) { unfoldAnim.snapTo(nextRatio) }
                                    },
                                    onDragEnd = {
                                        if (!draggingCalendar) return@detectVerticalDragGestures
                                        draggingCalendar = false
                                        val nextExpanded = if (!latestBusy) {
                                            when {
                                                dragAccumulatedY > latestThresholdPx -> true
                                                dragAccumulatedY < -latestThresholdPx -> false
                                                else -> currentDragRatio >= 0.5f
                                            }
                                        } else {
                                            latestExpanded
                                        }
                                        dragAccumulatedY = 0f
                                        animateCalendarExpanded(nextExpanded)
                                    },
                                    onDragCancel = {
                                        if (!draggingCalendar) return@detectVerticalDragGestures
                                        draggingCalendar = false
                                        dragAccumulatedY = 0f
                                        animateCalendarExpanded(currentDragRatio >= 0.5f)
                                    },
                                )
                            } finally {
                                draggingCalendar = false
                                dragAccumulatedY = 0f
                            }
                        },
                ) {
                    DateStrip(
                        selected = displayDate,
                        today = displayToday,
                        recordedDates = recordedDates,
                        expanded = expanded,
                        openRatio = openRatio,
                        enabled = !sheetBusy,
                        onSelect = ::selectDate,
                        onShift = ::shift,
                        onRowHeightChange = { h, extra ->
                            if (h > 0.dp) calRowHeight = h
                            extraRowsCount = extra
                        },
                        modifier = Modifier.padding(horizontal = NianjiDimens.TabGutter),
                    )
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .pointerInput(Unit) {
                                detectTapGestures {
                                    if (latestSelected.isNotEmpty() && !latestBusy) {
                                        draggingCalendar = false
                                        animateCalendarExpanded(!latestExpanded)
                                    }
                                }
                            }
                            .padding(top = 12.dp, bottom = 8.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Box(
                            modifier = Modifier
                                .width(28.dp)
                                .height(3.dp)
                                .clip(RoundedCornerShape(NianjiDimens.RadiusPill))
                                .background(colors.control.copy(alpha = 0.45f)),
                        )
                    }
                }

                val hairlineAlpha by animateFloatAsState(
                    targetValue = if (topFog) 0f else 1f,
                    animationSpec = tween(if (reduced) 0 else NianjiDimens.FOG_FADE_MS),
                    label = "historyHairlineAlpha",
                )
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(0.5.dp)
                        .alpha(hairlineAlpha)
                        .background(colors.hairline),
                )
            }

            EdgeFog(
                edge = FogEdge.BOTTOM,
                active = bottomFog,
                height = bottomBarSpace + NianjiDimens.FogTail,
                modifier = Modifier.align(Alignment.BottomCenter),
            )
        }
    }
}
