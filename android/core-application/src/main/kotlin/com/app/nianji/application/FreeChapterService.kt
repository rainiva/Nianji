package com.app.nianji.application

import com.app.nianji.domain.FreeItem
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.RuleViolation
import com.app.nianji.domain.checkNotFutureDate
import com.app.nianji.domain.normalizeFreeDay
import com.app.nianji.domain.sameFreeItems

data class FreeDayTarget(
    val scriptureId: String,
    val date: LocalDate,
    val expected: RowVersion?,
)

data class FreeItemInput(
    val chapterId: String,
    val repeatCount: Int,
)

data class FreeDayView(
    val version: RowVersion,
    val items: List<FreeItemInput>,
)

private fun asFreeItems(items: List<StoredFreeItem>): List<FreeItem> =
    items.map { FreeItem(chapterOrdinal = it.ordinal, repeatCount = it.repeatCount) }

private suspend fun removeFreeDay(sql: SqlExecutor, existing: StoredFreeDay, expected: RowVersion?) {
    val version = readThisRow(expected, existing.id)
    deleteFreeItems(sql, existing.id)
    if (deleteFreeDayRow(sql, existing.id, version.revision) == 0) throw staleRecord()
}

class FreeChapterService(
    private val db: SqlDatabase,
    private val ids: IdGenerator,
    private val clock: Clock,
    private val settings: SettingsService,
) {
    suspend fun scripturesByRecentUse(): List<String> =
        db.transaction { tx -> scripturesByLatestFreeDay(tx) }

    suspend fun getFreeChapterDay(scriptureId: String, date: LocalDate): FreeDayView? {
        val day = findFreeDay(db, scriptureId, date) ?: return null
        return FreeDayView(
            version = RowVersion(day.id, day.revision),
            items = day.items.map { FreeItemInput(chapterId = it.chapterId, repeatCount = it.repeatCount) },
        )
    }

    suspend fun replaceFreeChapterDay(target: FreeDayTarget, items: List<FreeItemInput>) {
        val today = settings.today()
        val nowMs = clock.epochMs()
        db.transaction { tx ->
            val scripture = requireScripture(tx, target.scriptureId)
            val chapters = HashMap<String, ChapterRecord>(scripture.chapters.size)
            for (chapter in scripture.chapters) chapters[chapter.id] = chapter
            val requested = items.map { item ->
                val chapter = chapters[item.chapterId]
                    ?: throw RuleViolation("UNKNOWN_CHAPTER", "Chapter ${item.chapterId} does not belong to this scripture")
                FreeItem(chapterOrdinal = chapter.ordinal, repeatCount = item.repeatCount)
            }
            val normalized = normalizeFreeDay(scripture.chapters.size, requested)
            val existing = findFreeDay(tx, target.scriptureId, target.date)
            if (existing == null) checkNotFutureDate(target.date, today)
            if (normalized == null) {
                if (existing != null) removeFreeDay(tx, existing, target.expected)
                return@transaction
            }
            val stored = normalized.map { item ->
                StoredFreeItem(
                    chapterId = scripture.chapters[item.chapterOrdinal - 1].id,
                    ordinal = item.chapterOrdinal,
                    repeatCount = item.repeatCount,
                )
            }
            if (existing == null) {
                if (target.expected != null) throw staleRecord()
                val id = ids.next()
                insertFreeDay(tx, id, target.scriptureId, target.date, nowMs)
                insertFreeItems(tx, id, target.scriptureId, stored)
                return@transaction
            }
            if (sameFreeItems(asFreeItems(existing.items), normalized)) return@transaction
            val version = readThisRow(target.expected, existing.id)
            if (touchFreeDay(tx, existing.id, version.revision, nowMs) == 0) throw staleRecord()
            deleteFreeItems(tx, existing.id)
            insertFreeItems(tx, existing.id, target.scriptureId, stored)
        }
    }

    suspend fun deleteFreeChapterDay(target: FreeDayTarget) {
        db.transaction { tx ->
            val existing = findFreeDay(tx, target.scriptureId, target.date)
            if (existing != null) removeFreeDay(tx, existing, target.expected)
        }
    }
}
