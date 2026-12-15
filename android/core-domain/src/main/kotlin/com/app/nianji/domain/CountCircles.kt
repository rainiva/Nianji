package com.app.nianji.domain

import kotlin.math.max
import kotlin.math.min

const val MAX_DAILY_CIRCLES: Int = 10
const val ROW_GOAL_LIMIT: Int = 30
const val FULL_SEQUENCE_LIMIT: Int = 30
const val SEQUENCE_WINDOW: Int = 10

private val NICE_STEPS: LongArray = longArrayOf(1L, 2L, 3L, 5L)
private const val MIN_EVEN_CIRCLES: Int = 5

data class CircleSegment(
    val circles: Int,
    val filled: Double,
    val lastCircle: Long?,
)

data class DailyCircles(
    val unit: Long,
    val segments: List<CircleSegment>,
    val overflow: Long,
)

data class SequenceCircles(
    val firstOrdinal: Int,
    val circles: Int,
    val filled: Int,
)

private fun assertPositiveInteger(value: Long, name: String) {
    require(value in 1L..MAX_SAFE_LONG) { "$name must be a positive integer" }
}

private fun nextUnit(unit: Long): Long {
    var magnitude = 1L
    while (magnitude <= unit / 10L) magnitude *= 10L
    val index = NICE_STEPS.indexOf(unit / magnitude)
    return if (index in 0 until NICE_STEPS.lastIndex) NICE_STEPS[index + 1] * magnitude else magnitude * 10L
}

private fun ceilDiv(a: Long, b: Long): Long = (a - 1L) / b + 1L

private fun niceUnit(target: Long): Long {
    var unit = 1L
    while (ceilDiv(target, unit) > MAX_DAILY_CIRCLES.toLong()) unit = nextUnit(unit)
    return unit
}

private fun circleCount(targets: List<Long>, unit: Long): Long =
    targets.fold(0L) { sum, target -> sum + ceilDiv(target, unit) }

private fun evenUnit(targets: List<Long>, limit: Int): Long? {
    var total = 0L
    for (target in targets) {
        require(target <= MAX_SAFE_LONG - total) { "Subtask total exceeds safe integer" }
        total += target
    }
    val start = min(limit.toLong(), total).toInt()
    for (circles in start downTo 1) {
        if (total % circles.toLong() != 0L) continue
        val unit = total / circles.toLong()
        if (targets.all { it % unit == 0L }) {
            return if (circles >= MIN_EVEN_CIRCLES || unit == 1L) unit else null
        }
    }
    return null
}

fun circleUnit(target: Long): Long {
    assertPositiveInteger(target, "target")
    return evenUnit(listOf(target), MAX_DAILY_CIRCLES) ?: niceUnit(target)
}

private fun segment(target: Long, actual: Long?, unit: Long): CircleSegment {
    val circles = ceilDiv(target, unit).toInt()
    val lastStart = (circles - 1).toLong() * unit
    val remainder = target - lastStart
    val lastCircle = if (remainder == unit) null else remainder
    val done = if (actual == null) 0L else min(actual, target)
    val filled = when {
        done >= target -> circles.toDouble()
        done <= lastStart -> done.toDouble() / unit.toDouble()
        else -> (circles - 1).toDouble() + (done - lastStart).toDouble() / remainder.toDouble()
    }
    return CircleSegment(circles = circles, filled = filled, lastCircle = lastCircle)
}

fun dailyCircles(target: Long, actual: Long?): DailyCircles {
    val unit = circleUnit(target)
    val overflow = if (actual == null) 0L else max(0L, actual - target)
    return DailyCircles(unit = unit, segments = listOf(segment(target, actual, unit)), overflow = overflow)
}

fun subtaskCircles(targets: List<Long>, actuals: List<Long?>): DailyCircles {
    require(targets.isNotEmpty() && targets.size == actuals.size) { "Subtask targets and actuals must align" }
    var total = 0L
    for (target in targets) {
        assertPositiveInteger(target, "subtask target")
        require(target <= MAX_SAFE_LONG - total) { "Subtask total exceeds safe integer" }
        total += target
    }
    val limit = max(MAX_DAILY_CIRCLES, targets.size)
    var unit = evenUnit(targets, limit)
    if (unit == null) {
        var next = niceUnit(total)
        while (circleCount(targets, next) > limit.toLong()) next = nextUnit(next)
        unit = next
    }
    val shared = unit
    val segments = targets.mapIndexed { index, target -> segment(target, actuals[index], shared) }
    val recorded = actuals.any { it != null }
    val done = actuals.fold(0L) { sum, actual -> sum + (actual ?: 0L) }
    return DailyCircles(unit = shared, segments = segments, overflow = if (recorded) max(0L, done - total) else 0L)
}

fun sequentialCircles(chapterCount: Int, progressChapters: Int): SequenceCircles {
    assertPositiveInteger(chapterCount.toLong(), "chapterCount")
    require(progressChapters in 0 until chapterCount) { "Invalid progress" }
    if (chapterCount <= FULL_SEQUENCE_LIMIT) {
        return SequenceCircles(firstOrdinal = 1, circles = chapterCount, filled = progressChapters)
    }
    val start = (progressChapters / SEQUENCE_WINDOW) * SEQUENCE_WINDOW
    return SequenceCircles(
        firstOrdinal = start + 1,
        circles = min(SEQUENCE_WINDOW, chapterCount - start),
        filled = progressChapters - start,
    )
}
