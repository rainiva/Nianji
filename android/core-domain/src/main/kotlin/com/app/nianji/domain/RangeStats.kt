package com.app.nianji.domain

data class RangeMilestone(
    val taskId: String,
    val name: String,
)

data class RangeTaskItem(
    val taskId: String,
    val name: String,
    val kind: TaskKind,
    val unit: String,
    val archived: Boolean,
    val total: Long,
    val recordedDays: Int,
    val booksCompleted: Long,
    val chaptersRead: Long,
)

data class RangeFreeItem(
    val scriptureId: String,
    val title: String,
    val segmentUnit: String,
    val instances: Long,
)

data class RangeNoteItem(
    val date: LocalDate,
    val content: String,
)

data class RangeReviewView(
    val from: LocalDate,
    val to: LocalDate,
    val recordedDays: Int,
    val reachedDays: Int,
    val milestones: List<RangeMilestone>,
    val tasks: List<RangeTaskItem>,
    val freeScriptures: List<RangeFreeItem>,
    val notes: List<RangeNoteItem>,
)

data class GoalTargetCandidate(
    val goal: Long,
    val replacedOn: LocalDate?,
)

fun reachedGoalInRange(
    from: LocalDate,
    to: LocalDate,
    candidate: GoalTargetCandidate,
    totalThrough: (LocalDate) -> Long,
): Boolean {
    val effectiveEnd = if (candidate.replacedOn != null && candidate.replacedOn < to) candidate.replacedOn else to
    if (effectiveEnd < from) return false
    val beforeFrom = totalThrough(addDays(from, -1))
    if (beforeFrom >= candidate.goal) return false
    return totalThrough(effectiveEnd) >= candidate.goal
}

fun taskReachedMilestoneInRange(
    from: LocalDate,
    to: LocalDate,
    candidates: List<GoalTargetCandidate>,
    totalThrough: (LocalDate) -> Long,
): Boolean = candidates.any { reachedGoalInRange(from, to, it, totalThrough) }
