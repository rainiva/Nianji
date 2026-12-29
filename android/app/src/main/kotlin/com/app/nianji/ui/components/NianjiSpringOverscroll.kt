package com.app.nianji.ui.components

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Velocity
import androidx.compose.ui.unit.dp
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.sign

private val MAX_OVERSCROLL_PULL = 260.dp

/**
 * 鸿蒙同款双向物理平移弹簧越界回弹状态（对齐 EdgeEffect.Spring, { alwaysEnabled: true }）：
 * - 即使列表只有 1 张卡片（不满一屏，maxValue == 0），上推和下拉依然能平滑带阻尼平移；
 * - 绝不对文字与圆圈做橡胶拉伸变形，只做柔和渐进阻尼平移；
 * - 松手以临界阻尼无过冲弹簧温润回弹，上推期间实时暴露 offsetY 联动顶部双档真毛玻璃。
 */
@Stable
class NianjiSpringOverscrollState internal constructor(
    private val scope: CoroutineScope,
    private val maxPullPx: Float,
    private val readReduced: () -> Boolean,
) {
    private val anim = Animatable(0f)
    private var rawPullPx: Float = 0f
    private var dragging: Boolean = false
    private var settling: Boolean = false
    private var settleSeq: Long = 0L
    private var settleJob: Job? = null
    private var fallbackJob: Job? = null

    /** 当前视觉越界平移量（px）：< 0 为上推越界，> 0 为下拉越界。 */
    var offsetY by mutableFloatStateOf(0f)
        private set

    internal fun cancelFallbackSettle() {
        fallbackJob?.cancel()
        fallbackJob = null
    }

    private fun syncFromCurrentAnim() {
        cancelFallbackSettle()
        if (!dragging) {
            settleJob?.cancel()
            settleJob = null
            settling = false
            rawPullPx = inverseDampedOverscroll(anim.value, maxPullPx)
            dragging = true
        }
    }

    private fun applyRaw(nextRaw: Float) {
        rawPullPx = nextRaw
        val nextVisual = dampedOverscroll(nextRaw, maxPullPx)
        offsetY = nextVisual
        scope.launch(start = CoroutineStart.UNDISPATCHED) {
            anim.snapTo(nextVisual)
        }
    }

    internal fun consumePreScroll(deltaY: Float): Float {
        val current = offsetY
        if (abs(current) < 0.5f) return 0f
        // 当处于越界状态且手指反向往回拉时，优先消费越界位移归零，避免列表跳滚。
        if (current > 0f && deltaY < 0f) {
            syncFromCurrentAnim()
            val prevRaw = rawPullPx
            val nextRaw = (prevRaw + deltaY).coerceAtLeast(0f)
            applyRaw(nextRaw)
            return nextRaw - prevRaw
        }
        if (current < 0f && deltaY > 0f) {
            syncFromCurrentAnim()
            val prevRaw = rawPullPx
            val nextRaw = (prevRaw + deltaY).coerceAtMost(0f)
            applyRaw(nextRaw)
            return nextRaw - prevRaw
        }
        return 0f
    }

    internal fun consumePostScroll(availableY: Float): Float {
        if (abs(availableY) < 0.01f) return 0f
        syncFromCurrentAnim()
        applyRaw(rawPullPx + availableY)
        return availableY
    }

    internal fun settle(velocityY: Float = 0f) {
        cancelFallbackSettle()
        dragging = false
        rawPullPx = 0f
        if (abs(offsetY) < 0.5f && abs(anim.value) < 0.5f) {
            settleJob?.cancel()
            settleJob = null
            settling = false
            offsetY = 0f
            return
        }
        settleJob?.cancel()
        val seq = ++settleSeq
        settling = true
        settleJob = scope.launch {
            try {
                if (readReduced()) {
                    anim.snapTo(0f)
                    offsetY = 0f
                } else {
                    // 仅允许朝向 0 或柔和截断的初速度，防止松手向远离原位方向反冲。
                    val clampedVel = when {
                        anim.value > 0f -> velocityY.coerceIn(-1600f, 320f)
                        anim.value < 0f -> velocityY.coerceIn(-320f, 1600f)
                        else -> 0f
                    }
                    anim.animateTo(
                        targetValue = 0f,
                        animationSpec = spring(
                            dampingRatio = Spring.DampingRatioNoBouncy,
                            stiffness = 340f,
                            visibilityThreshold = 0.5f,
                        ),
                        initialVelocity = clampedVel,
                    ) {
                        offsetY = value
                    }
                    offsetY = 0f
                }
            } finally {
                if (settleSeq == seq) {
                    settling = false
                }
            }
        }
    }

    internal fun scheduleFallbackSettle() {
        if (!dragging || settling) return
        fallbackJob?.cancel()
        fallbackJob = scope.launch {
            withFrameNanos {}
            if (dragging && !settling) {
                settle(0f)
            }
        }
    }
}

@Composable
fun rememberNianjiSpringOverscroll(): NianjiSpringOverscrollState {
    val scope = rememberCoroutineScope()
    val density = LocalDensity.current
    val maxPullPx = with(density) { MAX_OVERSCROLL_PULL.toPx() }
    val reduced by rememberUpdatedState(NianjiTheme.reducedMotion)
    return remember(scope, maxPullPx) {
        NianjiSpringOverscrollState(
            scope = scope,
            maxPullPx = maxPullPx,
            readReduced = { reduced },
        )
    }
}

/**
 * 为滚动容器挂接鸿蒙同款双向弹簧越界回弹（不拉伸字体/卡片，纯物理阻尼平移）：
 * 建议放在 .nianjiFogSource(...) 之后、.verticalScroll / LazyColumn 之前，
 * 使上推越界平移的内容直接滑入顶栏毛玻璃采样区并实时柔和虚化。
 */
@Composable
fun Modifier.nianjiSpringOverscroll(
    state: NianjiSpringOverscrollState,
    enabled: Boolean = true,
): Modifier {
    val latestEnabled by rememberUpdatedState(enabled)
    LaunchedEffect(enabled) {
        if (!enabled && abs(state.offsetY) >= 0.5f) {
            state.settle(0f)
        }
    }
    val connection = remember(state) {
        object : NestedScrollConnection {
            override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
                if (!latestEnabled || source != NestedScrollSource.UserInput) return Offset.Zero
                val consumedY = state.consumePreScroll(available.y)
                return if (consumedY != 0f) Offset(0f, consumedY) else Offset.Zero
            }

            override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset {
                if (!latestEnabled || source != NestedScrollSource.UserInput) return Offset.Zero
                val usedY = state.consumePostScroll(available.y)
                return if (usedY != 0f) Offset(0f, usedY) else Offset.Zero
            }

            override suspend fun onPreFling(available: Velocity): Velocity {
                if (abs(state.offsetY) >= 0.5f) {
                    state.settle(available.y)
                    return Velocity(0f, available.y)
                }
                return Velocity.Zero
            }

            override suspend fun onPostFling(consumed: Velocity, available: Velocity): Velocity {
                if (abs(state.offsetY) >= 0.5f) {
                    state.settle(available.y)
                }
                return Velocity.Zero
            }
        }
    }

    return this
        .pointerInput(state) {
            // 双保险：当无 fling 速度或手势中途被外部取消时，在全部触点抬起后立即温润回弹，重新按下时取消挂起回弹。
            awaitPointerEventScope {
                while (true) {
                    val event = awaitPointerEvent(PointerEventPass.Final)
                    if (event.changes.any { it.pressed }) {
                        state.cancelFallbackSettle()
                    } else {
                        state.scheduleFallbackSettle()
                    }
                }
            }
        }
        .nestedScroll(connection)
        .graphicsLayer {
            translationY = state.offsetY
        }
}

private const val OVERSCROLL_DAMPING_SCALE = 1.35f

/** 渐进阻尼曲线：原点斜率约 0.74（严格 <= 1 绝不超速），大位移平滑收敛在 maxPullPx 内。 */
internal fun dampedOverscroll(raw: Float, maxPullPx: Float): Float {
    val absRaw = abs(raw)
    if (absRaw < 0.01f || maxPullPx <= 1f) return 0f
    val ratio = absRaw / (maxPullPx * OVERSCROLL_DAMPING_SCALE)
    val curved = maxPullPx * (1f - 1f / (1f + ratio))
    return sign(raw) * curved
}

/** 渐进阻尼反函数：用于弹簧回弹中途再次接管手势时无缝还原拉动起点。 */
internal fun inverseDampedOverscroll(dampedVal: Float, maxPullPx: Float): Float {
    val absVal = abs(dampedVal).coerceAtMost(maxPullPx * 0.96f)
    if (absVal < 0.01f || maxPullPx <= 1f) return 0f
    val ratio = absVal / (maxPullPx - absVal)
    return sign(dampedVal) * ratio * (maxPullPx * OVERSCROLL_DAMPING_SCALE)
}

/** 计算包含上推越界时的顶部毛玻璃激活条件（ScrollState 版）。 */
fun isTopFogActive(scrollState: ScrollState, overscroll: NianjiSpringOverscrollState): Boolean =
    scrollState.value > 2 || overscroll.offsetY < -2f

/** 计算包含上推越界时的顶部毛玻璃激活条件（LazyListState 版）。 */
fun isTopFogActive(listState: LazyListState, overscroll: NianjiSpringOverscrollState): Boolean =
    listState.firstVisibleItemIndex > 0 || listState.firstVisibleItemScrollOffset > 2 || overscroll.offsetY < -2f
