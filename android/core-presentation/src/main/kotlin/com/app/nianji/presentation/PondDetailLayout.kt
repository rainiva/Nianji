package com.app.nianji.presentation

import kotlin.math.pow

/** 详情页单莲确定性几何配置（按 taskId 分配 4 套不同荷叶小品构图，一课一景稳定不跳）。 */
data class DetailHeroScene(
    val variant: Int,
    val leafStems: List<PondStemSlot>,
    val backLeaves: List<PondLeafSlot>,
    val flowerStem: PondStemSlot,
    val flower: PondFlowerSlot,
    val waterlines: List<WaterlineArc>,
    val frontLeafStems: List<PondStemSlot>,
    val frontLeaves: List<PondLeafSlot>,
)

private fun detailVariantFor(seed: String): Int {
    if (seed.isEmpty()) return 0
    var hash: UInt = 2166136261u
    for (i in seed.indices) {
        hash = (hash xor seed[i].code.toUInt()) * 16777619u
    }
    return (hash % 4u).toInt()
}

private fun applyDetailLeafGrowth(scene: DetailHeroScene, totalGrowth: Double): DetailHeroScene {
    val g = clampUnit(totalGrowth)
    val leafGrow = 0.85 + 0.15 * g.pow(0.72)
    val budLeafGrow = 0.92 + 0.08 * g
    val liftDelta = (1.0 - leafGrow) * 0.10

    val grownBackLeaves = scene.backLeaves.map { lf ->
        val mul = if (lf.leaf == 4) budLeafGrow else leafGrow
        lf.copy(
            widthFactor = lf.widthFactor * mul,
            cy = if (lf.leaf != 4) lf.cy + liftDelta else lf.cy,
        )
    }
    val grownBackStems = scene.leafStems.map { st ->
        val owner = grownBackLeaves.firstOrNull { "stem-${it.key}" == st.key }
        st.copy(
            xt = owner?.cx ?: st.xt,
            yt = if (owner != null) owner.cy + 0.012 else st.yt,
            widthBottom = st.widthBottom * (0.86 + 0.14 * leafGrow),
            widthTop = st.widthTop * (0.86 + 0.14 * leafGrow),
        )
    }
    val grownFrontLeaves = scene.frontLeaves.map { lf ->
        lf.copy(widthFactor = lf.widthFactor * (if (lf.leaf == 4) budLeafGrow else leafGrow))
    }
    val grownFrontStems = scene.frontLeafStems.map { st ->
        val owner = grownFrontLeaves.firstOrNull { "stem-${it.key}" == st.key }
        st.copy(
            xt = owner?.cx ?: st.xt,
            yt = if (owner != null) owner.cy + 0.012 else st.yt,
            widthBottom = st.widthBottom * (0.88 + 0.12 * leafGrow),
            widthTop = st.widthTop * (0.88 + 0.12 * leafGrow),
        )
    }
    val grownWaterlines = scene.waterlines.map { arc ->
        arc.copy(rx = arc.rx * leafGrow, ry = arc.ry * leafGrow)
    }
    return scene.copy(
        leafStems = grownBackStems,
        backLeaves = grownBackLeaves,
        waterlines = grownWaterlines,
        frontLeafStems = grownFrontStems,
        frontLeaves = grownFrontLeaves,
    )
}

fun buildDetailHeroScene(
    stage: Int,
    seed: String = "",
    subProgress: Double = 1.0,
    totalGrowth: Double = 1.0,
): DetailHeroScene {
    val variant = detailVariantFor(seed)
    val g = clampUnit(totalGrowth)
    val crownScale = flowerGrowthScale(stage, subProgress)
    val flowerSizeFactor = 0.60 * crownScale
    val baseY = 0.625 - 0.100 * g.pow(0.78) - (if (stage == 4) 0.012 else 0.0)
    val penY = baseY - flowerSizeFactor * stemPenetration(stage)
    val taskKey = seed.ifEmpty { "detail" }

    val raw = when (variant) {
        1 -> {
            val leftLeaf = PondLeafSlot("dh1-bl-l", 4, 0.28, 0.688, 0.30, false, 1.0, false, false)
            val rightLeaf = PondLeafSlot("dh1-bl-r", 2, 0.70, 0.715, 0.40, true, 1.0, false, false)
            val frontLeaf = PondLeafSlot("dh1-fl-c", 1, 0.395, 0.852, 0.33, false, 1.0, false, false)
            DetailHeroScene(
                variant = 1,
                leafStems = listOf(
                    attachLeafStem(leftLeaf, 0.855, 0.0086, 0.0064, 0.88),
                    attachLeafStem(rightLeaf, 0.865, 0.0108, 0.0082, 0.90),
                ),
                backLeaves = listOf(leftLeaf, rightLeaf),
                flowerStem = PondStemSlot("dh1-fl-stem", 0.525, 0.895, 0.505, penY, -0.016, 0.0145, 0.0106, 1.0, true),
                flower = PondFlowerSlot("dh1-fl-$stage", taskKey, stage, 0.505, baseY, flowerSizeFactor, PondFlowerRow.MID),
                waterlines = emptyList(),
                frontLeafStems = listOf(attachLeafStem(frontLeaf, 0.968, 0.0098, 0.0074, 0.88)),
                frontLeaves = listOf(frontLeaf),
            )
        }
        2 -> {
            val leftLeaf = PondLeafSlot("dh2-bl-l", 1, 0.30, 0.728, 0.37, true, 1.0, false, false)
            val rightLeaf = PondLeafSlot("dh2-bl-r", 3, 0.69, 0.675, 0.35, true, 1.0, false, false)
            val frontLeaf = PondLeafSlot("dh2-fl-l", 3, 0.595, 0.852, 0.32, false, 1.0, false, false)
            val budRight = PondLeafSlot("dh2-fl-r", 4, 0.79, 0.848, 0.20, true, 1.0, false, false)
            DetailHeroScene(
                variant = 2,
                leafStems = listOf(
                    attachLeafStem(leftLeaf, 0.865, 0.0104, 0.0080, 0.88),
                    attachLeafStem(rightLeaf, 0.848, 0.0100, 0.0076, 0.88),
                ),
                backLeaves = listOf(leftLeaf, rightLeaf),
                flowerStem = PondStemSlot("dh2-fl-stem", 0.468, 0.895, 0.494, penY, 0.015, 0.0145, 0.0106, 1.0, true),
                flower = PondFlowerSlot("dh2-fl-$stage", taskKey, stage, 0.494, baseY, flowerSizeFactor, PondFlowerRow.MID),
                waterlines = emptyList(),
                frontLeafStems = listOf(
                    attachLeafStem(frontLeaf, 0.968, 0.0096, 0.0072, 0.88),
                    attachLeafStem(budRight, 0.945, 0.0076, 0.0056, 0.86),
                ),
                frontLeaves = listOf(frontLeaf, budRight),
            )
        }
        3 -> {
            val leftLeaf = PondLeafSlot("dh3-bl-l", 3, 0.31, 0.675, 0.35, false, 1.0, false, false)
            val rightLeaf = PondLeafSlot("dh3-bl-r", 2, 0.70, 0.718, 0.38, true, 1.0, false, false)
            val frontLeaf = PondLeafSlot("dh3-fl-c", 1, 0.405, 0.852, 0.32, true, 1.0, false, false)
            val budLeft = PondLeafSlot("dh3-fl-l", 4, 0.21, 0.848, 0.20, false, 1.0, false, false)
            DetailHeroScene(
                variant = 3,
                leafStems = listOf(
                    attachLeafStem(leftLeaf, 0.848, 0.0098, 0.0074, 0.88),
                    attachLeafStem(rightLeaf, 0.865, 0.0108, 0.0082, 0.90),
                ),
                backLeaves = listOf(leftLeaf, rightLeaf),
                flowerStem = PondStemSlot("dh3-fl-stem", 0.532, 0.895, 0.506, penY, -0.015, 0.0145, 0.0106, 1.0, true),
                flower = PondFlowerSlot("dh3-fl-$stage", taskKey, stage, 0.506, baseY, flowerSizeFactor, PondFlowerRow.MID),
                waterlines = emptyList(),
                frontLeafStems = listOf(
                    attachLeafStem(frontLeaf, 0.968, 0.0096, 0.0072, 0.88),
                    attachLeafStem(budLeft, 0.945, 0.0076, 0.0056, 0.86),
                ),
                frontLeaves = listOf(frontLeaf, budLeft),
            )
        }
        else -> {
            val leftLeaf = PondLeafSlot("dh0-bl-l", 2, 0.30, 0.715, 0.40, false, 1.0, false, false)
            val rightLeaf = PondLeafSlot("dh0-bl-r", 4, 0.72, 0.688, 0.30, true, 1.0, false, false)
            val frontLeaf = PondLeafSlot("dh0-fl-c", 3, 0.605, 0.852, 0.33, false, 1.0, false, false)
            DetailHeroScene(
                variant = 0,
                leafStems = listOf(
                    attachLeafStem(leftLeaf, 0.865, 0.0108, 0.0082, 0.90),
                    attachLeafStem(rightLeaf, 0.855, 0.0086, 0.0064, 0.88),
                ),
                backLeaves = listOf(leftLeaf, rightLeaf),
                flowerStem = PondStemSlot("dh0-fl-stem", 0.475, 0.895, 0.495, penY, 0.016, 0.0145, 0.0106, 1.0, true),
                flower = PondFlowerSlot("dh0-fl-$stage", taskKey, stage, 0.495, baseY, flowerSizeFactor, PondFlowerRow.MID),
                waterlines = emptyList(),
                frontLeafStems = listOf(attachLeafStem(frontLeaf, 0.968, 0.0098, 0.0074, 0.88)),
                frontLeaves = listOf(frontLeaf),
            )
        }
    }
    return applyDetailLeafGrowth(raw, g)
}
