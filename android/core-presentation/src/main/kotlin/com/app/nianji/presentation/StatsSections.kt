package com.app.nianji.presentation

import com.app.nianji.application.ChapterSources
import com.app.nianji.application.FixedChapterStats
import com.app.nianji.application.ScriptureStats
import com.app.nianji.application.SequenceStats
import com.app.nianji.application.StatsView
import com.app.nianji.application.TaskStats
import com.app.nianji.domain.ROW_GOAL_LIMIT
import com.app.nianji.domain.TaskKind
import com.app.nianji.domain.YearAmount
import com.app.nianji.domain.archivedPondCount
import com.app.nianji.domain.everReached
import com.app.nianji.domain.goalProgress
import com.app.nianji.domain.lotusGrowthForDays
import com.app.nianji.domain.lotusGrowthForGoal
import com.app.nianji.domain.sequenceGoalProgress
import com.app.nianji.domain.sequentialCircles
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

/** 长期目标的进度写法：SHARE 为“已完成 x%”，COUNT（目标不超过 30）为“已完成 N / M 单位”，NONE 为没设目标。 */
enum class GoalProgress {
    SHARE,
    COUNT,
    NONE,
}

/** 数量详情页“年度累计”条列项（年份倒序，从新到旧）。 */
data class YearRow(
    val year: Int,
    val label: String,
    val value: String,
)

data class GoalPart(
    val progress: GoalProgress,
    val reached: Boolean,
    val facts: List<String>,
    val heroSubText: String,
    val baselineFooterText: String,
    val periodText: String,
    val thisYearValue: String,
    val thisMonthValue: String,
    val recordedDaysText: String,
    val yearRows: List<YearRow>,
    val accessibility: String,
)

/** 统计页单朵莲花的状态模型：按 1～6 档开合显示，图只表示大概，准确数字一律看文字。 */
data class LotusFigure(
    val stage: Int,
    val subProgress: Double,
    val totalGrowth: Double,
    val gold: Boolean,
    val hasGoal: Boolean,
)

data class ExplanationItem(
    val term: String,
    val text: String,
)

data class CompletionLine(
    val book: String,
    val date: String,
)

data class SequencePart(
    val detailHeading: String,
    val detailProgressText: String,
    val roundCountText: String,
    val roundRatio: Float,
    val nextText: String,
    val listProgressText: String,
    val compactProgressText: String,
    val split: String,
    val goalText: String,
    val reached: Boolean,
    val firstOrdinal: Int,
    val circles: Int,
    val filled: Int,
    val windowText: String,
    val accessibility: String,
    val completions: List<CompletionLine>,
)

data class ChapterRow(
    val ordinal: String,
    val title: String,
    val sequential: Long,
    val fixed: Long,
    val free: Long,
    val total: Long,
    val sourceSegments: List<String>,
)

/** 各品次数表稳定行键：包含序号、品名与四列数字。 */
fun chapterRowKey(row: ChapterRow, index: Int): String =
    "$index|${row.ordinal}|${row.title}|${row.sequential}|${row.fixed}|${row.free}|${row.total}"

data class ChapterTable(
    val scriptureId: String,
    val title: String,
    val sectionHeading: String,
    val unit: String,
    val note: String,
    val rows: List<ChapterRow>,
)

data class TaskSection(
    val scriptureId: String?,
    val longGoalText: String,
    val fixedChapter: FixedChapterStats?,
    val taskId: String,
    val name: String,
    val headNote: String,
    val value: String,
    val unit: String,
    val recordedDays: Int,
    val reachedText: String,
    val newGoalAction: Boolean,
    val goal: GoalPart?,
    val sequence: SequencePart?,
    val chapters: ChapterTable?,
    val lotus: LotusFigure,
)

data class ArchivedLine(
    val taskId: String,
    val name: String,
    val value: String,
    val note: String,
    val stage: Int,
    val gold: Boolean,
)

/** 主页莲池与整屏「莲池画卷」共用的单朵活跃莲花卡片项。 */
data class PondLotusItem(
    val taskId: String,
    val name: String,
    val value: String,
    val note: String,
    val noteGold: Boolean,
    val noteGoldTag: String,
    val stage: Int,
    val subProgress: Double,
    val totalGrowth: Double,
    val gold: Boolean,
)

data class StatsPageModel(
    val empty: Boolean,
    val daysText: List<TextPart>,
    val daysSegments: List<List<TextPart>>,
    val goldCount: Int,
    val goldSummaryText: String,
    val pondSummaryText: String,
    val explanation: List<ExplanationItem>,
    val explanationNote: String,
    val sections: List<TaskSection>,
    val pondLotuses: List<PondLotusItem>,
    val archivedStages: List<Int>,
    val tables: List<ChapterTable>,
    val archived: List<ArchivedLine>,
)

private const val REACHED_TEXT: String = "已达长期目标，继续累计"
private val STATS_EXPLANATION: List<ExplanationItem> = listOf(
    ExplanationItem("记录天", "记了任一项日课或自由选品的一天。"),
    ExplanationItem("全达标天", "设了目标的日课全部达标的一天。不计连续天数。"),
    ExplanationItem("有长期目标的莲花", "按累计进度分六档开合，达标后玉瓣染淡金并定格。"),
    ExplanationItem("没设长期目标的莲花", "按记过的天数由花苞渐开至盛放，不转淡金。"),
)
private const val STATS_EXPLANATION_NOTE: String = "图只表示大概，准确数字看文字。"
private const val STATS_CHAPTER_NOTE: String = "三种来源分开统计，仅作参考，不能折算成完整部数；不含使用前的部数。"

private fun doneShareText(total: Long, goal: Long): String {
    val percent = total.toDouble() * 100.0 / goal.toDouble()
    if (percent > 0.0 && percent < 1.0) return "已完成不到 1%"
    return "已完成 ${floor(min(percent, 100.0)).toInt()}%"
}

private fun goalProgressText(task: TaskStats, goal: Long): String =
    if (goal <= ROW_GOAL_LIMIT.toLong()) {
        "已完成 ${grouped(task.total)} / ${amount(goal, task.unit)}"
    } else {
        doneShareText(task.total, goal)
    }

private fun amountIn(years: List<YearAmount>, year: Int): Long =
    years.firstOrNull { it.year == year }?.amount ?: 0L

/** 统一一课一莲：有长期目标按比例分 6 档、曾圆满定格染淡金；无长期目标且未曾圆满按记录天数分前 5 档、永不转金。 */
fun lotusFigureOf(task: TaskStats): LotusFigure {
    val goal = task.longGoal
    val reached = everReached(goal, task.total, task.replacedGoals)
    if (reached) {
        return LotusFigure(stage = 6, subProgress = 1.0, totalGrowth = 1.0, gold = true, hasGoal = goal != null)
    }
    if (goal != null) {
        val seq = task.sequence
        val progress = if (seq != null) {
            sequenceGoalProgress(task.total, seq.progressChapters, seq.chapterCount, goal)
        } else {
            goalProgress(task.total, goal)
        }
        val growth = lotusGrowthForGoal(progress, reached = false)
        return LotusFigure(
            stage = growth.stage,
            subProgress = growth.subProgress,
            totalGrowth = growth.totalGrowth,
            gold = false,
            hasGoal = true,
        )
    }
    val growth = lotusGrowthForDays(task.recordedDays)
    return LotusFigure(
        stage = growth.stage,
        subProgress = growth.subProgress,
        totalGrowth = growth.totalGrowth,
        gold = false,
        hasGoal = false,
    )
}

private fun goalShortShare(total: Long, goal: Long): String {
    val percent = total.toDouble() * 100.0 / goal.toDouble()
    if (percent > 0.0 && percent < 1.0) return "不到 1%"
    return "${floor(min(percent, 100.0)).toInt()}%"
}

private fun goalPart(task: TaskStats, year: Int): GoalPart {
    val facts = ArrayList<String>(2)
    var progress = GoalProgress.NONE
    var reached = false
    var accessibility = ""
    var heroSubText = ""
    var baselineFooterText = ""
    val longGoal = task.longGoal
    if (longGoal != null) {
        reached = task.total >= longGoal
        progress = if (longGoal <= ROW_GOAL_LIMIT.toLong()) GoalProgress.COUNT else GoalProgress.SHARE
        val progressText = goalProgressText(task, longGoal)
        facts.add(progressText)
        accessibility = "$progressText，累计 ${amount(task.total, task.unit)}，长期目标 ${amount(longGoal, task.unit)}"
        heroSubText = when {
            reached -> "目标 ${amount(longGoal, task.unit)} · 已达成"
            longGoal <= ROW_GOAL_LIMIT.toLong() -> "目标 ${amount(longGoal, task.unit)} · ${grouped(task.total)} / ${grouped(longGoal)}"
            else -> "目标 ${amount(longGoal, task.unit)} · ${goalShortShare(task.total, longGoal)}"
        }
        if (task.baseline > 0L) {
            baselineFooterText = "总累计含使用前 ${amount(task.baseline, task.unit)}"
        }
    } else if (task.baseline > 0L) {
        heroSubText = "含使用前 ${amount(task.baseline, task.unit)}"
    } else if (task.recordedDays == 0) {
        heroSubText = "尚未记录"
    }
    if (task.baseline > 0L) facts.add("含使用前 ${amount(task.baseline, task.unit)}")
    val thisYear = amountIn(task.yearAmounts, year)
    val yearRows = ArrayList<YearRow>()
    for (i in task.yearAmounts.lastIndex downTo 0) {
        val item = task.yearAmounts[i]
        if (item.amount > 0L) {
            yearRows.add(YearRow(year = item.year, label = "${item.year} 年", value = amount(item.amount, task.unit)))
        }
    }
    return GoalPart(
        progress = progress,
        reached = reached,
        facts = facts,
        heroSubText = heroSubText,
        baselineFooterText = baselineFooterText,
        periodText = "本年 ${amount(thisYear, task.unit)} · 本月 ${amount(task.monthAmount, task.unit)}",
        thisYearValue = amount(thisYear, task.unit),
        thisMonthValue = amount(task.monthAmount, task.unit),
        recordedDaysText = if (task.recordedDays > 0) "已记录 ${grouped(task.recordedDays)} 天" else "尚未记录",
        yearRows = yearRows,
        accessibility = accessibility,
    )
}

private fun sequencePart(task: TaskStats, sequence: SequenceStats): SequencePart {
    val counts = sequentialCircles(sequence.chapterCount, sequence.progressChapters)
    val split = if (task.baseline > 0L) {
        "使用前 ${amount(task.baseline, "部")} + 本应用 ${amount(sequence.newBooks, "部")}"
    } else {
        "本应用 ${amount(sequence.newBooks, "部")}"
    }
    val roundCountText = "${grouped(sequence.progressChapters)} / ${grouped(sequence.chapterCount)} ${task.unit}"
    val roundRatio = if (sequence.chapterCount > 0) {
        max(0f, min(1f, sequence.progressChapters.toFloat() / sequence.chapterCount.toFloat()))
    } else {
        0f
    }
    val nextBook = task.total + 1L
    val round = "第 ${grouped(nextBook)} 部读到 $roundCountText"
    val next = "续读 ${chapterLabel(sequence.nextChapter, sequence.nextChapterTitle, task.unit)}"
    val completions = ArrayList<CompletionLine>(sequence.completions.size)
    for (i in sequence.completions.lastIndex downTo 0) {
        val c = sequence.completions[i]
        completions.add(CompletionLine(book = "第 ${grouped(c.book)} 部", date = "${monthDay(c.date)} 完成"))
    }
    return SequencePart(
        detailHeading = "第 ${grouped(nextBook)} 部 · 本轮进度",
        detailProgressText = "$roundCountText · $next",
        roundCountText = roundCountText,
        roundRatio = roundRatio,
        nextText = next,
        listProgressText = "第 ${grouped(nextBook)} 部 · $roundCountText",
        compactProgressText = "第 ${grouped(nextBook)} 部 ${grouped(sequence.progressChapters)} / ${grouped(sequence.chapterCount)}",
        split = split,
        goalText = if (task.longGoal == null) "" else "已完成 ${grouped(task.total)} / ${amount(task.longGoal!!, "部")}",
        reached = task.longGoal != null && task.total >= task.longGoal!!,
        firstOrdinal = counts.firstOrdinal,
        circles = counts.circles,
        filled = counts.filled,
        windowText = if (counts.circles < sequence.chapterCount) {
            "这一段：第${counts.firstOrdinal}～${counts.firstOrdinal + counts.circles - 1}${task.unit}"
        } else {
            ""
        },
        accessibility = "$round，$next",
        completions = completions,
    )
}

/** 生成列表与画卷小笺共用的进度说明（单一真源）。 */
fun sectionNoteText(section: TaskSection): String {
    val goal = section.goal
    val sequence = section.sequence
    var note = when {
        sequence != null -> when {
            section.reachedText.isNotEmpty() -> section.reachedText
            section.longGoalText.isNotEmpty() -> "目标 ${section.longGoalText} · ${sequence.compactProgressText}"
            else -> sequence.listProgressText
        }
        section.reachedText.isNotEmpty() -> section.reachedText
        goal != null && goal.progress == GoalProgress.SHARE -> goal.heroSubText
        goal != null && goal.progress == GoalProgress.COUNT -> goal.facts[0]
        else -> "记过 ${grouped(section.recordedDays)} 天"
    }
    val fixed = section.fixedChapter
    if (fixed != null) {
        val context = "${fixed.scriptureTitle} 第${grouped(fixed.ordinal)}${fixed.unit}"
        note = "$context · $note"
    }
    return note
}

/** 曾达成旧长期目标但当前新目标尚未达成时给出淡金尾注“曾圆满”。 */
fun sectionGoldTag(section: TaskSection): String =
    if (section.lotus.gold && !section.newGoalAction) "曾圆满" else ""

private fun taskSection(task: TaskStats, year: Int): TaskSection {
    var goal: GoalPart? = null
    var sequence: SequencePart? = null
    val reached: Boolean
    val unit: String
    if (task.kind == TaskKind.SEQUENTIAL) {
        sequence = sequencePart(task, requireNotNull(task.sequence))
        reached = sequence.reached
        unit = "部"
    } else {
        goal = goalPart(task, year)
        reached = goal.reached
        unit = task.unit
    }
    return TaskSection(
        scriptureId = task.scriptureId,
        longGoalText = if (task.longGoal == null) "" else amount(task.longGoal!!, unit),
        fixedChapter = task.fixedChapter,
        taskId = task.taskId,
        name = task.name,
        headNote = "",
        value = grouped(task.total),
        unit = unit,
        recordedDays = task.recordedDays,
        reachedText = if (reached) REACHED_TEXT else "",
        newGoalAction = reached,
        goal = goal,
        sequence = sequence,
        chapters = null,
        lotus = lotusFigureOf(task),
    )
}

private fun chapterTable(scripture: ScriptureStats): ChapterTable {
    val rows = scripture.chapters.map { chapter: ChapterSources ->
        ChapterRow(
            ordinal = if (chapter.title == "第${chapter.ordinal}${scripture.segmentUnit}") "" else "第${chapter.ordinal}${scripture.segmentUnit}",
            title = chapter.title,
            sequential = chapter.sequential,
            fixed = chapter.fixed,
            free = chapter.free,
            total = chapter.total,
            sourceSegments = listOf(
                "顺序 ${grouped(chapter.sequential)} ·",
                "固定 ${grouped(chapter.fixed)} ·",
                "自由 ${grouped(chapter.free)} ·",
                "合计 ${grouped(chapter.total)}",
            ),
        )
    }
    return ChapterTable(
        scriptureId = scripture.scriptureId,
        title = "${scripture.title}各${scripture.segmentUnit}次数",
        sectionHeading = "各${scripture.segmentUnit}次数",
        unit = scripture.segmentUnit,
        note = STATS_CHAPTER_NOTE,
        rows = rows,
    )
}

private fun archivedLine(task: TaskStats): ArchivedLine {
    val unit = if (task.kind == TaskKind.SEQUENTIAL) "部" else task.unit
    val goal = if (task.longGoal == null) "未设长期目标" else "长期目标 ${amount(task.longGoal!!, unit)}"
    val lotus = lotusFigureOf(task)
    return ArchivedLine(
        taskId = task.taskId,
        name = task.name,
        value = amount(task.total, unit),
        note = "${monthDay(requireNotNull(task.archivedFrom))}起归档 · $goal",
        stage = lotus.stage,
        gold = lotus.gold,
    )
}

private fun pondSummary(activeCount: Int, archivedCount: Int): String {
    val parts = ArrayList<String>(2)
    if (activeCount > 0) parts.add("${grouped(activeCount)} 项在修")
    if (archivedCount > 0) parts.add("${grouped(archivedCount)} 项已归档")
    return parts.joinToString(" · ")
}

/** 首帧布局测量前估算统计页双行页头高度（含状态栏安全区与统计天数副行）。 */
fun statsHeaderEstimate(safeAreaTop: Float, fontScale: Float): Float {
    val scale = min(CHROME_MAX_FONT_SCALE, max(1f, fontScale))
    val titleRow = max(48f, ceil(26f * scale * 1.35f))
    val line = max(24f, ceil(13f * max(1f, fontScale) * 1.35f))
    val daysRow = if (stackedAt(fontScale)) line * 2f else line
    return safeAreaTop + 12f + titleRow + 4f + daysRow + 8f
}

/** 顺序与经典列表均沿用服务顺序；每部经的表只归第一项未归档顺序通读所有。 */
fun statsPage(view: StatsView): StatsPageModel {
    val rawSections = ArrayList<TaskSection>()
    val tables = ArrayList<ChapterTable>()
    val archived = ArrayList<ArchivedLine>()
    val ownerIndexByScripture = HashMap<String, Int>()

    for (task in view.tasks) {
        if (task.archived) {
            archived.add(archivedLine(task))
        } else {
            val section = taskSection(task, view.year)
            val idx = rawSections.size
            rawSections.add(section)
            if (task.kind == TaskKind.SEQUENTIAL && task.scriptureId != null && !ownerIndexByScripture.containsKey(task.scriptureId)) {
                ownerIndexByScripture[task.scriptureId!!] = idx
            }
        }
    }
    for (scripture in view.scriptures) {
        val table = chapterTable(scripture)
        val ownerIdx = ownerIndexByScripture[scripture.scriptureId]
        if (ownerIdx == null) {
            tables.add(table)
        } else {
            rawSections[ownerIdx] = rawSections[ownerIdx].copy(chapters = table)
        }
    }

    val pondLotuses = rawSections.map { section ->
        PondLotusItem(
            taskId = section.taskId,
            name = section.name,
            value = "${section.value} ${section.unit}",
            note = sectionNoteText(section),
            noteGold = section.newGoalAction,
            noteGoldTag = sectionGoldTag(section),
            stage = section.lotus.stage,
            subProgress = section.lotus.subProgress,
            totalGrowth = section.lotus.totalGrowth,
            gold = section.lotus.gold,
        )
    }
    val goldCount = rawSections.count { it.lotus.gold }
    val archivedStages = archived.take(archivedPondCount(archived.size)).map { it.stage }
    val daysSegments = listOf(
        listOf(
            TextPart("记录 ", strong = false),
            TextPart(grouped(view.recordedDays), strong = true),
            TextPart(" 天 ·", strong = false),
        ),
        listOf(
            TextPart("全达标 ", strong = false),
            TextPart(grouped(view.reachedDays), strong = true),
            TextPart(" 天", strong = false),
        ),
    )
    val daysText = daysSegments[0] + TextPart(" ", strong = false) + daysSegments[1]
    return StatsPageModel(
        empty = view.tasks.isEmpty() && view.scriptures.isEmpty(),
        daysText = daysText,
        daysSegments = daysSegments,
        goldCount = goldCount,
        goldSummaryText = if (goldCount > 0) "已圆满 ${grouped(goldCount)} 项" else "",
        pondSummaryText = pondSummary(rawSections.size, archived.size),
        explanation = STATS_EXPLANATION,
        explanationNote = STATS_EXPLANATION_NOTE,
        sections = rawSections,
        pondLotuses = pondLotuses,
        archivedStages = archivedStages,
        tables = tables,
        archived = archived,
    )
}
