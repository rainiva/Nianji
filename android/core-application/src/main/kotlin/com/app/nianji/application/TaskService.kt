package com.app.nianji.application

import com.app.nianji.domain.GoalVersion
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.PauseSpan
import com.app.nianji.domain.RuleViolation
import com.app.nianji.domain.ScheduleKind
import com.app.nianji.domain.ScheduleSpec
import com.app.nianji.domain.ScheduleVersion
import com.app.nianji.domain.ScriptureSpec
import com.app.nianji.domain.SubtaskPlan
import com.app.nianji.domain.TaskDefinition
import com.app.nianji.domain.TaskKind
import com.app.nianji.domain.TaskWindow
import com.app.nianji.domain.addDays
import com.app.nianji.domain.checkActiveFromChange
import com.app.nianji.domain.checkArchiveDate
import com.app.nianji.domain.checkPauseInput
import com.app.nianji.domain.checkStartDate
import com.app.nianji.domain.checkTaskDeletable
import com.app.nianji.domain.goalChangeEffects
import com.app.nianji.domain.isArchivedBy
import com.app.nianji.domain.normalizeEntry
import com.app.nianji.domain.rebaseGoalVersions
import com.app.nianji.domain.rebaseScheduleVersions
import com.app.nianji.domain.scheduleChangeEffects
import com.app.nianji.domain.scheduleOn
import com.app.nianji.domain.trimEcma
import com.app.nianji.domain.validateGoalVersion
import com.app.nianji.domain.validatePauseSpans
import com.app.nianji.domain.validateScheduleSpec
import com.app.nianji.domain.validateTaskDefinition

data class SubtaskInput(
    val key: String?,
    val name: String,
    val target: Int,
)

data class GoalInput(
    val dailyTarget: Int?,
    val subtasks: List<SubtaskInput>,
)

data class NewTask(
    val definition: TaskDefinition,
    val activeFrom: LocalDate,
    val goal: GoalInput,
    val schedule: ScheduleSpec? = null,
    val newScripture: ScriptureSpec? = null,
)

data class TaskDetails(
    val name: String,
    val unit: String?,
    val longGoal: Long?,
    val baselineQuantity: Long,
)

data class TaskView(
    val task: TaskRecord,
    val goals: List<GoalVersion>,
    val schedules: List<ScheduleVersion>,
    val currentSchedule: ScheduleSpec,
    val pendingSchedule: ScheduleVersion?,
    val activePause: PauseSpan?,
    val recordCount: Int,
    val lastRecordDate: LocalDate?,
)

enum class GoalStart {
    TODAY,
    TOMORROW,
}

data class GoalChangeInput(
    val goal: GoalInput,
    val start: GoalStart,
)

data class ScheduleChangeInput(
    val spec: ScheduleSpec,
    val start: GoalStart,
)

data class TaskEdit(
    val details: TaskDetails,
    val activeFrom: LocalDate?,
    val goal: GoalChangeInput?,
    val schedule: ScheduleChangeInput? = null,
)

suspend fun requireTask(sql: SqlQuery, id: String): TaskRecord =
    findTask(sql, id) ?: throw RuleViolation("TASK_NOT_FOUND", "Task $id does not exist")

fun windowOf(task: TaskRecord): TaskWindow = TaskWindow(
    kind = task.definition.kind,
    activeFrom = task.activeFrom,
    archivedFrom = task.archivedFrom,
)

private suspend fun checkRecordsFit(sql: SqlExecutor, task: TaskRecord, version: GoalVersion) {
    for (dated in entriesFrom(sql, task.id, version.effectiveFrom)) {
        try {
            normalizeEntry(windowOf(task), version, dated.entry)
        } catch (error: RuleViolation) {
            throw RuleViolation(
                "RECORDS_INCOMPATIBLE",
                "The record on ${dated.date} does not fit the new goal (${error.code})",
            )
        }
    }
}

private suspend fun chapterCountFor(sql: SqlExecutor, definition: TaskDefinition): Int? {
    val scriptureId = definition.scriptureId ?: return null
    val scripture = requireScripture(sql, scriptureId)
    val chapterId = definition.fixedChapterId
    if (chapterId != null && scripture.chapters.none { it.id == chapterId }) {
        throw RuleViolation("CHAPTER_NOT_FOUND", "Chapter $chapterId is not part of scripture ${scripture.id}")
    }
    return scripture.chapters.size
}

class TaskService(
    private val db: SqlDatabase,
    private val ids: IdGenerator,
    private val clock: Clock,
    private val settings: SettingsService,
) {
    suspend fun createTask(input: NewTask): String {
        checkStartDate(input.activeFrom, settings.today())
        val nowMs = clock.epochMs()
        val taskId = ids.next()
        db.transaction { tx ->
            var definition = input.definition
            if (input.newScripture != null) {
                if (definition.kind != TaskKind.SEQUENTIAL || definition.scriptureId != null) {
                    throw RuleViolation("NEW_SCRIPTURE_NOT_ALLOWED", "Only a sequential task without a chosen scripture can create one")
                }
                val created = createScriptureIn(tx, ids, input.newScripture, nowMs)
                definition = definition.copy(scriptureId = created.id)
            }
            val valid = validateTaskDefinition(definition, chapterCountFor(tx, definition))
            val goal = buildGoalVersion(valid.kind, input.activeFrom, input.goal)
            val schedule = input.schedule?.let(::validateScheduleSpec)
            insertTask(tx, taskId, valid, input.activeFrom, nextSortOrder(tx), nowMs)
            insertGoalVersion(tx, ids.next(), taskId, goal, nowMs)
            if (schedule != null && schedule.kind != ScheduleKind.EVERY_DAY) {
                insertScheduleVersion(tx, ids.next(), taskId, input.activeFrom, schedule, nowMs)
            }
        }
        return taskId
    }

    suspend fun getTask(id: String): TaskView {
        val today = settings.today()
        val task = requireTask(db, id)
        val span = recordSpan(db, id)
        val schedules = scheduleVersions(db, id)
        val pauses = taskPauses(db, id)
        val openPause = findOpenPause(pauses, today)
        var pendingSchedule: ScheduleVersion? = null
        for (version in schedules) {
            if (version.effectiveFrom > today) pendingSchedule = version
        }
        return TaskView(
            task = task,
            goals = goalVersions(db, id),
            schedules = schedules,
            currentSchedule = scheduleOn(schedules, today),
            pendingSchedule = pendingSchedule,
            activePause = openPause?.let { PauseSpan(it.startDate, it.resumeDate) },
            recordCount = span.count,
            lastRecordDate = span.last,
        )
    }

    suspend fun listTasks(): List<TaskRecord> = allTasks(db)

    suspend fun updateDetails(id: String, details: TaskDetails) {
        val today = settings.today()
        val nowMs = clock.epochMs()
        db.transaction { tx ->
            applyDetails(tx, requireTask(tx, id), details, today, nowMs)
        }
    }

    suspend fun editTask(id: String, edit: TaskEdit) {
        val today = settings.today()
        val nowMs = clock.epochMs()
        db.transaction { tx ->
            applyDetails(tx, requireTask(tx, id), edit.details, today, nowMs)
            if (edit.activeFrom != null) {
                applyActiveFrom(tx, requireTask(tx, id), edit.activeFrom, today, nowMs)
            }
            if (edit.goal != null) {
                val effectiveFrom = if (edit.goal.start == GoalStart.TODAY) today else addDays(today, 1)
                applyGoal(tx, requireTask(tx, id), edit.goal.goal, effectiveFrom, nowMs)
            }
            if (edit.schedule != null) {
                val effectiveFrom = if (edit.schedule.start == GoalStart.TODAY) today else addDays(today, 1)
                applySchedule(tx, requireTask(tx, id), edit.schedule.spec, effectiveFrom, today, nowMs)
            }
        }
    }

    suspend fun reorderTasks(orderedIds: List<String>) {
        db.transaction { tx ->
            val current = allTasks(tx).map { it.id }
            val same = orderedIds.size == current.size &&
                orderedIds.toSet().size == current.size &&
                current.all { orderedIds.contains(it) }
            if (!same) throw RuleViolation("TASK_LIST_CHANGED", "The task list has changed; reload and arrange again")
            for (index in orderedIds.indices) setSortOrder(tx, orderedIds[index], index)
        }
    }

    suspend fun changeGoal(id: String, goal: GoalInput, start: GoalStart) {
        val today = settings.today()
        val effectiveFrom = if (start == GoalStart.TODAY) today else addDays(today, 1)
        val nowMs = clock.epochMs()
        db.transaction { tx ->
            applyGoal(tx, requireTask(tx, id), goal, effectiveFrom, nowMs)
        }
    }

    suspend fun changeSchedule(id: String, spec: ScheduleSpec, start: GoalStart) {
        val today = settings.today()
        val effectiveFrom = if (start == GoalStart.TODAY) today else addDays(today, 1)
        val nowMs = clock.epochMs()
        db.transaction { tx ->
            applySchedule(tx, requireTask(tx, id), spec, effectiveFrom, today, nowMs)
        }
    }

    suspend fun pauseTask(id: String, startDate: LocalDate, resumeDate: LocalDate?) {
        val today = settings.today()
        checkPauseInput(startDate, resumeDate, today)
        val nowMs = clock.epochMs()
        db.transaction { tx ->
            val task = requireTask(tx, id)
            if (isArchivedBy(windowOf(task), today)) {
                throw RuleViolation("TASK_ARCHIVED", "Archived tasks cannot be paused")
            }
            val existing = taskPauses(tx, id)
            val open = findOpenPause(existing, today)
            val nextSpan = PauseSpan(startDate = startDate, resumeDate = resumeDate)
            val merged = ArrayList<PauseSpan>(existing.size + 1)
            for (item in existing) {
                if (open != null && item.id == open.id) continue
                merged.add(PauseSpan(item.startDate, item.resumeDate))
            }
            merged.add(nextSpan)
            validatePauseSpans(merged)
            if (open != null) updateTaskPause(tx, open.id, nextSpan, nowMs)
            else insertTaskPause(tx, ids.next(), id, nextSpan, nowMs)
        }
    }

    suspend fun resumeTask(id: String) {
        val today = settings.today()
        val nowMs = clock.epochMs()
        db.transaction { tx ->
            val task = requireTask(tx, id)
            if (isArchivedBy(windowOf(task), today)) {
                throw RuleViolation("TASK_ARCHIVED", "Archived tasks cannot be resumed from pause")
            }
            val open = findOpenPause(taskPauses(tx, id), today) ?: return@transaction
            if (open.startDate >= today) {
                deleteTaskPauseRow(tx, open.id)
            } else {
                updateTaskPause(tx, open.id, PauseSpan(open.startDate, today), nowMs)
            }
        }
    }

    suspend fun cancelPause(id: String) {
        val today = settings.today()
        db.transaction { tx ->
            val task = requireTask(tx, id)
            if (isArchivedBy(windowOf(task), today)) {
                throw RuleViolation("TASK_ARCHIVED", "Archived tasks cannot cancel pause")
            }
            val open = findOpenPause(taskPauses(tx, id), today)
            if (open != null && open.startDate > today) {
                deleteTaskPauseRow(tx, open.id)
            }
        }
    }

    suspend fun changeActiveFrom(id: String, newActiveFrom: LocalDate) {
        val today = settings.today()
        val nowMs = clock.epochMs()
        db.transaction { tx ->
            applyActiveFrom(tx, requireTask(tx, id), newActiveFrom, today, nowMs)
        }
    }

    suspend fun archiveTask(id: String, archivedFrom: LocalDate) {
        val nowMs = clock.epochMs()
        db.transaction { tx ->
            val task = requireTask(tx, id)
            checkArchiveDate(windowOf(task), archivedFrom, recordSpan(tx, id).last)
            setArchivedFrom(tx, id, archivedFrom, nowMs)
        }
    }

    suspend fun unarchiveTask(id: String) {
        val nowMs = clock.epochMs()
        db.transaction { tx ->
            requireTask(tx, id)
            setArchivedFrom(tx, id, null, nowMs)
        }
    }

    suspend fun deleteTask(id: String) {
        val today = settings.today()
        db.transaction { tx ->
            val task = requireTask(tx, id)
            checkTaskDeletable(windowOf(task), recordSpan(tx, id).count, today)
            deleteAllTaskRecords(tx, id)
            deleteGoalVersions(tx, id)
            deleteLongGoalHistory(tx, id)
            deleteScheduleVersions(tx, id)
            deleteTaskPauses(tx, id)
            deleteTaskRow(tx, id)
        }
    }

    private suspend fun applyDetails(
        tx: SqlExecutor,
        task: TaskRecord,
        details: TaskDetails,
        today: LocalDate,
        nowMs: Long,
    ) {
        val definition = task.definition.copy(
            name = details.name,
            unit = details.unit,
            longGoal = details.longGoal,
            baselineQuantity = details.baselineQuantity,
        )
        val valid = validateTaskDefinition(definition, chapterCountFor(tx, definition))
        val previous = task.definition.longGoal
        if (previous != null && previous != valid.longGoal) {
            insertLongGoalHistory(tx, ids.next(), task.id, previous, today, nowMs)
        }
        updateTaskDetails(tx, task.id, valid, nowMs)
    }

    private suspend fun applyActiveFrom(
        tx: SqlExecutor,
        task: TaskRecord,
        newActiveFrom: LocalDate,
        today: LocalDate,
        nowMs: Long,
    ) {
        if (newActiveFrom == task.activeFrom) return
        checkActiveFromChange(windowOf(task), newActiveFrom, recordSpan(tx, task.id).first, today)
        val rebase = rebaseGoalVersions(goalVersions(tx, task.id), newActiveFrom)
        for (date in rebase.dropped) deleteGoalVersion(tx, task.id, date)
        if (rebase.moved != null) moveGoalVersion(tx, task.id, rebase.moved!!.from, rebase.moved!!.to)
        val scheduleRebase = rebaseScheduleVersions(scheduleVersions(tx, task.id), task.activeFrom, newActiveFrom)
        for (date in scheduleRebase.dropped) deleteScheduleVersion(tx, task.id, date)
        if (scheduleRebase.moved != null) {
            moveScheduleVersion(tx, task.id, scheduleRebase.moved!!.from, scheduleRebase.moved!!.to)
        }
        setActiveFrom(tx, task.id, newActiveFrom, nowMs)
    }

    private suspend fun applyGoal(
        tx: SqlExecutor,
        task: TaskRecord,
        goal: GoalInput,
        effectiveFrom: LocalDate,
        nowMs: Long,
    ) {
        val version = buildGoalVersion(task.definition.kind, effectiveFrom, goal)
        checkRecordsFit(tx, task, version)
        val change = goalChangeEffects(goalVersions(tx, task.id), effectiveFrom)
        for (date in change.dropped) deleteGoalVersion(tx, task.id, date)
        if (change.overwrite) {
            replaceGoalVersion(tx, task.id, version)
        } else {
            insertGoalVersion(tx, ids.next(), task.id, version, nowMs)
        }
    }

    private suspend fun applySchedule(
        tx: SqlExecutor,
        task: TaskRecord,
        spec: ScheduleSpec,
        effectiveFrom: LocalDate,
        today: LocalDate,
        nowMs: Long,
    ) {
        if (isArchivedBy(windowOf(task), today)) {
            throw RuleViolation("TASK_ARCHIVED", "Archived tasks cannot change schedule")
        }
        val valid = validateScheduleSpec(spec)
        val change = scheduleChangeEffects(scheduleVersions(tx, task.id), effectiveFrom)
        for (date in change.dropped) deleteScheduleVersion(tx, task.id, date)
        if (change.overwrite) {
            replaceScheduleVersion(tx, task.id, effectiveFrom, valid)
        } else {
            insertScheduleVersion(tx, ids.next(), task.id, effectiveFrom, valid, nowMs)
        }
    }

    private fun findOpenPause(pauses: List<StoredPause>, today: LocalDate): StoredPause? {
        for (i in pauses.lastIndex downTo 0) {
            val item = pauses[i]
            if (item.resumeDate == null || item.resumeDate > today) return item
        }
        return null
    }

    private fun buildGoalVersion(kind: TaskKind, effectiveFrom: LocalDate, goal: GoalInput): GoalVersion {
        val subtasks = goal.subtasks.map { subtask ->
            SubtaskPlan(
                key = subtask.key ?: ids.next(),
                name = subtask.name.trimEcma(),
                target = subtask.target,
            )
        }
        val version = GoalVersion(effectiveFrom = effectiveFrom, dailyTarget = goal.dailyTarget, subtasks = subtasks)
        validateGoalVersion(version, kind)
        return version
    }
}
