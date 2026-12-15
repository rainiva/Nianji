package com.app.nianji.application

import com.app.nianji.domain.BookCompletion
import com.app.nianji.domain.GoalVersion
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.LunarDay
import com.app.nianji.domain.PauseSpan
import com.app.nianji.domain.PracticeDay
import com.app.nianji.domain.ReplacedGoal
import com.app.nianji.domain.ScheduleVersion
import com.app.nianji.domain.TaskDay
import com.app.nianji.domain.TaskKind
import com.app.nianji.domain.YearAmount
import com.app.nianji.domain.bookCompletions
import com.app.nianji.domain.chapterVisitCounts
import com.app.nianji.domain.countTotal
import com.app.nianji.domain.dayActual
import com.app.nianji.domain.goalOn
import com.app.nianji.domain.isArchivedBy
import com.app.nianji.domain.isEffectiveOn
import com.app.nianji.domain.isPausedOn
import com.app.nianji.domain.isScheduledOn
import com.app.nianji.domain.practiceDayStats
import com.app.nianji.domain.scheduleOn

data class SequenceStats(
    val chapterCount: Int,
    val newBooks: Long,
    val progressChapters: Int,
    val nextChapter: Int,
    val nextChapterTitle: String,
    val completions: List<BookCompletion>,
)

data class FixedChapterStats(
    val scriptureTitle: String,
    val ordinal: Int,
    val unit: String,
)

data class TaskStats(
    val taskId: String,
    val name: String,
    val kind: TaskKind,
    val unit: String,
    val archived: Boolean,
    val archivedFrom: LocalDate?,
    val scriptureId: String?,
    val baseline: Long,
    val total: Long,
    val longGoal: Long?,
    val sequence: SequenceStats?,
    val fixedChapter: FixedChapterStats? = null,
    val recordedDays: Int,
    val recordedDaysThisYear: Int,
    val startAmount: Long,
    val yearAmounts: List<YearAmount>,
    val monthAmount: Long,
    val replacedGoals: List<ReplacedGoal>,
)

data class ChapterSources(
    val ordinal: Int,
    val title: String,
    val sequential: Long,
    val fixed: Long,
    val free: Long,
    val total: Long,
)

data class ScriptureStats(
    val scriptureId: String,
    val title: String,
    val segmentUnit: String,
    val freeInstances: Long,
    val chapters: List<ChapterSources>,
)

data class StatsView(
    val year: Int,
    val recordedDays: Int,
    val reachedDays: Int,
    val tasks: List<TaskStats>,
    val scriptures: List<ScriptureStats>,
)

private data class LoadedTask(
    val task: TaskRecord,
    val versions: List<GoalVersion>,
    val schedules: List<ScheduleVersion>,
    val pauses: List<PauseSpan>,
    val actuals: Map<LocalDate, Long>,
)

private class SourceCounts(
    val scripture: ScriptureRecord,
    val sequential: LongArray,
    val fixed: LongArray,
    val free: LongArray,
)

private suspend fun loadTask(sql: SqlQuery, task: TaskRecord): LoadedTask {
    val actuals = LinkedHashMap<LocalDate, Long>()
    for (dated in entriesFrom(sql, task.id, task.activeFrom)) {
        actuals[dated.date] = dayActual(dated.entry)
    }
    val pauses = taskPauses(sql, task.id).map { PauseSpan(it.startDate, it.resumeDate) }
    return LoadedTask(
        task = task,
        versions = goalVersions(sql, task.id),
        schedules = scheduleVersions(sql, task.id),
        pauses = pauses,
        actuals = actuals,
    )
}

private fun buildPracticeDays(
    loaded: List<LoadedTask>,
    freeByDate: Map<LocalDate, Long>,
    lunar: LunarPort,
): List<PracticeDay> {
    val lunarCache = HashMap<LocalDate, LunarDay>()
    val lunarOf: (LocalDate) -> LunarDay = { date -> lunarCache.getOrPut(date) { lunar.lunarOf(date) } }
    val dates = LinkedHashSet<LocalDate>()
    for (item in loaded) dates.addAll(item.actuals.keys)
    dates.addAll(freeByDate.keys)
    return dates.map { date ->
        val tasks = ArrayList<TaskDay>()
        for (item in loaded) {
            if (!isEffectiveOn(windowOf(item.task), date)) continue
            val goal = goalOn(item.versions, date)
            val planned = !isPausedOn(item.pauses, date) &&
                isScheduledOn(scheduleOn(item.schedules, date), date, lunarOf)
            tasks.add(TaskDay(target = goal?.dailyTarget, actual = item.actuals[date], planned = planned))
        }
        PracticeDay(date = date, tasks = tasks, freeChapterInstances = freeByDate[date] ?: 0L)
    }
}

private fun recordedDaysIn(item: LoadedTask, year: Int): Int =
    item.actuals.keys.count { it.substring(0, 4).toInt() == year }

private fun amountInMonth(item: LoadedTask, month: String): Long {
    var sum = 0L
    for ((date, actual) in item.actuals) {
        if (date.substring(0, 7) == month) sum += actual
    }
    return sum
}

private fun yearAmountsOf(item: LoadedTask): List<YearAmount> {
    val byYear = HashMap<Int, Long>()
    for ((date, actual) in item.actuals) {
        val year = date.substring(0, 4).toInt()
        byYear[year] = (byYear[year] ?: 0L) + actual
    }
    return byYear.entries.sortedBy { it.key }.map { YearAmount(year = it.key, amount = it.value) }
}

private fun replacedGoalsOf(history: List<ReplacedLongGoal>, totalThrough: (LocalDate) -> Long): List<ReplacedGoal> =
    history.map { ReplacedGoal(goal = it.goal, totalOnReplacedDay = totalThrough(it.replacedOn)) }

private suspend fun buildTaskStats(
    sql: SqlQuery,
    item: LoadedTask,
    sources: Map<String, SourceCounts>,
    today: LocalDate,
): TaskStats {
    val task = item.task
    val definition = task.definition
    val archived = isArchivedBy(windowOf(task), today)
    val todayYear = today.substring(0, 4).toInt()
    val todayMonth = today.substring(0, 7)
    if (definition.kind == TaskKind.SEQUENTIAL) {
        val snapshot = readSequence(sql, task)
        val chapters = snapshot.scripture.chapters
        val projection = snapshot.projection
        val counts = requireNotNull(sources[snapshot.scripture.id])
        val visits = chapterVisitCounts(chapters.size, projection)
        for (i in visits.indices) counts.sequential[i] += visits[i]
        val completions = bookCompletions(projection)
        val sequence = SequenceStats(
            chapterCount = chapters.size,
            newBooks = projection.newBooksDuringApp,
            progressChapters = projection.progressChapters,
            nextChapter = projection.nextChapter,
            nextChapterTitle = chapters[projection.nextChapter - 1].title,
            completions = completions,
        )
        val history = longGoalHistory(sql, task.id)
        val booksThrough: (LocalDate) -> Long = { date ->
            definition.baselineBooks + completions.count { it.date <= date }.toLong()
        }
        return TaskStats(
            taskId = task.id,
            name = definition.name,
            kind = definition.kind,
            unit = snapshot.scripture.segmentUnit,
            archived = archived,
            archivedFrom = task.archivedFrom,
            scriptureId = snapshot.scripture.id,
            baseline = definition.baselineBooks,
            total = projection.totalBooks,
            longGoal = definition.longGoal,
            sequence = sequence,
            recordedDays = item.actuals.size,
            recordedDaysThisYear = recordedDaysIn(item, todayYear),
            startAmount = definition.baselineBooks * chapters.size.toLong() + definition.baselineProgress.toLong(),
            yearAmounts = yearAmountsOf(item),
            monthAmount = amountInMonth(item, todayMonth),
            replacedGoals = replacedGoalsOf(history, booksThrough),
        )
    }

    val actuals = item.actuals.values.toList()
    var fixedChapter: FixedChapterStats? = null
    val fixedChapterId = definition.fixedChapterId
    if (fixedChapterId != null) {
        val counts = requireNotNull(sources[requireNotNull(definition.scriptureId)])
        val chapter = counts.scripture.chapters.first { it.id == fixedChapterId }
        fixedChapter = FixedChapterStats(
            scriptureTitle = counts.scripture.title,
            ordinal = chapter.ordinal,
            unit = counts.scripture.segmentUnit,
        )
        counts.fixed[chapter.ordinal - 1] += countTotal(0L, actuals)
    }
    val history = longGoalHistory(sql, task.id)
    val totalThrough: (LocalDate) -> Long = { date ->
        var sum = definition.baselineQuantity
        for ((day, actual) in item.actuals) {
            if (day <= date) sum += actual
        }
        sum
    }
    return TaskStats(
        taskId = task.id,
        name = definition.name,
        kind = definition.kind,
        unit = requireNotNull(definition.unit),
        archived = archived,
        archivedFrom = task.archivedFrom,
        scriptureId = definition.scriptureId,
        baseline = definition.baselineQuantity,
        total = countTotal(definition.baselineQuantity, actuals),
        longGoal = definition.longGoal,
        sequence = null,
        fixedChapter = fixedChapter,
        recordedDays = item.actuals.size,
        recordedDaysThisYear = recordedDaysIn(item, todayYear),
        startAmount = definition.baselineQuantity,
        yearAmounts = yearAmountsOf(item),
        monthAmount = amountInMonth(item, todayMonth),
        replacedGoals = replacedGoalsOf(history, totalThrough),
    )
}

private fun buildScriptureStats(counts: SourceCounts): ScriptureStats? {
    val chapters = ArrayList<ChapterSources>(counts.scripture.chapters.size)
    var freeInstances = 0L
    var used = false
    for (i in counts.scripture.chapters.indices) {
        val chapter = counts.scripture.chapters[i]
        val total = counts.sequential[i] + counts.fixed[i] + counts.free[i]
        if (total > 0L) used = true
        freeInstances += counts.free[i]
        chapters.add(
            ChapterSources(
                ordinal = chapter.ordinal,
                title = chapter.title,
                sequential = counts.sequential[i],
                fixed = counts.fixed[i],
                free = counts.free[i],
                total = total,
            ),
        )
    }
    if (!used) return null
    return ScriptureStats(
        scriptureId = counts.scripture.id,
        title = counts.scripture.title,
        segmentUnit = counts.scripture.segmentUnit,
        freeInstances = freeInstances,
        chapters = chapters,
    )
}

private suspend fun buildOverview(sql: SqlQuery, today: LocalDate, lunar: LunarPort): StatsView {
    val loaded = allTasks(sql).map { loadTask(sql, it) }
    val freeByDate = freeInstancesByDate(sql).associate { it.date to it.count }
    val days = practiceDayStats(buildPracticeDays(loaded, freeByDate, lunar))

    val scriptureIds = listScriptureIds(sql)
    val sources = HashMap<String, SourceCounts>(scriptureIds.size)
    for (id in scriptureIds) {
        val scripture = requireScripture(sql, id)
        val n = scripture.chapters.size
        sources[id] = SourceCounts(scripture, LongArray(n), LongArray(n), LongArray(n))
    }

    val current = ArrayList<TaskStats>()
    val archived = ArrayList<TaskStats>()
    for (item in loaded) {
        val stats = buildTaskStats(sql, item, sources, today)
        if (stats.archived) archived.add(stats) else current.add(stats)
    }

    for (free in freeChapterCounts(sql)) {
        requireNotNull(sources[free.scriptureId]).free[free.ordinal - 1] += free.count
    }

    val scriptures = scriptureIds.mapNotNull { id -> buildScriptureStats(requireNotNull(sources[id])) }
    return StatsView(
        year = today.substring(0, 4).toInt(),
        recordedDays = days.recordedDays,
        reachedDays = days.reachedDays,
        tasks = current + archived,
        scriptures = scriptures,
    )
}

class StatsService(
    private val db: SqlReadDatabase,
    private val settings: TodayPort,
    private val lunar: LunarPort,
) {
    suspend fun savedTotal(taskId: String): Long = db.read { tx ->
        val task = requireTask(tx, taskId)
        require(task.definition.kind != TaskKind.SEQUENTIAL) { "Sequential tasks count books, not a quantity total" }
        countTotal(task.definition.baselineQuantity, loadTask(tx, task).actuals.values.toList())
    }

    suspend fun overview(): StatsView {
        val today = settings.today()
        return db.read { tx -> buildOverview(tx, today, lunar) }
    }
}
