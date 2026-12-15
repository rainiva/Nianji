package com.app.nianji.presentation

import com.app.nianji.application.DayTask
import com.app.nianji.application.DayView
import com.app.nianji.application.OffPlanReason
import com.app.nianji.application.RecordMode
import com.app.nianji.application.RowVersion
import com.app.nianji.application.SequenceStateView
import com.app.nianji.application.SubtaskValue
import com.app.nianji.domain.DEFAULT_DAY_START_HOUR
import com.app.nianji.domain.DailyCircles
import com.app.nianji.domain.DayStatus
import com.app.nianji.domain.LocalClock
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.TaskKind
import com.app.nianji.domain.dailyCircles
import com.app.nianji.domain.practiceDate
import com.app.nianji.domain.subtaskCircles
import com.app.nianji.domain.trimEcma
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

interface TodayReadPort {
    suspend fun today(): LocalDate
    suspend fun dayView(date: LocalDate): DayView
}

/** 与历史共用迟到结果/错误的屏障；连接服务、取修习日也属于本次读取。 */
class TodayRead {
    private val latest = LatestRead<DayView>()

    suspend fun read(connect: suspend () -> TodayReadPort): DayView? =
        latest.read {
            val port = connect()
            port.dayView(port.today())
        }
}

/** 本机时钟读数，含分钟；只用于显示日界提示。 */
data class ClockReading(
    val year: Int,
    val month: Int,
    val day: Int,
    val hour: Int,
    val minute: Int,
)

enum class LotusState {
    EMPTY,
    PARTIAL,
    FULL,
}

/** 一段文字；strong 为真时加粗（概览里的数字或状态），gold 为真时用金色。 */
data class TextPart(
    val text: String,
    val strong: Boolean,
    val gold: Boolean = false,
)

data class TodayHeader(
    val title: String,
    val weekLabel: String,
    val beforeCutoff: Boolean,
    val dateText: String,
    val hint: String?,
    val summaryLine: String?,
    val summaryParts: List<TextPart>,
    val summarySegments: List<List<TextPart>>,
    val allReached: Boolean,
    val allOffPlan: Boolean,
    val progressRatio: Float,
    val lotus: LotusState?,
    val lotusLabel: String?,
)

data class CircleRow(
    val startIndex: Int,
    val fills: List<Double>,
)

data class RowCircles(
    val segments: List<CircleRow>,
    val overflowText: String?,
)

/** 无子项分段时只在第六圈前分组，避免与子项目标的分段含义混淆。 */
fun circleGroupBefore(segments: List<CircleRow>, index: Int): Boolean =
    segments.size == 1 && segments[0].fills.size >= 6 && index == 5

enum class RowAction {
    RECORD_TARGET,
    OPEN_PANEL,
}

enum class ValueTone {
    NORMAL,
    MUTED,
    GOLD,
}

enum class TodayCardKind {
    COUNT,
    SEQUENTIAL,
    FIXED,
}

data class TaskRowModel(
    val taskId: String,
    val cardKind: TodayCardKind,
    val name: String,
    val nameNote: String?,
    val sequenceProgressText: String?,
    val sequenceProgressRatio: Float,
    val sequenceFinishedTag: String?,
    val fixedSource: String?,
    val valueText: String,
    val valueSuffix: String?,
    val valueTone: ValueTone,
    val circles: RowCircles?,
    val circleCount: Int,
    val inlineCircles: Boolean,
    val tallCard: Boolean,
    val note: String?,
    val circleNote: String?,
    val subtaskNote: String?,
    val scaleNote: String?,
    val primaryLabel: String?,
    val primaryAction: RowAction?,
    val recorded: Boolean,
    val reached: Boolean,
    val accessibilityText: String,
)

/** 行上“按目标记录”要写入的内容：数量写 quantity，有子任务时写 values。 */
data class TargetRecord(
    val mode: EntryMode,
    val quantity: Int,
    val values: List<SubtaskValue>,
)

private fun pad2(value: Int): String = value.toString().padStart(2, '0')

private fun round2(value: Double): Double = floor(value * 100.0 + 0.5) / 100.0

private fun lotusOf(recorded: Int, reached: Int, targeted: Int): LotusState {
    if (recorded == 0) return LotusState.EMPTY
    return if (targeted > 0 && reached == targeted) LotusState.FULL else LotusState.PARTIAL
}

private val LOTUS_LABELS: Map<LotusState, String> = mapOf(
    LotusState.EMPTY to "今天还没有记录",
    LotusState.PARTIAL to "今天已有记录",
    LotusState.FULL to "今天有目标的日课全部达标",
)

data class DaySummaryText(
    val line: String?,
    val parts: List<TextPart>,
    val segments: List<List<TextPart>>,
    val allReached: Boolean,
)

/** 折叠区标题：组内仅有暂停项时写“已暂停 · N 项”，含周期外或混合时写“不在计划内 · N 项”。 */
fun offPlanGroupTitle(tasks: List<DayTask>): String {
    val onlyPaused = tasks.isNotEmpty() && tasks.all { it.offPlanReason == OffPlanReason.PAUSED }
    return if (onlyPaused) "已暂停 · ${tasks.size} 项" else "不在计划内 · ${tasks.size} 项"
}

/** 今日页去双分母概览：“已记 X / Y · 达标 Z”或金色“已记 X / Y · 全部达标”；无计划内日课时返回空。 */
fun daySummary(view: DayView): DaySummaryText {
    val summary = view.summary
    val summaryParts = ArrayList<TextPart>()
    val segments = ArrayList<List<TextPart>>()
    val hasPlanned = view.tasks.isNotEmpty() && summary.total > 0
    val allReached = hasPlanned && summary.targeted > 0 && summary.reached == summary.targeted
    if (hasPlanned) {
        val recordedBase = listOf(
            TextPart("已记 ", strong = false),
            TextPart("${summary.recorded} / ${summary.total}", strong = true),
        )
        summaryParts.addAll(recordedBase)
        when {
            allReached -> {
                val done = TextPart("全部达标", strong = true, gold = true)
                summaryParts.add(TextPart(" · ", strong = false))
                summaryParts.add(done)
                segments.add(recordedBase + TextPart(" ·", strong = false))
                segments.add(listOf(done))
            }
            summary.targeted > 0 -> {
                val reached = TextPart("${summary.reached}", strong = true, gold = summary.reached > 0)
                summaryParts.add(TextPart(" · 达标 ", strong = false))
                summaryParts.add(reached)
                segments.add(recordedBase + TextPart(" ·", strong = false))
                segments.add(listOf(TextPart("达标 ", strong = false), reached))
            }
            else -> segments.add(recordedBase)
        }
    }
    return DaySummaryText(
        line = if (summaryParts.isEmpty()) null else summaryParts.joinToString("") { it.text },
        parts = summaryParts,
        segments = segments,
        allReached = allReached,
    )
}

/** 今日页第二行左侧农历入口文案：有斋日/纪念日时连写，长文案自然折行不截断。 */
fun todayLunarText(lunar: LunarLines): String =
    if (lunar.marks != null) "${lunar.lunar} · ${lunar.marks}" else lunar.lunar

/** 三档莲花；没有日课时不画，全在计划外或已暂停时保持静雅未达标态 EMPTY。今日页与桌面卡片共用。 */
fun dayLotus(view: DayView): LotusState? {
    if (view.tasks.isEmpty()) return null
    if (view.summary.total == 0) return LotusState.EMPTY
    return lotusOf(view.summary.recorded, view.summary.reached, view.summary.targeted)
}

data class TodayPreviewHead(
    val title: String,
    val weekLabel: String,
)

/** 冷启动首帧尚未读回权威修习日时按默认日界算出标题预览，避免先闪旧标题再跳成日期。 */
fun todayPreviewHead(now: ClockReading, dayStartHour: Int = DEFAULT_DAY_START_HOUR): TodayPreviewHead {
    val clock = LocalClock(now.year, now.month, now.day, now.hour)
    val calendar = practiceDate(clock, 0)
    val date = practiceDate(clock, dayStartHour)
    val week = weekday(date)
    return TodayPreviewHead(
        title = monthDay(date),
        weekLabel = if (calendar != date) "$week · 日界前" else week,
    )
}

/** 首帧布局测量前估算今日页双行页头高度（含状态栏安全区），避免首帧下方卡片错位跳动。 */
fun todayHeaderEstimate(safeAreaTop: Float, fontScale: Float): Float {
    val scale = min(CHROME_MAX_FONT_SCALE, max(1f, fontScale))
    val titleRow = max(48f, ceil(26f * scale * 1.35f))
    val noteLine = ceil(13f * max(1f, fontScale) * 1.35f)
    val secondRow = if (stackedAt(fontScale)) noteLine * 2f + 4f else noteLine
    return safeAreaTop + 12f + titleRow + 4f + secondRow + 8f
}

fun todayHeader(view: DayView, now: ClockReading): TodayHeader {
    val calendar = practiceDate(LocalClock(now.year, now.month, now.day, now.hour), 0)
    val beforeCutoff = calendar != view.date
    val dateMain = monthDay(view.date)
    val week = weekday(view.date)
    val weekLabel = if (beforeCutoff) "$week · 日界前" else week
    val hint = if (beforeCutoff) "凌晨 ${now.hour}:${pad2(now.minute)} · 仍记为 $dateMain" else null
    val summary = daySummary(view)
    val lotus = dayLotus(view)
    return TodayHeader(
        title = dateMain,
        weekLabel = weekLabel,
        beforeCutoff = beforeCutoff,
        dateText = "$dateMain $week",
        hint = hint,
        summaryLine = summary.line,
        summaryParts = summary.parts,
        summarySegments = summary.segments,
        allReached = summary.allReached,
        allOffPlan = view.tasks.isNotEmpty() && view.summary.total == 0,
        progressRatio = if (view.summary.total == 0) 0f else min(1f, view.summary.recorded.toFloat() / view.summary.total.toFloat()),
        lotus = lotus,
        lotusLabel = lotus?.let { LOTUS_LABELS.getValue(it) },
    )
}

private fun circlesOf(task: DayTask, target: Int): DailyCircles {
    if (task.subtasks.isNotEmpty() && task.mode != RecordMode.DIRECT) {
        return subtaskCircles(
            task.subtasks.map { it.target.toLong() },
            task.subtasks.map { it.actual?.toLong() },
        )
    }
    return dailyCircles(target.toLong(), task.actual)
}

private fun rowsOf(circles: DailyCircles): List<CircleRow> {
    val rows = ArrayList<CircleRow>(circles.segments.size)
    var start = 0
    for (segment in circles.segments) {
        val fills = ArrayList<Double>(segment.circles)
        for (i in 0 until segment.circles) {
            fills.add(round2(max(0.0, min(1.0, segment.filled - i.toDouble()))))
        }
        rows.add(CircleRow(startIndex = start, fills = fills))
        start += segment.circles
    }
    return rows
}

/** 记数圈的说明：“每圈 7 遍”；不分段且不整除时再加“末圈 1 遍”。新建日课的目标提示也用它。 */
fun circleParts(circles: DailyCircles, unit: String): List<String> {
    val parts = ArrayList<String>(2)
    parts.add("每圈 ${amount(circles.unit, unit)}".trimEcma())
    val last = if (circles.segments.size == 1) circles.segments[0].lastCircle else null
    if (last != null) parts.add("末圈 ${amount(last, unit)}".trimEcma())
    return parts
}

private fun circleWords(filled: Double): String {
    if (filled == floor(filled)) return " ${filled.toInt()} 圈"
    if (filled < 1.0) return "不到 1 圈"
    return " ${floor(filled).toInt()} 圈半"
}

private fun spoken(task: DayTask, circles: DailyCircles?): String {
    val name = if (task.kind == TaskKind.SEQUENTIAL) {
        "${task.name}，${sequenceNameNote(task, requireNotNull(task.sequence))}"
    } else {
        task.name
    }
    val value = if (task.actual == null) "未记录" else amount(task.actual!!, task.unit)
    if (task.target == null || circles == null) return "$name，$value，未设目标"
    var total = 0
    var filled = 0.0
    for (segment in circles.segments) {
        total += segment.circles
        filled += segment.filled
    }
    val ending = when {
        circles.overflow > 0L -> "目标 ${amount(task.target!!, task.unit)}，超 ${amount(circles.overflow, task.unit)}"
        task.status == DayStatus.REACHED -> "已达标"
        else -> "目标 ${amount(task.target!!, task.unit)}"
    }
    return "$name，进度${circleWords(round2(filled))}，共 $total 圈，$value，$ending"
}

private fun chapterRange(start: Int, quantity: Int, count: Int, unit: String): String {
    if (quantity == 1) return "第$start$unit"
    val end = ((start - 1 + quantity - 1) % count) + 1
    return "第$start～$end$unit"
}

private fun sequenceNote(task: DayTask, sequence: SequenceStateView): String {
    val day = sequence.day ?: return "续读 ${chapterLabel(sequence.nextChapter, sequence.nextChapterTitle, task.unit)}"
    return chapterRange(day.startChapter, day.quantity, sequence.chapterCount, task.unit)
}

private fun sequenceFinishedTag(sequence: SequenceStateView): String? {
    val day = sequence.day ?: return null
    if (day.booksCompletedOnDay <= 0L) return null
    return if (day.booksCompletedOnDay == 1L) "读完一部" else "读完 ${day.booksCompletedOnDay} 部"
}

private fun sequenceNameNote(task: DayTask, sequence: SequenceStateView): String =
    "第 ${sequence.totalBooks + 1L} 部 · ${sequence.progressChapters} / ${sequence.chapterCount} ${task.unit}"

private fun sequenceProgressText(sequence: SequenceStateView): String =
    "第 ${sequence.totalBooks + 1L} 部 ${sequence.progressChapters} / ${sequence.chapterCount}"

private fun fixedPrefix(task: DayTask): String? {
    val fixed = task.fixedChapter ?: return null
    return "${fixed.scriptureTitle} 第${fixed.ordinal}${fixed.segmentUnit}"
}

private fun subtaskDetailParts(task: DayTask): List<String> {
    val parts = ArrayList<String>()
    if (task.subtasks.isNotEmpty() && task.mode == RecordMode.DIRECT) parts.add("直接填总量")
    if (task.subtasks.isNotEmpty() && task.mode == RecordMode.SUBTASK) {
        for (line in task.subtasks) {
            val actualText = if (line.actual == null || line.actual == 0) "未填" else grouped(line.actual!!)
            parts.add("${line.name} $actualText")
        }
    }
    return parts
}

private fun countDetailParts(task: DayTask, circles: DailyCircles): List<String> =
    subtaskDetailParts(task) + circleParts(circles, task.unit)

private fun noteOf(task: DayTask, circles: DailyCircles?): String? {
    if (task.kind == TaskKind.SEQUENTIAL) return sequenceNote(task, requireNotNull(task.sequence))
    val parts = ArrayList<String>()
    fixedPrefix(task)?.let { parts.add(it) }
    if (circles == null) return if (parts.isEmpty()) null else parts.joinToString(" · ")
    parts.addAll(countDetailParts(task, circles))
    return parts.joinToString(" · ")
}

private fun circleCountOf(circles: DailyCircles?): Int =
    circles?.segments?.sumOf { it.circles } ?: 0

fun taskRow(task: DayTask): TaskRowModel {
    val target = task.target
    val circles = target?.let { circlesOf(task, it) }
    val reached = task.status == DayStatus.REACHED
    val cardKind = when {
        task.kind == TaskKind.SEQUENTIAL -> TodayCardKind.SEQUENTIAL
        task.fixedChapter != null -> TodayCardKind.FIXED
        else -> TodayCardKind.COUNT
    }
    var valueText = "未记录"
    var valueSuffix: String? = null
    var valueTone = ValueTone.MUTED
    var primaryLabel: String? = null
    var primaryAction: RowAction? = null
    val actual = task.actual
    if (actual == null) {
        primaryLabel = when {
            task.kind == TaskKind.SEQUENTIAL -> "记录${task.unit}数"
            target == null -> "记录"
            else -> "记 ${amount(target, task.unit)}"
        }
        primaryAction = if (task.kind == TaskKind.SEQUENTIAL || target == null) {
            RowAction.OPEN_PANEL
        } else {
            RowAction.RECORD_TARGET
        }
    } else if (reached) {
        valueText = amount(actual, task.unit)
        valueSuffix = "· 已达标"
        valueTone = ValueTone.GOLD
    } else {
        valueText = grouped(actual)
        valueSuffix = if (target == null) task.unit else "/ ${amount(target, task.unit)}"
        valueTone = ValueTone.NORMAL
    }
    val rowCircles = circles?.let {
        RowCircles(
            segments = rowsOf(it),
            overflowText = if (it.overflow > 0L) "+${amount(it.overflow, task.unit)}" else null,
        )
    }
    val circleCount = circleCountOf(circles)
    val hasSubtasks = task.subtasks.isNotEmpty()
    val hasOverflow = rowCircles?.overflowText != null
    val inlineCircles = cardKind == TodayCardKind.FIXED && circleCount in 2..5 && !hasSubtasks && !hasOverflow
    val fixedWrappedCircles = cardKind == TodayCardKind.FIXED &&
        (circleCount >= 6 || hasSubtasks || (circleCount >= 2 && hasOverflow))
    val tallCard = cardKind == TodayCardKind.SEQUENTIAL || fixedWrappedCircles
    val seq = if (task.kind == TaskKind.SEQUENTIAL) requireNotNull(task.sequence) else null
    val sequenceProgressRatio = if (seq != null && seq.chapterCount > 0) {
        max(0f, min(1f, seq.progressChapters.toFloat() / seq.chapterCount.toFloat()))
    } else {
        0f
    }
    val circleNote = if (cardKind == TodayCardKind.COUNT && circles != null) {
        countDetailParts(task, circles).joinToString(" · ")
    } else {
        null
    }
    val subtaskParts = if (cardKind == TodayCardKind.COUNT && circles != null) subtaskDetailParts(task) else emptyList()
    val subtaskNote = if (subtaskParts.isNotEmpty()) subtaskParts.joinToString(" · ") else null
    val scaleNote = if (cardKind == TodayCardKind.COUNT && circles != null) {
        circleParts(circles, task.unit).joinToString(" · ")
    } else {
        null
    }
    return TaskRowModel(
        taskId = task.taskId,
        cardKind = cardKind,
        name = task.name,
        nameNote = seq?.let { sequenceNameNote(task, it) },
        sequenceProgressText = seq?.let { sequenceProgressText(it) },
        sequenceProgressRatio = sequenceProgressRatio,
        sequenceFinishedTag = seq?.let { sequenceFinishedTag(it) },
        fixedSource = fixedPrefix(task),
        valueText = valueText,
        valueSuffix = valueSuffix,
        valueTone = valueTone,
        circles = rowCircles,
        circleCount = circleCount,
        inlineCircles = inlineCircles,
        tallCard = tallCard,
        note = noteOf(task, circles),
        circleNote = circleNote,
        subtaskNote = subtaskNote,
        scaleNote = scaleNote,
        primaryLabel = primaryLabel,
        primaryAction = primaryAction,
        recorded = actual != null,
        reached = reached,
        accessibilityText = spoken(task, circles),
    )
}

/** 行上的“按目标记录”：没有子任务写目标总量，有子任务把各子项填为各自目标。 */
fun targetRecord(task: DayTask): TargetRecord {
    val target = requireNotNull(task.target) { "Recording the goal needs a daily goal" }
    val values = task.subtasks.map { line -> SubtaskValue(key = line.key, quantity = line.target) }
    return TargetRecord(
        mode = if (values.isNotEmpty()) EntryMode.SUBTASK else EntryMode.DIRECT,
        quantity = target,
        values = values,
    )
}

/** “按目标记录”之后的撤销停留时长。 */
const val QUICK_UNDO_MS: Long = 4000L
const val QUICK_UNDO_ACCESSIBLE_MS: Long = 8000L

data class QuickUndo(
    val taskId: String,
    val date: LocalDate,
    val version: RowVersion,
    val name: String,
    val amountText: String,
)

fun quickUndoOf(task: DayTask, date: LocalDate, version: RowVersion): QuickUndo {
    val target = requireNotNull(task.target) { "Recording the goal needs a daily goal" }
    return QuickUndo(
        taskId = task.taskId,
        date = date,
        version = version,
        name = task.name,
        amountText = amount(target, task.unit),
    )
}

/** 撤销条的整句：大字号折行显示与读屏都用它。 */
fun quickUndoText(undo: QuickUndo): String = "已记 ${undo.name} ${undo.amountText}"
