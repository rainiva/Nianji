package com.app.nianji.application

import com.app.nianji.domain.AnchorConflict
import com.app.nianji.domain.DailyEntry
import com.app.nianji.domain.DayStatus
import com.app.nianji.domain.GoalVersion
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.LunarDay
import com.app.nianji.domain.PauseSpan
import com.app.nianji.domain.RuleViolation
import com.app.nianji.domain.ScheduleSpec
import com.app.nianji.domain.TaskDay
import com.app.nianji.domain.TaskKind
import com.app.nianji.domain.TodaySummary
import com.app.nianji.domain.dayActual
import com.app.nianji.domain.dayStatus
import com.app.nianji.domain.goalOn
import com.app.nianji.domain.isArchivedBy
import com.app.nianji.domain.isEffectiveOn
import com.app.nianji.domain.isPausedOn
import com.app.nianji.domain.isScheduledOn
import com.app.nianji.domain.isValidLocalDate
import com.app.nianji.domain.scheduleOn
import com.app.nianji.domain.todaySummary

enum class RecordMode {
    DIRECT,
    SUBTASK,
    SEQUENTIAL,
}

data class SubtaskLine(
    val key: String,
    val name: String,
    val target: Int,
    val actual: Int?,
)

data class SequenceDayView(
    val quantity: Int,
    val startChapter: Int,
    val chapterTitles: List<String>,
    val booksCompletedOnDay: Long,
)

data class SequenceStateView(
    val chapterCount: Int,
    val baselineBooks: Long,
    val totalBooks: Long,
    val progressChapters: Int,
    val nextChapter: Int,
    val nextChapterTitle: String,
    val conflicts: List<AnchorConflict>,
    val day: SequenceDayView?,
)

data class FixedChapterView(
    val scriptureTitle: String,
    val segmentUnit: String,
    val ordinal: Int,
    val title: String,
)

enum class OffPlanReason {
    SCHEDULE,
    PAUSED,
}

data class DayTask(
    val taskId: String,
    val name: String,
    val kind: TaskKind,
    val unit: String,
    val archived: Boolean,
    val planned: Boolean,
    val offPlanReason: OffPlanReason?,
    val schedule: ScheduleSpec,
    val pause: PauseSpan?,
    val target: Int?,
    val subtasks: List<SubtaskLine>,
    val mode: RecordMode?,
    val actual: Long?,
    val status: DayStatus,
    val version: RowVersion?,
    val scriptureId: String?,
    val fixedChapter: FixedChapterView?,
    val sequence: SequenceStateView?,
)

data class FreeItemLine(
    val chapterId: String,
    val ordinal: Int,
    val title: String,
    val repeatCount: Int,
)

data class FreeDayLine(
    val scriptureId: String,
    val title: String,
    val segmentUnit: String,
    val version: RowVersion,
    val items: List<FreeItemLine>,
    val instances: Long,
)

data class DayView(
    val date: LocalDate,
    val tasks: List<DayTask>,
    val freeDays: List<FreeDayLine>,
    val summary: TodaySummary,
    val note: String?,
)

private fun recordModeOf(entry: DailyEntry): RecordMode = when (entry) {
    is DailyEntry.Direct -> RecordMode.DIRECT
    is DailyEntry.Subtask -> RecordMode.SUBTASK
    is DailyEntry.Sequential -> RecordMode.SEQUENTIAL
}

private fun subtaskLines(goal: GoalVersion?, details: List<SubtaskDetail>): List<SubtaskLine> {
    if (goal == null) return emptyList()
    val saved = details.associateBy { it.key }
    return goal.subtasks.map { plan ->
        val detail = saved[plan.key]
        SubtaskLine(
            key = plan.key,
            name = detail?.title ?: plan.name,
            target = plan.target,
            actual = detail?.quantity,
        )
    }
}

private fun sequenceView(sequence: SequenceSnapshot, date: LocalDate): SequenceStateView {
    val chapters = sequence.scripture.chapters
    val projection = sequence.projection
    val projected = projection.days.firstOrNull { it.date == date }
    val day = projected?.let {
        SequenceDayView(
            quantity = it.quantity,
            startChapter = it.startChapter,
            chapterTitles = it.chapterPreview.map { ordinal -> chapters[ordinal - 1].title },
            booksCompletedOnDay = it.booksCompletedOnDay,
        )
    }
    return SequenceStateView(
        chapterCount = chapters.size,
        baselineBooks = sequence.history.baseline.completedBooks,
        totalBooks = projection.totalBooks,
        progressChapters = projection.progressChapters,
        nextChapter = projection.nextChapter,
        nextChapterTitle = chapters[projection.nextChapter - 1].title,
        conflicts = sequence.conflicts,
        day = day,
    )
}

private suspend fun buildDayTask(
    sql: SqlQuery,
    task: TaskRecord,
    date: LocalDate,
    today: LocalDate,
    lunarOf: (LocalDate) -> LunarDay,
): DayTask {
    val goal = goalOn(goalVersions(sql, task.id), date)
    val target = goal?.dailyTarget
    val schedule = scheduleOn(scheduleVersions(sql, task.id), date)
    val pauses = taskPauses(sql, task.id).map { PauseSpan(it.startDate, it.resumeDate) }
    val activePause = pauses.firstOrNull {
        val resume = it.resumeDate
        it.startDate <= date && (resume == null || date < resume)
    }
    val paused = activePause != null || isPausedOn(pauses, date)
    val scheduled = isScheduledOn(schedule, date, lunarOf)
    val planned = !paused && scheduled
    val offPlanReason = when {
        paused -> OffPlanReason.PAUSED
        !scheduled -> OffPlanReason.SCHEDULE
        else -> null
    }
    val record = findRecord(sql, task.id, date)
    val actual = record?.let { dayActual(it.entry) }
    val details = if (record != null && record.entry is DailyEntry.Subtask) subtaskDetails(sql, record.id) else emptyList()
    val sequential = task.definition.kind == TaskKind.SEQUENTIAL
    var unit = task.definition.unit ?: ""
    var sequence: SequenceStateView? = null
    if (sequential) {
        val snapshot = readSequence(sql, task)
        unit = snapshot.scripture.segmentUnit
        sequence = sequenceView(snapshot, date)
    }
    var fixedChapter: FixedChapterView? = null
    val fixedId = task.definition.fixedChapterId
    if (fixedId != null) {
        val scripture = requireScripture(sql, requireNotNull(task.definition.scriptureId))
        val chapter = scripture.chapters.first { it.id == fixedId }
        fixedChapter = FixedChapterView(
            scriptureTitle = scripture.title,
            segmentUnit = scripture.segmentUnit,
            ordinal = chapter.ordinal,
            title = chapter.title,
        )
    }
    val version = if (record != null && !sequential) RowVersion(record.id, record.revision) else null
    return DayTask(
        taskId = task.id,
        name = task.definition.name,
        kind = task.definition.kind,
        unit = unit,
        archived = isArchivedBy(windowOf(task), today),
        planned = planned,
        offPlanReason = offPlanReason,
        schedule = schedule,
        pause = activePause,
        target = target,
        subtasks = subtaskLines(goal, details),
        mode = record?.let { recordModeOf(it.entry) },
        actual = actual,
        status = dayStatus(actual, target),
        version = version,
        scriptureId = task.definition.scriptureId,
        fixedChapter = fixedChapter,
        sequence = sequence,
    )
}

private suspend fun buildFreeDayLines(sql: SqlQuery, date: LocalDate): List<FreeDayLine> {
    val lines = ArrayList<FreeDayLine>()
    for (scriptureId in freeDayScripturesOn(sql, date)) {
        val scripture = requireScripture(sql, scriptureId)
        val day = requireNotNull(findFreeDay(sql, scriptureId, date))
        var instances = 0L
        val items = day.items.map { item ->
            instances += item.repeatCount.toLong()
            FreeItemLine(
                chapterId = item.chapterId,
                ordinal = item.ordinal,
                title = scripture.chapters[item.ordinal - 1].title,
                repeatCount = item.repeatCount,
            )
        }
        lines.add(
            FreeDayLine(
                scriptureId = scriptureId,
                title = scripture.title,
                segmentUnit = scripture.segmentUnit,
                version = RowVersion(day.id, day.revision),
                items = items,
                instances = instances,
            ),
        )
    }
    return lines
}

class DayQueryService(
    private val db: SqlReadDatabase,
    private val settings: TodayPort,
    private val lunar: LunarPort,
) {
    suspend fun dayView(date: LocalDate): DayView {
        if (!isValidLocalDate(date)) throw RuleViolation("INVALID_DATE", "Invalid date: $date")
        val today = settings.today()
        var cachedLunar: LunarDay? = null
        val lunarOf: (LocalDate) -> LunarDay = { d ->
            if (d == date) {
                cachedLunar ?: lunar.lunarOf(d).also { cachedLunar = it }
            } else {
                lunar.lunarOf(d)
            }
        }
        return db.read { tx ->
            val tasks = ArrayList<DayTask>()
            for (task in allTasks(tx)) {
                if (isEffectiveOn(windowOf(task), date)) {
                    tasks.add(buildDayTask(tx, task, date, today, lunarOf))
                }
            }
            val summary = todaySummary(tasks.map { TaskDay(target = it.target, actual = it.actual, planned = it.planned) })
            DayView(
                date = date,
                tasks = tasks,
                freeDays = buildFreeDayLines(tx, date),
                summary = summary,
                note = findDailyNote(tx, date),
            )
        }
    }

    suspend fun recordedDates(from: LocalDate, to: LocalDate): List<LocalDate> {
        if (!isValidLocalDate(from) || !isValidLocalDate(to)) {
            throw RuleViolation("INVALID_DATE", "Invalid date range: $from..$to")
        }
        if (from > to) throw RuleViolation("INVALID_RANGE", "The range must not end before it starts")
        return db.read { tx ->
            val dates = HashSet<LocalDate>()
            dates.addAll(recordDatesBetween(tx, from, to))
            dates.addAll(freeDayDatesBetween(tx, from, to))
            dates.sorted()
        }
    }
}
