package com.app.nianji.domain

data class ScriptureSpec(
    val title: String,
    val segmentUnit: String,
    val chapterTitles: List<String>,
)

private fun checkChapterCount(count: Int) {
    if (count !in 1..MAX_CHAPTERS) {
        throw RuleViolation("INVALID_CHAPTER_COUNT", "Chapter count must be an integer in 1..$MAX_CHAPTERS")
    }
}

fun defaultChapterTitles(chapterCount: Int, segmentUnit: String): List<String> {
    checkChapterCount(chapterCount)
    val unit = segmentUnit.trimEcma()
    return List(chapterCount) { index -> "第${index + 1}$unit" }
}

fun validateScriptureSpec(spec: ScriptureSpec): ScriptureSpec {
    val title = spec.title.trimEcma()
    if (title.isEmpty()) throw RuleViolation("EMPTY_TITLE", "Scripture title is required")
    val segmentUnit = spec.segmentUnit.trimEcma()
    if (segmentUnit.isEmpty()) throw RuleViolation("EMPTY_UNIT", "Segment unit is required")
    checkChapterCount(spec.chapterTitles.size)
    val chapterTitles = spec.chapterTitles.map { it.trimEcma() }
    if (chapterTitles.any { it.isEmpty() }) {
        throw RuleViolation("EMPTY_CHAPTER_TITLE", "Every chapter needs a title")
    }
    return ScriptureSpec(title = title, segmentUnit = segmentUnit, chapterTitles = chapterTitles)
}

fun structureChanged(current: ScriptureSpec, next: ScriptureSpec): Boolean =
    current.segmentUnit != next.segmentUnit || current.chapterTitles.size != next.chapterTitles.size

fun checkStructureChange(current: ScriptureSpec, next: ScriptureSpec, referenced: Boolean) {
    if (referenced && structureChanged(current, next)) {
        throw RuleViolation("SCRIPTURE_LOCKED", "A referenced scripture can only be renamed")
    }
}
