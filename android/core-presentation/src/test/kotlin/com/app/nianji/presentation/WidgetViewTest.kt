package com.app.nianji.presentation

import com.app.nianji.application.ColorMode
import com.app.nianji.application.DayTask
import com.app.nianji.application.DayView
import com.app.nianji.application.LunarPort
import com.app.nianji.application.RecordMode
import com.app.nianji.application.RowVersion
import com.app.nianji.application.SequenceStateView
import com.app.nianji.application.SqlQuery
import com.app.nianji.application.SqlReadDatabase
import com.app.nianji.application.SqlRow
import com.app.nianji.application.SubtaskLine
import com.app.nianji.domain.DayStatus
import com.app.nianji.domain.EVERY_DAY_SCHEDULE
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.LunarDay
import com.app.nianji.domain.TaskKind
import com.app.nianji.domain.TodaySummary
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WidgetViewTest {
    private fun task(
        id: String,
        name: String,
        kind: TaskKind = TaskKind.COUNT,
        unit: String = "声",
        target: Int? = 1000,
        actual: Long? = null,
        status: DayStatus = DayStatus.NOT_RECORDED,
        planned: Boolean = true,
        archived: Boolean = false,
        sequence: SequenceStateView? = null,
    ): DayTask = DayTask(
        taskId = id,
        name = name,
        kind = kind,
        unit = unit,
        archived = archived,
        planned = planned,
        offPlanReason = null,
        schedule = EVERY_DAY_SCHEDULE,
        pause = null,
        target = target,
        subtasks = emptyList(),
        mode = if (actual == null) null else if (kind == TaskKind.SEQUENTIAL) RecordMode.SEQUENTIAL else RecordMode.DIRECT,
        actual = actual,
        status = status,
        version = if (actual == null) null else RowVersion(id = "rec-$id", revision = 1),
        scriptureId = if (kind == TaskKind.SEQUENTIAL) "sc-1" else null,
        fixedChapter = null,
        sequence = sequence,
    )

    @Test
    fun widgetCardHandlesUnavailableEmptyAndNoPlannedTasks() {
        val unavail = widgetCard(null)
        assertTrue(unavail.unavailable)
        assertTrue(unavail.empty)
        assertEquals("打开念迹", unavail.emptyText)
        assertEquals("", unavail.date)

        val empty = widgetCard(
            DayView(
                date = "2026-12-15",
                tasks = emptyList(),
                freeDays = emptyList(),
                summary = TodaySummary(0, 0, 0, 0),
                note = null,
            ),
        )
        assertFalse(empty.unavailable)
        assertTrue(empty.empty)
        assertEquals("从一项日课开始", empty.emptyText)
        assertEquals("12月15日", empty.dateText)

        val offPlanOnly = widgetCard(
            DayView(
                date = "2026-12-15",
                tasks = listOf(task(id = "t1", name = "早课", planned = false)),
                freeDays = emptyList(),
                summary = TodaySummary(0, 0, 0, 0),
                note = null,
            ),
        )
        assertTrue(offPlanOnly.empty)
        assertEquals("今日无计划日课", offPlanOnly.emptyText)
    }

    @Test
    fun widgetCardPrioritizesOneTapThenOtherUnrecordedThenPartial() {
        val partial = task(id = "p1", name = "礼佛", unit = "拜", target = 108, actual = 50, status = DayStatus.RECORDED)
        val seq = task(
            id = "s1",
            name = "法华经",
            kind = TaskKind.SEQUENTIAL,
            unit = "品",
            target = 1,
            actual = null,
            status = DayStatus.NOT_RECORDED,
            sequence = SequenceStateView(
                chapterCount = 28,
                baselineBooks = 0,
                totalBooks = 0,
                progressChapters = 0,
                nextChapter = 1,
                nextChapterTitle = "序品",
                conflicts = emptyList(),
                day = null,
            ),
        )
        val oneTap = task(id = "o1", name = "念佛", unit = "声", target = 10000, actual = null)
        val done = task(id = "d1", name = "静坐", unit = "分钟", target = 30, actual = 30, status = DayStatus.REACHED)

        val view = DayView(
            date = "2026-12-15",
            tasks = listOf(partial, seq, oneTap, done),
            freeDays = emptyList(),
            summary = TodaySummary(recorded = 2, total = 4, reached = 1, targeted = 4),
            note = null,
        )

        val card = widgetCard(view)
        assertFalse(card.empty)
        assertEquals("2/4", card.countText)
        assertEquals("达标 1/4", card.reachedSummary)
        assertEquals("2/4 · 剩 2 项", card.mediumStatus)
        assertEquals(LotusState.PARTIAL, card.lotus)

        // 小卡下一项与中卡第 1 栏优先选可一键直记的「念佛」
        assertEquals("o1", card.next?.taskId)
        assertEquals("记 10,000 声", card.next?.recordLabel)
        assertEquals("目标 10,000 声", card.nextNote)

        // 中卡 2 栏顺序：可直记「念佛」 → 其余未记「法华经」；部分记录「礼佛」与已完成「静坐」归入隐藏
        assertEquals(listOf("o1", "s1"), card.rows.map { it.taskId })
        assertEquals("记录品数", card.rows[1].actionLabel)
        assertNull(card.rows[1].recordLabel)
        assertEquals("另 2 项", card.overflowText)
    }

    @Test
    fun widgetCardShowsAllReachedSettledStateAndGuardsActions() {
        val done1 = task(id = "t1", name = "念佛", target = 1000, actual = 1000, status = DayStatus.REACHED)
        val view = DayView(
            date = "2026-12-15",
            tasks = listOf(done1),
            freeDays = emptyList(),
            summary = TodaySummary(recorded = 1, total = 1, reached = 1, targeted = 1),
            note = null,
        )
        val card = widgetCard(view)
        assertTrue(card.allReached)
        assertEquals(LotusState.FULL, card.lotus)
        assertEquals("全部达标", card.smallSummary)
        assertEquals("1/1 · 全部达标", card.mediumStatus)
        assertTrue(card.rows.isEmpty())
        assertNull(card.next)
        assertNull(card.remainingText)
        assertEquals(100, widgetProgressPercent(card.recorded, card.total))
        assertEquals(0, widgetProgressPercent(0, 0))
    }

    @Test
    fun cardRecordTaskAndUndoGuardEnforceDateVersionAndTimeWindow() {
        val pendingTask = task(id = "t1", name = "念佛", unit = "遍", target = 21, actual = null)
        val archivedTask = task(id = "t2", name = "旧课", unit = "遍", target = 7, actual = null, archived = true)
        val view = DayView(
            date = "2026-12-15",
            tasks = listOf(pendingTask, archivedTask),
            freeDays = emptyList(),
            summary = TodaySummary(0, 1, 0, 1),
            note = null,
        )

        assertNotNull(cardRecordTask("2026-12-15", "2026-12-15", view, "t1"))
        assertNull(cardRecordTask("2026-12-16", "2026-12-15", view, "t1"))
        assertNull(cardRecordTask("2026-12-15", "2026-12-15", view, "t2"))
        assertNull(cardRecordTask("2026-12-15", "2026-12-15", null, "t1"))

        val undo = quickUndoOf(pendingTask, "2026-12-15", RowVersion("r1", 1))
        val markedSameDay = withUndo(widgetCard(view), undo)
        assertEquals("t1", markedSameDay.undo?.taskId)
        assertEquals("21 遍", markedSameDay.undo?.amountText)

        val markedOtherDay = withUndo(widgetCard(view.copy(date = "2026-12-16")), undo)
        assertNull(markedOtherDay.undo)

        val pending = PendingCardUndo(undo = undo, recordedAtMs = 10_000L)
        val req = WidgetRecordRequest(taskId = "t1", date = "2026-12-15")
        assertTrue(canUndoCardRecord(pending, req, nowMs = 14_000L))
        assertTrue(canUndoCardRecord(pending, req, nowMs = 20_000L))
        assertFalse(canUndoCardRecord(pending, req, nowMs = 20_001L))
        assertFalse(canUndoCardRecord(pending, req, nowMs = 9_999L))
        assertFalse(canUndoCardRecord(pending, WidgetRecordRequest("t2", "2026-12-15"), nowMs = 11_000L))
        assertFalse(canUndoCardRecord(null, req, nowMs = 11_000L))
    }

    @Test
    fun widgetCardCoversPartialThirdTierNoTargetRemainingSubtaskAndOverflow() {
        val noTarget = task(id = "n1", name = "随喜功课", unit = "次", target = null, actual = null)
        val partial = task(id = "p1", name = "拜佛", unit = "拜", target = 108, actual = 36, status = DayStatus.RECORDED)
        val unrecordedExtra = task(id = "u2", name = "回向读诵", unit = "遍", target = null, actual = null)
        val view = DayView(
            date = "2026-12-15",
            tasks = listOf(partial, noTarget, unrecordedExtra),
            freeDays = emptyList(),
            summary = TodaySummary(recorded = 1, total = 3, reached = 0, targeted = 1),
            note = null,
        )

        val card = widgetCard(view)
        assertNull(card.next)
        assertEquals("还有 2 项未记录", card.remainingText)
        assertEquals(listOf("n1", "u2"), card.rows.map { it.taskId })
        assertEquals("记录", card.rows[0].actionLabel)
        assertEquals("另 1 项", card.overflowText)

        // 仅剩 1 项部分记录未达标时，中卡第 3 梯队递补并给出「继续记录」
        val singlePartialView = DayView(
            date = "2026-12-15",
            tasks = listOf(partial),
            freeDays = emptyList(),
            summary = TodaySummary(recorded = 1, total = 1, reached = 0, targeted = 1),
            note = null,
        )
        val singleCard = widgetCard(singlePartialView)
        assertEquals(1, singleCard.rows.size)
        assertEquals("继续记录", singleCard.rows[0].actionLabel)
        assertNull(singleCard.rows[0].recordLabel)

        // 含子任务且未记录的日课也支持一键直记，顺序/无目标/已记/非计划/空 ID 均被 cardRecordTask 拒绝
        val subtaskTask = task(id = "sub1", name = "早晚课", unit = "遍", target = 14, actual = null).copy(
            subtasks = listOf(
                SubtaskLine(key = "am", name = "早课", target = 7, actual = null),
                SubtaskLine(key = "pm", name = "晚课", target = 7, actual = null),
            ),
        )
        val offPlan = task(id = "off1", name = "非计划", unit = "声", target = 100, actual = null, planned = false)
        val seqTask = task(
            id = "seq1",
            name = "地藏经",
            kind = TaskKind.SEQUENTIAL,
            unit = "品",
            target = 1,
            actual = null,
            sequence = SequenceStateView(
                chapterCount = 13,
                baselineBooks = 0,
                totalBooks = 0,
                progressChapters = 0,
                nextChapter = 1,
                nextChapterTitle = "忉利天宫神通品",
                conflicts = emptyList(),
                day = null,
            ),
        )
        val mixedView = DayView(
            date = "2026-12-15",
            tasks = listOf(subtaskTask, noTarget, partial, offPlan, seqTask),
            freeDays = emptyList(),
            summary = TodaySummary(recorded = 1, total = 4, reached = 0, targeted = 3),
            note = null,
        )
        assertNotNull(cardRecordTask("2026-12-15", "2026-12-15", mixedView, "sub1"))
        assertNull(cardRecordTask("2026-12-15", "2026-12-15", mixedView, "n1"))
        assertNull(cardRecordTask("2026-12-15", "2026-12-15", mixedView, "p1"))
        assertNull(cardRecordTask("2026-12-15", "2026-12-15", mixedView, "off1"))
        assertNull(cardRecordTask("2026-12-15", "2026-12-15", mixedView, "seq1"))
        assertNull(cardRecordTask("2026-12-15", "2026-12-15", mixedView, ""))
    }

    @Test
    fun loadWidgetRespectsDayStartHourColorModeAndRefreshMinutesFloor() = runBlocking {
        val db = object : SqlReadDatabase {
            override suspend fun query(sql: String, args: List<Any?>): List<SqlRow> {
                if (sql.contains("FROM app_meta")) {
                    val key = args.firstOrNull() as? String
                    val value = when (key) {
                        "day_start_hour" -> "4"
                        "color_mode" -> "DARK"
                        else -> null
                    }
                    return if (value == null) emptyList() else listOf(mapOf("value" to value))
                }
                return emptyList()
            }

            override suspend fun <T> read(work: suspend (SqlQuery) -> T): T = work(this)
        }
        val lunar = object : LunarPort {
            override fun lunarOf(date: LocalDate): LunarDay =
                LunarDay(month = 11, day = 6, leap = false, smallMonth = false)
        }

        // 凌晨 03:58 距日界 4:00 仅 2 分钟：修习日应算前一天 12月14日，刷新间隔下限为 5 分钟
        val beforeBoundary = loadWidget(db, ClockReading(2026, 12, 15, 3, 58), lunar)
        assertEquals("2026-12-14", beforeBoundary.card.date)
        assertEquals(ColorMode.DARK, beforeBoundary.colorMode)
        assertEquals(WIDGET_MIN_REFRESH_MINUTES, beforeBoundary.refreshMinutes)

        // 上午 10:00 距次日 4:00 为 18 小时（1080 分钟），刷新间隔应为 1080 + 1 = 1081 分钟
        val daytime = loadWidget(db, ClockReading(2026, 12, 15, 10, 0), lunar)
        assertEquals("2026-12-15", daytime.card.date)
        assertEquals(1081, daytime.refreshMinutes)
    }
}
