package com.app.nianji.domain

data class SubtaskPlan(
    val key: String,
    val name: String,
    val target: Int,
)

data class GoalVersion(
    val effectiveFrom: LocalDate,
    val dailyTarget: Int?,
    val subtasks: List<SubtaskPlan>,
)

enum class DayStatus {
    NOT_RECORDED,
    RECORDED,
    REACHED,
}

fun validateGoalVersion(version: GoalVersion, kind: TaskKind) {
    if (!isValidLocalDate(version.effectiveFrom)) {
        throw RuleViolation("INVALID_GOAL", "Invalid effectiveFrom")
    }
    val target = version.dailyTarget
    if (target != null && target !in 1..MAX_DAILY_QUANTITY) {
        throw RuleViolation("INVALID_GOAL", "Daily target must be a positive integer within the single-day limit or null")
    }
    if (version.subtasks.isEmpty()) return
    if (kind != TaskKind.COUNT) throw RuleViolation("INVALID_GOAL", "Only COUNT tasks can have subtasks")
    if (target == null) throw RuleViolation("INVALID_GOAL", "Subtasks require a daily target")
    val keys = HashSet<String>(version.subtasks.size)
    var sum = 0L
    for (subtask in version.subtasks) {
        if (subtask.key.trimEcma().isEmpty() || !keys.add(subtask.key)) {
            throw RuleViolation("INVALID_GOAL", "Subtask keys must be unique and non-empty")
        }
        if (subtask.name.trimEcma().isEmpty()) {
            throw RuleViolation("INVALID_GOAL", "Subtask name must be non-empty")
        }
        if (subtask.target < 1) {
            throw RuleViolation("INVALID_GOAL", "Subtask target must be a positive integer")
        }
        sum += subtask.target.toLong()
    }
    if (sum != target.toLong()) {
        throw RuleViolation("INVALID_GOAL", "Subtask targets must add up to the daily target")
    }
}

fun goalOn(versions: List<GoalVersion>, date: LocalDate): GoalVersion? {
    var found: GoalVersion? = null
    for (version in versions) {
        if (version.effectiveFrom <= date && (found == null || version.effectiveFrom > found.effectiveFrom)) {
            found = version
        }
    }
    return found
}

fun dayStatus(actual: Long?, target: Int?): DayStatus {
    if (actual == null) return DayStatus.NOT_RECORDED
    if (target == null || actual < target.toLong()) return DayStatus.RECORDED
    return DayStatus.REACHED
}

data class GoalChange(
    val overwrite: Boolean,
    val dropped: List<LocalDate>,
)

fun goalChangeEffects(versions: List<GoalVersion>, effectiveFrom: LocalDate): GoalChange = GoalChange(
    overwrite = versions.any { it.effectiveFrom == effectiveFrom },
    dropped = versions.filter { it.effectiveFrom > effectiveFrom }.map { it.effectiveFrom },
)

data class GoalMove(
    val from: LocalDate,
    val to: LocalDate,
)

data class GoalRebase(
    val dropped: List<LocalDate>,
    val moved: GoalMove?,
)

fun rebaseGoalVersions(versions: List<GoalVersion>, newActiveFrom: LocalDate): GoalRebase {
    require(versions.isNotEmpty()) { "A task always has at least one goal version" }
    var first = versions[0]
    for (version in versions) {
        if (version.effectiveFrom < first.effectiveFrom) first = version
    }
    val kept = goalOn(versions, newActiveFrom) ?: first
    return GoalRebase(
        dropped = versions.filter { it.effectiveFrom < kept.effectiveFrom }.map { it.effectiveFrom }.sorted(),
        moved = if (kept.effectiveFrom == newActiveFrom) null else GoalMove(kept.effectiveFrom, newActiveFrom),
    )
}
