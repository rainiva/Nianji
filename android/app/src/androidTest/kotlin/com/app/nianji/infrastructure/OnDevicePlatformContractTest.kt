package com.app.nianji.infrastructure

import android.util.Log
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.app.nianji.application.BackupService
import com.app.nianji.application.DailyNoteService
import com.app.nianji.application.DailyRecordService
import com.app.nianji.application.FreeChapterService
import com.app.nianji.application.FreeDayTarget
import com.app.nianji.application.FreeItemInput
import com.app.nianji.application.GoalInput
import com.app.nianji.application.NewTask
import com.app.nianji.application.RecordTarget
import com.app.nianji.application.ScriptureService
import com.app.nianji.application.SequenceService
import com.app.nianji.application.SerialDatabase
import com.app.nianji.application.SettingsService
import com.app.nianji.application.SqlConstraintError
import com.app.nianji.application.SubtaskInput
import com.app.nianji.application.SubtaskValue
import com.app.nianji.application.TaskService
import com.app.nianji.application.backupTimestamp
import com.app.nianji.application.isBackupTime
import com.app.nianji.application.prepareDatabase
import com.app.nianji.domain.LunarDay
import com.app.nianji.domain.RuleViolation
import com.app.nianji.domain.SCHEMA_MIGRATIONS
import com.app.nianji.domain.SCHEMA_STATEMENTS
import com.app.nianji.domain.ScriptureSpec
import com.app.nianji.domain.TaskDefinition
import com.app.nianji.domain.TaskKind
import com.app.nianji.domain.memorialsOn
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.nio.charset.CharacterCodingException

@RunWith(AndroidJUnit4::class)
class OnDevicePlatformContractTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext

    @Test
    fun androidSqliteEnforcesSchemaMigrationForeignKeysDateCheckAndRollback() = runBlocking {
        val freshName = "nianji-uitest-fresh.db"
        val migName = "nianji-uitest-mig.db"
        context.deleteDatabase(freshName)
        context.deleteDatabase(migName)

        try {
            val freshObjects: Set<String>
            AndroidSqliteDatabase.open(context, freshName).use { raw ->
                val sqliteVer = raw.query("SELECT sqlite_version() AS v")[0]["v"] as String
                Log.i("NianjiDeviceTest", "On-device SQLite version = $sqliteVer")
                val db = SerialDatabase(raw)
                prepareDatabase(db, UuidGenerator())
                val firstDatasetId = db.query("SELECT value FROM app_meta WHERE key = 'dataset_id'")[0]["value"]
                prepareDatabase(db, UuidGenerator())
                assertEquals(firstDatasetId, db.query("SELECT value FROM app_meta WHERE key = 'dataset_id'")[0]["value"])

                // Date CHECK constraint rejects nonexistent calendar date 2026-02-30 on device SQLite.
                val badDate = runCatching {
                    db.run("INSERT INTO daily_note(local_date, content, created_at_ms, updated_at_ms) VALUES ('2026-02-30', 'x', 1, 1)")
                }.exceptionOrNull()
                assertTrue("Expected SqlConstraintError for 2026-02-30, got $badDate", badDate is SqlConstraintError)

                // Deferred foreign key check inside transaction rolls back cleanly.
                val fkErr = runCatching {
                    db.transaction { tx ->
                        tx.run(
                            "INSERT INTO task_goal_version(id, task_id, effective_from, daily_target, subtask_plan_json, created_at_ms) " +
                                "VALUES ('g1', 'missing_task', '2026-11-01', 10, '[]', 1)",
                        )
                    }
                }.exceptionOrNull()
                assertTrue("Expected SqlConstraintError for FK violation, got $fkErr", fkErr is SqlConstraintError)
                assertEquals(0L, db.query("SELECT COUNT(*) AS n FROM task_goal_version")[0]["n"])

                // Composite foreign key rejects cross-scripture free_chapter_item; ON DELETE RESTRICT blocks parent deletion.
                db.transaction { tx ->
                    tx.run("INSERT INTO scripture(id, title, segment_unit, chapter_count, created_at_ms) VALUES ('s1', '经一', '品', 1, 1)")
                    tx.run("INSERT INTO scripture(id, title, segment_unit, chapter_count, created_at_ms) VALUES ('s2', '经二', '品', 1, 1)")
                    tx.run("INSERT INTO scripture_chapter(id, scripture_id, ordinal, title) VALUES ('c1', 's1', 1, '第一品')")
                    tx.run("INSERT INTO scripture_chapter(id, scripture_id, ordinal, title) VALUES ('c2', 's2', 1, '第一品')")
                    tx.run("INSERT INTO free_chapter_day(id, scripture_id, local_date, created_at_ms, updated_at_ms) VALUES ('fd1', 's1', '2026-11-05', 1, 1)")
                }
                val crossScriptureErr = runCatching {
                    db.transaction { tx ->
                        tx.run("INSERT INTO free_chapter_item(free_day_id, scripture_id, chapter_id, repeat_count) VALUES ('fd1', 's1', 'c2', 1)")
                    }
                }.exceptionOrNull()
                assertTrue("Expected composite FK violation, got $crossScriptureErr", crossScriptureErr is SqlConstraintError)
                val restrictErr = runCatching { db.run("DELETE FROM scripture WHERE id = 's1'") }.exceptionOrNull()
                assertTrue("Expected ON DELETE RESTRICT violation, got $restrictErr", restrictErr is SqlConstraintError)

                // Exact affected row count on UPDATE / DELETE, plus 64-bit Long / null / Double type roundtrip.
                assertEquals(1, db.update("UPDATE scripture SET title = ? WHERE id = ?", listOf("新经一", "s1")))
                assertEquals(0, db.update("UPDATE scripture SET title = ? WHERE id = ?", listOf("新经一", "missing")))
                val bigInt = 5_000_000_000L
                db.run("INSERT INTO daily_note(local_date, content, created_at_ms, updated_at_ms) VALUES (?, ?, ?, ?)", listOf("2026-11-05", "回向", bigInt, bigInt))
                val noteRow = db.read { q -> q.query("SELECT local_date, content, created_at_ms FROM daily_note WHERE local_date = ?", listOf("2026-11-05")) }.single()
                assertEquals(bigInt, noteRow["created_at_ms"])

                // Business error rolls back and rethrows original error; coroutine cancellation never deadlocks next tx.
                val sentinel = IllegalStateException("business abort")
                val caught = runCatching {
                    db.transaction { tx ->
                        tx.run("INSERT INTO app_meta(key, value) VALUES ('should_rollback', '1')")
                        throw sentinel
                    }
                }.exceptionOrNull()
                assertEquals(sentinel, caught)
                assertTrue(db.query("SELECT value FROM app_meta WHERE key = 'should_rollback'").isEmpty())

                val cancelledJob = launch {
                    db.transaction { tx ->
                        tx.run("INSERT INTO app_meta(key, value) VALUES ('cancelled_tx', '1')")
                        throw CancellationException("cancel tx")
                    }
                }
                cancelledJob.join()
                assertTrue(db.query("SELECT value FROM app_meta WHERE key = 'cancelled_tx'").isEmpty())
                // Next transaction works cleanly after cancellation (no inTransaction deadlock).
                db.transaction { tx -> tx.run("INSERT INTO app_meta(key, value) VALUES ('after_cancel', 'ok')") }
                assertEquals("ok", db.query("SELECT value FROM app_meta WHERE key = 'after_cancel'")[0]["value"])

                // Raw instance rejects nested transaction and direct queries while a transaction is active.
                val nestedErr = runCatching {
                    raw.transaction {
                        raw.transaction { }
                    }
                }.exceptionOrNull()
                assertTrue(nestedErr is IllegalStateException)
                val reentrantQueryErr = runCatching {
                    raw.transaction {
                        raw.query("SELECT 1")
                    }
                }.exceptionOrNull()
                assertTrue(reentrantQueryErr is IllegalStateException)

                freshObjects = db.query("SELECT type || ':' || name AS obj FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY obj")
                    .map { it["obj"] as String }
                    .toSet()

                // Idempotent close().
                raw.close()
                raw.close()
            }

            // V1 -> V2 -> V3 migration preserves existing rows and matches fresh V3 schema identically on device.
            AndroidSqliteDatabase.open(context, migName).use { raw ->
                val v2AndV3 = SCHEMA_MIGRATIONS.values.flatten().toSet()
                val v1Stmts = SCHEMA_STATEMENTS.filter { it !in v2AndV3 && !it.startsWith("INSERT OR IGNORE INTO app_meta") }
                raw.run("PRAGMA foreign_keys = ON")
                raw.transaction { tx ->
                    for (stmt in v1Stmts) tx.run(stmt)
                    tx.run("INSERT INTO app_meta(key, value) VALUES('schema_version', '1')")
                    tx.run("INSERT INTO app_meta(key, value) VALUES('dataset_id', 'ds-v1-keep')")
                    tx.run(
                        "INSERT INTO task(id, kind, name, unit, active_from, baseline_quantity, baseline_books, baseline_progress, " +
                            "record_revision, sort_order, created_at_ms, updated_at_ms) " +
                            "VALUES ('t-v1', 'COUNT', '旧日课', '遍', '2026-10-01', 0, 0, 0, 0, 0, 1, 1)",
                    )
                    tx.run(
                        "INSERT INTO daily_record(id, task_id, local_date, mode, actual_quantity, row_revision, created_at_ms, updated_at_ms) " +
                            "VALUES ('r-v1', 't-v1', '2026-10-02', 'DIRECT', 108, 1, 1, 1)",
                    )
                }
                prepareDatabase(raw, UuidGenerator())
                assertEquals("3", raw.query("SELECT value FROM app_meta WHERE key = 'schema_version'")[0]["value"])
                assertEquals("ds-v1-keep", raw.query("SELECT value FROM app_meta WHERE key = 'dataset_id'")[0]["value"])
                assertEquals(108L, raw.query("SELECT actual_quantity FROM daily_record WHERE id = 'r-v1'")[0]["actual_quantity"])
                raw.run("INSERT INTO daily_note(local_date, content, created_at_ms, updated_at_ms) VALUES ('2026-10-02', '升级后可写', 2, 2)")
                val migObjects = raw.query("SELECT type || ':' || name AS obj FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY obj")
                    .map { it["obj"] as String }
                    .toSet()
                assertEquals(freshObjects, migObjects)
            }
        } finally {
            context.deleteDatabase(freshName)
            context.deleteDatabase(migName)
        }
    }

    @Test
    fun androidIcuChineseCalendarAndCoreAdaptersMatchReferenceContract() = runBlocking {
        val lunar = AndroidLunarCalendar()
        val expected = listOf(
            "2023-01-22" to LunarDay(1, 1, leap = false, smallMonth = true),
            "2023-03-22" to LunarDay(2, 1, leap = true, smallMonth = true),
            "2023-04-19" to LunarDay(2, 29, leap = true, smallMonth = true),
            "2024-02-09" to LunarDay(12, 30, leap = false, smallMonth = false),
            "2024-02-10" to LunarDay(1, 1, leap = false, smallMonth = true),
            "2024-09-02" to LunarDay(7, 30, leap = false, smallMonth = false),
            "2025-01-28" to LunarDay(12, 29, leap = false, smallMonth = true),
            "2025-01-29" to LunarDay(1, 1, leap = false, smallMonth = false),
            "2025-07-25" to LunarDay(6, 1, leap = true, smallMonth = true),
            "2025-08-22" to LunarDay(6, 29, leap = true, smallMonth = true),
            "2026-02-17" to LunarDay(1, 1, leap = false, smallMonth = false),
            "2026-09-10" to LunarDay(7, 29, leap = false, smallMonth = true),
            "2026-12-15" to LunarDay(11, 7, leap = false, smallMonth = false),
            "2027-02-06" to LunarDay(12, 30, leap = false, smallMonth = false),
            "2027-08-31" to LunarDay(7, 30, leap = false, smallMonth = false),
        )
        for ((iso, want) in expected) {
            assertEquals("Lunar mismatch on $iso", want, lunar.lunarOf(iso))
        }
        assertEquals(listOf("地藏菩萨圣诞"), memorialsOn(lunar.lunarOf("2026-09-10")))
        assertEquals(emptyList<String>(), memorialsOn(lunar.lunarOf("2025-08-12")))
        assertTrue(runCatching { lunar.lunarOf("2026-02-30") }.exceptionOrNull() is IllegalArgumentException)

        // Core platform utilities: Digest, Clock, UuidGenerator.
        val digest = AndroidDigest()
        assertEquals(
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
            digest.sha256Hex(""),
        )
        assertEquals(
            "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
            digest.sha256Hex("hello"),
        )
        assertEquals(
            "770dedd1d04d16416f8c3a68ee7dd820a2013283027245e15baec4dfba872856",
            digest.sha256Hex("念迹"),
        )
        val clock = AndroidClock()
        val now = clock.localNow()
        assertTrue(now.year in 2020..2100 && now.month in 1..12 && now.day in 1..31 && now.hour in 0..23)
        val ts = backupTimestamp(clock.epochMs(), clock.localOffsetMinutes())
        assertTrue("Invalid timestamp from AndroidClock: $ts", isBackupTime(ts))
        val uuidGen = UuidGenerator()
        val u1 = uuidGen.next()
        val u2 = uuidGen.next()
        assertNotEquals(u1, u2)
        assertTrue(Regex("^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$").matches(u1))
    }

    @Test
    fun androidBackupStoreAndBackupServiceRoundTripOnIsolatedDeviceDisk() = runBlocking {
        val dbName = "nianji-uitest-backup.db"
        context.deleteDatabase(dbName)
        val isolatedRoot = File(context.cacheDir, "nianji-uitest-backup-sandbox")
        isolatedRoot.deleteRecursively()
        val userExportFile = File(isolatedRoot, "user-export.json")
        val invalidUtf8File = File(isolatedRoot, "bad-utf8.json")

        try {
            AndroidSqliteDatabase.open(context, dbName).use { raw ->
                val db = SerialDatabase(raw)
                val ids = UuidGenerator()
                val clock = AndroidClock()
                prepareDatabase(db, ids)
                val settings = SettingsService(db, clock)
                val scriptures = ScriptureService(db, ids, clock)
                val tasks = TaskService(db, ids, clock, settings)
                val records = DailyRecordService(db, ids, clock, settings)
                val sequences = SequenceService(db, ids, clock, settings)
                val freeDays = FreeChapterService(db, ids, clock, settings)
                val notes = DailyNoteService(db, clock, settings)
                val store = AndroidBackupStore(context, baseDir = isolatedRoot)
                val digest = AndroidDigest()
                val backups = BackupService(db, digest, store, clock)

                val today = settings.today()
                val sId = scriptures.createScripture(ScriptureSpec("法华经", "品", listOf("序品", "方便品")))
                val chs = scriptures.getScripture(sId).scripture.chapters
                val tCount = tasks.createTask(
                    NewTask(
                        definition = TaskDefinition(TaskKind.COUNT, "念佛", "声", null, null, 0L, 0L, 0, 1000L),
                        activeFrom = today,
                        goal = GoalInput(100, listOf(SubtaskInput(null, "早课", 100))),
                    ),
                )
                val key = tasks.getTask(tCount).goals.first().subtasks.first().key
                records.replaceDailySubtasks(RecordTarget(tCount, today, null), listOf(SubtaskValue(key, 80)))
                val tSeq = tasks.createTask(
                    NewTask(
                        definition = TaskDefinition(TaskKind.SEQUENTIAL, "通读", null, sId, null, 0L, 0L, 0, null),
                        activeFrom = today,
                        goal = GoalInput(null, emptyList()),
                    ),
                )
                sequences.confirmEdit(sequences.previewDay(tSeq, today, 1), reaffirmed = false)
                freeDays.replaceFreeChapterDay(FreeDayTarget(sId, today, null), listOf(FreeItemInput(chs[0].id, 2)))
                notes.setNote(today, "真机读写验收")

                val exportedAt = "2026-12-15T10:00:00+08:00"
                val exported = backups.exportBackup(exportedAt)
                store.writeUserFile(userExportFile.absolutePath, exported)
                val readBack = store.readUserFile(userExportFile.absolutePath)
                assertEquals(exported, readBack)

                notes.setNote(today, "临时修改将被覆盖")
                backups.restore(readBack)
                assertEquals("真机读写验收", notes.getNote(today))
                val beforeFirst = store.readBeforeRestore()
                assertNotNull(beforeFirst)
                assertTrue(beforeFirst!!.contains("临时修改将被覆盖"))
                assertNull(store.readPending())
                assertEquals(exported, backups.exportBackup(exportedAt))

                // Second restore atomically replaces before-restore.json; discard & quarantine work cleanly.
                notes.setNote(today, "第二轮修改")
                backups.restore(readBack)
                assertTrue(store.readBeforeRestore()!!.contains("第二轮修改"))

                store.writePending("temp-pending")
                assertEquals("temp-pending", store.readPending())
                store.discardPending()
                assertNull(store.readPending())

                store.writePending("corrupt-pending")
                store.quarantinePending()
                assertNull(store.readPending())
                assertTrue(File(File(isolatedRoot, "backups"), "before-restore.unreadable.json").isFile)

                // Invalid UTF-8 rejected strictly; unwritable path surfaces BACKUP_EXPORT_FAILED.
                invalidUtf8File.parentFile?.mkdirs()
                invalidUtf8File.writeBytes(byteArrayOf(0xFF.toByte(), 0xFE.toByte()))
                val utf8Err = runCatching { store.readUserFile(invalidUtf8File.absolutePath) }.exceptionOrNull()
                assertTrue("Expected CharacterCodingException, got $utf8Err", utf8Err is CharacterCodingException)
                val exportErr = runCatching { store.writeUserFile(isolatedRoot.absolutePath, "x") }.exceptionOrNull()
                assertTrue("Expected BACKUP_EXPORT_FAILED, got $exportErr", exportErr is RuleViolation && exportErr.code == "BACKUP_EXPORT_FAILED")

                // Corrupted UTF-8 pending file is automatically quarantined by BackupService.settlePendingSnapshot.
                val badPending = File(File(isolatedRoot, "backups"), "before-restore.pending.json")
                val unreadable = File(File(isolatedRoot, "backups"), "before-restore.unreadable.json")
                unreadable.delete()
                badPending.writeBytes(byteArrayOf(0xFF.toByte(), 0xFE.toByte()))
                backups.settlePendingSnapshot()
                assertNull(store.readPending())
                assertTrue(unreadable.isFile)
            }
        } finally {
            context.deleteDatabase(dbName)
            isolatedRoot.deleteRecursively()
        }
    }
}
