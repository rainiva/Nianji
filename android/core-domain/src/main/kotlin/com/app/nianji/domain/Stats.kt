package com.app.nianji.domain

fun countTotal(baselineQuantity: Long, dayActuals: List<Long>): Long {
    require(baselineQuantity in 0L..MAX_SAFE_LONG) { "Unsafe total" }
    var total = baselineQuantity
    for (actual in dayActuals) {
        require(actual >= -total && actual <= MAX_SAFE_LONG - total) { "Unsafe total" }
        total += actual
    }
    return total
}

data class TaskDay(
    val target: Int?,
    val actual: Long?,
    val planned: Boolean = true,
)

data class PracticeDay(
    val date: LocalDate,
    val tasks: List<TaskDay>,
    val freeChapterInstances: Long,
)

data class PracticeDayStats(
    val recordedDays: Int,
    val reachedDays: Int,
)

fun practiceDayStats(days: List<PracticeDay>): PracticeDayStats {
    var recordedDays = 0
    var reachedDays = 0
    for (day in days) {
        if (day.freeChapterInstances > 0L || day.tasks.any { it.actual != null }) recordedDays += 1
        val targeted = day.tasks.filter { it.planned && it.target != null }
        if (targeted.isNotEmpty() && targeted.all { it.actual != null && it.actual >= it.target!!.toLong() }) {
            reachedDays += 1
        }
    }
    return PracticeDayStats(recordedDays = recordedDays, reachedDays = reachedDays)
}

data class TodaySummary(
    val recorded: Int,
    val total: Int,
    val reached: Int,
    val targeted: Int,
)

fun todaySummary(tasks: List<TaskDay>): TodaySummary {
    var recorded = 0
    var total = 0
    var reached = 0
    var targeted = 0
    for (task in tasks) {
        if (!task.planned) continue
        total += 1
        if (task.actual != null) recorded += 1
        if (task.target != null) {
            targeted += 1
            if (task.actual != null && task.actual >= task.target.toLong()) reached += 1
        }
    }
    return TodaySummary(recorded = recorded, total = total, reached = reached, targeted = targeted)
}

fun totalAfterSave(savedTotal: Long, savedDay: Long?, newDay: Long?): Long =
    savedTotal - (savedDay ?: 0L) + (newDay ?: 0L)
