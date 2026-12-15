package com.app.nianji.application

import com.app.nianji.domain.LocalDate

data class StoredFreeItem(
    val chapterId: String,
    val ordinal: Int,
    val repeatCount: Int,
)

data class StoredFreeDay(
    val id: String,
    val revision: Int,
    val items: List<StoredFreeItem>,
)

suspend fun findFreeDay(sql: SqlQuery, scriptureId: String, date: LocalDate): StoredFreeDay? {
    val rows = sql.query(
        "SELECT id, row_revision FROM free_chapter_day WHERE scripture_id = ? AND local_date = ?",
        listOf(scriptureId, date),
    )
    if (rows.isEmpty()) return null
    val id = rows[0].str("id")
    val items = sql.query(
        "SELECT i.chapter_id, c.ordinal, i.repeat_count FROM free_chapter_item i " +
            "JOIN scripture_chapter c ON c.id = i.chapter_id WHERE i.free_day_id = ? ORDER BY c.ordinal",
        listOf(id),
    )
    return StoredFreeDay(
        id = id,
        revision = rows[0].int("row_revision"),
        items = items.map { row ->
            StoredFreeItem(
                chapterId = row.str("chapter_id"),
                ordinal = row.int("ordinal"),
                repeatCount = row.int("repeat_count"),
            )
        },
    )
}

suspend fun insertFreeDay(sql: SqlExecutor, id: String, scriptureId: String, date: LocalDate, nowMs: Long) {
    sql.run(
        "INSERT INTO free_chapter_day(id, scripture_id, local_date, created_at_ms, updated_at_ms) VALUES (?, ?, ?, ?, ?)",
        listOf(id, scriptureId, date, nowMs, nowMs),
    )
}

suspend fun touchFreeDay(sql: SqlExecutor, id: String, expectedRevision: Int, nowMs: Long): Int = sql.update(
    "UPDATE free_chapter_day SET row_revision = row_revision + 1, updated_at_ms = ? WHERE id = ? AND row_revision = ?",
    listOf(nowMs, id, expectedRevision),
)

suspend fun insertFreeItems(sql: SqlExecutor, dayId: String, scriptureId: String, items: List<StoredFreeItem>) {
    for (item in items) {
        sql.run(
            "INSERT INTO free_chapter_item(free_day_id, scripture_id, chapter_id, repeat_count) VALUES (?, ?, ?, ?)",
            listOf(dayId, scriptureId, item.chapterId, item.repeatCount),
        )
    }
}

suspend fun deleteFreeItems(sql: SqlExecutor, dayId: String) {
    sql.run("DELETE FROM free_chapter_item WHERE free_day_id = ?", listOf(dayId))
}

suspend fun deleteFreeDayRow(sql: SqlExecutor, id: String, expectedRevision: Int): Int =
    sql.update("DELETE FROM free_chapter_day WHERE id = ? AND row_revision = ?", listOf(id, expectedRevision))

suspend fun countFreeDays(sql: SqlExecutor, scriptureId: String): Int {
    val rows = sql.query("SELECT COUNT(*) AS n FROM free_chapter_day WHERE scripture_id = ?", listOf(scriptureId))
    return rows[0].int("n")
}

suspend fun deleteScriptureFreeDays(sql: SqlExecutor, scriptureId: String) {
    sql.run("DELETE FROM free_chapter_item WHERE scripture_id = ?", listOf(scriptureId))
    sql.run("DELETE FROM free_chapter_day WHERE scripture_id = ?", listOf(scriptureId))
}

suspend fun freeDayScripturesOn(sql: SqlQuery, date: LocalDate): List<String> {
    val rows = sql.query(
        "SELECT d.scripture_id FROM free_chapter_day d JOIN scripture s ON s.id = d.scripture_id " +
            "WHERE d.local_date = ? ORDER BY s.rowid",
        listOf(date),
    )
    return rows.map { it.str("scripture_id") }
}

suspend fun freeDayDatesBetween(sql: SqlQuery, from: LocalDate, to: LocalDate): List<LocalDate> {
    val rows = sql.query(
        "SELECT DISTINCT local_date FROM free_chapter_day WHERE local_date BETWEEN ? AND ? ORDER BY local_date",
        listOf(from, to),
    )
    return rows.map { it.str("local_date") }
}

data class DatedCount(
    val date: LocalDate,
    val count: Long,
)

suspend fun freeInstancesByDate(sql: SqlQuery): List<DatedCount> {
    val rows = sql.query(
        "SELECT d.local_date, SUM(i.repeat_count) AS instances FROM free_chapter_day d " +
            "JOIN free_chapter_item i ON i.free_day_id = d.id GROUP BY d.local_date ORDER BY d.local_date",
    )
    return rows.map { DatedCount(date = it.str("local_date"), count = it.long("instances")) }
}

suspend fun freeInstancesByDateBetween(sql: SqlQuery, from: LocalDate, to: LocalDate): List<DatedCount> {
    val rows = sql.query(
        "SELECT d.local_date, SUM(i.repeat_count) AS instances FROM free_chapter_day d " +
            "JOIN free_chapter_item i ON i.free_day_id = d.id WHERE d.local_date BETWEEN ? AND ? " +
            "GROUP BY d.local_date ORDER BY d.local_date",
        listOf(from, to),
    )
    return rows.map { DatedCount(date = it.str("local_date"), count = it.long("instances")) }
}

data class ScriptureRangeInstances(
    val scriptureId: String,
    val title: String,
    val segmentUnit: String,
    val instances: Long,
)

suspend fun freeScriptureInstancesBetween(sql: SqlQuery, from: LocalDate, to: LocalDate): List<ScriptureRangeInstances> {
    val rows = sql.query(
        "SELECT s.id AS scripture_id, s.title, s.segment_unit, SUM(i.repeat_count) AS instances " +
            "FROM free_chapter_day d " +
            "JOIN free_chapter_item i ON i.free_day_id = d.id " +
            "JOIN scripture s ON s.id = d.scripture_id " +
            "WHERE d.local_date BETWEEN ? AND ? " +
            "GROUP BY s.id, s.title, s.segment_unit ORDER BY s.rowid",
        listOf(from, to),
    )
    return rows.map { row ->
        ScriptureRangeInstances(
            scriptureId = row.str("scripture_id"),
            title = row.str("title"),
            segmentUnit = row.str("segment_unit"),
            instances = row.long("instances"),
        )
    }
}

data class ChapterCount(
    val scriptureId: String,
    val ordinal: Int,
    val count: Long,
)

suspend fun freeChapterCounts(sql: SqlQuery): List<ChapterCount> {
    val rows = sql.query(
        "SELECT i.scripture_id, c.ordinal, SUM(i.repeat_count) AS repeats FROM free_chapter_item i " +
            "JOIN scripture_chapter c ON c.id = i.chapter_id GROUP BY i.scripture_id, c.ordinal",
    )
    return rows.map { row ->
        ChapterCount(
            scriptureId = row.str("scripture_id"),
            ordinal = row.int("ordinal"),
            count = row.long("repeats"),
        )
    }
}

suspend fun scripturesByLatestFreeDay(sql: SqlExecutor): List<String> {
    val rows = sql.query(
        "SELECT scripture_id, MAX(local_date) AS latest FROM free_chapter_day " +
            "GROUP BY scripture_id ORDER BY latest DESC, scripture_id",
    )
    return rows.map { it.str("scripture_id") }
}
