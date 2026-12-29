package com.app.nianji.ui.components

import android.os.Build
import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.State
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlurEffect
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TileMode
import androidx.compose.ui.graphics.layer.GraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntSize
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlin.math.roundToInt

enum class FogEdge {
    TOP,
    BOTTOM,
}

/**
 * 顶/底蝉翼润玉双档渐进磨砂毛玻璃共享上下文：
 * - 由 NianjiFogBox 创建并注入 LocalNianjiFogBackdrop（仅 API 31+ 分配 GPU GraphicsLayer）；
 * - EdgeFog 将实时透明度 State 与高度注册到对应边缘，卸载时校验归属权后清理；
 * - 底层滚动容器挂载 Modifier.nianjiFogSource(scrollState / listState)，同帧原子合成双档渐进磨砂 + 微透玉雾。
 */
@Stable
class NianjiFogBackdropState internal constructor(
    internal val sourceLayer: GraphicsLayer?,
    internal val topLayers: ProgressiveEdgeLayers?,
    internal val bottomLayers: ProgressiveEdgeLayers?,
    internal val blurSupported: Boolean,
) {
    internal var topAlphaState by mutableStateOf<State<Float>?>(null)
    internal var topHeightPx by mutableFloatStateOf(0f)
    internal var bottomAlphaState by mutableStateOf<State<Float>?>(null)
    internal var bottomHeightPx by mutableFloatStateOf(0f)
    internal val topBrushCache = EdgeBrushCache()
    internal val bottomBrushCache = EdgeBrushCache()
    private var cachedSoftPx: Float = -1f
    private var cachedSoftEffect: BlurEffect? = null
    private var cachedCorePx: Float = -1f
    private var cachedCoreEffect: BlurEffect? = null

    internal fun softBlurEffectFor(radiusPx: Float): BlurEffect {
        val existing = cachedSoftEffect
        if (existing != null && cachedSoftPx == radiusPx) return existing
        return BlurEffect(radiusPx, radiusPx, TileMode.Clamp).also {
            cachedSoftPx = radiusPx
            cachedSoftEffect = it
        }
    }

    internal fun coreBlurEffectFor(radiusPx: Float): BlurEffect {
        val existing = cachedCoreEffect
        if (existing != null && cachedCorePx == radiusPx) return existing
        return BlurEffect(radiusPx, radiusPx, TileMode.Clamp).also {
            cachedCorePx = radiusPx
            cachedCoreEffect = it
        }
    }

    internal fun update(edge: FogEdge, heightPx: Float, alphaState: State<Float>) {
        if (edge == FogEdge.TOP) {
            topHeightPx = heightPx
            topAlphaState = alphaState
        } else {
            bottomHeightPx = heightPx
            bottomAlphaState = alphaState
        }
    }

    internal fun clearIfOwned(edge: FogEdge, owner: State<Float>) {
        if (edge == FogEdge.TOP) {
            if (topAlphaState === owner) {
                topAlphaState = null
                topHeightPx = 0f
            }
        } else {
            if (bottomAlphaState === owner) {
                bottomAlphaState = null
                bottomHeightPx = 0f
            }
        }
    }
}

val LocalNianjiFogBackdrop = compositionLocalOf<NianjiFogBackdropState?> { null }

@Composable
private fun rememberProgressiveEdgeLayers(enabled: Boolean): ProgressiveEdgeLayers? {
    if (!enabled) return null
    val softBlur = rememberGraphicsLayer()
    val coreBlur = rememberGraphicsLayer()
    val softFeather = rememberGraphicsLayer()
    val coreFeather = rememberGraphicsLayer()
    return remember(softBlur, coreBlur, softFeather, coreFeather) {
        ProgressiveEdgeLayers(softBlur, coreBlur, softFeather, coreFeather)
    }
}

@Composable
fun rememberNianjiFogBackdrop(): NianjiFogBackdropState {
    val blurSupported = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
    val sourceLayer = if (blurSupported) rememberGraphicsLayer() else null
    val topLayers = rememberProgressiveEdgeLayers(blurSupported)
    val bottomLayers = rememberProgressiveEdgeLayers(blurSupported)
    return remember(sourceLayer, topLayers, bottomLayers, blurSupported) {
        NianjiFogBackdropState(
            sourceLayer = sourceLayer,
            topLayers = topLayers,
            bottomLayers = bottomLayers,
            blurSupported = blurSupported,
        )
    }
}

/** 带真硬件双档渐进磨砂毛玻璃上下文的页面根容器。 */
@Composable
fun NianjiFogBox(
    modifier: Modifier = Modifier,
    contentAlignment: Alignment = Alignment.TopStart,
    content: @Composable BoxScope.() -> Unit,
) {
    val backdrop = rememberNianjiFogBackdrop()
    CompositionLocalProvider(LocalNianjiFogBackdrop provides backdrop) {
        Box(
            modifier = modifier,
            contentAlignment = contentAlignment,
            content = content,
        )
    }
}

/** 挂载在 verticalScroll 之前的视口修饰符：绘制阶段惰性订阅 scrollState 与弹簧越界偏移，滚动/回弹每帧实时刷新且零重组。 */
@Composable
fun Modifier.nianjiFogSource(
    scrollState: ScrollState,
    overscroll: NianjiSpringOverscrollState? = null,
): Modifier =
    nianjiFogSourceInternal {
        val overPx = overscroll?.offsetY?.roundToInt() ?: 0
        scrollState.value * 1000 + overPx
    }

/** 挂载在 LazyColumn 上的视口修饰符：绘制阶段惰性订阅首项偏移与弹簧越界偏移，滚动/回弹每帧实时刷新且零重组。 */
@Composable
fun Modifier.nianjiFogSource(
    listState: LazyListState,
    overscroll: NianjiSpringOverscrollState? = null,
): Modifier =
    nianjiFogSourceInternal {
        val overPx = overscroll?.offsetY?.roundToInt() ?: 0
        listState.firstVisibleItemIndex * 100_000 + listState.firstVisibleItemScrollOffset + overPx
    }

@Composable
private fun Modifier.nianjiFogSourceInternal(readScrollSignal: () -> Int): Modifier {
    val backdrop = LocalNianjiFogBackdrop.current ?: return this
    val colors = NianjiTheme.colors
    val dark = NianjiTheme.dark
    return this.drawWithContent {
        val topA = backdrop.topAlphaState?.value ?: 0f
        val topH = backdrop.topHeightPx
        val botA = backdrop.bottomAlphaState?.value ?: 0f
        val botH = backdrop.bottomHeightPx
        val drawTop = topA > 0.001f && topH > 1f
        val drawBot = botA > 0.001f && botH > 1f

        if (!drawTop && !drawBot) {
            drawContent()
            return@drawWithContent
        }

        // 在 draw 阶段惰性订阅滚动偏移，避免 verticalScroll 仅改子 RenderNode 平移时跳过外层模糊刷新。
        readScrollSignal()

        val w = size.width.roundToInt()
        val h = size.height.roundToInt()
        if (w <= 0 || h <= 0) {
            drawContent()
            return@drawWithContent
        }

        val tailPx = NianjiDimens.FogTail.toPx()
        val sourceLayer = backdrop.sourceLayer
        val topLayers = backdrop.topLayers
        val bottomLayers = backdrop.bottomLayers
        val canHardwareBlur = backdrop.blurSupported &&
            sourceLayer != null &&
            topLayers != null &&
            bottomLayers != null &&
            drawContext.canvas.nativeCanvas.isHardwareAccelerated

        if (!canHardwareBlur) {
            drawContent()
            if (drawTop) {
                drawFallbackFog(FogEdge.TOP, topH.coerceAtMost(size.height), tailPx, topA, colors)
            }
            if (drawBot) {
                drawFallbackFog(FogEdge.BOTTOM, botH.coerceAtMost(size.height), tailPx, botA, colors)
            }
            return@drawWithContent
        }

        sourceLayer.clip = true
        sourceLayer.record(size = IntSize(w, h)) {
            drawRect(colors.paper)
            this@drawWithContent.drawContent()
        }
        drawLayer(sourceLayer)

        val softEffect = backdrop.softBlurEffectFor(SOFT_BLUR_RADIUS.toPx())
        val coreEffect = backdrop.coreBlurEffectFor(CORE_BLUR_RADIUS.toPx())
        val samplePadPx = BLUR_SAMPLE_PAD.toPx().roundToInt()

        if (drawTop) {
            drawProgressiveBlurredEdge(
                edge = FogEdge.TOP,
                sourceLayer = sourceLayer,
                layers = topLayers,
                brushCache = backdrop.topBrushCache,
                softEffect = softEffect,
                coreEffect = coreEffect,
                totalWidth = w,
                totalHeight = h,
                stripHeightPx = topH.coerceAtMost(size.height),
                tailPx = tailPx,
                samplePadPx = samplePadPx,
                alpha = topA,
                colors = colors,
                dark = dark,
            )
        }
        if (drawBot) {
            drawProgressiveBlurredEdge(
                edge = FogEdge.BOTTOM,
                sourceLayer = sourceLayer,
                layers = bottomLayers,
                brushCache = backdrop.bottomBrushCache,
                softEffect = softEffect,
                coreEffect = coreEffect,
                totalWidth = w,
                totalHeight = h,
                stripHeightPx = botH.coerceAtMost(size.height),
                tailPx = tailPx,
                samplePadPx = samplePadPx,
                alpha = botA,
                colors = colors,
                dark = dark,
            )
        }
    }
}

/**
 * 顶/底蝉翼润玉渐进羽化毛玻璃声明点：
 * - 处于 NianjiFogBox 内时，实时向共享宿主注册高度与 180ms 淡入淡出透明度，由底层滚动源原子合成双档磨砂；
 * - 若脱离 NianjiFogBox 独立使用（预览/隔离测试），自动原位退化为柔和宣纸渐进雾（Android 8-11 同样自动退化）。
 */
@Composable
fun EdgeFog(
    edge: FogEdge,
    active: Boolean,
    height: Dp,
    modifier: Modifier = Modifier,
) {
    val colors = NianjiTheme.colors
    val reduced = NianjiTheme.reducedMotion
    val backdrop = LocalNianjiFogBackdrop.current
    val density = LocalDensity.current
    val alphaState = animateFloatAsState(
        targetValue = if (active) 1f else 0f,
        animationSpec = tween(
            durationMillis = if (reduced) 0 else NianjiDimens.FOG_FADE_MS,
            easing = LinearOutSlowInEasing,
        ),
        label = "edgeFogAlpha",
    )

    if (backdrop != null) {
        val heightPx = with(density) { height.toPx() }
        SideEffect {
            backdrop.update(edge = edge, heightPx = heightPx, alphaState = alphaState)
        }
        DisposableEffect(backdrop, edge, alphaState) {
            onDispose { backdrop.clearIfOwned(edge, alphaState) }
        }
        return
    }

    Spacer(
        modifier = modifier
            .fillMaxWidth()
            .height(height)
            .clearAndSetSemantics {}
            .drawWithCache {
                val tailPx = NianjiDimens.FogTail.toPx()
                onDrawBehind {
                    val alpha = alphaState.value
                    if (alpha > 0.001f) {
                        drawFallbackFog(edge, size.height, tailPx, alpha, colors)
                    }
                }
            },
    )
}

/**
 * 滚动区上下渐隐提示边：挂在 verticalScroll 之前的视口修饰符上，
 * 仅在仍有上下溢出内容时柔和叠入背景底色，无滚动条也能直观感知可滚动。
 */
fun Modifier.verticalFadingEdge(
    scrollState: ScrollState,
    backgroundColor: Color,
    enabled: Boolean = true,
    edgeLength: Dp = NianjiDimens.SpaceL,
): Modifier {
    if (!enabled) return this
    return this.drawWithContent {
        drawContent()
        val fadePx = edgeLength.toPx().coerceAtMost(size.height * 0.45f)
        if (fadePx <= 0f) return@drawWithContent
        val clear = backgroundColor.copy(alpha = 0f)
        if (scrollState.canScrollBackward) {
            drawRect(
                brush = Brush.verticalGradient(
                    colors = listOf(backgroundColor, clear),
                    startY = 0f,
                    endY = fadePx,
                ),
                topLeft = Offset.Zero,
                size = Size(size.width, fadePx),
            )
        }
        if (scrollState.canScrollForward) {
            val top = size.height - fadePx
            drawRect(
                brush = Brush.verticalGradient(
                    colors = listOf(clear, backgroundColor),
                    startY = top,
                    endY = size.height,
                ),
                topLeft = Offset(0f, top),
                size = Size(size.width, fadePx),
            )
        }
    }
}

/** 横向滚动条左右渐隐提示边：挂在 horizontalScroll 之前。 */
fun Modifier.horizontalFadingEdge(
    scrollState: ScrollState,
    backgroundColor: Color,
    enabled: Boolean = true,
    edgeLength: Dp = NianjiDimens.SpaceL,
): Modifier {
    if (!enabled) return this
    return this.drawWithContent {
        drawContent()
        val fadePx = edgeLength.toPx().coerceAtMost(size.width * 0.35f)
        if (fadePx <= 0f) return@drawWithContent
        val clear = backgroundColor.copy(alpha = 0f)
        if (scrollState.canScrollBackward) {
            drawRect(
                brush = Brush.horizontalGradient(
                    colors = listOf(backgroundColor, clear),
                    startX = 0f,
                    endX = fadePx,
                ),
                topLeft = Offset.Zero,
                size = Size(fadePx, size.height),
            )
        }
        if (scrollState.canScrollForward) {
            val left = size.width - fadePx
            drawRect(
                brush = Brush.horizontalGradient(
                    colors = listOf(clear, backgroundColor),
                    startX = left,
                    endX = size.width,
                ),
                topLeft = Offset(left, 0f),
                size = Size(fadePx, size.height),
            )
        }
    }
}
