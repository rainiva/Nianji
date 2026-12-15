package com.app.nianji.domain

internal const val MAX_SAFE_LONG: Long = 9_007_199_254_740_991L

internal fun isEcmaWhitespace(ch: Char): Boolean = when (ch) {
    '\u0009', '\u000A', '\u000B', '\u000C', '\u000D',
    '\u0020', '\u00A0', '\u1680',
    '\u2000', '\u2001', '\u2002', '\u2003', '\u2004', '\u2005', '\u2006', '\u2007', '\u2008', '\u2009', '\u200A',
    '\u2028', '\u2029', '\u202F', '\u205F', '\u3000', '\uFEFF' -> true
    else -> false
}

fun String.trimEcma(): String = trim(::isEcmaWhitespace)

enum class TaskKind {
    COUNT,
    SEQUENTIAL,
}

data class TaskWindow(
    val kind: TaskKind,
    val activeFrom: LocalDate,
    val archivedFrom: LocalDate?,
)

data class SubtaskEntryValue(
    val key: String,
    val quantity: Int,
)

sealed interface DailyEntry {
    data class Direct(val quantity: Int) : DailyEntry
    data class Subtask(val values: List<SubtaskEntryValue>) : DailyEntry
    data class Sequential(val quantity: Int) : DailyEntry
}

open class RuleViolation(
    val code: String,
    override val message: String,
) : RuntimeException(message)

fun checkNotFutureDate(date: LocalDate, today: LocalDate) {
    if (!isValidLocalDate(date)) throw RuleViolation("INVALID_DATE", "Invalid date: $date")
    if (date > today) throw RuleViolation("FUTURE_DATE", "Date cannot be in the future")
}

fun isEffectiveOn(task: TaskWindow, date: LocalDate): Boolean =
    task.activeFrom <= date && (task.archivedFrom == null || date < task.archivedFrom)

fun isArchivedBy(task: TaskWindow, today: LocalDate): Boolean =
    task.archivedFrom != null && task.archivedFrom <= today

fun checkRecordDate(task: TaskWindow, date: LocalDate, today: LocalDate) {
    checkNotFutureDate(date, today)
    if (!isEffectiveOn(task, date)) {
        if (date < task.activeFrom) {
            throw RuleViolation("BEFORE_ACTIVE", "Date is before the task started; use the baseline")
        }
        throw RuleViolation("AFTER_ARCHIVED", "Date is on or after the archive date")
    }
}

private fun checkQuantity(value: Int, min: Int) {
    if (value < min || value > MAX_DAILY_QUANTITY) {
        throw RuleViolation("INVALID_QUANTITY", "Quantity must be an integer in $min..$MAX_DAILY_QUANTITY")
    }
}

fun normalizeEntry(task: TaskWindow, goal: GoalVersion?, entry: DailyEntry): DailyEntry? {
    if (task.kind == TaskKind.SEQUENTIAL) {
        if (entry !is DailyEntry.Sequential) {
            throw RuleViolation("MODE_MISMATCH", "Sequential tasks only accept SEQUENTIAL entries")
        }
        checkQuantity(entry.quantity, 1)
        return entry
    }
    if (entry is DailyEntry.Sequential) {
        throw RuleViolation("MODE_MISMATCH", "COUNT tasks do not accept SEQUENTIAL entries")
    }
    if (entry is DailyEntry.Direct) {
        checkQuantity(entry.quantity, 1)
        return entry
    }
    val subtaskEntry = entry as DailyEntry.Subtask
    val plan = goal?.subtasks.orEmpty()
    if (plan.isEmpty()) throw RuleViolation("NO_SUBTASKS", "No subtasks are planned for this date")
    val plannedIndex = HashMap<String, Int>(plan.size)
    plan.forEachIndexed { index, subtask -> plannedIndex[subtask.key] = index }
    val seen = HashSet<String>(subtaskEntry.values.size)
    var sum = 0L
    for (value in subtaskEntry.values) {
        if (!plannedIndex.containsKey(value.key)) {
            throw RuleViolation("UNKNOWN_SUBTASK", "Subtask ${value.key} is not planned for this date")
        }
        if (!seen.add(value.key)) {
            throw RuleViolation("DUPLICATE_SUBTASK", "Subtask ${value.key} appears twice")
        }
        checkQuantity(value.quantity, 0)
        sum += value.quantity.toLong()
    }
    if (sum == 0L) return null
    val sorted = subtaskEntry.values.sortedBy { plannedIndex[it.key] ?: 0 }
    return DailyEntry.Subtask(sorted)
}

fun dayActual(entry: DailyEntry): Long = when (entry) {
    is DailyEntry.Direct -> entry.quantity.toLong()
    is DailyEntry.Sequential -> entry.quantity.toLong()
    is DailyEntry.Subtask -> entry.values.fold(0L) { acc, item -> acc + item.quantity.toLong() }
}

data class FreeItem(
    val chapterOrdinal: Int,
    val repeatCount: Int,
)

fun normalizeFreeDay(chapterCount: Int, items: List<FreeItem>): List<FreeItem>? {
    val seen = HashSet<Int>(items.size)
    for (item in items) {
        if (item.chapterOrdinal !in 1..chapterCount) {
            throw RuleViolation("UNKNOWN_CHAPTER", "Chapter ${item.chapterOrdinal} does not belong to this scripture")
        }
        if (!seen.add(item.chapterOrdinal)) {
            throw RuleViolation("DUPLICATE_CHAPTER", "Chapter ${item.chapterOrdinal} appears twice")
        }
        checkQuantity(item.repeatCount, 1)
    }
    if (items.isEmpty()) return null
    return items.sortedBy { it.chapterOrdinal }
}

fun sameEntry(a: DailyEntry, b: DailyEntry): Boolean {
    if (a is DailyEntry.Subtask || b is DailyEntry.Subtask) {
        if (a !is DailyEntry.Subtask || b !is DailyEntry.Subtask || a.values.size != b.values.size) return false
        val quantities = HashMap<String, Int>(a.values.size)
        for (value in a.values) quantities[value.key] = value.quantity
        return b.values.all { quantities[it.key] == it.quantity }
    }
    return a == b
}

fun sameFreeItems(a: List<FreeItem>, b: List<FreeItem>): Boolean = a == b
