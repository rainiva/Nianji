package com.app.nianji.application

import kotlin.math.abs

private const val MILLIS_PER_SECOND: Long = 1000L
private const val SECONDS_PER_MINUTE: Long = 60L
private const val SECONDS_PER_HOUR: Long = 3600L
private const val SECONDS_PER_DAY: Long = 86_400L

private data class CivilParts(
    val year: Long,
    val month: Int,
    val day: Int,
)

private fun floorDiv(a: Long, b: Long): Long {
    var q = a / b
    val r = a % b
    if (r != 0L && (a xor b) < 0L) q -= 1L
    return q
}

private fun floorMod(a: Long, b: Long): Long {
    val r = a % b
    return if (r < 0L) r + b else r
}

private fun civilFromEpochDays(days: Long): CivilParts {
    val z = days + 719_468L
    val era = floorDiv(z, 146_097L)
    val doe = z - era * 146_097L
    val yoe = (doe - doe / 1460L + doe / 36_524L - doe / 146_096L) / 365L
    val y = yoe + era * 400L
    val doy = doe - (365L * yoe + yoe / 4L - yoe / 100L)
    val mp = (5L * doy + 2L) / 153L
    val d = (doy - (153L * mp + 2L) / 5L + 1L).toInt()
    val m = (mp + if (mp < 10L) 3L else -9L).toInt()
    val year = y + if (m <= 2) 1L else 0L
    return CivilParts(year = year, month = m, day = d)
}

private fun pad2(value: Int): String = value.toString().padStart(2, '0')
private fun pad3(value: Int): String = value.toString().padStart(3, '0')
private fun pad4(value: Long): String =
    if (value < 0L) "-${abs(value).toString().padStart(4, '0')}" else value.toString().padStart(4, '0')

fun backupTimestamp(epochMs: Long, offsetMinutes: Int): String {
    require(offsetMinutes in -1439..1439) { "Invalid timezone offset minutes: $offsetMinutes" }
    val totalSeconds = floorDiv(epochMs, MILLIS_PER_SECOND) + offsetMinutes.toLong() * SECONDS_PER_MINUTE
    val days = floorDiv(totalSeconds, SECONDS_PER_DAY)
    val secOfDay = floorMod(totalSeconds, SECONDS_PER_DAY)
    val civil = civilFromEpochDays(days)
    val hour = (secOfDay / SECONDS_PER_HOUR).toInt()
    val minute = ((secOfDay % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE).toInt()
    val second = (secOfDay % SECONDS_PER_MINUTE).toInt()
    val sign = if (offsetMinutes < 0) "-" else "+"
    val absOff = abs(offsetMinutes)
    val zone = "$sign${pad2(absOff / 60)}:${pad2(absOff % 60)}"
    return "${pad4(civil.year)}-${pad2(civil.month)}-${pad2(civil.day)}T${pad2(hour)}:${pad2(minute)}:${pad2(second)}$zone"
}

fun backupTimestampUtc(epochMs: Long): String {
    val totalSeconds = floorDiv(epochMs, MILLIS_PER_SECOND)
    val millis = floorMod(epochMs, MILLIS_PER_SECOND).toInt()
    val days = floorDiv(totalSeconds, SECONDS_PER_DAY)
    val secOfDay = floorMod(totalSeconds, SECONDS_PER_DAY)
    val civil = civilFromEpochDays(days)
    val hour = (secOfDay / SECONDS_PER_HOUR).toInt()
    val minute = ((secOfDay % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE).toInt()
    val second = (secOfDay % SECONDS_PER_MINUTE).toInt()
    return "${pad4(civil.year)}-${pad2(civil.month)}-${pad2(civil.day)}T${pad2(hour)}:${pad2(minute)}:${pad2(second)}.${pad3(millis)}Z"
}
