package com.app.nianji.application

import com.app.nianji.domain.LocalDate

data class DailyNoteEntry(
    val date: LocalDate,
    val content: String,
)

suspend fun findDailyNote(sql: SqlQuery, date: LocalDate): String? {
    val rows = sql.query("SELECT content FROM daily_note WHERE local_date = ?", listOf(date))
    return if (rows.isEmpty()) null else rows[0].str("content")
}

suspend fun upsertDailyNote(sql: SqlExecutor, date: LocalDate, content: String, nowMs: Long) {
    sql.run(
        "INSERT INTO daily_note(local_date, content, created_at_ms, updated_at_ms) VALUES (?, ?, ?, ?) " +
            "ON CONFLICT(local_date) DO UPDATE SET content = excluded.content, updated_at_ms = excluded.updated_at_ms",
        listOf(date, content, nowMs, nowMs),
    )
}

suspend fun deleteDailyNoteRow(sql: SqlExecutor, date: LocalDate) {
    sql.run("DELETE FROM daily_note WHERE local_date = ?", listOf(date))
}

suspend fun listDailyNotesBetween(sql: SqlQuery, from: LocalDate, to: LocalDate): List<DailyNoteEntry> {
    val rows = sql.query(
        "SELECT local_date, content FROM daily_note WHERE local_date BETWEEN ? AND ? ORDER BY local_date",
        listOf(from, to),
    )
    return rows.map { row -> DailyNoteEntry(date = row.str("local_date"), content = row.str("content")) }
}
