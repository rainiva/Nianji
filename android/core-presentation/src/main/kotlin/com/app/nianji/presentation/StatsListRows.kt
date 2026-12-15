package com.app.nianji.presentation

enum class StatsListRowKind {
    TASK,
    TABLE,
    ARCHIVED,
}

data class StatsListRow(
    val kind: StatsListRowKind,
    val key: String,
    val taskId: String,
    val scriptureId: String,
    val title: String,
    val value: String,
    val note: String,
    val noteGold: Boolean,
    val noteGoldTag: String,
    val muted: Boolean,
)

private fun statsTaskRow(section: TaskSection): StatsListRow {
    val sequence = section.sequence
    val zeroProgress = section.value == "0" && (sequence == null || sequence.filled == 0)
    return StatsListRow(
        kind = StatsListRowKind.TASK,
        key = "task:${section.taskId}",
        taskId = section.taskId,
        scriptureId = "",
        title = section.name,
        value = "${section.value} ${section.unit}",
        note = sectionNoteText(section),
        noteGold = section.newGoalAction,
        noteGoldTag = sectionGoldTag(section),
        muted = zeroProgress,
    )
}

/** 独立各品表没有顺序通读，说明按实际记过的来源写，不说两者都有。 */
fun tableSourceNote(table: ChapterTable): String {
    val fixed = table.rows.any { it.fixed > 0L }
    val free = table.rows.any { it.free > 0L }
    if (fixed && free) return "固定品与自由选品"
    if (fixed) return "只有固定品"
    return if (free) "只有自由选品" else "固定品或自由选品"
}

/** 保留服务的日课顺序；独立各品表随后，非空归档入口始终在最后。 */
fun statsListRows(model: StatsPageModel): List<StatsListRow> {
    val rows = ArrayList<StatsListRow>(model.sections.size + model.tables.size + 1)
    for (section in model.sections) rows.add(statsTaskRow(section))
    for (table in model.tables) {
        rows.add(
            StatsListRow(
                kind = StatsListRowKind.TABLE,
                key = "table:${table.scriptureId}",
                taskId = "",
                scriptureId = table.scriptureId,
                title = table.title,
                value = "",
                note = tableSourceNote(table),
                noteGold = false,
                noteGoldTag = "",
                muted = false,
            ),
        )
    }
    if (model.archived.isNotEmpty()) {
        rows.add(
            StatsListRow(
                kind = StatsListRowKind.ARCHIVED,
                key = "archived",
                taskId = "",
                scriptureId = "",
                title = "已归档",
                value = "${grouped(model.archived.size)} 项",
                note = "",
                noteGold = false,
                noteGoldTag = "",
                muted = true,
            ),
        )
    }
    return rows
}
