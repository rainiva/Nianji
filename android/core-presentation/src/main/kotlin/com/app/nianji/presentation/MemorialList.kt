package com.app.nianji.presentation

import com.app.nianji.domain.MemorialDay

const val TEN_FAST_DAYS_NOTE: String = "十斋日为每月农历初一、初八、十四、十五、十八、廿三、廿四、廿八、廿九、三十（小月为廿七至廿九）"

data class MemorialRowModel(
    val id: String,
    val name: String,
    val detail: String,
    val detailSegments: List<String>,
    val countdown: String,
    val daysAway: Int,
    val isToday: Boolean,
    val spoken: String,
)

data class MemorialSection(
    val title: String,
    val rows: List<MemorialRowModel>,
)

data class MemorialPageModel(
    val featuredLabel: String?,
    val featured: MemorialRowModel?,
    val sections: List<MemorialSection>,
    val fastDaysNote: String,
)

private fun memorialRow(day: MemorialDay, index: Int): MemorialRowModel {
    val date = "${monthDay(day.date)} ${weekday(day.date)}"
    val lunar = lunarText(day.lunar)
    val isToday = day.daysAway == 0
    val countdown = if (isToday) "今天" else "还有 ${day.daysAway} 天"
    return MemorialRowModel(
        id = "memorial-$index",
        name = day.name,
        detail = "$date · $lunar",
        detailSegments = listOf("$date ·", lunar),
        countdown = countdown,
        daysAway = day.daysAway,
        isToday = isToday,
        spoken = "${day.name}，$date，$lunar，$countdown",
    )
}

private fun groupMemorialsByYear(days: List<MemorialDay>, startIndex: Int): List<MemorialSection> {
    val titles = ArrayList<String>()
    val groupedRows = ArrayList<MutableList<MemorialRowModel>>()
    days.forEachIndexed { offset, day ->
        val title = "${day.date.substring(0, 4)}年"
        if (titles.isEmpty() || titles.last() != title) {
            titles.add(title)
            groupedRows.add(ArrayList())
        }
        groupedRows.last().add(memorialRow(day, startIndex + offset))
    }
    return titles.indices.map { i -> MemorialSection(title = titles[i], rows = groupedRows[i]) }
}

fun memorialSections(days: List<MemorialDay>): List<MemorialSection> = groupMemorialsByYear(days, 0)

/** 方案 A 页面模型：首条独立为“最近／今日”润玉轻卡，其余按公历年归入润玉大卡。 */
fun memorialPageModel(days: List<MemorialDay>): MemorialPageModel {
    if (days.isEmpty()) {
        return MemorialPageModel(
            featuredLabel = null,
            featured = null,
            sections = emptyList(),
            fastDaysNote = TEN_FAST_DAYS_NOTE,
        )
    }
    val featured = memorialRow(days[0], 0)
    return MemorialPageModel(
        featuredLabel = if (featured.isToday) "今日" else "最近",
        featured = featured,
        sections = groupMemorialsByYear(days.drop(1), 1),
        fastDaysNote = TEN_FAST_DAYS_NOTE,
    )
}
