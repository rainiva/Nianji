package com.app.nianji.application

import com.app.nianji.domain.RuleViolation
import com.app.nianji.domain.ScriptureSpec
import com.app.nianji.domain.checkStructureChange
import com.app.nianji.domain.structureChanged
import com.app.nianji.domain.validateScriptureSpec

data class ScriptureView(
    val scripture: ScriptureRecord,
    val locked: Boolean,
)

data class ScriptureUsage(
    val tasks: List<TaskUse>,
    val freeDays: Int,
)

suspend fun requireScripture(sql: SqlQuery, id: String): ScriptureRecord =
    findScripture(sql, id) ?: throw RuleViolation("SCRIPTURE_NOT_FOUND", "Scripture $id does not exist")

suspend fun createScriptureIn(
    tx: SqlExecutor,
    ids: IdGenerator,
    spec: ScriptureSpec,
    nowMs: Long,
): ScriptureRecord {
    val valid = validateScriptureSpec(spec)
    val id = ids.next()
    insertScripture(tx, id, valid, nowMs)
    val chapters = ArrayList<ChapterRecord>(valid.chapterTitles.size)
    for (index in valid.chapterTitles.indices) {
        val chapter = ChapterRecord(id = ids.next(), ordinal = index + 1, title = valid.chapterTitles[index])
        insertChapter(tx, chapter.id, id, chapter.ordinal, chapter.title)
        chapters.add(chapter)
    }
    return ScriptureRecord(
        id = id,
        title = valid.title,
        segmentUnit = valid.segmentUnit,
        structureVersion = 1,
        chapters = chapters,
    )
}

class ScriptureService(
    private val db: SqlDatabase,
    private val ids: IdGenerator,
    private val clock: Clock,
) {
    suspend fun createScripture(spec: ScriptureSpec): String {
        val nowMs = clock.epochMs()
        return db.transaction { tx -> createScriptureIn(tx, ids, spec, nowMs).id }
    }

    suspend fun updateScripture(id: String, spec: ScriptureSpec) {
        db.transaction { tx ->
            val current = requireScripture(tx, id)
            val next = validateScriptureSpec(spec)
            val before = specOf(current)
            checkStructureChange(before, next, isScriptureReferenced(tx, id))
            val version = current.structureVersion + if (structureChanged(before, next)) 1 else 0
            updateScriptureRow(tx, id, next, version)
            for (chapter in current.chapters) {
                if (chapter.ordinal > next.chapterTitles.size) {
                    deleteChapter(tx, chapter.id)
                } else if (chapter.title != next.chapterTitles[chapter.ordinal - 1]) {
                    renameChapter(tx, chapter.id, next.chapterTitles[chapter.ordinal - 1])
                }
            }
            for (ordinal in (current.chapters.size + 1)..next.chapterTitles.size) {
                insertChapter(tx, ids.next(), id, ordinal, next.chapterTitles[ordinal - 1])
            }
        }
    }

    suspend fun deleteScripture(id: String) {
        db.transaction { tx ->
            requireScripture(tx, id)
            if (scriptureTaskUses(tx, id).isNotEmpty()) {
                throw RuleViolation("SCRIPTURE_REFERENCED", "A scripture used by a task cannot be deleted")
            }
            deleteScriptureFreeDays(tx, id)
            deleteScriptureRows(tx, id)
        }
    }

    suspend fun getUsage(id: String): ScriptureUsage {
        requireScripture(db, id)
        return ScriptureUsage(tasks = scriptureTaskUses(db, id), freeDays = countFreeDays(db, id))
    }

    suspend fun getScripture(id: String): ScriptureView {
        val scripture = requireScripture(db, id)
        return ScriptureView(scripture = scripture, locked = isScriptureReferenced(db, id))
    }

    suspend fun listScriptures(): List<ScriptureView> =
        listScriptureIds(db).map { getScripture(it) }
}
