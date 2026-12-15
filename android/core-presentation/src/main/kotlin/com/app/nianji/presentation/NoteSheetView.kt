package com.app.nianji.presentation

import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.MAX_DAILY_NOTE_LENGTH
import com.app.nianji.domain.codePointLength
import com.app.nianji.domain.trimEcma

data class NoteDeleteConfirm(
    val title: String,
    val quote: String,
    val confirmLabel: String,
    val cancelLabel: String,
)

fun noteSheetTitle(date: LocalDate, today: LocalDate): String =
    if (date == today) "今日回向与备注" else "${monthDay(date)} 回向与备注"

fun noteCharCount(raw: String): Int = codePointLength(raw.trimEcma())

fun noteCountText(raw: String): String = "${codePointLength(raw)} / $MAX_DAILY_NOTE_LENGTH"

fun isNoteOverLimit(raw: String): Boolean = codePointLength(raw.trimEcma()) > MAX_DAILY_NOTE_LENGTH

fun noteDeleteConfirm(date: LocalDate, today: LocalDate, content: String): NoteDeleteConfirm {
    val day = if (date == today) "今日" else monthDay(date)
    return NoteDeleteConfirm(
        title = "删除${day}回向与备注？",
        quote = content.trimEcma(),
        confirmLabel = "确认删除",
        cancelLabel = "取消",
    )
}
