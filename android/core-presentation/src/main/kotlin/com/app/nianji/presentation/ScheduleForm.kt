package com.app.nianji.presentation

import com.app.nianji.application.DayTask
import com.app.nianji.application.OffPlanReason
import com.app.nianji.domain.EVERY_DAY_SCHEDULE
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.PauseSpan
import com.app.nianji.domain.ScheduleKind
import com.app.nianji.domain.ScheduleSpec
import com.app.nianji.domain.addDays
import com.app.nianji.domain.daysBetween
import com.app.nianji.domain.validateScheduleSpec

data class ScheduleOptionItem(
    val kind: ScheduleKind,
    val title: String,
    val subtitle: String?,
)

val SCHEDULE_OPTIONS: List<ScheduleOptionItem> = listOf(
    ScheduleOptionItem(ScheduleKind.EVERY_DAY, "每天", null),
    ScheduleOptionItem(ScheduleKind.WEEKLY, "每周", null),
    ScheduleOptionItem(ScheduleKind.LUNAR_FIRST_FIFTEENTH, "初一、十五", "农历每月初一、十五（闰月照常）"),
    ScheduleOptionItem(ScheduleKind.LUNAR_TEN_FAST, "十斋日", "初一、初八、十四、十五、十八、廿三、廿四、廿八、廿九、三十（小月顺推）"),
    ScheduleOptionItem(ScheduleKind.LUNAR_CUSTOM, "自选农历日", null),
)

val WEEKDAY_LABELS: List<String> = listOf("一", "二", "三", "四", "五", "六", "日")

val LUNAR_DAY_LABELS: List<String> = listOf(
    "初一", "初二", "初三", "初四", "初五",
    "初六", "初七", "初八", "初九", "初十",
    "十一", "十二", "十三", "十四", "十五",
    "十六", "十七", "十八", "十九", "二十",
    "廿一", "廿二", "廿三", "廿四", "廿五",
    "廿六", "廿七", "廿八", "廿九", "三十",
)

const val LUNAR_CUSTOM_THIRTY_NOTE: String = "小月没有三十时，自动落在该月廿九；闰月照常。"

fun lunarDayLabel(day: Int): String = LUNAR_DAY_LABELS.getOrElse(day - 1) { day.toString() }

/** 重复周期在表单与折叠区里的一行摘要。 */
fun scheduleSummary(spec: ScheduleSpec): String {
    val valid = validateScheduleSpec(spec)
    return when (valid.kind) {
        ScheduleKind.EVERY_DAY -> "每天"
        ScheduleKind.LUNAR_FIRST_FIFTEENTH -> "农历 · 初一、十五"
        ScheduleKind.LUNAR_TEN_FAST -> "农历 · 十斋日"
        ScheduleKind.WEEKLY -> {
            val days = valid.weekdays.orEmpty()
            "每周${days.joinToString("、") { WEEKDAY_LABELS[it - 1] }}"
        }
        ScheduleKind.LUNAR_CUSTOM -> {
            val days = valid.lunarDays.orEmpty()
            if (days.size <= 3) {
                "农历 · ${days.joinToString("、") { lunarDayLabel(it) }}"
            } else {
                "农历 · ${days.take(2).joinToString("、") { lunarDayLabel(it) }}等 ${days.size} 天"
            }
        }
    }
}

/** 切换每周某天（至少保留 1 天；全选 7 天时在确认时由 validateScheduleSpec 自动归一为每天）。 */
fun toggleWeekday(current: List<Int>, day: Int): List<Int> {
    if (day in current) {
        if (current.size <= 1) return current.toList()
        return current.filter { it != day }
    }
    return (current + day).sorted()
}

/** 切换自选农历某天（至少保留 1 天）。 */
fun toggleLunarDay(current: List<Int>, day: Int): List<Int> {
    if (day in current) {
        if (current.size <= 1) return current.toList()
        return current.filter { it != day }
    }
    return (current + day).sorted()
}

fun buildDraftSchedule(kind: ScheduleKind, weekdays: List<Int>, lunarDays: List<Int>): ScheduleSpec = when (kind) {
    ScheduleKind.WEEKLY -> validateScheduleSpec(
        ScheduleSpec(ScheduleKind.WEEKLY, weekdays = weekdays.ifEmpty { listOf(6, 7) }),
    )
    ScheduleKind.LUNAR_CUSTOM -> validateScheduleSpec(
        ScheduleSpec(ScheduleKind.LUNAR_CUSTOM, lunarDays = lunarDays.ifEmpty { listOf(1, 15) }),
    )
    ScheduleKind.LUNAR_FIRST_FIFTEENTH -> ScheduleSpec(ScheduleKind.LUNAR_FIRST_FIFTEENTH)
    ScheduleKind.LUNAR_TEN_FAST -> ScheduleSpec(ScheduleKind.LUNAR_TEN_FAST)
    ScheduleKind.EVERY_DAY -> EVERY_DAY_SCHEDULE
}

enum class PauseActionMode {
    NEW,
    RESUME_MANUAL,
    PAUSED_AUTO,
    SCHEDULED,
}

data class PauseActionRowModel(
    val title: String,
    val note: String,
    val mode: PauseActionMode,
)

/** 编辑页末尾暂停入口的客观结果文案。 */
fun pauseActionRow(pause: PauseSpan?, today: LocalDate): PauseActionRowModel {
    if (pause == null) {
        return PauseActionRowModel("暂停日课", "暂停期间不计入今日目标，历史保留", PauseActionMode.NEW)
    }
    if (pause.startDate > today) {
        val tail = if (pause.resumeDate == null) "手动恢复" else "${monthDay(pause.resumeDate!!)}恢复"
        return PauseActionRowModel("已安排暂停", "${monthDay(pause.startDate)}起暂停，$tail", PauseActionMode.SCHEDULED)
    }
    val resumeDate = pause.resumeDate
    if (resumeDate == null) {
        return PauseActionRowModel("恢复日课", "${monthDay(pause.startDate)}起已暂停，点此恢复", PauseActionMode.RESUME_MANUAL)
    }
    val lastPaused = addDays(resumeDate, -1)
    val span = if (pause.startDate == lastPaused) {
        "${monthDay(pause.startDate)}暂停"
    } else {
        "${monthDay(pause.startDate)}～${monthDay(lastPaused)}暂停"
    }
    return PauseActionRowModel("暂停中", "$span，${monthDay(resumeDate)}恢复", PauseActionMode.PAUSED_AUTO)
}

/** 今天已有记录时默认明天起暂停，否则默认今天起暂停。 */
fun defaultPauseStart(hasTodayRecord: Boolean, today: LocalDate): LocalDate =
    if (hasTodayRecord) addDays(today, 1) else today

/** 若修改开始暂停日期后 >= 恢复日期，自动将恢复日期顺延至开始日次日。 */
fun normalizePauseDates(start: LocalDate, resume: LocalDate?): LocalDate? {
    if (resume == null) return null
    return if (resume <= start) addDays(start, 1) else resume
}

/** 暂停半屏底部 1 句动态人话结论。 */
fun pausePreviewSentence(
    start: LocalDate,
    autoResume: Boolean,
    resume: LocalDate?,
    today: LocalDate,
): String {
    val startLabel = when (start) {
        today -> "今天"
        addDays(today, 1) -> "明天"
        else -> monthDay(start)
    }
    if (!autoResume || resume == null) {
        return "${startLabel}起暂停，需要时再手动恢复。"
    }
    val effectiveResume = requireNotNull(normalizePauseDates(start, resume))
    val days = daysBetween(start, effectiveResume)
    return "${startLabel}起暂停 $days 天，${monthDay(effectiveResume)}自动恢复。"
}

/** 折叠区内每一项的原因短注。 */
fun offPlanReasonNote(task: DayTask): String {
    if (task.offPlanReason == OffPlanReason.PAUSED) {
        val resume = task.pause?.resumeDate
        return if (resume != null) "已暂停 · ${monthDay(resume)}恢复" else "已暂停 · 手动恢复"
    }
    return "计划：${scheduleSummary(task.schedule)}"
}
