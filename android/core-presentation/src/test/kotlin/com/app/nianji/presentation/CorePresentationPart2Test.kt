package com.app.nianji.presentation

import com.app.nianji.application.ChapterRecord
import com.app.nianji.application.ChapterSources
import com.app.nianji.application.FixedChapterStats
import com.app.nianji.application.GoalStart
import com.app.nianji.application.ScriptureRecord
import com.app.nianji.application.ScriptureStats
import com.app.nianji.application.ScriptureView
import com.app.nianji.application.SequenceStats
import com.app.nianji.application.StatsView
import com.app.nianji.application.TaskRecord
import com.app.nianji.application.TaskStats
import com.app.nianji.application.TaskUse
import com.app.nianji.application.TaskView
import com.app.nianji.domain.Baseline
import com.app.nianji.domain.BookCompletion
import com.app.nianji.domain.EVERY_DAY_SCHEDULE
import com.app.nianji.domain.GoalVersion
import com.app.nianji.domain.PauseSpan
import com.app.nianji.domain.RangeFreeItem
import com.app.nianji.domain.RangeTaskItem
import com.app.nianji.domain.ReplacedGoal
import com.app.nianji.domain.ScheduleKind
import com.app.nianji.domain.ScheduleSpec
import com.app.nianji.domain.ScheduleVersion
import com.app.nianji.domain.TaskDefinition
import com.app.nianji.domain.TaskKind
import com.app.nianji.domain.TaskWindow
import com.app.nianji.domain.YearAmount
import com.app.nianji.domain.daysBetween
import com.app.nianji.domain.daysInCivilMonth
import com.app.nianji.domain.isoWeekday
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class CorePresentationPart2Test {
    @Test
    fun lotusAndPondAndDetailHeroGeometryStayBoundedAndDeterministic() {
        assertEquals(5, PETALS.size)
        assertEquals(5, LOTUS_PETAL_BEZIERS.size)
        assertEquals(0f, lotusSeamPx(empty = true, index = LOTUS_CENTER, pathScale = 1f), 0.001f)
        assertEquals(LOTUS_CENTER_SEAM, lotusSeamPx(empty = false, index = LOTUS_CENTER, pathScale = 1f), 0.001f)
        assertEquals(1.8f, lotusEmptyStrokePx(pathScale = 0.5f, maxStrokePx = 1.8f), 0.001f)
        assertTrue(scalePathCommands("M10 20", 0.5).startsWith("M5.00 10.00"))

        val singleScene = buildPondScene(
            active = listOf(PondFlowerInput("t1", stage = 3, subProgress = 0.5, totalGrowth = 0.5)),
            archivedStages = listOf(5),
            viewportWidthDp = 360.0,
            scrollableAllowed = true,
        )
        assertFalse(singleScene.scrollable)
        assertEquals(1, singleScene.midFlowers.size + singleScene.frontFlowers.size)
        assertEquals(1, singleScene.farLotuses.size)
        assertEquals(singleScene.backLeaves.size, singleScene.backLeafStems.size)
        assertEquals(singleScene.frontLeaves.size, singleScene.frontLeafStems.size)

        val eightScene = buildPondScene(
            active = (1..8).map { i -> PondFlowerInput("t$i", stage = ((i - 1) % 6) + 1) },
            archivedStages = listOf(4, 6, 3, 2),
            viewportWidthDp = 360.0,
            scrollableAllowed = true,
            pondHeightDp = 272.0,
        )
        assertTrue(eightScene.scrollable)
        assertTrue(eightScene.sceneWidthDp >= 944.0)
        assertEquals(8, eightScene.midFlowers.size + eightScene.frontFlowers.size)
        assertEquals(3, eightScene.farLotuses.size)
        assertEquals(eightScene.backLeaves.size, eightScene.backLeafStems.size)
        assertEquals(eightScene.frontLeaves.size, eightScene.frontLeafStems.size)

        // 详情单莲 FNV-1a 变体确定且 4 款均有合法叶片和花茎绑定
        val d1 = buildDetailHeroScene(stage = 4, seed = "task-alpha", subProgress = 0.6, totalGrowth = 0.7)
        val d2 = buildDetailHeroScene(stage = 4, seed = "task-alpha", subProgress = 0.6, totalGrowth = 0.7)
        assertEquals(d1, d2)
        assertEquals(d1.backLeaves.size, d1.leafStems.size)
        assertEquals(d1.frontLeaves.size, d1.frontLeafStems.size)
        assertTrue(d1.flowerStem.yt < d1.flower.baseY)
    }

    @Test
    fun statsSectionsDetailsListRowsAndReviewViewAlignWithDomain() {
        val countStats = TaskStats(
            taskId = "t-count",
            name = "阿弥陀佛",
            kind = TaskKind.COUNT,
            unit = "声",
            archived = false,
            archivedFrom = null,
            scriptureId = null,
            baseline = 10_000L,
            total = 25_000L,
            longGoal = 100_000L,
            sequence = null,
            fixedChapter = null,
            recordedDays = 30,
            recordedDaysThisYear = 30,
            startAmount = 10_000L,
            yearAmounts = listOf(YearAmount(2025, 5_000L), YearAmount(2026, 10_000L)),
            monthAmount = 3_000L,
            replacedGoals = listOf(ReplacedGoal(goal = 20_000L, totalOnReplacedDay = 20_000L)),
        )
        val seqStats = TaskStats(
            taskId = "t-seq",
            name = "法华经",
            kind = TaskKind.SEQUENTIAL,
            unit = "品",
            archived = false,
            archivedFrom = null,
            scriptureId = "s-fh",
            baseline = 1L,
            total = 3L,
            longGoal = 10L,
            sequence = SequenceStats(
                chapterCount = 28,
                newBooks = 2L,
                progressChapters = 5,
                nextChapter = 6,
                nextChapterTitle = "授记品",
                completions = listOf(BookCompletion(2L, "2026-03-01"), BookCompletion(3L, "2026-04-01")),
            ),
            fixedChapter = null,
            recordedDays = 20,
            recordedDaysThisYear = 20,
            startAmount = 1L,
            yearAmounts = emptyList(),
            monthAmount = 0L,
            replacedGoals = emptyList(),
        )
        val archivedStats = TaskStats(
            taskId = "t-arch",
            name = "旧课",
            kind = TaskKind.COUNT,
            unit = "遍",
            archived = true,
            archivedFrom = "2026-02-01",
            scriptureId = null,
            baseline = 0L,
            total = 100L,
            longGoal = null,
            sequence = null,
            fixedChapter = FixedChapterStats("心经", 1, "卷"),
            recordedDays = 10,
            recordedDaysThisYear = 10,
            startAmount = 0L,
            yearAmounts = emptyList(),
            monthAmount = 0L,
            replacedGoals = emptyList(),
        )
        val scripture = ScriptureStats(
            scriptureId = "s-fh",
            title = "法华经",
            segmentUnit = "品",
            freeInstances = 2L,
            chapters = listOf(ChapterSources(1, "序品", 3L, 0L, 2L, 5L)),
        )
        val page = statsPage(StatsView(2026, recordedDays = 40, reachedDays = 35, tasks = listOf(countStats, seqStats, archivedStats), scriptures = listOf(scripture)))
        assertFalse(page.empty)
        assertEquals(1, page.goldCount)
        assertEquals("已圆满 1 项", page.goldSummaryText)
        assertEquals("2 项在修 · 1 项已归档", page.pondSummaryText)
        // t-count 曾达成旧目标 20,000，新目标 100,000 尚未达成 -> 淡金曾圆满
        assertEquals("曾圆满", sectionGoldTag(page.sections[0]))
        assertEquals(listOf(2026, 2025), page.sections[0].goal!!.yearRows.map { it.year })
        assertNotNull(statsTaskDetail(page, "t-seq")?.chapters)
        assertNotNull(statsTableDetail(page, "s-fh"))
        val listRows = statsListRows(page)
        assertEquals(3, listRows.size)
        assertEquals(StatsListRowKind.ARCHIVED, listRows.last().kind)

        // ReviewView 月/年/闰年/跨年与报数纯文本
        assertEquals(DateRange("2024-02-01", "2024-02-29"), periodRange(ReviewTab.MONTH, 2024, 2, "2026-04-15"))
        assertEquals(DateRange("2026-04-01", "2026-04-15"), periodRange(ReviewTab.MONTH, 2026, 5, "2026-04-15"))
        assertEquals(YearMonth(2025, 12), shiftReviewMonth(2026, 1, -1, "2026-04-15"))
        assertEquals("4月1日～15日", reportDatePrefix("2026-04-01", "2026-04-15"))
        val report = formatReportText(
            "2026-04-01",
            "2026-04-15",
            listOf(
                RangeTaskItem("t1", "佛号", TaskKind.COUNT, "声", false, 30_000L, 10, 0L, 0L),
                RangeTaskItem("t2", "法华经", TaskKind.SEQUENTIAL, "品", false, 15L, 5, 0L, 15L),
            ),
            listOf(RangeFreeItem("s1", "地藏经", "品", 3L)),
        )
        assertEquals("4月1日～15日：佛号 30,000 声，法华经 15 品，地藏经自由选品 3 品次", report)
    }

    @Test
    fun scheduleScriptureTaskFormsAndManageWorkEndToEnd() {
        assertEquals("每周一、三、五", scheduleSummary(ScheduleSpec(ScheduleKind.WEEKLY, weekdays = listOf(5, 1, 3))))
        assertEquals("农历 · 初一、十五等 4 天", scheduleSummary(ScheduleSpec(ScheduleKind.LUNAR_CUSTOM, lunarDays = listOf(1, 15, 23, 30))))
        assertEquals("今天起暂停 3 天，4月18日自动恢复。", pausePreviewSentence("2026-04-15", true, "2026-04-18", "2026-04-15"))
        assertEquals(PauseActionMode.PAUSED_AUTO, pauseActionRow(PauseSpan("2026-04-14", "2026-04-17"), "2026-04-15").mode)

        // ScriptureForm 缩容记忆与恢复
        val d0 = ChapterDraft(listOf("序品", "方便品", "譬喻品"), listOf(true, true, true))
        val d1 = resizeTitles(d0, 2, "品")
        assertEquals(listOf("序品", "方便品"), d1.titles)
        val d2 = resizeTitles(d1, 3, "品")
        assertEquals(listOf("序品", "方便品", "譬喻品"), d2.titles)
        assertEquals(ScriptureField.COUNT, buildScriptureSpec("心经", "品", "5", listOf("一", "二")).error?.field)
        val blocked = scriptureDeleteBlocked(
            listOf(TaskUse("法华经", TaskWindow(TaskKind.SEQUENTIAL, "2026-01-01", "2026-02-01"))),
            "2026-04-15",
        )
        assertEquals("被「法华经」（已归档）引用，删除那项日课后才能删除这部经典", blocked)

        // TaskForm 大数字换算与子项合计
        assertEquals("10 万声", largeNumberHint("100000", "声"))
        assertEquals("1.25 亿声", largeNumberHint("125000000", "声"))
        assertEquals("子项合计 450，还差 50", subtaskSumHint("500", listOf(SubtaskRow(null, "早课", "450"))))
        assertEquals("49 遍 · 7 圈，每圈 7 遍", targetHint("49", "遍", emptyList()))

        // TaskEditForm 单位确认门与顺序基线分离确认
        val record = TaskRecord(
            id = "t1",
            definition = TaskDefinition(TaskKind.COUNT, "佛号", "声", null, null, 0L, 0L, 0, null),
            activeFrom = "2026-01-01",
            archivedFrom = null,
            sortOrder = 0,
        )
        val view = TaskView(
            task = record,
            goals = listOf(GoalVersion("2026-01-01", 1000, emptyList())),
            schedules = listOf(ScheduleVersion("2026-01-01", EVERY_DAY_SCHEDULE)),
            currentSchedule = EVERY_DAY_SCHEDULE,
            pendingSchedule = null,
            activePause = null,
            recordCount = 5,
            lastRecordDate = "2026-04-14",
        )
        val init = editInitial(view, null)
        val changedUnit = init.count!!.copy(unit = "遍")
        val needConfirm = buildTaskEdit(EditDraft(init, changedUnit, null, GoalStart.TOMORROW, unitConfirmed = false), "2026-04-15")
        assertNotNull(needConfirm.unitConfirmLine)
        assertNull(needConfirm.edit)
        val confirmed = buildTaskEdit(EditDraft(init, changedUnit, null, GoalStart.TOMORROW, unitConfirmed = true), "2026-04-15")
        assertNotNull(confirmed.edit)

        // TaskManage 排序保留归档与不可见槽位
        val t2 = record.copy(id = "t2", sortOrder = 1)
        val t3 = record.copy(id = "t3", archivedFrom = "2026-03-01", sortOrder = 2)
        assertEquals(listOf("t2", "t1", "t3"), todayReorder(listOf(record, t2, t3), listOf("t2", "t1"), "2026-04-15"))
        assertEquals(listOf("b", "a", "c"), moveItem(listOf("a", "b", "c"), 1, 0))

        // 顺序基线编辑仅刷新已保存基线
        val seqRec = TaskRecord(
            id = "ts",
            definition = TaskDefinition(TaskKind.SEQUENTIAL, "法华经", null, "s1", null, 0L, 1L, 2, null),
            activeFrom = "2026-01-01",
            archivedFrom = null,
            sortOrder = 0,
        )
        val seqView = view.copy(task = seqRec)
        val sView = ScriptureView(ScriptureRecord("s1", "法华经", "品", 1, listOf(ChapterRecord("c1", 1, "序"), ChapterRecord("c2", 2, "方"), ChapterRecord("c3", 3, "譬"))), locked = true)
        val seqInit = editInitial(seqView, sView)
        val seqDraft = EditDraft(seqInit, null, seqInit.sequence!!.copy(name = "改名未存", baselineBooks = "2"), GoalStart.TOMORROW, false)
        assertTrue(baselineChanged(seqDraft))
        val afterBase = afterBaselineSaved(seqDraft, Baseline(2L, 2))
        assertFalse(baselineChanged(afterBase))
        assertEquals("改名未存", afterBase.sequence!!.name)
        assertEquals("法华经", afterBase.initial.sequence!!.name)
    }

    @Test
    fun lotusPureFormatPondAllCountsHeroVariantsAndReviewDateBoundaries() {
        // 消除 -0.00 边界且零 Locale 依赖
        assertEquals("M0.00 0.00", scalePathCommands("M-0 0", 0.0))
        assertEquals("M-1.25 2.50", scalePathCommands("M-2.5 5", 0.5))

        // PondLayout 覆盖 0..8 朵与叶片-茎 1:1 绑定
        var prevWidth = 0.0
        for (count in 0..8) {
            val active = (1..count).map { i -> PondFlowerInput("t$i", stage = ((i - 1) % 6) + 1, subProgress = 0.4, totalGrowth = 0.3) }
            val scene = buildPondScene(active, listOf(2, 4), viewportWidthDp = 360.0, scrollableAllowed = true, pondHeightDp = 272.0)
            assertEquals(count, scene.midFlowers.size + scene.frontFlowers.size)
            assertEquals(scene.backLeaves.size, scene.backLeafStems.size)
            assertEquals(scene.frontLeaves.size, scene.frontLeafStems.size)
            assertTrue(scene.sceneWidthDp >= prevWidth)
            prevWidth = scene.sceneWidthDp
        }

        // DetailHeroScene 4 个变体（含中文 seed）以及 totalGrowth = 0.0 时茎顶仍精确绑定叶心
        val seenVariants = HashSet<Int>()
        for (seed in listOf("", "a", "b", "c", "d", "法华经", "阿弥陀佛", "地藏经", "普门品", "心经")) {
            val hero = buildDetailHeroScene(stage = 2, seed = seed, subProgress = 0.0, totalGrowth = 0.0)
            seenVariants.add(hero.variant)
            for (st in hero.leafStems) {
                val owner = hero.backLeaves.first { "stem-${it.key}" == st.key }
                assertEquals(owner.cx, st.xt, 1e-9)
                assertEquals(owner.cy + 0.012, st.yt, 1e-9)
            }
            for (st in hero.frontLeafStems) {
                val owner = hero.frontLeaves.first { "stem-${it.key}" == st.key }
                assertEquals(owner.cx, st.xt, 1e-9)
                assertEquals(owner.cy + 0.012, st.yt, 1e-9)
            }
        }
        assertEquals(setOf(0, 1, 2, 3), seenVariants)

        // ReviewView 与 LocalDate 新增公开函数边界
        assertEquals(YearMonth(1, 1), shiftReviewMonth(1, 1, -1, "2026-04-15"))
        assertEquals(1, shiftReviewYear(1, -10, "2026-04-15"))
        assertThrows(IllegalArgumentException::class.java) { periodRange(ReviewTab.MONTH, 2026, 0, "2026-04-15") }
        assertThrows(IllegalArgumentException::class.java) { periodRange(ReviewTab.MONTH, 2026, 13, "2026-04-15") }
        assertThrows(IllegalArgumentException::class.java) { periodRange(ReviewTab.YEAR, 0, 1, "2026-04-15") }

        assertEquals(4, isoWeekday("1970-01-01"))
        assertEquals(7, isoWeekday("2026-04-19"))
        assertEquals(366L, daysBetween("2024-01-01", "2025-01-01"))
        assertEquals(29, daysInCivilMonth(2024, 2))
        assertEquals(28, daysInCivilMonth(2100, 2))
        assertEquals(0, daysInCivilMonth(2026, 13))
    }
}
