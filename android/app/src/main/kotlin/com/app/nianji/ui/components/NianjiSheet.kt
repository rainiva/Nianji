package com.app.nianji.ui.components

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.Velocity
import androidx.compose.ui.unit.dp
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiMotion
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

@Stable
internal class SheetPortalEntry(
    val id: Long,
    containerColor: Color,
    dismissible: Boolean,
    showDragHandle: Boolean,
    onDismissRequest: () -> Unit,
    modifier: Modifier,
    content: @Composable ColumnScope.() -> Unit,
) {
    var containerColor by mutableStateOf(containerColor)
    var dismissible by mutableStateOf(dismissible)
    var showDragHandle by mutableStateOf(showDragHandle)
    var onDismissRequest by mutableStateOf(onDismissRequest)
    var modifier by mutableStateOf(modifier)
    var content by mutableStateOf(content)
}

@Stable
class NianjiSheetPortalState {
    private var nextId = 1L
    internal val entries = mutableStateListOf<SheetPortalEntry>()
    internal var menuOverlayId by mutableLongStateOf(0L)
    internal var menuOverlay by mutableStateOf<(@Composable () -> Unit)?>(null)
    internal var dialogOverlayId by mutableLongStateOf(0L)
    internal var dialogOverlay by mutableStateOf<(@Composable () -> Unit)?>(null)

    val hasActiveSheet: Boolean
        get() = entries.isNotEmpty() || menuOverlay != null || dialogOverlay != null

    internal fun allocateId(): Long = nextId++

    internal fun upsert(entry: SheetPortalEntry) {
        val index = entries.indexOfFirst { it.id == entry.id }
        if (index < 0) entries.add(entry)
    }

    internal fun remove(id: Long) {
        entries.removeAll { it.id == id }
    }

    internal fun setMenuOverlay(ownerId: Long, content: @Composable () -> Unit) {
        menuOverlayId = ownerId
        menuOverlay = content
    }

    internal fun clearMenuOverlay(ownerId: Long) {
        if (menuOverlayId == ownerId) {
            menuOverlay = null
        }
    }

    internal fun setDialogOverlay(ownerId: Long, content: @Composable () -> Unit) {
        dialogOverlayId = ownerId
        dialogOverlay = content
    }

    internal fun clearDialogOverlay(ownerId: Long) {
        if (dialogOverlayId == ownerId) {
            dialogOverlay = null
        }
    }
}

val LocalNianjiSheetPortal = staticCompositionLocalOf<NianjiSheetPortalState?> { null }
val LocalNianjiSheetDismiss = compositionLocalOf<((() -> Unit) -> Unit)?> { null }

/** 根级半屏与轻浮层宿主：在应用主窗口顶层直接承载宣纸半屏面板与弹出菜单，零跨窗口延迟与坐标偏差。 */
@Composable
fun NianjiSheetOverlayHost(
    portalState: NianjiSheetPortalState,
    modifier: Modifier = Modifier,
) {
    val menu = portalState.menuOverlay
    val dialog = portalState.dialogOverlay
    if (portalState.entries.isEmpty() && menu == null && dialog == null) return
    Box(modifier = modifier.fillMaxSize()) {
        if (menu != null) {
            menu()
        }
        portalState.entries.forEachIndexed { index, entry ->
            val isTop = index == portalState.entries.lastIndex && dialog == null
            key(entry.id) {
                NianjiSheetLayer(
                    entry = entry,
                    isTop = isTop,
                    isStillMounted = { portalState.entries.any { it.id == entry.id } },
                )
            }
        }
        if (dialog != null) {
            dialog()
        }
    }
}

@Composable
private fun NianjiSheetLayer(
    entry: SheetPortalEntry,
    isTop: Boolean,
    isStillMounted: () -> Boolean,
) {
    val colors = NianjiTheme.colors
    val dark = NianjiTheme.dark
    val reduced = NianjiTheme.reducedMotion
    val density = LocalDensity.current
    val scope = rememberCoroutineScope()

    val reveal = remember(entry.id) { Animatable(if (reduced) 1f else 0f) }
    val dragOffset = remember(entry.id) { Animatable(0f) }
    var sheetHeightPx by remember(entry.id) { mutableFloatStateOf(0f) }
    var dragTargetPx by remember(entry.id) { mutableFloatStateOf(0f) }
    var activeDrag by remember(entry.id) { mutableStateOf(false) }
    var dismissing by remember(entry.id) { mutableStateOf(false) }
    var dismissJob by remember(entry.id) { mutableStateOf<Job?>(null) }

    val latestDismissible by rememberUpdatedState(entry.dismissible)
    val latestReduced by rememberUpdatedState(reduced)
    val latestOnDismiss by rememberUpdatedState(entry.onDismissRequest)
    val dismissThresholdPx = with(density) { 84.dp.toPx() }

    LaunchedEffect(entry.id) {
        if (latestReduced) {
            if (!dismissing) reveal.snapTo(1f)
        } else {
            // 等待 1 帧让面板完成首帧高度测量，再检查是否已请求退场，避免关闭竞态闪现。
            withFrameNanos {}
            if (!dismissing) {
                reveal.animateTo(1f, NianjiMotion.sheetEnterSpec(false))
            }
        }
    }

    // 写库启动将 dismissible 切为 false 时，立即取消可能正在进行的退场与残留拖拽，防止锁死透明假死。
    LaunchedEffect(entry.dismissible) {
        if (!entry.dismissible) {
            if (dismissing) {
                dismissJob?.cancel()
                dismissJob = null
                dismissing = false
                if (latestReduced) reveal.snapTo(1f)
                else reveal.animateTo(1f, NianjiMotion.sheetEnterSpec(false))
            }
            if (activeDrag || dragTargetPx > 0f || dragOffset.value > 0f) {
                activeDrag = false
                dragTargetPx = 0f
                if (latestReduced) dragOffset.snapTo(0f)
                else dragOffset.animateTo(0f, NianjiMotion.sheetSettlePxSpec(false))
            }
        }
    }

    fun applyDragDelta(deltaY: Float): Float {
        // 以当前真实视觉位移 dragOffset.value 作为接管起点，避免回弹中途再抓起产生瞬跳。
        val base = if (activeDrag) dragTargetPx else dragOffset.value.coerceAtLeast(0f)
        val next = (base + deltaY).coerceAtLeast(0f)
        val consumed = next - base
        if (consumed != 0f || !activeDrag) {
            activeDrag = next > 0f
            dragTargetPx = next
            scope.launch(start = CoroutineStart.UNDISPATCHED) {
                dragOffset.snapTo(next)
            }
        }
        return consumed
    }

    fun requestSmoothDismiss(
        velocityPxPerSec: Float = 0f,
        afterClosed: () -> Unit = latestOnDismiss,
    ) {
        if (dismissing || !latestDismissible) return
        dismissing = true
        val liveDrag = (if (activeDrag) dragTargetPx else dragOffset.value).coerceAtLeast(0f)
        activeDrag = false
        dragTargetPx = 0f
        dismissJob = scope.launch {
            var handedOff = false
            var cancelled = false
            try {
                val h = sheetHeightPx
                if (h > 1f && liveDrag > 0f) {
                    val effectiveReveal = (reveal.value - liveDrag / h).coerceIn(0f, 1f)
                    dragOffset.snapTo(0f)
                    reveal.snapTo(effectiveReveal)
                } else {
                    dragOffset.snapTo(0f)
                }
                if (!latestReduced && reveal.value > 0.001f) {
                    val normVelocity = if (h > 1f && velocityPxPerSec > 0f) {
                        -(velocityPxPerSec / h).coerceIn(0f, 8f)
                    } else {
                        0f
                    }
                    reveal.animateTo(
                        targetValue = 0f,
                        animationSpec = NianjiMotion.sheetExitSpec(false),
                        initialVelocity = normVelocity,
                    )
                } else {
                    reveal.snapTo(0f)
                }
                if (!latestDismissible) {
                    return@launch
                }
                handedOff = true
                afterClosed()
                // 宿主页卸载 NianjiModalSheet 在下一帧 onDispose 才移出 portal，连等两帧并确认仍在场后再复位防假死。
                withFrameNanos {}
                withFrameNanos {}
            } catch (e: CancellationException) {
                cancelled = true
                throw e
            } finally {
                if (isStillMounted()) {
                    dismissing = false
                    if (!cancelled && (!handedOff || latestDismissible)) {
                        scope.launch {
                            if (!dismissing && isStillMounted()) {
                                if (latestReduced) reveal.snapTo(1f)
                                else reveal.animateTo(1f, NianjiMotion.sheetEnterSpec(false))
                            }
                        }
                    }
                }
            }
        }
    }

    fun settleDrag(velocityY: Float = 0f) {
        if (dismissing) return
        val cur = (if (activeDrag) dragTargetPx else dragOffset.value).coerceAtLeast(0f)
        activeDrag = false
        dragTargetPx = 0f
        val threshold = if (sheetHeightPx > 0f) minOf(dismissThresholdPx, sheetHeightPx * 0.28f) else dismissThresholdPx
        if (latestDismissible && cur > 0f && (cur >= threshold || velocityY > 900f)) {
            requestSmoothDismiss(velocityPxPerSec = velocityY.coerceAtLeast(0f))
        } else if (cur > 0f || dragOffset.value > 0f) {
            scope.launch {
                if (latestReduced) {
                    dragOffset.snapTo(0f)
                } else {
                    dragOffset.animateTo(
                        targetValue = 0f,
                        animationSpec = NianjiMotion.sheetSettlePxSpec(false),
                        initialVelocity = velocityY.coerceIn(-1200f, 1200f),
                    )
                }
            }
        }
    }

    val smoothDismissCallback = remember(entry.id) {
        { afterClosed: () -> Unit -> requestSmoothDismiss(afterClosed = afterClosed) }
    }

    BackHandler(enabled = isTop) {
        requestSmoothDismiss()
    }

    val nestedScroll = remember(entry.id) {
        object : NestedScrollConnection {
            override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
                if (!latestDismissible || dismissing) return Offset.Zero
                val currentPull = if (activeDrag) dragTargetPx else dragOffset.value
                if (available.y < 0f && currentPull > 0f) {
                    val consumed = applyDragDelta(available.y)
                    return Offset(0f, consumed)
                }
                return Offset.Zero
            }

            override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset {
                if (!latestDismissible || dismissing) return Offset.Zero
                if (source == NestedScrollSource.UserInput && available.y > 0f) {
                    val used = applyDragDelta(available.y)
                    return Offset(0f, used)
                }
                return Offset.Zero
            }

            override suspend fun onPreFling(available: Velocity): Velocity {
                val currentPull = if (activeDrag) dragTargetPx else dragOffset.value
                if (currentPull > 0f) {
                    settleDrag(available.y)
                    return available
                }
                return Velocity.Zero
            }
        }
    }

    val sheetShape = RoundedCornerShape(topStart = NianjiDimens.RadiusSheet, topEnd = NianjiDimens.RadiusSheet)

    Box(modifier = Modifier.fillMaxSize()) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .graphicsLayer {
                    val progress = reveal.value.coerceIn(0f, 1f)
                    val downDrag = dragOffset.value.coerceAtLeast(0f)
                    val dragRatio = if (sheetHeightPx > 1f) (downDrag / sheetHeightPx).coerceIn(0f, 1f) else 0f
                    alpha = (progress * (1f - dragRatio * 0.85f)).coerceIn(0f, 1f)
                }
                .background(colors.scrim)
                // 消费遮罩层全部滑动事件，防止在面板上方暗幕区上下滑穿透拖动底层列表。
                .pointerInput(entry.id) {
                    awaitPointerEventScope {
                        while (true) {
                            val event = awaitPointerEvent(PointerEventPass.Final)
                            event.changes.forEach { it.consume() }
                        }
                    }
                }
                .pointerInput(entry.id) {
                    detectTapGestures { requestSmoothDismiss() }
                },
        )

        Box(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(top = 24.dp)
                .onSizeChanged { sz ->
                    if (sz.height > 0) sheetHeightPx = sz.height.toFloat()
                }
                .graphicsLayer {
                    val progress = reveal.value.coerceIn(0f, 1f)
                    val h = if (sheetHeightPx > 0f) sheetHeightPx else size.height
                    translationY = (1f - progress) * h + dragOffset.value.coerceAtLeast(0f)
                }
                .then(entry.modifier)
                .shadow(
                    elevation = if (dark) 20.dp else 16.dp,
                    shape = sheetShape,
                    ambientColor = colors.shadow,
                    spotColor = colors.shadow,
                )
                .clip(sheetShape)
                .background(entry.containerColor)
                // 退场期间用 Initial 自顶向下抢先拦截所有触摸，杜绝动画未落定前穿透点击面板内保存/删除按钮。
                .pointerInput(entry.id) {
                    awaitPointerEventScope {
                        while (true) {
                            val event = awaitPointerEvent(PointerEventPass.Initial)
                            if (dismissing) {
                                event.changes.forEach { it.consume() }
                            }
                        }
                    }
                }
                .pointerInput(entry.id) {
                    detectTapGestures { }
                }
                .nestedScroll(nestedScroll),
        ) {
            CompositionLocalProvider(
                LocalContentColor provides colors.text,
                LocalNianjiSheetDismiss provides smoothDismissCallback,
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .navigationBarsPadding()
                        .imePadding(),
                ) {
                    if (entry.showDragHandle) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clearAndSetSemantics {}
                                .pointerInput(entry.id) {
                                    val tracker = VelocityTracker()
                                    var cumulativeY = 0f
                                    detectVerticalDragGestures(
                                        onDragStart = {
                                            tracker.resetTracking()
                                            cumulativeY = dragOffset.value.coerceAtLeast(0f)
                                            activeDrag = true
                                            dragTargetPx = cumulativeY
                                        },
                                        onVerticalDrag = { change, dragAmount ->
                                            if (latestDismissible && !dismissing) {
                                                cumulativeY = (cumulativeY + dragAmount).coerceAtLeast(0f)
                                                tracker.addPosition(change.uptimeMillis, Offset(0f, cumulativeY))
                                                applyDragDelta(dragAmount)
                                            }
                                        },
                                        onDragEnd = {
                                            val vy = tracker.calculateVelocity().y
                                            tracker.resetTracking()
                                            settleDrag(vy)
                                        },
                                        onDragCancel = {
                                            tracker.resetTracking()
                                            settleDrag(0f)
                                        },
                                    )
                                }
                                .padding(top = 8.dp, bottom = 4.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Box(
                                modifier = Modifier
                                    .width(36.dp)
                                    .height(4.dp)
                                    .clip(RoundedCornerShape(NianjiDimens.RadiusPill))
                                    .background(colors.control.copy(alpha = 0.35f)),
                            )
                        }
                    }
                    entry.content(this)
                }
            }
        }
    }
}

/**
 * 宣纸/润玉底部半屏面板：挂载于应用根容器顶层（零新建 Dialog 窗口延迟），
 * 自带顶部温润拖拽条、跟手速度继承下拉关闭与临界阻尼弹簧浮起，写库进行中传 dismissible = false 锁定退场。
 */
@Composable
fun NianjiModalSheet(
    onDismissRequest: () -> Unit,
    modifier: Modifier = Modifier,
    containerColor: Color = NianjiTheme.colors.surface,
    dismissible: Boolean = true,
    showDragHandle: Boolean = true,
    content: @Composable ColumnScope.() -> Unit,
) {
    val portal = LocalNianjiSheetPortal.current
    if (portal != null) {
        val entryId = remember { portal.allocateId() }
        val entry = remember(entryId) {
            SheetPortalEntry(
                id = entryId,
                containerColor = containerColor,
                dismissible = dismissible,
                showDragHandle = showDragHandle,
                onDismissRequest = onDismissRequest,
                modifier = modifier,
                content = content,
            )
        }
        SideEffect {
            entry.containerColor = containerColor
            entry.dismissible = dismissible
            entry.showDragHandle = showDragHandle
            entry.onDismissRequest = onDismissRequest
            entry.modifier = modifier
            entry.content = content
        }
        DisposableEffect(portal, entryId) {
            portal.upsert(entry)
            onDispose { portal.remove(entryId) }
        }
    } else {
        val fallbackId by remember { mutableLongStateOf(0L) }
        val entry = remember(fallbackId) {
            SheetPortalEntry(
                id = fallbackId,
                containerColor = containerColor,
                dismissible = dismissible,
                showDragHandle = showDragHandle,
                onDismissRequest = onDismissRequest,
                modifier = modifier,
                content = content,
            )
        }
        SideEffect {
            entry.containerColor = containerColor
            entry.dismissible = dismissible
            entry.showDragHandle = showDragHandle
            entry.onDismissRequest = onDismissRequest
            entry.modifier = modifier
            entry.content = content
        }
        NianjiSheetLayer(entry = entry, isTop = true, isStillMounted = { true })
    }
}

/** 半屏面板共用页头：楷体标题 + 右上角垃圾桶（可选）与关闭 ×，用 layout 精确扣减右侧与顶部 12dp 热区留白。 */
@Composable
fun SheetHeader(
    title: String,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
    showDelete: Boolean = false,
    deleteLabel: String = "删除",
    onDelete: (() -> Unit)? = null,
    busy: Boolean = false,
    bottomGap: Dp = NianjiDimens.SpaceS,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val smoothDismiss = LocalNianjiSheetDismiss.current
    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(bottom = bottomGap),
        verticalAlignment = Alignment.Top,
    ) {
        Text(
            text = title,
            fontFamily = fonts.title,
            fontSize = NianjiDimens.FsSection,
            color = colors.text,
            modifier = Modifier.weight(1f),
        )
        Row(
            modifier = Modifier.layout { measurable, constraints ->
                val placeable = measurable.measure(constraints)
                val trim = 12.dp.roundToPx()
                val layoutW = (placeable.width - trim).coerceAtLeast(0)
                val layoutH = (placeable.height - trim).coerceAtLeast(0)
                layout(layoutW, layoutH) {
                    placeable.placeRelative(0, -trim)
                }
            },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (showDelete && onDelete != null) {
                HeaderIconButton(
                    glyph = NianjiIcons.Trash,
                    contentDescription = deleteLabel,
                    onClick = onDelete,
                    color = colors.muted,
                    enabled = !busy,
                )
            }
            HeaderIconButton(
                glyph = NianjiIcons.Close,
                contentDescription = "关闭",
                onClick = {
                    if (smoothDismiss != null) smoothDismiss(onClose) else onClose()
                },
                color = colors.text,
                enabled = !busy,
            )
        }
    }
}
