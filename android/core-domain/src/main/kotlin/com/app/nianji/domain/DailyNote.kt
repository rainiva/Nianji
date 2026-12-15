package com.app.nianji.domain

const val MAX_DAILY_NOTE_LENGTH: Int = 100

/** 按 Unicode 码点数统计长度，与 SQLite length(TEXT) 与鸿蒙 Array.from(text).length 口径一致。 */
fun codePointLength(text: String): Int = text.codePointCount(0, text.length)

fun normalizeDailyNote(raw: String): String? {
    val trimmed = raw.trimEcma()
    if (trimmed.isEmpty()) return null
    if (codePointLength(trimmed) > MAX_DAILY_NOTE_LENGTH) {
        throw RuleViolation("NOTE_TOO_LONG", "Daily note exceeds $MAX_DAILY_NOTE_LENGTH characters")
    }
    return trimmed
}
