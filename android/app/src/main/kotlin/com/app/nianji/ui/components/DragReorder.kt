package com.app.nianji.ui.components

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.scrollBy
import androidx.compose.foundation.lazy.LazyListItemInfo
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiMotion
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Job
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.hypot

/**
 * LazyColumn 轻量长按拖拽排序状态机：
 * 长按满阈值起手后在 PointerEventPass.Initial 阶段独占事件流，彻底杜绝松手误触子项点击与内层滚屏抢事件；
 * 边缘自动滚屏严格限制在可拖拽项范围内，避免被拖卡片滚出视口遭回收。
 */
@Stable
class DragReorderState(
    internal val listState: LazyListState,
    private val scope: CoroutineScope,
    private val edgeZonePx: Float,
    private val maxScrollStepPx: Float,
) {
    var draggingKey by mutableStateOf<String?>(null)
        private set

    var dragOffsetY by mutableFloatStateOf(0f)
        private set

    var settlingKey by mutableStateOf<String?>(null)
        private set

    internal val settleOffsetY = Animatable(0f)

    private var initialIndex by mutableIntStateOf(-1)
    private var currentIndex by mutableIntStateOf(-1)
    private var lastPointerY by mutableFloatStateOf(0f)
    private var autoScrollJob: Job? = null
    private var settleJob: Job? = null
    private var settleSeq: Long = 0L

    val isDragging: Boolean
        get() = draggingKey != null

    internal fun findDraggableItem(pointerY: Float, keys: List<String>): Pair<LazyListItemInfo, Int>? {
        if (keys.size < 2) return null
        val contentY = pointerY - listState.layoutInfo.beforeContentPadding
        val hit = listState.layoutInfo.visibleItemsInfo.firstOrNull { item ->
            val key = item.key as? String ?: return@firstOrNull false
            key in keys && contentY >= item.offset && contentY <= item.offset + item.size
        } ?: return null
        val index = keys.indexOf(hit.key as String)
        return if (index >= 0) hit to index else null
    }

    internal fun startDrag(
        pointerY: Float,
        keys: List<String>,
        onStart: (String) -> Unit,
    ): Boolean {
        val (item, idx) = findDraggableItem(pointerY, keys) ?: return false
        val key = item.key as String
        settleJob?.cancel()
        settleJob = null
        settlingKey = null
        draggingKey = key
        dragOffsetY = 0f
        initialIndex = idx
        currentIndex = idx
        lastPointerY = pointerY
        onStart(key)
        return true
    }

    internal fun onDragDelta(
        pointerY: Float,
        deltaY: Float,
        keysProvider: () -> List<String>,
        onMove: (from: Int, to: Int) -> Unit,
    ) {
        val activeKey = draggingKey ?: return
        lastPointerY = pointerY
        dragOffsetY += deltaY
        val keys = keysProvider()
        checkSwap(activeKey, keys, onMove)
        updateEdgeScroll(keysProvider, onMove)
    }

    internal fun finishDrag(
        reducedMotion: Boolean,
        onCommit: (from: Int, to: Int) -> Unit,
        onUnchanged: () -> Unit,
    ) {
        val from = initialIndex
        val to = currentIndex
        val activeKey = draggingKey
        val residualOffset = dragOffsetY
        reset()
        if (activeKey == null) return
        launchSettleIfNeeded(activeKey, residualOffset, reducedMotion)
        if (from >= 0 && to >= 0 && from != to) {
            onCommit(from, to)
        } else {
            onUnchanged()
        }
    }

    internal fun cancelDrag(reducedMotion: Boolean, onRevert: () -> Unit) {
        val activeKey = draggingKey
        val residualOffset = dragOffsetY
        val moved = initialIndex >= 0 && currentIndex >= 0 && initialIndex != currentIndex
        reset()
        if (activeKey != null) {
            if (!moved) {
                launchSettleIfNeeded(activeKey, residualOffset, reducedMotion)
            }
            onRevert()
        }
    }

    internal fun abortIfInvalid(enabled: Boolean, keys: List<String>, onRevert: () -> Unit) {
        val activeKey = draggingKey ?: return
        if (!enabled || activeKey !in keys) {
            cancelDrag(reducedMotion = true, onRevert = onRevert)
        } else {
            currentIndex = keys.indexOf(activeKey)
        }
    }

    private fun launchSettleIfNeeded(key: String, startOffsetY: Float, reducedMotion: Boolean) {
        settleJob?.cancel()
        settleJob = null
        if (reducedMotion || abs(startOffsetY) < 0.5f) {
            settlingKey = null
            return
        }
        val seq = ++settleSeq
        settlingKey = key
        settleJob = scope.launch(start = CoroutineStart.UNDISPATCHED) {
            try {
                settleOffsetY.snapTo(startOffsetY)
                settleOffsetY.animateTo(0f, NianjiMotion.sheetSettlePxSpec(false))
            } finally {
                if (settleSeq == seq && settlingKey == key) {
                    settlingKey = null
                }
            }
        }
    }

    private fun checkSwap(
        activeKey: String,
        keys: List<String>,
        onMove: (from: Int, to: Int) -> Unit,
    ) {
        val visible = listState.layoutInfo.visibleItemsInfo
        val activeItem = visible.firstOrNull { it.key == activeKey } ?: return
        val activeIdx = keys.indexOf(activeKey)
        if (activeIdx < 0) return
        currentIndex = activeIdx

        val draggedCenter = activeItem.offset + dragOffsetY + activeItem.size * 0.5f
        val target = visible.firstOrNull { candidate ->
            val candKey = candidate.key as? String ?: return@firstOrNull false
            if (candKey == activeKey) return@firstOrNull false
            val candIdx = keys.indexOf(candKey)
            if (candIdx < 0) return@firstOrNull false
            // 布局同步屏障：确保 LazyColumn 已完成上一轮换位布局再做下一次判定，防同帧重入错算。
            if ((candIdx > activeIdx) != (candidate.index > activeItem.index)) return@firstOrNull false
            val candCenter = candidate.offset + candidate.size * 0.5f
            (candIdx > activeIdx && draggedCenter > candCenter) ||
                (candIdx < activeIdx && draggedCenter < candCenter)
        } ?: return

        val targetIdx = keys.indexOf(target.key as String)
        if (targetIdx < 0 || targetIdx == activeIdx) return

        val firstIndexBefore = listState.firstVisibleItemIndex
        val firstOffsetBefore = listState.firstVisibleItemScrollOffset
        val predictedNextOffset = if (targetIdx > activeIdx) {
            target.offset + target.size - activeItem.size
        } else {
            target.offset
        }
        val deltaOffset = predictedNextOffset - activeItem.offset
        dragOffsetY -= deltaOffset
        currentIndex = targetIdx
        onMove(activeIdx, targetIdx)
        if (activeItem.index == firstIndexBefore || target.index == firstIndexBefore) {
            listState.requestScrollToItem(firstIndexBefore, firstOffsetBefore)
        }
    }

    private fun updateEdgeScroll(
        keysProvider: () -> List<String>,
        onMove: (from: Int, to: Int) -> Unit,
    ) {
        val speed = computeEdgeScrollStep(lastPointerY, keysProvider())
        if (speed == 0f) {
            autoScrollJob?.cancel()
            autoScrollJob = null
            return
        }
        if (autoScrollJob?.isActive == true) return
        autoScrollJob = scope.launch {
            while (isActive && draggingKey != null) {
                withFrameNanos { }
                val keys = keysProvider()
                val step = computeEdgeScrollStep(lastPointerY, keys)
                if (step == 0f) break
                val consumed = listState.scrollBy(step)
                if (consumed == 0f) break
                dragOffsetY += consumed
                val activeKey = draggingKey ?: break
                checkSwap(activeKey, keys, onMove)
            }
            autoScrollJob = null
        }
    }

    private fun computeEdgeScrollStep(pointerY: Float, keys: List<String>): Float {
        val activeKey = draggingKey ?: return 0f
        val activeIdx = keys.indexOf(activeKey)
        if (activeIdx < 0) return 0f
        val layoutInfo = listState.layoutInfo
        val viewportHeight = layoutInfo.viewportSize.height.toFloat()
        if (viewportHeight <= 0f || edgeZonePx <= 0f) return 0f

        val topThreshold = layoutInfo.beforeContentPadding + edgeZonePx
        val bottomThreshold = viewportHeight - layoutInfo.afterContentPadding - edgeZonePx
        return when {
            pointerY < topThreshold -> {
                val firstDraggable = layoutInfo.visibleItemsInfo.firstOrNull { it.key == keys.firstOrNull() }
                val canScrollUpForDraggable = firstDraggable == null || firstDraggable.offset < 0
                if (!canScrollUpForDraggable) return 0f
                val ratio = ((topThreshold - pointerY) / edgeZonePx).coerceIn(0f, 1f)
                -maxScrollStepPx * ratio
            }
            pointerY > bottomThreshold -> {
                val lastDraggable = layoutInfo.visibleItemsInfo.firstOrNull { it.key == keys.lastOrNull() }
                val contentBottom = layoutInfo.viewportEndOffset - layoutInfo.afterContentPadding
                val canScrollDownForDraggable = lastDraggable == null ||
                    lastDraggable.offset + lastDraggable.size > contentBottom
                if (!canScrollDownForDraggable) return 0f
                val ratio = ((pointerY - bottomThreshold) / edgeZonePx).coerceIn(0f, 1f)
                maxScrollStepPx * ratio
            }
            else -> 0f
        }
    }

    private fun reset() {
        autoScrollJob?.cancel()
        autoScrollJob = null
        draggingKey = null
        dragOffsetY = 0f
        initialIndex = -1
        currentIndex = -1
    }
}

@Composable
fun rememberDragReorderState(
    listState: LazyListState,
    keys: List<String>,
    enabled: Boolean,
    onRevert: () -> Unit,
): DragReorderState {
    val scope = rememberCoroutineScope()
    val density = LocalDensity.current
    val edgeZonePx = with(density) { 64.dp.toPx() }
    val maxStepPx = with(density) { 14.dp.toPx() }
    val state = remember(listState, edgeZonePx, maxStepPx) {
        DragReorderState(listState, scope, edgeZonePx, maxStepPx)
    }
    val latestRevert by rememberUpdatedState(onRevert)
    LaunchedEffect(enabled, keys) {
        state.abortIfInvalid(enabled, keys, latestRevert)
    }
    return state
}

@Composable
fun Modifier.dragReorderContainer(
    state: DragReorderState,
    keys: List<String>,
    enabled: Boolean,
    onStart: (String) -> Unit = {},
    onMove: (from: Int, to: Int) -> Unit,
    onCommit: (from: Int, to: Int) -> Unit,
    onRevert: () -> Unit,
): Modifier {
    val latestKeys by rememberUpdatedState(keys)
    val latestEnabled by rememberUpdatedState(enabled)
    val latestReduced by rememberUpdatedState(NianjiTheme.reducedMotion)
    val latestOnStart by rememberUpdatedState(onStart)
    val latestOnMove by rememberUpdatedState(onMove)
    val latestOnCommit by rememberUpdatedState(onCommit)
    val latestOnRevert by rememberUpdatedState(onRevert)

    return this.pointerInput(state) {
        val slop = viewConfiguration.touchSlop
        val longPressMs = viewConfiguration.longPressTimeoutMillis
        awaitEachGesture {
            val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
            if (!latestEnabled || state.findDraggableItem(down.position.y, latestKeys) == null) {
                return@awaitEachGesture
            }

            var aborted = false
            val timedOut = withTimeoutOrNull(longPressMs) {
                while (true) {
                    val event = awaitPointerEvent(pass = PointerEventPass.Main)
                    val change = event.changes.firstOrNull { it.id == down.id }
                    if (change == null || !change.pressed || change.isConsumed) {
                        aborted = true
                        break
                    }
                    val moved = hypot(
                        (change.position.x - down.position.x).toDouble(),
                        (change.position.y - down.position.y).toDouble(),
                    )
                    if (moved > slop) {
                        aborted = true
                        break
                    }
                }
            }
            if (aborted || timedOut != null || !latestEnabled) return@awaitEachGesture

            val started = state.startDrag(down.position.y, latestKeys, latestOnStart)
            if (!started) return@awaitEachGesture

            var finishedNormally = false
            try {
                while (state.isDragging) {
                    val event = awaitPointerEvent(pass = PointerEventPass.Initial)
                    val change = event.changes.firstOrNull { it.id == down.id }
                    if (change == null) {
                        state.cancelDrag(latestReduced, latestOnRevert)
                        finishedNormally = true
                        break
                    }
                    // 在 Initial pass 吃掉所有拖动与松手事件，彻底阻断内层 clickable 误触发及 ScrollableNode 抢事件。
                    val dy = change.positionChange().y
                    change.consume()
                    if (!change.pressed) {
                        state.finishDrag(latestReduced, latestOnCommit, latestOnRevert)
                        finishedNormally = true
                        break
                    }
                    if (dy != 0f) {
                        state.onDragDelta(change.position.y, dy, { latestKeys }, latestOnMove)
                    }
                }
            } finally {
                if (!finishedNormally && state.isDragging) {
                    state.cancelDrag(latestReduced, latestOnRevert)
                }
            }
        }
    }
}

/** 拖拽浮起视觉修饰：正在拖动的卡片提升层级、轻微放大与暖墨柔影，松手后临界阻尼平滑落位。 */
@Composable
fun Modifier.dragReorderItem(
    state: DragReorderState,
    key: String,
    shape: Shape = RoundedCornerShape(NianjiDimens.RadiusCard),
): Modifier {
    val dragging = state.draggingKey == key
    val settling = state.settlingKey == key
    val colors = NianjiTheme.colors
    val reduced = NianjiTheme.reducedMotion
    val scale by animateFloatAsState(
        targetValue = if (dragging && !reduced) 1.02f else 1f,
        animationSpec = tween(if (reduced) 0 else 150),
        label = "dragScale",
    )
    val elevation by animateDpAsState(
        targetValue = if (dragging) 8.dp else 0.dp,
        animationSpec = tween(if (reduced) 0 else 150),
        label = "dragElevation",
    )
    val density = LocalDensity.current
    return this
        .zIndex(if (dragging || settling) 1f else 0f)
        .graphicsLayer {
            translationY = when {
                dragging -> state.dragOffsetY
                settling -> state.settleOffsetY.value
                else -> 0f
            }
            scaleX = scale
            scaleY = scale
            shadowElevation = with(density) { elevation.toPx() }
            ambientShadowColor = colors.shadow
            spotShadowColor = colors.shadow
            this.shape = shape
        }
}
