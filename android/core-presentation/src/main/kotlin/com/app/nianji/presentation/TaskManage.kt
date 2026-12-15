package com.app.nianji.presentation

import com.app.nianji.application.DayTask
import com.app.nianji.application.TaskRecord
import com.app.nianji.application.windowOf
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.TaskKind
import com.app.nianji.domain.isArchivedBy
import com.app.nianji.domain.isEffectiveOn

data class ManageRow(
    val taskId: String,
    val name: String,
    val note: String,
    val canUnarchive: Boolean,
)

data class ManageModel(
    val active: List<ManageRow>,
    val archived: List<ManageRow>,
)

private fun sortedTasks(tasks: List<TaskRecord>): List<TaskRecord> =
    tasks.sortedBy { it.sortOrder }

private fun activeNote(task: TaskRecord, dayTask: DayTask?): String {
    val started = "${monthDay(task.activeFrom)}开始"
    val target = dayTask?.target
    if (task.definition.kind == TaskKind.SEQUENTIAL) {
        val goal = if (target != null) " · 每日 ${amount(target, dayTask!!.unit)}" else ""
        return "顺序通读$goal · $started"
    }
    if (task.definition.fixedChapterId != null) {
        val source = dayTask?.fixedChapter?.scriptureTitle ?: "固定品"
        val goalOrUnit = if (target != null) {
            "每日 ${amount(target, dayTask!!.unit)}"
        } else {
            task.definition.unit ?: ""
        }
        return "$source · $goalOrUnit · $started"
    }
    if (target != null) {
        return "每日 ${amount(target, dayTask!!.unit)} · $started"
    }
    return "普通日课 · ${task.definition.unit ?: ""} · $started"
}

fun manageModel(tasks: List<TaskRecord>, today: LocalDate, dayTasks: List<DayTask> = emptyList()): ManageModel {
    val active = ArrayList<ManageRow>()
    val archived = ArrayList<ManageRow>()
    val byId = dayTasks.associateBy { it.taskId }
    for (task in sortedTasks(tasks)) {
        val isArchived = isArchivedBy(windowOf(task), today)
        val archiveDate = task.archivedFrom
        val row = ManageRow(
            taskId = task.id,
            name = task.definition.name,
            note = if (archiveDate == null) {
                activeNote(task, byId[task.id])
            } else {
                "${monthDay(archiveDate)}起${if (isArchived) "" else "归档"}"
            },
            canUnarchive = archiveDate != null,
        )
        if (isArchived) archived.add(row) else active.add(row)
    }
    return ManageModel(active = active, archived = archived)
}

/** 拖动只涉及未归档组；服务要求全部任务的排列，已归档组保持原相对顺序接在后面。 */
fun reorderedIds(tasks: List<TaskRecord>, activeOrder: List<String>, today: LocalDate): List<String> {
    val archived = sortedTasks(tasks)
        .filter { isArchivedBy(windowOf(it), today) }
        .map { it.id }
    return activeOrder + archived
}

/** 今日拖动只替换今天可见主列表的槽位，折叠区（非计划/已暂停）、未来生效和已归档日课保留原全局排序位置。 */
fun todayReorder(
    tasks: List<TaskRecord>,
    todayOrder: List<String>,
    today: LocalDate,
    visibleIds: List<String>? = null,
): List<String> {
    val sorted = sortedTasks(tasks)
    val effective = sorted.filter { isEffectiveOn(windowOf(it), today) }.map { it.id }.toSet()
    val visible = if (visibleIds == null) effective else visibleIds.toSet()
    if (visibleIds != null && (visible.size != visibleIds.size || visibleIds.any { it !in effective })) {
        throw IllegalArgumentException("Today order does not match today tasks")
    }
    if (todayOrder.size != visible.size || todayOrder.toSet().size != visible.size || todayOrder.any { it !in visible }) {
        throw IllegalArgumentException("Today order does not match today tasks")
    }
    var index = 0
    return sorted.map { task -> if (task.id in visible) todayOrder[index++] else task.id }
}

fun moveItem(ids: List<String>, from: Int, to: Int): List<String> {
    val moved = ids.toMutableList()
    val item = moved.removeAt(from)
    moved.add(to, item)
    return moved
}
