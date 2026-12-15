package com.app.nianji.ui.stats

import com.app.nianji.R
import com.app.nianji.application.DayView
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.RangeFreeItem
import com.app.nianji.domain.RangeTaskItem
import com.app.nianji.domain.TaskKind
import com.app.nianji.domain.TodaySummary
import com.app.nianji.presentation.CustomPreset
import com.app.nianji.presentation.HistoryRead
import com.app.nianji.presentation.HistoryReadPort
import com.app.nianji.presentation.LatestRead
import com.app.nianji.presentation.ReviewTab
import com.app.nianji.presentation.customPresetRange
import com.app.nianji.presentation.formatReportText
import com.app.nianji.presentation.matchingCustomPreset
import com.app.nianji.presentation.periodRange
import com.app.nianji.presentation.pondScrollSceneWidth
import com.app.nianji.ui.navigation.FreeReopenRequest
import com.app.nianji.ui.navigation.MainTab
import com.app.nianji.ui.navigation.NianjiNavigator
import com.app.nianji.ui.navigation.NianjiRoute
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class Phase4UiLogicTest {
    @Test
    fun lotusMediaMapsAllStagesAndLeavesDistinctly() {
        val stageRes = (1..6).map { lotusStageRes(it) }
        assertEquals(6, stageRes.toSet().size)
        assertEquals(R.drawable.lotus_stage_1, stageRes[0])
        assertEquals(R.drawable.lotus_stage_6, stageRes[5])

        val pondLeaves = (1..4).map { pondLeafRes(it) }
        assertEquals(4, pondLeaves.toSet().size)
        val detailLeaves = (1..4).map { detailLeafRes(it) }
        assertEquals(4, detailLeaves.toSet().size)
        assertTrue(pondLeaves.toSet().intersect(detailLeaves.toSet()).isEmpty())
    }

    @Test
    fun navigatorIsolatesFreeReopenBetweenTodayAndHistoryTabs() {
        val nav = NianjiNavigator()
        nav.requestFreeReopen(date = "2026-12-10", scriptureId = "sc-hist", targetTab = MainTab.HISTORY)

        assertNull(nav.consumeFreeReopen(MainTab.TODAY))
        assertEquals(
            FreeReopenRequest(date = "2026-12-10", scriptureId = "sc-hist", targetTab = MainTab.HISTORY),
            nav.consumeFreeReopen(MainTab.HISTORY),
        )
        assertNull(nav.consumeFreeReopen(MainTab.HISTORY))
    }

    @Test
    fun navigatorSupportsAllPhase4StatsAndReviewRoutes() {
        val nav = NianjiNavigator()
        nav.push(NianjiRoute.LotusPond)
        nav.push(NianjiRoute.StatsTask("task-1"))
        nav.push(NianjiRoute.TaskEdit("task-1", expandMore = true))
        assertEquals(3, nav.backStack.size)
        assertTrue(nav.pop())
        assertEquals(NianjiRoute.StatsTask("task-1"), nav.currentRoute)
        assertTrue(nav.pop())
        assertEquals(NianjiRoute.LotusPond, nav.currentRoute)
        assertTrue(nav.pop())
        assertNull(nav.currentRoute)

        nav.push(NianjiRoute.Review)
        assertEquals(NianjiRoute.Review, nav.currentRoute)
        assertTrue(nav.pop())
        nav.push(NianjiRoute.StatsTable("sc-1"))
        assertEquals(NianjiRoute.StatsTable("sc-1"), nav.currentRoute)
        assertTrue(nav.pop())
        nav.push(NianjiRoute.StatsArchived)
        assertEquals(NianjiRoute.StatsArchived, nav.currentRoute)
        assertTrue(nav.pop())
    }

    @Test
    fun reviewRangePresetsAndReportTextFormattingMatchContracts() {
        val today = "2026-12-15"
        val range7 = customPresetRange(CustomPreset.D7, today)
        assertEquals("2026-12-09", range7.from)
        assertEquals("2026-12-15", range7.to)
        assertEquals(CustomPreset.D7, matchingCustomPreset(range7.from, range7.to, today))

        val curMonth = periodRange(ReviewTab.MONTH, 2026, 12, today)
        assertEquals("2026-12-01", curMonth.from)
        assertEquals("2026-12-15", curMonth.to)

        val tasks = listOf(
            RangeTaskItem(
                taskId = "t1",
                name = "念佛",
                kind = TaskKind.COUNT,
                unit = "声",
                total = 30000L,
                recordedDays = 7,
                booksCompleted = 0L,
                chaptersRead = 0L,
                archived = false,
            ),
            RangeTaskItem(
                taskId = "t2",
                name = "法华经",
                kind = TaskKind.SEQUENTIAL,
                unit = "品",
                total = 1L,
                recordedDays = 7,
                booksCompleted = 1L,
                chaptersRead = 28L,
                archived = false,
            ),
        )
        val free = listOf(
            RangeFreeItem(scriptureId = "sc-2", title = "心经", segmentUnit = "卷", instances = 5L),
        )
        val defaultText = formatReportText(range7.from, range7.to, tasks, emptyList())
        assertTrue(defaultText.startsWith("12月9日～15日："))
        assertTrue(defaultText.contains("念佛 30,000 声"))
        assertTrue(defaultText.contains("法华经 1 部（读 28 品）"))

        val withFree = formatReportText(range7.from, range7.to, tasks, free)
        assertTrue(withFree.contains("心经自由选品 5 卷次"))
        assertEquals("", formatReportText(range7.from, range7.to, emptyList(), emptyList()))
    }

    @Test
    fun historyReadLatestWinsAndIgnoresStaleFailure() = runBlocking {
        val reader = HistoryRead()
        val firstStarted = CompletableDeferred<Unit>()
        val firstGate = CompletableDeferred<Unit>()

        val stalePort = object : HistoryReadPort {
            override suspend fun today(): LocalDate {
                firstStarted.complete(Unit)
                firstGate.await()
                return "2026-12-15"
            }

            override suspend fun recordedDates(from: LocalDate, to: LocalDate): List<LocalDate> = emptyList()

            override suspend fun dayView(date: LocalDate): DayView = DayView(
                date = date,
                tasks = emptyList(),
                freeDays = emptyList(),
                summary = TodaySummary(recorded = 0, total = 0, reached = 0, targeted = 0),
                note = null,
            )
        }
        val freshPort = object : HistoryReadPort {
            override suspend fun today(): LocalDate = "2026-12-15"
            override suspend fun recordedDates(from: LocalDate, to: LocalDate): List<LocalDate> = listOf("2026-12-14")
            override suspend fun dayView(date: LocalDate): DayView = DayView(
                date = date,
                tasks = emptyList(),
                freeDays = emptyList(),
                summary = TodaySummary(recorded = 1, total = 1, reached = 1, targeted = 1),
                note = "回向",
            )
        }

        val firstJob = async { reader.read("") { stalePort } }
        firstStarted.await()
        val fresh = reader.read("2026-12-14") { freshPort }
        firstGate.complete(Unit)

        assertNull(firstJob.await())
        assertEquals("2026-12-14", fresh?.date)
        assertEquals("回向", fresh?.view?.note)

        val errStarted = CompletableDeferred<Unit>()
        val errGate = CompletableDeferred<Unit>()
        val failingJob = async {
            reader.read("2026-12-13") {
                errStarted.complete(Unit)
                errGate.await()
                throw IllegalStateException("旧读取超时")
            }
        }
        errStarted.await()
        val newerRes = reader.read("2026-12-15") { freshPort }
        errGate.complete(Unit)

        assertNull(failingJob.await())
        assertEquals("2026-12-15", newerRes?.date)
    }

    @Test
    fun latestReadProtectsReviewTabSwitchRace() = runBlocking {
        val reader = LatestRead<String>()
        val monthStarted = CompletableDeferred<Unit>()
        val monthGate = CompletableDeferred<Unit>()

        val monthJob = async {
            reader.read { current ->
                monthStarted.complete(Unit)
                monthGate.await()
                if (!current()) return@read null
                "MONTH:2026-12-01..2026-12-15"
            }
        }
        monthStarted.await()
        val yearRes = reader.read { current ->
            if (!current()) return@read null
            "YEAR:2026-01-01..2026-12-15"
        }
        monthGate.complete(Unit)

        assertNull(monthJob.await())
        assertEquals("YEAR:2026-01-01..2026-12-15", yearRes)

        val staleErrStarted = CompletableDeferred<Unit>()
        val staleErrGate = CompletableDeferred<Unit>()
        val staleFailJob = async {
            reader.read {
                staleErrStarted.complete(Unit)
                staleErrGate.await()
                throw IllegalStateException("过时读取失败")
            }
        }
        staleErrStarted.await()
        val customRes = reader.read { "CUSTOM:2026-12-09..2026-12-15" }
        staleErrGate.complete(Unit)

        assertNull(staleFailJob.await())
        assertEquals("CUSTOM:2026-12-09..2026-12-15", customRes)
    }

    @Test
    fun pondScrollSceneWidthCoversNarrowAndWideViewports() {
        val narrow3 = pondScrollSceneWidth(activeCount = 3, viewportWidthDp = 360.0, pondHeightDp = 272.0)
        assertEquals(360.0, narrow3, 0.01)
        assertFalse(narrow3 > 360.0 + 0.5)

        val narrow4 = pondScrollSceneWidth(activeCount = 4, viewportWidthDp = 360.0, pondHeightDp = 272.0)
        assertTrue(narrow4 > 360.0 + 0.5)
        assertEquals(522.0, narrow4, 0.01)

        val wide4 = pondScrollSceneWidth(activeCount = 4, viewportWidthDp = 1200.0, pondHeightDp = 272.0)
        assertEquals(1200.0, wide4, 0.01)
        assertFalse(wide4 > 1200.0 + 0.5)

        val manyNarrow = pondScrollSceneWidth(activeCount = 8, viewportWidthDp = 390.0, pondHeightDp = 272.0)
        assertTrue(manyNarrow > 390.0 + 0.5)
        assertEquals(944.0, manyNarrow, 0.01)
    }
}
