package com.app.nianji.domain

typealias LocalDate = String

const val DEFAULT_DAY_START_HOUR: Int = 3
const val DAY_START_HOUR_MAX: Int = 6

private val LOCAL_DATE_REGEX = Regex("^(\\d{4})-(\\d{2})-(\\d{2})$")

fun isValidDayStartHour(hour: Int): Boolean = hour in 0..DAY_START_HOUR_MAX

private fun isLeapYear(year: Int): Boolean =
    (year % 4 == 0 && year % 100 != 0) || (year % 400 == 0)

/** 返回公历某年某月天数；月份不在 1..12 时返回 0（供 isValidLocalDate 使用，调用方须确保月份合法）。 */
fun daysInCivilMonth(year: Int, month: Int): Int = when (month) {
    1, 3, 5, 7, 8, 10, 12 -> 31
    4, 6, 9, 11 -> 30
    2 -> if (isLeapYear(year)) 29 else 28
    else -> 0
}

/** 格里高利历纯整数日序（1970-01-01 为 0），不依赖时区或平台日期库。 */
internal fun daysFromCivil(year: Int, month: Int, day: Int): Long {
    val y = (year - if (month <= 2) 1 else 0).toLong()
    val era = if (y >= 0) y / 400 else (y - 399) / 400
    val yoe = y - era * 400
    val mp = month + if (month > 2) -3 else 9
    val doy = (153 * mp + 2) / 5 + day - 1
    val doe = yoe * 365 + yoe / 4 - yoe / 100 + doy
    return era * 146097 + doe - 719468
}

private fun civilFromDays(z: Long): Triple<Int, Int, Int> {
    val shifted = z + 719468
    val era = if (shifted >= 0) shifted / 146097 else (shifted - 146096) / 146097
    val doe = shifted - era * 146097
    val yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365
    val y = yoe + era * 400
    val doy = doe - (365 * yoe + yoe / 4 - yoe / 100)
    val mp = (5 * doy + 2) / 153
    val d = (doy - (153 * mp + 2) / 5 + 1).toInt()
    val m = (mp + if (mp < 10) 3 else -9).toInt()
    val year = (y + if (m <= 2) 1 else 0).toInt()
    return Triple(year, m, d)
}

fun isValidLocalDate(value: String): Boolean {
    val match = LOCAL_DATE_REGEX.matchEntire(value) ?: return false
    val year = match.groupValues[1].toInt()
    val month = match.groupValues[2].toInt()
    val day = match.groupValues[3].toInt()
    if (year < 1 || month !in 1..12 || day < 1) return false
    return day <= daysInCivilMonth(year, month)
}

fun addDays(date: LocalDate, days: Int): LocalDate {
    require(isValidLocalDate(date)) { "Invalid local date: $date" }
    val year = date.substring(0, 4).toInt()
    val month = date.substring(5, 7).toInt()
    val day = date.substring(8, 10).toInt()
    val (ny, nm, nd) = civilFromDays(daysFromCivil(year, month, day) + days.toLong())
    require(ny in 1..9999) { "Date out of supported range: $ny" }
    return "${ny.toString().padStart(4, '0')}-${nm.toString().padStart(2, '0')}-${nd.toString().padStart(2, '0')}"
}

/** ISO 星期：1=周一 .. 7=周日。1970-01-01 为周四（4）。 */
fun isoWeekday(date: LocalDate): Int {
    require(isValidLocalDate(date)) { "Invalid local date: $date" }
    val z = daysFromCivil(
        date.substring(0, 4).toInt(),
        date.substring(5, 7).toInt(),
        date.substring(8, 10).toInt(),
    )
    return (((z + 3) % 7 + 7) % 7).toInt() + 1
}

/** 两个有效修习日相差的天数（to - from）。 */
fun daysBetween(from: LocalDate, to: LocalDate): Long {
    require(isValidLocalDate(from)) { "Invalid local date: $from" }
    require(isValidLocalDate(to)) { "Invalid local date: $to" }
    return daysFromCivil(
        to.substring(0, 4).toInt(),
        to.substring(5, 7).toInt(),
        to.substring(8, 10).toInt(),
    ) - daysFromCivil(
        from.substring(0, 4).toInt(),
        from.substring(5, 7).toInt(),
        from.substring(8, 10).toInt(),
    )
}

data class LocalClock(
    val year: Int,
    val month: Int,
    val day: Int,
    val hour: Int,
)

fun practiceDate(clock: LocalClock, dayStartHour: Int): LocalDate {
    require(isValidDayStartHour(dayStartHour)) { "Invalid day start hour" }
    require(clock.hour in 0..23) { "Invalid clock hour" }
    val calendar = "${clock.year.toString().padStart(4, '0')}-" +
        "${clock.month.toString().padStart(2, '0')}-" +
        clock.day.toString().padStart(2, '0')
    require(isValidLocalDate(calendar)) { "Invalid clock date: $calendar" }
    return if (clock.hour < dayStartHour) addDays(calendar, -1) else calendar
}

fun minutesUntilNextDayStart(hour: Int, minute: Int, dayStartHour: Int): Int {
    require(isValidDayStartHour(dayStartHour)) { "Invalid day start hour" }
    require(hour in 0..23) { "Invalid clock hour" }
    require(minute in 0..59) { "Invalid clock minute" }
    val now = hour * 60 + minute
    val start = dayStartHour * 60
    return if (now < start) start - now else 24 * 60 - now + start
}
