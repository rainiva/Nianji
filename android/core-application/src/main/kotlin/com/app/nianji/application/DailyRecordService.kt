package com.app.nianji.application

import com.app.nianji.domain.DailyEntry
import com.app.nianji.domain.GoalVersion
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.RuleViolation
import com.app.nianji.domain.SubtaskEntryValue
import com.app.nianji.domain.TaskKind
import com.app.nianji.domain.checkRecordDate
import com.app.nianji.domain.goalOn
import com.app.nianji.domain.normalizeEntry
import com.app.nianji.domain.sameEntry

data class RecordTarget(
    val taskId: String,
    val date: LocalDate,
    val expected: RowVersion?,
)

data class SubtaskValue(
    val key: String,
    val quantity: Int,
)

data class DailyRecordView(
    val version: RowVersion,
    val entry: DailyEntry,
)

private suspend fun requireCountTask(sql: SqlExecutor, taskId: String): TaskRecord {
    val task = requireTask(sql, taskId)
    if (task.definition.kind == TaskKind.SEQUENTIAL) {
        throw RuleViolation("SEQUENTIAL_NEEDS_PREVIEW", "Sequential records change later days and must go through the sequence preview")
    }
    return task
}

private fun detailsOf(entry: DailyEntry, goal: GoalVersion?): List<SubtaskDetail> {
    if (entry !is DailyEntry.Subtask || goal == null) return emptyList()
    val names = HashMap<String, String>(goal.subtasks.size)
    for (subtask in goal.subtasks) names[subtask.key] = subtask.name
    return entry.values.map { value ->
        SubtaskDetail(key = value.key, title = requireNotNull(names[value.key]), quantity = value.quantity)
    }
}

private suspend fun removeRecord(sql: SqlExecutor, existing: StoredRecord, expected: RowVersion?) {
    val version = readThisRow(expected, existing.id)
    deleteSubtaskDetails(sql, existing.id)
    if (deleteRecordRow(sql, existing.id, version.revision) == 0) throw staleRecord()
}

class DailyRecordService(
    private val db: SqlDatabase,
    private val ids: IdGenerator,
    private val clock: Clock,
    private val settings: SettingsService,
) {
    suspend fun getDailyRecord(taskId: String, date: LocalDate): DailyRecordView? {
        val record = findRecord(db, taskId, date) ?: return null
        return DailyRecordView(version = RowVersion(record.id, record.revision), entry = record.entry)
    }

    suspend fun setDailyQuantity(target: RecordTarget, quantity: Int): RowVersion? =
        save(target, DailyEntry.Direct(quantity))

    suspend fun replaceDailySubtasks(target: RecordTarget, values: List<SubtaskValue>): RowVersion? =
        save(target, DailyEntry.Subtask(values.map { SubtaskEntryValue(it.key, it.quantity) }))

    suspend fun deleteDailyRecord(target: RecordTarget) {
        db.transaction { tx ->
            requireCountTask(tx, target.taskId)
            val existing = findRecord(tx, target.taskId, target.date)
            if (existing != null) removeRecord(tx, existing, target.expected)
        }
    }

    private suspend fun save(target: RecordTarget, requested: DailyEntry): RowVersion? {
        val today = settings.today()
        val nowMs = clock.epochMs()
        return db.transaction { tx ->
            val task = requireCountTask(tx, target.taskId)
            val existing = findRecord(tx, task.id, target.date)
            if (existing == null) checkRecordDate(windowOf(task), target.date, today)
            val goal = goalOn(goalVersions(tx, task.id), target.date)
            val entry = normalizeEntry(windowOf(task), goal, requested)
            if (entry == null) {
                if (existing != null) removeRecord(tx, existing, target.expected)
                return@transaction null
            }
            if (existing == null) {
                if (target.expected != null) throw staleRecord()
                val id = ids.next()
                insertCountRecord(tx, id, task.id, target.date, entry, nowMs)
                insertSubtaskDetails(tx, id, detailsOf(entry, goal))
                return@transaction RowVersion(id = id, revision = 1)
            }
            if (sameEntry(existing.entry, entry)) return@transaction null
            val version = readThisRow(target.expected, existing.id)
            if (updateCountRecord(tx, existing.id, entry, version.revision, nowMs) == 0) throw staleRecord()
            deleteSubtaskDetails(tx, existing.id)
            insertSubtaskDetails(tx, existing.id, detailsOf(entry, goal))
            null
        }
    }
}
