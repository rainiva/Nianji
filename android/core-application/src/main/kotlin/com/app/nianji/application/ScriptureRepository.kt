package com.app.nianji.application

import com.app.nianji.domain.ScriptureSpec
import com.app.nianji.domain.TaskKind
import com.app.nianji.domain.TaskWindow

data class ChapterRecord(
    val id: String,
    val ordinal: Int,
    val title: String,
)

data class ScriptureRecord(
    val id: String,
    val title: String,
    val segmentUnit: String,
    val structureVersion: Int,
    val chapters: List<ChapterRecord>,
)

fun specOf(scripture: ScriptureRecord): ScriptureSpec = ScriptureSpec(
    title = scripture.title,
    segmentUnit = scripture.segmentUnit,
    chapterTitles = scripture.chapters.map { it.title },
)

private fun toChapter(row: SqlRow): ChapterRecord = ChapterRecord(
    id = row.str("id"),
    ordinal = row.int("ordinal"),
    title = row.str("title"),
)

suspend fun findScripture(sql: SqlQuery, id: String): ScriptureRecord? {
    val rows = sql.query(
        "SELECT id, title, segment_unit, structure_version FROM scripture WHERE id = ?",
        listOf(id),
    )
    if (rows.isEmpty()) return null
    val chapters = sql.query(
        "SELECT id, ordinal, title FROM scripture_chapter WHERE scripture_id = ? ORDER BY ordinal",
        listOf(id),
    )
    return ScriptureRecord(
        id = rows[0].str("id"),
        title = rows[0].str("title"),
        segmentUnit = rows[0].str("segment_unit"),
        structureVersion = rows[0].int("structure_version"),
        chapters = chapters.map(::toChapter),
    )
}

suspend fun listScriptureIds(sql: SqlQuery): List<String> =
    sql.query("SELECT id FROM scripture ORDER BY rowid").map { it.str("id") }

suspend fun isScriptureReferenced(sql: SqlExecutor, id: String): Boolean {
    val rows = sql.query(
        "SELECT EXISTS (SELECT 1 FROM task WHERE scripture_id = ?) OR EXISTS (SELECT 1 FROM free_chapter_day WHERE scripture_id = ?) AS referenced",
        listOf(id, id),
    )
    return rows[0].int("referenced") == 1
}

data class TaskUse(
    val name: String,
    val window: TaskWindow,
)

suspend fun scriptureTaskUses(sql: SqlExecutor, scriptureId: String): List<TaskUse> {
    val rows = sql.query(
        "SELECT name, kind, active_from, archived_from FROM task WHERE scripture_id = ? ORDER BY sort_order, rowid",
        listOf(scriptureId),
    )
    return rows.map { row ->
        TaskUse(
            name = row.str("name"),
            window = TaskWindow(
                kind = TaskKind.valueOf(row.str("kind")),
                activeFrom = row.str("active_from"),
                archivedFrom = row.strOrNull("archived_from"),
            ),
        )
    }
}

suspend fun insertScripture(sql: SqlExecutor, id: String, spec: ScriptureSpec, nowMs: Long) {
    sql.run(
        "INSERT INTO scripture(id, title, segment_unit, chapter_count, created_at_ms) VALUES (?, ?, ?, ?, ?)",
        listOf(id, spec.title, spec.segmentUnit, spec.chapterTitles.size, nowMs),
    )
}

suspend fun updateScriptureRow(sql: SqlExecutor, id: String, spec: ScriptureSpec, structureVersion: Int) {
    sql.run(
        "UPDATE scripture SET title = ?, segment_unit = ?, chapter_count = ?, structure_version = ? WHERE id = ?",
        listOf(spec.title, spec.segmentUnit, spec.chapterTitles.size, structureVersion, id),
    )
}

suspend fun insertChapter(sql: SqlExecutor, id: String, scriptureId: String, ordinal: Int, title: String) {
    sql.run(
        "INSERT INTO scripture_chapter(id, scripture_id, ordinal, title) VALUES (?, ?, ?, ?)",
        listOf(id, scriptureId, ordinal, title),
    )
}

suspend fun renameChapter(sql: SqlExecutor, id: String, title: String) {
    sql.run("UPDATE scripture_chapter SET title = ? WHERE id = ?", listOf(title, id))
}

suspend fun deleteChapter(sql: SqlExecutor, id: String) {
    sql.run("DELETE FROM scripture_chapter WHERE id = ?", listOf(id))
}

suspend fun deleteScriptureRows(sql: SqlExecutor, id: String) {
    sql.run("DELETE FROM scripture_chapter WHERE scripture_id = ?", listOf(id))
    sql.run("DELETE FROM scripture WHERE id = ?", listOf(id))
}
