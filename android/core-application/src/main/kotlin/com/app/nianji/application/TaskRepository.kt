package com.app.nianji.application

import com.app.nianji.domain.Baseline
import com.app.nianji.domain.GoalVersion
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.PauseSpan
import com.app.nianji.domain.ScheduleSpec
import com.app.nianji.domain.ScheduleVersion
import com.app.nianji.domain.SubtaskPlan
import com.app.nianji.domain.TaskDefinition
import com.app.nianji.domain.TaskKind
import com.app.nianji.domain.parseScheduleSpec
import com.app.nianji.domain.serializeScheduleSpec

data class TaskRecord(
    val id: String,
    val definition: TaskDefinition,
    val activeFrom: LocalDate,
    val archivedFrom: LocalDate?,
    val sortOrder: Int,
)

private const val TASK_COLUMNS: String =
    "id, kind, name, unit, scripture_id, fixed_chapter_id, active_from, archived_from, " +
        "baseline_quantity, baseline_books, baseline_progress, long_goal, sort_order"

private fun toTask(row: SqlRow): TaskRecord = TaskRecord(
    id = row.str("id"),
    definition = TaskDefinition(
        kind = TaskKind.valueOf(row.str("kind")),
        name = row.str("name"),
        unit = row.strOrNull("unit"),
        scriptureId = row.strOrNull("scripture_id"),
        fixedChapterId = row.strOrNull("fixed_chapter_id"),
        baselineQuantity = row.long("baseline_quantity"),
        baselineBooks = row.long("baseline_books"),
        baselineProgress = row.int("baseline_progress"),
        longGoal = row.longOrNull("long_goal"),
    ),
    activeFrom = row.str("active_from"),
    archivedFrom = row.strOrNull("archived_from"),
    sortOrder = row.int("sort_order"),
)

suspend fun findTask(sql: SqlQuery, id: String): TaskRecord? {
    val rows = sql.query("SELECT $TASK_COLUMNS FROM task WHERE id = ?", listOf(id))
    return if (rows.isEmpty()) null else toTask(rows[0])
}

suspend fun allTasks(sql: SqlQuery): List<TaskRecord> =
    sql.query("SELECT $TASK_COLUMNS FROM task ORDER BY sort_order, rowid").map(::toTask)

suspend fun nextSortOrder(sql: SqlExecutor): Int {
    val rows = sql.query("SELECT COALESCE(MAX(sort_order) + 1, 0) AS next_order FROM task")
    return rows[0].int("next_order")
}

suspend fun insertTask(
    sql: SqlExecutor,
    id: String,
    definition: TaskDefinition,
    activeFrom: LocalDate,
    sortOrder: Int,
    nowMs: Long,
) {
    sql.run(
        "INSERT INTO task(id, kind, name, unit, scripture_id, fixed_chapter_id, active_from, baseline_quantity, " +
            "baseline_books, baseline_progress, long_goal, sort_order, created_at_ms, updated_at_ms) " +
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        listOf(
            id, definition.kind.name, definition.name, definition.unit, definition.scriptureId,
            definition.fixedChapterId, activeFrom, definition.baselineQuantity, definition.baselineBooks,
            definition.baselineProgress, definition.longGoal, sortOrder, nowMs, nowMs,
        ),
    )
}

suspend fun updateTaskDetails(sql: SqlExecutor, id: String, definition: TaskDefinition, nowMs: Long) {
    sql.run(
        "UPDATE task SET name = ?, unit = ?, long_goal = ?, baseline_quantity = ?, updated_at_ms = ? WHERE id = ?",
        listOf(definition.name, definition.unit, definition.longGoal, definition.baselineQuantity, nowMs, id),
    )
}

suspend fun setActiveFrom(sql: SqlExecutor, id: String, activeFrom: LocalDate, nowMs: Long) {
    sql.run("UPDATE task SET active_from = ?, updated_at_ms = ? WHERE id = ?", listOf(activeFrom, nowMs, id))
}

suspend fun setArchivedFrom(sql: SqlExecutor, id: String, archivedFrom: LocalDate?, nowMs: Long) {
    sql.run("UPDATE task SET archived_from = ?, updated_at_ms = ? WHERE id = ?", listOf(archivedFrom, nowMs, id))
}

suspend fun setSortOrder(sql: SqlExecutor, id: String, sortOrder: Int) {
    sql.run("UPDATE task SET sort_order = ? WHERE id = ?", listOf(sortOrder, id))
}

suspend fun deleteTaskRow(sql: SqlExecutor, id: String) {
    sql.run("DELETE FROM task WHERE id = ?", listOf(id))
}

private fun parseSubtasks(json: String): List<SubtaskPlan> {
    val parsed = try {
        CoreJson.parse(json)
    } catch (_: JsonFormatException) {
        throw IllegalArgumentException("Corrupt subtask plan: $json")
    }
    if (parsed !is List<*>) throw IllegalArgumentException("Corrupt subtask plan: $json")
    return parsed.map { item ->
        if (item !is Map<*, *>) throw IllegalArgumentException("Corrupt subtask plan: $json")
        val key = item["key"] as? String ?: throw IllegalArgumentException("Corrupt subtask plan: $json")
        val name = item["name"] as? String ?: throw IllegalArgumentException("Corrupt subtask plan: $json")
        val rawTarget = item["target"]
        val target = when (rawTarget) {
            is Long -> if (rawTarget in Int.MIN_VALUE..Int.MAX_VALUE) rawTarget.toInt() else throw IllegalArgumentException("Corrupt subtask plan: $json")
            is Int -> rawTarget
            else -> throw IllegalArgumentException("Corrupt subtask plan: $json")
        }
        SubtaskPlan(key = key, name = name, target = target)
    }
}

private fun subtaskJson(subtasks: List<SubtaskPlan>): String =
    subtasks.joinToString(prefix = "[", postfix = "]", separator = ",") { subtask ->
        CoreJson.stringifyOrderedObject(
            listOf("key" to subtask.key, "name" to subtask.name, "target" to subtask.target),
        )
    }

suspend fun goalVersions(sql: SqlQuery, taskId: String): List<GoalVersion> {
    val rows = sql.query(
        "SELECT effective_from, daily_target, subtask_plan_json FROM task_goal_version WHERE task_id = ? ORDER BY effective_from",
        listOf(taskId),
    )
    return rows.map { row ->
        GoalVersion(
            effectiveFrom = row.str("effective_from"),
            dailyTarget = row.intOrNull("daily_target"),
            subtasks = parseSubtasks(row.str("subtask_plan_json")),
        )
    }
}

suspend fun insertGoalVersion(sql: SqlExecutor, id: String, taskId: String, version: GoalVersion, nowMs: Long) {
    sql.run(
        "INSERT INTO task_goal_version(id, task_id, effective_from, daily_target, subtask_plan_json, created_at_ms) VALUES (?, ?, ?, ?, ?, ?)",
        listOf(id, taskId, version.effectiveFrom, version.dailyTarget, subtaskJson(version.subtasks), nowMs),
    )
}

suspend fun replaceGoalVersion(sql: SqlExecutor, taskId: String, version: GoalVersion) {
    sql.run(
        "UPDATE task_goal_version SET daily_target = ?, subtask_plan_json = ? WHERE task_id = ? AND effective_from = ?",
        listOf(version.dailyTarget, subtaskJson(version.subtasks), taskId, version.effectiveFrom),
    )
}

suspend fun moveGoalVersion(sql: SqlExecutor, taskId: String, from: LocalDate, to: LocalDate) {
    sql.run(
        "UPDATE task_goal_version SET effective_from = ? WHERE task_id = ? AND effective_from = ?",
        listOf(to, taskId, from),
    )
}

suspend fun deleteGoalVersion(sql: SqlExecutor, taskId: String, effectiveFrom: LocalDate) {
    sql.run("DELETE FROM task_goal_version WHERE task_id = ? AND effective_from = ?", listOf(taskId, effectiveFrom))
}

suspend fun deleteGoalVersions(sql: SqlExecutor, taskId: String) {
    sql.run("DELETE FROM task_goal_version WHERE task_id = ?", listOf(taskId))
}

suspend fun insertLongGoalHistory(
    sql: SqlExecutor,
    id: String,
    taskId: String,
    longGoal: Long,
    replacedOn: LocalDate,
    nowMs: Long,
) {
    sql.run(
        "INSERT INTO task_long_goal_history(id, task_id, long_goal, replaced_on, created_at_ms) VALUES (?, ?, ?, ?, ?)",
        listOf(id, taskId, longGoal, replacedOn, nowMs),
    )
}

data class ReplacedLongGoal(
    val goal: Long,
    val replacedOn: LocalDate,
)

suspend fun longGoalHistory(sql: SqlQuery, taskId: String): List<ReplacedLongGoal> {
    val rows = sql.query(
        "SELECT long_goal, replaced_on FROM task_long_goal_history WHERE task_id = ? ORDER BY replaced_on, rowid",
        listOf(taskId),
    )
    return rows.map { row ->
        ReplacedLongGoal(goal = row.long("long_goal"), replacedOn = row.str("replaced_on"))
    }
}

suspend fun deleteLongGoalHistory(sql: SqlExecutor, taskId: String) {
    sql.run("DELETE FROM task_long_goal_history WHERE task_id = ?", listOf(taskId))
}

suspend fun scheduleVersions(sql: SqlQuery, taskId: String): List<ScheduleVersion> {
    val rows = sql.query(
        "SELECT effective_from, schedule_json FROM task_schedule_version WHERE task_id = ? ORDER BY effective_from",
        listOf(taskId),
    )
    return rows.map { row ->
        ScheduleVersion(
            effectiveFrom = row.str("effective_from"),
            spec = parseScheduleSpec(row.str("schedule_json")),
        )
    }
}

suspend fun insertScheduleVersion(
    sql: SqlExecutor,
    id: String,
    taskId: String,
    effectiveFrom: LocalDate,
    spec: ScheduleSpec,
    nowMs: Long,
) {
    sql.run(
        "INSERT INTO task_schedule_version(id, task_id, effective_from, schedule_json, created_at_ms) VALUES (?, ?, ?, ?, ?)",
        listOf(id, taskId, effectiveFrom, serializeScheduleSpec(spec), nowMs),
    )
}

suspend fun replaceScheduleVersion(sql: SqlExecutor, taskId: String, effectiveFrom: LocalDate, spec: ScheduleSpec) {
    sql.run(
        "UPDATE task_schedule_version SET schedule_json = ? WHERE task_id = ? AND effective_from = ?",
        listOf(serializeScheduleSpec(spec), taskId, effectiveFrom),
    )
}

suspend fun moveScheduleVersion(sql: SqlExecutor, taskId: String, from: LocalDate, to: LocalDate) {
    sql.run(
        "UPDATE task_schedule_version SET effective_from = ? WHERE task_id = ? AND effective_from = ?",
        listOf(to, taskId, from),
    )
}

suspend fun deleteScheduleVersion(sql: SqlExecutor, taskId: String, effectiveFrom: LocalDate) {
    sql.run("DELETE FROM task_schedule_version WHERE task_id = ? AND effective_from = ?", listOf(taskId, effectiveFrom))
}

suspend fun deleteScheduleVersions(sql: SqlExecutor, taskId: String) {
    sql.run("DELETE FROM task_schedule_version WHERE task_id = ?", listOf(taskId))
}

data class StoredPause(
    val id: String,
    val startDate: LocalDate,
    val resumeDate: LocalDate?,
)

suspend fun taskPauses(sql: SqlQuery, taskId: String): List<StoredPause> {
    val rows = sql.query(
        "SELECT id, start_date, resume_date FROM task_pause WHERE task_id = ? ORDER BY start_date, rowid",
        listOf(taskId),
    )
    return rows.map { row ->
        StoredPause(
            id = row.str("id"),
            startDate = row.str("start_date"),
            resumeDate = row.strOrNull("resume_date"),
        )
    }
}

suspend fun insertTaskPause(sql: SqlExecutor, id: String, taskId: String, span: PauseSpan, nowMs: Long) {
    sql.run(
        "INSERT INTO task_pause(id, task_id, start_date, resume_date, created_at_ms, updated_at_ms) VALUES (?, ?, ?, ?, ?, ?)",
        listOf(id, taskId, span.startDate, span.resumeDate, nowMs, nowMs),
    )
}

suspend fun updateTaskPause(sql: SqlExecutor, id: String, span: PauseSpan, nowMs: Long) {
    sql.run(
        "UPDATE task_pause SET start_date = ?, resume_date = ?, updated_at_ms = ? WHERE id = ?",
        listOf(span.startDate, span.resumeDate, nowMs, id),
    )
}

suspend fun deleteTaskPauseRow(sql: SqlExecutor, id: String) {
    sql.run("DELETE FROM task_pause WHERE id = ?", listOf(id))
}

suspend fun deleteTaskPauses(sql: SqlExecutor, taskId: String) {
    sql.run("DELETE FROM task_pause WHERE task_id = ?", listOf(taskId))
}

suspend fun recordRevision(sql: SqlExecutor, taskId: String): Int {
    val rows = sql.query("SELECT record_revision FROM task WHERE id = ?", listOf(taskId))
    return rows[0].int("record_revision")
}

suspend fun bumpRecordRevision(sql: SqlExecutor, taskId: String, expected: Int): Int = sql.update(
    "UPDATE task SET record_revision = record_revision + 1 WHERE id = ? AND record_revision = ?",
    listOf(taskId, expected),
)

suspend fun setSequentialBaseline(sql: SqlExecutor, taskId: String, baseline: Baseline, nowMs: Long) {
    sql.run(
        "UPDATE task SET baseline_books = ?, baseline_progress = ?, updated_at_ms = ? WHERE id = ?",
        listOf(baseline.completedBooks, baseline.progressChapters, nowMs, taskId),
    )
}
