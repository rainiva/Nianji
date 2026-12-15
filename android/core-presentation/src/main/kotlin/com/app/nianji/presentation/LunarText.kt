package com.app.nianji.presentation

import com.app.nianji.domain.LunarDay
import com.app.nianji.domain.observancesOn

private val LUNAR_MONTHS: Array<String> = arrayOf(
    "正", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二",
)
private val LUNAR_TENS: Array<String> = arrayOf("初", "十", "廿", "三")
private val LUNAR_DIGITS: Array<String> = arrayOf("", "一", "二", "三", "四", "五", "六", "七", "八", "九")

data class LunarLines(
    val segments: List<String>,
    val line: String,
    val lunar: String,
    val marks: String?,
    val spoken: String,
)

private fun lunarDayName(day: Int): String = when (day) {
    10 -> "初十"
    20 -> "二十"
    30 -> "三十"
    else -> "${LUNAR_TENS[day / 10]}${LUNAR_DIGITS[day % 10]}"
}

fun lunarText(lunar: LunarDay): String =
    "${if (lunar.leap) "闰" else ""}${LUNAR_MONTHS[lunar.month - 1]}月${lunarDayName(lunar.day)}"

/** dateSegments 是页面原有的日期分段（今日页一段，历史页按段）。 */
fun withLunar(dateSegments: List<String>, lunar: LunarDay): LunarLines {
    require(dateSegments.isNotEmpty()) { "dateSegments must not be empty" }
    val date = lunarText(lunar)
    val last = dateSegments.lastIndex
    val segments = dateSegments.subList(0, last) + listOf("${dateSegments[last]} ·", date)
    val marks = observancesOn(lunar)
    val spokenParts = dateSegments.map { it.removeSuffix(" ·") } + listOf(date) + marks
    return LunarLines(
        segments = segments,
        line = segments.joinToString(" "),
        lunar = date,
        marks = if (marks.isEmpty()) null else marks.joinToString(" · "),
        spoken = spokenParts.joinToString("，"),
    )
}
