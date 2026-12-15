package com.app.nianji.domain

data class TaskDefinition(
    val kind: TaskKind,
    val name: String,
    val unit: String?,
    val scriptureId: String?,
    val fixedChapterId: String?,
    val baselineQuantity: Long,
    val baselineBooks: Long,
    val baselineProgress: Int,
    val longGoal: Long?,
)

private fun isCount(value: Long): Boolean = value in 0L..MAX_SAFE_LONG

fun checkSequentialBaseline(baseline: Baseline, chapterCount: Int) {
    if (!isCount(baseline.completedBooks) || baseline.progressChapters < 0) {
        throw RuleViolation("INVALID_BASELINE", "Baseline values must be non-negative integers")
    }
    if (baseline.progressChapters >= chapterCount) {
        throw RuleViolation("BASELINE_PROGRESS_OUT_OF_RANGE", "Progress in the current round must be less than the chapter count")
    }
}

fun validateTaskDefinition(definition: TaskDefinition, chapterCount: Int?): TaskDefinition {
    val name = definition.name.trimEcma()
    if (name.isEmpty()) throw RuleViolation("EMPTY_NAME", "Task name is required")
    val longGoal = definition.longGoal
    if (longGoal != null && longGoal !in 1L..MAX_SAFE_LONG) {
        throw RuleViolation("INVALID_LONG_GOAL", "Long-term goal must be a positive integer or empty")
    }
    if (!isCount(definition.baselineQuantity)) {
        throw RuleViolation("INVALID_BASELINE", "Baseline values must be non-negative integers")
    }
    if (definition.kind == TaskKind.SEQUENTIAL) {
        if (definition.scriptureId == null || chapterCount == null) {
            throw RuleViolation("MISSING_SCRIPTURE", "Sequential tasks need a scripture")
        }
        if (definition.unit != null || definition.fixedChapterId != null || definition.baselineQuantity != 0L) {
            throw RuleViolation(
                "FIELD_NOT_ALLOWED",
                "Sequential tasks take the unit from the scripture and have no fixed chapter or quantity baseline",
            )
        }
        checkSequentialBaseline(Baseline(definition.baselineBooks, definition.baselineProgress), chapterCount)
        return definition.copy(name = name, unit = null)
    }
    val unit = (definition.unit ?: "").trimEcma()
    if (unit.isEmpty()) throw RuleViolation("EMPTY_UNIT", "Count tasks need a unit")
    if ((definition.scriptureId == null) != (definition.fixedChapterId == null)) {
        throw RuleViolation("INCOMPLETE_FIXED_CHAPTER", "A fixed chapter needs both the scripture and the chapter")
    }
    if (definition.baselineBooks != 0L || definition.baselineProgress != 0) {
        throw RuleViolation("FIELD_NOT_ALLOWED", "Count tasks have no sequential baseline")
    }
    return definition.copy(name = name, unit = unit)
}

fun checkStartDate(date: LocalDate, today: LocalDate) {
    checkNotFutureDate(date, today)
}

fun defaultArchiveDate(lastRecordDate: LocalDate?, today: LocalDate, activeFrom: LocalDate): LocalDate {
    val earliest = if (activeFrom > today) activeFrom else today
    if (lastRecordDate == null || lastRecordDate < earliest) return earliest
    return addDays(lastRecordDate, 1)
}

fun checkArchiveDate(task: TaskWindow, archivedFrom: LocalDate, lastRecordDate: LocalDate?) {
    if (!isValidLocalDate(archivedFrom)) throw RuleViolation("INVALID_DATE", "Invalid date: $archivedFrom")
    if (archivedFrom < task.activeFrom) throw RuleViolation("BEFORE_ACTIVE", "Archive date is before the task started")
    if (lastRecordDate != null && archivedFrom <= lastRecordDate) {
        throw RuleViolation("RECORDS_AFTER_ARCHIVE", "Records exist on or after the archive date")
    }
}

fun checkActiveFromChange(
    task: TaskWindow,
    newActiveFrom: LocalDate,
    firstRecordDate: LocalDate?,
    today: LocalDate,
) {
    checkStartDate(newActiveFrom, today)
    if (firstRecordDate != null && newActiveFrom > firstRecordDate) {
        throw RuleViolation("RECORDS_BEFORE_ACTIVE", "Records exist before the new start date")
    }
    if (task.archivedFrom != null && newActiveFrom > task.archivedFrom) {
        throw RuleViolation("AFTER_ARCHIVED", "Start date cannot be after the archive date")
    }
}

fun canDeleteTask(task: TaskWindow, recordCount: Int, today: LocalDate): Boolean =
    recordCount == 0 || isArchivedBy(task, today)

fun checkTaskDeletable(task: TaskWindow, recordCount: Int, today: LocalDate) {
    if (!canDeleteTask(task, recordCount, today)) {
        throw RuleViolation("HAS_RECORDS", "A task with records must be archived before it can be deleted")
    }
}
