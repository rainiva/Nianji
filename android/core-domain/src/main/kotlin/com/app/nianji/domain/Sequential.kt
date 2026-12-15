package com.app.nianji.domain

const val MAX_CHAPTERS: Int = 1000
const val MAX_DAILY_QUANTITY: Int = 1_000_000

data class SequentialDay(
    val date: LocalDate,
    val quantity: Int,
    val confirmedStart: Int? = null,
)

data class Baseline(
    val completedBooks: Long,
    val progressChapters: Int,
)

data class SequenceStart(
    val book: Long,
    val chapter: Int,
)

data class SequentialReach(
    val quantity: Int,
    val startChapter: Int,
    val endChapter: Int,
    val endBook: Long,
    val booksCompletedOnDay: Long,
    val booksAfterDay: Long,
    val progressAfterDay: Int,
    val nextChapterAfterDay: Int,
)

fun projectSequentialDay(chapterCount: Int, start: SequenceStart, quantity: Int): SequentialReach {
    require(chapterCount in 1..MAX_CHAPTERS) { "Invalid chapterCount" }
    require(start.book in 1L..MAX_SAFE_LONG) { "Invalid start book" }
    require(start.chapter in 1..chapterCount) { "Invalid start chapter" }
    require(quantity in 1..MAX_DAILY_QUANTITY) { "Daily chapter quantity must be 1..$MAX_DAILY_QUANTITY" }
    val total = (start.chapter - 1).toLong() + quantity.toLong()
    val gained = total / chapterCount.toLong()
    val progress = (total % chapterCount.toLong()).toInt()
    val books = start.book - 1L + gained
    require(books in 0L..MAX_SAFE_LONG) { "Unsafe book count" }
    return SequentialReach(
        quantity = quantity,
        startChapter = start.chapter,
        endChapter = (((total - 1L) % chapterCount.toLong()).toInt()) + 1,
        endBook = start.book + (total - 1L) / chapterCount.toLong(),
        booksCompletedOnDay = gained,
        booksAfterDay = books,
        progressAfterDay = progress,
        nextChapterAfterDay = progress + 1,
    )
}

data class DayProjection(
    val date: LocalDate,
    val quantity: Int,
    val startChapter: Int,
    val chapterPreview: List<Int>,
    val booksCompletedOnDay: Long,
    val booksAfterDay: Long,
    val progressAfterDay: Int,
    val nextChapterAfterDay: Int,
)

data class SequentialProjection(
    val totalBooks: Long,
    val newBooksDuringApp: Long,
    val progressChapters: Int,
    val nextChapter: Int,
    val days: List<DayProjection>,
)

data class SequentialHistory(
    val baseline: Baseline,
    val days: List<SequentialDay>,
)

data class ChangedDay(
    val date: LocalDate,
    val oldStart: Int?,
    val newStart: Int?,
    val startChanged: Boolean,
    val oldBooksAfter: Long?,
    val newBooksAfter: Long?,
    val oldDailyBooks: Long?,
    val newDailyBooks: Long?,
)

data class HistoryImpact(
    val before: SequentialProjection,
    val after: SequentialProjection,
    val changedDays: List<ChangedDay>,
    val requiresReaffirmation: Boolean,
)

data class BookCompletion(
    val book: Long,
    val date: LocalDate,
)

data class AnchorConflict(
    val date: LocalDate,
    val confirmedStart: Int,
    val projectedStart: Int,
)

fun projectSequential(
    chapterCount: Int,
    baseline: Baseline,
    rawDays: List<SequentialDay>,
): SequentialProjection {
    require(chapterCount in 1..MAX_CHAPTERS) { "Invalid chapterCount" }
    require(baseline.completedBooks in 0L..MAX_SAFE_LONG) { "baseline.completedBooks must be a nonnegative safe integer" }
    require(baseline.progressChapters >= 0) { "baseline.progressChapters must be a nonnegative safe integer" }
    require(baseline.progressChapters < chapterCount) { "Invalid baseline progress" }

    val sorted = rawDays.sortedBy { it.date }
    var currentProgress = baseline.progressChapters
    var completedBooks = baseline.completedBooks
    val dayResults = ArrayList<DayProjection>(sorted.size)
    var lastDate = ""

    for (day in sorted) {
        require(isValidLocalDate(day.date) && day.date != lastDate) { "Invalid or duplicate local date" }
        require(day.quantity in 1..MAX_DAILY_QUANTITY) { "Daily chapter quantity must be 1..$MAX_DAILY_QUANTITY" }
        lastDate = day.date
        val startChapter = currentProgress + 1
        val reach = projectSequentialDay(chapterCount, SequenceStart(completedBooks + 1L, startChapter), day.quantity)
        currentProgress = reach.progressAfterDay
        completedBooks = reach.booksAfterDay

        val preview = ArrayList<Int>(day.quantity)
        for (i in 0 until day.quantity) {
            preview.add(((startChapter - 1 + i) % chapterCount) + 1)
        }
        dayResults.add(
            DayProjection(
                date = day.date,
                quantity = day.quantity,
                startChapter = startChapter,
                chapterPreview = preview,
                booksCompletedOnDay = reach.booksCompletedOnDay,
                booksAfterDay = completedBooks,
                progressAfterDay = currentProgress,
                nextChapterAfterDay = currentProgress + 1,
            ),
        )
    }

    return SequentialProjection(
        totalBooks = completedBooks,
        newBooksDuringApp = completedBooks - baseline.completedBooks,
        progressChapters = currentProgress,
        nextChapter = currentProgress + 1,
        days = dayResults,
    )
}

fun compareHistory(
    chapterCount: Int,
    original: SequentialHistory,
    candidate: SequentialHistory,
    editedDate: LocalDate?,
): HistoryImpact {
    if (editedDate != null) require(isValidLocalDate(editedDate)) { "Invalid edited date" }
    val before = projectSequential(chapterCount, original.baseline, original.days)
    val after = projectSequential(chapterCount, candidate.baseline, candidate.days)
    val beforeMap = before.days.associateBy { it.date }
    val afterMap = after.days.associateBy { it.date }
    val allDates = (beforeMap.keys + afterMap.keys).sorted()
    val changedDays = ArrayList<ChangedDay>()
    var requiresReaffirmation = false

    for (date in allDates) {
        val oldDay = beforeMap[date]
        val newDay = afterMap[date]
        val startChanged = oldDay != null && newDay != null && oldDay.startChapter != newDay.startChapter
        val differs = oldDay?.startChapter != newDay?.startChapter ||
            oldDay?.quantity != newDay?.quantity ||
            oldDay?.booksAfterDay != newDay?.booksAfterDay ||
            oldDay?.booksCompletedOnDay != newDay?.booksCompletedOnDay
        if (!differs) continue
        changedDays.add(
            ChangedDay(
                date = date,
                oldStart = oldDay?.startChapter,
                newStart = newDay?.startChapter,
                startChanged = startChanged,
                oldBooksAfter = oldDay?.booksAfterDay,
                newBooksAfter = newDay?.booksAfterDay,
                oldDailyBooks = oldDay?.booksCompletedOnDay,
                newDailyBooks = newDay?.booksCompletedOnDay,
            ),
        )
        if (startChanged && date != editedDate) requiresReaffirmation = true
    }

    return HistoryImpact(
        before = before,
        after = after,
        changedDays = changedDays,
        requiresReaffirmation = requiresReaffirmation,
    )
}

fun chapterVisitCounts(chapterCount: Int, projected: SequentialProjection): LongArray {
    val counts = LongArray(chapterCount)
    for (day in projected.days) {
        val cycles = (day.quantity / chapterCount).toLong()
        val remainder = day.quantity % chapterCount
        if (cycles > 0L) {
            for (i in 0 until chapterCount) counts[i] += cycles
        }
        for (i in 0 until remainder) {
            val zeroBased = (day.startChapter - 1 + i) % chapterCount
            counts[zeroBased] += 1L
        }
    }
    return counts
}

fun bookCompletions(projected: SequentialProjection): List<BookCompletion> {
    val completions = ArrayList<BookCompletion>()
    for (day in projected.days) {
        val firstBook = day.booksAfterDay - day.booksCompletedOnDay + 1L
        var book = firstBook
        while (book <= day.booksAfterDay) {
            completions.add(BookCompletion(book = book, date = day.date))
            book += 1L
        }
    }
    return completions
}

fun findAnchorConflicts(projected: SequentialProjection, rawDays: List<SequentialDay>): List<AnchorConflict> {
    val starts = projected.days.associate { it.date to it.startChapter }
    val conflicts = ArrayList<AnchorConflict>()
    for (day in rawDays) {
        val confirmed = day.confirmedStart ?: continue
        val computed = requireNotNull(starts[day.date]) { "Projected day missing" }
        if (computed != confirmed) {
            conflicts.add(AnchorConflict(date = day.date, confirmedStart = confirmed, projectedStart = computed))
        }
    }
    return conflicts
}
