package com.app.nianji.ui.stats

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.app.nianji.presentation.buildDetailHeroScene
import com.app.nianji.presentation.lotusBaseOffsetRatio
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlin.math.max

/**
 * 统计详情页顶部单朵大莲组件（宋画花叶分离 · 亭亭一枝）：
 * 主角莲花由独立圆柱嫩茎深扎花托挺水而出，按 taskId 确定性匹配 4 套宋画配叶小品构图；
 * 整幅为纯装饰画退出读屏树，读屏只读下方数据文案。
 */
@Composable
fun LotusDetailHero(
    stage: Int,
    seed: String,
    subProgress: Double,
    totalGrowth: Double,
    modifier: Modifier = Modifier,
    heroHeight: Dp = NianjiDimens.PondDetailHeight,
) {
    val dark = NianjiTheme.dark
    val reduced = NianjiTheme.reducedMotion
    val density = LocalDensity.current
    var heroWidth by remember { mutableStateOf(350.dp) }

    val scene = remember(stage, seed, subProgress, totalGrowth) {
        buildDetailHeroScene(
            stage = stage,
            seed = seed,
            subProgress = subProgress,
            totalGrowth = totalGrowth,
        )
    }

    val bloomOpacity = remember(seed) { Animatable(if (reduced) 1f else 0.28f) }
    val bloomScale = remember(seed) { Animatable(if (reduced) 1f else 0.95f) }
    LaunchedEffect(seed, reduced) {
        if (reduced) {
            bloomOpacity.snapTo(1f)
            bloomScale.snapTo(1f)
        } else {
            bloomOpacity.snapTo(0.28f)
            bloomOpacity.animateTo(1f, tween(NianjiDimens.POND_BLOOM_MS, easing = FastOutSlowInEasing))
        }
    }
    LaunchedEffect(seed, reduced) {
        if (!reduced) {
            bloomScale.snapTo(0.95f)
            bloomScale.animateTo(1f, tween(NianjiDimens.POND_BLOOM_MS, easing = FastOutSlowInEasing))
        }
    }

    val sceneW = heroWidth.value
    val sceneH = heroHeight.value
    val flowerSize = (scene.flower.sizeFactor * sceneH).toFloat()
    val flowerBmp = rememberThemedLotusBitmap(lotusStageRes(stage), dark)

    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(heroHeight)
            .onSizeChanged { sz ->
                val measured = with(density) { sz.width.toDp() }
                val safe = max(260f, measured.value).dp
                if (safe != heroWidth) heroWidth = safe
            }
            .graphicsLayer {
                alpha = bloomOpacity.value
                scaleX = bloomScale.value
                scaleY = bloomScale.value
            }
            .clearAndSetSemantics {},
    ) {
        // 1) 轻淡宣纸雾水晕 + 后排立叶独立细茎
        Canvas(modifier = Modifier.size(width = heroWidth, height = heroHeight)) {
            drawPondWaterBackdrop(dark = dark, subtle = true)
            drawStemsLayer(stems = scene.leafStems, dark = dark, detailTone = true)
        }

        // 2) 后排立体碧青配叶
        scene.backLeaves.forEach { leaf ->
            PondLeafNode(leaf = leaf, sceneW = sceneW, sceneH = sceneH, dark = dark, detail = true)
        }

        // 3) 主角莲花独立花茎 + 居中大莲
        PondStemsCanvas(
            stems = listOf(scene.flowerStem),
            width = heroWidth,
            height = heroHeight,
            dark = dark,
            detailTone = true,
        )
        if (flowerBmp != null) {
            Image(
                bitmap = flowerBmp,
                contentDescription = null,
                contentScale = ContentScale.Fit,
                modifier = Modifier
                    .offset(
                        x = (scene.flower.cx * sceneW - flowerSize * 0.5).dp,
                        y = (scene.flower.baseY * sceneH - flowerSize * lotusBaseOffsetRatio(stage)).dp,
                    )
                    .size(flowerSize.dp),
            )
        }

        // 4) 前排点睛嫩叶短茎 + 前排贴水浮叶与嫩叶
        PondStemsCanvas(
            stems = scene.frontLeafStems,
            width = heroWidth,
            height = heroHeight,
            dark = dark,
            detailTone = true,
        )
        scene.frontLeaves.forEach { leaf ->
            PondLeafNode(leaf = leaf, sceneW = sceneW, sceneH = sceneH, dark = dark, detail = true)
        }
    }
}
