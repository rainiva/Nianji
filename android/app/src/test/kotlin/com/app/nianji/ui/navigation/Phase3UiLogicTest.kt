package com.app.nianji.ui.navigation

import com.app.nianji.application.GoalStart
import com.app.nianji.domain.Baseline
import com.app.nianji.domain.RuleViolation
import com.app.nianji.domain.ScheduleKind
import com.app.nianji.domain.ScheduleSpec
import com.app.nianji.domain.TaskKind
import com.app.nianji.infrastructure.AndroidBackupStore
import com.app.nianji.presentation.EditDraft
import com.app.nianji.presentation.EditInitial
import com.app.nianji.presentation.SequenceForm
import com.app.nianji.presentation.SheetKind
import com.app.nianji.presentation.SheetRequest
import com.app.nianji.presentation.SheetSessions
import com.app.nianji.presentation.afterBaselineSaved
import com.app.nianji.presentation.archiveConfirm
import com.app.nianji.presentation.baselineChanged
import com.app.nianji.presentation.buildFixedTask
import com.app.nianji.presentation.buildNewTask
import com.app.nianji.presentation.buildSequenceTask
import com.app.nianji.ui.components.clampWheelDate
import com.app.nianji.ui.components.dampedOverscroll
import com.app.nianji.ui.components.daysInCalendarMonth
import com.app.nianji.ui.components.inverseDampedOverscroll
import com.app.nianji.ui.components.localDateToUtcMidnightMillis
import com.app.nianji.ui.components.normalizeDateRange
import com.app.nianji.ui.components.utcMidnightMillisToLocalDate
import com.app.nianji.ui.components.validDaysForYearMonth
import com.app.nianji.ui.components.validMonthsForYear
import com.app.nianji.ui.task.CountFormDraft
import com.app.nianji.ui.task.SequenceFormDraft
import com.app.nianji.ui.task.SubtaskDraftRow
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.io.ByteArrayInputStream

class Phase3UiLogicTest {
    @Test
    fun datePickerUtcMillisRoundTripsBoundaryDates() {
        val dates = listOf(
            "1969-12-31",
            "1970-01-01",
            "2000-01-01",
            "2024-02-29",
            "2026-12-15",
            "2036-12-31",
            "9999-12-31",
        )
        for (date in dates) {
            val millis = localDateToUtcMidnightMillis(date)
            assertEquals("round trip for $date", date, utcMidnightMillisToLocalDate(millis))
        }
    }

    @Test
    fun normalizeDateRangeClampsInvertedBoundsForEarlyClock() {
        assertEquals("2000-01-01" to "2026-12-15", normalizeDateRange("2000-01-01", "2026-12-15"))
        assertEquals("1999-05-01" to "1999-05-01", normalizeDateRange("2000-01-01", "1999-05-01"))
    }

    @Test
    fun dateWheelClampsLeapYearsAndBoundaryRanges() {
        assertEquals(29, daysInCalendarMonth(2024, 2))
        assertEquals(28, daysInCalendarMonth(2025, 2))
        assertEquals(28, daysInCalendarMonth(1900, 2))
        assertEquals(29, daysInCalendarMonth(2000, 2))

        // 闰年 2 月 29 日切到非闰年 2025 时自动夹回 2 月 28 日
        assertEquals(Triple(2025, 2, 28), clampWheelDate(2025, 2, 29, "2000-01-01", "2026-12-16"))
        // 落在首年边界时只露出起始月/日起的合法选项
        assertEquals((5..12).toList(), validMonthsForYear(2024, "2024-05-10", "2026-03-12"))
        assertEquals((10..31).toList(), validDaysForYearMonth(2024, 5, "2024-05-10", "2026-03-12"))
        // 落在末年边界时不超过终止月/日
        assertEquals((1..3).toList(), validMonthsForYear(2026, "2024-05-10", "2026-03-12"))
        assertEquals((1..12).toList(), validDaysForYearMonth(2026, 3, "2024-05-10", "2026-03-12"))
        // 单日区间自动锁定唯一合法日期
        assertEquals(Triple(2026, 12, 16), clampWheelDate(2025, 1, 1, "2026-12-16", "2026-12-16"))
    }

    @Test
    fun springOverscrollDampingIsBoundedSymmetricAndInvertible() {
        val maxPull = 780f
        assertEquals(0f, dampedOverscroll(0f, maxPull), 0.001f)
        val small = dampedOverscroll(60f, maxPull)
        val medium = dampedOverscroll(300f, maxPull)
        val huge = dampedOverscroll(20_000f, maxPull)
        assertTrue(small > 0f && small <= 60f && small < medium)
        assertTrue(medium <= 300f && medium < huge && huge < maxPull)
        assertEquals(-medium, dampedOverscroll(-300f, maxPull), 0.01f)
        assertEquals(300f, inverseDampedOverscroll(medium, maxPull), 0.5f)
        assertEquals(-300f, inverseDampedOverscroll(-medium, maxPull), 0.5f)
    }

    @Test
    fun navigatorPreservesEntriesDeliversByTargetAndClearsOnPop() {
        val nav = NianjiNavigator()
        assertEquals(MainTab.TODAY, nav.selectedTab)
        assertNull(nav.currentRoute)
        assertFalse(nav.pop())

        nav.selectTab(MainTab.HISTORY)
        assertEquals(MainTab.HISTORY, nav.selectedTab)

        val createId = nav.push(NianjiRoute.TaskCreate)
        val pickId = nav.push(NianjiRoute.ScripturePick(ScripturePickMode.SCRIPTURE, callerEntryId = createId))
        assertTrue(pickId > createId)
        assertEquals(2, nav.backStack.size)

        val pickResult = ScripturePickResult(
            scriptureId = "sc-1",
            title = "法华经",
            segmentUnit = "品",
            chapterCount = 28,
        )
        nav.deliverScripturePick(createId, pickResult)
        assertNull(nav.consumeScripturePick(pickId))
        assertTrue(nav.pop())
        assertEquals(createId, nav.currentEntry?.id)
        assertEquals(pickResult, nav.consumeScripturePick(createId))
        assertNull(nav.consumeScripturePick(createId))

        nav.deliverScriptureCreated(createId, "sc-new")
        assertTrue(nav.pop())
        assertNull(nav.pendingScriptureCreated)
        assertNull(nav.currentRoute)

        nav.requestFreeReopen("2026-12-15", "sc-free")
        val reopen = nav.consumeFreeReopen()
        assertEquals(FreeReopenRequest(date = "2026-12-15", scriptureId = "sc-free"), reopen)
        assertNull(nav.consumeFreeReopen())
    }

    @Test
    fun sheetSessionsHandlesReentrySwitchAndCleanupWithoutDeadlock() {
        val sessions = SheetSessions()
        val req1 = SheetRequest(id = 1, kind = SheetKind.NOTE, date = "2026-12-15")
        val s1 = sessions.open(req1)
        assertNotNull(s1)
        assertEquals(s1, sessions.current)

        val req2 = SheetRequest(id = 2, kind = SheetKind.FREE, date = "2026-12-15", dayScriptureIds = listOf("sc-1"))
        assertNull(sessions.open(req2))
        var cleaned = 0
        val nextDecision = sessions.finishClose(
            session = s1!!,
            alive = true,
            createSession = null,
            origin = null,
            cleanup = { cleaned += 1 },
        )
        assertNotNull(nextDecision)
        assertEquals(1, cleaned)
        assertEquals(req2, nextDecision?.open)
        assertNull(sessions.current)

        val s2 = sessions.open(req2)
        assertNotNull(s2)
        val afterCreate = sessions.finishClose(
            session = s2!!,
            alive = true,
            createSession = s2,
            origin = req2,
            cleanup = { cleaned += 1 },
        )
        assertEquals(2, cleaned)
        assertNull(afterCreate?.open)
        assertEquals(req2, afterCreate?.create)
        assertNull(sessions.current)
    }

    @Test
    fun archiveConfirmDistinguishesTodayRecordFromCleanTodayAndFutureDate() {
        val cleanToday = archiveConfirm("念佛", "2026-12-15", "2026-12-15", null)
        assertTrue(cleanToday.contains("今天起"))
        assertFalse(cleanToday.contains("今天已有记录"))

        val recordedToday = archiveConfirm("念佛", "2026-12-16", "2026-12-15", "2026-12-15")
        assertTrue(recordedToday.contains("今天已有记录"))
        assertTrue(recordedToday.contains("明天起"))

        val futureStart = archiveConfirm("念佛", "2026-12-20", "2026-12-15", null)
        assertTrue(futureStart.contains("12月20日起"))
    }

    @Test
    fun backupStoreRejectsStreamsOverLimitAndAcceptsExactBoundary() {
        assertEquals(32 * 1024 * 1024, AndroidBackupStore.MAX_BACKUP_FILE_BYTES)
        val exact = ByteArray(1024) { 65 }
        val read = AndroidBackupStore.readStreamWithinLimit(ByteArrayInputStream(exact), 1024)
        assertEquals(1024, read.size)

        val oversized = ByteArray(1025) { 65 }
        try {
            AndroidBackupStore.readStreamWithinLimit(ByteArrayInputStream(oversized), 1024)
            fail("expected RuleViolation when stream exceeds limit")
        } catch (error: RuleViolation) {
            assertEquals("BACKUP_NOT_JSON", error.code)
        }
    }

    @Test
    fun afterBaselineSavedPreservesUnsavedOtherFieldsAndClearsBaselineDirty() {
        val initSeq = SequenceForm(
            name = "法华经",
            scriptureId = "sc-1",
            chapterCount = 28,
            segmentUnit = "品",
            dailyTarget = "1",
            longGoal = "",
            baselineBooks = "0",
            baselineProgress = "0",
            activeFrom = "2026-12-01",
            schedule = ScheduleSpec(ScheduleKind.EVERY_DAY),
        )
        val editedSeq = initSeq.copy(
            name = "妙法莲华经",
            baselineBooks = "1",
            baselineProgress = "5",
        )
        val draft = EditDraft(
            initial = EditInitial(kind = TaskKind.SEQUENTIAL, count = null, sequence = initSeq, recordCount = 3),
            count = null,
            sequence = editedSeq,
            goalStart = GoalStart.TOMORROW,
            unitConfirmed = false,
        )
        assertTrue(baselineChanged(draft))

        val synced = afterBaselineSaved(draft, Baseline(completedBooks = 1, progressChapters = 5))
        assertFalse(baselineChanged(synced))
        assertEquals("妙法莲华经", synced.sequence?.name)
        assertEquals("法华经", synced.initial.sequence?.name)
    }

    @Test
    fun taskFormDraftsBuildValidCountSequenceAndFixedTasks() {
        val countDraft = CountFormDraft(
            name = "念佛",
            unit = "声",
            dailyTarget = "1000",
            longGoal = "100000",
            baseline = "500",
            activeFrom = "2026-12-01",
            subtasks = listOf(
                SubtaskDraftRow(id = 0, name = "早课", target = "500"),
                SubtaskDraftRow(id = 1, name = "晚课", target = "500"),
            ),
            schedule = ScheduleSpec(ScheduleKind.WEEKLY, weekdays = listOf(1, 3, 5)),
        )
        val countRes = buildNewTask(countDraft.toTaskForm())
        assertTrue(countRes.errors.isEmpty())
        assertNotNull(countRes.task)
        assertEquals(2, countRes.task?.goal?.subtasks?.size)
        assertEquals(ScheduleKind.WEEKLY, countRes.task?.schedule?.kind)

        val seqDraft = SequenceFormDraft(
            name = "法华经",
            scriptureId = "sc-1",
            chapterCount = 28,
            segmentUnit = "品",
            dailyTarget = "1",
            baselineBooks = "1",
            baselineProgress = "3",
            activeFrom = "2026-12-01",
        )
        val seqRes = buildSequenceTask(seqDraft.toSequenceForm())
        assertTrue(seqRes.errors.isEmpty())
        assertNotNull(seqRes.task)
        assertEquals(3, seqRes.task?.definition?.baselineProgress)

        val fixedRes = buildFixedTask(
            CountFormDraft(name = "普门品", unit = "遍", dailyTarget = "1", activeFrom = "2026-12-01").toTaskForm(),
            scriptureId = "sc-1",
            chapterId = "ch-25",
        )
        assertTrue(fixedRes.errors.isEmpty())
        assertEquals("ch-25", fixedRes.task?.definition?.fixedChapterId)
    }
}
