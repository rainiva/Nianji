package com.app.nianji.application

import com.app.nianji.domain.LocalClock

interface Clock {
    fun localNow(): LocalClock
    fun epochMs(): Long
}
