package com.app.nianji.presentation

import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

enum class PondFlowerRow {
    MID,
    FRONT,
}

/** 荷叶摆放项（坐标为占场景宽、高的归一化比例，widthFactor 相对场景基准高以保持恒定形态）。 */
data class PondLeafSlot(
    val key: String,
    val leaf: Int,
    val cx: Double,
    val cy: Double,
    val widthFactor: Double,
    val flip: Boolean,
    val opacity: Double,
    val backMist: Boolean,
    val waterSeat: Boolean,
)

/** 独立嫩茎（花茎或立叶茎，均用归一化坐标，由 Canvas 绘圆柱横向受光渐变）。 */
data class PondStemSlot(
    val key: String,
    val xb: Double,
    val yw: Double,
    val xt: Double,
    val yt: Double,
    val bend: Double,
    val widthBottom: Double,
    val widthTop: Double,
    val opacity: Double,
    val ripple: Boolean,
)

/** 贴水浮叶底缘外侧的柔水纹弧。 */
data class WaterlineArc(
    val key: String,
    val cx: Double,
    val cy: Double,
    val rx: Double,
    val ry: Double,
)

/** 活跃莲花摆放项。 */
data class PondFlowerSlot(
    val key: String,
    val taskId: String,
    val stage: Int,
    val cx: Double,
    val baseY: Double,
    val sizeFactor: Double,
    val row: PondFlowerRow,
)

/** 远景归档小莲摆放项（含配叶）。 */
data class PondFarSlot(
    val key: String,
    val stage: Int,
    val cx: Double,
    val cy: Double,
    val sizeFactor: Double,
    val leaf: Int,
    val leafFlip: Boolean,
)

/** 完整分层莲池场景模型，严格按由远及近的 Z 轴层级分组。 */
data class PondScene(
    val sceneWidthDp: Double,
    val scrollable: Boolean,
    val farLotuses: List<PondFarSlot>,
    val backLeafStems: List<PondStemSlot>,
    val backLeaves: List<PondLeafSlot>,
    val midStems: List<PondStemSlot>,
    val midFlowers: List<PondFlowerSlot>,
    val waterlines: List<WaterlineArc>,
    val midFrontLeaves: List<PondLeafSlot>,
    val frontStems: List<PondStemSlot>,
    val frontFlowers: List<PondFlowerSlot>,
    val frontLeafStems: List<PondStemSlot>,
    val frontLeaves: List<PondLeafSlot>,
)

data class PondFlowerInput(
    val taskId: String,
    val stage: Int,
    val subProgress: Double = 1.0,
    val totalGrowth: Double = 1.0,
)

internal fun clampUnit(value: Double): Double = when {
    value <= 0.0 -> 0.0
    value >= 1.0 -> 1.0
    else -> value
}

/** 档内花冠尺寸缩放倍率（连续微饱满）。 */
fun flowerGrowthScale(stage: Int, subProgress: Double): Double {
    val sub = clampUnit(subProgress)
    if (stage == 6) return 1.02
    if (stage == 1) return 0.85 + 0.12 * sub
    return 0.88 + 0.12 * sub
}

/** 每款荷叶的真实高宽比（源自 512 透明 WebP 实测尺寸）。 */
fun leafAspectRatio(leaf: Int): Double = when (leaf) {
    1 -> 268.0 / 512.0
    2 -> 297.0 / 512.0
    3 -> 302.0 / 512.0
    else -> 256.0 / 512.0
}

/** 花冠底基线在 512×512 画布中的纵向比例（Stage 4 上抬对齐，其余齐平底基线）。 */
fun lotusBaseOffsetRatio(stage: Int): Double = if (stage == 4) 0.725 else 0.791

/** 花茎顶端深入花托内部的深度（占花冠方框高度比例），保证零悬空且由正前瓣稳压。 */
internal fun stemPenetration(stage: Int): Double = if (stage == 5 || stage == 6) 0.118 else 0.088

private data class SlotAnchor(
    val xb: Double,
    val yw: Double,
    val stemH: Double,
    val tx: Double,
    val bend: Double,
    val scale: Double,
    val row: PondFlowerRow,
)

private val SINGLE_SLOTS = listOf(
    SlotAnchor(0.48, 0.83, 0.215, 0.004, 0.011, 1.00, PondFlowerRow.MID),
)

private val TWO_SLOTS = listOf(
    SlotAnchor(0.34, 0.81, 0.228, -0.007, -0.013, 0.94, PondFlowerRow.MID),
    SlotAnchor(0.64, 0.89, 0.168, 0.007, 0.012, 0.94, PondFlowerRow.FRONT),
)

private val THREE_SLOTS = listOf(
    SlotAnchor(0.24, 0.80, 0.220, -0.008, -0.013, 0.88, PondFlowerRow.MID),
    SlotAnchor(0.50, 0.81, 0.246, 0.002, 0.011, 0.95, PondFlowerRow.MID),
    SlotAnchor(0.74, 0.89, 0.168, 0.008, 0.012, 0.91, PondFlowerRow.FRONT),
)

private val FOUR_SLOTS = listOf(
    SlotAnchor(0.22, 0.80, 0.226, -0.008, -0.014, 0.86, PondFlowerRow.MID),
    SlotAnchor(0.52, 0.81, 0.246, 0.002, 0.011, 0.94, PondFlowerRow.MID),
    SlotAnchor(0.37, 0.89, 0.158, -0.005, -0.011, 0.90, PondFlowerRow.FRONT),
    SlotAnchor(0.76, 0.89, 0.165, 0.008, 0.012, 0.91, PondFlowerRow.FRONT),
)

private val FIVE_SLOTS = listOf(
    SlotAnchor(0.20, 0.80, 0.222, -0.008, -0.014, 0.84, PondFlowerRow.MID),
    SlotAnchor(0.48, 0.81, 0.244, 0.000, 0.011, 0.94, PondFlowerRow.MID),
    SlotAnchor(0.75, 0.80, 0.194, 0.007, 0.013, 0.84, PondFlowerRow.MID),
    SlotAnchor(0.34, 0.89, 0.156, -0.006, -0.011, 0.90, PondFlowerRow.FRONT),
    SlotAnchor(0.63, 0.89, 0.156, 0.007, 0.011, 0.90, PondFlowerRow.FRONT),
)

private val SIX_SLOTS = listOf(
    SlotAnchor(0.16, 0.80, 0.218, -0.007, -0.013, 0.82, PondFlowerRow.MID),
    SlotAnchor(0.41, 0.81, 0.242, -0.002, 0.010, 0.92, PondFlowerRow.MID),
    SlotAnchor(0.65, 0.80, 0.206, 0.005, 0.012, 0.84, PondFlowerRow.MID),
    SlotAnchor(0.86, 0.80, 0.172, 0.006, 0.011, 0.80, PondFlowerRow.MID),
    SlotAnchor(0.28, 0.89, 0.156, -0.005, -0.011, 0.88, PondFlowerRow.FRONT),
    SlotAnchor(0.54, 0.89, 0.156, 0.005, 0.011, 0.88, PondFlowerRow.FRONT),
)

private fun anchorsFor(count: Int): List<SlotAnchor> = when {
    count <= 0 -> emptyList()
    count == 1 -> SINGLE_SLOTS
    count == 2 -> TWO_SLOTS
    count == 3 -> THREE_SLOTS
    count == 4 -> FOUR_SLOTS
    count == 5 -> FIVE_SLOTS
    count == 6 -> SIX_SLOTS
    else -> {
        val pad = 0.075
        val span = 1.0 - pad * 2.0
        List(count) { i ->
            val xb = pad + (i.toDouble() / (count - 1).toDouble()) * span
            val isFront = i % 2 == 1
            val wave = ((i % 3) - 1) * 0.012
            SlotAnchor(
                xb = xb,
                yw = if (isFront) 0.895 + (if (i % 4 == 3) 0.006 else 0.0) else 0.805 + wave * 0.4,
                stemH = if (isFront) 0.158 + (if (i % 4 == 1) 0.010 else 0.0) else 0.228 + (if (i % 3 == 1) 0.018 else 0.0),
                tx = (if (i % 2 == 0) -1.0 else 1.0) * 0.004,
                bend = (if (i % 2 == 0) -1.0 else 1.0) * 0.011,
                scale = if (isFront) 0.88 else if (i % 3 == 1) 0.92 else 0.84,
                row = if (isFront) PondFlowerRow.FRONT else PondFlowerRow.MID,
            )
        }
    }
}

private fun roundHalfUp(value: Double): Double = floor(value + 0.5)

/** 整屏画卷在 4 项及以上进入横向漫游长卷，按横幅比舒展宽度。 */
fun pondScrollSceneWidth(activeCount: Int, viewportWidthDp: Double, pondHeightDp: Double = 272.0): Double {
    val safeViewport = max(300.0, viewportWidthDp)
    val safeHeight = max(200.0, pondHeightDp)
    return when {
        activeCount <= 3 -> safeViewport
        activeCount == 4 -> max(safeViewport, roundHalfUp(safeHeight * 1.92))
        activeCount == 5 -> max(safeViewport, roundHalfUp(safeHeight * 2.15))
        activeCount == 6 -> max(safeViewport, roundHalfUp(safeHeight * 2.40))
        else -> max(max(safeViewport, roundHalfUp(safeHeight * 2.40)), roundHalfUp(activeCount * 104.0 + 112.0))
    }
}

/** 估算两片荷叶包围盒的重叠比例（交集面积 / 较小叶片面积），用于避免荷叶大面积叠压。 */
fun leafPairOverlapRatio(
    a: PondLeafSlot,
    b: PondLeafSlot,
    sceneWidthDp: Double,
    refHeightDp: Double,
): Double {
    val aspectX = refHeightDp / max(1.0, sceneWidthDp)
    val aHalfW = 0.5 * a.widthFactor * aspectX
    val aHalfH = 0.5 * a.widthFactor * leafAspectRatio(a.leaf)
    val bHalfW = 0.5 * b.widthFactor * aspectX
    val bHalfH = 0.5 * b.widthFactor * leafAspectRatio(b.leaf)
    val interW = max(0.0, min(a.cx + aHalfW, b.cx + bHalfW) - max(a.cx - aHalfW, b.cx - bHalfW))
    val interH = max(0.0, min(a.cy + aHalfH, b.cy + bHalfH) - max(a.cy - aHalfH, b.cy - bHalfH))
    if (interW <= 0.0 || interH <= 0.0) return 0.0
    val minArea = min(4.0 * aHalfW * aHalfH, 4.0 * bHalfW * bHalfH)
    return if (minArea > 0.0) (interW * interH) / minArea else 0.0
}

/** 由荷叶实体自动派生立叶茎，确保每一根立叶茎绑定对应荷叶中心。 */
internal fun attachLeafStem(
    leaf: PondLeafSlot,
    yw: Double,
    widthBottom: Double,
    widthTop: Double,
    opacity: Double,
): PondStemSlot {
    val bendDir = if (leaf.flip) 1.0 else -1.0
    return PondStemSlot(
        key = "stem-${leaf.key}",
        xb = leaf.cx,
        yw = yw,
        xt = leaf.cx,
        yt = leaf.cy + 0.012,
        bend = bendDir * 0.006,
        widthBottom = widthBottom,
        widthTop = widthTop,
        opacity = opacity,
        ripple = true,
    )
}

private fun buildFarLotuses(
    archivedStages: List<Int>,
    sceneWidthDp: Double,
    viewportWidthDp: Double,
    scrollable: Boolean,
): List<PondFarSlot> {
    val count = min(3, archivedStages.size)
    if (count == 0) return emptyList()
    val centerViewRight = (0.5 * (sceneWidthDp + viewportWidthDp) - viewportWidthDp * 0.09) / sceneWidthDp
    val rightEdge = if (scrollable) max(0.68, min(0.91, centerViewRight)) else 0.90
    val spanUnit = if (scrollable) (viewportWidthDp / sceneWidthDp) * 0.105 else 0.105
    val xs = when (count) {
        1 -> doubleArrayOf(rightEdge - spanUnit * 0.45)
        2 -> doubleArrayOf(rightEdge - spanUnit * 1.25, rightEdge - spanUnit * 0.15)
        else -> doubleArrayOf(rightEdge - spanUnit * 1.95, rightEdge - spanUnit * 1.00, rightEdge - spanUnit * 0.08)
    }
    val ys = when (count) {
        1 -> doubleArrayOf(0.21)
        2 -> doubleArrayOf(0.19, 0.24)
        else -> doubleArrayOf(0.22, 0.17, 0.24)
    }
    val scales = when (count) {
        1 -> doubleArrayOf(0.15)
        2 -> doubleArrayOf(0.15, 0.14)
        else -> doubleArrayOf(0.14, 0.15, 0.135)
    }
    return List(count) { i ->
        PondFarSlot(
            key = "far-$i",
            stage = archivedStages[i],
            cx = max(0.55, min(0.93, xs[i])),
            cy = ys[i],
            sizeFactor = scales[i],
            leaf = if (i % 2 == 0) 3 else 1,
            leafFlip = i % 2 == 1,
        )
    }
}

private fun leafBottom(leaf: PondLeafSlot): Double =
    leaf.cy + 0.5 * leaf.widthFactor * leafAspectRatio(leaf.leaf)

private fun attachExposedStem(
    leaf: PondLeafSlot,
    minExpose: Double,
    maxYw: Double,
    wBot: Double,
    wTop: Double,
    opacity: Double,
): PondStemSlot {
    val targetYw = min(maxYw, max(leafBottom(leaf) + minExpose, leaf.cy + 0.11))
    return attachLeafStem(leaf, targetYw, wBot, wTop, opacity)
}

/** 构建完整莲池场景模型。 */
fun buildPondScene(
    active: List<PondFlowerInput>,
    archivedStages: List<Int>,
    viewportWidthDp: Double,
    scrollableAllowed: Boolean,
    pondHeightDp: Double = 216.0,
): PondScene {
    val safeViewport = max(300.0, viewportWidthDp)
    val safeHeight = max(180.0, pondHeightDp)
    val scrollable = scrollableAllowed && active.size >= 4
    val sceneWidthDp = if (scrollable) pondScrollSceneWidth(active.size, safeViewport, safeHeight) else safeViewport
    val anchors = anchorsFor(active.size)

    val midFlowers = ArrayList<PondFlowerSlot>()
    val frontFlowers = ArrayList<PondFlowerSlot>()
    val midStems = ArrayList<PondStemSlot>()
    val frontStems = ArrayList<PondStemSlot>()

    for (i in active.indices) {
        val item = active[i]
        val slot = anchors[i]
        val sub = clampUnit(item.subProgress)
        val totalG = clampUnit(item.totalGrowth)
        val crownScale = flowerGrowthScale(item.stage, sub)
        val stemStretch = 0.80 + 0.24 * totalG.pow(0.78)
        val stage4Lift = if (item.stage == 4) 0.014 else 0.0
        val sizeFactor = 0.44 * slot.scale * crownScale
        val baseY = slot.yw - (slot.stemH * stemStretch + stage4Lift)
        val cx = slot.xb + slot.tx
        val flower = PondFlowerSlot("flower-${item.taskId}", item.taskId, item.stage, cx, baseY, sizeFactor, slot.row)
        val stem = PondStemSlot(
            key = "stem-${item.taskId}",
            xb = slot.xb,
            yw = slot.yw,
            xt = cx,
            yt = baseY - sizeFactor * stemPenetration(item.stage),
            bend = slot.bend,
            widthBottom = (if (slot.row == PondFlowerRow.FRONT) 0.0082 else 0.0076) * slot.scale,
            widthTop = (if (slot.row == PondFlowerRow.FRONT) 0.0060 else 0.0056) * slot.scale,
            opacity = 1.0,
            ripple = true,
        )
        if (slot.row == PondFlowerRow.MID) {
            midFlowers.add(flower)
            midStems.add(stem)
        } else {
            frontFlowers.add(flower)
            frontStems.add(stem)
        }
    }

    val backLeafStems = ArrayList<PondStemSlot>()
    val backLeaves = ArrayList<PondLeafSlot>()
    val frontLeafStems = ArrayList<PondStemSlot>()
    val frontLeaves = ArrayList<PondLeafSlot>()
    val maxRefHeightDp = if (scrollableAllowed) max(safeHeight, 280.0) else max(safeHeight, 224.0)
    val clampLeafCx: (Double, Double) -> Double = { cx, widthFactor ->
        val halfX = 0.5 * widthFactor * (maxRefHeightDp / sceneWidthDp)
        val pad = if (scrollableAllowed) 0.022 else 0.010
        val minX = min(0.45, halfX + pad)
        val maxX = max(0.55, 1.0 - halfX - pad)
        max(minX, min(maxX, cx))
    }

    when {
        active.size <= 1 -> placeSinglePondLeaves(backLeaves, backLeafStems, frontLeaves, frontLeafStems)
        active.size <= 6 -> placeCompactPondLeaves(
            active.size, midStems, frontFlowers, sceneWidthDp, maxRefHeightDp, clampLeafCx,
            backLeaves, backLeafStems, frontLeaves, frontLeafStems,
        )
        else -> placeScrollPondLeaves(
            active.size, midStems, frontFlowers, sceneWidthDp, maxRefHeightDp, clampLeafCx,
            backLeaves, backLeafStems, frontLeaves, frontLeafStems,
        )
    }

    return PondScene(
        sceneWidthDp = sceneWidthDp,
        scrollable = scrollable,
        farLotuses = buildFarLotuses(archivedStages, sceneWidthDp, safeViewport, scrollable),
        backLeafStems = backLeafStems,
        backLeaves = backLeaves,
        midStems = midStems,
        midFlowers = midFlowers,
        waterlines = emptyList(),
        midFrontLeaves = emptyList(),
        frontStems = frontStems,
        frontFlowers = frontFlowers,
        frontLeafStems = frontLeafStems,
        frontLeaves = frontLeaves,
    )
}

private fun placeSinglePondLeaves(
    backLeaves: MutableList<PondLeafSlot>,
    backLeafStems: MutableList<PondStemSlot>,
    frontLeaves: MutableList<PondLeafSlot>,
    frontLeafStems: MutableList<PondStemSlot>,
) {
    val leftBack = PondLeafSlot("bl-1-l", 2, 0.28, 0.65, 0.34, false, 1.0, backMist = true, waterSeat = false)
    val rightBack = PondLeafSlot("bl-1-r", 4, 0.71, 0.68, 0.23, true, 1.0, backMist = false, waterSeat = false)
    val frontMid = PondLeafSlot("fl-1-c", 3, 0.49, 0.822, 0.34, false, 1.0, backMist = false, waterSeat = false)
    backLeaves.add(leftBack)
    backLeaves.add(rightBack)
    backLeafStems.add(attachExposedStem(leftBack, 0.065, 0.835, 0.0060, 0.0044, 0.86))
    backLeafStems.add(attachExposedStem(rightBack, 0.065, 0.840, 0.0050, 0.0038, 0.85))
    frontLeafStems.add(attachExposedStem(frontMid, 0.042, 0.960, 0.0056, 0.0042, 0.88))
    frontLeaves.add(frontMid)
}

private fun placeCompactPondLeaves(
    activeCount: Int,
    midStems: List<PondStemSlot>,
    frontFlowers: List<PondFlowerSlot>,
    sceneWidthDp: Double,
    maxRefHeightDp: Double,
    clampLeafCx: (Double, Double) -> Double,
    backLeaves: MutableList<PondLeafSlot>,
    backLeafStems: MutableList<PondStemSlot>,
    frontLeaves: MutableList<PondLeafSlot>,
    frontLeafStems: MutableList<PondStemSlot>,
) {
    val backCandidates = listOf(
        PondLeafSlot("bl-1", 2, clampLeafCx(0.095, 0.31), 0.608, 0.31, false, 1.0, true, false),
        PondLeafSlot("bl-2", 1, if (activeCount == 6) 0.30 else 0.35, 0.568, 0.21, true, 1.0, true, false),
        PondLeafSlot("bl-3", 3, if (activeCount == 6) 0.54 else 0.60, 0.598, 0.29, false, 1.0, true, false),
        PondLeafSlot("bl-4", 1, if (activeCount == 6) 0.76 else 0.81, 0.634, 0.22, false, 1.0, true, false),
        PondLeafSlot("bl-5", 4, clampLeafCx(0.938, 0.175), 0.648, 0.175, true, 1.0, true, false),
    )
    for (raw in backCandidates) {
        var lf = raw.copy(cx = clampLeafCx(raw.cx, raw.widthFactor))
        for (stem in midStems) {
            val diff = lf.cx - stem.xb
            val halfX = 0.5 * lf.widthFactor * (maxRefHeightDp / sceneWidthDp)
            if (abs(diff) < halfX * 0.62) {
                val dir = if (diff >= 0.0) 1.0 else -1.0
                val tryCx = clampLeafCx(stem.xb + dir * (halfX * 0.78), lf.widthFactor)
                val trial = lf.copy(cx = tryCx)
                if (backLeaves.none { leafPairOverlapRatio(trial, it, sceneWidthDp, maxRefHeightDp) > 0.18 }) {
                    lf = trial
                }
            }
        }
        if (backLeaves.none { leafPairOverlapRatio(lf, it, sceneWidthDp, maxRefHeightDp) > 0.20 }) {
            backLeaves.add(lf)
            val wBot = if (lf.leaf == 4) 0.0046 else 0.0056
            val wTop = if (lf.leaf == 4) 0.0034 else 0.0042
            backLeafStems.add(attachExposedStem(lf, 0.055, 0.790, wBot, wTop, 0.85))
        }
    }

    val liftCx = when (activeCount) {
        4 -> 0.545
        6 -> 0.420
        else -> 0.475
    }
    val frontSpecs = listOf(
        PondLeafSlot("fl-ll", 4, clampLeafCx(0.062, 0.165), 0.752, 0.165, false, 1.0, false, false),
        PondLeafSlot("fl-l", 3, clampLeafCx(0.215, 0.33), 0.818, 0.33, false, 1.0, false, false),
        PondLeafSlot("fl-c-lift", 1, liftCx, 0.768, 0.27, false, 1.0, false, false),
        PondLeafSlot("fl-mr", 2, 0.625, 0.852, 0.22, true, 1.0, false, false),
        PondLeafSlot("fl-r", 1, 0.775, 0.818, 0.27, true, 1.0, false, false),
        PondLeafSlot("fl-rr", 4, clampLeafCx(0.918, 0.175), 0.782, 0.175, true, 1.0, false, false),
    )
    for (raw in frontSpecs) {
        var lf = raw.copy(cx = clampLeafCx(raw.cx, raw.widthFactor))
        val halfX = 0.5 * lf.widthFactor * (maxRefHeightDp / sceneWidthDp)
        val halfH = 0.5 * lf.widthFactor * leafAspectRatio(lf.leaf)
        for (fl in frontFlowers) {
            if (abs(fl.cx - lf.cx) < halfX + 0.008) {
                val safeMinCy = fl.baseY + halfH + 0.008
                if (lf.cy < safeMinCy) lf = lf.copy(cy = min(0.862, safeMinCy))
            }
        }
        if (lf.leaf == 4 && frontLeaves.any { leafPairOverlapRatio(lf, it, sceneWidthDp, maxRefHeightDp) > 0.20 }) {
            continue
        }
        if (lf.leaf != 4 && frontLeaves.isNotEmpty()) {
            val conflictIdx = frontLeaves.indexOfFirst {
                it.leaf == 4 && leafPairOverlapRatio(lf, it, sceneWidthDp, maxRefHeightDp) > 0.20
            }
            if (conflictIdx >= 0) {
                frontLeaves.removeAt(conflictIdx)
                frontLeafStems.removeAt(conflictIdx)
            }
        }
        val wBot = if (lf.leaf == 4) 0.0046 else 0.0056
        val wTop = if (lf.leaf == 4) 0.0034 else 0.0042
        val minExpose = if (lf.key == "fl-c-lift" || lf.key == "fl-ll") 0.068 else 0.040
        val maxYw = if (lf.key == "fl-rr") 0.878 else 0.968
        frontLeafStems.add(attachExposedStem(lf, minExpose, maxYw, wBot, wTop, if (lf.leaf == 4) 0.84 else 0.88))
        frontLeaves.add(lf)
    }
}

private fun placeScrollPondLeaves(
    activeCount: Int,
    midStems: List<PondStemSlot>,
    frontFlowers: List<PondFlowerSlot>,
    sceneWidthDp: Double,
    maxRefHeightDp: Double,
    clampLeafCx: (Double, Double) -> Double,
    backLeaves: MutableList<PondLeafSlot>,
    backLeafStems: MutableList<PondStemSlot>,
    frontLeaves: MutableList<PondLeafSlot>,
    frontLeafStems: MutableList<PondStemSlot>,
) {
    val backCount = max(6, roundHalfUp(activeCount * 0.90).toInt())
    val backTypes = intArrayOf(2, 3, 1, 4, 2, 3, 1, 4)
    val backSizes = doubleArrayOf(0.32, 0.22, 0.30, 0.21, 0.31, 0.24, 0.29, 0.22)
    val backYs = doubleArrayOf(0.608, 0.568, 0.642, 0.625, 0.604, 0.574, 0.638, 0.628)
    for (b in 0 until backCount) {
        val t = if (backCount == 1) 0.5 else b.toDouble() / (backCount - 1).toDouble()
        val rhythm = if (b == 0 || b == backCount - 1) 0.0 else ((b % 3) - 1) * 0.009
        val leafBack = backTypes[b % backTypes.size]
        val wFactor = backSizes[b % backSizes.size]
        var cx = clampLeafCx(0.056 + t * 0.888 + rhythm, wFactor)
        val cy = backYs[b % backYs.size]
        val flip = b % 2 == 1
        val halfX = 0.5 * wFactor * (maxRefHeightDp / sceneWidthDp)
        for (stem in midStems) {
            val diff = cx - stem.xb
            if (abs(diff) < halfX * 0.58) {
                val candidates = if (diff >= 0.0) doubleArrayOf(halfX * 0.72, -halfX * 0.72) else doubleArrayOf(-halfX * 0.72, halfX * 0.72)
                for (delta in candidates) {
                    val tryCx = clampLeafCx(stem.xb + delta, wFactor)
                    val trial = PondLeafSlot("bl-s-$b", leafBack, tryCx, cy, wFactor, flip, 1.0, true, false)
                    if (backLeaves.none { leafPairOverlapRatio(trial, it, sceneWidthDp, maxRefHeightDp) > 0.18 }) {
                        cx = tryCx
                        break
                    }
                }
            }
        }
        val slotLeaf = PondLeafSlot("bl-s-$b", leafBack, cx, cy, wFactor, flip, 1.0, true, false)
        if (backLeaves.none { leafPairOverlapRatio(slotLeaf, it, sceneWidthDp, maxRefHeightDp) > 0.20 }) {
            backLeaves.add(slotLeaf)
            backLeafStems.add(
                attachExposedStem(
                    slotLeaf, 0.055, 0.790,
                    if (leafBack == 4) 0.0046 else 0.0056,
                    if (leafBack == 4) 0.0034 else 0.0042,
                    0.85,
                ),
            )
        }
    }

    val padCount = max(6, roundHalfUp(activeCount * 0.88).toInt())
    val padTypes = intArrayOf(3, 1, 2, 1, 3, 2, 1)
    val padFlips = booleanArrayOf(false, false, true, true, false, true, false)
    val padSizes = doubleArrayOf(0.38, 0.27, 0.31, 0.26, 0.36, 0.22, 0.30)
    val padYs = doubleArrayOf(0.822, 0.768, 0.842, 0.778, 0.828, 0.858, 0.774)
    val padRhythms = doubleArrayOf(-0.005, -0.008, 0.006, -0.006, 0.008, -0.004, 0.005)
    val placedFronts = ArrayList<PondLeafSlot>()
    for (p in 0 until padCount) {
        val t = if (padCount == 1) 0.5 else p.toDouble() / (padCount - 1).toDouble()
        val baseCx = 0.130 + t * 0.740 + padRhythms[p % padRhythms.size]
        var cx = max(0.105, min(0.895, baseCx))
        val leafPad = padTypes[p % padTypes.size]
        val flip = padFlips[p % padFlips.size]
        val wFactor = padSizes[p % padSizes.size]
        var cy = padYs[p % padYs.size]
        val halfX = 0.5 * wFactor * (maxRefHeightDp / sceneWidthDp)
        val halfH = 0.5 * wFactor * leafAspectRatio(leafPad)
        for (fl in frontFlowers) {
            val diff = cx - fl.cx
            if (abs(diff) < halfX + 0.008) {
                val shifted = max(0.10, min(0.90, fl.cx + (if (diff >= 0.0) halfX + 0.012 else -(halfX + 0.012))))
                val cand = PondLeafSlot("pad-s-$p", leafPad, shifted, cy, wFactor, flip, 1.0, false, false)
                if (placedFronts.none { leafPairOverlapRatio(cand, it, sceneWidthDp, maxRefHeightDp) > 0.18 }) {
                    cx = shifted
                }
            }
        }
        for (fl in frontFlowers) {
            if (abs(fl.cx - cx) < halfX + 0.008) {
                val safeMinCy = fl.baseY + halfH + 0.008
                if (cy < safeMinCy) cy = min(0.842, safeMinCy)
            }
        }
        val padLeaf = PondLeafSlot("pad-s-$p", leafPad, cx, cy, wFactor, flip, 1.0, false, false)
        if (placedFronts.any { leafPairOverlapRatio(padLeaf, it, sceneWidthDp, maxRefHeightDp) > 0.19 }) continue
        placedFronts.add(padLeaf)
        frontLeafStems.add(attachExposedStem(padLeaf, if (cy <= 0.79) 0.068 else 0.042, 0.980, 0.0054, 0.0040, 0.87))
        frontLeaves.add(padLeaf)
    }

    val budCandidates = ArrayList<Triple<Double, Double, Double>>()
    budCandidates.add(Triple(0.032, 0.758, 0.170))
    budCandidates.add(Triple(0.966, 0.842, 0.195))
    for (p in 0 until placedFronts.size - 1) {
        val gapMid = (placedFronts[p].cx + placedFronts[p + 1].cx) * 0.5
        budCandidates.add(Triple(gapMid, if (p % 2 == 0) 0.768 else 0.818, if (p % 2 == 0) 0.170 else 0.190))
    }
    val allExisting = ArrayList<PondLeafSlot>(backLeaves.size + placedFronts.size)
    allExisting.addAll(backLeaves)
    allExisting.addAll(placedFronts)
    for (k in budCandidates.indices) {
        val (rawCx, cy, wFactor) = budCandidates[k]
        val cx = clampLeafCx(rawCx, wFactor)
        val budLeaf = PondLeafSlot("fl-sbud-$k", 4, cx, cy, wFactor, k % 2 == 1, 1.0, false, false)
        val budTopY = budLeaf.cy - 0.5 * budLeaf.widthFactor * leafAspectRatio(budLeaf.leaf)
        val budHalfX = 0.5 * budLeaf.widthFactor * (maxRefHeightDp / sceneWidthDp)
        val blocksFrontFlower = frontFlowers.any { fl ->
            abs(fl.cx - budLeaf.cx) < budHalfX + 0.010 && budTopY < fl.baseY + 0.006
        }
        val tooCrowded = allExisting.any { leafPairOverlapRatio(budLeaf, it, sceneWidthDp, maxRefHeightDp) > 0.18 }
        if (!tooCrowded && !blocksFrontFlower) {
            frontLeafStems.add(attachExposedStem(budLeaf, 0.055, 0.965, 0.0046, 0.0034, 0.84))
            frontLeaves.add(budLeaf)
            allExisting.add(budLeaf)
        }
    }
}
