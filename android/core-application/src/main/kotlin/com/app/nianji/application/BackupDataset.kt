package com.app.nianji.application

import com.app.nianji.domain.Dataset
import com.app.nianji.domain.DatasetChapter
import com.app.nianji.domain.DatasetDailyNote
import com.app.nianji.domain.DatasetDetailParent
import com.app.nianji.domain.DatasetEntry
import com.app.nianji.domain.DatasetFreeDay
import com.app.nianji.domain.DatasetFreeItem
import com.app.nianji.domain.DatasetScheduleRow
import com.app.nianji.domain.DatasetScripture
import com.app.nianji.domain.DatasetTask
import com.app.nianji.domain.PauseSpan
import com.app.nianji.domain.RuleViolation
import com.app.nianji.domain.SequentialDay
import com.app.nianji.domain.TaskKind
import com.app.nianji.domain.TaskWindow
import com.app.nianji.domain.checkDataset

suspend fun checkBackupDataset(tx: SqlExecutor) {
    val scriptures = ArrayList<DatasetScripture>()
    for (row in tx.query("SELECT id, chapter_count FROM scripture ORDER BY id")) {
        val scripture = findScripture(tx, row.str("id"))
            ?: throw RuleViolation("BACKUP_INCONSISTENT", "经典不存在")
        scriptures.add(
            DatasetScripture(
                id = scripture.id,
                chapterCount = row.int("chapter_count"),
                chapters = scripture.chapters.map { DatasetChapter(id = it.id, ordinal = it.ordinal) },
            ),
        )
    }

    val tasks = ArrayList<DatasetTask>()
    for (task in allTasks(tx)) {
        val stored = if (task.definition.kind == TaskKind.SEQUENTIAL) sequentialDays(tx, task.id) else emptyList()
        val sequence = stored.map { SequentialDay(date = it.date, quantity = it.quantity, confirmedStart = it.confirmedStart) }
        val window = TaskWindow(task.definition.kind, task.activeFrom, task.archivedFrom)
        val schedules = tx.query(
            "SELECT effective_from, schedule_json FROM task_schedule_version WHERE task_id = ? ORDER BY effective_from",
            listOf(task.id),
        ).map { DatasetScheduleRow(effectiveFrom = it.str("effective_from"), scheduleJson = it.str("schedule_json")) }
        val pauses = tx.query(
            "SELECT start_date, resume_date FROM task_pause WHERE task_id = ? ORDER BY start_date",
            listOf(task.id),
        ).map { PauseSpan(startDate = it.str("start_date"), resumeDate = it.strOrNull("resume_date")) }
        val entries = entriesFrom(tx, task.id, "").map { DatasetEntry(date = it.date, entry = it.entry) }
        tasks.add(
            DatasetTask(
                id = task.id,
                definition = task.definition,
                window = window,
                goals = goalVersions(tx, task.id),
                schedules = schedules,
                pauses = pauses,
                entries = entries,
                sequence = sequence,
            ),
        )
    }

    val parents = tx.query(
        "SELECT d.record_id, r.mode FROM daily_subtask_detail d LEFT JOIN daily_record r ON r.id = d.record_id",
    ).map { DatasetDetailParent(recordId = it.str("record_id"), mode = it.strOrNull("mode") ?: "null") }

    val freeDays = ArrayList<DatasetFreeDay>()
    for (row in tx.query("SELECT id, scripture_id, local_date FROM free_chapter_day ORDER BY id")) {
        val id = row.str("id")
        val items = tx.query(
            "SELECT scripture_id, chapter_id, repeat_count FROM free_chapter_item WHERE free_day_id = ?",
            listOf(id),
        ).map { item ->
            DatasetFreeItem(
                scriptureId = item.str("scripture_id"),
                chapterId = item.str("chapter_id"),
                repeatCount = item.int("repeat_count"),
            )
        }
        freeDays.add(
            DatasetFreeDay(
                id = id,
                scriptureId = row.str("scripture_id"),
                date = row.str("local_date"),
                items = items,
            ),
        )
    }

    val goalOrphans = tx.query("SELECT COUNT(*) AS n FROM task_long_goal_history h LEFT JOIN task t ON t.id = h.task_id WHERE t.id IS NULL")
    if (goalOrphans[0].int("n") > 0) throw RuleViolation("BACKUP_INCONSISTENT", "长期目标历史指向不存在的日课")
    val scheduleOrphans = tx.query("SELECT COUNT(*) AS n FROM task_schedule_version s LEFT JOIN task t ON t.id = s.task_id WHERE t.id IS NULL")
    if (scheduleOrphans[0].int("n") > 0) throw RuleViolation("BACKUP_INCONSISTENT", "重复周期指向不存在的日课")
    val pauseOrphans = tx.query("SELECT COUNT(*) AS n FROM task_pause p LEFT JOIN task t ON t.id = p.task_id WHERE t.id IS NULL")
    if (pauseOrphans[0].int("n") > 0) throw RuleViolation("BACKUP_INCONSISTENT", "暂停记录指向不存在的日课")

    val dailyNotes = tx.query("SELECT local_date, content FROM daily_note ORDER BY local_date")
        .map { DatasetDailyNote(date = it.str("local_date"), content = it.str("content")) }

    checkDataset(
        Dataset(
            scriptures = scriptures,
            tasks = tasks,
            detailParents = parents,
            freeDays = freeDays,
            dailyNotes = dailyNotes,
        ),
    )
}
