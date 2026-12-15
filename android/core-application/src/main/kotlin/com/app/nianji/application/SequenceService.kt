package com.app.nianji.application

import com.app.nianji.domain.AnchorConflict
import com.app.nianji.domain.Baseline
import com.app.nianji.domain.DailyEntry
import com.app.nianji.domain.HistoryImpact
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.RuleViolation
import com.app.nianji.domain.SequentialDay
import com.app.nianji.domain.SequentialHistory
import com.app.nianji.domain.SequentialProjection
import com.app.nianji.domain.TaskKind
import com.app.nianji.domain.checkRecordDate
import com.app.nianji.domain.checkSequentialBaseline
import com.app.nianji.domain.compareHistory
import com.app.nianji.domain.findAnchorConflicts
import com.app.nianji.domain.isValidLocalDate
import com.app.nianji.domain.normalizeEntry
import com.app.nianji.domain.projectSequential

data class SequenceEdit(
    val taskId: String,
    val date: LocalDate?,
    val quantity: Int,
    val baseline: Baseline?,
)

data class SequencePreview(
    val edit: SequenceEdit,
    val recordRevision: Int,
    val impact: HistoryImpact,
)

data class SequenceSnapshot(
    val scripture: ScriptureRecord,
    val stored: List<StoredSequentialDay>,
    val history: SequentialHistory,
    val projection: SequentialProjection,
    val conflicts: List<AnchorConflict>,
)

suspend fun readSequence(sql: SqlQuery, task: TaskRecord): SequenceSnapshot {
    val scripture = requireScripture(sql, requireNotNull(task.definition.scriptureId))
    val stored = sequentialDays(sql, task.id)
    val baseline = Baseline(
        completedBooks = task.definition.baselineBooks,
        progressChapters = task.definition.baselineProgress,
    )
    val days = stored.map { day ->
        SequentialDay(date = day.date, quantity = day.quantity, confirmedStart = day.confirmedStart)
    }
    val projection = projectSequential(scripture.chapters.size, baseline, days)
    return SequenceSnapshot(
        scripture = scripture,
        stored = stored,
        history = SequentialHistory(baseline = baseline, days = days),
        projection = projection,
        conflicts = findAnchorConflicts(projection, days),
    )
}

private data class CurrentSequence(
    val task: TaskRecord,
    val chapterCount: Int,
    val stored: List<StoredSequentialDay>,
    val history: SequentialHistory,
)

private data class SequenceDraft(
    val candidate: SequentialHistory,
    val editedDate: LocalDate?,
    val unchanged: Boolean,
)

private suspend fun requireSequentialTask(sql: SqlExecutor, taskId: String): TaskRecord {
    val task = requireTask(sql, taskId)
    if (task.definition.kind != TaskKind.SEQUENTIAL) {
        throw RuleViolation("NOT_SEQUENTIAL", "Only sequential tasks are recorded through the sequence preview")
    }
    return task
}

private suspend fun loadCurrent(sql: SqlExecutor, taskId: String): CurrentSequence {
    val task = requireSequentialTask(sql, taskId)
    val sequence = readSequence(sql, task)
    if (sequence.conflicts.isNotEmpty()) {
        throw RuleViolation(
            "ANCHOR_CONFLICT",
            "Saved chapter starts no longer match the sequence; check the records or restore a backup",
        )
    }
    return CurrentSequence(
        task = task,
        chapterCount = sequence.scripture.chapters.size,
        stored = sequence.stored,
        history = sequence.history,
    )
}

private fun dayDraft(current: CurrentSequence, date: LocalDate, quantity: Int, today: LocalDate): SequenceDraft {
    if (!isValidLocalDate(date)) throw RuleViolation("INVALID_DATE", "Invalid date: $date")
    val existing = current.stored.firstOrNull { it.date == date }
    if (existing == null && quantity != 0) checkRecordDate(windowOf(current.task), date, today)
    val days = current.history.days.filter { it.date != date }.toMutableList()
    if (quantity != 0) {
        normalizeEntry(windowOf(current.task), null, DailyEntry.Sequential(quantity))
        days.add(SequentialDay(date = date, quantity = quantity))
    }
    val candidate = SequentialHistory(baseline = current.history.baseline, days = days)
    val unchanged = if (quantity == 0) existing == null else existing != null && existing.quantity == quantity
    return SequenceDraft(candidate = candidate, editedDate = date, unchanged = unchanged)
}

private fun baselineDraft(current: CurrentSequence, baseline: Baseline): SequenceDraft {
    checkSequentialBaseline(baseline, current.chapterCount)
    val old = current.history.baseline
    val candidate = SequentialHistory(baseline = baseline, days = current.history.days)
    val unchanged = old.completedBooks == baseline.completedBooks && old.progressChapters == baseline.progressChapters
    return SequenceDraft(candidate = candidate, editedDate = null, unchanged = unchanged)
}

private fun draftOf(current: CurrentSequence, edit: SequenceEdit, today: LocalDate): SequenceDraft =
    if (edit.baseline != null) baselineDraft(current, edit.baseline)
    else dayDraft(current, requireNotNull(edit.date), edit.quantity, today)

class SequenceService(
    private val db: SqlDatabase,
    private val ids: IdGenerator,
    private val clock: Clock,
    private val settings: SettingsService,
) {
    suspend fun previewDay(taskId: String, date: LocalDate, quantity: Int): SequencePreview =
        preview(SequenceEdit(taskId = taskId, date = date, quantity = quantity, baseline = null))

    suspend fun previewBaseline(taskId: String, baseline: Baseline): SequencePreview =
        preview(SequenceEdit(taskId = taskId, date = null, quantity = 0, baseline = baseline.copy()))

    suspend fun confirmEdit(preview: SequencePreview, reaffirmed: Boolean) {
        val today = settings.today()
        val nowMs = clock.epochMs()
        val taskId = preview.edit.taskId
        db.transaction { tx ->
            val current = loadCurrent(tx, taskId)
            val draft = draftOf(current, preview.edit, today)
            if (draft.unchanged) return@transaction
            if (bumpRecordRevision(tx, taskId, preview.recordRevision) == 0) {
                throw RuleViolation("STALE_PREVIEW", "The sequence changed after the preview; preview again")
            }
            val impact = compareHistory(current.chapterCount, current.history, draft.candidate, draft.editedDate)
            if (impact.requiresReaffirmation && !reaffirmed) {
                throw RuleViolation("REAFFIRMATION_REQUIRED", "Later days would start from other chapters; the user must confirm first")
            }
            if (draft.editedDate == null) {
                setSequentialBaseline(tx, taskId, draft.candidate.baseline, nowMs)
            }
            writeDays(tx, current, impact, nowMs)
        }
    }

    private suspend fun preview(edit: SequenceEdit): SequencePreview {
        val today = settings.today()
        return db.transaction { tx ->
            val current = loadCurrent(tx, edit.taskId)
            val draft = draftOf(current, edit, today)
            SequencePreview(
                edit = edit,
                recordRevision = recordRevision(tx, edit.taskId),
                impact = compareHistory(current.chapterCount, current.history, draft.candidate, draft.editedDate),
            )
        }
    }

    private suspend fun writeDays(
        tx: SqlExecutor,
        current: CurrentSequence,
        impact: HistoryImpact,
        nowMs: Long,
    ) {
        val kept = impact.after.days.mapTo(HashSet()) { it.date }
        val stored = HashMap<String, StoredSequentialDay>(current.stored.size)
        for (day in current.stored) {
            stored[day.date] = day
            if (!kept.contains(day.date)) deleteSequentialRecord(tx, day.id)
        }
        for (day in impact.after.days) {
            val old = stored[day.date]
            if (old == null) {
                insertSequentialRecord(tx, ids.next(), current.task.id, day.date, day.quantity, day.startChapter, nowMs)
            } else if (old.quantity != day.quantity || old.confirmedStart != day.startChapter) {
                updateSequentialRecord(tx, old.id, day.quantity, day.startChapter, nowMs)
            }
        }
    }
}
