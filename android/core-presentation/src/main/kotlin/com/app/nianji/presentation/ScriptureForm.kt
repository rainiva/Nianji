package com.app.nianji.presentation

import com.app.nianji.application.TaskUse
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.MAX_CHAPTERS
import com.app.nianji.domain.RuleViolation
import com.app.nianji.domain.ScriptureSpec
import com.app.nianji.domain.defaultChapterTitles
import com.app.nianji.domain.isArchivedBy
import com.app.nianji.domain.trimEcma
import com.app.nianji.domain.validateScriptureSpec

val SEGMENT_UNITS: List<String> = listOf("品", "卷", "分", "章")

data class ChapterDraft(
    val titles: List<String>,
    val edited: List<Boolean>,
    val rememberedTitles: Map<Int, String> = emptyMap(),
)

enum class ScriptureField {
    TITLE,
    UNIT,
    COUNT,
    CHAPTERS,
}

data class ScriptureFieldError(
    val field: ScriptureField,
    val message: String,
)

data class ScriptureFormResult(
    val spec: ScriptureSpec?,
    val error: ScriptureFieldError?,
)

private val SCRIPTURE_DIGITS_RE = Regex("^[0-9]+$")
private val LINE_BREAK_RE = Regex("\\r?\\n")

fun resizeTitles(draft: ChapterDraft, count: Int, unit: String): ChapterDraft {
    val generated = try {
        defaultChapterTitles(count, unit)
    } catch (e: RuleViolation) {
        if (e.code == "INVALID_CHAPTER_COUNT") return draft
        throw e
    }
    val remembered = LinkedHashMap<Int, String>(draft.rememberedTitles)
    draft.titles.forEachIndexed { index, title ->
        if (draft.edited.getOrElse(index) { false }) remembered[index] = title
    }
    val nextTitles = ArrayList<String>(generated.size)
    val nextEdited = ArrayList<Boolean>(generated.size)
    generated.forEachIndexed { index, title ->
        val keep = remembered.containsKey(index)
        nextTitles.add(remembered[index] ?: title)
        nextEdited.add(keep)
    }
    for (index in generated.indices) remembered.remove(index)
    return ChapterDraft(
        titles = nextTitles,
        edited = nextEdited,
        rememberedTitles = remembered,
    )
}

fun pastedTitles(text: String): List<String> =
    text.split(LINE_BREAK_RE).map { it.trimEcma() }.filter { it.isNotEmpty() }

/** 被引用的经典粘贴时须保持原段数，避免变更已锁定的结构。 */
fun pasteMismatch(count: Int): String = "粘贴的行数须等于 $count"

private fun scriptureFailed(field: ScriptureField, message: String): ScriptureFormResult =
    ScriptureFormResult(spec = null, error = ScriptureFieldError(field = field, message = message))

fun buildScriptureSpec(
    title: String,
    unit: String,
    countText: String,
    titles: List<String>,
): ScriptureFormResult {
    var spec: ScriptureSpec? = null
    var violation: RuleViolation? = null
    try {
        spec = validateScriptureSpec(ScriptureSpec(title = title, segmentUnit = unit, chapterTitles = titles))
    } catch (e: RuleViolation) {
        violation = e
    }
    if (violation?.code == "EMPTY_TITLE") return scriptureFailed(ScriptureField.TITLE, "请填写名称")
    if (violation?.code == "EMPTY_UNIT") return scriptureFailed(ScriptureField.UNIT, "请填写分段单位")
    val trimmed = countText.trimEcma()
    if (trimmed.isEmpty()) return scriptureFailed(ScriptureField.COUNT, "请填写段数")
    val parsedCount = if (SCRIPTURE_DIGITS_RE.matches(trimmed)) trimmed.toIntOrNull() else null
    if (parsedCount == null || parsedCount != titles.size || violation?.code == "INVALID_CHAPTER_COUNT") {
        return scriptureFailed(ScriptureField.COUNT, "段数须是 1 到 ${grouped(MAX_CHAPTERS)} 之间的整数")
    }
    if (violation?.code == "EMPTY_CHAPTER_TITLE") {
        val blank = titles.indexOfFirst { it.trimEcma().isEmpty() }
        return scriptureFailed(ScriptureField.CHAPTERS, "第${blank + 1}段的名称不能为空")
    }
    if (violation != null) throw violation
    return ScriptureFormResult(spec = spec, error = null)
}

fun lockHint(locked: Boolean): String? =
    if (locked) "已有日课或记录引用：分段单位与段数已锁定，只能改名称" else null

fun scriptureDeleteTitle(title: String): String = "删除「$title」？"

fun scriptureDeleteConfirm(freeDays: Int): String =
    if (freeDays == 0) "尚无日课或记录引用，删除后无法恢复"
    else "${grouped(freeDays)} 天的自由选品记录将一并删除，无法恢复"

/** 删除行说明直接写这次删除带走什么，与日课的删除行一致。 */
fun scriptureDeleteNote(freeDays: Int): String =
    if (freeDays == 0) "没有日课或记录引用"
    else "连同 ${grouped(freeDays)} 天的自由选品记录一起删除"

/** 自填单位清空的片刻，序号与说明按“段”显示，不出现“第1”“各名称”。 */
fun shownUnit(unit: String): String {
    val trimmed = unit.trimEcma()
    return trimmed.ifEmpty { "段" }
}

/** 被日课引用时不能删除，说明是哪几项；没有日课引用时为 null。 */
fun scriptureDeleteBlocked(tasks: List<TaskUse>, today: LocalDate): String? {
    if (tasks.isEmpty()) return null
    val isArch: (TaskUse) -> Boolean = { use -> isArchivedBy(use.window, today) }
    val names = tasks.joinToString("、") { use -> "「${use.name}」${if (isArch(use)) "（已归档）" else ""}" }
    val which = if (tasks.size == 1) "那项" else "这些"
    val verb = if (tasks.all(isArch)) "删除" else "归档并删除"
    return "被${names}引用，${verb}${which}日课后才能删除这部经典"
}
