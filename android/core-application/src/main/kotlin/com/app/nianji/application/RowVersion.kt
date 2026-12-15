package com.app.nianji.application

import com.app.nianji.domain.RuleViolation

data class RowVersion(
    val id: String,
    val revision: Int,
)

fun staleRecord(): RuleViolation =
    RuleViolation("STALE_RECORD", "The record was changed elsewhere; reload and check")

fun readThisRow(expected: RowVersion?, existingId: String): RowVersion {
    if (expected == null || expected.id != existingId) throw staleRecord()
    return expected
}
