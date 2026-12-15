package com.app.nianji.presentation

import com.app.nianji.application.GoalChangeInput
import com.app.nianji.application.GoalInput
import com.app.nianji.application.GoalStart
import com.app.nianji.application.ScheduleChangeInput
import com.app.nianji.application.ScriptureView
import com.app.nianji.application.TaskDetails
import com.app.nianji.application.TaskEdit
import com.app.nianji.application.TaskView
import com.app.nianji.application.windowOf
import com.app.nianji.domain.Baseline
import com.app.nianji.domain.EVERY_DAY_SCHEDULE
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.TaskKind
import com.app.nianji.domain.addDays
import com.app.nianji.domain.canDeleteTask
import com.app.nianji.domain.isArchivedBy
import com.app.nianji.domain.sameScheduleSpec
import com.app.nianji.domain.trimEcma

data class EditInitial(
    val kind: TaskKind,
    val count: TaskForm?,
    val sequence: SequenceForm?,
    val recordCount: Int,
)

data class EditDraft(
    val initial: EditInitial,
    val count: TaskForm?,
    val sequence: SequenceForm?,
    val goalStart: GoalStart,
    val unitConfirmed: Boolean,
)

data class EditResult(
    val edit: TaskEdit?,
    val baseline: Baseline?,
    val errors: List<FieldError>,
    val unitConfirmLine: String?,
    val showGoalStart: Boolean,
    val effectiveStartTitle: String,
)

data class EditActions(
    val archive: Boolean,
    val unarchive: Boolean,
    val delete: Boolean,
)

private fun optionalIntText(value: Int?): String = value?.toString() ?: ""
private fun optionalLongText(value: Long?): String = value?.toString() ?: ""

fun editInitial(view: TaskView, scripture: ScriptureView?): EditInitial {
    val definition = view.task.definition
    val latest = view.goals.last()
    val latestSchedule = view.pendingSchedule?.spec ?: view.currentSchedule
    return if (definition.kind == TaskKind.SEQUENTIAL) {
        EditInitial(
            kind = definition.kind,
            count = null,
            sequence = SequenceForm(
                name = definition.name,
                scriptureId = definition.scriptureId,
                chapterCount = scripture?.scripture?.chapters?.size ?: 0,
                segmentUnit = scripture?.scripture?.segmentUnit ?: "",
                dailyTarget = optionalIntText(latest.dailyTarget),
                longGoal = optionalLongText(definition.longGoal),
                baselineBooks = definition.baselineBooks.toString(),
                baselineProgress = definition.baselineProgress.toString(),
                activeFrom = view.task.activeFrom,
                schedule = latestSchedule,
            ),
            recordCount = view.recordCount,
        )
    } else {
        EditInitial(
            kind = definition.kind,
            count = TaskForm(
                name = definition.name,
                unit = requireNotNull(definition.unit),
                dailyTarget = optionalIntText(latest.dailyTarget),
                longGoal = optionalLongText(definition.longGoal),
                baseline = definition.baselineQuantity.toString(),
                activeFrom = view.task.activeFrom,
                subtasks = latest.subtasks.map { subtask ->
                    SubtaskRow(key = subtask.key, name = subtask.name, target = subtask.target.toString())
                },
                schedule = latestSchedule,
            ),
            sequence = null,
            recordCount = view.recordCount,
        )
    }
}

/** 存在尚未生效的周期变更时，在重复周期行下轻示。 */
fun pendingScheduleNote(view: TaskView, today: LocalDate): String? {
    val pending = view.pendingSchedule ?: return null
    val whenText = if (pending.effectiveFrom == addDays(today, 1)) "明天起" else "${monthDay(pending.effectiveFrom)}起"
    return "${whenText}生效（当前：${scheduleSummary(view.currentSchedule)}）"
}

private fun sameGoal(left: GoalInput, right: GoalInput): Boolean =
    left.dailyTarget == right.dailyTarget &&
        left.subtasks.size == right.subtasks.size &&
        left.subtasks.indices.all { i ->
            val a = left.subtasks[i]
            val b = right.subtasks[i]
            a.key == b.key && a.name.trimEcma() == b.name.trimEcma() && a.target == b.target
        }

fun buildTaskEdit(draft: EditDraft, today: LocalDate): EditResult {
    val parsed = if (draft.count != null) parseCountForm(draft.count) else parseSequenceForm(requireNotNull(draft.sequence))
    val original = if (draft.initial.count != null) {
        parseCountForm(draft.initial.count)
    } else {
        parseSequenceForm(requireNotNull(draft.initial.sequence))
    }
    if (parsed.task == null || original.task == null) {
        return EditResult(
            edit = null,
            baseline = null,
            errors = parsed.errors,
            unitConfirmLine = null,
            showGoalStart = false,
            effectiveStartTitle = "新目标生效",
        )
    }
    val goalChanged = !sameGoal(parsed.task.goal, original.task.goal)
    val nextSchedule = parsed.task.schedule ?: EVERY_DAY_SCHEDULE
    val oldSchedule = original.task.schedule ?: EVERY_DAY_SCHEDULE
    val scheduleChanged = !sameScheduleSpec(nextSchedule, oldSchedule)
    val showGoalStart = goalChanged || scheduleChanged
    val effectiveStartTitle = when {
        goalChanged && scheduleChanged -> "新设置生效"
        scheduleChanged -> "新周期生效"
        else -> "新目标生效"
    }
    if (draft.count != null &&
        draft.initial.count != null &&
        draft.initial.recordCount > 0 &&
        draft.count.unit.trimEcma() != draft.initial.count.unit.trimEcma() &&
        !draft.unitConfirmed
    ) {
        return EditResult(
            edit = null,
            baseline = null,
            errors = parsed.errors,
            unitConfirmLine = "已有 ${grouped(draft.initial.recordCount)} 天记录，单位从「${draft.initial.count.unit}」改为「${draft.count.unit}」只改显示，不换算数量",
            showGoalStart = showGoalStart,
            effectiveStartTitle = effectiveStartTitle,
        )
    }
    val definition = parsed.task.definition
    val edit = TaskEdit(
        details = TaskDetails(
            name = definition.name,
            unit = definition.unit,
            longGoal = definition.longGoal,
            baselineQuantity = definition.baselineQuantity,
        ),
        activeFrom = if (parsed.task.activeFrom == original.task.activeFrom) null else parsed.task.activeFrom,
        goal = if (goalChanged) GoalChangeInput(goal = parsed.task.goal, start = draft.goalStart) else null,
        schedule = if (scheduleChanged) ScheduleChangeInput(spec = nextSchedule, start = draft.goalStart) else null,
    )
    val baseline = if (draft.sequence != null && baselineChanged(draft)) {
        Baseline(completedBooks = definition.baselineBooks, progressChapters = definition.baselineProgress)
    } else {
        null
    }
    return EditResult(
        edit = edit,
        baseline = baseline,
        errors = emptyList(),
        unitConfirmLine = null,
        showGoalStart = showGoalStart,
        effectiveStartTitle = effectiveStartTitle,
    )
}

fun startDateNote(activeFrom: LocalDate, initialActiveFrom: LocalDate): String? =
    if (activeFrom == initialActiveFrom) null else "使用前累计变为 ${monthDay(activeFrom)} 之前的累计"

private fun parseBaselineNumber(text: String): Long? {
    val trimmed = text.trimEcma()
    return if (trimmed.isEmpty()) 0L else trimmed.toLongOrNull()
}

fun baselineChanged(draft: EditDraft): Boolean {
    val cur = draft.sequence ?: return false
    val init = draft.initial.sequence ?: return false
    val curBooks = parseBaselineNumber(cur.baselineBooks)
    val initBooks = parseBaselineNumber(init.baselineBooks)
    val curProg = parseBaselineNumber(cur.baselineProgress)
    val initProg = parseBaselineNumber(init.baselineProgress)
    return curBooks != initBooks || curProg != initProg
}

enum class EditConfirmAction {
    ARCHIVE,
    UNARCHIVE,
    DELETE,
}

/** 今日页菜单与编辑页归档行共用的说明。 */
const val ARCHIVE_NOTE: String = "不再出现在今日页，历史与统计保留"

fun archiveNote(view: TaskView, today: LocalDate): String =
    if (view.recordCount > 0 && !canDeleteTask(windowOf(view.task), view.recordCount, today)) {
        "${ARCHIVE_NOTE}；归档后才能删除"
    } else {
        ARCHIVE_NOTE
    }

fun unarchiveNote(view: TaskView, today: LocalDate): String =
    if (isArchivedEdit(view, today)) "恢复后可改目标等设置"
    else "${monthDay(requireNotNull(view.task.archivedFrom))}起归档，那天起可以删除"

fun editConfirmTitle(action: EditConfirmAction, name: String): String = when (action) {
    EditConfirmAction.DELETE -> "删除「$name」？"
    EditConfirmAction.UNARCHIVE -> "取消归档「$name」？"
    EditConfirmAction.ARCHIVE -> "归档「$name」？"
}

fun editConfirmButton(action: EditConfirmAction): String = when (action) {
    EditConfirmAction.DELETE -> "确认删除"
    EditConfirmAction.UNARCHIVE -> "确认恢复"
    EditConfirmAction.ARCHIVE -> "确认归档"
}

fun deleteRequiresHold(recordCount: Int): Boolean = recordCount > 0

fun editConfirmNote(action: EditConfirmAction, view: TaskView, archiveDate: LocalDate, today: LocalDate): String = when (action) {
    EditConfirmAction.DELETE ->
        if (view.recordCount == 0) "尚无记录，删除后无法恢复"
        else "${grouped(view.recordCount)} 天的记录将一并删除，无法恢复"
    EditConfirmAction.UNARCHIVE -> "恢复后将重新出现在今日页"
    EditConfirmAction.ARCHIVE -> {
        val whenText = when (archiveDate) {
            today -> "今天起"
            addDays(today, 1) -> "明天起"
            else -> "${monthDay(archiveDate)}起"
        }
        "${whenText}不再出现在今日页，历史与统计保留"
    }
}

fun archiveConfirm(name: String, archivedFrom: LocalDate, today: LocalDate, lastRecordDate: LocalDate?): String {
    if (archivedFrom == today) return "归档「$name」？今天起不再出现在今日页，历史与统计保留。"
    if (archivedFrom == addDays(today, 1)) {
        return if (lastRecordDate == today) {
            "归档「$name」？今天已有记录，明天起不再出现在今日页，历史与统计保留。"
        } else {
            "归档「$name」？明天起不再出现在今日页，历史与统计保留。"
        }
    }
    return "归档「$name」？${monthDay(archivedFrom)}起不再出现在今日页，历史与统计保留。"
}

fun deleteNote(recordCount: Int): String =
    if (recordCount == 0) "这项日课没有记录" else "连同 ${grouped(recordCount)} 天的记录一起删除"

/** 归档已生效的日课只能改名称，编辑页换成只读概要；只安排了以后归档的仍是完整表单。 */
fun isArchivedEdit(view: TaskView, today: LocalDate): Boolean =
    isArchivedBy(windowOf(view.task), today)

fun archivedSummary(view: TaskView): String {
    val records = if (view.recordCount == 0) "没有记录" else "记录 ${grouped(view.recordCount)} 天"
    return "${monthDay(view.task.activeFrom)}开始 · ${monthDay(requireNotNull(view.task.archivedFrom))}起归档 · $records"
}

fun editActions(view: TaskView, today: LocalDate): EditActions {
    val scheduled = view.task.archivedFrom != null
    return EditActions(
        archive = !scheduled,
        unarchive = scheduled,
        delete = canDeleteTask(windowOf(view.task), view.recordCount, today),
    )
}

private fun withBaseline(form: SequenceForm, baseline: Baseline): SequenceForm = form.copy(
    baselineBooks = baseline.completedBooks.toString(),
    baselineProgress = baseline.progressChapters.toString(),
)

/** 只确认使用前进度，不把其他尚未保存的字段当成已保存。 */
fun afterBaselineSaved(draft: EditDraft, baseline: Baseline): EditDraft = draft.copy(
    initial = draft.initial.copy(
        sequence = draft.initial.sequence?.let { withBaseline(it, baseline) },
    ),
    sequence = draft.sequence?.let { withBaseline(it, baseline) },
)
