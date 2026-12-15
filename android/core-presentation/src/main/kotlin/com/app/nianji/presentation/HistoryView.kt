package com.app.nianji.presentation

import com.app.nianji.application.DayTask
import com.app.nianji.application.DayView
import com.app.nianji.application.OffPlanReason
import com.app.nianji.domain.DEFAULT_DAY_START_HOUR
import com.app.nianji.domain.LocalClock
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.TaskKind
import com.app.nianji.domain.addDays
import com.app.nianji.domain.daysBetween
import com.app.nianji.domain.daysInCivilMonth
import com.app.nianji.domain.isoWeekday
import com.app.nianji.domain.practiceDate
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min

enum class DayState {
    RECORDED,
    EMPTY,
    FUTURE,
    FUTURE_RECORDED,
}

/** 已记录组默认展示条数与全展上限（总数 <= 5 全展，>= 6 折叠为前 4 条 + 卡底展开）。 */
const val HISTORY_RECORDED_LIMIT: Int = 4
const val HISTORY_RECORDED_NO_COLLAPSE_MAX: Int = 5

data class DateRange(
    val from: LocalDate,
    val to: LocalDate,
)

data class DayCell(
    val date: LocalDate,
    val day: String,
    val weekday: String,
    val state: DayState,
    val selected: Boolean,
)

data class WeekStrip(
    val monthTitle: String,
    val days: List<DayCell>,
)

data class MonthGrid(
    val title: String,
    val weekdays: List<String>,
    val weeks: List<List<DayCell?>>,
)

/** 日期条只有一套格子：周条是整月里选中周这一行，拉开收起只改露出多少行，不换格子。 */
data class StripCell(
    val day: DayCell,
    val inMonth: Boolean,
)

data class StripRow(
    val cells: List<StripCell?>,
    val selected: Boolean,
)

data class DateStripModel(
    val weekdays: List<String>,
    val rows: List<StripRow>,
)

data class HistoryRowModel(
    val taskId: String,
    val taskIndex: Int,
    val name: String,
    val archivedTag: String?,
    val valueText: String,
    val valueTag: String?,
    val valueTone: ValueTone,
    val reached: Boolean,
    val dropReachedTag: Boolean,
    val note: String?,
    val subNote: String?,
    val subHighlight: String?,
    val subTrail: String?,
    val backfill: Boolean,
    val offPlanReason: OffPlanReason?,
    val accessibilityText: String,
)

data class HistoryDayGroups(
    val recorded: List<HistoryRowModel>,
    val unrecorded: List<HistoryRowModel>,
    val offPlan: List<HistoryRowModel>,
    val offPlanTitle: String,
    val recordedCount: Int,
    val reachedCount: Int,
    val allReached: Boolean,
    val collapsible: Boolean,
    val hiddenCount: Int,
    val defaultUnrecordedOpen: Boolean,
)

val WEEKDAY_NAMES: List<String> = listOf("一", "二", "三", "四", "五", "六", "日")

/** 首帧尚未读回权威修习日时按默认日界算出预览日期，稳定页头月份宽度与周日历高度。 */
fun initialHistoryDate(clock: LocalClock, dayStartHour: Int = DEFAULT_DAY_START_HOUR): LocalDate =
    practiceDate(clock, dayStartHour)

/** 首帧布局测量前估算收起态顶部栏高度（含状态栏安全区、页头、星期行、周条与把手）。 */
fun historyTopChromeEstimate(safeAreaTop: Float, fontScale: Float): Float {
    val scale = min(CHROME_MAX_FONT_SCALE, max(1f, fontScale))
    val pageHead = 12f + max(48f, ceil(26f * scale * 1.35f)) + 4f
    val weekdayRow = 12f + ceil(13f * scale * 1.35f)
    val dateRow = max(48f, 16f + ceil(17f * scale * 1.35f) + 4f + 5f)
    return safeAreaTop + pageHead + weekdayRow + dateRow + 23.5f
}

private fun dateTriple(date: LocalDate): Triple<Int, Int, Int> =
    Triple(date.substring(0, 4).toInt(), date.substring(5, 7).toInt(), date.substring(8, 10).toInt())

/** 周一为 0，周日为 6。 */
private fun weekIndex(date: LocalDate): Int = isoWeekday(date) - 1

private fun dayCell(date: LocalDate, selected: LocalDate, today: LocalDate, recorded: Set<LocalDate>): DayCell {
    val state = when {
        date > today -> if (date in recorded) DayState.FUTURE_RECORDED else DayState.FUTURE
        date in recorded -> DayState.RECORDED
        else -> DayState.EMPTY
    }
    return DayCell(
        date = date,
        day = dateTriple(date).third.toString(),
        weekday = WEEKDAY_NAMES[weekIndex(date)],
        state = state,
        selected = date == selected,
    )
}

private fun monthTitleOf(date: LocalDate): String {
    val (y, m, _) = dateTriple(date)
    return "${y}年${m}月"
}

fun weekRange(selected: LocalDate): DateRange {
    val from = addDays(selected, -weekIndex(selected))
    return DateRange(from = from, to = addDays(from, 6))
}

fun weekStrip(selected: LocalDate, today: LocalDate, recordedDates: List<LocalDate>): WeekStrip {
    val recorded = recordedDates.toSet()
    val from = weekRange(selected).from
    val days = (0 until 7).map { i -> dayCell(addDays(from, i), selected, today, recorded) }
    return WeekStrip(monthTitle = monthTitleOf(selected), days = days)
}

fun maxNavigableDate(today: LocalDate, recordedDates: List<LocalDate>): LocalDate =
    recordedDates.fold(today) { latest, date -> if (date > latest) date else latest }

/** 未来空格不可选；保留原来的日数/星期意图，再落到最近的可选日（同距取较早日）。 */
private fun allowedDate(moved: LocalDate, today: LocalDate, recordedDates: List<LocalDate>): LocalDate {
    val maxDate = maxNavigableDate(today, recordedDates)
    val target = if (moved > maxDate) maxDate else moved
    if (target <= today || target in recordedDates) return target
    var nearest = today
    var bestDistance = abs(daysBetween(target, nearest))
    for (date in recordedDates) {
        if (date <= today) continue
        val distance = abs(daysBetween(target, date))
        if (distance < bestDistance || (distance == bestDistance && date < nearest)) {
            nearest = date
            bestDistance = distance
        }
    }
    return nearest
}

fun shiftWeek(
    selected: LocalDate,
    weeks: Int,
    today: LocalDate,
    recordedDates: List<LocalDate> = emptyList(),
): LocalDate = allowedDate(addDays(selected, weeks * 7), today, recordedDates)

private fun floorDivLong(a: Long, b: Long): Long {
    var q = a / b
    val r = a % b
    if (r != 0L && (a xor b) < 0L) q -= 1L
    return q
}

private fun floorModLong(a: Long, b: Long): Long {
    val r = a % b
    return if (r < 0L) r + b else r
}

/** 先定位目标月再截断日数，避免 31 日直接加月溢出；未来只落到已有记录日。 */
fun shiftMonth(
    selected: LocalDate,
    months: Int,
    today: LocalDate,
    recordedDates: List<LocalDate> = emptyList(),
): LocalDate {
    val (year, month, day) = dateTriple(selected)
    val totalMonths = year.toLong() * 12L + (month - 1).toLong() + months.toLong()
    val targetYear = floorDivLong(totalMonths, 12L)
    require(targetYear in 1L..9999L) { "Date out of supported range: $targetYear" }
    val targetMonth = (floorModLong(totalMonths, 12L) + 1L).toInt()
    val targetDay = min(day, daysInCivilMonth(targetYear.toInt(), targetMonth))
    val moved = localDate(targetYear.toInt(), targetMonth, targetDay)
    return allowedDate(moved, today, recordedDates)
}

fun monthGrid(selected: LocalDate, today: LocalDate, recordedDates: List<LocalDate>): MonthGrid {
    val recorded = recordedDates.toSet()
    val (year, month, _) = dateTriple(selected)
    val first = localDate(year, month, 1)
    val totalDays = daysInCivilMonth(year, month)
    val weeks = ArrayList<List<DayCell?>>()
    var row = ArrayList<DayCell?>(7)
    repeat(weekIndex(first)) { row.add(null) }
    for (day in 1..totalDays) {
        row.add(dayCell(localDate(year, month, day), selected, today, recorded))
        if (row.size == 7) {
            weeks.add(row)
            row = ArrayList(7)
        }
    }
    if (row.isNotEmpty()) {
        while (row.size < 7) row.add(null)
        weeks.add(row)
    }
    return MonthGrid(title = monthTitleOf(selected), weekdays = WEEKDAY_NAMES, weeks = weeks)
}

enum class HistoryBody {
    ERROR,
    LOADING,
    DAY,
}

/** 重读期间仍显示上一次读到的那天，只有第一次读到之前显示“正在读取…”，切换日期不闪屏。 */
fun historyBody(loadError: String?, view: DayView?): HistoryBody = when {
    loadError != null -> HistoryBody.ERROR
    view == null -> HistoryBody.LOADING
    else -> HistoryBody.DAY
}

fun dayMainTitle(date: LocalDate): String = monthDay(date)

fun daySubTitle(date: LocalDate, today: LocalDate): String =
    if (date == today) "${weekday(date)} · 今天" else weekday(date)

fun dayTitle(date: LocalDate, today: LocalDate, lunar: LunarLines? = null): String =
    dayTitleSegments(date, today, lunar).joinToString(" ")

/** 日期、星期与“今天”分别换行，分隔点留在星期末尾。 */
fun dayTitleSegments(date: LocalDate, today: LocalDate, lunar: LunarLines? = null): List<String> {
    if (lunar != null) return lunar.segments
    return if (date == today) listOf(monthDay(date), "${weekday(date)} ·", "今天")
    else listOf(monthDay(date), weekday(date))
}

/** 未来日只展示可更正的已有记录，保留实际量为 0 的记录。 */
fun historyTasks(view: DayView, today: LocalDate): List<DayTask> =
    view.tasks.filter { task -> view.date <= today || task.actual != null }

/** 日期格合并为一个读屏焦点，未来已有记录要说明只能更正。 */
fun dayCellText(day: DayCell): String {
    val state = when (day.state) {
        DayState.RECORDED -> "已记录"
        DayState.EMPTY -> "没有记录"
        DayState.FUTURE -> "未来日期，不可选"
        DayState.FUTURE_RECORDED -> "已记录，只能修改已有记录"
    }
    return "${monthDay(day.date)} 周${day.weekday}，$state${if (day.selected) "，已选中" else ""}"
}

fun dateStrip(selected: LocalDate, today: LocalDate, recordedDates: List<LocalDate>): DateStripModel {
    val grid = monthGrid(selected, today, recordedDates)
    val week = weekStrip(selected, today, recordedDates).days
    val rows = grid.weeks.map { cells ->
        val isSelected = cells.any { it != null && it.selected }
        StripRow(
            selected = isSelected,
            cells = cells.mapIndexed { index, day ->
                when {
                    day != null -> StripCell(day = day, inMonth = true)
                    !isSelected -> null
                    else -> StripCell(day = week[index], inMonth = false)
                }
            },
        )
    }
    return DateStripModel(weekdays = grid.weekdays, rows = rows)
}

interface HistoryReadPort {
    suspend fun today(): LocalDate
    suspend fun recordedDates(from: LocalDate, to: LocalDate): List<LocalDate>
    suspend fun dayView(date: LocalDate): DayView
}

data class HistoryReadResult(
    val date: LocalDate,
    val today: LocalDate,
    val recordedDates: List<LocalDate>,
    val view: DayView,
)

/** 查询编号在任何挂起前递增；同一天的刷新也不能接受旧结果或旧错误。 */
class HistoryRead {
    private val latest = LatestRead<HistoryReadResult>()

    suspend fun read(selected: LocalDate, connect: suspend () -> HistoryReadPort): HistoryReadResult? =
        latest.read { current ->
            val port = connect()
            val today = port.today()
            val date = selected.ifEmpty { today }
            val week = weekRange(date).from
            val month = "${date.substring(0, 7)}-01"
            val from = if (week < month) week else month
            val recordedDates = port.recordedDates(if (from < today) from else today, "9999-12-31")
            if (!current()) return@read null
            val view = port.dayView(date)
            HistoryReadResult(date = date, today = today, recordedDates = recordedDates, view = view)
        }
}

/** 历史页右上角农历入口文案：农历与斋日/纪念日合为一行短句，点击进佛菩萨纪念日页。 */
fun historyLunarText(lunar: LunarLines): String =
    if (lunar.marks != null) "${lunar.lunar} · ${lunar.marks}" else lunar.lunar

fun historyRow(task: DayTask, isToday: Boolean = false, taskIndex: Int = 0): HistoryRowModel {
    val row = taskRow(task)
    val reached = row.valueTone == ValueTone.GOLD
    val value = when {
        task.actual == null -> if (isToday) "记录" else "补记"
        row.valueSuffix == null || reached -> row.valueText
        else -> "${row.valueText} ${row.valueSuffix}"
    }
    val goal = task.target?.let { "目标 ${amount(it, task.unit)}" }
    val spoken = if (goal != null && goal !in row.accessibilityText) {
        "${row.accessibilityText}，$goal"
    } else {
        row.accessibilityText
    }
    var seqNote: String? = null
    var subNote: String? = row.fixedSource
    var subHighlight: String? = null
    var subTrail: String? = null
    if (task.kind == TaskKind.SEQUENTIAL && row.sequenceProgressText != null) {
        if (task.actual == null) {
            seqNote = row.sequenceProgressText
            subNote = row.sequenceProgressText
        } else {
            val parts = ArrayList<String>(3)
            row.note?.let { parts.add(it) }
            row.sequenceFinishedTag?.let { parts.add(it) }
            parts.add(row.sequenceProgressText)
            seqNote = parts.joinToString(" · ")
            subNote = row.note
            subHighlight = row.sequenceFinishedTag
            subTrail = row.sequenceProgressText
        }
    }
    val dropReachedTag = reached && ((row.name.length >= 8 && value.length >= 5) || row.name.length + value.length >= 15)
    return HistoryRowModel(
        taskId = row.taskId,
        taskIndex = taskIndex,
        name = row.name,
        archivedTag = if (task.archived) "已归档" else null,
        valueText = value,
        valueTag = if (reached) row.valueSuffix else null,
        valueTone = row.valueTone,
        reached = reached,
        dropReachedTag = dropReachedTag,
        note = seqNote,
        subNote = subNote,
        subHighlight = subHighlight,
        subTrail = subTrail,
        backfill = task.actual == null,
        offPlanReason = if (!task.planned) (task.offPlanReason ?: OffPlanReason.SCHEDULE) else null,
        accessibilityText = if (task.archived) "$spoken，已归档" else spoken,
    )
}

/** 按当天记录与计划状态分三组：已记录（含计划外临时补记）/ 计划内未记录 / 计划外或已暂停且未记录。 */
fun historyDayGroups(view: DayView, today: LocalDate): HistoryDayGroups {
    val tasks = historyTasks(view, today)
    val isToday = view.date == today
    val recorded = ArrayList<HistoryRowModel>()
    val unrecorded = ArrayList<HistoryRowModel>()
    val offPlan = ArrayList<HistoryRowModel>()
    val offPlanRaw = ArrayList<DayTask>()
    tasks.forEachIndexed { index, task ->
        val model = historyRow(task, isToday, index)
        when {
            !model.backfill -> recorded.add(model)
            !task.planned -> {
                offPlan.add(model)
                offPlanRaw.add(task)
            }
            else -> unrecorded.add(model)
        }
    }
    val collapsible = recorded.size > HISTORY_RECORDED_NO_COLLAPSE_MAX
    val reachedCount = view.summary.reached
    val allReached = recorded.isNotEmpty() && view.summary.targeted > 0 && reachedCount == view.summary.targeted
    return HistoryDayGroups(
        recorded = recorded,
        unrecorded = unrecorded,
        offPlan = offPlan,
        offPlanTitle = if (offPlanRaw.isNotEmpty()) offPlanGroupTitle(offPlanRaw) else "",
        recordedCount = recorded.size,
        reachedCount = reachedCount,
        allReached = allReached,
        collapsible = collapsible,
        hiddenCount = if (collapsible) recorded.size - HISTORY_RECORDED_LIMIT else 0,
        defaultUnrecordedOpen = false,
    )
}

/** 已记录组当前可见行：总数不超过 5 条或已展开时全展，否则只展示前 4 条。 */
fun visibleRecordedRows(recorded: List<HistoryRowModel>, expanded: Boolean): List<HistoryRowModel> =
    if (expanded || recorded.size <= HISTORY_RECORDED_NO_COLLAPSE_MAX) recorded
    else recorded.subList(0, HISTORY_RECORDED_LIMIT)
