package com.app.nianji.presentation

import com.app.nianji.application.FreeDayLine
import com.app.nianji.application.FreeDayView
import com.app.nianji.application.FreeItemInput
import com.app.nianji.application.FreeItemLine
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.trimEcma
import kotlin.math.max
import kotlin.math.min

const val FREE_EMPTY_LIBRARY: String = "还没有经典。先新建一部，再回来选品目。"

/** 自由选品抬头只给精确日期坐标（底部按钮已写明“今日”或具体日期），避免与按钮重复及凌晨日界前歧义。 */
fun freeDateSegments(date: LocalDate): List<String> = listOf(monthDay(date))

fun freeCaptionSegments(totalText: String): List<String> = listOf("$totalText ·", "不计入顺序通读")

/** 仅在自由面板自动补读成功后显示；其他记录面板仍使用各自的恢复方式。 */
const val FREE_STALE_RECORD: String = "这一天的自由选品刚在别处改过，已重新读取，请核对后再保存"
const val FREE_FUTURE_MISSING: String = "这一天的已有记录已不存在，未来日期只能修改已有记录"

data class ScriptureChoice(
    val id: String,
    val title: String,
)

data class ChapterChoice(
    val id: String,
    val ordinal: Int,
    val title: String,
)

private const val LONG_CHAPTER_TITLE_LENGTH: Int = 10

/** 自由选品品目区自适应形态：无自定义品名用 5 列数字格；有品名用 2 列润玉牌；超长卷名或大字号用 1 列宽牌。 */
enum class FreePickerLayout {
    COMPACT_GRID,
    TWO_COLUMN_CARDS,
    ONE_COLUMN_CARDS,
}

const val FREE_CARD_HEIGHT: Int = 58
const val FREE_CARD_GAP: Int = 8
const val FREE_CARD_PITCH: Int = FREE_CARD_HEIGHT + FREE_CARD_GAP
const val FREE_CARD_GRID_MAX_HEIGHT: Int = 216

/** 整部经只要存在超长段名（如按卷列举多品），已选列表统一采用两层排版，保持同表节奏一致。 */
fun isLongChapterLibrary(chapters: List<ChapterChoice>): Boolean =
    chapters.any { it.title.trimEcma().length > LONG_CHAPTER_TITLE_LENGTH }

/** 只要至少有一品填写了不同于默认“第N品”的名称，即视为有自定义品名。 */
fun hasCustomChapterTitles(chapters: List<ChapterChoice>, unit: String): Boolean =
    chapters.any { chapter ->
        val title = chapter.title.trimEcma()
        title.isNotEmpty() && title != chapterHeadLabel(chapter.ordinal, unit)
    }

fun freePickerLayout(chapters: List<ChapterChoice>, unit: String, stacked: Boolean): FreePickerLayout {
    if (!hasCustomChapterTitles(chapters, unit)) return FreePickerLayout.COMPACT_GRID
    if (stacked || isLongChapterLibrary(chapters)) return FreePickerLayout.ONE_COLUMN_CARDS
    return FreePickerLayout.TWO_COLUMN_CARDS
}

fun freePickerColumns(layout: FreePickerLayout): Int = when (layout) {
    FreePickerLayout.COMPACT_GRID -> 5
    FreePickerLayout.TWO_COLUMN_CARDS -> 2
    FreePickerLayout.ONE_COLUMN_CARDS -> 1
}

/** 品目牌下行品名：未自定义或与默认“第N品”相同时返回空串，避免上下两行重复。 */
fun freeCardSubtitle(chapter: ChapterChoice, unit: String): String {
    val title = chapter.title.trimEcma()
    return if (title.isEmpty() || title == chapterHeadLabel(chapter.ordinal, unit)) "" else title
}

/** 自由选品常规字号按库中最多段数锁定 5 列网格行数（1～3行），避免在长经与短卷间切换时面板高度上下跳动。 */
fun chapterRowCount(maxChapters: Int): Int {
    val rows = if (maxChapters <= 0) 0 else (maxChapters + 4) / 5
    return min(3, max(1, rows))
}

/** 两列/一列品目牌可视高度：<= 3 行按实际行数收紧，> 3 行封顶 216 微露第 4 行顶部暗示可滚。 */
fun freeCardGridHeight(chapterCount: Int, layout: FreePickerLayout): Int {
    val columns = freePickerColumns(layout)
    val count = max(1, chapterCount)
    val rows = max(1, (count + columns - 1) / columns)
    return if (rows <= 3) rows * FREE_CARD_PITCH - FREE_CARD_GAP else FREE_CARD_GRID_MAX_HEIGHT
}

fun chapterHeadLabel(ordinal: Int, unit: String): String = "第$ordinal$unit"

/** 当天已有自由选品的经在最前，其次按最近使用，其余保持原顺序（创建先后）。 */
fun orderScriptures(
    all: List<ScriptureChoice>,
    recentIds: List<String>,
    dayIds: List<String>,
): List<ScriptureChoice> {
    val dayRank = HashMap<String, Int>(dayIds.size)
    dayIds.forEachIndexed { idx, id -> dayRank.putIfAbsent(id, idx) }
    val recentRank = HashMap<String, Int>(recentIds.size)
    recentIds.forEachIndexed { idx, id -> recentRank.putIfAbsent(id, idx) }
    val originRank = HashMap<String, Int>(all.size)
    all.forEachIndexed { idx, s -> originRank.putIfAbsent(s.id, idx) }

    fun rank(id: String): Int {
        dayRank[id]?.let { return it }
        recentRank[id]?.let { return dayIds.size + it }
        return dayIds.size + recentIds.size + (originRank[id] ?: all.size)
    }
    return all.sortedBy { rank(it.id) }
}

fun toggleChapter(counts: Map<String, Int>, chapterId: String): Map<String, Int> {
    val next = LinkedHashMap(counts)
    if (next.containsKey(chapterId)) next.remove(chapterId) else next[chapterId] = 1
    return next
}

fun stepCount(counts: Map<String, Int>, chapterId: String, delta: Int): Map<String, Int> {
    val current = counts[chapterId] ?: return counts
    val next = LinkedHashMap(counts)
    val stepped = current.toLong() + delta.toLong()
    next[chapterId] = max(1L, min(Int.MAX_VALUE.toLong(), stepped)).toInt()
    return next
}

fun freeItems(chapters: List<ChapterChoice>, counts: Map<String, Int>): List<FreeItemInput> {
    val items = ArrayList<FreeItemInput>()
    for (chapter in chapters) {
        val count = counts[chapter.id] ?: continue
        items.add(FreeItemInput(chapterId = chapter.id, repeatCount = count))
    }
    return items
}

fun freeTotalText(counts: Map<String, Int>): String {
    var total = 0L
    for (count in counts.values) total += count.toLong()
    return "共 ${total} 品次"
}

fun prefillCounts(day: FreeDayView?): Map<String, Int> {
    val counts = LinkedHashMap<String, Int>()
    if (day != null) {
        for (item in day.items) counts[item.chapterId] = item.repeatCount
    }
    return counts
}

private fun freeDayName(date: LocalDate, today: LocalDate): String =
    if (date == today) "今日" else monthDay(date)

fun freeSaveAction(date: LocalDate, today: LocalDate, selected: Int, hasRecord: Boolean): SaveAction {
    if (date > today && !hasRecord) {
        return SaveAction(label = "只能修改已有记录", enabled = false, danger = false)
    }
    val day = freeDayName(date, today)
    return if (selected > 0) {
        SaveAction(label = "保存${day}自由选品", enabled = true, danger = false)
    } else {
        SaveAction(label = "选择品目后保存", enabled = false, danger = false)
    }
}

data class FreeSummaryRows(
    val scriptureTitle: String,
    val countText: String,
    val title: String,
    val detail: String,
)

private const val FREE_DETAIL_TITLE_MAX: Int = 2

private fun freeItemText(item: FreeItemLine, unit: String, showTitle: Boolean): String {
    val title = item.title.trimEcma()
    val label = if (showTitle && title.isNotEmpty()) {
        chapterLabel(item.ordinal, title, unit)
    } else {
        chapterHeadLabel(item.ordinal, unit)
    }
    return "$label ×${item.repeatCount}"
}

/** 两行展示与整句读屏共用同一份内容：1～2 品带品名，3 品及以上收简为品序；卡片首行左经名右品次，读屏仍拼整句。 */
fun freeSummaryRows(line: FreeDayLine): FreeSummaryRows {
    val showTitle = line.items.size <= FREE_DETAIL_TITLE_MAX
    val items = line.items.map { freeItemText(it, line.segmentUnit, showTitle) }
    val countText = "${line.instances} 品次"
    return FreeSummaryRows(
        scriptureTitle = line.title,
        countText = countText,
        title = "${line.title} · $countText",
        detail = items.joinToString(" · "),
    )
}

fun freeSummaryLine(line: FreeDayLine): String {
    val rows = freeSummaryRows(line)
    return if (rows.detail.isEmpty()) rows.title else "${rows.title} · ${rows.detail}"
}

fun freeDeleteTitle(date: LocalDate, today: LocalDate, instances: Long): String =
    "删除${freeDayName(date, today)} ${grouped(instances)} 品次记录？"

fun freeDeleteNote(instances: Long): String = "统计将减少 ${grouped(instances)} 品次"

fun freeDeleteWarning(date: LocalDate, today: LocalDate): String =
    "删除${if (date == today) "今日" else monthDay(date)}的自由选品？"
