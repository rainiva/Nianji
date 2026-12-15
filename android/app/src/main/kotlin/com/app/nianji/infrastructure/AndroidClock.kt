package com.app.nianji.infrastructure

import com.app.nianji.application.Clock
import com.app.nianji.domain.LocalClock
import java.util.Calendar
import java.util.TimeZone

class AndroidClock : Clock {
    override fun localNow(): LocalClock {
        val cal = Calendar.getInstance()
        return LocalClock(
            year = cal.get(Calendar.YEAR),
            month = cal.get(Calendar.MONTH) + 1,
            day = cal.get(Calendar.DAY_OF_MONTH),
            hour = cal.get(Calendar.HOUR_OF_DAY),
        )
    }

    override fun epochMs(): Long = System.currentTimeMillis()

    fun localOffsetMinutes(atEpochMs: Long = epochMs()): Int =
        TimeZone.getDefault().getOffset(atEpochMs) / 60_000
}
