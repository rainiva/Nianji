package com.app.nianji.domain

data class DatasetChapter(
    val id: String,
    val ordinal: Int,
)

data class DatasetScripture(
    val id: String,
    val chapterCount: Int,
    val chapters: List<DatasetChapter>,
)

data class DatasetEntry(
    val date: LocalDate,
    val entry: DailyEntry,
)

data class DatasetScheduleRow(
    val effectiveFrom: LocalDate,
    val scheduleJson: String,
)

data class DatasetDailyNote(
    val date: LocalDate,
    val content: String,
)

data class DatasetTask(
    val id: String,
    val definition: TaskDefinition,
    val window: TaskWindow,
    val goals: List<GoalVersion>,
    val schedules: List<DatasetScheduleRow> = emptyList(),
    val pauses: List<PauseSpan> = emptyList(),
    val entries: List<DatasetEntry>,
    val sequence: List<SequentialDay>,
)

data class DatasetDetailParent(
    val recordId: String,
    val mode: String,
)

data class DatasetFreeItem(
    val scriptureId: String,
    val chapterId: String,
    val repeatCount: Int,
)

data class DatasetFreeDay(
    val id: String,
    val scriptureId: String,
    val date: LocalDate,
    val items: List<DatasetFreeItem>,
)

data class Dataset(
    val scriptures: List<DatasetScripture>,
    val tasks: List<DatasetTask>,
    val detailParents: List<DatasetDetailParent>,
    val freeDays: List<DatasetFreeDay>,
    val dailyNotes: List<DatasetDailyNote> = emptyList(),
)

private fun inconsistent(message: String): Nothing = throw RuleViolation("BACKUP_INCONSISTENT", message)

private fun checkTask(task: DatasetTask, scriptures: Map<String, DatasetScripture>) {
    val definition = task.definition
    val scripture = definition.scriptureId?.let { scriptures[it] }
    validateTaskDefinition(definition, scripture?.chapterCount)
    if (definition.scriptureId != null && scripture == null) {
        inconsistent("日课 ${task.id} 引用的经典不存在")
    }
    if (definition.fixedChapterId != null &&
        (scripture == null || scripture.chapters.none { it.id == definition.fixedChapterId })
    ) {
        inconsistent("日课 ${task.id} 的固定品不属于该经")
    }
    if (!isValidLocalDate(task.window.activeFrom) ||
        (task.window.archivedFrom != null &&
            (!isValidLocalDate(task.window.archivedFrom) || task.window.archivedFrom < task.window.activeFrom))
    ) {
        inconsistent("日课 ${task.id} 的生效区间无效")
    }
    if (task.goals.isEmpty()) inconsistent("日课 ${task.id} 缺少目标版本")
    for (goal in task.goals) validateGoalVersion(goal, definition.kind)
    for (schedule in task.schedules) {
        if (!isValidLocalDate(schedule.effectiveFrom)) {
            inconsistent("日课 ${task.id} 的重复周期生效日无效")
        }
        parseScheduleSpec(schedule.scheduleJson)
    }
    validatePauseSpans(task.pauses)
    for (dated in task.entries) {
        if (!isValidLocalDate(dated.date) || !isEffectiveOn(task.window, dated.date)) {
            inconsistent("日课 ${task.id} 在 ${dated.date} 的记录不在生效区间内")
        }
        if (normalizeEntry(task.window, goalOn(task.goals, dated.date), dated.entry) == null) {
            inconsistent("日课 ${task.id} 在 ${dated.date} 的记录为空")
        }
    }
    if (definition.kind == TaskKind.SEQUENTIAL) {
        val count = scripture!!.chapterCount
        val baseline = Baseline(definition.baselineBooks, definition.baselineProgress)
        checkSequentialBaseline(baseline, count)
        val projection = projectSequential(count, baseline, task.sequence)
        if (findAnchorConflicts(projection, task.sequence).isNotEmpty()) {
            inconsistent("日课 ${task.id} 的顺序锚点冲突")
        }
    }
}

fun checkDataset(dataset: Dataset) {
    val scriptures = HashMap<String, DatasetScripture>(dataset.scriptures.size)
    for (scripture in dataset.scriptures) {
        scriptures[scripture.id] = scripture
        if (scripture.chapters.size != scripture.chapterCount ||
            scripture.chapters.withIndex().any { (index, ch) -> ch.ordinal != index + 1 }
        ) {
            inconsistent("经典 ${scripture.id} 的品目数量或连续序号不符")
        }
    }
    for (task in dataset.tasks) {
        try {
            checkTask(task, scriptures)
        } catch (error: RuntimeException) {
            inconsistent("日课 ${task.id}：${error.message.orEmpty()}")
        }
    }
    for (parent in dataset.detailParents) {
        if (parent.mode != "SUBTASK") {
            inconsistent("记录 ${parent.recordId} 不是分项模式却含分项明细")
        }
    }
    for (day in dataset.freeDays) {
        val scripture = scriptures[day.scriptureId]
            ?: inconsistent("自由选品 ${day.id} 引用的经典不存在")
        if (!isValidLocalDate(day.date)) inconsistent("自由选品 ${day.id} 的日期无效")
        val items = ArrayList<FreeItem>(day.items.size)
        for (item in day.items) {
            val chapter = scripture.chapters.firstOrNull { it.id == item.chapterId }
            if (item.scriptureId != scripture.id || chapter == null) {
                inconsistent("自由选品 ${day.id} 的品不属于该经")
            }
            items.add(FreeItem(chapterOrdinal = chapter.ordinal, repeatCount = item.repeatCount))
        }
        try {
            if (normalizeFreeDay(scripture.chapterCount, items) == null) {
                inconsistent("自由选品 ${day.id} 没有明细")
            }
        } catch (error: RuntimeException) {
            inconsistent("自由选品 ${day.id}：${error.message.orEmpty()}")
        }
    }
    for (note in dataset.dailyNotes) {
        if (!isValidLocalDate(note.date)) inconsistent("每日备注 ${note.date} 的日期无效")
        try {
            val normalized = normalizeDailyNote(note.content)
            if (normalized == null || normalized != note.content) {
                inconsistent("每日备注 ${note.date} 内容不规范")
            }
        } catch (error: RuntimeException) {
            inconsistent("每日备注 ${note.date}：${error.message.orEmpty()}")
        }
    }
}
