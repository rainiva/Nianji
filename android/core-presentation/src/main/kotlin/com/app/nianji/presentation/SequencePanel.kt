package com.app.nianji.presentation

import com.app.nianji.application.SequencePreview
import com.app.nianji.domain.AnchorConflict
import com.app.nianji.domain.DayProjection
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.MAX_DAILY_QUANTITY
import com.app.nianji.domain.SequenceStart
import com.app.nianji.domain.SequentialProjection
import com.app.nianji.domain.SequentialReach
import com.app.nianji.domain.projectSequentialDay
import com.app.nianji.domain.trimEcma
import kotlin.math.max
import kotlin.math.min

/** 日期与顺序阅读说明各自成段，今日与历史通用“读到第几品”。 */
fun sequenceTitleSegments(date: LocalDate, today: LocalDate, unit: String): List<String> =
    listOf("${monthDay(date)} ·", "读到第几$unit")

enum class SequenceChipState {
    READ,
    SELECTED,
    AVAILABLE,
}

data class SequenceChapterChip(
    val id: String,
    val ordinal: Int,
    val quantity: Int,
    val state: SequenceChipState,
    val selected: Boolean,
    val start: Boolean,
    val end: Boolean,
    val accessibility: String,
)

data class SequencePickerBook(
    val heading: String,
    val bookNumber: Long,
    val chapters: List<SequenceChapterChip>,
)

data class SequencePicker(
    val startBook: Long,
    val startChapter: Int,
    val nextBookNumber: Long,
    val chapterCount: Int,
    val spansNextBook: Boolean,
    val books: List<SequencePickerBook>,
    val range: String,
    val titles: String,
    val after: String,
    val next: String,
    val finished: String?,
)

private fun chapterText(ordinal: Int, titles: List<String>, unit: String): String =
    chapterLabel(ordinal, titles[ordinal - 1], unit)

private fun nextChapterSummary(ordinal: Int, titles: List<String>, unit: String): String {
    val title = titles.getOrElse(ordinal - 1) { "" }
    val head = "第 $ordinal $unit"
    return if (title.isEmpty()) head else "$head · $title"
}

private fun reachAfter(booksAfterDay: Long, progressAfterDay: Int, count: Int, unit: String): String =
    "读完后 第 ${booksAfterDay + 1L} 部 · $progressAfterDay / $count $unit"

private fun reachFinished(booksCompletedOnDay: Long): String? = when {
    booksCompletedOnDay == 0L -> null
    booksCompletedOnDay == 1L -> "读完一部"
    else -> "读完 $booksCompletedOnDay 部"
}

/** 只呈现本部和下一部；更长的输入保留真实终点，不能把可见末格误标成终点。 */
fun sequencePicker(start: SequenceStart, quantity: Int, titles: List<String>, unit: String): SequencePicker {
    val count = titles.size
    val reach: SequentialReach? = if (quantity > 0) projectSequentialDay(count, start, quantity) else null
    val books = ArrayList<SequencePickerBook>(2)
    for (book in 0 until 2) {
        val chapters = ArrayList<SequenceChapterChip>(count)
        for (ordinal in 1..count) {
            val distance = book * count + ordinal - start.chapter + 1
            val read = distance <= 0
            val selected = !read && distance <= quantity
            val chipState = when {
                read -> SequenceChipState.READ
                selected -> SequenceChipState.SELECTED
                else -> SequenceChipState.AVAILABLE
            }
            val stateLabel = when (chipState) {
                SequenceChipState.READ -> "已读"
                SequenceChipState.SELECTED -> "已选"
                SequenceChipState.AVAILABLE -> "未选"
            }
            chapters.add(
                SequenceChapterChip(
                    id = "sequence-chapter-$book-$ordinal",
                    ordinal = ordinal,
                    quantity = distance,
                    state = chipState,
                    selected = selected,
                    start = book == 0 && ordinal == start.chapter,
                    end = selected && distance == quantity,
                    accessibility = "${chapterText(ordinal, titles, unit)}，$stateLabel",
                ),
            )
        }
        val bookNumber = start.book + book.toLong()
        books.add(
            SequencePickerBook(
                heading = "第 $bookNumber 部",
                bookNumber = bookNumber,
                chapters = chapters,
            ),
        )
    }
    val endPrefix = if (reach == null || reach.endBook == start.book) "" else "第 ${reach.endBook} 部"
    val range = when {
        reach == null -> ""
        endPrefix.isEmpty() -> {
            if (start.chapter == reach.endChapter) "第 ${start.chapter} $unit"
            else "第 ${start.chapter}～${reach.endChapter} $unit"
        }
        else -> "第 ${start.chapter} $unit～${endPrefix}第 ${reach.endChapter} $unit"
    }
    val spansNextBook = quantity > count - start.chapter + 1
    return SequencePicker(
        startBook = start.book,
        startChapter = start.chapter,
        nextBookNumber = start.book + 1L,
        chapterCount = count,
        spansNextBook = spansNextBook,
        books = books,
        range = range,
        titles = when {
            reach == null -> ""
            endPrefix.isEmpty() && start.chapter == reach.endChapter -> titles[start.chapter - 1]
            else -> "${titles[start.chapter - 1]} 至 ${titles[reach.endChapter - 1]}"
        },
        after = if (reach == null) "" else reachAfter(reach.booksAfterDay, reach.progressAfterDay, count, unit),
        next = if (reach == null) "" else "续读 ${chapterText(reach.nextChapterAfterDay, titles, unit)}",
        finished = reach?.let { reachFinished(it.booksCompletedOnDay) },
    )
}

data class SequenceTaskBrief(
    val actual: Long?,
    val target: Int?,
    val unit: String,
)

data class ReadingLines(
    val chapters: List<String>,
    val after: String,
    val next: String,
    val finished: String?,
)

data class ImpactRow(
    val date: String,
    val from: String,
    val to: String,
    val accessibility: String,
)

data class ImpactTotal(
    val label: String,
    val from: String?,
    val to: String,
    val accessibility: String,
)

data class ImpactView(
    val title: String,
    val subtitle: String,
    val rows: List<ImpactRow>,
    val totals: List<ImpactTotal>,
    val nextText: String,
    val needsReaffirmation: Boolean,
)

enum class ImpactButtonTone {
    SOLID,
    OUTLINE,
    SOFT,
}

data class ImpactAction(
    val label: String,
    val accessibility: String,
    val tone: ImpactButtonTone,
)

data class ImpactActions(
    val confirm: ImpactAction,
    val back: ImpactAction,
)

const val CONFLICT_READ_FAILURE: String = "没有读出是哪几天"

private val SEQ_DIGITS_RE = Regex("^[0-9]+$")
private val SEQ_ZEROS_RE = Regex("^0+$")

private fun seqDayName(date: LocalDate, today: LocalDate): String =
    if (date == today) "今日" else monthDay(date)

fun sequencePrefill(task: SequenceTaskBrief): String =
    if (task.actual != null) task.actual.toString() else (task.target ?: 1).toString()

/** 0 不算记录，空为待填；删除统一由右上角垃圾桶触发。 */
fun parseChapters(text: String, hasRecord: Boolean = false): ParsedQuantity {
    val trimmed = text.trimEcma()
    if (trimmed.isEmpty()) return ParsedQuantity(value = null, error = null)
    if (!SEQ_DIGITS_RE.matches(trimmed)) {
        return ParsedQuantity(value = null, error = "请填写整数")
    }
    if (SEQ_ZEROS_RE.matches(trimmed)) {
        return ParsedQuantity(value = null, error = "0 不算记录")
    }
    val parsed = trimmed.toLongOrNull()
    if (parsed == null || parsed > MAX_DAILY_QUANTITY.toLong()) {
        return ParsedQuantity(value = null, error = "单日最多 ${grouped(MAX_DAILY_QUANTITY)}")
    }
    return ParsedQuantity(value = parsed.toInt(), error = null)
}

fun stepChapters(current: Int, delta: Int): Int {
    val stepped = current.toLong() + delta.toLong()
    return min(MAX_DAILY_QUANTITY.toLong(), max(1L, stepped)).toInt()
}

fun sequenceSaveAction(
    date: LocalDate,
    today: LocalDate,
    value: Int?,
    unit: String,
    hasRecord: Boolean = false,
): SaveAction = if (value != null && value > 0) {
    SaveAction(label = "${seqDayName(date, today)}记为 ${amount(value, unit)}", enabled = true, danger = false)
} else {
    SaveAction(label = "填写${unit}数后保存", enabled = false, danger = false)
}

/** 顺序通读素面删除确认标题。 */
fun sequenceDeleteTitle(date: LocalDate, today: LocalDate, actual: Long, unit: String): String =
    "删除${seqDayName(date, today)} ${amount(actual, unit)}记录？"

/** 顺序通读素面删除确认副句：直接告诉用户进度将退回第几品（若恰撤回当天成部则一并点出）。 */
fun sequenceDeleteNote(start: SequenceStart?, actual: Long, chapterCount: Int, unit: String): String {
    if (start == null) return "删除后将重新推算进度"
    val completed = if (chapterCount > 0 && actual in 1L..MAX_DAILY_QUANTITY.toLong()) {
        projectSequentialDay(chapterCount, start, actual.toInt()).booksCompletedOnDay
    } else {
        0L
    }
    return if (completed > 0L) {
        "累计减少 $completed 部，退回第 ${start.chapter} $unit"
    } else {
        "进度将退回第 ${start.chapter} $unit"
    }
}

fun chapterCountText(value: Int, unit: String): String = amount(value, unit)

fun readingLines(day: DayProjection, titles: List<String>, chapterCount: Int, unit: String): ReadingLines =
    ReadingLines(
        chapters = day.chapterPreview.map { ordinal -> chapterText(ordinal, titles, unit) },
        after = reachAfter(day.booksAfterDay, day.progressAfterDay, chapterCount, unit),
        next = "续读 ${chapterText(day.nextChapterAfterDay, titles, unit)}",
        finished = reachFinished(day.booksCompletedOnDay),
    )

/** 每一部（只含本应用记录期间完成的）完成于哪天。 */
private fun bookDates(projection: SequentialProjection): Map<Long, LocalDate> {
    val dates = LinkedHashMap<Long, LocalDate>()
    for (day in projection.days) {
        var book = day.booksAfterDay - day.booksCompletedOnDay + 1L
        while (book <= day.booksAfterDay) {
            dates[book] = day.date
            book += 1L
        }
    }
    return dates
}

private fun impactTotals(before: SequentialProjection, after: SequentialProjection): List<ImpactTotal> {
    val totals = ArrayList<ImpactTotal>()
    if (before.totalBooks != after.totalBooks) {
        totals.add(
            ImpactTotal(
                label = "完整部数",
                from = before.totalBooks.toString(),
                to = "${after.totalBooks} 部",
                accessibility = "完整部数从 ${before.totalBooks} 部改为 ${after.totalBooks} 部",
            ),
        )
    }
    val old = bookDates(before)
    val now = bookDates(after)
    val books = (old.keys + now.keys).sorted()
    for (book in books) {
        val was = old[book]
        val isNow = now[book]
        when {
            was != null && isNow != null && was != isNow -> {
                val fromText = monthDay(was)
                val toText = monthDay(isNow)
                totals.add(
                    ImpactTotal(
                        label = "第 $book 部完成",
                        from = fromText,
                        to = toText,
                        accessibility = "第 $book 部完成日期从 $fromText 改为 $toText",
                    ),
                )
            }
            was == null && isNow != null -> {
                val toText = monthDay(isNow)
                totals.add(
                    ImpactTotal(
                        label = "第 $book 部完成",
                        from = null,
                        to = "$toText（新增）",
                        accessibility = "第 $book 部于 $toText 完成（新增）",
                    ),
                )
            }
            was != null && isNow == null -> {
                val fromText = monthDay(was)
                totals.add(
                    ImpactTotal(
                        label = "第 $book 部完成",
                        from = fromText,
                        to = "不再完成",
                        accessibility = "第 $book 部不再完成，原于 $fromText",
                    ),
                )
            }
        }
    }
    return totals
}

/** 预览只对它所算的那份输入有效：任务、日期、品数都要与面板当前一致才能拿去确认。 */
fun previewFits(preview: SequencePreview?, taskId: String, date: LocalDate, quantity: Int): Boolean =
    preview != null && preview.edit.taskId == taskId && preview.edit.date == date && preview.edit.quantity == quantity

/** 其他日期的完成部次或部数有变化才额外展示；所改当天的完成信息已在编辑页展示。 */
fun showsBookChange(preview: SequencePreview): Boolean =
    preview.impact.changedDays.any { day ->
        day.date != preview.edit.date &&
            (day.oldBooksAfter != day.newBooksAfter || day.oldDailyBooks != day.newDailyBooks)
    }

fun impactView(preview: SequencePreview, titles: List<String>, unit: String): ImpactView =
    impactDetails(preview, titles, unit, preview.edit.date)

/** 右侧“返回修改”统一为无框浅实底胶囊；起始品变化时左“仍然保存”（描边），仅部数变化时左“确认保存”（实心）。 */
fun impactActions(needsReaffirmation: Boolean): ImpactActions = if (needsReaffirmation) {
    ImpactActions(
        confirm = ImpactAction(label = "仍然保存", accessibility = "仍然保存", tone = ImpactButtonTone.OUTLINE),
        back = ImpactAction(label = "返回修改", accessibility = "返回修改", tone = ImpactButtonTone.SOFT),
    )
} else {
    ImpactActions(
        confirm = ImpactAction(label = "确认保存", accessibility = "确认保存", tone = ImpactButtonTone.SOLID),
        back = ImpactAction(label = "返回修改", accessibility = "返回修改", tone = ImpactButtonTone.SOFT),
    )
}

/** 基线没有所改当天；与日记录预览共用变化行与汇总的绘制数据。 */
fun baselineImpactView(preview: SequencePreview, titles: List<String>, unit: String): ImpactView =
    impactDetails(preview, titles, unit, null)

private fun impactDetails(
    preview: SequencePreview,
    titles: List<String>,
    unit: String,
    date: LocalDate?,
): ImpactView {
    val impact = preview.impact
    val rows = ArrayList<ImpactRow>()
    for (day in impact.changedDays) {
        if (day.date == date || !day.startChanged || day.oldStart == null || day.newStart == null) continue
        val dayText = monthDay(day.date)
        val from = "第${day.oldStart}$unit"
        val to = "第${day.newStart}$unit"
        rows.add(
            ImpactRow(
                date = dayText,
                from = from,
                to = to,
                accessibility = "$dayText，起始${unit}从${from}改为${to}",
            ),
        )
    }
    val title = if (rows.isNotEmpty()) "影响 ${rows.size} 天已有记录" else "累计部数会变"
    val subtitle = if (rows.isNotEmpty()) "每天${unit}数不变" else "已记品目不变"
    return ImpactView(
        title = title,
        subtitle = subtitle,
        rows = rows,
        totals = impactTotals(impact.before, impact.after),
        nextText = nextChapterSummary(impact.after.nextChapter, titles, unit),
        needsReaffirmation = impact.requiresReaffirmation,
    )
}

fun conflictLines(conflicts: List<AnchorConflict>, titles: List<String>, unit: String): List<String> =
    conflicts.map { conflict ->
        "${monthDay(conflict.date)}：保存时从${chapterText(conflict.confirmedStart, titles, unit)}起，" +
            "现在推出${chapterText(conflict.projectedStart, titles, unit)}"
    }
