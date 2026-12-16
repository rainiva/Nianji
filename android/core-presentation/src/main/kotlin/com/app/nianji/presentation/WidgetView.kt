package com.app.nianji.presentation

import com.app.nianji.application.ColorMode
import com.app.nianji.application.DayQueryService
import com.app.nianji.application.DayTask
import com.app.nianji.application.DayView
import com.app.nianji.application.LunarPort
import com.app.nianji.application.SqlReadDatabase
import com.app.nianji.application.TodayPort
import com.app.nianji.application.readSettings
import com.app.nianji.domain.DayStatus
import com.app.nianji.domain.LocalClock
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.TaskKind
import com.app.nianji.domain.minutesUntilNextDayStart
import com.app.nianji.domain.practiceDate
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** 中卡（2×4）最多列 2 项待办，保证每栏字大、行稳、点得准。 */
const val WIDGET_ROWS: Int = 2

/** 卡片上按目标记录：一点即记，约 4 秒内原地可撤销。 */
const val WIDGET_UNDO_LABEL: String = "撤销"

/** 卡片上残留的“撤销”超过该上限再点也不删，只刷新卡片（防止系统冻结进程后误删）。 */
const val WIDGET_UNDO_MAX_AGE_MS: Long = 10_000L

/** 定时换日刷新最短等待分钟数；过日界后再多等 1 分钟，避免刷早落回前一天。 */
const val WIDGET_MIN_REFRESH_MINUTES: Int = 5

private const val WIDGET_TITLE: String = "今日日课"

data class WidgetRow(
    val taskId: String,
    val name: String,
    val subtitle: String,
    val valueText: String,
    val valueSuffix: String?,
    val tone: ValueTone,
    val accessibilityText: String,
    val recordLabel: String?,
    val actionLabel: String,
)

/** 卡片上刚按目标记下、还能撤销的那一项（仅展示；撤销所需的行版本保留在应用进程中）。 */
data class WidgetUndo(
    val taskId: String,
    val name: String,
    val amountText: String,
)

data class WidgetCard(
    val unavailable: Boolean,
    val date: LocalDate,
    val undo: WidgetUndo?,
    val empty: Boolean,
    val emptyText: String?,
    val title: String,
    val dateText: String,
    val lotus: LotusState?,
    val allReached: Boolean,
    val countText: String,
    val recorded: Int,
    val total: Int,
    val reachedSummary: String?,
    val smallSummary: String,
    val mediumSummary: String,
    val mediumStatus: String,
    val rows: List<WidgetRow>,
    val overflowText: String?,
    val next: WidgetRow?,
    val nextNote: String?,
    val remainingText: String?,
    val accessibilityText: String,
)

data class WidgetSnapshot(
    val card: WidgetCard,
    val colorMode: ColorMode,
    val refreshMinutes: Int,
)

data class PendingCardUndo(
    val undo: QuickUndo,
    val recordedAtMs: Long,
)

data class WidgetRecordRequest(
    val taskId: String,
    val date: LocalDate,
)

/** 桌面卡片一点即记前的守卫：卡片仍是今天且该项在今天计划内仍可按目标直记时才返回它。 */
fun cardRecordTask(today: LocalDate, cardDate: LocalDate, view: DayView?, taskId: String): DayTask? {
    if (today != cardDate || view == null || taskId.isEmpty()) return null
    val task = view.tasks.firstOrNull { it.taskId == taskId } ?: return null
    if (task.archived || !task.planned || taskRow(task).primaryAction != RowAction.RECORD_TARGET) return null
    return task
}

private fun placeholder(
    unavailable: Boolean,
    emptyText: String,
    date: LocalDate,
    dateText: String,
    spoken: String,
): WidgetCard = WidgetCard(
    unavailable = unavailable,
    date = date,
    undo = null,
    empty = true,
    emptyText = emptyText,
    title = WIDGET_TITLE,
    dateText = dateText,
    lotus = null,
    allReached = false,
    countText = "",
    recorded = 0,
    total = 0,
    reachedSummary = null,
    smallSummary = "",
    mediumSummary = "",
    mediumStatus = "",
    rows = emptyList(),
    overflowText = null,
    next = null,
    nextNote = null,
    remainingText = null,
    accessibilityText = spoken,
)

private fun rowSubtitle(task: DayTask, today: TaskRowModel): String {
    if (today.primaryAction == RowAction.RECORD_TARGET) {
        return "目标 ${amount(requireNotNull(task.target), task.unit)}"
    }
    if (task.kind == TaskKind.SEQUENTIAL && task.actual == null) {
        return today.note ?: "顺序通读"
    }
    if (task.actual == null) return "未记录"
    return if (today.valueSuffix == null) {
        "已记 ${today.valueText}"
    } else {
        "已记 ${today.valueText} ${today.valueSuffix}"
    }
}

private fun rowActionLabel(task: DayTask, today: TaskRowModel): String {
    if (today.primaryAction == RowAction.RECORD_TARGET && today.primaryLabel != null) return today.primaryLabel
    if (task.kind == TaskKind.SEQUENTIAL) return "记录品数"
    if (task.actual != null) return "继续记录"
    return "记录"
}

private fun rowOf(task: DayTask): WidgetRow {
    val today = taskRow(task)
    val recordLabel = if (today.primaryAction == RowAction.RECORD_TARGET) today.primaryLabel else null
    return WidgetRow(
        taskId = today.taskId,
        name = today.name,
        subtitle = rowSubtitle(task, today),
        valueText = today.valueText,
        valueSuffix = today.valueSuffix,
        tone = today.valueTone,
        accessibilityText = today.accessibilityText,
        recordLabel = recordLabel,
        actionLabel = rowActionLabel(task, today),
    )
}

/** 中卡智能递补队列：可一键直记未记 → 其余未记 → 已记录未达标，各梯队保持今日页顺序，最多取 WIDGET_ROWS 项。 */
private fun mediumSlots(tasks: List<DayTask>): List<DayTask> {
    val oneTap = ArrayList<DayTask>()
    val otherUnrecorded = ArrayList<DayTask>()
    val partial = ArrayList<DayTask>()
    for (task in tasks) {
        when {
            taskRow(task).primaryAction == RowAction.RECORD_TARGET -> oneTap.add(task)
            task.actual == null -> otherUnrecorded.add(task)
            task.target != null && task.status != DayStatus.REACHED -> partial.add(task)
        }
    }
    return (oneTap + otherUnrecorded + partial).take(WIDGET_ROWS)
}

private fun overflowOf(hidden: List<DayTask>): String? {
    if (hidden.isEmpty()) return null
    val unrecorded = hidden.count { it.actual == null }
    return if (unrecorded == 0) {
        "另 ${hidden.size} 项"
    } else {
        "另 ${hidden.size} 项 · $unrecorded 项未记录"
    }
}

/** 由今日页同一份 DayView 算出 2×2 与 2×4 共用的桌面卡片模型（只含计划内日课，不含自由选品）。 */
fun widgetCard(view: DayView?): WidgetCard {
    if (view == null) return placeholder(unavailable = true, emptyText = "打开念迹", date = "", dateText = "", spoken = "念迹，打开念迹")
    val dateText = monthDay(view.date)
    if (view.tasks.isEmpty()) {
        return placeholder(
            unavailable = false,
            emptyText = "从一项日课开始",
            date = view.date,
            dateText = dateText,
            spoken = "$WIDGET_TITLE，从一项日课开始",
        )
    }
    val plannedTasks = view.tasks.filter { it.planned }
    if (plannedTasks.isEmpty()) {
        return placeholder(
            unavailable = false,
            emptyText = "今日无计划日课",
            date = view.date,
            dateText = dateText,
            spoken = "$WIDGET_TITLE，今日无计划日课",
        )
    }

    val summary = view.summary
    val lotus = dayLotus(view)
    val allReached = lotus == LotusState.FULL
    val countText = "${summary.recorded}/${summary.total}"
    val reachedText = if (summary.targeted > 0) "达标 ${summary.reached}/${summary.targeted}" else null
    val spoken = if (allReached) {
        "$WIDGET_TITLE，全部达标，$dateText"
    } else {
        val reachedSpoken = if (reachedText == null) "" else "，达标 ${summary.reached} 项，共 ${summary.targeted} 项"
        "$WIDGET_TITLE，已记录 ${summary.recorded} 项，共 ${summary.total} 项$reachedSpoken，$dateText"
    }

    val nextTask = plannedTasks.firstOrNull { taskRow(it).primaryAction == RowAction.RECORD_TARGET }
    val unrecorded = plannedTasks.count { it.actual == null }
    val shownTasks = mediumSlots(plannedTasks)
    val shownIds = shownTasks.map { it.taskId }.toSet()
    val hiddenTasks = plannedTasks.filter { it.taskId !in shownIds }
    val mediumSummary = if (reachedText == null) countText else "$countText · $reachedText"
    val mediumStatus = when {
        unrecorded > 0 -> "$countText · 剩 $unrecorded 项"
        allReached -> "$countText · 全部达标"
        else -> mediumSummary
    }

    return WidgetCard(
        unavailable = false,
        date = view.date,
        undo = null,
        empty = false,
        emptyText = null,
        title = WIDGET_TITLE,
        dateText = dateText,
        lotus = lotus,
        allReached = allReached,
        countText = countText,
        recorded = summary.recorded,
        total = summary.total,
        reachedSummary = reachedText,
        smallSummary = when {
            allReached -> "全部达标"
            reachedText == null -> "已记录"
            else -> "已记录 · $reachedText"
        },
        mediumSummary = mediumSummary,
        mediumStatus = mediumStatus,
        rows = shownTasks.map(::rowOf),
        overflowText = if (shownTasks.isEmpty()) null else overflowOf(hiddenTasks),
        next = nextTask?.let(::rowOf),
        nextNote = nextTask?.let { "目标 ${amount(requireNotNull(it.target), it.unit)}" },
        remainingText = if (nextTask == null && unrecorded > 0) "还有 $unrecorded 项未记录" else null,
        accessibilityText = spoken,
    )
}

/** 读一次卡片内容与外观设置：与今日页共用 DayQueryService 与日界时间规则。 */
suspend fun loadWidget(db: SqlReadDatabase, now: ClockReading, lunar: LunarPort): WidgetSnapshot {
    val settings = readSettings(db)
    val today = practiceDate(
        LocalClock(year = now.year, month = now.month, day = now.day, hour = now.hour),
        settings.dayStartHour,
    )
    val days = DayQueryService(db, object : TodayPort {
        override suspend fun today(): LocalDate = today
    }, lunar)
    val view = days.dayView(today)
    val refreshMinutes = max(
        WIDGET_MIN_REFRESH_MINUTES,
        minutesUntilNextDayStart(now.hour, now.minute, settings.dayStartHour) + 1,
    )
    return WidgetSnapshot(
        card = widgetCard(view),
        colorMode = settings.colorMode,
        refreshMinutes = refreshMinutes,
    )
}

/** 标出刚记下、约 4 秒内可撤销的那一项；已跨过卡片修习日时不标。 */
fun withUndo(card: WidgetCard, undo: QuickUndo?): WidgetCard {
    val shown = if (undo == null || undo.date != card.date) {
        null
    } else {
        WidgetUndo(taskId = undo.taskId, name = undo.name, amountText = undo.amountText)
    }
    return card.copy(undo = shown)
}

/** 卡片极细进度轨填充百分比（0～100）。 */
fun widgetProgressPercent(recorded: Int, total: Int): Int {
    if (total <= 0 || recorded <= 0) return 0
    return min(100, ((recorded * 100.0) / total.toDouble()).roundToInt())
}

/** 卡片上点「撤销」守卫：须为刚记下的同一项、同一天，且未超过 WIDGET_UNDO_MAX_AGE_MS 且时钟未倒拨。 */
fun canUndoCardRecord(pending: PendingCardUndo?, request: WidgetRecordRequest, nowMs: Long): Boolean {
    if (pending == null || pending.undo.taskId != request.taskId || pending.undo.date != request.date) return false
    val age = nowMs - pending.recordedAtMs
    return age in 0L..WIDGET_UNDO_MAX_AGE_MS
}
