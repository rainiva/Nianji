package com.app.nianji.application

import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.LunarDay

interface LunarPort {
    fun lunarOf(date: LocalDate): LunarDay
}
