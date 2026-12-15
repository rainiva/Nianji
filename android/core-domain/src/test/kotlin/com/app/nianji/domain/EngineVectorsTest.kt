package com.app.nianji.domain

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * 直读仓库共享真源 tests/fixtures/engine-vectors.json，确保 Kotlin 纯规则引擎与鸿蒙 TS 逐条一致。
 */
class EngineVectorsTest {
    private fun loadVectorsRoot(): Map<String, Any?> {
        val candidates = listOf(
            File("../tests/fixtures/engine-vectors.json"),
            File("../../tests/fixtures/engine-vectors.json"),
            File("tests/fixtures/engine-vectors.json"),
        )
        val file = candidates.firstOrNull { it.isFile }
            ?: error("engine-vectors.json not found from ${File(".").absolutePath}")
        @Suppress("UNCHECKED_CAST")
        return SimpleTestJson(file.readText(Charsets.UTF_8)).parse() as Map<String, Any?>
    }

    @Test
    fun matchesAllSequentialCasesInEngineVectors() {
        val root = loadVectorsRoot()
        @Suppress("UNCHECKED_CAST")
        val cases = root["sequentialCases"] as List<Map<String, Any?>>
        assertTrue(cases.size >= 7)

        for (item in cases) {
            val id = item["id"] as String
            @Suppress("UNCHECKED_CAST")
            val given = item["given"] as Map<String, Any?>
            @Suppress("UNCHECKED_CAST")
            val expected = item["expected"] as Map<String, Any?>

            val chapterCount = (given["chapterCount"] as Number).toInt()
            val baseline = Baseline(
                completedBooks = (given["baselineBooks"] as Number).toLong(),
                progressChapters = (given["baselineProgress"] as Number).toInt(),
            )
            @Suppress("UNCHECKED_CAST")
            val dailyCounts = (given["dailyCounts"] as List<Number>).map { it.toInt() }
            val days = dailyCounts.mapIndexed { idx, qty ->
                SequentialDay(date = addDays("2026-11-01", idx), quantity = qty)
            }

            val result = projectSequential(chapterCount, baseline, days)
            assertEquals("$id completeBooks", (expected["completeBooks"] as Number).toLong(), result.totalBooks)
            assertEquals("$id progressChapters", (expected["progressChapters"] as Number).toInt(), result.progressChapters)
            assertEquals("$id nextChapter", (expected["nextChapter"] as Number).toInt(), result.nextChapter)
            assertEquals("$id newBooks", (expected["newBooks"] as Number).toLong(), result.newBooksDuringApp)
        }
    }

    @Test
    fun matchesHistoryImpactCaseInEngineVectors() {
        val root = loadVectorsRoot()
        @Suppress("UNCHECKED_CAST")
        val item = root["historyImpactCase"] as Map<String, Any?>
        val chapterCount = (item["chapterCount"] as Number).toInt()
        val baseline = Baseline(
            completedBooks = (item["baselineBooks"] as Number).toLong(),
            progressChapters = (item["baselineProgress"] as Number).toInt(),
        )
        @Suppress("UNCHECKED_CAST")
        val beforeList = (item["before"] as List<Map<String, Any?>>).map { row ->
            SequentialDay(date = row["date"] as String, quantity = (row["quantity"] as Number).toInt())
        }
        @Suppress("UNCHECKED_CAST")
        val change = item["change"] as Map<String, Any?>
        val editedDate = change["date"] as String
        val newQty = (change["newQuantity"] as Number).toInt()
        val afterList = beforeList.map { day ->
            if (day.date == editedDate) day.copy(quantity = newQty) else day
        }

        val impact = compareHistory(
            chapterCount = chapterCount,
            original = SequentialHistory(baseline, beforeList),
            candidate = SequentialHistory(baseline, afterList),
            editedDate = editedDate,
        )

        @Suppress("UNCHECKED_CAST")
        val expected = item["expected"] as Map<String, Any?>
        assertEquals((expected["completeBooksBefore"] as Number).toLong(), impact.before.totalBooks)
        assertEquals((expected["completeBooksAfter"] as Number).toLong(), impact.after.totalBooks)
        assertEquals((expected["changedDays"] as Number).toInt(), impact.changedDays.size)
        assertEquals(expected["needsExplicitConfirmation"] as Boolean, impact.requiresReaffirmation)

        @Suppress("UNCHECKED_CAST")
        val expectedBefore = item["before"] as List<Map<String, Any?>>
        expectedBefore.forEachIndexed { idx, row ->
            @Suppress("UNCHECKED_CAST")
            val expectedChapters = (row["inferredChapters"] as List<Number>).map { it.toInt() }
            assertEquals("before[$idx]", expectedChapters, impact.before.days[idx].chapterPreview)
        }

        @Suppress("UNCHECKED_CAST")
        val expectedAfter = item["after"] as List<Map<String, Any?>>
        expectedAfter.forEachIndexed { idx, row ->
            @Suppress("UNCHECKED_CAST")
            val expectedChapters = (row["inferredChapters"] as List<Number>).map { it.toInt() }
            assertEquals("after[$idx]", expectedChapters, impact.after.days[idx].chapterPreview)
        }
    }

    @Test
    fun matchesCountAndFreeCasesInEngineVectors() {
        val root = loadVectorsRoot()
        val window = TaskWindow(TaskKind.COUNT, "2026-11-01", null)
        @Suppress("UNCHECKED_CAST")
        val countCases = root["countCases"] as List<Map<String, Any?>>
        for (item in countCases) {
            val id = item["id"] as String
            if (item.containsKey("goal")) {
                val goal = (item["goal"] as Number).toInt()
                val actual = (item["actual"] as Number).toInt()
                val baseline = (item["baseline"] as Number).toLong()
                val normalized = normalizeEntry(
                    window,
                    GoalVersion("2026-11-01", goal, emptyList()),
                    DailyEntry.Direct(actual),
                )!!
                val actualFromEntry = dayActual(normalized)
                assertEquals(id, DayStatus.valueOf(item["expectedStatus"] as String), dayStatus(actualFromEntry, goal))
                assertEquals(id, (item["expectedTotal"] as Number).toLong(), countTotal(baseline, listOf(actualFromEntry)))
            } else {
                @Suppress("UNCHECKED_CAST")
                val subs = (item["subtasks"] as List<Number>).map { it.toInt() }
                val goalVersion = GoalVersion(
                    effectiveFrom = "2026-11-01",
                    dailyTarget = subs.size * 500,
                    subtasks = subs.indices.map { i -> SubtaskPlan("k$i", "子项$i", 500) },
                )
                val normalized = normalizeEntry(
                    window,
                    goalVersion,
                    DailyEntry.Subtask(subs.mapIndexed { i, qty -> SubtaskEntryValue("k$i", qty) }),
                )
                val expectedParent = (item["expectedParentTotal"] as? Number)?.toLong()
                if (expectedParent == null) {
                    assertNull(id, normalized)
                } else {
                    assertEquals(id, expectedParent, dayActual(normalized!!))
                }
            }
        }

        @Suppress("UNCHECKED_CAST")
        val freeCases = root["freeCases"] as List<Map<String, Any?>>
        for (item in freeCases) {
            val id = item["id"] as String
            val chapterCount = (item["chapterCount"] as Number).toInt()
            @Suppress("UNCHECKED_CAST")
            val chapters = item["chapters"] as Map<String, Number>
            val normalized = normalizeFreeDay(
                chapterCount,
                chapters.entries.map { (k, v) -> FreeItem(k.toInt(), v.toInt()) },
            )!!
            val totalInstances = normalized.sumOf { it.repeatCount }
            assertEquals(id, (item["expectedTotalChapterInstances"] as Number).toInt(), totalInstances)
        }
    }
}

private class SimpleTestJson(private val text: String) {
    private var pos = 0

    fun parse(): Any? {
        skipWs()
        val v = readValue()
        skipWs()
        require(pos == text.length) { "Trailing tokens at $pos" }
        return v
    }

    private fun readValue(): Any? {
        skipWs()
        return when (text[pos]) {
            '{' -> readObject()
            '[' -> readArray()
            '"' -> readString()
            't' -> { pos += 4; true }
            'f' -> { pos += 5; false }
            'n' -> { pos += 4; null }
            else -> readNumber()
        }
    }

    private fun readObject(): Map<String, Any?> {
        pos += 1
        skipWs()
        val map = LinkedHashMap<String, Any?>()
        if (text[pos] == '}') { pos += 1; return map }
        while (true) {
            skipWs()
            val key = readString()
            skipWs()
            require(text[pos++] == ':')
            map[key] = readValue()
            skipWs()
            when (text[pos++]) {
                ',' -> continue
                '}' -> return map
                else -> error("Invalid object at $pos")
            }
        }
    }

    private fun readArray(): List<Any?> {
        pos += 1
        skipWs()
        val list = ArrayList<Any?>()
        if (text[pos] == ']') { pos += 1; return list }
        while (true) {
            list.add(readValue())
            skipWs()
            when (text[pos++]) {
                ',' -> continue
                ']' -> return list
                else -> error("Invalid array at $pos")
            }
        }
    }

    private fun readString(): String {
        require(text[pos++] == '"')
        val sb = StringBuilder()
        while (pos < text.length) {
            val ch = text[pos++]
            if (ch == '"') return sb.toString()
            if (ch == '\\') {
                when (val esc = text[pos++]) {
                    '"', '\\', '/' -> sb.append(esc)
                    'n' -> sb.append('\n')
                    'r' -> sb.append('\r')
                    't' -> sb.append('\t')
                    'u' -> {
                        sb.append(text.substring(pos, pos + 4).toInt(16).toChar())
                        pos += 4
                    }
                    else -> error("Unknown escape \\$esc")
                }
            } else {
                sb.append(ch)
            }
        }
        error("Unterminated string")
    }

    private fun readNumber(): Number {
        val start = pos
        if (text[pos] == '-') pos += 1
        while (pos < text.length && (text[pos].isDigit() || text[pos] in ".eE+-")) pos += 1
        val raw = text.substring(start, pos)
        return if (raw.contains('.') || raw.contains('e', true)) raw.toDouble() else raw.toLong()
    }

    private fun skipWs() {
        while (pos < text.length && text[pos].isWhitespace()) pos += 1
    }
}
