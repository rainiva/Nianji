package com.app.nianji.presentation

import com.app.nianji.application.BackupRollbackError
import com.app.nianji.application.BackupSummary
import com.app.nianji.application.ColorMode
import com.app.nianji.application.DayTask
import com.app.nianji.application.DayView
import com.app.nianji.application.FixedChapterView
import com.app.nianji.application.FreeDayLine
import com.app.nianji.application.FreeDayTarget
import com.app.nianji.application.FreeDayView
import com.app.nianji.application.FreeItemInput
import com.app.nianji.application.FreeItemLine
import com.app.nianji.application.OffPlanReason
import com.app.nianji.application.OneHandMode
import com.app.nianji.application.RecordMode
import com.app.nianji.application.RowVersion
import com.app.nianji.application.SequenceDayView
import com.app.nianji.application.SequenceEdit
import com.app.nianji.application.SequencePreview
import com.app.nianji.application.SequenceStateView
import com.app.nianji.application.Settings
import com.app.nianji.application.SqlRollbackError
import com.app.nianji.application.SubtaskLine
import com.app.nianji.application.SystemRestoreNoticeKind
import com.app.nianji.domain.AnchorConflict
import com.app.nianji.domain.Baseline
import com.app.nianji.domain.DayStatus
import com.app.nianji.domain.EVERY_DAY_SCHEDULE
import com.app.nianji.domain.FontScale
import com.app.nianji.domain.FontStyle
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.LunarDay
import com.app.nianji.domain.MemorialDay
import com.app.nianji.domain.RuleViolation
import com.app.nianji.domain.ScheduleSpec
import com.app.nianji.domain.SequenceStart
import com.app.nianji.domain.SequentialDay
import com.app.nianji.domain.SequentialHistory
import com.app.nianji.domain.TaskKind
import com.app.nianji.domain.TodaySummary
import com.app.nianji.domain.compareHistory
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class CorePresentationPart1Test {
    private fun countTask(
        id: String = "t1",
        name: String = "佛号",
        unit: String = "声",
        target: Int? = 3000,
        actual: Long? = null,
        mode: RecordMode? = null,
        status: DayStatus = DayStatus.NOT_RECORDED,
        subtasks: List<SubtaskLine> = emptyList(),
        fixed: FixedChapterView? = null,
        planned: Boolean = true,
        offPlanReason: OffPlanReason? = null,
        archived: Boolean = false,
    ): DayTask = DayTask(
        taskId = id,
        name = name,
        kind = TaskKind.COUNT,
        unit = unit,
        archived = archived,
        planned = planned,
        offPlanReason = offPlanReason,
        schedule = EVERY_DAY_SCHEDULE,
        pause = null,
        target = target,
        subtasks = subtasks,
        mode = mode,
        actual = actual,
        status = status,
        version = if (actual != null) RowVersion("r-$id", 1) else null,
        scriptureId = if (fixed != null) "s1" else null,
        fixedChapter = fixed,
        sequence = null,
    )

    private fun seqTask(
        actual: Long? = null,
        target: Int? = 2,
        nextChapter: Int = 5,
        totalBooks: Long = 5L,
        progressChapters: Int = 4,
        chapterCount: Int = 28,
        day: SequenceDayView? = null,
        conflicts: List<AnchorConflict> = emptyList(),
    ): DayTask = DayTask(
        taskId = "seq-1",
        name = "法华经",
        kind = TaskKind.SEQUENTIAL,
        unit = "品",
        archived = false,
        planned = true,
        offPlanReason = null,
        schedule = EVERY_DAY_SCHEDULE,
        pause = null,
        target = target,
        subtasks = emptyList(),
        mode = if (actual != null) RecordMode.SEQUENTIAL else null,
        actual = actual,
        status = if (actual == null) DayStatus.NOT_RECORDED else if (target != null && actual >= target) DayStatus.REACHED else DayStatus.RECORDED,
        version = null,
        scriptureId = "s-fh",
        fixedChapter = null,
        sequence = SequenceStateView(
            chapterCount = chapterCount,
            baselineBooks = 0L,
            totalBooks = totalBooks,
            progressChapters = progressChapters,
            nextChapter = nextChapter,
            nextChapterTitle = "药草喻品",
            conflicts = conflicts,
            day = day,
        ),
    )

    @Test
    fun formatAndErrorsAndFeedbackCoverCoreRules() {
        assertEquals("11月4日", monthDay("2026-11-04"))
        assertEquals("周三", weekday("2026-11-04"))
        assertEquals("2026-03-09", localDate(2026, 3, 9))
        assertEquals("1,000,000", grouped(1_000_000))
        assertEquals("-9,223,372,036,854,775,808", grouped(Long.MIN_VALUE))
        assertEquals("3,000 声", amount(3000, "声"))
        assertEquals(listOf("甲 ·", "乙 ·", "丙"), dotSegments("甲 · 乙 · 丙"))
        assertEquals("第1品", chapterLabel(1, "第1品", "品"))
        assertEquals("第1品 序品", chapterLabel(1, "序品", "品"))

        val rollbackSaved = BackupRollbackError(SqlRollbackError(RuntimeException("fail"), RuntimeException("rb")), recoverySaved = true)
        val rollbackUnsaved = BackupRollbackError(SqlRollbackError(RuntimeException("fail"), RuntimeException("rb")), recoverySaved = false)
        assertTrue(errorMessage(rollbackSaved, ErrorContext.BACKUP).contains("可在设置里还原"))
        assertTrue(errorMessage(rollbackUnsaved, ErrorContext.BACKUP).contains("未能另存"))
        assertEquals("文件格式不对", backupContentReason(RuleViolation("BACKUP_NOT_JSON", "")))
        assertEquals("请填写名称，原记录没有改动", errorMessage(RuleViolation("EMPTY_NAME", ""), ErrorContext.TASK_EDIT))
        assertFalse(retryable(RuleViolation("EMPTY_NAME", ""), ErrorContext.TASK_EDIT))
        assertTrue(retryable(RuleViolation("UNKNOWN_CODE", ""), ErrorContext.TASK_EDIT))
        assertTrue(quickUndoFailure(RuleViolation("STALE_RECORD", "")).contains("没有撤销"))

        assertEquals("https://feedback.ibooks.cc/", feedbackUrl(""))
        assertEquals("https://feedback.ibooks.cc/?v=1.1.0", feedbackUrl("1.1.0"))
        assertEquals("https://feedback.ibooks.cc/?v=1.1%20%E6%B5%8B", feedbackUrl("1.1 测"))
        assertEquals(14, FAQ.size)
    }

    @Test
    fun fontPrefsTextScaleLunarMemorialBackupAndSettings() {
        val standard = fontFamilies(FontStyle.STANDARD)
        assertEquals(FONT_KAI, standard.title)
        assertEquals(FONT_SYSTEM, standard.name)
        val settings = Settings(3, OneHandMode.FIXED_RIGHT, ColorMode.SYSTEM, FontStyle.KAI, FontScale.LARGE, true)
        assertEquals("楷体 · 大", fontSummary(settings))
        assertFalse(stackedAt(1.25f))
        assertTrue(stackedAt(1.45f))
        assertEquals(36f, iconSizeAt(24f, 1.8f), 0.001f)

        val lunar = LunarDay(month = 4, day = 8, leap = false, smallMonth = false)
        assertEquals("四月初八", lunarText(lunar))
        val lines = withLunar(listOf("5月24日", "周日"), lunar)
        assertEquals("十斋日 · 释迦牟尼佛圣诞", lines.marks)
        assertEquals(listOf("5月24日", "周日 ·", "四月初八"), lines.segments)

        val memPage = memorialPageModel(
            listOf(
                MemorialDay("释迦牟尼佛圣诞", "2026-05-24", lunar, 0),
                MemorialDay("观世音菩萨成道", "2027-07-22", LunarDay(6, 19, false, false), 424),
            ),
        )
        assertEquals("今日", memPage.featuredLabel)
        assertEquals(1, memPage.sections.size)
        assertEquals("2027年", memPage.sections[0].title)

        // UTC 时间戳按东八区 (+480) 转换到当地日期时间，零 java.util.Date 依赖
        assertEquals("回到 4月15日 20:05 恢复前的数据", beforeRestoreLine("2026-04-15T12:05:00.000Z", offsetMinutes = 480))
        assertEquals("上次导出：4月15日", lastExportLine("2026-04-15T12:05:00.000Z", "2026-05-01", offsetMinutes = 480))
        assertEquals("上次导出：2025年12月31日", lastExportLine("2025-12-31T23:59:00+08:00", "2026-01-01", offsetMinutes = 480))
        val summary = restoreSummary(BackupSummary("2026-04-15T12:05:00.000Z", 5, 1200, 2), offsetMinutes = 480)
        assertEquals("备份日期：2026年4月15日 20:05", summary[0])
        assertEquals("日课 5 项，记录 1,200 条", summary[1])
        assertFalse(backupNoteIsError(EXPORT_DONE_NOTE))
        assertTrue(backupNoteIsError("导出失败"))
        assertTrue(systemRestoreNoticeText(SystemRestoreNoticeKind.SUCCESS, null).contains("可在设置里还原"))

        assertEquals(ColorMode.SYSTEM, nextColorMode(ColorMode.SYSTEM, AppearanceSwitch.DARK, true))
        assertEquals(ColorMode.LIGHT, nextColorMode(ColorMode.SYSTEM, AppearanceSwitch.FOLLOW_SYSTEM, false))
        assertEquals(ColorMode.DARK, nextColorMode(ColorMode.LIGHT, AppearanceSwitch.DARK, true))
        assertEquals("凌晨 3 点", dayStartLabel(3))
        assertEquals("2 项 · 归档 1", taskSummary(2, 1))
    }

    @Test
    fun latestReadAndSheetSessionsGuardConcurrency() = runTest {
        val latest = LatestRead<String>()
        val firstGate = CompletableDeferred<Unit>()
        val secondGate = CompletableDeferred<Unit>()
        val first = async {
            latest.read {
                firstGate.await()
                "old"
            }
        }
        val second = async {
            latest.read {
                secondGate.await()
                "new"
            }
        }
        secondGate.complete(Unit)
        assertEquals("new", second.await())
        firstGate.complete(Unit)
        assertNull(first.await())

        val sessions = SheetSessions()
        val req1 = SheetRequest(1, SheetKind.FREE, "2026-04-15")
        val req2 = SheetRequest(2, SheetKind.NOTE, "2026-04-15")
        val s1 = sessions.open(req1)
        assertEquals(1, s1)
        assertNull(sessions.open(req2))
        assertFalse(sessions.shown)
        var cleaned = false
        val decision = sessions.finishClose(1, alive = true, createSession = 1, origin = req1) { cleaned = true }
        assertTrue(cleaned)
        assertEquals(req2, decision?.open)
        assertNull(decision?.create)
        assertEquals("s-new", reopenAfterCreate(req1, "s-new", alive = true)?.scriptureId)
    }

    @Test
    fun todayViewRecordPanelAndNoteSheetProduceExactModels() {
        val t1 = countTask(id = "t1", actual = 1800L, target = 3000, mode = RecordMode.DIRECT, status = DayStatus.RECORDED)
        val t2 = countTask(
            id = "t2",
            name = "普门品",
            unit = "遍",
            target = 3,
            actual = 3L,
            mode = RecordMode.DIRECT,
            status = DayStatus.REACHED,
            fixed = FixedChapterView("法华经", "品", 25, "观世音菩萨普门品"),
        )
        val view = DayView(
            date = "2026-04-14",
            tasks = listOf(t1, t2),
            freeDays = emptyList(),
            summary = TodaySummary(recorded = 2, total = 2, reached = 1, targeted = 2),
            note = null,
        )
        val header = todayHeader(view, ClockReading(2026, 4, 15, 1, 5))
        assertTrue(header.beforeCutoff)
        assertEquals("周二 · 日界前", header.weekLabel)
        assertEquals("凌晨 1:05 · 仍记为 4月14日", header.hint)
        assertEquals("已记 2 / 2 · 达标 1", header.summaryLine)
        assertEquals(LotusState.PARTIAL, header.lotus)

        val row1 = taskRow(t1)
        assertEquals("1,800", row1.valueText)
        assertEquals("/ 3,000 声", row1.valueSuffix)
        assertEquals(10, row1.circleCount)
        assertTrue(circleGroupBefore(row1.circles!!.segments, 5))
        val row2 = taskRow(t2)
        assertTrue(row2.inlineCircles)
        assertEquals(ValueTone.GOLD, row2.valueTone)
        assertEquals("· 已达标", row2.valueSuffix)

        val sRow = taskRow(seqTask(actual = 3L, target = 2, day = SequenceDayView(3, 2, listOf("方便品", "譬喻品", "信解品"), 1L)))
        assertEquals("第2～4品", sRow.note)
        assertEquals("读完一部", sRow.sequenceFinishedTag)
        assertTrue(sRow.tallCard)

        // RecordPanel 严格解析与 64 位总量
        assertEquals("0 不算记录", parseQuantity("000").error)
        assertEquals("请填写整数", parseQuantity("１２３").error)
        assertEquals("单日最多 1,000,000", parseQuantity("999999999999999999999").error)
        assertEquals(108, parseQuantity(" 108 ").value)
        assertEquals("保存后总计 5,000,000,100 声", afterSaveText(5_000_000_000L, 50L, 150L, "声"))
        val sum = subtaskSum(listOf("500", "600"))
        assertEquals(1100L, sum.total)
        assertNull(sum.error)
        assertEquals("保存后将替换今日分项记录", switchReplaceHint(RecordMode.SUBTASK, EntryMode.DIRECT, "2026-04-15", "2026-04-15"))

        // NoteSheet 按 Unicode 码点计长
        assertEquals(2, noteCharCount("🙏莲"))
        assertFalse(isNoteOverLimit("🙏".repeat(100)))
        assertTrue(isNoteOverLimit("🙏".repeat(101)))
    }

    @Test
    fun freeSheetFlowHandlesNormalSaveAndStaleAutoReload() = runTest {
        var calls = 0
        var stored: FreeDayView? = FreeDayView(RowVersion("fd-1", 1), listOf(FreeItemInput("c1", 2)))
        var doneSaved = false
        val services = object : FreeSheetServices {
            override suspend fun listScriptures() = listOf(
                ScriptureChoiceWithChapters(
                    id = "s1",
                    title = "法华经",
                    segmentUnit = "品",
                    chapters = listOf(ChapterChoice("c1", 1, "序品"), ChapterChoice("c2", 2, "方便品")),
                ),
            )
            override suspend fun scripturesByRecentUse() = listOf("s1")
            override suspend fun getFreeChapterDay(scriptureId: String, date: LocalDate) = stored
            override suspend fun replaceFreeChapterDay(target: FreeDayTarget, items: List<FreeItemInput>) {
                calls++
                if (calls == 1) {
                    stored = FreeDayView(RowVersion("fd-1", 2), listOf(FreeItemInput("c2", 3)))
                    throw RuleViolation("STALE_RECORD", "stale")
                }
                stored = FreeDayView(RowVersion("fd-1", 3), items)
            }
            override suspend fun deleteFreeChapterDay(target: FreeDayTarget) {
                stored = null
            }
        }
        val flow = FreeSheetFlow(
            context = FreeSheetContext("2026-04-15", "2026-04-15", listOf("s1"), "s1", 1),
            services = services,
            onDone = { saved, _ -> doneSaved = saved },
            onChange = {},
        )
        flow.start()
        assertEquals(mapOf("c1" to 2), flow.state.counts)
        flow.step("c1", 1)
        assertEquals("共 3 品次", flow.state.totalText)
        // 首次写入触发 STALE_RECORD 自动补读最新版本
        flow.primary()
        assertFalse(doneSaved)
        assertEquals(FREE_STALE_RECORD, flow.state.failure)
        assertEquals(mapOf("c2" to 3), flow.state.counts)
        // 二次保存成功
        flow.toggle("c1")
        flow.primary()
        assertTrue(doneSaved)
        assertEquals(2, stored?.items?.size)

        val rows = freeSummaryRows(
            FreeDayLine(
                scriptureId = "s1",
                title = "法华经",
                segmentUnit = "品",
                version = RowVersion("fd-1", 3),
                items = listOf(FreeItemLine("c1", 1, "序品", 1), FreeItemLine("c2", 2, "方便品", 3)),
                instances = 4L,
            ),
        )
        assertEquals("第1品 序品 ×1 · 第2品 方便品 ×3", rows.detail)
    }

    @Test
    fun sequenceSheetFlowAndHistoryViewCoverEdgeCases() = runTest {
        val titles = listOf("序品", "方便品", "譬喻品")
        val picker = sequencePicker(SequenceStart(1L, 2), 3, titles, "品")
        assertTrue(picker.spansNextBook)
        assertEquals("第 2 品～第 2 部第 1 品", picker.range)
        assertEquals("读完一部", picker.finished)

        val before = SequentialHistory(Baseline(0L, 0), listOf(SequentialDay("2026-04-10", 1), SequentialDay("2026-04-11", 1)))
        val after = SequentialHistory(Baseline(0L, 0), listOf(SequentialDay("2026-04-10", 2), SequentialDay("2026-04-11", 1)))
        val impact = compareHistory(3, before, after, "2026-04-10")
        val preview = SequencePreview(SequenceEdit("seq-1", "2026-04-10", 2, null), 1, impact)
        var confirmedReaffirmed: Boolean? = null
        var switchedToFree: Pair<LocalDate, String>? = null
        val seqFlow = SequenceSheetFlow(
            context = SequenceSheetContext(seqTask(actual = 1L, chapterCount = 3), "2026-04-10", "2026-04-15", titles, "法华经", 1),
            services = object : SequenceSheetServices {
                override suspend fun previewDay(taskId: String, date: LocalDate, quantity: Int) = preview
                override suspend fun confirmEdit(preview: SequencePreview, reaffirmed: Boolean) {
                    confirmedReaffirmed = reaffirmed
                }
                override suspend fun dayView(date: LocalDate) = error("not needed")
            },
            onDone = { _, _, _ -> },
            onChange = {},
            onSwitchToFree = { d, s -> switchedToFree = d to s },
        )
        seqFlow.start()
        seqFlow.changeQuantity("2")
        seqFlow.save()
        assertEquals(SequenceSheetView.IMPACT, seqFlow.view)
        assertEquals("影响 1 天已有记录", seqFlow.state.impact?.title)
        seqFlow.confirmImpact()
        assertEquals(true, confirmedReaffirmed)

        // 重新构造一份测试 switchToFree
        val seqFlow2 = SequenceSheetFlow(
            context = SequenceSheetContext(seqTask(actual = 1L, chapterCount = 3), "2026-04-10", "2026-04-15", titles, "法华经", 2),
            services = object : SequenceSheetServices {
                override suspend fun previewDay(taskId: String, date: LocalDate, quantity: Int) = preview
                override suspend fun confirmEdit(preview: SequencePreview, reaffirmed: Boolean) = Unit
                override suspend fun dayView(date: LocalDate) = error("not needed")
            },
            onDone = { _, _, _ -> },
            onChange = {},
            onSwitchToFree = { d, s -> switchedToFree = d to s },
        )
        seqFlow2.start()
        seqFlow2.changeQuantity("2")
        seqFlow2.save()
        seqFlow2.switchToFree()
        assertEquals("2026-04-10" to "s-fh", switchedToFree)

        // HistoryView 纯数学月切换与未来日吸附
        assertEquals("2026-02-28", shiftMonth("2026-01-31", 1, "2026-12-31"))
        assertEquals("2024-02-29", shiftMonth("2024-03-31", -1, "2026-12-31"))
        assertEquals("2025-12-31", shiftMonth("2026-01-31", -1, "2026-12-31"))
        assertEquals("2026-04-18", shiftWeek("2026-04-11", 1, "2026-04-15", listOf("2026-04-18", "2026-04-20")))
        assertEquals("2026-04-15", shiftWeek("2026-04-10", 1, "2026-04-15", listOf("2026-04-19")))
        val grid = monthGrid("2026-04-15", "2026-04-15", listOf("2026-04-15"))
        assertEquals("2026年4月", grid.title)
        assertTrue(dateStrip("2026-04-15", "2026-04-15", listOf("2026-04-15")).rows.any { it.selected })
    }

    @Test
    fun backupViewCoversTimezonesBoundariesAndRejections() {
        // 正偏移跨年：2025-12-31T20:00:00Z +480 -> 2026-01-01 04:00
        assertEquals("上次导出：1月1日", lastExportLine("2025-12-31T20:00:00Z", "2026-04-15", offsetMinutes = 480))
        // 负偏移跨年：2026-01-01T01:00:00Z -300 -> 2025-12-31 20:00
        assertEquals("上次导出：2025年12月31日", lastExportLine("2026-01-01T01:00:00Z", "2026-04-15", offsetMinutes = -300))
        assertEquals("回到 2月29日 08:30 恢复前的数据", beforeRestoreLine("2024-02-29T00:30:00.000Z", offsetMinutes = 480))

        assertThrows(IllegalArgumentException::class.java) {
            beforeRestoreLine("2026-99-99T10:00:00+08:00", offsetMinutes = 480)
        }
        assertThrows(IllegalArgumentException::class.java) {
            beforeRestoreLine("2026-04-15T24:00:00Z", offsetMinutes = 480)
        }
        assertThrows(IllegalArgumentException::class.java) {
            beforeRestoreLine("2026-04-15T12:00:00+25:00", offsetMinutes = 480)
        }
        assertThrows(IllegalArgumentException::class.java) {
            beforeRestoreLine("2026-04-15T12:00:00Z", offsetMinutes = 1440)
        }
        assertThrows(IllegalArgumentException::class.java) {
            beforeRestoreLine("0001-01-01T00:00:00Z", offsetMinutes = -60)
        }

        assertEquals("已恢复", restoreResultNote(promoteFailed = false, applyFailed = false, revert = false))
        assertEquals("已还原", restoreResultNote(promoteFailed = false, applyFailed = false, revert = true))
        assertTrue(restoreResultNote(promoteFailed = true, applyFailed = false).contains("恢复前备份尚未整理完成"))
        assertTrue(restoreResultNote(promoteFailed = false, applyFailed = true).contains("部分显示或操作设置暂未生效"))
        assertTrue(restoreResultNote(promoteFailed = true, applyFailed = true).contains("部分显示或操作设置也暂未生效"))
        assertTrue(systemRestoreNoticeText(SystemRestoreNoticeKind.SUCCESS, RuntimeException("promote")).contains("尚未整理完成"))
        assertTrue(systemRestoreNoticeText(SystemRestoreNoticeKind.CONTENT, RuleViolation("BACKUP_DAMAGED", "")).contains("备份校验不一致"))
        assertTrue(systemRestoreNoticeText(SystemRestoreNoticeKind.ROLLBACK, RuleViolation("BACKUP_ROLLBACK_FAILED", "")).contains("恢复中断"))
    }

    @Test
    fun errorsSubtaskSumAndEcmaTrimMatchHarmonySemantics() {
        assertEquals("回向与备注最多 100 字，原内容没有改动", errorMessage(RuleViolation("NOTE_TOO_LONG", ""), ErrorContext.NOTE))
        assertEquals("请填写名称", errorMessage(RuleViolation("EMPTY_NAME", ""), ErrorContext.TASK))
        assertEquals("段名不能为空", errorMessage(RuleViolation("EMPTY_CHAPTER_TITLE", ""), ErrorContext.SCRIPTURE))
        assertEquals("日界时间只能选 0 点到 6 点的整点", errorMessage(RuleViolation("INVALID_DAY_START_HOUR", ""), ErrorContext.SETTINGS))
        assertEquals("没有读取成功，记录没有改动。请重试", errorMessage(RuleViolation("EMPTY_NAME", ""), ErrorContext.LOAD))
        assertEquals("这条记录刚在别处更新过，请重新查看影响", errorMessage(RuleViolation("STALE_PREVIEW", ""), ErrorContext.TASK_EDIT))

        // subtaskSum 对齐鸿蒙：超单日上限的安全整数计入 total，且单日超限报错优先于前序非整数
        val overSum = subtaskSum(listOf("1000001", "500"))
        assertEquals(1_000_501L, overSum.total)
        assertEquals("单日最多 1,000,000", overSum.error)
        val mixedOver = subtaskSum(listOf("1000001", "abc"))
        assertEquals(1_000_001L, mixedOver.total)
        assertEquals("单日最多 1,000,000", mixedOver.error)
        // ECMA 空白（BOM / NBSP）裁切
        assertEquals(108, parseQuantity("\uFEFF108\u00A0").value)
        assertEquals(2, noteCharCount("\uFEFF莲花\u00A0"))
    }

    @Test
    fun latestReadTodayReadAndHistoryReadHandleErrorsAndCancellation() = runTest {
        val latest = LatestRead<String>()
        val gate = CompletableDeferred<Unit>()
        val oldJob = async {
            latest.read {
                gate.await()
                throw IllegalStateException("old failure")
            }
        }
        val freshJob = async { latest.read { "fresh" } }
        assertEquals("fresh", freshJob.await())
        gate.complete(Unit)
        assertNull(oldJob.await())

        var threwLatest = false
        try {
            latest.read { throw IllegalStateException("boom") }
        } catch (e: IllegalStateException) {
            threwLatest = e.message == "boom"
        }
        assertTrue(threwLatest)

        val cancelGate = CompletableDeferred<Unit>()
        var cancelledThrough = false
        val cancelJob = launch {
            try {
                latest.read {
                    cancelGate.await()
                    "never"
                }
            } catch (e: CancellationException) {
                cancelledThrough = true
                throw e
            }
        }
        testScheduler.runCurrent()
        cancelJob.cancelAndJoin()
        assertTrue(cancelledThrough)

        val dayView = DayView("2026-04-15", emptyList(), emptyList(), TodaySummary(0, 0, 0, 0), null)
        val todayRead = TodayRead()
        assertEquals(dayView, todayRead.read {
            object : TodayReadPort {
                override suspend fun today() = "2026-04-15"
                override suspend fun dayView(date: LocalDate) = dayView
            }
        })

        val historyRead = HistoryRead()
        val res = historyRead.read("") {
            object : HistoryReadPort {
                override suspend fun today() = "2026-04-15"
                override suspend fun recordedDates(from: LocalDate, to: LocalDate) = listOf("2026-04-15")
                override suspend fun dayView(date: LocalDate) = dayView.copy(date = date)
            }
        }
        assertEquals("2026-04-15", res?.date)
        assertEquals(listOf("2026-04-15"), res?.recordedDates)
    }

    @Test
    fun freeSheetFlowSecondOrderDeleteFutureAndCancellationPaths() = runTest {
        // 1. STALE_RECORD 后补读失败，retry 只补读不重放写入；以及补读成功后 onChange 同步切经不被 writing 吞掉
        var replaceCalls = 0
        var getCalls = 0
        var failNextRead = false
        var doneCount = 0
        var switchedOnChange = false
        val scriptures = listOf(
            ScriptureChoiceWithChapters("s1", "法华经", "品", listOf(ChapterChoice("c1", 1, "序品"))),
            ScriptureChoiceWithChapters("s2", "心经", "卷", listOf(ChapterChoice("c2", 1, "全卷"))),
        )
        val services = object : FreeSheetServices {
            override suspend fun listScriptures() = scriptures
            override suspend fun scripturesByRecentUse() = listOf("s1")
            override suspend fun getFreeChapterDay(scriptureId: String, date: LocalDate): FreeDayView? {
                getCalls++
                if (failNextRead) {
                    failNextRead = false
                    throw RuntimeException("disk busy")
                }
                return if (scriptureId == "s1") FreeDayView(RowVersion("fd-1", 1), listOf(FreeItemInput("c1", 1))) else null
            }
            override suspend fun replaceFreeChapterDay(target: FreeDayTarget, items: List<FreeItemInput>) {
                replaceCalls++
                throw RuleViolation("STALE_RECORD", "stale")
            }
            override suspend fun deleteFreeChapterDay(target: FreeDayTarget) = Unit
        }
        lateinit var flow: FreeSheetFlow
        flow = FreeSheetFlow(
            context = FreeSheetContext("2026-04-15", "2026-04-15", listOf("s1"), "s1", 1),
            services = services,
            onDone = { _, _ -> doneCount++ },
            onChange = { st ->
                if (st.failure == FREE_STALE_RECORD && !st.busy) {
                    switchedOnChange = true
                }
            },
        )
        flow.start()
        failNextRead = true
        flow.primary()
        assertEquals(1, replaceCalls)
        assertTrue(flow.state.canRetry)
        flow.retry()
        assertEquals(1, replaceCalls)
        assertTrue(getCalls >= 3)
        assertTrue(switchedOnChange)
        // 验证补读后可立刻切换经典（writing 已释放）
        flow.selectScripture("s2")
        assertEquals("s2", flow.state.scriptureId)

        // 2. 删除确认 / 取消 / 确认删除 & 未来无记录拒绝
        val futureFlow = FreeSheetFlow(
            context = FreeSheetContext("2026-04-16", "2026-04-15", listOf("s2"), "s2", 2),
            services = services,
            onDone = { _, _ -> },
            onChange = {},
        )
        futureFlow.start()
        assertEquals(FREE_FUTURE_MISSING, futureFlow.state.failure)
        assertFalse(futureFlow.state.action.enabled)

        var deletedSaved = false
        val delFlow = FreeSheetFlow(
            context = FreeSheetContext("2026-04-15", "2026-04-15", listOf("s1"), "s1", 3),
            services = services,
            onDone = { saved, _ -> deletedSaved = saved },
            onChange = {},
        )
        delFlow.start()
        delFlow.requestDelete()
        assertEquals(FreeSheetView.CONFIRM_DELETE, delFlow.state.view)
        delFlow.cancelDelete()
        assertEquals(FreeSheetView.EDIT, delFlow.state.view)
        delFlow.requestDelete()
        delFlow.confirmDelete()
        assertTrue(deletedSaved)

        // 3. 写操作中途取消，busy/writing 必复位
        val hangGate = CompletableDeferred<Unit>()
        val cancelFlow = FreeSheetFlow(
            context = FreeSheetContext("2026-04-15", "2026-04-15", listOf("s1"), "s1", 4),
            services = object : FreeSheetServices by services {
                override suspend fun replaceFreeChapterDay(target: FreeDayTarget, items: List<FreeItemInput>) {
                    hangGate.await()
                }
            },
            onDone = { _, _ -> },
            onChange = {},
        )
        cancelFlow.start()
        val job = launch { cancelFlow.primary() }
        testScheduler.runCurrent()
        assertTrue(cancelFlow.state.busy)
        job.cancelAndJoin()
        assertFalse(cancelFlow.state.busy)
        cancelFlow.selectScripture("s2")
        assertEquals("s2", cancelFlow.state.scriptureId)
    }

    @Test
    fun sequenceSheetFlowSecondOrderConflictStaleBackAndCancelPaths() = runTest {
        val titles = listOf("序品", "方便品", "譬喻品")
        val before = SequentialHistory(Baseline(0L, 0), listOf(SequentialDay("2026-04-10", 3), SequentialDay("2026-04-11", 1)))
        val afterDelete = SequentialHistory(Baseline(0L, 0), listOf(SequentialDay("2026-04-11", 1)))
        val deletePreview = SequencePreview(SequenceEdit("seq-1", "2026-04-10", 0, null), 1, compareHistory(3, before, afterDelete, "2026-04-10"))
        val noImpactPreview = SequencePreview(SequenceEdit("seq-1", "2026-04-10", 3, null), 1, compareHistory(3, before, before, "2026-04-10"))

        // 1. ANCHOR_CONFLICT 补读失败 -> retryConflict 成功 -> 误调 retry() 不重放写入
        var failDayView = true
        var previewCalls = 0
        val conflictTask = seqTask(
            actual = 3L,
            chapterCount = 3,
            conflicts = listOf(AnchorConflict("2026-04-11", confirmedStart = 2, projectedStart = 1)),
        )
        val conflictFlow = SequenceSheetFlow(
            context = SequenceSheetContext(conflictTask, "2026-04-10", "2026-04-15", titles, "法华经", 1),
            services = object : SequenceSheetServices {
                override suspend fun previewDay(taskId: String, date: LocalDate, quantity: Int): SequencePreview {
                    previewCalls++
                    throw RuleViolation("ANCHOR_CONFLICT", "conflict")
                }
                override suspend fun confirmEdit(preview: SequencePreview, reaffirmed: Boolean) = Unit
                override suspend fun dayView(date: LocalDate): DayView {
                    if (failDayView) {
                        failDayView = false
                        throw RuntimeException("read error")
                    }
                    return DayView(date, listOf(conflictTask), emptyList(), TodaySummary(1, 1, 1, 1), null)
                }
            },
            onDone = { _, _, _ -> },
            onChange = {},
            onSwitchToFree = { _, _ -> },
        )
        conflictFlow.start()
        assertEquals(SequenceSheetView.CONFLICT, conflictFlow.view)
        assertEquals(CONFLICT_READ_FAILURE, conflictFlow.failure)
        assertFalse(conflictFlow.canRetry)
        // 冲突态调用 retry() 必须被拦截，不重放 preview
        conflictFlow.retry()
        assertEquals(1, previewCalls)
        conflictFlow.retryConflict()
        assertEquals(1, conflictFlow.conflicts.size)
        assertNull(conflictFlow.failure)

        // 2. STALE_PREVIEW -> refresh 回 EDIT，删除仅部数变化走 IMPACT 且 reaffirmed=false，close() 幂等
        var confirmCalls = 0
        var lastReaffirmed: Boolean? = null
        var closeCallbacks = 0
        val staleFlow = SequenceSheetFlow(
            context = SequenceSheetContext(seqTask(actual = 3L, chapterCount = 3), "2026-04-10", "2026-04-15", titles, "法华经", 2),
            services = object : SequenceSheetServices {
                override suspend fun previewDay(taskId: String, date: LocalDate, quantity: Int) =
                    if (quantity == 0) deletePreview else noImpactPreview
                override suspend fun confirmEdit(preview: SequencePreview, reaffirmed: Boolean) {
                    confirmCalls++
                    lastReaffirmed = reaffirmed
                    if (confirmCalls == 1) throw RuleViolation("STALE_PREVIEW", "stale")
                }
                override suspend fun dayView(date: LocalDate) = error("unused")
            },
            onDone = { saved, _, _ -> if (!saved) closeCallbacks++ },
            onChange = {},
            onSwitchToFree = { _, _ -> },
        )
        staleFlow.start()
        staleFlow.save()
        assertEquals(SequenceSheetView.STALE, staleFlow.view)
        staleFlow.refresh()
        assertEquals(SequenceSheetView.EDIT, staleFlow.view)
        staleFlow.requestDelete()
        staleFlow.remove()
        assertEquals(SequenceSheetView.IMPACT, staleFlow.view)
        assertFalse(staleFlow.state.impact!!.needsReaffirmation)
        staleFlow.confirmImpact()
        assertEquals(false, lastReaffirmed)
        staleFlow.close()
        staleFlow.close()
        assertEquals(1, closeCallbacks)

        // 3. 未取到 startPoint 前 requestDelete 再 back 触发补读 + 协程取消复位 busy
        val slowGate = CompletableDeferred<Unit>()
        var previewEntered = 0
        val cancelSeqFlow = SequenceSheetFlow(
            context = SequenceSheetContext(seqTask(actual = 3L, chapterCount = 3), "2026-04-10", "2026-04-15", titles, "法华经", 3),
            services = object : SequenceSheetServices {
                override suspend fun previewDay(taskId: String, date: LocalDate, quantity: Int): SequencePreview {
                    previewEntered++
                    if (previewEntered == 1) slowGate.await()
                    return noImpactPreview
                }
                override suspend fun confirmEdit(preview: SequencePreview, reaffirmed: Boolean) = slowGate.await()
                override suspend fun dayView(date: LocalDate) = error("unused")
            },
            onDone = { _, _, _ -> },
            onChange = {},
            onSwitchToFree = { _, _ -> },
        )
        val initJob = launch { cancelSeqFlow.start() }
        testScheduler.runCurrent()
        cancelSeqFlow.requestDelete()
        assertEquals(SequenceSheetView.CONFIRM_DELETE, cancelSeqFlow.view)
        initJob.cancelAndJoin()
        cancelSeqFlow.back()
        assertEquals(SequenceSheetView.EDIT, cancelSeqFlow.view)
        assertNotNull(cancelSeqFlow.state.picker)
        val saveJob = launch { cancelSeqFlow.save() }
        testScheduler.runCurrent()
        assertTrue(cancelSeqFlow.busy)
        saveJob.cancelAndJoin()
        assertFalse(cancelSeqFlow.busy)
    }

    @Test
    fun historyViewBoundariesAndDayGroupsWorkCorrectly() {
        // 极限月末 9999-12 不崩，越界年月 shiftMonth 明确报错
        val maxGrid = monthGrid("9999-12-15", "9999-12-15", listOf("9999-12-31"))
        assertEquals("9999年12月", maxGrid.title)
        assertEquals("31", maxGrid.weeks.flatten().filterNotNull().last().day)
        assertThrows(IllegalArgumentException::class.java) { shiftMonth("0001-01-15", -1, "2026-04-15") }
        assertThrows(IllegalArgumentException::class.java) { shiftMonth("9999-12-15", 1, "2026-04-15") }

        val recordedTasks = (1..6).map { i ->
            countTask(
                id = "r$i",
                name = if (i == 1) "观世音菩萨普门品经文" else "佛号$i",
                actual = if (i == 1) 10_000L else 3000L,
                target = 3000,
                mode = RecordMode.DIRECT,
                status = DayStatus.REACHED,
                archived = i == 6,
            )
        }
        val unrecorded = countTask(id = "u1", name = "心经", actual = null, target = 3)
        val paused = countTask(id = "p1", name = "早课", actual = null, target = 1, planned = false, offPlanReason = OffPlanReason.PAUSED)
        val view = DayView(
            date = "2026-04-15",
            tasks = recordedTasks + unrecorded + paused,
            freeDays = emptyList(),
            summary = TodaySummary(recorded = 6, total = 7, reached = 6, targeted = 7),
            note = null,
        )
        val groups = historyDayGroups(view, "2026-04-15")
        assertEquals(6, groups.recordedCount)
        assertTrue(groups.collapsible)
        assertEquals(2, groups.hiddenCount)
        assertEquals(4, visibleRecordedRows(groups.recorded, expanded = false).size)
        assertEquals(6, visibleRecordedRows(groups.recorded, expanded = true).size)
        assertTrue(groups.recorded[0].dropReachedTag)
        assertEquals("已归档", groups.recorded[5].archivedTag)
        assertEquals(1, groups.unrecorded.size)
        assertEquals("已暂停 · 1 项", groups.offPlanTitle)

        // 未来日期只保留已有记录
        val futureView = view.copy(date = "2026-04-16")
        assertEquals(6, historyTasks(futureView, "2026-04-15").size)
    }
}
