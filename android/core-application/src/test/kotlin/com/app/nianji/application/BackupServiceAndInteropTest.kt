package com.app.nianji.application

import com.app.nianji.domain.FontScale
import com.app.nianji.domain.FontStyle
import com.app.nianji.domain.LocalClock
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.LunarDay
import com.app.nianji.domain.RuleViolation
import com.app.nianji.domain.ScheduleKind
import com.app.nianji.domain.ScheduleSpec
import com.app.nianji.domain.ScriptureSpec
import com.app.nianji.domain.TaskDefinition
import com.app.nianji.domain.TaskKind
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.security.MessageDigest

class BackupServiceAndInteropTest {
    private class JvmSha256Digest : Digest {
        override suspend fun sha256Hex(text: String): String {
            val bytes = MessageDigest.getInstance("SHA-256").digest(text.toByteArray(Charsets.UTF_8))
            return bytes.joinToString("") { "%02x".format(it) }
        }
    }

    private class MemoryBackupStore : BackupStore {
        val userFiles = HashMap<String, String>()
        var pending: String? = null
        var beforeRestore: String? = null
        var quarantined: String? = null
        var failWritePending = false
        var failPromote = false
        var failDiscard = false
        var cancelOnWritePending = false
        var cancelOnPromote = false
        var discardCount = 0

        override suspend fun writeUserFile(uri: String, text: String) {
            userFiles[uri] = text
        }

        override suspend fun readUserFile(uri: String): String =
            userFiles[uri] ?: throw IllegalStateException("Missing file: $uri")

        override suspend fun writePending(text: String) {
            if (cancelOnWritePending) {
                pending = text
                throw CancellationException("cancelled during writePending")
            }
            if (failWritePending) throw IllegalStateException("ENOSPC")
            pending = text
        }

        override suspend fun readPending(): String? = pending

        override suspend fun promotePending() {
            if (cancelOnPromote) throw CancellationException("cancelled during promote")
            if (failPromote) throw IllegalStateException("EIO promote")
            beforeRestore = pending ?: throw IllegalStateException("No pending file")
            pending = null
        }

        override suspend fun discardPending() {
            discardCount += 1
            if (failDiscard) throw IllegalStateException("EIO discard")
            pending = null
        }

        override suspend fun quarantinePending() {
            quarantined = pending
            pending = null
        }

        override suspend fun readBeforeRestore(): String? = beforeRestore
    }

    private class StubLunar : LunarPort {
        override fun lunarOf(date: LocalDate): LunarDay = LunarDay(10, 5, leap = false, smallMonth = false)
    }

    private fun repoRoot(): File {
        val candidates = listOf(File(".."), File("../.."), File("."))
        return candidates.firstOrNull { File(it, "entry/src/main/ets/application/BackupService.ts").isFile }
            ?: error("Repository root not found from ${File(".").absolutePath}")
    }

    private fun runHarmonyNode(script: String, stdinText: String = ""): String {
        val proc = ProcessBuilder(
            "node",
            "--import",
            "./tests/register-ets.mjs",
            "--input-type=module",
            "-e",
            script,
        )
            .directory(repoRoot())
            .redirectErrorStream(false)
            .start()
        if (stdinText.isNotEmpty()) {
            proc.outputStream.use { it.write(stdinText.toByteArray(Charsets.UTF_8)) }
        } else {
            proc.outputStream.close()
        }
        val stdout = proc.inputStream.bufferedReader(Charsets.UTF_8).readText()
        val stderr = proc.errorStream.bufferedReader(Charsets.UTF_8).readText()
        val exitCode = proc.waitFor()
        assertEquals("Harmony Node script failed: $stderr", 0, exitCode)
        return stdout.trim()
    }

    @Test
    fun backupTimestampAndCoreJsonMatchEcmaSpecExactly() {
        assertEquals("1970-01-01T08:00:00+08:00", backupTimestamp(0L, 480))
        assertEquals("1969-12-31T19:00:00-05:00", backupTimestamp(0L, -300))
        assertEquals("1970-01-01T00:00:00.123Z", backupTimestampUtc(123L))
        assertTrue(backupTimestampUtc(-62_167_305_600_000L).startsWith("-0001-"))
        assertTrue(isBackupTime("2026-11-08T10:20:00+08:00"))
        assertTrue(isBackupTime("2026-11-08T10:20:00.000Z"))
        assertTrue(!isBackupTime("2026-02-30T10:20:00+08:00"))
        assertTrue(!isBackupTime("2026-11-08T10:20:00"))

        // ECMA-262 Number::toString and lone surrogate escaping parity with JS JSON.stringify.
        assertEquals("0", CoreJson.stringifyCanonical(-0.0))
        assertEquals("1", CoreJson.stringifyCanonical(1.0))
        assertEquals("100000", CoreJson.stringifyCanonical(1e5))
        assertEquals("100000000000000000000", CoreJson.stringifyCanonical(1e20))
        assertEquals("1e+21", CoreJson.stringifyCanonical(1e21))
        assertEquals("0.00001", CoreJson.stringifyCanonical(1e-5))
        assertEquals("1e-7", CoreJson.stringifyCanonical(1e-7))
        assertEquals("\"\\ud800\"", CoreJson.stringifyString("\uD800"))
        assertEquals("\"\\udfff\"", CoreJson.stringifyString("\uDFFF"))
        assertEquals("\"\uD83D\uDE4F\"", CoreJson.stringifyString("\uD83D\uDE4F"))
        assertEquals(100L, CoreJson.parse("1e2"))
        assertEquals(1L, CoreJson.parse("1.0"))
        assertEquals(0L, CoreJson.parse("-0.0"))
    }

    @Test
    fun harmonyAndAndroidInteroperateByteForByteAcrossV3V2AndV1() = runBlocking {
        val exportedAt = "2026-11-08T10:20:00+08:00"
        val digest = JvmSha256Digest()

        // 1) HarmonyOS exports full 12-table V3, V2, and V1 backups.
        val harmonyExports = runHarmonyNode(
            """
            import { createHash } from 'node:crypto';
            import { openServices } from './tests/support/fixture.mjs';
            import { populateBackup } from './tests/support/backup-fixture.mjs';
            import { canonicalJson } from './entry/src/main/ets/application/BackupFormat.ts';
            const at = '$exportedAt';
            const hash = t => createHash('sha256').update(t).digest('hex');
            const s = await openServices();
            await populateBackup(s);
            const v3 = await s.backups.exportBackup(at);
            const mutate = fn => {
              const obj = JSON.parse(v3);
              fn(obj);
              obj.payloadHashSha256 = hash(canonicalJson(obj.payload));
              return canonicalJson(obj);
            };
            const v2 = mutate(b => {
              b.schemaVersion = 2; b.backupFormatVersion = 2;
              delete b.payload.scheduleVersions; delete b.payload.pauses; delete b.payload.dailyNotes;
            });
            const v1 = mutate(b => {
              b.schemaVersion = 1; b.backupFormatVersion = 1;
              delete b.payload.longGoalHistory;
              delete b.payload.scheduleVersions; delete b.payload.pauses; delete b.payload.dailyNotes;
            });
            console.log(JSON.stringify({ v3, v2, v1 }));
            s.db.close();
            """.trimIndent(),
        )

        @Suppress("UNCHECKED_CAST")
        val bundle = CoreJson.parse(harmonyExports) as Map<String, Any?>
        val harmonyV3 = bundle["v3"] as String
        val harmonyV2 = bundle["v2"] as String
        val harmonyV1 = bundle["v1"] as String

        // 2) Android restores Harmony V3 -> verifies views -> re-exports -> exact byte-for-byte match.
        SqliteJdbcDatabase().use { raw ->
            val db = SerialDatabase(raw)
            prepareDatabase(db, SequentialIds("and"))
            val clock = FixedClock(LocalClock(2026, 11, 5, 10), epoch = 1000L)
            val store = MemoryBackupStore()
            val settings = SettingsService(db, clock)
            val backups = BackupService(db, digest, store, clock)
            val days = DayQueryService(db, settings, StubLunar())
            val stats = StatsService(db, settings, StubLunar())

            val summary = backups.inspect(harmonyV3)
            assertEquals(exportedAt, summary.exportedAt)
            assertEquals(2, summary.taskCount)
            assertEquals(3, summary.recordCount)
            assertEquals(1, summary.scriptureCount)

            backups.restore(harmonyV3)
            assertNotNull(store.readBeforeRestore())
            assertNull(store.readPending())

            val restoredSettings = settings.getSettings()
            assertEquals(4, restoredSettings.dayStartHour)
            assertEquals(ColorMode.DARK, restoredSettings.colorMode)
            val day5 = days.dayView("2026-11-05")
            assertEquals("愿以此功德，庄严佛净土。", day5.note)
            assertEquals(2, day5.tasks.size)
            assertEquals(1, day5.freeDays.size)
            assertEquals(1, stats.overview().recordedDays)

            val androidReExport = backups.exportBackup(exportedAt)
            assertEquals(harmonyV3, androidReExport)

            // 3) Android restores Harmony V2 and V1 backups cleanly.
            backups.restore(harmonyV2)
            assertEquals(1, stats.overview().recordedDays)
            assertNull(days.dayView("2026-11-05").note)

            backups.restore(harmonyV1)
            assertEquals(1, stats.overview().recordedDays)
        }

        // 4) Android creates full 12-table dataset -> exports -> HarmonyOS restores & re-exports -> byte-for-byte match.
        val androidExported = SqliteJdbcDatabase().use { raw ->
            val db = SerialDatabase(raw)
            val ids = SequentialIds("android")
            prepareDatabase(db, ids)
            val clock = FixedClock(LocalClock(2026, 11, 5, 10), epoch = 2000L)
            val settings = SettingsService(db, clock)
            val scriptures = ScriptureService(db, ids, clock)
            val tasks = TaskService(db, ids, clock, settings)
            val records = DailyRecordService(db, ids, clock, settings)
            val sequences = SequenceService(db, ids, clock, settings)
            val freeDays = FreeChapterService(db, ids, clock, settings)
            val notes = DailyNoteService(db, clock, settings)
            val backups = BackupService(db, digest, MemoryBackupStore(), clock)

            val sId = scriptures.createScripture(ScriptureSpec("金刚经", "分", listOf("法会因由分", "善现启请分")))
            val chapters = scriptures.getScripture(sId).scripture.chapters
            val tCount = tasks.createTask(
                NewTask(
                    definition = TaskDefinition(TaskKind.COUNT, "静坐", "分钟", null, null, 30L, 0L, 0, 500L),
                    activeFrom = "2026-11-01",
                    goal = GoalInput(30, listOf(SubtaskInput(null, "晨坐", 15), SubtaskInput(null, "夜坐", 15))),
                    schedule = ScheduleSpec(ScheduleKind.WEEKLY, weekdays = listOf(1, 3, 5)),
                ),
            )
            tasks.updateDetails(tCount, TaskDetails("静坐", "分钟", 1000L, 30L))
            val subKeys = tasks.getTask(tCount).goals.first().subtasks.map { it.key }
            records.replaceDailySubtasks(RecordTarget(tCount, "2026-11-05", null), listOf(SubtaskValue(subKeys[0], 15)))
            val tSeq = tasks.createTask(
                NewTask(
                    definition = TaskDefinition(TaskKind.SEQUENTIAL, "通读金刚", null, sId, null, 0L, 0L, 0, 3L),
                    activeFrom = "2026-11-01",
                    goal = GoalInput(null, emptyList()),
                ),
            )
            sequences.confirmEdit(sequences.previewDay(tSeq, "2026-11-05", 1), reaffirmed = false)
            tasks.pauseTask(tSeq, "2026-11-06", "2026-11-09")
            freeDays.replaceFreeChapterDay(FreeDayTarget(sId, "2026-11-05", null), listOf(FreeItemInput(chapters[1].id, 2)))
            notes.setNote("2026-11-05", "安住当下，回向法界。")
            settings.setFontStyle(FontStyle.KAI)
            settings.setFontScale(FontScale.LARGE)
            settings.setLunarMarks(false)
            settings.setDayStartHour(4)

            backups.exportBackup(exportedAt)
        }

        val harmonyReExport = runHarmonyNode(
            """
            import { readFileSync } from 'node:fs';
            import { openServices } from './tests/support/fixture.mjs';
            const incoming = readFileSync(0, 'utf8');
            const s = await openServices();
            await s.backups.restore(incoming);
            const out = await s.backups.exportBackup('$exportedAt');
            console.log(out);
            s.db.close();
            """.trimIndent(),
            stdinText = androidExported,
        )
        assertEquals(androidExported, harmonyReExport)
    }

    @Test
    fun backupRejectsCorruptionSettlesCrashesAndPreservesSnapshotOnRollbackFailure() = runBlocking {
        val digest = JvmSha256Digest()
        val at = "2026-11-08T10:20:00+08:00"

        SqliteJdbcDatabase().use { raw ->
            val db = SerialDatabase(raw)
            val ids = SequentialIds("s")
            prepareDatabase(db, ids)
            val clock = FixedClock(LocalClock(2026, 11, 5, 10), epoch = 5000L)
            val store = MemoryBackupStore()
            val backups = BackupService(db, digest, store, clock)
            val notes = DailyNoteService(db, clock, SettingsService(db, clock))

            notes.setNote("2026-11-05", "原始记录")
            val valid = backups.exportBackup(at)

            // Reject invalid JSON, wrong format, tampered hash, version too new, deep nesting, missing nullable key, BOM datasetId, >32-bit Int overflow.
            val notJson = runCatching { backups.inspect("{bad") }.exceptionOrNull()
            assertTrue(notJson is RuleViolation && notJson.code == "BACKUP_NOT_JSON")
            val deepJson = "[".repeat(100) + "]".repeat(100)
            val deepErr = runCatching { backups.inspect(deepJson) }.exceptionOrNull()
            assertTrue(deepErr is RuleViolation && deepErr.code == "BACKUP_INVALID")
            val notNianji = runCatching { backups.inspect("""{"format":"other"}""") }.exceptionOrNull()
            assertTrue(notNianji is RuleViolation && notNianji.code == "BACKUP_NOT_NIANJI")
            val damaged = runCatching { backups.inspect(valid.replace("原始记录", "被篡改了")) }.exceptionOrNull()
            assertTrue(damaged is RuleViolation && damaged.code == "BACKUP_DAMAGED")
            val tooNew = runCatching {
                backups.inspect("""{"format":"nianji-backup","backupFormatVersion":99,"schemaVersion":99}""")
            }.exceptionOrNull()
            assertTrue(tooNew is RuleViolation && tooNew.code == "BACKUP_TOO_NEW")

            suspend fun rehash(mutator: (MutableMap<String, Any?>, MutableMap<String, Any?>) -> Unit): String {
                @Suppress("UNCHECKED_CAST")
                val doc = LinkedHashMap(CoreJson.parse(valid) as Map<String, Any?>)
                @Suppress("UNCHECKED_CAST")
                val payload = LinkedHashMap(doc["payload"] as Map<String, Any?>)
                mutator(doc, payload)
                doc["payload"] = payload
                doc["payloadHashSha256"] = digest.sha256Hex(canonicalJson(payload))
                return canonicalJson(doc)
            }

            // BOM / NBSP datasetId rejected.
            val bomDataset = rehash { doc, _ -> doc["datasetId"] = "\uFEFF\u00A0" }
            val bomErr = runCatching { backups.inspect(bomDataset) }.exceptionOrNull()
            assertTrue(bomErr is RuleViolation && bomErr.code == "BACKUP_INVALID")

            // Missing nullable column key (absent vs explicit null) rejected.
            val taskRowMissingNullable = linkedMapOf<String, Any?>(
                "id" to "t1", "kind" to "COUNT", "name" to "念佛",
                "scripture_id" to null, "fixed_chapter_id" to null,
                "active_from" to "2026-11-01", "archived_from" to null,
                "baseline_quantity" to 0L, "baseline_books" to 0L, "baseline_progress" to 0L,
                "long_goal" to null, "record_revision" to 0L, "sort_order" to 0L,
                "created_at_ms" to 1L, "updated_at_ms" to 1L,
            )
            val missingKeyBackup = rehash { _, payload -> payload["tasks"] = listOf(taskRowMissingNullable) }
            val missingKeyErr = runCatching { backups.inspect(missingKeyBackup) }.exceptionOrNull()
            assertTrue(missingKeyErr is RuleViolation && missingKeyErr.code == "BACKUP_INVALID")

            // >32-bit integer (2^32 + 1) in daily_target cannot silently truncate to 1 and bypass Goals validation.
            val overflowTargetBackup = rehash { _, payload ->
                val validTask = LinkedHashMap(taskRowMissingNullable)
                validTask["unit"] = "声"
                payload["tasks"] = listOf(validTask)
                payload["goalVersions"] = listOf(
                    linkedMapOf(
                        "id" to "g1", "task_id" to "t1", "effective_from" to "2026-11-01",
                        "daily_target" to 4_294_967_297L, "subtask_plan_json" to "[]", "created_at_ms" to 1L,
                    ),
                )
            }
            val overflowErr = runCatching { backups.restore(overflowTargetBackup) }.exceptionOrNull()
            assertTrue(overflowErr is RuleViolation && overflowErr.code == "BACKUP_INCONSISTENT")
            assertEquals("原始记录", notes.getNote("2026-11-05"))

            // writePending failure -> BACKUP_SAVE_CURRENT_FAILED (and discard failure does not swallow original error).
            notes.setNote("2026-11-05", "当前值")
            store.failWritePending = true
            store.failDiscard = true
            val saveFail = runCatching { backups.restore(valid) }.exceptionOrNull()
            assertTrue(saveFail is RuleViolation && saveFail.code == "BACKUP_SAVE_CURRENT_FAILED")
            assertEquals("当前值", notes.getNote("2026-11-05"))
            store.failWritePending = false
            store.failDiscard = false

            // promotePending failure -> BACKUP_PROMOTE_FAILED, data committed, settlePendingSnapshot completes promotion.
            store.failPromote = true
            val promoteFail = runCatching { backups.restore(valid) }.exceptionOrNull()
            assertTrue(promoteFail is RuleViolation && promoteFail.code == "BACKUP_PROMOTE_FAILED")
            assertEquals("原始记录", notes.getNote("2026-11-05"))
            assertNotNull(store.readPending())
            store.failPromote = false
            backups.settlePendingSnapshot()
            assertNull(store.readPending())
            assertNotNull(store.readBeforeRestore())

            // CancellationException during writePending and promotePending is rethrown cleanly (never swallowed).
            store.cancelOnWritePending = true
            val cancelWriteErr = runCatching { backups.restore(valid) }.exceptionOrNull()
            assertTrue(cancelWriteErr is CancellationException)
            assertNull(store.readPending())
            store.cancelOnWritePending = false

            store.cancelOnPromote = true
            val cancelPromoteErr = runCatching { backups.restore(valid) }.exceptionOrNull()
            assertTrue(cancelPromoteErr is CancellationException)
            store.cancelOnPromote = false
            store.discardPending()

            // Concurrent restores serialize cleanly through recoveryMutex.
            val concurrent = listOf(
                async { backups.restore(valid) },
                async { backups.restore(valid) },
            )
            concurrent.awaitAll()
            assertNull(store.readPending())

            // settlePendingSnapshot: same hash -> discard; different hash -> promote; corrupt -> quarantine.
            store.beforeRestore = null
            store.pending = valid
            backups.settlePendingSnapshot()
            assertNull(store.pending)
            assertNull(store.beforeRestore)

            notes.setNote("2026-11-05", "修改后记录")
            store.pending = valid
            backups.settlePendingSnapshot()
            assertNull(store.pending)
            assertEquals(valid, store.beforeRestore)

            store.pending = "not-json-at-all"
            backups.settlePendingSnapshot()
            assertNull(store.pending)
            assertEquals("not-json-at-all", store.quarantined)

            // System restore notice roundtrip.
            val notice = SystemRestoreNotice(SystemRestoreNoticeKind.SUCCESS, "已恢复", at)
            backups.saveSystemRestoreNotice(notice)
            assertEquals(notice, backups.readSystemRestoreNotice())
            backups.clearSystemRestoreNotice()
            assertNull(backups.readSystemRestoreNotice())

            // Real SqlRollbackError during COMMIT (after writePending succeeded): pendingWritten == true, recoverySaved == true.
            val commitRollbackFailDb = object : SqlDatabase by db {
                override suspend fun <T> transaction(work: suspend (SqlExecutor) -> T): T {
                    return raw.transaction { tx ->
                        val result = work(tx)
                        tx.run("ROLLBACK")
                        throw IllegalStateException("disk lost at commit")
                    }
                }
            }
            val rbStore = MemoryBackupStore()
            val rbBackups = BackupService(commitRollbackFailDb, digest, rbStore, clock)
            val rbErr = runCatching { rbBackups.restore(valid) }.exceptionOrNull()
            assertTrue(rbErr is BackupRollbackError && rbErr.code == "BACKUP_ROLLBACK_FAILED" && rbErr.recoverySaved)
            assertNotNull(rbStore.readBeforeRestore())

            // Real SqlRollbackError before writePending AND emergency writePending fails -> recoverySaved == false.
            val earlyRollbackFailDb = object : SqlDatabase by db {
                override suspend fun <T> transaction(work: suspend (SqlExecutor) -> T): T {
                    return raw.transaction { tx ->
                        val failingTx = object : SqlExecutor by tx {
                            override suspend fun run(sql: String, args: List<Any?>) {
                                if (sql.startsWith("INSERT INTO daily_note")) {
                                    tx.run("ROLLBACK")
                                    throw IllegalStateException("disk lost mid-tx")
                                }
                                tx.run(sql, args)
                            }
                        }
                        work(failingTx)
                    }
                }
            }
            val rbStoreFailSave = MemoryBackupStore().apply { failWritePending = true }
            val rbBackupsFailSave = BackupService(earlyRollbackFailDb, digest, rbStoreFailSave, clock)
            val rbErrNoSave = runCatching { rbBackupsFailSave.restore(valid) }.exceptionOrNull()
            assertTrue(rbErrNoSave is BackupRollbackError && rbErrNoSave.code == "BACKUP_ROLLBACK_FAILED" && !rbErrNoSave.recoverySaved)
        }
    }
}
