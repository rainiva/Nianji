package com.app.nianji.application

import com.app.nianji.domain.Baseline
import com.app.nianji.domain.DailyEntry
import com.app.nianji.domain.FontScale
import com.app.nianji.domain.FontStyle
import com.app.nianji.domain.GoalVersion
import com.app.nianji.domain.LocalClock
import com.app.nianji.domain.PauseSpan
import com.app.nianji.domain.RuleViolation
import com.app.nianji.domain.SCHEMA_MIGRATIONS
import com.app.nianji.domain.SCHEMA_STATEMENTS
import com.app.nianji.domain.ScheduleKind
import com.app.nianji.domain.ScheduleSpec
import com.app.nianji.domain.ScriptureSpec
import com.app.nianji.domain.SubtaskEntryValue
import com.app.nianji.domain.SubtaskPlan
import com.app.nianji.domain.TaskDefinition
import com.app.nianji.domain.TaskKind
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.concurrent.atomic.AtomicInteger

class DatabaseSetupAndReposTest {
    private suspend fun schemaObjects(db: SqlDatabase): Set<String> {
        val rows = db.query("SELECT type || ':' || name AS obj FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY obj")
        return rows.map { it.str("obj") }.toSet()
    }

    @Test
    fun databaseSetupFreshAndMigrationFromV1MatchIdenticalSchema() = runBlocking {
        assertEquals(DATABASE_NAME, databaseNameFor("nianji-uitest-1.db", allowTestDatabase = false))
        assertEquals("nianji-uitest-1.db", databaseNameFor("nianji-uitest-1.db", allowTestDatabase = true))
        assertEquals(DATABASE_NAME, databaseNameFor("../evil.db", allowTestDatabase = true))
        assertTrue(participatesInSystemBackup(DATABASE_NAME))
        assertFalse(participatesInSystemBackup("nianji-uitest-1.db"))

        val freshObjects: Set<String>
        SqliteJdbcDatabase().use { fresh ->
            val ids = SequentialIds("fresh")
            prepareDatabase(fresh, ids)
            val firstDatasetId = fresh.query("SELECT value FROM app_meta WHERE key = 'dataset_id'")[0].str("value")
            prepareDatabase(fresh, ids)
            val secondDatasetId = fresh.query("SELECT value FROM app_meta WHERE key = 'dataset_id'")[0].str("value")
            assertEquals(firstDatasetId, secondDatasetId)
            freshObjects = schemaObjects(fresh)
        }

        SqliteJdbcDatabase().use { v1 ->
            val v2AndV3 = SCHEMA_MIGRATIONS.values.flatten().toSet()
            val v1Statements = SCHEMA_STATEMENTS.filter { it !in v2AndV3 && !it.startsWith("INSERT OR IGNORE INTO app_meta") }
            v1.run("PRAGMA foreign_keys = ON")
            v1.transaction { tx ->
                for (stmt in v1Statements) tx.run(stmt)
                tx.run("INSERT INTO app_meta(key, value) VALUES('schema_version', '1')")
            }
            prepareDatabase(v1, SequentialIds("mig"))
            assertEquals("3", v1.query("SELECT value FROM app_meta WHERE key = 'schema_version'")[0].str("value"))
            assertEquals(freshObjects, schemaObjects(v1))
        }

        SqliteJdbcDatabase().use { newer ->
            prepareDatabase(newer, SequentialIds("new"))
            newer.run("UPDATE app_meta SET value = '99' WHERE key = 'schema_version'")
            val err = runCatching { prepareDatabase(newer, SequentialIds("new2")) }.exceptionOrNull()
            assertTrue(err is DatabaseSetupError && err.code == "SCHEMA_TOO_NEW")
        }

        SqliteJdbcDatabase().use { missing ->
            prepareDatabase(missing, SequentialIds("m"))
            missing.run("DELETE FROM app_meta WHERE key = 'schema_version'")
            val err = runCatching { prepareDatabase(missing, SequentialIds("m2")) }.exceptionOrNull()
            assertTrue(err is DatabaseSetupError && err.code == "SCHEMA_VERSION_MISSING")
        }

        SqliteJdbcDatabase().use { invalid ->
            prepareDatabase(invalid, SequentialIds("inv"))
            invalid.run("UPDATE app_meta SET value = 'abc' WHERE key = 'schema_version'")
            val err = runCatching { prepareDatabase(invalid, SequentialIds("inv2")) }.exceptionOrNull()
            assertTrue(err is DatabaseSetupError && err.code == "SCHEMA_VERSION_INVALID")
        }

        SqliteJdbcDatabase().use { noMig ->
            prepareDatabase(noMig, SequentialIds("nm"))
            noMig.run("UPDATE app_meta SET value = '0' WHERE key = 'schema_version'")
            val err = runCatching { prepareDatabase(noMig, SequentialIds("nm2")) }.exceptionOrNull()
            assertTrue(err is DatabaseSetupError && err.code == "NO_MIGRATION")
        }

        SqliteJdbcDatabase().use { fkOff ->
            val ignoringPragma = object : SqlDatabase by fkOff {
                override suspend fun run(sql: String, args: List<Any?>) {
                    if (sql.equals("PRAGMA foreign_keys = ON", ignoreCase = true)) return
                    fkOff.run(sql, args)
                }
            }
            val err = runCatching { prepareDatabase(ignoringPragma, SequentialIds("fk")) }.exceptionOrNull()
            assertTrue(err is DatabaseSetupError && err.code == "FOREIGN_KEYS_OFF")
        }
    }

    @Test
    fun sqlitePortEnforcesDeferredForeignKeysUpdateGuardAndSerialMutex() = runBlocking {
        SqliteJdbcDatabase().use { raw ->
            prepareDatabase(raw, SequentialIds())

            val badUpdate = runCatching { raw.update("INSERT INTO app_meta(key, value) VALUES ('x', 'y')") }.exceptionOrNull()
            assertTrue(badUpdate is IllegalArgumentException)

            var insertedBeforeCommit = false
            val fkErr = runCatching {
                raw.transaction { tx ->
                    tx.run(
                        "INSERT INTO task_goal_version(id, task_id, effective_from, daily_target, subtask_plan_json, created_at_ms) " +
                            "VALUES ('g1', 'missing_task', '2026-11-01', 10, '[]', 1)",
                    )
                    insertedBeforeCommit = true
                }
            }.exceptionOrNull()
            assertTrue(insertedBeforeCommit)
            assertTrue(fkErr is SqlConstraintError)
            assertEquals(0, raw.query("SELECT COUNT(*) AS n FROM task_goal_version")[0].int("n"))

            val serial = SerialDatabase(raw)
            val writes = AtomicInteger(0)
            serial.addWriteListener { writes.incrementAndGet() }

            val inFlight = AtomicInteger(0)
            val maxInFlight = AtomicInteger(0)
            val jobs = (1..6).map { idx ->
                async {
                    if (idx == 3) {
                        runCatching {
                            serial.transaction { tx ->
                                val cur = inFlight.incrementAndGet()
                                maxInFlight.accumulateAndGet(cur, ::maxOf)
                                delay(10)
                                tx.run("INSERT INTO app_meta(key, value) VALUES (?, ?)", listOf("fail_$idx", "v"))
                                inFlight.decrementAndGet()
                                throw IllegalStateException("abort")
                            }
                        }
                    } else if (idx % 2 == 0) {
                        serial.read { q ->
                            val cur = inFlight.incrementAndGet()
                            maxInFlight.accumulateAndGet(cur, ::maxOf)
                            delay(10)
                            q.query("SELECT key FROM app_meta")
                            inFlight.decrementAndGet()
                        }
                    } else {
                        serial.transaction { tx ->
                            val cur = inFlight.incrementAndGet()
                            maxInFlight.accumulateAndGet(cur, ::maxOf)
                            delay(10)
                            writeMetaIn(tx, "ok_$idx", "1")
                            inFlight.decrementAndGet()
                        }
                    }
                }
            }
            jobs.awaitAll()
            assertEquals(1, maxInFlight.get())
            assertEquals(2, writes.get())
            assertTrue(serial.query("SELECT value FROM app_meta WHERE key = 'fail_3'").isEmpty())
            assertEquals("1", serial.query("SELECT value FROM app_meta WHERE key = 'ok_5'")[0].str("value"))

            // Read-only transaction does not notify write listener.
            serial.transaction { tx -> tx.query("SELECT key FROM app_meta") }
            assertEquals(2, writes.get())

            // Cancellation inside SerialDatabase releases lock and does not fire writeListener.
            val cancelledJob = launch {
                serial.transaction { tx ->
                    tx.run("INSERT INTO app_meta(key, value) VALUES ('cancel_key', 'v')")
                    throw CancellationException("cancelled")
                }
            }
            cancelledJob.join()
            assertEquals(2, writes.get())
            assertTrue(serial.query("SELECT value FROM app_meta WHERE key = 'cancel_key'").isEmpty())
        }
    }

    @Test
    fun settingsServicePersistsPreferencesAndNotifiesAfterCommit() = runBlocking {
        SqliteJdbcDatabase().use { raw ->
            val db = SerialDatabase(raw)
            prepareDatabase(db, SequentialIds())
            val clock = FixedClock(LocalClock(2026, 11, 8, 2))
            val fontEvents = ArrayList<FontStyle>()
            val settings = SettingsService(db, clock) { fontEvents.add(it) }

            val defaults = settings.getSettings()
            assertEquals(3, defaults.dayStartHour)
            assertEquals(OneHandMode.FIXED_RIGHT, defaults.oneHandMode)
            assertEquals(ColorMode.SYSTEM, defaults.colorMode)
            assertEquals(FontStyle.STANDARD, defaults.fontStyle)
            assertEquals(FontScale.SYSTEM, defaults.fontScale)
            assertTrue(defaults.lunarMarks)

            settings.setDayStartHour(4)
            assertEquals("2026-11-07", settings.today())
            settings.setOneHandMode(OneHandMode.FOLLOW_GRIP)
            settings.setColorMode(ColorMode.DARK)
            settings.setFontStyle(FontStyle.KAI)
            settings.setFontScale(FontScale.LARGE)
            settings.setLunarMarks(false)

            assertEquals(listOf(FontStyle.KAI), fontEvents)
            val saved = settings.getSettings()
            assertEquals(4, saved.dayStartHour)
            assertEquals(OneHandMode.FOLLOW_GRIP, saved.oneHandMode)
            assertEquals(ColorMode.DARK, saved.colorMode)
            assertEquals(FontStyle.KAI, saved.fontStyle)
            assertEquals(FontScale.LARGE, saved.fontScale)
            assertFalse(saved.lunarMarks)

            val badHour = runCatching { settings.setDayStartHour(13) }.exceptionOrNull()
            assertTrue(badHour is RuleViolation && badHour.code == "INVALID_DAY_START_HOUR")

            val legacyParsed = parseSettings(mapOf("font_scale" to "EXTRA_LARGE", "lunar_marks" to "on"))
            assertEquals(FontScale.LARGE, legacyParsed.fontScale)
            assertTrue(legacyParsed.lunarMarks)

            val unknownKey = runCatching { parseSettings(mapOf("extra" to "1")) }.exceptionOrNull()
            assertTrue(unknownKey is IllegalArgumentException)
        }
    }

    @Test
    fun fiveRepositoriesRoundTripAndEnforceOptimisticConcurrencyAndConstraints() = runBlocking {
        SqliteJdbcDatabase().use { raw ->
            val db = SerialDatabase(raw)
            prepareDatabase(db, SequentialIds())

            val spec = ScriptureSpec("法华经", "品", listOf("序品", "方便品"))
            insertScripture(db, "s1", spec, 1000L)
            insertChapter(db, "c1", "s1", 1, "序品")
            insertChapter(db, "c2", "s1", 2, "方便品")
            val loadedScripture = findScripture(db, "s1")!!
            assertEquals(spec, specOf(loadedScripture))
            assertEquals(listOf("s1"), listScriptureIds(db))
            assertFalse(isScriptureReferenced(db, "s1"))

            val countDef = TaskDefinition(TaskKind.COUNT, "念佛", "声", null, null, 100L, 0L, 0, 10000L)
            insertTask(db, "t1", countDef, "2026-11-01", nextSortOrder(db), 1000L)
            val goal = GoalVersion(
                effectiveFrom = "2026-11-01",
                dailyTarget = 1000,
                subtasks = listOf(SubtaskPlan("k1", "早课", 500), SubtaskPlan("k2", "晚课", 500)),
            )
            insertGoalVersion(db, "gv1", "t1", goal, 1000L)
            assertEquals(listOf(goal), goalVersions(db, "t1"))

            insertLongGoalHistory(db, "lgh1", "t1", 5000L, "2026-11-05", 1000L)
            assertEquals(listOf(ReplacedLongGoal(5000L, "2026-11-05")), longGoalHistory(db, "t1"))

            insertScheduleVersion(db, "sv1", "t1", "2026-11-01", ScheduleSpec(ScheduleKind.WEEKLY, weekdays = listOf(1, 3, 5)), 1000L)
            assertEquals(ScheduleKind.WEEKLY, scheduleVersions(db, "t1")[0].spec.kind)

            insertTaskPause(db, "p1", "t1", PauseSpan("2026-11-06", "2026-11-08"), 1000L)
            assertEquals(1, taskPauses(db, "t1").size)

            val subEntry = DailyEntry.Subtask(listOf(SubtaskEntryValue("k1", 500), SubtaskEntryValue("k2", 400)))
            insertCountRecord(db, "r1", "t1", "2026-11-02", subEntry, 1000L)
            insertSubtaskDetails(db, "r1", listOf(SubtaskDetail("k1", "早课", 500), SubtaskDetail("k2", "晚课", 400)))
            val found = findRecord(db, "t1", "2026-11-02")!!
            assertEquals(1, found.revision)
            assertEquals(subEntry, found.entry)
            assertEquals(listOf(DatedEntry("2026-11-02", subEntry)), entriesFrom(db, "t1", "2026-11-01"))
            assertEquals(0, updateCountRecord(db, "r1", DailyEntry.Direct(900), expectedRevision = 99, nowMs = 2000L))
            assertEquals(1, updateCountRecord(db, "r1", DailyEntry.Direct(900), expectedRevision = 1, nowMs = 2000L))

            val seqDef = TaskDefinition(TaskKind.SEQUENTIAL, "通读法华", null, "s1", null, 0L, 0L, 0, 10L)
            insertTask(db, "t2", seqDef, "2026-11-01", nextSortOrder(db), 1000L)
            assertTrue(isScriptureReferenced(db, "s1"))
            assertEquals(1, bumpRecordRevision(db, "t2", expected = 0))
            assertEquals(0, bumpRecordRevision(db, "t2", expected = 0))
            setSequentialBaseline(db, "t2", Baseline(2L, 1), 2000L)
            assertEquals(2L, findTask(db, "t2")!!.definition.baselineBooks)

            insertFreeDay(db, "fd1", "s1", "2026-11-03", 1000L)
            insertFreeItems(db, "fd1", "s1", listOf(StoredFreeItem("c1", 1, 3)))
            val freeDay = findFreeDay(db, "s1", "2026-11-03")
            assertNotNull(freeDay)
            assertEquals(1, freeDay!!.items.size)
            assertEquals(3L, freeInstancesByDate(db)[0].count)
            assertEquals(listOf("s1"), scripturesByLatestFreeDay(db))

            upsertDailyNote(db, "2026-11-03", "回向众生", 1000L)
            assertEquals("回向众生", findDailyNote(db, "2026-11-03"))
            upsertDailyNote(db, "2026-11-03", "再回向", 2000L)
            assertEquals("再回向", findDailyNote(db, "2026-11-03"))
            assertEquals(1, listDailyNotesBetween(db, "2026-11-01", "2026-11-10").size)
            deleteDailyNoteRow(db, "2026-11-03")
            assertNull(findDailyNote(db, "2026-11-03"))

            val badDate = runCatching { upsertDailyNote(db, "2026-02-30", "无效日", 1000L) }.exceptionOrNull()
            assertTrue(badDate is SqlConstraintError)

            assertEquals(
                """{"\uFF01":1,"\uD83D\uDE4F":2}""".replace("\\uFF01", "\uFF01").replace("\\uD83D\\uDE4F", "\uD83D\uDE4F"),
                CoreJson.stringifyCanonical(mapOf("\uD83D\uDE4F" to 2, "\uFF01" to 1)),
            )
            val deep = "[".repeat(100) + "]".repeat(100)
            assertTrue(runCatching { CoreJson.parse(deep) }.exceptionOrNull() is JsonFormatException)
        }
    }
}
