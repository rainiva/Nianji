package com.app.nianji.presentation

import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.RangeFreeItem
import com.app.nianji.domain.RangeTaskItem
import com.app.nianji.domain.TaskKind
import com.app.nianji.domain.addDays
import com.app.nianji.domain.daysInCivilMonth

enum class ReviewTab {
    MONTH,
    YEAR,
    CUSTOM,
}

enum class CustomPreset {
    D7,
    D21,
    D49,
    D100,
}

data class YearMonth(
    val year: Int,
    val month: Int,
)

data class RangeTaskRowText(
    val value: String,
    val note: String,
)

data class CustomPresetOption(
    val preset: CustomPreset,
    val label: String,
    val days: Int,
)

val CUSTOM_PRESETS: List<CustomPresetOption> = listOf(
    CustomPresetOption(CustomPreset.D7, "近7天", 7),
    CustomPresetOption(CustomPreset.D21, "近21天", 21),
    CustomPresetOption(CustomPreset.D49, "近49天", 49),
    CustomPresetOption(CustomPreset.D100, "近百日", 100),
)

private fun splitReviewDate(date: LocalDate): Triple<Int, Int, Int> =
    Triple(date.substring(0, 4).toInt(), date.substring(5, 7).toInt(), date.substring(8, 10).toInt())

fun yearMonthOf(date: LocalDate): YearMonth {
    val (y, m, _) = splitReviewDate(date)
    return YearMonth(year = y, month = m)
}

private fun clampMonthToToday(year: Int, month: Int, maxYear: Int, maxMonth: Int): YearMonth =
    if (year > maxYear || (year == maxYear && month > maxMonth)) YearMonth(maxYear, maxMonth)
    else YearMonth(year, month)

/** 月度或年度的查询与报数起止日：当月/当年上界截断至 today；历史月/年取完整起止日。 */
fun periodRange(tab: ReviewTab, year: Int, month: Int, today: LocalDate): DateRange {
    require(tab == ReviewTab.MONTH || tab == ReviewTab.YEAR) { "periodRange only supports MONTH or YEAR" }
    require(year in 1..9999) { "Year out of supported range: $year" }
    val (curYear, curMonth, _) = splitReviewDate(today)
    if (tab == ReviewTab.YEAR) {
        val clampedYear = if (year > curYear) curYear else year
        val from = localDate(clampedYear, 1, 1)
        val fullEnd = localDate(clampedYear, 12, 31)
        return DateRange(from = from, to = if (fullEnd > today) today else fullEnd)
    }
    require(month in 1..12) { "Month out of range: $month" }
    val normalized = clampMonthToToday(year, month, curYear, curMonth)
    val from = localDate(normalized.year, normalized.month, 1)
    val fullEnd = localDate(normalized.year, normalized.month, daysInCivilMonth(normalized.year, normalized.month))
    return DateRange(from = from, to = if (fullEnd > today) today else fullEnd)
}

fun canStepNextMonth(year: Int, month: Int, today: LocalDate): Boolean {
    val (curYear, curMonth, _) = splitReviewDate(today)
    return year < curYear || (year == curYear && month < curMonth)
}

private fun reviewFloorDiv(a: Long, b: Long): Long {
    var q = a / b
    val r = a % b
    if (r != 0L && (a xor b) < 0L) q -= 1L
    return q
}

fun shiftReviewMonth(year: Int, month: Int, delta: Int, today: LocalDate): YearMonth {
    require(year in 1..9999 && month in 1..12) { "Invalid year/month: $year-$month" }
    val total = year.toLong() * 12L + (month - 1).toLong() + delta.toLong()
    val rawYear = reviewFloorDiv(total, 12L)
    val nextYear = if (rawYear < 1L) 1 else if (rawYear > 9999L) 9999 else rawYear.toInt()
    val nextMonth = if (rawYear < 1L) 1 else (total - rawYear * 12L + 1L).toInt()
    val (curYear, curMonth, _) = splitReviewDate(today)
    return clampMonthToToday(nextYear, nextMonth, curYear, curMonth)
}

fun canStepNextYear(year: Int, today: LocalDate): Boolean = year < splitReviewDate(today).first

fun shiftReviewYear(year: Int, delta: Int, today: LocalDate): Int {
    require(year in 1..9999) { "Invalid year: $year" }
    val maxYear = splitReviewDate(today).first
    val next = year.toLong() + delta.toLong()
    return when {
        next < 1L -> 1
        next > maxYear.toLong() -> maxYear
        else -> next.toInt()
    }
}

fun periodHeading(tab: ReviewTab, year: Int, month: Int): String =
    if (tab == ReviewTab.YEAR) "${year}年" else "${year}年${month}月"

fun customPresetRange(preset: CustomPreset, today: LocalDate): DateRange {
    val days = when (preset) {
        CustomPreset.D7 -> 7
        CustomPreset.D21 -> 21
        CustomPreset.D49 -> 49
        CustomPreset.D100 -> 100
    }
    return DateRange(from = addDays(today, -(days - 1)), to = today)
}

fun matchingCustomPreset(from: LocalDate, to: LocalDate, today: LocalDate): CustomPreset? {
    if (to != today) return null
    for (option in CUSTOM_PRESETS) {
        if (addDays(today, -(option.days - 1)) == from) return option.preset
    }
    return null
}

/** 报数纯文本及区间副标题使用的紧凑日期前缀（单日 / 同年同月 / 同年跨月 / 跨年）。 */
fun reportDatePrefix(from: LocalDate, to: LocalDate): String {
    val (ay, am, ad) = splitReviewDate(from)
    val (by, bm, bd) = splitReviewDate(to)
    if (from == to) return "${am}月${ad}日"
    if (ay == by && am == bm) return "${am}月${ad}日～${bd}日"
    if (ay == by) return "${am}月${ad}日～${bm}月${bd}日"
    return "${ay}年${am}月${ad}日～${by}年${bm}月${bd}日"
}

/** 期间圆满长期目标的纯金色轻注（无星号）。 */
fun milestoneSummaryText(tab: ReviewTab, names: List<String>): String {
    if (names.isEmpty()) return ""
    val lead = when (tab) {
        ReviewTab.MONTH -> "本月圆满"
        ReviewTab.YEAR -> "全年圆满"
        ReviewTab.CUSTOM -> "这段时间圆满"
    }
    return "$lead ${names.size} 项 · ${names.joinToString("、")}"
}

/** 各项日课行文案：顺序通读满部写部数与共读品数；未满一部直写品数，绝不写 0 部。 */
fun rangeTaskRowText(item: RangeTaskItem): RangeTaskRowText {
    val suffix = if (item.archived) " · 已归档" else ""
    if (item.kind == TaskKind.SEQUENTIAL) {
        if (item.booksCompleted > 0L) {
            return RangeTaskRowText(
                value = "${grouped(item.booksCompleted)} 部",
                note = "共读 ${grouped(item.chaptersRead)} ${item.unit} · 记过 ${item.recordedDays} 天$suffix",
            )
        }
        return RangeTaskRowText(
            value = "${grouped(item.chaptersRead)} ${item.unit}",
            note = "记过 ${item.recordedDays} 天$suffix",
        )
    }
    return RangeTaskRowText(
        value = "${grouped(item.total)} ${item.unit}",
        note = "记过 ${item.recordedDays} 天$suffix",
    )
}

/** 报数纸笺纯文本：干净克制、不含应用水印；全取消时返回空串。 */
fun formatReportText(
    from: LocalDate,
    to: LocalDate,
    selectedTasks: List<RangeTaskItem>,
    selectedFree: List<RangeFreeItem>,
): String {
    val parts = ArrayList<String>(selectedTasks.size + selectedFree.size)
    for (task in selectedTasks) {
        if (task.kind == TaskKind.SEQUENTIAL) {
            if (task.booksCompleted > 0L) {
                parts.add("${task.name} ${grouped(task.booksCompleted)} 部（读 ${grouped(task.chaptersRead)} ${task.unit}）")
            } else {
                parts.add("${task.name} ${grouped(task.chaptersRead)} ${task.unit}")
            }
        } else {
            parts.add("${task.name} ${grouped(task.total)} ${task.unit}")
        }
    }
    for (free in selectedFree) {
        parts.add("${free.title}自由选品 ${grouped(free.instances)} ${free.segmentUnit}次")
    }
    if (parts.isEmpty()) return ""
    return "${reportDatePrefix(from, to)}：${parts.joinToString("，")}"
}
