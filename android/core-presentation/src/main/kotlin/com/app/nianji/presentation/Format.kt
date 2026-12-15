package com.app.nianji.presentation

import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.isoWeekday
import kotlin.math.abs

private val WEEKDAYS: Array<String> = arrayOf("周日", "周一", "周二", "周三", "周四", "周五", "周六")

private fun dateParts(date: LocalDate): IntArray =
    intArrayOf(
        date.substring(0, 4).toInt(),
        date.substring(5, 7).toInt(),
        date.substring(8, 10).toInt(),
    )

fun monthDay(date: LocalDate): String {
    val values = dateParts(date)
    return "${values[1]}月${values[2]}日"
}

fun weekday(date: LocalDate): String {
    val iso = isoWeekday(date)
    return WEEKDAYS[iso % 7]
}

/** 年月日拼成修习日字符串；日期选择器的结果用。 */
fun localDate(year: Int, month: Int, day: Int): LocalDate =
    "${year.toString().padStart(4, '0')}-${month.toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}"

fun grouped(value: Long): String {
    val negative = value < 0L
    val digits = if (value == Long.MIN_VALUE) "9223372036854775808" else abs(value).toString()
    val out = StringBuilder(digits.length + digits.length / 3 + 1)
    if (negative) out.append('-')
    for (i in digits.indices) {
        if (i > 0 && (digits.length - i) % 3 == 0) out.append(',')
        out.append(digits[i])
    }
    return out.toString()
}

fun grouped(value: Int): String = grouped(value.toLong())

fun amount(value: Long, unit: String): String = "${grouped(value)} $unit"

fun amount(value: Int, unit: String): String = amount(value.toLong(), unit)

/** 分隔点附在前段，按段换行时不让下一行以分隔点开头；空格拼接保持原文。 */
fun dotSegments(text: String): List<String> {
    val segments = text.split(" · ")
    return segments.mapIndexed { index, segment ->
        if (index < segments.lastIndex) "$segment ·" else segment
    }
}

/** 自动生成的段名已经包含序号与单位，显示时只保留一份。 */
fun chapterLabel(ordinal: Int, title: String, unit: String): String {
    val label = "第$ordinal$unit"
    return if (title == label) label else "$label $title"
}
