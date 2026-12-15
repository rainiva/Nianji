package com.app.nianji.domain

data class LunarDay(
    val month: Int,
    val day: Int,
    val leap: Boolean,
    val smallMonth: Boolean,
)

data class Memorial(
    val month: Int,
    val day: Int,
    val name: String,
)

const val TEN_FAST_DAY_MARK: String = "十斋日"

private val BIG_MONTH_FAST_DAYS = setOf(1, 8, 14, 15, 18, 23, 24, 28, 29, 30)
private val SMALL_MONTH_FAST_DAYS = setOf(1, 8, 14, 15, 18, 23, 24, 27, 28, 29)

val MEMORIALS: List<Memorial> = listOf(
    Memorial(1, 1, "弥勒菩萨圣诞"),
    Memorial(1, 6, "定光佛圣诞"),
    Memorial(2, 8, "释迦牟尼佛出家"),
    Memorial(2, 15, "释迦牟尼佛涅槃"),
    Memorial(2, 19, "观世音菩萨圣诞"),
    Memorial(2, 21, "普贤菩萨圣诞"),
    Memorial(3, 16, "准提菩萨圣诞"),
    Memorial(4, 4, "文殊菩萨圣诞"),
    Memorial(4, 8, "释迦牟尼佛圣诞"),
    Memorial(4, 28, "药王菩萨圣诞"),
    Memorial(5, 13, "伽蓝菩萨圣诞"),
    Memorial(6, 3, "韦驮菩萨圣诞"),
    Memorial(6, 19, "观世音菩萨成道"),
    Memorial(7, 13, "大势至菩萨圣诞"),
    Memorial(7, 15, "佛欢喜日"),
    Memorial(7, 24, "龙树菩萨圣诞"),
    Memorial(7, 30, "地藏菩萨圣诞"),
    Memorial(8, 22, "燃灯佛圣诞"),
    Memorial(9, 19, "观世音菩萨出家"),
    Memorial(9, 30, "药师佛圣诞"),
    Memorial(10, 5, "达摩祖师圣诞"),
    Memorial(11, 17, "阿弥陀佛圣诞"),
    Memorial(12, 8, "释迦牟尼佛成道"),
    Memorial(12, 23, "监斋菩萨圣诞"),
    Memorial(12, 29, "华严菩萨圣诞"),
)

fun isTenFastDay(lunar: LunarDay): Boolean =
    lunar.day in if (lunar.smallMonth) SMALL_MONTH_FAST_DAYS else BIG_MONTH_FAST_DAYS

/** 只标在正月份，闰月不重复；落在三十的遇小月提前到廿九。 */
fun memorialsOn(lunar: LunarDay): List<String> {
    if (lunar.leap) return emptyList()
    return MEMORIALS
        .filter { m -> m.month == lunar.month && (m.day == lunar.day || (m.day == 30 && lunar.smallMonth && lunar.day == 29)) }
        .map { it.name }
}

fun observancesOn(lunar: LunarDay): List<String> {
    val marks = if (isTenFastDay(lunar)) listOf(TEN_FAST_DAY_MARK) else emptyList()
    return marks + memorialsOn(lunar)
}

data class MemorialDay(
    val name: String,
    val date: LocalDate,
    val lunar: LunarDay,
    val daysAway: Int,
)

private const val MEMORIAL_SEARCH_DAYS: Int = 400

fun nextMemorials(start: LocalDate, lunarOf: (LocalDate) -> LunarDay): List<MemorialDay> {
    val found = ArrayList<MemorialDay>(MEMORIALS.size)
    val seen = HashSet<String>(MEMORIALS.size)
    var offset = 0
    while (offset < MEMORIAL_SEARCH_DAYS && seen.size < MEMORIALS.size) {
        val date = addDays(start, offset)
        val lunar = lunarOf(date)
        for (name in memorialsOn(lunar)) {
            if (seen.add(name)) {
                found.add(MemorialDay(name = name, date = date, lunar = lunar, daysAway = offset))
            }
        }
        offset += 1
    }
    return found
}
