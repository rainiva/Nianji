package com.app.nianji.ui.stats

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.app.nianji.presentation.PondFarSlot
import com.app.nianji.presentation.PondFlowerInput
import com.app.nianji.presentation.PondFlowerSlot
import com.app.nianji.presentation.PondLeafSlot
import com.app.nianji.presentation.PondLotusItem
import com.app.nianji.presentation.PondStemSlot
import com.app.nianji.presentation.buildPondScene
import com.app.nianji.presentation.leafAspectRatio
import com.app.nianji.presentation.lotusBaseOffsetRatio
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.launch
import kotlin.math.max
import kotlin.math.min

/**
 * 可复用分层宋画莲池组件（路线 B 亭亭净植）：
 * - 主页顶部「一池修习」（interactive = false）：前 6 项活跃日课与远景归档小莲，无缝融入宣纸；
 * - 整屏「莲池画卷」（interactive = true）：全部活跃与远景归档小莲，点花浮出没骨玉/金柔晕、花冠轻提。
 */
@Composable
fun LotusPondCanvas(
    items: List<PondLotusItem>,
    archivedStages: List<Int>,
    pondHeight: Dp,
    viewportWidth: Dp,
    scrollable: Boolean,
    interactive: Boolean,
    modifier: Modifier = Modifier,
    selectedTaskId: String = "",
    farSelected: Boolean = false,
    play: Int = 0,
    onSelectTask: (String) -> Unit = {},
    onSelectFar: () -> Unit = {},
    onTapWater: () -> Unit = {},
) {
    val dark = NianjiTheme.dark
    val reduced = NianjiTheme.reducedMotion
    val pondH = pondHeight.value.toDouble()
    val viewportW = viewportWidth.value.toDouble()

    val scene = remember(items, archivedStages, viewportW, scrollable, pondH) {
        val inputs = items.map { item ->
            PondFlowerInput(
                taskId = item.taskId,
                stage = item.stage,
                subProgress = item.subProgress,
                totalGrowth = item.totalGrowth,
            )
        }
        buildPondScene(inputs, archivedStages, viewportW, scrollable, pondH)
    }
    val sceneWidthDp = scene.sceneWidthDp.dp
    val sceneW = scene.sceneWidthDp.toFloat()
    val sceneH = pondHeight.value

    val (rippleMinX, rippleMaxX) = remember(scene) {
        val xs = ArrayList<Double>()
        scene.midFlowers.forEach { xs.add(it.cx) }
        scene.frontFlowers.forEach { xs.add(it.cx) }
        scene.backLeaves.forEach { xs.add(it.cx) }
        scene.frontLeaves.forEach { xs.add(it.cx) }
        if (xs.isEmpty()) 0.22f to 0.78f
        else {
            val lo = max(0.08, xs.min())
            val hi = min(0.92, xs.max())
            if (lo < hi) lo.toFloat() to hi.toFloat()
            else max(0.14, lo - 0.12).toFloat() to min(0.86, hi + 0.12).toFloat()
        }
    }

    val bloomOpacity = remember { Animatable(if (reduced) 1f else 0.28f) }
    val bloomScale = remember { Animatable(if (reduced) 1f else 0.96f) }
    var lastPlayed by remember { mutableIntStateOf(-1) }
    LaunchedEffect(play, reduced) {
        if (reduced) {
            lastPlayed = play
            bloomOpacity.snapTo(1f)
            bloomScale.snapTo(1f)
            return@LaunchedEffect
        }
        if (play == lastPlayed) return@LaunchedEffect
        lastPlayed = play
        bloomOpacity.snapTo(0.28f)
        bloomScale.snapTo(0.96f)
        val spec = tween<Float>(durationMillis = NianjiDimens.POND_BLOOM_MS, easing = FastOutSlowInEasing)
        launch { bloomOpacity.animateTo(1f, spec) }
        launch { bloomScale.animateTo(1f, spec) }
    }

    val hasAnySelection = interactive && (selectedTaskId.isNotEmpty() || farSelected)
    val itemById = remember(items) { items.associateBy { it.taskId } }
    val latestOnTapWater by rememberUpdatedState(onTapWater)

    Box(
        modifier = modifier
            .size(width = sceneWidthDp, height = pondHeight)
            .graphicsLayer {
                alpha = bloomOpacity.value
                scaleX = bloomScale.value
                scaleY = bloomScale.value
            },
    ) {
        // 1) 无缝宣纸雾水底池与淡涟漪
        Canvas(
            modifier = Modifier
                .size(width = sceneWidthDp, height = pondHeight)
                .clearAndSetSemantics {},
        ) {
            drawPondWaterBackdrop(
                dark = dark,
                subtle = false,
                rippleMinX = rippleMinX,
                rippleMaxX = rippleMaxX,
            )
        }

        // 2) 远景归档小莲
        scene.farLotuses.forEach { far ->
            key(far.key) {
                FarLotusNode(
                    far = far,
                    sceneW = sceneW,
                    sceneH = sceneH,
                    dark = dark,
                    interactive = interactive,
                    farSelected = farSelected,
                    hasAnySelection = hasAnySelection,
                    reduced = reduced,
                )
            }
        }

        // 3) 后排立叶茎 + 4) 后排荷叶
        PondStemsCanvas(
            stems = scene.backLeafStems,
            width = sceneWidthDp,
            height = pondHeight,
            dark = dark,
            detailTone = false,
        )
        scene.backLeaves.forEach { leaf ->
            key(leaf.key) {
                PondLeafNode(leaf = leaf, sceneW = sceneW, sceneH = sceneH, dark = dark, detail = false)
            }
        }

        // 5) 中排花茎 + 中排花冠
        PondStemsCanvas(
            stems = scene.midStems,
            width = sceneWidthDp,
            height = pondHeight,
            dark = dark,
            detailTone = false,
        )
        scene.midFlowers.forEach { flower ->
            key(flower.key) {
                PondFlowerNode(
                    flower = flower,
                    sceneW = sceneW,
                    sceneH = sceneH,
                    dark = dark,
                    interactive = interactive,
                    selected = interactive && selectedTaskId == flower.taskId,
                    dimmed = hasAnySelection && selectedTaskId != flower.taskId,
                    reduced = reduced,
                )
            }
        }

        // 6) 前排花茎 + 前排花冠
        PondStemsCanvas(
            stems = scene.frontStems,
            width = sceneWidthDp,
            height = pondHeight,
            dark = dark,
            detailTone = false,
        )
        scene.frontFlowers.forEach { flower ->
            key(flower.key) {
                PondFlowerNode(
                    flower = flower,
                    sceneW = sceneW,
                    sceneH = sceneH,
                    dark = dark,
                    interactive = interactive,
                    selected = interactive && selectedTaskId == flower.taskId,
                    dimmed = hasAnySelection && selectedTaskId != flower.taskId,
                    reduced = reduced,
                )
            }
        }

        // 7) 前排短茎 + 前排荷叶
        PondStemsCanvas(
            stems = scene.frontLeafStems,
            width = sceneWidthDp,
            height = pondHeight,
            dark = dark,
            detailTone = false,
        )
        scene.frontLeaves.forEach { leaf ->
            key(leaf.key) {
                PondLeafNode(leaf = leaf, sceneW = sceneW, sceneH = sceneH, dark = dark, detail = false)
            }
        }

        // 8) 画卷模式交互点击层（每朵 >= 56dp 触控区，点击空白水面收起小笺且不进入无障碍树）
        if (interactive) {
            Box(
                modifier = Modifier
                    .size(width = sceneWidthDp, height = pondHeight)
                    .pointerInput(Unit) {
                        detectTapGestures { latestOnTapWater() }
                    },
            )

            scene.farLotuses.forEach { far ->
                key("hit-${far.key}") {
                    val x = (far.cx * sceneW - 28.0).dp
                    val y = (far.cy * sceneH - 34.0).dp
                    Box(
                        modifier = Modifier
                            .offset(x = x, y = y)
                            .size(56.dp)
                            .clickable(
                                interactionSource = remember { MutableInteractionSource() },
                                indication = null,
                                role = Role.Button,
                                onClick = onSelectFar,
                            )
                            .semantics { contentDescription = "已归档日课莲花" },
                    )
                }
            }

            (scene.midFlowers + scene.frontFlowers).forEach { flower ->
                key("hit-${flower.key}") {
                    val flowerSz = flower.sizeFactor * sceneH
                    val hitSz = max(56.0, flowerSz * 0.72)
                    val x = (flower.cx * sceneW - hitSz * 0.5).dp
                    val y = (flower.baseY * sceneH - hitSz * 0.78).dp
                    val label = itemById[flower.taskId]?.let { "${it.name}，${it.value}，${it.note}" }.orEmpty()
                    Box(
                        modifier = Modifier
                            .offset(x = x, y = y)
                            .size(hitSz.dp)
                            .clickable(
                                interactionSource = remember { MutableInteractionSource() },
                                indication = null,
                                role = Role.Button,
                                onClick = { onSelectTask(flower.taskId) },
                            )
                            .semantics { contentDescription = label },
                    )
                }
            }
        }
    }
}

@Composable
internal fun PondStemsCanvas(
    stems: List<PondStemSlot>,
    width: Dp,
    height: Dp,
    dark: Boolean,
    detailTone: Boolean,
) {
    if (stems.isEmpty()) return
    Canvas(
        modifier = Modifier
            .size(width = width, height = height)
            .clearAndSetSemantics {},
    ) {
        drawStemsLayer(stems = stems, dark = dark, detailTone = detailTone)
    }
}

@Composable
internal fun PondLeafNode(
    leaf: PondLeafSlot,
    sceneW: Float,
    sceneH: Float,
    dark: Boolean,
    detail: Boolean,
) {
    val resId = if (detail) detailLeafRes(leaf.leaf) else pondLeafRes(leaf.leaf)
    val bitmap = rememberThemedLotusBitmap(resId, dark) ?: return
    val leafW = (leaf.widthFactor * sceneH).toFloat()
    val leafH = (leafW * leafAspectRatio(leaf.leaf)).toFloat()
    val x = (leaf.cx * sceneW - leafW * 0.5).dp
    val y = (leaf.cy * sceneH - leafH * 0.5).dp

    Image(
        bitmap = bitmap,
        contentDescription = null,
        contentScale = ContentScale.Fit,
        modifier = Modifier
            .offset(x = x, y = y)
            .size(width = leafW.dp, height = leafH.dp)
            .graphicsLayer {
                scaleX = if (leaf.flip) -1f else 1f
                alpha = leaf.opacity.toFloat()
            }
            .clearAndSetSemantics {},
    )
}

@Composable
private fun FarLotusNode(
    far: PondFarSlot,
    sceneW: Float,
    sceneH: Float,
    dark: Boolean,
    interactive: Boolean,
    farSelected: Boolean,
    hasAnySelection: Boolean,
    reduced: Boolean,
) {
    val dur = if (reduced) 0 else 220
    val farSize = (far.sizeFactor * sceneH).toFloat()
    val glowSize = max(54f, farSize * 1.45f)
    val glowAlpha by animateFloatAsState(if (farSelected) 1f else 0f, tween(dur, easing = FastOutSlowInEasing), label = "farGlowA")
    val glowScale by animateFloatAsState(if (farSelected) 1f else 0.84f, tween(dur, easing = FastOutSlowInEasing), label = "farGlowS")
    val liftY by animateDpAsState(if (farSelected && !reduced) (-2).dp else 0.dp, tween(dur, easing = FastOutSlowInEasing), label = "farLift")
    val flowerAlpha by animateFloatAsState(
        if (hasAnySelection && !farSelected) 0.62f else 0.78f,
        tween(dur, easing = FastOutSlowInEasing),
        label = "farAlpha",
    )

    if (interactive && glowAlpha > 0.01f) {
        Canvas(
            modifier = Modifier
                .offset(
                    x = (far.cx * sceneW - glowSize * 0.5).dp,
                    y = (far.cy * sceneH - glowSize * 0.60).dp,
                )
                .size(glowSize.dp)
                .graphicsLayer {
                    alpha = glowAlpha
                    scaleX = glowScale
                    scaleY = glowScale
                }
                .clearAndSetSemantics {},
        ) {
            drawSelectedLotusGlow(dark = dark, gold = far.stage == 6)
        }
    }

    val leafBmp = rememberThemedLotusBitmap(pondLeafRes(far.leaf), dark)
    if (leafBmp != null) {
        val lw = farSize * 0.92f
        val lh = (lw * leafAspectRatio(far.leaf)).toFloat()
        Image(
            bitmap = leafBmp,
            contentDescription = null,
            contentScale = ContentScale.Fit,
            modifier = Modifier
                .offset(
                    x = (far.cx * sceneW - lw * 0.5).dp,
                    y = (far.cy * sceneH - lh * 0.5 + 4f).dp,
                )
                .size(width = lw.dp, height = lh.dp)
                .graphicsLayer {
                    scaleX = if (far.leafFlip) -1f else 1f
                    alpha = 0.50f
                }
                .clearAndSetSemantics {},
        )
    }

    val flowerBmp = rememberThemedLotusBitmap(lotusStageRes(far.stage), dark)
    if (flowerBmp != null) {
        Image(
            bitmap = flowerBmp,
            contentDescription = null,
            contentScale = ContentScale.Fit,
            modifier = Modifier
                .offset(
                    x = (far.cx * sceneW - farSize * 0.5).dp,
                    y = (far.cy * sceneH - farSize * 0.77).dp + liftY,
                )
                .size(farSize.dp)
                .alpha(flowerAlpha)
                .clearAndSetSemantics {},
        )
    }
}

@Composable
private fun PondFlowerNode(
    flower: PondFlowerSlot,
    sceneW: Float,
    sceneH: Float,
    dark: Boolean,
    interactive: Boolean,
    selected: Boolean,
    dimmed: Boolean,
    reduced: Boolean,
) {
    val dur = if (reduced) 0 else 220
    val flowerSize = (flower.sizeFactor * sceneH).toFloat()
    val baseOffset = (flowerSize * lotusBaseOffsetRatio(flower.stage)).toFloat()
    val glowSize = flowerSize * 1.18f

    val glowAlpha by animateFloatAsState(if (selected) 1f else 0f, tween(dur, easing = FastOutSlowInEasing), label = "flGlowA")
    val glowScale by animateFloatAsState(if (selected) 1f else 0.84f, tween(dur, easing = FastOutSlowInEasing), label = "flGlowS")
    val liftY by animateDpAsState(if (selected && !reduced) (-3.5).dp else 0.dp, tween(dur, easing = FastOutSlowInEasing), label = "flLift")
    val hiScale by animateFloatAsState(if (selected && !reduced) 1.045f else 1f, tween(dur, easing = FastOutSlowInEasing), label = "flScale")
    val flowerAlpha by animateFloatAsState(if (dimmed) 0.84f else 1f, tween(dur, easing = FastOutSlowInEasing), label = "flAlpha")

    if (interactive && glowAlpha > 0.01f) {
        Canvas(
            modifier = Modifier
                .offset(
                    x = (flower.cx * sceneW - flowerSize * 0.59).dp,
                    y = (flower.baseY * sceneH - baseOffset - flowerSize * 0.04).dp,
                )
                .size(glowSize.dp)
                .graphicsLayer {
                    alpha = glowAlpha
                    scaleX = glowScale
                    scaleY = glowScale
                }
                .clearAndSetSemantics {},
        ) {
            drawSelectedLotusGlow(dark = dark, gold = flower.stage == 6)
        }
    }

    val flowerBmp = rememberThemedLotusBitmap(lotusStageRes(flower.stage), dark) ?: return
    Image(
        bitmap = flowerBmp,
        contentDescription = null,
        contentScale = ContentScale.Fit,
        modifier = Modifier
            .offset(
                x = (flower.cx * sceneW - flowerSize * 0.5).dp,
                y = (flower.baseY * sceneH - baseOffset).dp + liftY,
            )
            .size(flowerSize.dp)
            .graphicsLayer {
                scaleX = hiScale
                scaleY = hiScale
                alpha = flowerAlpha
            }
            .clearAndSetSemantics {},
    )
}
