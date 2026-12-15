package com.app.nianji.application

import com.app.nianji.domain.Baseline
import com.app.nianji.domain.DayStatus
import com.app.nianji.domain.LocalClock
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.LunarDay
import com.app.nianji.domain.RuleViolation
import com.app.nianji.domain.ScheduleKind
import com.app.nianji.domain.ScheduleSpec
import com.app.nianji.domain.ScriptureSpec
import com.app.nianji.domain.TaskDefinition
import com.app.nianji.domain.TaskKind
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ServicesIntegrationTest {
    private class StubLunar(private val map: Map<LocalDate, LunarDay> = emptyMap()) : LunarPort {
        override fun lunarOf(date: LocalDate): LunarDay =
            map[date] ?: LunarDay(month = 10, day = 5, leap = false, smallMonth = false)
    }

    private suspend fun openApp(
        clock: FixedClock = FixedClock(LocalClock(2026, 11, 8, 10)),
        lunar: LunarPort = StubLunar(),
    ): TestEnv {
        val raw = SqliteJdbcDatabase()
        val db = SerialDatabase(raw)
        val ids = SequentialIds("app")
        prepareDatabase(db, ids)
        val settings = SettingsService(db, clock)
        return TestEnv(
            raw = raw,
            db = db,
            ids = ids,
            clock = clock,
            settings = settings,
            scriptures = ScriptureService(db, ids, clock),
            tasks = TaskService(db, ids, clock, settings),
            records = DailyRecordService(db, ids, clock, settings),
            sequences = SequenceService(db, ids, clock, settings),
            freeDays = FreeChapterService(db, ids, clock, settings),
            notes = DailyNoteService(db, clock, settings),
            days = DayQueryService(db, settings, lunar),
            stats = StatsService(db, settings, lunar),
            reviews = ReviewService(db, settings, lunar),
        )
    }

    private data class TestEnv(
        val raw: SqliteJdbcDatabase,
        val db: SerialDatabase,
        val ids: SequentialIds,
        val clock: FixedClock,
        val settings: SettingsService,
        val scriptures: ScriptureService,
        val tasks: TaskService,
        val records: DailyRecordService,
        val sequences: SequenceService,
        val freeDays: FreeChapterService,
        val notes: DailyNoteService,
        val days: DayQueryService,
        val stats: StatsService,
        val reviews: ReviewService,
    ) : AutoCloseable {
        override fun close() = raw.close()
    }

    @Test
    fun scriptureTaskRecordSequenceFreeNoteAndQueriesWorkEndToEnd() = runBlocking {
        openApp().use { app ->
            val sId = app.scriptures.createScripture(ScriptureSpec("法华经", "品", listOf("序品", "方便品", "譬喻品")))
            assertFalse(app.scriptures.getScripture(sId).locked)
            app.scriptures.updateScripture(sId, ScriptureSpec("妙法莲华经", "卷", listOf("第一卷", "第二卷", "第三卷", "第四卷")))
            assertEquals(2, app.scriptures.getScripture(sId).scripture.structureVersion)

            val chapters = app.scriptures.getScripture(sId).scripture.chapters
            val countTaskId = app.tasks.createTask(
                NewTask(
                    definition = TaskDefinition(TaskKind.COUNT, "念佛", "声", null, null, 100L, 0L, 0, 1000L),
                    activeFrom = "2026-11-01",
                    goal = GoalInput(100, listOf(SubtaskInput(null, "早课", 40), SubtaskInput(null, "晚课", 60))),
                ),
            )
            val seqTaskId = app.tasks.createTask(
                NewTask(
                    definition = TaskDefinition(TaskKind.SEQUENTIAL, "通读法华", null, sId, null, 0L, 0L, 0, 2L),
                    activeFrom = "2026-11-01",
                    goal = GoalInput(null, emptyList()),
                ),
            )
            val fixedTaskId = app.tasks.createTask(
                NewTask(
                    definition = TaskDefinition(TaskKind.COUNT, "普门品", "遍", sId, chapters[0].id, 0L, 0L, 0, null),
                    activeFrom = "2026-11-01",
                    goal = GoalInput(3, emptyList()),
                ),
            )
            assertTrue(app.scriptures.getScripture(sId).locked)
            val lockErr = runCatching {
                app.scriptures.updateScripture(sId, ScriptureSpec("妙法莲华经", "品", listOf("一", "二", "三", "四")))
            }.exceptionOrNull()
            assertTrue(lockErr is RuleViolation && lockErr.code == "SCRIPTURE_LOCKED")
            val delScriptureErr = runCatching { app.scriptures.deleteScripture(sId) }.exceptionOrNull()
            assertTrue(delScriptureErr is RuleViolation && delScriptureErr.code == "SCRIPTURE_REFERENCED")

            val subKeys = app.tasks.getTask(countTaskId).goals.first().subtasks.map { it.key }
            val createdV1 = app.records.replaceDailySubtasks(
                RecordTarget(countTaskId, "2026-11-05", null),
                listOf(SubtaskValue(subKeys[0], 40), SubtaskValue(subKeys[1], 60)),
            )
            assertNotNull(createdV1)
            assertEquals(1, createdV1!!.revision)
            assertNull(app.records.replaceDailySubtasks(
                RecordTarget(countTaskId, "2026-11-05", createdV1),
                listOf(SubtaskValue(subKeys[0], 40), SubtaskValue(subKeys[1], 60)),
            ))
            val staleErr = runCatching {
                app.records.setDailyQuantity(RecordTarget(countTaskId, "2026-11-05", RowVersion(createdV1.id, 99)), 200)
            }.exceptionOrNull()
            assertTrue(staleErr is RuleViolation && staleErr.code == "STALE_RECORD")

            app.records.setDailyQuantity(RecordTarget(fixedTaskId, "2026-11-05", null), 3)

            val p1 = app.sequences.previewDay(seqTaskId, "2026-11-05", 3)
            app.sequences.confirmEdit(p1, reaffirmed = false)
            val p2 = app.sequences.previewDay(seqTaskId, "2026-11-06", 2)
            app.sequences.confirmEdit(p2, reaffirmed = false)

            val pEditPast = app.sequences.previewDay(seqTaskId, "2026-11-05", 2)
            assertTrue(pEditPast.impact.requiresReaffirmation)
            val needReaffirm = runCatching { app.sequences.confirmEdit(pEditPast, reaffirmed = false) }.exceptionOrNull()
            assertTrue(needReaffirm is RuleViolation && needReaffirm.code == "REAFFIRMATION_REQUIRED")
            app.sequences.confirmEdit(pEditPast, reaffirmed = true)

            val stalePreview = runCatching {
                val p3 = app.sequences.previewBaseline(seqTaskId, Baseline(1L, 0))
                app.sequences.confirmEdit(app.sequences.previewDay(seqTaskId, "2026-11-07", 2), reaffirmed = false)
                app.sequences.confirmEdit(p3, reaffirmed = true)
            }.exceptionOrNull()
            assertTrue(stalePreview is RuleViolation && stalePreview.code == "STALE_PREVIEW")

            app.freeDays.replaceFreeChapterDay(
                FreeDayTarget(sId, "2026-11-05", null),
                listOf(FreeItemInput(chapters[1].id, 2)),
            )
            app.notes.setNote("2026-11-05", "  愿以此功德  ")
            app.notes.setNote("2026-11-04", "只有备注无记录")

            val recorded = app.days.recordedDates("2026-11-01", "2026-11-10")
            assertEquals(listOf("2026-11-05", "2026-11-06", "2026-11-07"), recorded)

            val day5 = app.days.dayView("2026-11-05")
            assertEquals("愿以此功德", day5.note)
            assertEquals(3, day5.tasks.size)
            assertEquals(DayStatus.REACHED, day5.tasks[0].status)
            assertEquals(1, day5.freeDays.size)
            assertEquals(2L, day5.freeDays[0].instances)
            assertEquals(3, day5.summary.recorded)
            assertEquals(2, day5.summary.reached)

            app.tasks.updateDetails(countTaskId, TaskDetails("念佛", "声", 2000L, 100L))
            app.tasks.changeSchedule(countTaskId, ScheduleSpec(ScheduleKind.WEEKLY, weekdays = listOf(1, 3, 5)), GoalStart.TODAY)
            app.tasks.pauseTask(fixedTaskId, "2026-11-08", "2026-11-10")

            val day8 = app.days.dayView("2026-11-08")
            val countOn8 = day8.tasks.first { it.taskId == countTaskId }
            val fixedOn8 = day8.tasks.first { it.taskId == fixedTaskId }
            assertFalse(countOn8.planned)
            assertEquals(OffPlanReason.SCHEDULE, countOn8.offPlanReason)
            assertFalse(fixedOn8.planned)
            assertEquals(OffPlanReason.PAUSED, fixedOn8.offPlanReason)

            app.tasks.resumeTask(fixedTaskId)
            assertNull(app.tasks.getTask(fixedTaskId).activePause)

            val stats = app.stats.overview()
            assertEquals(2026, stats.year)
            assertEquals(3, stats.recordedDays)
            assertEquals(1, stats.reachedDays)
            assertEquals(200L, app.stats.savedTotal(countTaskId))
            val sStats = stats.scriptures.single()
            assertEquals(2L, sStats.freeInstances)
            assertEquals(3L, sStats.chapters[0].fixed)
            assertEquals(2L, sStats.chapters[1].free)
            assertEquals(listOf(2L, 2L, 1L, 1L), sStats.chapters.map { it.sequential })

            val review = app.reviews.rangeReview("2026-11-01", "2026-11-08")
            assertEquals(3, review.recordedDays)
            assertEquals(3, review.tasks.size)
            assertEquals(1, review.freeScriptures.size)
            assertEquals(2, review.notes.size)
        }
    }

    @Test
    fun editTaskRollbackReorderArchiveDeleteAndSchedulePauseRules() = runBlocking {
        openApp().use { app ->
            val t1 = app.tasks.createTask(
                NewTask(
                    definition = TaskDefinition(TaskKind.COUNT, "日课甲", "遍", null, null, 0L, 0L, 0, null),
                    activeFrom = "2026-11-01",
                    goal = GoalInput(10, listOf(SubtaskInput(null, "甲一", 10))),
                ),
            )
            val t2 = app.tasks.createTask(
                NewTask(
                    definition = TaskDefinition(TaskKind.COUNT, "日课乙", "遍", null, null, 0L, 0L, 0, null),
                    activeFrom = "2026-11-01",
                    goal = GoalInput(5, emptyList()),
                ),
            )
            val key = app.tasks.getTask(t1).goals[0].subtasks[0].key
            app.records.replaceDailySubtasks(RecordTarget(t1, "2026-11-08", null), listOf(SubtaskValue(key, 6)))

            val incompatible = runCatching {
                app.tasks.editTask(
                    t1,
                    TaskEdit(
                        details = TaskDetails("改名应回滚", "遍", null, 0L),
                        activeFrom = null,
                        goal = GoalChangeInput(GoalInput(10, emptyList()), GoalStart.TODAY),
                    ),
                )
            }.exceptionOrNull()
            assertTrue(incompatible is RuleViolation && incompatible.code == "RECORDS_INCOMPATIBLE")
            assertEquals("日课甲", app.tasks.getTask(t1).task.definition.name)

            app.tasks.reorderTasks(listOf(t2, t1))
            assertEquals(listOf(t2, t1), app.tasks.listTasks().map { it.id })

            val delWithRecords = runCatching { app.tasks.deleteTask(t1) }.exceptionOrNull()
            assertTrue(delWithRecords is RuleViolation && delWithRecords.code == "HAS_RECORDS")

            app.tasks.archiveTask(t1, "2026-11-09")
            val futureArchiveDel = runCatching { app.tasks.deleteTask(t1) }.exceptionOrNull()
            assertTrue(futureArchiveDel is RuleViolation && futureArchiveDel.code == "HAS_RECORDS")
            app.clock.now = LocalClock(2026, 11, 9, 10)
            app.tasks.deleteTask(t1)
            assertEquals(listOf(t2), app.tasks.listTasks().map { it.id })

            // Deleting a missing record is idempotent.
            app.records.deleteDailyRecord(RecordTarget(t2, "2026-11-05", null))

            // Late dayStartHour rollback still allows updating/deleting existing records on "tomorrow".
            app.clock.now = LocalClock(2026, 11, 10, 2)
            app.settings.setDayStartHour(0)
            val createdOn10 = app.records.setDailyQuantity(RecordTarget(t2, "2026-11-10", null), 5)!!
            app.notes.setNote("2026-11-10", "早间记录")
            app.settings.setDayStartHour(4)
            assertEquals("2026-11-09", app.settings.today())
            app.records.setDailyQuantity(RecordTarget(t2, "2026-11-10", createdOn10), 7)
            app.notes.setNote("2026-11-10", "改后备注")
            val newFutureErr = runCatching { app.records.setDailyQuantity(RecordTarget(t2, "2026-11-11", null), 1) }.exceptionOrNull()
            assertTrue(newFutureErr is RuleViolation && newFutureErr.code == "FUTURE_DATE")

            // Subtask names trim ECMA whitespace (BOM/NBSP) cleanly.
            val t3 = app.tasks.createTask(
                NewTask(
                    definition = TaskDefinition(TaskKind.COUNT, "课丙", "遍", null, null, 0L, 0L, 0, 10L),
                    activeFrom = "2026-11-01",
                    goal = GoalInput(10, listOf(SubtaskInput(null, "\uFEFF子项\u00A0", 10))),
                    schedule = ScheduleSpec(ScheduleKind.WEEKLY, weekdays = listOf(1, 3)),
                ),
            )
            assertEquals("子项", app.tasks.getTask(t3).goals[0].subtasks[0].name)

            // changeActiveFrom rebases both goals and schedules; cancelPause & resumeTask truncate history.
            app.tasks.changeActiveFrom(t3, "2026-10-20")
            assertEquals("2026-10-20", app.tasks.getTask(t3).goals[0].effectiveFrom)
            assertEquals("2026-10-20", app.tasks.getTask(t3).schedules[0].effectiveFrom)

            app.tasks.pauseTask(t3, "2026-11-12", null)
            app.tasks.cancelPause(t3)
            assertNull(app.tasks.getTask(t3).activePause)
            app.tasks.pauseTask(t3, "2026-11-09", null)
            app.clock.now = LocalClock(2026, 11, 12, 10)
            app.tasks.resumeTask(t3)
            val savedPauses = taskPauses(app.db, t3)
            assertEquals(1, savedPauses.size)
            assertEquals("2026-11-12", savedPauses[0].resumeDate)

            // Cross-year yearAmounts, replacedGoals and ReviewService milestones.
            app.records.setDailyQuantity(RecordTarget(t3, "2026-11-01", null), 10)
            app.tasks.updateDetails(t3, TaskDetails("课丙", "遍", 100L, 0L))
            app.clock.now = LocalClock(2027, 1, 5, 10)
            app.records.setDailyQuantity(RecordTarget(t3, "2027-01-05", null), 15)
            val stats = app.stats.overview()
            val t3Stats = stats.tasks.first { it.taskId == t3 }
            assertEquals(listOf(2026, 2027), t3Stats.yearAmounts.map { it.year })
            assertEquals(1, t3Stats.replacedGoals.size)
            val rev = app.reviews.rangeReview("2026-11-01", "2026-11-30")
            assertTrue(rev.milestones.any { it.taskId == t3 })
        }
    }
}
