package com.app.nianji.application

import com.app.nianji.domain.GoalTargetCandidate
import com.app.nianji.domain.GoalVersion
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.LunarDay
import com.app.nianji.domain.PauseSpan
import com.app.nianji.domain.PracticeDay
import com.app.nianji.domain.RangeFreeItem
import com.app.nianji.domain.RangeMilestone
import com.app.nianji.domain.RangeNoteItem
import com.app.nianji.domain.RangeReviewView
import com.app.nianji.domain.RangeTaskItem
import com.app.nianji.domain.RuleViolation
import com.app.nianji.domain.ScheduleVersion
import com.app.nianji.domain.TaskDay
import com.app.nianji.domain.TaskKind
import com.app.nianji.domain.bookCompletions
import com.app.nianji.domain.dayActual
import com.app.nianji.domain.goalOn
import com.app.nianji.domain.isArchivedBy
import com.app.nianji.domain.isEffectiveOn
import com.app.nianji.domain.isPausedOn
import com.app.nianji.domain.isScheduledOn
import com.app.nianji.domain.isValidLocalDate
import com.app.nianji.domain.practiceDayStats
import com.app.nianji.domain.scheduleOn
import com.app.nianji.domain.taskReachedMilestoneInRange

private data class LoadedRangeTask(
    val task: TaskRecord,
    val versions: List<GoalVersion>,
    val schedules: List<ScheduleVersion>,
    val pauses: List<PauseSpan>,
    val actuals: Map<LocalDate, Long>,
)

private suspend fun loadRangeTask(sql: SqlQuery, task: TaskRecord): LoadedRangeTask {
    val actuals = LinkedHashMap<LocalDate, Long>()
    for (dated in entriesFrom(sql, task.id, task.activeFrom)) {
        actuals[dated.date] = dayActual(dated.entry)
    }
    val pauses = taskPauses(sql, task.id).map { PauseSpan(it.startDate, it.resumeDate) }
    return LoadedRangeTask(
        task = task,
        versions = goalVersions(sql, task.id),
        schedules = scheduleVersions(sql, task.id),
        pauses = pauses,
        actuals = actuals,
    )
}

private fun rangePracticeDays(
    loaded: List<LoadedRangeTask>,
    freeByDate: Map<LocalDate, Long>,
    from: LocalDate,
    to: LocalDate,
    lunar: LunarPort,
): List<PracticeDay> {
    val lunarCache = HashMap<LocalDate, LunarDay>()
    val lunarOf: (LocalDate) -> LunarDay = { date -> lunarCache.getOrPut(date) { lunar.lunarOf(date) } }
    val dates = LinkedHashSet<LocalDate>()
    for (item in loaded) {
        for (date in item.actuals.keys) {
            if (date in from..to) dates.add(date)
        }
    }
    for (date in freeByDate.keys) {
        if (date in from..to) dates.add(date)
    }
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

private fun candidatesOf(longGoal: Long?, history: List<ReplacedLongGoal>): List<GoalTargetCandidate> {
    val list = ArrayList<GoalTargetCandidate>(history.size + 1)
    for (old in history) list.add(GoalTargetCandidate(goal = old.goal, replacedOn = old.replacedOn))
    if (longGoal != null) list.add(GoalTargetCandidate(goal = longGoal, replacedOn = null))
    return list
}

class ReviewService(
    private val db: SqlReadDatabase,
    private val settings: TodayPort,
    private val lunar: LunarPort,
) {
    suspend fun rangeReview(from: LocalDate, to: LocalDate): RangeReviewView {
        if (!isValidLocalDate(from) || !isValidLocalDate(to)) {
            throw RuleViolation("INVALID_DATE", "Invalid date range: $from..$to")
        }
        if (from > to) {
            throw RuleViolation("INVALID_RANGE", "The range must not end before it starts")
        }
        val today = settings.today()
        return db.read { tx ->
            val loaded = allTasks(tx).map { loadRangeTask(tx, it) }
            val freeByDate = freeInstancesByDateBetween(tx, from, to).associate { it.date to it.count }
            val days = practiceDayStats(rangePracticeDays(loaded, freeByDate, from, to, lunar))

            val tasks = ArrayList<RangeTaskItem>()
            val milestones = ArrayList<RangeMilestone>()
            for (item in loaded) {
                val task = item.task
                val definition = task.definition
                val archived = isArchivedBy(windowOf(task), today)
                var rangeSum = 0L
                var rangeDays = 0
                for ((date, actual) in item.actuals) {
                    if (date in from..to) {
                        rangeSum += actual
                        rangeDays += 1
                    }
                }
                val candidates = candidatesOf(definition.longGoal, longGoalHistory(tx, task.id))
                if (definition.kind == TaskKind.SEQUENTIAL) {
                    val snapshot = readSequence(tx, task)
                    val completions = bookCompletions(snapshot.projection)
                    val booksInRange = completions.count { it.date in from..to }.toLong()
                    if (candidates.isNotEmpty()) {
                        val booksThrough: (LocalDate) -> Long = { date ->
                            definition.baselineBooks + completions.count { it.date <= date }.toLong()
                        }
                        if (taskReachedMilestoneInRange(from, to, candidates, booksThrough)) {
                            milestones.add(RangeMilestone(taskId = task.id, name = definition.name))
                        }
                    }
                    if (rangeDays > 0) {
                        tasks.add(
                            RangeTaskItem(
                                taskId = task.id,
                                name = definition.name,
                                kind = TaskKind.SEQUENTIAL,
                                unit = snapshot.scripture.segmentUnit,
                                archived = archived,
                                total = rangeSum,
                                recordedDays = rangeDays,
                                booksCompleted = booksInRange,
                                chaptersRead = rangeSum,
                            ),
                        )
                    }
                } else {
                    if (candidates.isNotEmpty()) {
                        val totalThrough: (LocalDate) -> Long = { date ->
                            var sum = definition.baselineQuantity
                            for ((day, actual) in item.actuals) {
                                if (day <= date) sum += actual
                            }
                            sum
                        }
                        if (taskReachedMilestoneInRange(from, to, candidates, totalThrough)) {
                            milestones.add(RangeMilestone(taskId = task.id, name = definition.name))
                        }
                    }
                    if (rangeDays > 0) {
                        tasks.add(
                            RangeTaskItem(
                                taskId = task.id,
                                name = definition.name,
                                kind = TaskKind.COUNT,
                                unit = requireNotNull(definition.unit),
                                archived = archived,
                                total = rangeSum,
                                recordedDays = rangeDays,
                                booksCompleted = 0L,
                                chaptersRead = 0L,
                            ),
                        )
                    }
                }
            }

            val freeScriptures = freeScriptureInstancesBetween(tx, from, to).map { row ->
                RangeFreeItem(
                    scriptureId = row.scriptureId,
                    title = row.title,
                    segmentUnit = row.segmentUnit,
                    instances = row.instances,
                )
            }
            val notes = listDailyNotesBetween(tx, from, to).map { RangeNoteItem(date = it.date, content = it.content) }
            RangeReviewView(
                from = from,
                to = to,
                recordedDays = days.recordedDays,
                reachedDays = days.reachedDays,
                milestones = milestones,
                tasks = tasks,
                freeScriptures = freeScriptures,
                notes = notes,
            )
        }
    }
}
