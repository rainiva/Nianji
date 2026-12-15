package com.app.nianji.presentation

/** 导航只传业务 id；每次重读后重新定位，删除或归档后不借用相邻项目。 */
fun statsTaskDetail(model: StatsPageModel, taskId: String): TaskSection? {
    val section = model.sections.firstOrNull { it.taskId == taskId } ?: return null
    if (section.sequence == null || section.chapters != null || section.scriptureId == null) return section
    return section.copy(chapters = statsTableDetail(model, section.scriptureId))
}

fun statsTableDetail(model: StatsPageModel, scriptureId: String): ChapterTable? {
    model.tables.firstOrNull { it.scriptureId == scriptureId }?.let { return it }
    return model.sections.firstOrNull { it.chapters != null && it.chapters.scriptureId == scriptureId }?.chapters
}
