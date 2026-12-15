package com.app.nianji.domain

import kotlin.math.ln
import kotlin.math.min
import kotlin.math.nextDown

data class ReplacedGoal(
    val goal: Long,
    val totalOnReplacedDay: Long,
)

data class YearAmount(
    val year: Int,
    val amount: Long,
)

data class LotusGrowth(
    val stage: Int,
    val subProgress: Double,
    val totalGrowth: Double,
)

const val NO_GOAL_FULL_DAYS: Int = 365
const val POND_HOME_LIMIT: Int = 6
const val POND_ARCHIVED_MAX: Int = 3

private fun assertCount(value: Long, name: String) {
    require(value in 0L..MAX_SAFE_LONG) { "$name must be a nonnegative integer" }
}

private fun assertGoal(goal: Long) {
    require(goal in 1L..MAX_SAFE_LONG) { "goal must be a positive integer" }
}

private fun clamp01(value: Double): Double = when {
    value <= 0.0 -> 0.0
    value >= 1.0 -> 1.0
    else -> value
}

fun goalProgress(total: Long, goal: Long): Double {
    assertCount(total, "total")
    assertGoal(goal)
    if (total >= goal) return 1.0
    return min(1.0.nextDown(), total.toDouble() / goal.toDouble())
}

fun sequenceGoalProgress(books: Long, progressChapters: Int, chapterCount: Int, goalBooks: Long): Double {
    assertCount(books, "books")
    assertGoal(goalBooks)
    assertGoal(chapterCount.toLong())
    require(progressChapters in 0 until chapterCount) { "Invalid progress" }
    if (books >= goalBooks) return 1.0
    val ratio = (books.toDouble() + progressChapters.toDouble() / chapterCount.toDouble()) / goalBooks.toDouble()
    return min(1.0.nextDown(), ratio)
}

fun everReached(currentGoal: Long?, total: Long, replaced: List<ReplacedGoal>): Boolean {
    assertCount(total, "total")
    if (currentGoal != null && total >= currentGoal) return true
    return replaced.any { it.totalOnReplacedDay >= it.goal }
}

fun lotusGrowthForGoal(progress: Double, reached: Boolean): LotusGrowth {
    if (reached) return LotusGrowth(stage = 6, subProgress = 1.0, totalGrowth = 1.0)
    require(progress.isFinite() && progress >= 0.0) { "progress must be nonnegative" }
    if (progress == 0.0) return LotusGrowth(stage = 1, subProgress = 0.0, totalGrowth = 0.0)
    if (progress >= 1.0) return LotusGrowth(stage = 6, subProgress = 1.0, totalGrowth = 1.0)
    val g = clamp01(progress)
    return when {
        progress < 0.25 -> LotusGrowth(stage = 2, subProgress = clamp01(progress / 0.25), totalGrowth = g)
        progress < 0.55 -> LotusGrowth(stage = 3, subProgress = clamp01((progress - 0.25) / 0.30), totalGrowth = g)
        progress < 0.85 -> LotusGrowth(stage = 4, subProgress = clamp01((progress - 0.55) / 0.30), totalGrowth = g)
        else -> LotusGrowth(stage = 5, subProgress = clamp01((progress - 0.85) / 0.15), totalGrowth = g)
    }
}

fun lotusStageForGoal(progress: Double, reached: Boolean): Int = lotusGrowthForGoal(progress, reached).stage

fun noGoalProgress(recordedDays: Int): Double {
    assertCount(recordedDays.toLong(), "recordedDays")
    if (recordedDays == 0) return 0.0
    return min(1.0, ln(1.0 + recordedDays.toDouble()) / ln(1.0 + NO_GOAL_FULL_DAYS.toDouble()))
}

fun lotusGrowthForDays(recordedDays: Int): LotusGrowth {
    val ratio = noGoalProgress(recordedDays)
    if (ratio == 0.0) return LotusGrowth(stage = 1, subProgress = 0.0, totalGrowth = 0.0)
    if (ratio >= 1.0) return LotusGrowth(stage = 5, subProgress = 1.0, totalGrowth = 1.0)
    return when {
        ratio < 0.32 -> LotusGrowth(stage = 2, subProgress = clamp01(ratio / 0.32), totalGrowth = ratio)
        ratio < 0.62 -> LotusGrowth(stage = 3, subProgress = clamp01((ratio - 0.32) / 0.30), totalGrowth = ratio)
        ratio < 0.93 -> LotusGrowth(stage = 4, subProgress = clamp01((ratio - 0.62) / 0.31), totalGrowth = ratio)
        else -> LotusGrowth(stage = 5, subProgress = clamp01((ratio - 0.93) / 0.07), totalGrowth = ratio)
    }
}

fun lotusStageForDays(recordedDays: Int): Int = lotusGrowthForDays(recordedDays).stage

fun archivedPondCount(archivedTotal: Int): Int {
    assertCount(archivedTotal.toLong(), "archivedTotal")
    return min(POND_ARCHIVED_MAX, archivedTotal)
}
