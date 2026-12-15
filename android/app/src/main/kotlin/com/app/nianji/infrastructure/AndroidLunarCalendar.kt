package com.app.nianji.infrastructure

import android.icu.util.ChineseCalendar
import android.icu.util.TimeZone
import com.app.nianji.application.LunarPort
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.LunarDay
import com.app.nianji.domain.addDays
import com.app.nianji.domain.isValidLocalDate

private const val MILLIS_PER_DAY: Long = 86_400_000L
private const val CHINA_NOON_UTC_OFFSET_MS: Long = 4L * 3_600_000L

class AndroidLunarCalendar : LunarPort {
    private data class RawLunar(
        val month: Int,
        val day: Int,
        val leap: Boolean,
    )

    private val chinaZone: TimeZone = TimeZone.getTimeZone("GMT+08:00")
    private val calendarLocal: ThreadLocal<ChineseCalendar> = ThreadLocal.withInitial {
        ChineseCalendar(chinaZone)
    }

    private fun epochDaysFromCivil(year: Int, month: Int, day: Int): Long {
        val y = (year - if (month <= 2) 1 else 0).toLong()
        val era = if (y >= 0L) y / 400L else (y - 399L) / 400L
        val yoe = y - era * 400L
        val mp = month + if (month > 2) -3 else 9
        val doy = (153L * mp + 2L) / 5L + day - 1L
        val doe = yoe * 365L + yoe / 4L - yoe / 100L + doy
        return era * 146_097L + doe - 719_468L
    }

    private fun rawLunarOf(date: LocalDate): RawLunar {
        val year = date.substring(0, 4).toInt()
        val month = date.substring(5, 7).toInt()
        val day = date.substring(8, 10).toInt()
        val chinaNoonEpochMs = epochDaysFromCivil(year, month, day) * MILLIS_PER_DAY + CHINA_NOON_UTC_OFFSET_MS
        val chinese = requireNotNull(calendarLocal.get())
        chinese.timeInMillis = chinaNoonEpochMs
        return RawLunar(
            month = chinese.get(ChineseCalendar.MONTH) + 1,
            day = chinese.get(ChineseCalendar.DAY_OF_MONTH),
            leap = chinese.get(ChineseCalendar.IS_LEAP_MONTH) == 1,
        )
    }

    override fun lunarOf(date: LocalDate): LunarDay {
        require(isValidLocalDate(date)) { "Invalid local date: $date" }
        val today = rawLunarOf(date)
        val smallMonth = if (today.day == 30) {
            false
        } else {
            val probe = rawLunarOf(addDays(date, 30 - today.day))
            probe.day != 30
        }
        return LunarDay(
            month = today.month,
            day = today.day,
            leap = today.leap,
            smallMonth = smallMonth,
        )
    }
}
