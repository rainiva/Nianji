package com.app.nianji.domain

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class DomainRulesTest {
    private fun assertViolation(expectedCode: String, block: () -> Unit): RuleViolation {
        val err = assertThrows(RuleViolation::class.java, block)
        assertEquals(expectedCode, err.code)
        return err
    }

    @Test
    fun localDateCalendarDayStartAndWeekdayMatchGregorianRules() {
        assertTrue(isValidLocalDate("2024-02-29"))
        assertTrue(isValidLocalDate("2000-02-29"))
        assertFalse(isValidLocalDate("0000-01-01"))
        assertFalse(isValidLocalDate("1900-02-29"))
        assertFalse(isValidLocalDate("2026-02-29"))
        assertFalse(isValidLocalDate("2026-02-30"))
        assertEquals("2025-01-01", addDays("2024-12-31", 1))
        assertEquals("2024-02-29", addDays("2024-03-01", -1))
        assertEquals(4, isoWeekday("1970-01-01"))
        assertEquals(2, isoWeekday("2026-12-15"))
        assertEquals("2026-11-04", practiceDate(LocalClock(2026, 11, 5, 2), 3))
        assertEquals("2026-11-05", practiceDate(LocalClock(2026, 11, 5, 3), 3))
        assertEquals(1440, minutesUntilNextDayStart(3, 0, 3))
        assertEquals(90, minutesUntilNextDayStart(1, 30, 3))
    }

    @Test
    fun dailyNoteAndEcmaWhitespaceMatchHarmonyContract() {
        assertNull(normalizeDailyNote("   \n\t "))
        assertNull(normalizeDailyNote("\uFEFF\u3000\u00A0"))
        assertEquals("\u001F", normalizeDailyNote("\u001F"))
        val hundredPrayers = "\uD83D\uDE4F".repeat(100)
        assertEquals(100, codePointLength(hundredPrayers))
        assertEquals(hundredPrayers, normalizeDailyNote("\uFEFF  $hundredPrayers  \u3000"))
        assertViolation("NOTE_TOO_LONG") {
            normalizeDailyNote(hundredPrayers + "\uD83D\uDE4F")
        }
    }

    @Test
    fun fontPreferencesMapRetiredScalesWithoutError() {
        assertEquals(FontScale.LARGE, readFontScale("EXTRA_LARGE"))
        assertEquals(FontScale.MAXIMUM, readFontScale("HUGE"))
        assertEquals(FontScale.SYSTEM, readFontScale("SYSTEM"))
        assertNull(readFontScale("UNKNOWN"))
        assertTrue(isFontStyle("KAI"))
        assertFalse(isFontStyle("MONO"))
    }

    @Test
    fun scheduleSerializationParserEdgeCasesRebaseAndPauseValidation() {
        assertEquals(
            """{"kind":"EVERY_DAY"}""",
            serializeScheduleSpec(ScheduleSpec(ScheduleKind.WEEKLY, weekdays = listOf(7, 6, 5, 4, 3, 2, 1))),
        )
        assertEquals(
            """{"kind":"WEEKLY","weekdays":[1,3,5]}""",
            serializeScheduleSpec(ScheduleSpec(ScheduleKind.WEEKLY, weekdays = listOf(5, 1, 3, 1))),
        )
        assertTrue(
            sameScheduleSpec(
                ScheduleSpec(ScheduleKind.WEEKLY, weekdays = listOf(5, 1, 3)),
                ScheduleSpec(ScheduleKind.WEEKLY, weekdays = listOf(1, 3, 5, 1)),
            ),
        )
        val roundTrip = parseScheduleSpec("""{"weekdays":[5,1,3],"kind":"WEEKLY"}""")
        assertEquals(ScheduleSpec(ScheduleKind.WEEKLY, weekdays = listOf(1, 3, 5)), roundTrip)
        assertEquals(
            EVERY_DAY_SCHEDULE,
            parseScheduleSpec("""{"kind":"EVERY_DAY","extra":99999999999999999999}"""),
        )

        assertViolation("INVALID_SCHEDULE") { parseScheduleSpec("""{"kind":"WEEKLY","weekdays":[1.5]}""") }
        val nonObjectErr = assertViolation("INVALID_SCHEDULE") { parseScheduleSpec("[]") }
        assertTrue(nonObjectErr.message.startsWith("Schedule JSON must be an object:"))
        assertViolation("INVALID_SCHEDULE") { parseScheduleSpec("null") }
        assertViolation("INVALID_SCHEDULE") { parseScheduleSpec("""{"kind":"WEEKLY","weekdays":[１]}""") }
        assertViolation("INVALID_SCHEDULE") { parseScheduleSpec("""{"kind":"WEEKLY","weekdays":[١]}""") }
        assertViolation("INVALID_SCHEDULE") { parseScheduleSpec("""{"kind":"EVERY_DAY","x":"\u+041"}""") }
        assertViolation("INVALID_SCHEDULE") { parseScheduleSpec("""{"kind":"EVERY_DAY","x":"\u-001"}""") }
        val deepNested = """{"kind":"EVERY_DAY","x":""" + "[".repeat(12000) + "]".repeat(12000) + "}"
        assertViolation("INVALID_SCHEDULE") { parseScheduleSpec(deepNested) }

        val smallMonth29 = LunarDay(month = 7, day = 29, leap = false, smallMonth = true)
        assertTrue(isScheduledOn(ScheduleSpec(ScheduleKind.LUNAR_CUSTOM, lunarDays = listOf(30)), "2026-09-10") { smallMonth29 })
        assertTrue(isScheduledOn(ScheduleSpec(ScheduleKind.LUNAR_TEN_FAST), "2026-09-10") { smallMonth29 })
        assertTrue(isScheduledOn(ScheduleSpec(ScheduleKind.WEEKLY, weekdays = listOf(2)), "2026-12-15") { smallMonth29 })
        assertTrue(isScheduledOn(ScheduleSpec(ScheduleKind.LUNAR_FIRST_FIFTEENTH), "2026-09-10") { LunarDay(7, 15, false, false) })

        val versions = listOf(
            ScheduleVersion("2026-11-01", ScheduleSpec(ScheduleKind.WEEKLY, weekdays = listOf(1))),
            ScheduleVersion("2026-11-10", ScheduleSpec(ScheduleKind.LUNAR_TEN_FAST)),
        )
        assertEquals(EVERY_DAY_SCHEDULE, scheduleOn(versions, "2026-10-31"))
        assertEquals(ScheduleKind.WEEKLY, scheduleOn(versions, "2026-11-05").kind)
        assertEquals(ScheduleKind.LUNAR_TEN_FAST, scheduleOn(versions, "2026-11-10").kind)
        assertEquals(ScheduleChange(overwrite = true, dropped = listOf("2026-11-10")), scheduleChangeEffects(versions, "2026-11-01"))

        val rebaseLateFirst = rebaseScheduleVersions(
            versions = listOf(ScheduleVersion("2026-11-10", ScheduleSpec(ScheduleKind.WEEKLY, weekdays = listOf(1)))),
            oldActiveFrom = "2026-11-05",
            newActiveFrom = "2026-11-01",
        )
        assertNull(rebaseLateFirst.moved)
        assertTrue(rebaseLateFirst.dropped.isEmpty())

        assertViolation("PAST_PAUSE_START") { checkPauseInput("2026-11-04", null, "2026-11-05") }
        assertViolation("INVALID_PAUSE_RANGE") { checkPauseInput("2026-11-05", "2026-11-05", "2026-11-05") }
        checkPauseInput("2026-11-05", "2026-11-06", "2026-11-05")

        val pauses = listOf(PauseSpan("2026-11-05", "2026-11-10"), PauseSpan("2026-11-10", null))
        assertFalse(isPausedOn(pauses, "2026-11-04"))
        assertTrue(isPausedOn(pauses, "2026-11-05"))
        assertTrue(isPausedOn(pauses, "2026-11-10"))
        validatePauseSpans(pauses)

        assertViolation("PAUSE_OVERLAP") {
            validatePauseSpans(listOf(PauseSpan("2026-11-05", "2026-11-10"), PauseSpan("2026-11-09", "2026-11-12")))
        }
        assertViolation("PAUSE_OVERLAP") {
            validatePauseSpans(listOf(PauseSpan("2026-11-05", null), PauseSpan("2026-11-10", null)))
        }
    }

    @Test
    fun observancesHandleSmallMonthLeapAndCrossYearNextMemorials() {
        assertEquals(25, MEMORIALS.size)
        val dizangSmall = LunarDay(month = 7, day = 29, leap = false, smallMonth = true)
        assertEquals(listOf(TEN_FAST_DAY_MARK, "地藏菩萨圣诞"), observancesOn(dizangSmall))
        val leapSevenThirty = LunarDay(month = 7, day = 30, leap = true, smallMonth = false)
        assertEquals(listOf(TEN_FAST_DAY_MARK), observancesOn(leapSevenThirty))
        assertTrue(isTenFastDay(LunarDay(month = 1, day = 27, leap = false, smallMonth = true)))
        assertFalse(isTenFastDay(LunarDay(month = 1, day = 27, leap = false, smallMonth = false)))

        val next = nextMemorials("2026-12-30") { d ->
            when (d) {
                "2027-01-01" -> LunarDay(1, 1, leap = false, smallMonth = false)
                "2027-01-02" -> LunarDay(1, 6, leap = false, smallMonth = false)
                else -> LunarDay(12, 20, leap = false, smallMonth = false)
            }
        }
        assertEquals(2, next.size)
        assertEquals("2027-01-01", next[0].date)
        assertEquals("弥勒菩萨圣诞", next[0].name)
        assertEquals(2, next[0].daysAway)
        assertEquals("2027-01-02", next[1].date)
        assertEquals(3, next[1].daysAway)
    }

    @Test
    fun countCirclesAndLotusPondHandleSafeLongAndGrowthBoundaries() {
        assertEquals(10L, circleUnit(100L))
        assertEquals(6L, circleUnit(60L))
        assertEquals(12L, circleUnit(108L))
        val c108 = dailyCircles(108L, 120L)
        assertEquals(12L, c108.unit)
        assertEquals(9, c108.segments[0].circles)
        assertNull(c108.segments[0].lastCircle)
        assertEquals(12L, c108.overflow)

        assertEquals(20L, circleUnit(107L))
        val c107 = dailyCircles(107L, 120L)
        assertEquals(20L, c107.unit)
        assertEquals(6, c107.segments[0].circles)
        assertEquals(7L, c107.segments[0].lastCircle)
        assertEquals(13L, c107.overflow)

        val maxSafeCircles = dailyCircles(MAX_SAFE_LONG, null)
        assertEquals(1_000_000_000_000_000L, maxSafeCircles.unit)
        assertEquals(10, maxSafeCircles.segments[0].circles)

        val hugeSubtasks = subtaskCircles(
            List(9) { 2_000_000_001L } + listOf(2_000_000_002L),
            List(10) { null },
        )
        assertEquals(3_000_000_000L, hugeSubtasks.unit)
        assertEquals(1, hugeSubtasks.segments[0].circles)
        assertEquals(2_000_000_001L, hugeSubtasks.segments[0].lastCircle)

        val sub = subtaskCircles(listOf(30L, 50L), listOf(30L, 65L))
        assertEquals(10L, sub.unit)
        assertEquals(listOf(3, 5), sub.segments.map { it.circles })
        assertEquals(15L, sub.overflow)

        assertEquals(SequenceCircles(1, 28, 7), sequentialCircles(28, 7))
        assertEquals(SequenceCircles(21, 10, 5), sequentialCircles(81, 25))

        assertTrue(goalProgress(MAX_SAFE_LONG - 1L, MAX_SAFE_LONG) < 1.0)
        assertEquals(1.0, goalProgress(MAX_SAFE_LONG, MAX_SAFE_LONG), 0.0)
        assertTrue(sequenceGoalProgress(0L, 1, 2, 1L) in 0.49..0.51)
        assertEquals(6, lotusStageForGoal(0.2, reached = true))
        assertEquals(1, lotusStageForGoal(0.0, reached = false))
        assertEquals(2, lotusGrowthForGoal(0.24, reached = false).stage)
        assertEquals(3, lotusGrowthForGoal(0.25, reached = false).stage)
        assertEquals(4, lotusGrowthForGoal(0.55, reached = false).stage)
        assertEquals(5, lotusGrowthForGoal(0.85, reached = false).stage)
        assertThrows(IllegalArgumentException::class.java) { lotusGrowthForGoal(Double.NaN, reached = false) }
        assertThrows(IllegalArgumentException::class.java) { lotusGrowthForGoal(-0.1, reached = false) }
        assertEquals(1, lotusGrowthForDays(0).stage)
        assertEquals(5, lotusStageForDays(365))
        assertEquals(5, lotusStageForDays(1000))
        assertEquals(3, archivedPondCount(9))
        assertTrue(everReached(5000L, 1200L, listOf(ReplacedGoal(1000L, 1000L))))
    }

    @Test
    fun taskRulesGoalsDailyRecordStatsAndRangeStatsEnforceAllErrorCodes() {
        val baseCount = TaskDefinition(TaskKind.COUNT, "念佛", "声", null, null, 0L, 0L, 0, null)
        assertViolation("EMPTY_NAME") { validateTaskDefinition(baseCount.copy(name = "\uFEFF  "), null) }
        assertViolation("INVALID_LONG_GOAL") { validateTaskDefinition(baseCount.copy(longGoal = 0L), null) }
        assertViolation("INVALID_BASELINE") { validateTaskDefinition(baseCount.copy(baselineQuantity = -1L), null) }
        assertViolation("EMPTY_UNIT") { validateTaskDefinition(baseCount.copy(unit = " "), null) }
        assertViolation("INCOMPLETE_FIXED_CHAPTER") { validateTaskDefinition(baseCount.copy(scriptureId = "s1"), 10) }
        assertViolation("FIELD_NOT_ALLOWED") { validateTaskDefinition(baseCount.copy(baselineBooks = 1L), null) }

        val baseSeq = TaskDefinition(TaskKind.SEQUENTIAL, "通读", null, "s1", null, 0L, 0L, 0, 10L)
        assertViolation("MISSING_SCRIPTURE") { validateTaskDefinition(baseSeq.copy(scriptureId = null), null) }
        assertViolation("FIELD_NOT_ALLOWED") { validateTaskDefinition(baseSeq.copy(unit = "品"), 10) }
        assertViolation("BASELINE_PROGRESS_OUT_OF_RANGE") { validateTaskDefinition(baseSeq.copy(baselineProgress = 10), 10) }

        val activeWindow = TaskWindow(TaskKind.COUNT, "2026-11-01", "2026-11-20")
        assertEquals("2026-11-10", defaultArchiveDate("2026-11-09", "2026-11-08", "2026-11-01"))
        assertViolation("BEFORE_ACTIVE") { checkArchiveDate(activeWindow, "2026-10-31", null) }
        assertViolation("RECORDS_AFTER_ARCHIVE") { checkArchiveDate(activeWindow, "2026-11-05", "2026-11-05") }
        assertViolation("RECORDS_BEFORE_ACTIVE") { checkActiveFromChange(activeWindow, "2026-11-06", "2026-11-05", "2026-11-10") }
        assertViolation("AFTER_ARCHIVED") { checkActiveFromChange(activeWindow, "2026-11-21", null, "2026-11-25") }
        assertFalse(canDeleteTask(activeWindow, recordCount = 2, today = "2026-11-19"))
        assertViolation("HAS_RECORDS") { checkTaskDeletable(activeWindow, recordCount = 2, today = "2026-11-19") }
        assertTrue(canDeleteTask(activeWindow, recordCount = 2, today = "2026-11-20"))

        assertViolation("INVALID_GOAL") { validateGoalVersion(GoalVersion("bad", 10, emptyList()), TaskKind.COUNT) }
        assertViolation("INVALID_GOAL") { validateGoalVersion(GoalVersion("2026-11-01", 0, emptyList()), TaskKind.COUNT) }
        assertViolation("INVALID_GOAL") {
            validateGoalVersion(GoalVersion("2026-11-01", 10, listOf(SubtaskPlan("k1", "早", 10))), TaskKind.SEQUENTIAL)
        }
        assertViolation("INVALID_GOAL") {
            validateGoalVersion(GoalVersion("2026-11-01", null, listOf(SubtaskPlan("k1", "早", 10))), TaskKind.COUNT)
        }
        assertViolation("INVALID_GOAL") {
            validateGoalVersion(GoalVersion("2026-11-01", 10, listOf(SubtaskPlan("k1", "早", 5), SubtaskPlan("k1", "晚", 5))), TaskKind.COUNT)
        }
        assertViolation("INVALID_GOAL") {
            validateGoalVersion(GoalVersion("2026-11-01", 10, listOf(SubtaskPlan("k1", "早", 4))), TaskKind.COUNT)
        }
        val g1 = GoalVersion("2026-11-01", 10, emptyList())
        val g2 = GoalVersion("2026-11-10", 20, emptyList())
        assertEquals(g1, goalOn(listOf(g1, g2), "2026-11-05"))
        assertEquals(GoalChange(overwrite = true, dropped = listOf("2026-11-10")), goalChangeEffects(listOf(g1, g2), "2026-11-01"))
        assertEquals(GoalRebase(dropped = listOf("2026-11-01"), moved = null), rebaseGoalVersions(listOf(g1, g2), "2026-11-10"))

        assertViolation("FUTURE_DATE") { checkRecordDate(activeWindow, "2026-11-15", "2026-11-10") }
        assertViolation("BEFORE_ACTIVE") { checkRecordDate(activeWindow, "2026-10-31", "2026-11-10") }
        assertViolation("AFTER_ARCHIVED") { checkRecordDate(activeWindow, "2026-11-20", "2026-11-25") }
        assertViolation("MODE_MISMATCH") { normalizeEntry(activeWindow, g1, DailyEntry.Sequential(1)) }
        assertViolation("NO_SUBTASKS") { normalizeEntry(activeWindow, g1, DailyEntry.Subtask(listOf(SubtaskEntryValue("k1", 1)))) }
        val subGoal = GoalVersion("2026-11-01", 10, listOf(SubtaskPlan("k1", "早", 5), SubtaskPlan("k2", "晚", 5)))
        assertViolation("UNKNOWN_SUBTASK") { normalizeEntry(activeWindow, subGoal, DailyEntry.Subtask(listOf(SubtaskEntryValue("bad", 1)))) }
        assertViolation("DUPLICATE_SUBTASK") {
            normalizeEntry(activeWindow, subGoal, DailyEntry.Subtask(listOf(SubtaskEntryValue("k1", 1), SubtaskEntryValue("k1", 2))))
        }
        assertTrue(
            sameEntry(
                DailyEntry.Subtask(listOf(SubtaskEntryValue("k1", 3), SubtaskEntryValue("k2", 2))),
                DailyEntry.Subtask(listOf(SubtaskEntryValue("k2", 2), SubtaskEntryValue("k1", 3))),
            ),
        )
        assertViolation("UNKNOWN_CHAPTER") { normalizeFreeDay(3, listOf(FreeItem(4, 1))) }
        assertViolation("DUPLICATE_CHAPTER") { normalizeFreeDay(3, listOf(FreeItem(1, 1), FreeItem(1, 2))) }
        assertTrue(sameFreeItems(listOf(FreeItem(1, 2)), listOf(FreeItem(1, 2))))

        assertEquals(TodaySummary(recorded = 1, total = 2, reached = 1, targeted = 1), todaySummary(listOf(
            TaskDay(10, 10L, planned = true),
            TaskDay(null, null, planned = true),
            TaskDay(10, 10L, planned = false),
        )))
        assertEquals(115L, totalAfterSave(100L, 10L, 25L))
        assertThrows(IllegalArgumentException::class.java) { countTotal(Long.MAX_VALUE, listOf(Long.MIN_VALUE + 10L)) }
        assertThrows(IllegalArgumentException::class.java) { countTotal(-1L, emptyList()) }

        val dayStats = practiceDayStats(
            listOf(
                PracticeDay("2026-11-05", listOf(TaskDay(10, 10L, planned = true), TaskDay(10, null, planned = false)), 0L),
                PracticeDay("2026-11-06", listOf(TaskDay(10, 5L, planned = false)), 0L),
                PracticeDay("2026-11-07", emptyList(), 2L),
            ),
        )
        assertEquals(PracticeDayStats(recordedDays = 3, reachedDays = 1), dayStats)

        val totals = mapOf("2026-11-04" to 90L, "2026-11-05" to 100L, "2026-11-10" to 150L)
        val totalThrough: (LocalDate) -> Long = { d -> totals.entries.filter { it.key <= d }.maxByOrNull { it.key }?.value ?: 0L }
        assertTrue(reachedGoalInRange("2026-11-05", "2026-11-10", GoalTargetCandidate(100L, null), totalThrough))
        assertFalse(reachedGoalInRange("2026-11-06", "2026-11-10", GoalTargetCandidate(100L, null), totalThrough))
        assertFalse(reachedGoalInRange("2026-11-06", "2026-11-10", GoalTargetCandidate(100L, "2026-11-05"), totalThrough))
        assertTrue(taskReachedMilestoneInRange("2026-11-05", "2026-11-10", listOf(GoalTargetCandidate(200L, null), GoalTargetCandidate(100L, "2026-11-08")), totalThrough))
    }

    @Test
    fun sequentialLongVisitCountsCompareHistoryScriptureAndDatasetInvariants() {
        assertEquals(listOf("第1品", "第2品"), defaultChapterTitles(2, "品"))
        assertViolation("SCRIPTURE_LOCKED") {
            checkStructureChange(
                ScriptureSpec("经", "品", listOf("一", "二")),
                ScriptureSpec("经", "卷", listOf("一", "二")),
                referenced = true,
            )
        }

        assertThrows(IllegalArgumentException::class.java) { projectSequentialDay(3, SequenceStart(1L, 1), 0) }
        val seqProj = projectSequential(3, Baseline(0L, 0), listOf(SequentialDay("2026-11-05", 5, confirmedStart = 1)))
        assertArrayEquals(longArrayOf(2L, 2L, 1L), chapterVisitCounts(3, seqProj))
        assertEquals(listOf(BookCompletion(1L, "2026-11-05")), bookCompletions(seqProj))
        assertEquals(1, findAnchorConflicts(seqProj, listOf(SequentialDay("2026-11-05", 5, confirmedStart = 2))).size)

        val largeDays = (0 until 2150).map { idx ->
            DayProjection(
                date = addDays("2020-01-01", idx),
                quantity = 1_000_000,
                startChapter = 1,
                chapterPreview = emptyList(),
                booksCompletedOnDay = 1_000_000L,
                booksAfterDay = (idx + 1).toLong() * 1_000_000L,
                progressAfterDay = 0,
                nextChapterAfterDay = 1,
            )
        }
        val largeProj = SequentialProjection(
            totalBooks = 2_150_000_000L,
            newBooksDuringApp = 2_150_000_000L,
            progressChapters = 0,
            nextChapter = 1,
            days = largeDays,
        )
        assertArrayEquals(longArrayOf(2_150_000_000L), chapterVisitCounts(1, largeProj))

        val original = SequentialHistory(Baseline(0L, 0), listOf(SequentialDay("2026-11-01", 2), SequentialDay("2026-11-02", 1)))
        val addFullRound = SequentialHistory(Baseline(0L, 0), listOf(SequentialDay("2026-11-01", 5), SequentialDay("2026-11-02", 1)))
        val roundImpact = compareHistory(3, original, addFullRound, "2026-11-01")
        assertFalse(roundImpact.requiresReaffirmation)
        val baselineImpact = compareHistory(3, original, original.copy(baseline = Baseline(0L, 1)), null)
        assertTrue(baselineImpact.requiresReaffirmation)

        val validDataset = Dataset(
            scriptures = listOf(DatasetScripture("s1", 2, listOf(DatasetChapter("c1", 1), DatasetChapter("c2", 2)))),
            tasks = listOf(
                DatasetTask(
                    id = "t1",
                    definition = TaskDefinition(TaskKind.SEQUENTIAL, "通读", null, "s1", null, 0L, 0L, 0, 3L),
                    window = TaskWindow(TaskKind.SEQUENTIAL, "2026-11-01", null),
                    goals = listOf(GoalVersion("2026-11-01", null, emptyList())),
                    entries = listOf(DatasetEntry("2026-11-05", DailyEntry.Sequential(2))),
                    sequence = listOf(SequentialDay("2026-11-05", 2, confirmedStart = 1)),
                ),
            ),
            detailParents = emptyList(),
            freeDays = listOf(DatasetFreeDay("f1", "s1", "2026-11-05", listOf(DatasetFreeItem("s1", "c1", 2)))),
            dailyNotes = listOf(DatasetDailyNote("2026-11-05", "回向吉祥")),
        )
        checkDataset(validDataset)

        assertViolation("BACKUP_INCONSISTENT") {
            checkDataset(validDataset.copy(
                tasks = listOf(validDataset.tasks[0].copy(sequence = listOf(SequentialDay("2026-11-05", 2, confirmedStart = 2)))),
            ))
        }
        assertViolation("BACKUP_INCONSISTENT") {
            checkDataset(validDataset.copy(
                scriptures = listOf(DatasetScripture("s1", 2, listOf(DatasetChapter("c1", 1), DatasetChapter("c2", 3)))),
            ))
        }
        assertViolation("BACKUP_INCONSISTENT") {
            checkDataset(validDataset.copy(detailParents = listOf(DatasetDetailParent("r1", "DIRECT"))))
        }
        assertViolation("BACKUP_INCONSISTENT") {
            checkDataset(validDataset.copy(freeDays = listOf(DatasetFreeDay("f1", "s1", "2026-11-05", emptyList()))))
        }
        assertViolation("BACKUP_INCONSISTENT") {
            checkDataset(validDataset.copy(
                freeDays = listOf(DatasetFreeDay("f1", "s1", "2026-11-05", listOf(DatasetFreeItem("s2", "c1", 1)))),
            ))
        }
        assertViolation("BACKUP_INCONSISTENT") {
            checkDataset(validDataset.copy(dailyNotes = listOf(DatasetDailyNote("2026-11-05", "\uFEFF回向"))))
        }
        assertViolation("BACKUP_INCONSISTENT") {
            checkDataset(validDataset.copy(
                tasks = listOf(validDataset.tasks[0].copy(
                    schedules = listOf(DatasetScheduleRow("2026-11-01", """{"kind":"EVERY_DAY","x":""" + "[".repeat(200) + "]".repeat(200) + "}")),
                )),
            ))
        }
        assertViolation("BACKUP_INCONSISTENT") {
            checkDataset(validDataset.copy(
                tasks = listOf(validDataset.tasks[0].copy(
                    pauses = listOf(PauseSpan("2026-11-05", "2026-11-10"), PauseSpan("2026-11-09", null)),
                )),
            ))
        }
        assertViolation("BACKUP_INCONSISTENT") {
            checkDataset(validDataset.copy(
                tasks = listOf(validDataset.tasks[0].copy(
                    entries = listOf(DatasetEntry("2026-10-31", DailyEntry.Sequential(1))),
                )),
            ))
        }
    }
}
