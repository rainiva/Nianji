package com.app.nianji.application

import com.app.nianji.domain.DailyEntry
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.SubtaskEntryValue

data class RecordSpan(
    val count: Int,
    val first: LocalDate?,
    val last: LocalDate?,
)

suspend fun recordSpan(sql: SqlExecutor, taskId: String): RecordSpan {
    val rows = sql.query(
        "SELECT COUNT(*) AS n, MIN(local_date) AS first_date, MAX(local_date) AS last_date FROM daily_record WHERE task_id = ?",
        listOf(taskId),
    )
    return RecordSpan(
        count = rows[0].int("n"),
        first = rows[0].strOrNull("first_date"),
        last = rows[0].strOrNull("last_date"),
    )
}

data class DatedEntry(
    val date: LocalDate,
    val entry: DailyEntry,
)

private fun entryWith(row: SqlRow, values: List<SubtaskEntryValue>): DailyEntry = when (row.str("mode")) {
    "SUBTASK" -> DailyEntry.Subtask(values)
    "DIRECT" -> DailyEntry.Direct(row.int("actual_quantity"))
    "SEQUENTIAL" -> DailyEntry.Sequential(row.int("actual_quantity"))
    else -> throw IllegalStateException("Unknown daily_record mode: ${row.str("mode")}")
}

private fun detailValues(details: List<SqlRow>): List<SubtaskEntryValue> = details.map { detail ->
    SubtaskEntryValue(key = detail.str("subtask_key"), quantity = detail.int("actual_quantity"))
}

private suspend fun entryOf(sql: SqlQuery, row: SqlRow): DailyEntry {
    if (row.str("mode") != "SUBTASK") return entryWith(row, emptyList())
    val details = sql.query(
        "SELECT subtask_key, actual_quantity FROM daily_subtask_detail WHERE record_id = ? ORDER BY subtask_key",
        listOf(row.str("id")),
    )
    return entryWith(row, detailValues(details))
}

suspend fun entriesFrom(sql: SqlQuery, taskId: String, fromDate: LocalDate): List<DatedEntry> {
    val rows = sql.query(
        "SELECT id, local_date, mode, actual_quantity FROM daily_record WHERE task_id = ? AND local_date >= ? ORDER BY local_date",
        listOf(taskId, fromDate),
    )
    val details = HashMap<String, MutableList<SqlRow>>()
    if (rows.any { it.str("mode") == "SUBTASK" }) {
        val detailRows = sql.query(
            "SELECT d.record_id, d.subtask_key, d.actual_quantity FROM daily_subtask_detail d " +
                "JOIN daily_record r ON r.id = d.record_id WHERE r.task_id = ? AND r.local_date >= ? " +
                "ORDER BY d.record_id, d.subtask_key",
            listOf(taskId, fromDate),
        )
        for (detail in detailRows) {
            val recordId = detail.str("record_id")
            details.getOrPut(recordId) { ArrayList() }.add(detail)
        }
    }
    return rows.map { row ->
        val found = details[row.str("id")].orEmpty()
        DatedEntry(date = row.str("local_date"), entry = entryWith(row, detailValues(found)))
    }
}

data class StoredRecord(
    val id: String,
    val revision: Int,
    val entry: DailyEntry,
)

suspend fun findRecord(sql: SqlQuery, taskId: String, date: LocalDate): StoredRecord? {
    val rows = sql.query(
        "SELECT id, mode, actual_quantity, row_revision FROM daily_record WHERE task_id = ? AND local_date = ?",
        listOf(taskId, date),
    )
    if (rows.isEmpty()) return null
    return StoredRecord(
        id = rows[0].str("id"),
        revision = rows[0].int("row_revision"),
        entry = entryOf(sql, rows[0]),
    )
}

data class SubtaskDetail(
    val key: String,
    val title: String,
    val quantity: Int,
)

private fun entryMode(entry: DailyEntry): String = when (entry) {
    is DailyEntry.Direct -> "DIRECT"
    is DailyEntry.Subtask -> "SUBTASK"
    is DailyEntry.Sequential -> "SEQUENTIAL"
}

private fun countQuantity(entry: DailyEntry): Int? = when (entry) {
    is DailyEntry.Subtask -> null
    is DailyEntry.Direct -> entry.quantity
    is DailyEntry.Sequential -> entry.quantity
}

suspend fun insertCountRecord(
    sql: SqlExecutor,
    id: String,
    taskId: String,
    date: LocalDate,
    entry: DailyEntry,
    nowMs: Long,
) {
    sql.run(
        "INSERT INTO daily_record(id, task_id, local_date, mode, actual_quantity, created_at_ms, updated_at_ms) VALUES (?, ?, ?, ?, ?, ?, ?)",
        listOf(id, taskId, date, entryMode(entry), countQuantity(entry), nowMs, nowMs),
    )
}

suspend fun updateCountRecord(
    sql: SqlExecutor,
    id: String,
    entry: DailyEntry,
    expectedRevision: Int,
    nowMs: Long,
): Int = sql.update(
    "UPDATE daily_record SET mode = ?, actual_quantity = ?, row_revision = row_revision + 1, updated_at_ms = ? " +
        "WHERE id = ? AND row_revision = ?",
    listOf(entryMode(entry), countQuantity(entry), nowMs, id, expectedRevision),
)

suspend fun insertSubtaskDetails(sql: SqlExecutor, recordId: String, details: List<SubtaskDetail>) {
    for (detail in details) {
        sql.run(
            "INSERT INTO daily_subtask_detail(record_id, subtask_key, title_snapshot, actual_quantity) VALUES (?, ?, ?, ?)",
            listOf(recordId, detail.key, detail.title, detail.quantity),
        )
    }
}

suspend fun deleteSubtaskDetails(sql: SqlExecutor, recordId: String) {
    sql.run("DELETE FROM daily_subtask_detail WHERE record_id = ?", listOf(recordId))
}

suspend fun deleteAllTaskRecords(sql: SqlExecutor, taskId: String) {
    sql.run("DELETE FROM daily_subtask_detail WHERE record_id IN (SELECT id FROM daily_record WHERE task_id = ?)", listOf(taskId))
    sql.run("DELETE FROM daily_record WHERE task_id = ?", listOf(taskId))
}

suspend fun deleteRecordRow(sql: SqlExecutor, id: String, expectedRevision: Int): Int =
    sql.update("DELETE FROM daily_record WHERE id = ? AND row_revision = ?", listOf(id, expectedRevision))

data class StoredSequentialDay(
    val id: String,
    val date: LocalDate,
    val quantity: Int,
    val confirmedStart: Int,
)

suspend fun sequentialDays(sql: SqlQuery, taskId: String): List<StoredSequentialDay> {
    val rows = sql.query(
        "SELECT id, local_date, actual_quantity, seq_confirmed_start_ordinal FROM daily_record " +
            "WHERE task_id = ? AND mode = 'SEQUENTIAL' ORDER BY local_date",
        listOf(taskId),
    )
    return rows.map { row ->
        StoredSequentialDay(
            id = row.str("id"),
            date = row.str("local_date"),
            quantity = row.int("actual_quantity"),
            confirmedStart = row.int("seq_confirmed_start_ordinal"),
        )
    }
}

suspend fun insertSequentialRecord(
    sql: SqlExecutor,
    id: String,
    taskId: String,
    date: LocalDate,
    quantity: Int,
    confirmedStart: Int,
    nowMs: Long,
) {
    sql.run(
        "INSERT INTO daily_record(id, task_id, local_date, mode, actual_quantity, seq_confirmed_start_ordinal, created_at_ms, updated_at_ms) " +
            "VALUES (?, ?, ?, 'SEQUENTIAL', ?, ?, ?, ?)",
        listOf(id, taskId, date, quantity, confirmedStart, nowMs, nowMs),
    )
}

suspend fun updateSequentialRecord(
    sql: SqlExecutor,
    id: String,
    quantity: Int,
    confirmedStart: Int,
    nowMs: Long,
) {
    sql.run(
        "UPDATE daily_record SET actual_quantity = ?, seq_confirmed_start_ordinal = ?, row_revision = row_revision + 1, updated_at_ms = ? " +
            "WHERE id = ?",
        listOf(quantity, confirmedStart, nowMs, id),
    )
}

suspend fun deleteSequentialRecord(sql: SqlExecutor, id: String) {
    sql.run("DELETE FROM daily_record WHERE id = ?", listOf(id))
}

suspend fun subtaskDetails(sql: SqlQuery, recordId: String): List<SubtaskDetail> {
    val rows = sql.query(
        "SELECT subtask_key, title_snapshot, actual_quantity FROM daily_subtask_detail WHERE record_id = ? ORDER BY subtask_key",
        listOf(recordId),
    )
    return rows.map { row ->
        SubtaskDetail(
            key = row.str("subtask_key"),
            title = row.str("title_snapshot"),
            quantity = row.int("actual_quantity"),
        )
    }
}

suspend fun recordDatesBetween(sql: SqlQuery, from: LocalDate, to: LocalDate): List<LocalDate> {
    val rows = sql.query(
        "SELECT DISTINCT local_date FROM daily_record WHERE local_date BETWEEN ? AND ? ORDER BY local_date",
        listOf(from, to),
    )
    return rows.map { it.str("local_date") }
}
