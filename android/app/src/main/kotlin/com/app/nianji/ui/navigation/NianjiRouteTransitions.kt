package com.app.nianji.ui.navigation

import androidx.activity.compose.BackHandler
import androidx.activity.compose.PredictiveBackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.AnimationVector1D
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiMotion
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.launch

private const val UNDERLAY_PARALLAX = 0.24f
private const val UNDERLAY_SCRIM_LIGHT = 0.10f
private const val UNDERLAY_SCRIM_DARK = 0.22f
private val EDGE_SHADOW_WIDTH = 18.dp

@OptIn(ExperimentalComposeUiApi::class)
internal fun Modifier.blockSubtreeFocus(enabled: Boolean): Modifier =
    focusProperties {
        canFocus = enabled
        if (!enabled) {
            enter = { FocusRequester.Cancel }
        }
    }

/**
 * 三主 Tab 首次访问后永久保活容器：切换 Tab 时零销毁重建、零重新冷读库，
 * 激活页以 150ms 轻柔淡入显现（去掉旧版闪白纸幕，底栏纹丝不动）。
 */
@Composable
internal fun KeepAliveMainTabs(
    selectedTab: MainTab,
    modifier: Modifier = Modifier,
    content: @Composable (tab: MainTab, active: Boolean) -> Unit,
) {
    val colors = NianjiTheme.colors
    val reduced = NianjiTheme.reducedMotion
    val mountedTabs = remember { mutableStateMapOf<MainTab, Boolean>().apply { put(MainTab.TODAY, true) } }
    SideEffect {
        if (mountedTabs[selectedTab] != true) {
            mountedTabs[selectedTab] = true
        }
    }

    val activeAlpha = remember { Animatable(1f) }
    var lastTab by remember { mutableStateOf(selectedTab) }
    LaunchedEffect(selectedTab, reduced) {
        if (selectedTab != lastTab) {
            lastTab = selectedTab
            if (reduced) {
                activeAlpha.snapTo(1f)
            } else {
                activeAlpha.snapTo(0.28f)
                activeAlpha.animateTo(
                    targetValue = 1f,
                    animationSpec = NianjiMotion.softFadeSpec(reduced = false, durationMillis = NianjiDimens.TAB_FADE_MS),
                )
            }
        }
    }

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(colors.paper),
    ) {
        MainTab.entries.forEach { tab ->
            val shouldMount = tab == selectedTab || mountedTabs[tab] == true
            if (shouldMount) {
                val active = tab == selectedTab
                key(tab) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .zIndex(if (active) 1f else 0f)
                            .graphicsLayer { alpha = if (active) activeAlpha.value else 0f }
                            .blockSubtreeFocus(active)
                            .then(if (!active) Modifier.clearAndSetSemantics {} else Modifier),
                    ) {
                        if (active) {
                            Box(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .background(colors.paper)
                                    .pointerInput(tab) {
                                        awaitPointerEventScope {
                                            while (true) {
                                                val event = awaitPointerEvent(PointerEventPass.Final)
                                                event.changes.forEach { it.consume() }
                                            }
                                        }
                                    },
                            )
                        }
                        content(tab, active)
                        if (!active) {
                            Box(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .pointerInput(tab) {
                                        awaitPointerEventScope {
                                            while (true) {
                                                val event = awaitPointerEvent(PointerEventPass.Initial)
                                                event.changes.forEach { it.consume() }
                                            }
                                        }
                                    },
                            )
                        }
                    }
                }
            }
        }
    }
}

@Stable
internal data class ExitingRoute(
    val entry: NavEntry,
    val startProgress: Float,
)

@Stable
internal class RouteTransitionHostState {
    val exiting = mutableStateListOf<ExitingRoute>()
    val enterAnims = mutableStateMapOf<Long, Animatable<Float, AnimationVector1D>>()
    val exitAnims = mutableStateMapOf<Long, Animatable<Float, AnimationVector1D>>()
    var predictiveEntryId by mutableStateOf<Long?>(null)
    var predictiveGestureSeq by mutableLongStateOf(0L)
    val predictiveProgress = Animatable(0f)

    fun enterAnimOf(id: Long, initialValue: Float): Animatable<Float, AnimationVector1D> =
        enterAnims.getOrPut(id) { Animatable(initialValue) }

    fun exitAnimOf(id: Long, initialValue: Float): Animatable<Float, AnimationVector1D> =
        exitAnims.getOrPut(id) { Animatable(initialValue) }

    fun cleanup(id: Long) {
        exiting.removeAll { it.entry.id == id }
        enterAnims.remove(id)
        exitAnims.remove(id)
    }

    fun clearExiting() {
        val ids = exiting.map { it.entry.id }
        exiting.clear()
        ids.forEach { id ->
            enterAnims.remove(id)
            exitAnims.remove(id)
        }
    }

    fun clearAll() {
        exiting.clear()
        enterAnims.clear()
        exitAnims.clear()
        predictiveEntryId = null
        predictiveGestureSeq += 1L
    }
}

/**
 * 保活式二级路由转场宿主（东方宣纸物理弹簧）：
 * - push 推入：首帧布局稳定后以临界阻尼无过冲弹簧滑入，新页左缘带柔和暖墨微影，下层同步左退 24% 并微暗；
 * - pop 退场：原位接续临界阻尼弹簧平滑右滑卸载，退场期抢先拦截触摸防误触；
 * - Android 14-16 侧滑返回：PredictiveBackHandler 实时跟手，取消以弹簧柔弹回位、提交则无缝滑出。
 */
@Composable
internal fun NianjiRouteStackHost(
    navigator: NianjiNavigator,
    sheetOpen: Boolean,
    onPopRoute: () -> Unit,
    mainShell: @Composable (underlayModifier: Modifier, interactable: Boolean) -> Unit,
    routeContent: @Composable (NavEntry) -> Unit,
) {
    val colors = NianjiTheme.colors
    val dark = NianjiTheme.dark
    val reduced = NianjiTheme.reducedMotion
    val scope = rememberCoroutineScope()
    val state = remember { RouteTransitionHostState() }
    val latestReduced by rememberUpdatedState(reduced)
    val latestOnPop by rememberUpdatedState(onPopRoute)
    val scrimMaxAlpha = if (dark) UNDERLAY_SCRIM_DARK else UNDERLAY_SCRIM_LIGHT

    DisposableEffect(navigator) {
        navigator.onPushed = {
            state.clearExiting()
            state.predictiveEntryId = null
            state.predictiveGestureSeq += 1L
            scope.launch(start = CoroutineStart.UNDISPATCHED) {
                state.predictiveProgress.snapTo(0f)
            }
        }
        navigator.onPopped = { removed ->
            val wasPredictive = state.predictiveEntryId == removed.id
            val startP = if (wasPredictive) {
                (state.predictiveProgress.value * 0.85f).coerceIn(0f, 1f)
            } else {
                // 未首次组合即同步 pop 时 enterAnims 缺失，默认按 0f 处理令 startP=1f 直接清理，避免凭空闪现退场。
                (1f - (state.enterAnims[removed.id]?.value ?: 0f)).coerceIn(0f, 1f)
            }
            if (wasPredictive) {
                state.predictiveEntryId = null
                state.predictiveGestureSeq += 1L
                scope.launch(start = CoroutineStart.UNDISPATCHED) {
                    state.predictiveProgress.snapTo(0f)
                }
            }
            // 连按返回时先收敛前一个正在滑出的旧层，防止多退场层位置错位与下层硬跳。
            if (state.exiting.isNotEmpty()) {
                state.clearExiting()
            }
            if (!latestReduced && startP < 0.99f) {
                val anim = state.exitAnimOf(removed.id, startP)
                scope.launch(start = CoroutineStart.UNDISPATCHED) {
                    anim.snapTo(startP)
                }
                state.exiting.add(ExitingRoute(entry = removed, startProgress = startP))
            } else {
                state.cleanup(removed.id)
            }
        }
        navigator.onCleared = {
            state.clearAll()
            scope.launch(start = CoroutineStart.UNDISPATCHED) {
                state.predictiveProgress.snapTo(0f)
            }
        }
        onDispose {
            navigator.onPushed = null
            navigator.onPopped = null
            navigator.onCleared = null
        }
    }

    val activeStack = navigator.backStack.toList()
    val topActive = activeStack.lastOrNull()
    val exitingSnapshot = state.exiting.toList()
    val topExiting = exitingSnapshot.minByOrNull { it.entry.id }

    val topEntered by remember(topActive?.id) {
        derivedStateOf { topActive == null || (state.enterAnims[topActive.id]?.value ?: 0f) >= 0.98f }
    }
    val inRouteTransition = exitingSnapshot.isNotEmpty() || !topEntered
    BackHandler(enabled = topActive != null && !sheetOpen && inRouteTransition) {
        latestOnPop()
    }
    PredictiveBackHandler(enabled = topActive != null && !sheetOpen && !inRouteTransition) { progressFlow ->
        val targetId = topActive?.id ?: return@PredictiveBackHandler
        val mySeq = state.predictiveGestureSeq + 1L
        state.predictiveGestureSeq = mySeq
        if (state.predictiveEntryId != targetId) {
            state.predictiveProgress.snapTo(0f)
        }
        if (state.predictiveGestureSeq == mySeq) {
            state.predictiveEntryId = targetId
        }
        try {
            progressFlow.collect { backEvent ->
                if (state.predictiveGestureSeq == mySeq) {
                    state.predictiveProgress.snapTo(backEvent.progress.coerceIn(0f, 1f))
                }
            }
            if (navigator.backStack.lastOrNull()?.id == targetId) {
                latestOnPop()
            } else if (state.predictiveGestureSeq == mySeq) {
                state.predictiveEntryId = null
                state.predictiveProgress.snapTo(0f)
            }
        } catch (e: CancellationException) {
            if (state.predictiveGestureSeq == mySeq && state.predictiveEntryId == targetId) {
                scope.launch {
                    if (latestReduced) {
                        state.predictiveProgress.snapTo(0f)
                    } else {
                        state.predictiveProgress.animateTo(0f, NianjiMotion.routeCancelSpec(false))
                    }
                    if (state.predictiveGestureSeq == mySeq && state.predictiveEntryId == targetId) {
                        state.predictiveEntryId = null
                    }
                }
            }
            throw e
        }
    }

    fun readCoverRatio(coveringActive: NavEntry?, coveringExit: ExitingRoute?): Float = when {
        coveringExit != null -> (1f - (state.exitAnims[coveringExit.entry.id]?.value ?: coveringExit.startProgress)).coerceIn(0f, 1f)
        coveringActive == null -> 0f
        state.predictiveEntryId == coveringActive.id -> (1f - state.predictiveProgress.value * 0.85f).coerceIn(0f, 1f)
        else -> (state.enterAnims[coveringActive.id]?.value ?: if (reduced) 1f else 0f).coerceIn(0f, 1f)
    }

    val isMainDirectlyUnderTop = activeStack.size == 1 || (activeStack.isEmpty() && topExiting != null)
    val mainCoveringActive = if (activeStack.size == 1) activeStack[0] else null
    val mainCoveringExit = if (activeStack.isEmpty()) topExiting else null
    val mainInteractable = activeStack.isEmpty() && exitingSnapshot.isEmpty()

    val mainUnderlayModifier = Modifier.graphicsLayer {
        if (isMainDirectlyUnderTop) {
            val cover = readCoverRatio(mainCoveringActive, mainCoveringExit)
            translationX = -size.width * UNDERLAY_PARALLAX * cover
        }
    }

    Box(modifier = Modifier.fillMaxSize().background(colors.paper)) {
        Box(modifier = Modifier.fillMaxSize()) {
            mainShell(mainUnderlayModifier, mainInteractable)
            if (isMainDirectlyUnderTop) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .graphicsLayer {
                            alpha = scrimMaxAlpha * readCoverRatio(mainCoveringActive, mainCoveringExit)
                        }
                        .background(Color.Black)
                        .clearAndSetSemantics {},
                )
            }
            if (!mainInteractable) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .pointerInput(Unit) {
                            awaitPointerEventScope {
                                while (true) {
                                    val event = awaitPointerEvent(PointerEventPass.Initial)
                                    event.changes.forEach { it.consume() }
                                }
                            }
                        },
                )
            }
        }

        val combined: List<Pair<NavEntry, ExitingRoute?>> = buildList(activeStack.size + exitingSnapshot.size) {
            activeStack.forEach { add(it to null) }
            exitingSnapshot.forEach { ex ->
                if (activeStack.none { it.id == ex.entry.id }) {
                    add(ex.entry to ex)
                }
            }
        }

        combined.forEach { (entry, exitingMeta) ->
            val activeIndex = activeStack.indexOfFirst { it.id == entry.id }
            val isExiting = exitingMeta != null
            val isTopActive = !isExiting && activeIndex == activeStack.lastIndex
            val coveringActive = if (!isExiting && activeIndex == activeStack.lastIndex - 1 && activeStack.size >= 2) {
                activeStack.last()
            } else {
                null
            }
            val coveringExit = if (!isExiting && activeIndex == activeStack.lastIndex && topExiting != null && topExiting.entry.id > entry.id) {
                topExiting
            } else {
                null
            }
            val isDirectlyUnderTop = coveringActive != null || coveringExit != null
            val isVisible = isExiting || isTopActive || isDirectlyUnderTop

            key(entry.id) {
                AnimatedRouteLayer(
                    state = state,
                    entry = entry,
                    isTopActive = isTopActive,
                    isDirectlyUnderTop = isDirectlyUnderTop,
                    isVisible = isVisible,
                    exitingMeta = exitingMeta,
                    coveringActive = coveringActive,
                    coveringExit = coveringExit,
                    scrimMaxAlpha = scrimMaxAlpha,
                    onExitFinished = { state.cleanup(entry.id) },
                ) {
                    routeContent(entry)
                }
            }
        }
    }
}

@Composable
private fun AnimatedRouteLayer(
    state: RouteTransitionHostState,
    entry: NavEntry,
    isTopActive: Boolean,
    isDirectlyUnderTop: Boolean,
    isVisible: Boolean,
    exitingMeta: ExitingRoute?,
    coveringActive: NavEntry?,
    coveringExit: ExitingRoute?,
    scrimMaxAlpha: Float,
    onExitFinished: () -> Unit,
    content: @Composable () -> Unit,
) {
    val colors = NianjiTheme.colors
    val dark = NianjiTheme.dark
    val reduced = NianjiTheme.reducedMotion
    val enterAnim = remember(entry.id) { state.enterAnimOf(entry.id, if (reduced) 1f else 0f) }
    val exitAnim = remember(entry.id) { state.exitAnimOf(entry.id, exitingMeta?.startProgress ?: 0f) }
    val latestOnExitFinished by rememberUpdatedState(onExitFinished)

    LaunchedEffect(entry.id, reduced) {
        if (reduced) {
            enterAnim.snapTo(1f)
        } else if (enterAnim.value < 1f) {
            // 留出 1 帧让新页完成首次组合与测量，避免冷构建吃掉临界阻尼弹簧的前半段加速行程。
            withFrameNanos {}
            enterAnim.animateTo(1f, NianjiMotion.routeEnterSpec(false))
        }
    }

    LaunchedEffect(exitingMeta) {
        val ex = exitingMeta ?: return@LaunchedEffect
        if (reduced) {
            exitAnim.snapTo(1f)
            latestOnExitFinished()
            return@LaunchedEffect
        }
        val start = ex.startProgress.coerceIn(0f, 1f)
        if (exitAnim.value < start) exitAnim.snapTo(start)
        if (exitAnim.value < 0.995f) {
            exitAnim.animateTo(1f, NianjiMotion.routeExitSpec(false))
        }
        latestOnExitFinished()
    }

    fun readUnderlayCover(): Float = when {
        coveringExit != null -> (1f - (state.exitAnims[coveringExit.entry.id]?.value ?: coveringExit.startProgress)).coerceIn(0f, 1f)
        coveringActive == null -> 0f
        state.predictiveEntryId == coveringActive.id -> (1f - state.predictiveProgress.value * 0.85f).coerceIn(0f, 1f)
        else -> (state.enterAnims[coveringActive.id]?.value ?: if (reduced) 1f else 0f).coerceIn(0f, 1f)
    }

    val isExiting = exitingMeta != null
    val isPredictiveTarget = state.predictiveEntryId == entry.id
    val interactable = isTopActive && !isExiting && !isPredictiveTarget && coveringExit == null
    // 保证原高栈层退场页 zIndex 恒大于原下层退场页，连点两次 pop 绝不发生层级反转。
    val layerZ = when {
        isExiting -> 20f + (entry.id % 10_000L) * 0.001f
        isTopActive -> 10f
        else -> 5f
    }
    val edgeShadowBrush = remember(colors.shadow, dark) {
        val peak = if (dark) 0.34f else 0.14f
        val mid = if (dark) 0.14f else 0.05f
        val tint = colors.shadow.copy(alpha = 1f)
        Brush.horizontalGradient(
            0f to Color.Transparent,
            0.55f to tint.copy(alpha = mid),
            1f to tint.copy(alpha = peak),
        )
    }

    fun readSlideProgress(): Float = when {
        isExiting -> exitAnim.value
        isTopActive && state.predictiveEntryId == entry.id -> state.predictiveProgress.value * 0.85f
        isTopActive -> 1f - enterAnim.value
        isDirectlyUnderTop -> -UNDERLAY_PARALLAX * readUnderlayCover()
        else -> 0f
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .zIndex(layerZ)
            .graphicsLayer {
                alpha = if (isVisible) 1f else 0f
                translationX = size.width * readSlideProgress()
            }
            .blockSubtreeFocus(interactable)
            .then(if (!interactable) Modifier.clearAndSetSemantics {} else Modifier),
    ) {
        // 滑动期间在顶页左缘绘制 18dp 极柔和暖墨边影，还原宣纸叠宣纸的空间层次；静止归位后 alpha=0 零绘制开销。
        if (isVisible && (isTopActive || isExiting)) {
            Box(
                modifier = Modifier
                    .fillMaxHeight()
                    .width(EDGE_SHADOW_WIDTH)
                    .offset(x = -EDGE_SHADOW_WIDTH)
                    .graphicsLayer {
                        val slide = readSlideProgress().coerceIn(0f, 1f)
                        alpha = if (slide <= 0.002f || slide >= 0.998f) 0f else (1f - slide * 0.65f)
                    }
                    .background(edgeShadowBrush)
                    .clearAndSetSemantics {},
            )
        }
        if (isVisible) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(colors.paper)
                    .pointerInput(entry.id) {
                        awaitPointerEventScope {
                            while (true) {
                                val event = awaitPointerEvent(PointerEventPass.Final)
                                event.changes.forEach { it.consume() }
                            }
                        }
                    },
            )
        }
        content()
        if (isDirectlyUnderTop) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .graphicsLayer { alpha = scrimMaxAlpha * readUnderlayCover() }
                    .background(Color.Black)
                    .clearAndSetSemantics {},
            )
        }
        if (!interactable && isVisible) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .pointerInput(entry.id) {
                        awaitPointerEventScope {
                            while (true) {
                                val event = awaitPointerEvent(PointerEventPass.Initial)
                                event.changes.forEach { it.consume() }
                            }
                        }
                    },
            )
        }
    }
}
