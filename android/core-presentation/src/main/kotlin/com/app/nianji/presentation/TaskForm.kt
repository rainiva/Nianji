package com.app.nianji.presentation

import com.app.nianji.application.GoalInput
import com.app.nianji.application.NewTask
import com.app.nianji.application.SubtaskInput
import com.app.nianji.domain.Baseline
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.MAX_DAILY_QUANTITY
import com.app.nianji.domain.RuleViolation
import com.app.nianji.domain.ScheduleSpec
import com.app.nianji.domain.TaskDefinition
import com.app.nianji.domain.TaskKind
import com.app.nianji.domain.checkSequentialBaseline
import com.app.nianji.domain.dailyCircles
import com.app.nianji.domain.subtaskCircles
import com.app.nianji.domain.trimEcma
import kotlin.math.floor

val UNIT_CHOICES: List<String> = listOf("声", "遍", "部", "次")
const val DEFAULT_COUNT_UNIT: String = "声"

data class FixedDefaults(
    val unit: String,
    val dailyTarget: String,
)

val FIXED_DEFAULTS: FixedDefaults = FixedDefaults(unit = "遍", dailyTarget = "1")

enum class NewTaskKind {
    COUNT,
    SEQUENTIAL,
    FIXED,
}

/** 新建日课类型切换下方的一行说明；普通日课不加。 */
fun kindHint(kind: NewTaskKind): String? = when (kind) {
    NewTaskKind.SEQUENTIAL -> "按顺序往下读，自动累计部数"
    NewTaskKind.FIXED -> "固定读某一品，不计入顺序通读"
    NewTaskKind.COUNT -> null
}

data class SequenceForm(
    val name: String,
    val scriptureId: String?,
    val chapterCount: Int,
    val segmentUnit: String,
    val dailyTarget: String,
    val longGoal: String,
    val baselineBooks: String,
    val baselineProgress: String,
    val activeFrom: LocalDate,
    val schedule: ScheduleSpec? = null,
)

data class SubtaskRow(
    val key: String?,
    val name: String,
    val target: String,
)

data class TaskForm(
    val name: String,
    val unit: String,
    val dailyTarget: String,
    val longGoal: String,
    val baseline: String,
    val activeFrom: LocalDate,
    val subtasks: List<SubtaskRow>,
    val schedule: ScheduleSpec? = null,
)

enum class TaskField {
    NAME,
    UNIT,
    DAILY_TARGET,
    LONG_GOAL,
    BASELINE,
    ACTIVE_FROM,
    SUBTASKS,
    SCRIPTURE,
}

data class FieldError(
    val field: TaskField,
    val message: String,
)

data class FormResult(
    val task: NewTask?,
    val errors: List<FieldError>,
)

private const val NOT_WHOLE: String = "请填写整数"
private const val MAX_SAFE_INT_LONG: Long = 9_007_199_254_740_991L
private val FORM_DIGITS_RE = Regex("^[0-9]+$")

private sealed interface OptionalNumber {
    data object Empty : OptionalNumber
    data object Invalid : OptionalNumber
    data class Valid(val value: Long) : OptionalNumber
}

private fun parseOptional(text: String): OptionalNumber {
    val trimmed = text.trimEcma()
    if (trimmed.isEmpty()) return OptionalNumber.Empty
    if (!FORM_DIGITS_RE.matches(trimmed)) return OptionalNumber.Invalid
    val parsed = trimmed.toLongOrNull() ?: return OptionalNumber.Invalid
    if (parsed > MAX_SAFE_INT_LONG) return OptionalNumber.Invalid
    return OptionalNumber.Valid(parsed)
}

private fun filledRows(rows: List<SubtaskRow>): List<SubtaskRow> =
    rows.filter { it.name.trimEcma().isNotEmpty() || it.target.trimEcma().isNotEmpty() }

private fun failedForm(field: TaskField, message: String): FormResult =
    FormResult(task = null, errors = listOf(FieldError(field, message)))

/** 新建与编辑共用文字解析；业务规则仍由 TaskService 校验。 */
fun parseCountForm(form: TaskForm): FormResult {
    val errors = ArrayList<FieldError>()
    val dailyTarget = when (val p = parseOptional(form.dailyTarget)) {
        OptionalNumber.Empty -> null
        OptionalNumber.Invalid -> {
            errors.add(FieldError(TaskField.DAILY_TARGET, NOT_WHOLE))
            null
        }
        is OptionalNumber.Valid -> {
            if (p.value > MAX_DAILY_QUANTITY.toLong()) {
                errors.add(FieldError(TaskField.DAILY_TARGET, "每日目标不能超过 ${grouped(MAX_DAILY_QUANTITY)}"))
                null
            } else {
                p.value.toInt()
            }
        }
    }
    val longGoal = when (val p = parseOptional(form.longGoal)) {
        OptionalNumber.Empty -> null
        OptionalNumber.Invalid -> {
            errors.add(FieldError(TaskField.LONG_GOAL, NOT_WHOLE))
            null
        }
        is OptionalNumber.Valid -> p.value
    }
    val baseline = when (val p = parseOptional(form.baseline)) {
        OptionalNumber.Empty -> 0L
        OptionalNumber.Invalid -> {
            errors.add(FieldError(TaskField.BASELINE, NOT_WHOLE))
            0L
        }
        is OptionalNumber.Valid -> p.value
    }
    val subtasks = ArrayList<SubtaskInput>()
    var subtaskError = false
    for (row in filledRows(form.subtasks)) {
        when (val p = parseOptional(row.target)) {
            OptionalNumber.Empty, OptionalNumber.Invalid -> subtaskError = true
            is OptionalNumber.Valid -> {
                if (p.value > Int.MAX_VALUE.toLong()) {
                    subtaskError = true
                } else {
                    subtasks.add(SubtaskInput(key = row.key, name = row.name, target = p.value.toInt()))
                }
            }
        }
    }
    if (subtaskError) errors.add(FieldError(TaskField.SUBTASKS, "子项目标请填写整数"))
    if (errors.isNotEmpty()) return FormResult(task = null, errors = errors)

    val definition = TaskDefinition(
        kind = TaskKind.COUNT,
        name = form.name,
        unit = form.unit,
        scriptureId = null,
        fixedChapterId = null,
        baselineQuantity = baseline,
        baselineBooks = 0L,
        baselineProgress = 0,
        longGoal = longGoal,
    )
    return FormResult(
        task = NewTask(
            definition = definition,
            activeFrom = form.activeFrom,
            goal = GoalInput(dailyTarget = dailyTarget, subtasks = subtasks),
            schedule = form.schedule,
            newScripture = null,
        ),
        errors = emptyList(),
    )
}

fun buildNewTask(form: TaskForm): FormResult = parseCountForm(form)

/** 顺序表单共用解析；编辑保存不把解析出的基线写入 TaskEdit。 */
fun parseSequenceForm(form: SequenceForm): FormResult {
    if (form.scriptureId == null) return failedForm(TaskField.SCRIPTURE, "请选择经典")
    val errors = ArrayList<FieldError>()
    val dailyTarget = when (val p = parseOptional(form.dailyTarget)) {
        OptionalNumber.Empty -> null
        OptionalNumber.Invalid -> {
            errors.add(FieldError(TaskField.DAILY_TARGET, NOT_WHOLE))
            null
        }
        is OptionalNumber.Valid -> {
            if (p.value > MAX_DAILY_QUANTITY.toLong()) {
                errors.add(FieldError(TaskField.DAILY_TARGET, "每日目标不能超过 ${grouped(MAX_DAILY_QUANTITY)}"))
                null
            } else {
                p.value.toInt()
            }
        }
    }
    val longGoal = when (val p = parseOptional(form.longGoal)) {
        OptionalNumber.Empty -> null
        OptionalNumber.Invalid -> {
            errors.add(FieldError(TaskField.LONG_GOAL, NOT_WHOLE))
            null
        }
        is OptionalNumber.Valid -> p.value
    }
    val booksParsed = parseOptional(form.baselineBooks)
    val progressParsed = parseOptional(form.baselineProgress)
    var baselineBooks = 0L
    var baselineProgress = 0
    if (booksParsed is OptionalNumber.Invalid || progressParsed is OptionalNumber.Invalid) {
        errors.add(FieldError(TaskField.BASELINE, NOT_WHOLE))
    } else {
        baselineBooks = if (booksParsed is OptionalNumber.Valid) booksParsed.value else 0L
        val rawProgress = if (progressParsed is OptionalNumber.Valid) progressParsed.value else 0L
        if (rawProgress >= form.chapterCount.toLong()) {
            errors.add(FieldError(TaskField.BASELINE, "这一轮已读的须少于 ${amount(form.chapterCount, form.segmentUnit)}"))
        } else {
            baselineProgress = rawProgress.toInt()
            try {
                checkSequentialBaseline(Baseline(completedBooks = baselineBooks, progressChapters = baselineProgress), form.chapterCount)
            } catch (e: RuleViolation) {
                when (e.code) {
                    "BASELINE_PROGRESS_OUT_OF_RANGE" ->
                        errors.add(FieldError(TaskField.BASELINE, "这一轮已读的须少于 ${amount(form.chapterCount, form.segmentUnit)}"))
                    "INVALID_BASELINE" -> errors.add(FieldError(TaskField.BASELINE, NOT_WHOLE))
                    else -> throw e
                }
            }
        }
    }
    if (errors.isNotEmpty()) return FormResult(task = null, errors = errors)

    val definition = TaskDefinition(
        kind = TaskKind.SEQUENTIAL,
        name = form.name,
        unit = null,
        scriptureId = form.scriptureId,
        fixedChapterId = null,
        baselineQuantity = 0L,
        baselineBooks = baselineBooks,
        baselineProgress = baselineProgress,
        longGoal = longGoal,
    )
    return FormResult(
        task = NewTask(
            definition = definition,
            activeFrom = form.activeFrom,
            goal = GoalInput(dailyTarget = dailyTarget, subtasks = emptyList()),
            schedule = form.schedule,
            newScripture = null,
        ),
        errors = emptyList(),
    )
}

fun buildSequenceTask(form: SequenceForm): FormResult = parseSequenceForm(form)

/** 固定品与普通日课字段相同，只是多绑定经与品。 */
fun buildFixedTask(form: TaskForm, scriptureId: String?, chapterId: String?): FormResult {
    if (scriptureId == null || chapterId == null) return failedForm(TaskField.SCRIPTURE, "请选择经典与品")
    val result = buildNewTask(form)
    val task = result.task ?: return result
    return result.copy(
        task = task.copy(
            definition = task.definition.copy(scriptureId = scriptureId, fixedChapterId = chapterId),
        ),
    )
}

enum class SubtaskSumTone {
    MISSING_TARGET,
    UNDER,
    MATCH,
    OVER,
}

data class SubtaskSumState(
    val text: String,
    val tone: SubtaskSumTone,
)

/** 子项逐行实时核对与色板三态。 */
fun subtaskSumState(dailyTarget: String, rows: List<SubtaskRow>): SubtaskSumState? {
    val filled = filledRows(rows)
    if (filled.isEmpty()) return null
    val targetParsed = parseOptional(dailyTarget)
    if (targetParsed !is OptionalNumber.Valid) {
        return SubtaskSumState(text = "设子项须先填每日目标", tone = SubtaskSumTone.MISSING_TARGET)
    }
    val target = targetParsed.value
    var sum = 0L
    for (row in filled) {
        val v = parseOptional(row.target)
        if (v is OptionalNumber.Valid) sum += v.value
    }
    return when {
        sum < target -> SubtaskSumState(text = "子项合计 ${grouped(sum)}，还差 ${grouped(target - sum)}", tone = SubtaskSumTone.UNDER)
        sum > target -> SubtaskSumState(text = "子项合计 ${grouped(sum)}，多了 ${grouped(sum - target)}", tone = SubtaskSumTone.OVER)
        else -> SubtaskSumState(text = "子项合计 ${grouped(sum)}，与每日目标一致", tone = SubtaskSumTone.MATCH)
    }
}

fun subtaskSumHint(dailyTarget: String, rows: List<SubtaskRow>): String? =
    subtaskSumState(dailyTarget, rows)?.text

private fun formatScaledNumber(scaled: Double, label: String, suffix: String): String {
    val scaled100 = floor(scaled * 100.0 + 0.5).toLong()
    val num = if (scaled100 % 100L == 0L) {
        grouped(scaled100 / 100L)
    } else {
        val frac = (scaled100 % 100L).toString().padStart(2, '0').trimEnd('0')
        "${scaled100 / 100L}.$frac"
    }
    return "$num $label$suffix"
}

/** 大数字（>= 10,000）的易读换算轻注，如“10 万声”，避免多敲或漏敲零。 */
fun largeNumberHint(text: String, unit: String): String? {
    val parsed = parseOptional(text)
    if (parsed !is OptionalNumber.Valid || parsed.value < 10_000L) return null
    val suffix = unit.trimEcma()
    return if (parsed.value >= 100_000_000L) {
        formatScaledNumber(parsed.value.toDouble() / 100_000_000.0, "亿", suffix)
    } else {
        formatScaledNumber(parsed.value.toDouble() / 10_000.0, "万", suffix)
    }
}

/** 每日目标下方的实时提示：“49 遍 · 7 圈，每圈 7 遍”。 */
fun targetHint(dailyTarget: String, unit: String, rows: List<SubtaskRow>): String? {
    val parsed = parseOptional(dailyTarget)
    if (parsed !is OptionalNumber.Valid) return null
    val target = parsed.value
    if (target <= 1L || target > MAX_DAILY_QUANTITY.toLong()) return null
    val parts = ArrayList<Long>()
    var partsValid = true
    for (row in filledRows(rows)) {
        val v = parseOptional(row.target)
        if (v !is OptionalNumber.Valid || v.value == 0L) partsValid = false
        else parts.add(v.value)
    }
    val sum = parts.fold(0L) { acc, v -> acc + v }
    val circles = if (partsValid && parts.isNotEmpty() && sum == target) {
        subtaskCircles(parts, List(parts.size) { null })
    } else {
        dailyCircles(target, null)
    }
    val count = circles.segments.sumOf { it.circles }
    val trimmedUnit = unit.trimEcma()
    val tail = (listOf("$count 圈") + circleParts(circles, trimmedUnit)).joinToString("，")
    return "${amount(target, trimmedUnit)} · $tail"
}

/** 同名允许但提示。 */
fun duplicateNameHint(name: String, existing: List<String>): String? {
    val trimmed = name.trimEcma()
    if (trimmed.isEmpty()) return null
    return if (existing.any { it.trimEcma() == trimmed }) "已有同名日课，仍可保存" else null
}

fun startDateText(activeFrom: LocalDate, today: LocalDate): String =
    if (activeFrom == today) "${monthDay(activeFrom)}（今天）" else monthDay(activeFrom)

/** 服务拒绝新建时，错误该显示在哪个字段；不属于任何字段为 null（显示在保存按钮上方）。 */
fun taskErrorField(error: Throwable, hasSubtasks: Boolean): TaskField? {
    if (error !is RuleViolation) return null
    return when (error.code) {
        "EMPTY_NAME" -> TaskField.NAME
        "EMPTY_UNIT" -> TaskField.UNIT
        "INVALID_GOAL" -> if (hasSubtasks) TaskField.SUBTASKS else TaskField.DAILY_TARGET
        "INVALID_LONG_GOAL" -> TaskField.LONG_GOAL
        "INVALID_BASELINE", "BASELINE_PROGRESS_OUT_OF_RANGE" -> TaskField.BASELINE
        "MISSING_SCRIPTURE", "INCOMPLETE_FIXED_CHAPTER", "SCRIPTURE_NOT_FOUND", "CHAPTER_NOT_FOUND" -> TaskField.SCRIPTURE
        "FUTURE_DATE", "INVALID_DATE" -> TaskField.ACTIVE_FROM
        else -> null
    }
}
