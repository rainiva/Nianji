package com.app.nianji.application

import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.RuleViolation
import com.app.nianji.domain.checkNotFutureDate
import com.app.nianji.domain.isValidLocalDate
import com.app.nianji.domain.normalizeDailyNote

class DailyNoteService(
    private val db: SqlDatabase,
    private val clock: Clock,
    private val settings: SettingsService,
) {
    suspend fun getNote(date: LocalDate): String? {
        if (!isValidLocalDate(date)) throw RuleViolation("INVALID_DATE", "Invalid date: $date")
        return db.read { tx -> findDailyNote(tx, date) }
    }

    suspend fun setNote(date: LocalDate, rawContent: String): String? {
        if (!isValidLocalDate(date)) throw RuleViolation("INVALID_DATE", "Invalid date: $date")
        val normalized = normalizeDailyNote(rawContent)
        val today = settings.today()
        val nowMs = clock.epochMs()
        db.transaction { tx ->
            val existing = findDailyNote(tx, date)
            if (normalized == null) {
                deleteDailyNoteRow(tx, date)
                return@transaction
            }
            if (existing == null) checkNotFutureDate(date, today)
            upsertDailyNote(tx, date, normalized, nowMs)
        }
        return normalized
    }

    suspend fun deleteNote(date: LocalDate) {
        if (!isValidLocalDate(date)) throw RuleViolation("INVALID_DATE", "Invalid date: $date")
        db.transaction { tx -> deleteDailyNoteRow(tx, date) }
    }

    suspend fun listNotesBetween(from: LocalDate, to: LocalDate): List<DailyNoteEntry> {
        if (!isValidLocalDate(from) || !isValidLocalDate(to)) {
            throw RuleViolation("INVALID_DATE", "Invalid date range: $from..$to")
        }
        if (from > to) throw RuleViolation("INVALID_RANGE", "The range must not end before it starts")
        return db.read { tx -> listDailyNotesBetween(tx, from, to) }
    }
}
