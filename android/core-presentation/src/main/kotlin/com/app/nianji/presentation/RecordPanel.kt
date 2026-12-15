package com.app.nianji.presentation

import com.app.nianji.application.DayTask
import com.app.nianji.application.RecordMode
import com.app.nianji.application.SubtaskLine
import com.app.nianji.application.SubtaskValue
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.MAX_DAILY_QUANTITY
import com.app.nianji.domain.totalAfterSave
import com.app.nianji.domain.trimEcma

enum class EntryMode {
    DIRECT,
    SUBTASK,
}

data class ParsedQuantity(
    val value: Int?,
    val error: String?,
)

data class SubtaskSum(
    val total: Long,
    val error: String?,
)

data class SaveAction(
    val label: String,
    val enabled: Boolean,
    val danger: Boolean,
)

data class PanelPrefill(
    val mode: EntryMode,
    val quantityText: String,
    val subtaskTexts: List<String>,
)

data class SubtaskProgress(
    val text: String,
    val reached: Boolean,
)

enum class BusyKind {
    READ,
    SAVE,
    DELETE,
}

private val ASCII_DIGITS_RE = Regex("^[0-9]+$")
private val ALL_ZEROS_RE = Regex("^0+$")

private fun panelDayName(date: LocalDate, today: LocalDate): String =
    if (date == today) "今日" else monthDay(date)

fun panelTitle(date: LocalDate): String = panelTitleSegments(date).joinToString(" ")

/** 日期与总量说明各自成段，避免放大后只剩一个尾字。 */
fun panelTitleSegments(date: LocalDate): List<String> = listOf("${monthDay(date)} ·", "当天总量")

fun quantityPlaceholder(date: LocalDate, today: LocalDate): String =
    if (date == today) "输入今日总数" else "输入当天总数"

fun parseQuantity(text: String, hasRecord: Boolean = false): ParsedQuantity {
    val trimmed = text.trimEcma()
    if (trimmed.isEmpty()) return ParsedQuantity(value = null, error = null)
    if (!ASCII_DIGITS_RE.matches(trimmed)) {
        return ParsedQuantity(value = null, error = "请填写整数")
    }
    if (ALL_ZEROS_RE.matches(trimmed)) {
        return ParsedQuantity(value = null, error = "0 不算记录")
    }
    val parsed = trimmed.toLongOrNull()
    if (parsed == null || parsed > MAX_DAILY_QUANTITY.toLong()) {
        return ParsedQuantity(value = null, error = "单日最多 ${grouped(MAX_DAILY_QUANTITY)}")
    }
    return ParsedQuantity(value = parsed.toInt(), error = null)
}

/** 清空输入框时主按钮安全停留在禁用态，删除统一由右上角垃圾桶触发。 */
fun quantitySaveAction(
    date: LocalDate,
    today: LocalDate,
    parsed: ParsedQuantity,
    unit: String,
    hasRecord: Boolean = false,
): SaveAction {
    val value = parsed.value
    val waiting = if (date == today) "请输入今日总数" else "请输入当天总数"
    return if (value == null) {
        SaveAction(label = waiting, enabled = false, danger = false)
    } else {
        SaveAction(label = "${panelDayName(date, today)}记为 ${amount(value, unit)}", enabled = true, danger = false)
    }
}

fun clearLabel(date: LocalDate, today: LocalDate): String =
    if (date == today) "删除今日记录" else "删除${monthDay(date)}的记录"

/** 素面零跳动删除确认标题（使用已保存的量，不取未保存草稿）。 */
fun recordDeleteTitle(date: LocalDate, today: LocalDate, actual: Long, unit: String): String =
    "删除${panelDayName(date, today)} ${amount(actual, unit)}记录？"

/** 素面零跳动删除确认副句。 */
fun recordDeleteNote(actual: Long, unit: String): String =
    "总计将减少 ${amount(actual, unit)}"

/** 删除前说明影响的是已保存的量，不使用输入框中尚未保存的数量。 */
fun deleteWarning(date: LocalDate, today: LocalDate, actual: Long, unit: String): String =
    "${clearLabel(date, today)}？总计将减少 ${amount(actual, unit)}"

/** 顺序通读删除会重排之后的进度；具体影响天数要预览后才知道，有变化时进入影响预览。 */
fun sequenceDeleteWarning(date: LocalDate, today: LocalDate): String =
    "${clearLabel(date, today)}？之后的进度会重算，有变化时先列出影响再确认"

/** 面板进行中提示按操作区分，删除时不显示“正在保存”。 */
fun busyText(kind: BusyKind): String = when (kind) {
    BusyKind.DELETE -> "正在删除…"
    BusyKind.SAVE -> "正在保存…"
    BusyKind.READ -> "正在读取…"
}

fun targetShortcut(target: Int): String = "按目标 ${grouped(target)}"

/** “按目标”旁的小字：这天已有记录时写原来的量。 */
fun previousText(task: DayTask): String? =
    task.actual?.let { "已记 ${amount(it, task.unit)}" }

/** savedDay 为这天已保存的量（没有记录为 null），newDay 为保存后这天的量（保存后不再有记录为 null）。 */
fun afterSaveText(
    savedTotal: Long,
    savedDay: Long?,
    newDay: Long?,
    unit: String,
    danger: Boolean = false,
): String = "${if (danger) "删除" else "保存"}后总计 ${amount(totalAfterSave(savedTotal, savedDay, if (danger) null else newDay), unit)}"

private const val MAX_SAFE_SUBTASK_INT: Long = 9_007_199_254_740_991L

/** 子项的空格算 0；有一项不是整数就报错，合计只加能解析的项。 */
fun subtaskSum(texts: List<String>): SubtaskSum {
    var total = 0L
    var error: String? = null
    for (text in texts) {
        val trimmed = text.trimEcma()
        if (trimmed.isEmpty()) continue
        if (!ASCII_DIGITS_RE.matches(trimmed)) {
            error = "请填写整数"
            continue
        }
        val parsed = trimmed.toLongOrNull()
        if (parsed == null || parsed > MAX_SAFE_SUBTASK_INT) {
            error = "单日最多 ${grouped(MAX_DAILY_QUANTITY)}"
            continue
        }
        total = if (total > Long.MAX_VALUE - parsed) Long.MAX_VALUE else total + parsed
    }
    if (total > MAX_DAILY_QUANTITY.toLong()) {
        error = "单日最多 ${grouped(MAX_DAILY_QUANTITY)}"
    }
    return SubtaskSum(total = total, error = error)
}

/** 各子项全空或为 0 时主按钮安全禁用；删除统一由右上角垃圾桶触发。 */
fun subtaskSaveAction(
    date: LocalDate,
    today: LocalDate,
    sum: SubtaskSum,
    unit: String,
    hasRecord: Boolean = false,
): SaveAction {
    val waiting = if (date == today) "填写分项后保存" else "填写当天分项后保存"
    return if (sum.error == null && sum.total > 0L) {
        SaveAction(label = "${panelDayName(date, today)}记为 ${amount(sum.total, unit)}", enabled = true, danger = false)
    } else {
        SaveAction(label = waiting, enabled = false, danger = false)
    }
}

/** 按当日配置的子项顺序给出各项的量；调用前 subtaskSum 已确认没有错误。 */
fun subtaskValues(lines: List<SubtaskLine>, texts: List<String>): List<SubtaskValue> =
    lines.mapIndexed { index, line ->
        val trimmed = texts.getOrElse(index) { "" }.trimEcma()
        SubtaskValue(key = line.key, quantity = if (trimmed.isEmpty()) 0 else trimmed.toInt())
    }

/** 无阻塞自由切换方式后，若当天已有另一种方式的记录，给出单行轻注。 */
fun switchReplaceHint(existing: RecordMode?, current: EntryMode, date: LocalDate, today: LocalDate): String? {
    val day = if (date == today) "今日" else "这天"
    if (existing == RecordMode.SUBTASK && current == EntryMode.DIRECT) return "保存后将替换${day}分项记录"
    if (existing == RecordMode.DIRECT && current == EntryMode.SUBTASK) return "保存后将替换${day}总量记录"
    return null
}

/** 打开面板时的预填：有子项且这天不是直接填总量时用分项，其余用总量。 */
fun panelPrefill(task: DayTask): PanelPrefill {
    val subtaskMode = task.subtasks.isNotEmpty() && task.mode != RecordMode.DIRECT
    return PanelPrefill(
        mode = if (subtaskMode) EntryMode.SUBTASK else EntryMode.DIRECT,
        quantityText = if (task.mode == RecordMode.DIRECT && task.actual != null) task.actual.toString() else "",
        subtaskTexts = task.subtasks.map { line ->
            if (line.actual == null || line.actual == 0) "" else line.actual.toString()
        },
    )
}

/** 子项行名称下方的“目标 500 声”。 */
fun partTarget(target: Int, unit: String = ""): String {
    val suffix = unit.trimEcma()
    return if (suffix.isEmpty()) "目标 ${grouped(target)}" else "目标 ${amount(target, suffix)}"
}

/** 分项汇总行：增量进度；达标后明确反馈并供界面收起“全部按目标”胶囊。 */
fun subtaskProgress(
    sum: SubtaskSum,
    dailyTarget: Int?,
    unit: String,
    date: LocalDate,
    today: LocalDate,
): SubtaskProgress {
    if (dailyTarget != null && sum.error == null && sum.total >= dailyTarget.toLong()) {
        val day = if (date == today) "今日" else "当天"
        val text = if (sum.total == dailyTarget.toLong()) {
            "已达${day}目标 ${amount(dailyTarget, unit)}"
        } else {
            "已填 ${amount(sum.total, unit)}（目标 ${grouped(dailyTarget)}）"
        }
        return SubtaskProgress(text = text, reached = true)
    }
    if (dailyTarget != null) {
        return SubtaskProgress(text = "已填 ${grouped(sum.total)} / ${amount(dailyTarget, unit)}", reached = false)
    }
    return SubtaskProgress(text = "已填 ${amount(sum.total, unit)}", reached = false)
}

/** 所有子项是否都已按各自目标填齐（用于收起“全部按目标”死胶囊）。 */
fun allSubtasksAtTarget(lines: List<SubtaskLine>, texts: List<String>): Boolean =
    lines.isNotEmpty() && lines.indices.all { index ->
        val trimmed = texts.getOrElse(index) { "" }.trimEcma()
        val parsed = if (ASCII_DIGITS_RE.matches(trimmed)) trimmed.toLongOrNull() else null
        parsed != null && parsed >= lines[index].target.toLong()
    }

/** 子项下方的合计行“合计 21 遍”，数字加粗。 */
fun subtaskTotalParts(sum: SubtaskSum, unit: String): List<TextPart> = listOf(
    TextPart(text = "合计 ", strong = false),
    TextPart(text = grouped(sum.total), strong = true),
    TextPart(text = " $unit", strong = false),
)
