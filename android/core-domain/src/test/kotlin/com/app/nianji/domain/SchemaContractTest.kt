package com.app.nianji.domain

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * 校验 Android Schema.kt 与鸿蒙 entry/src/main/ets/domain/Schema.ts 共享同一份 SQLite 结构契约，防双端漂移。
 */
class SchemaContractTest {
    private fun normalizeSql(sql: String): String =
        sql.replace(Regex("\\s+"), " ").trim()

    private fun extractStringLiterals(tsBlock: String): List<String> {
        val result = ArrayList<String>()
        var i = 0
        while (i < tsBlock.length) {
            when (val ch = tsBlock[i]) {
                '`', '\'' -> {
                    val start = i + 1
                    i += 1
                    while (i < tsBlock.length && tsBlock[i] != ch) {
                        if (tsBlock[i] == '\\') i += 2 else i += 1
                    }
                    result.add(tsBlock.substring(start, i))
                    i += 1
                }
                else -> i += 1
            }
        }
        return result
    }

    private fun extractArrayBlock(tsText: String, constName: String): String {
        val marker = "const $constName: string[] = ["
        val start = tsText.indexOf(marker)
        require(start >= 0) { "Missing $constName in Harmony Schema.ts" }
        val bodyStart = start + marker.length
        val end = tsText.indexOf("];", bodyStart)
        require(end > bodyStart) { "Unterminated $constName in Harmony Schema.ts" }
        return tsText.substring(bodyStart, end)
    }

    @Test
    fun schemaVersionStatementsAndMigrationsMatchHarmonySourceExactly() {
        assertEquals(3, SCHEMA_VERSION)
        assertEquals(setOf(1, 2), SCHEMA_MIGRATIONS.keys)
        assertEquals(21, SCHEMA_STATEMENTS.size)

        val candidates = listOf(
            File("../entry/src/main/ets/domain/Schema.ts"),
            File("../../entry/src/main/ets/domain/Schema.ts"),
            File("entry/src/main/ets/domain/Schema.ts"),
        )
        val harmonySchema = candidates.firstOrNull { it.isFile }
            ?: error("HarmonyOS Schema.ts not found from ${File(".").absolutePath}")
        val tsText = harmonySchema.readText(Charsets.UTF_8)

        assertTrue(tsText.contains("export const SCHEMA_VERSION: number = $SCHEMA_VERSION;"))

        val harmonyV2 = extractStringLiterals(extractArrayBlock(tsText, "LONG_GOAL_HISTORY_STATEMENTS"))
            .map(::normalizeSql)
        val harmonyV3 = extractStringLiterals(extractArrayBlock(tsText, "V3_STATEMENTS"))
            .map(::normalizeSql)

        assertEquals(harmonyV2, SCHEMA_MIGRATIONS.getValue(1).map(::normalizeSql))
        assertEquals(harmonyV3, SCHEMA_MIGRATIONS.getValue(2).map(::normalizeSql))

        val baseBlock = extractArrayBlock(tsText, "SCHEMA_STATEMENTS")
        val baseLiterals = extractStringLiterals(baseBlock)
            .map { it.replace("\${SCHEMA_VERSION}", SCHEMA_VERSION.toString()) }
            .map(::normalizeSql)
        val harmonyAll = baseLiterals.dropLast(1) + harmonyV2 + harmonyV3 + listOf(baseLiterals.last())

        assertEquals(harmonyAll.size, SCHEMA_STATEMENTS.size)
        assertEquals(harmonyAll, SCHEMA_STATEMENTS.map(::normalizeSql))
        assertEquals(
            "INSERT OR IGNORE INTO app_meta(key, value) VALUES('schema_version', '3')",
            normalizeSql(SCHEMA_STATEMENTS.last()),
        )

        val createdTables = HashSet<String>()
        val tableCreate = Regex("^CREATE TABLE IF NOT EXISTS ([a-z_]+)\\b")
        val indexOn = Regex("^CREATE INDEX IF NOT EXISTS [a-z_]+ ON ([a-z_]+)\\(")
        for (stmt in SCHEMA_STATEMENTS.map(::normalizeSql)) {
            tableCreate.find(stmt)?.let { createdTables.add(it.groupValues[1]) }
            indexOn.find(stmt)?.let {
                val targetTable = it.groupValues[1]
                assertTrue("Index created before table $targetTable", createdTables.contains(targetTable))
            }
        }
        assertEquals(13, createdTables.size)
    }
}
