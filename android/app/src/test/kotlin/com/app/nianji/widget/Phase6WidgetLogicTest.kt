package com.app.nianji.widget

import com.app.nianji.application.ColorMode
import com.app.nianji.application.DayTask
import com.app.nianji.application.DayView
import com.app.nianji.application.RecordMode
import com.app.nianji.application.RecordTarget
import com.app.nianji.application.RowVersion
import com.app.nianji.domain.DayStatus
import com.app.nianji.domain.EVERY_DAY_SCHEDULE
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.RuleViolation
import com.app.nianji.domain.TaskKind
import com.app.nianji.domain.TodaySummary
import com.app.nianji.presentation.WidgetCard
import com.app.nianji.presentation.WidgetSnapshot
import com.app.nianji.presentation.widgetCard
import com.app.nianji.ui.navigation.MainTab
import com.app.nianji.ui.navigation.NianjiNavigator
import com.app.nianji.ui.navigation.NianjiRoute
import com.app.nianji.ui.navigation.ScripturePickMode
import com.app.nianji.ui.navigation.ScripturePickResult
import com.app.nianji.ui.theme.DarkNianjiColors
import com.app.nianji.ui.theme.LightNianjiColors
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private class RecordingWidgetHost(
    var widgetsPresent: Boolean = true,
) : WidgetHostPort {
    val pushedCards = mutableListOf<WidgetCard>()
    var rolloverSchedules = 0
    var rolloverCancels = 0

    override fun hasAnyWidgets(): Boolean = widgetsPresent

    override fun pushCard(card: WidgetCard, colorMode: ColorMode) {
        pushedCards.add(card)
    }

    override fun scheduleRollover(refreshMinutes: Int, nowMs: Long) {
        rolloverSchedules += 1
    }

    override fun cancelRollover() {
        rolloverCancels += 1
    }
}

private class FakeWidgetServices(
    private val onWrite: () -> Unit,
) : WidgetActionServices {
    var currentDate: LocalDate = "2026-12-15"
    var nowMs: Long = 100_000L
    var recordCount = 0
    var deleteCount = 0
    var rejectNextDeleteAsStale = false

    private val recorded = LinkedHashMap<String, Pair<Long, RowVersion>>()
    private val defs = listOf(
        Triple("t1", "念佛", 1000),
        Triple("t2", "读经", 21),
    )

    override suspend fun today(): LocalDate = currentDate

    override suspend fun dayView(date: LocalDate): DayView {
        val tasks = defs.map { (id, name, target) ->
            val rec = recorded[id]
            DayTask(
                taskId = id,
                name = name,
                kind = TaskKind.COUNT,
                unit = "声",
                archived = false,
                planned = true,
                offPlanReason = null,
                schedule = EVERY_DAY_SCHEDULE,
                pause = null,
                target = target,
                subtasks = emptyList(),
                mode = if (rec == null) null else RecordMode.DIRECT,
                actual = rec?.first,
                status = if (rec == null) DayStatus.NOT_RECORDED else DayStatus.REACHED,
                version = rec?.second,
                scriptureId = null,
                fixedChapter = null,
                sequence = null,
            )
        }
        val done = recorded.size
        return DayView(
            date = date,
            tasks = tasks,
            freeDays = emptyList(),
            summary = TodaySummary(recorded = done, total = defs.size, reached = done, targeted = defs.size),
            note = null,
        )
    }

    override suspend fun recordTarget(task: DayTask, date: LocalDate): RowVersion {
        recordCount += 1
        val version = RowVersion(id = "rec-${task.taskId}", revision = recordCount)
        recorded[task.taskId] = requireNotNull(task.target).toLong() to version
        // 模拟 SerialDatabase 事务提交后同步触发 addWriteListener -> schedulePush()。
        onWrite()
        return version
    }

    override suspend fun deleteDailyRecord(target: RecordTarget) {
        if (rejectNextDeleteAsStale) {
            rejectNextDeleteAsStale = false
            throw RuleViolation("STALE_RECORD", "stale")
        }
        val cur = recorded[target.taskId]
        if (cur != null && cur.second == target.expected) {
            recorded.remove(target.taskId)
            deleteCount += 1
            onWrite()
        }
    }

    override suspend fun loadSnapshot(): WidgetSnapshot = WidgetSnapshot(
        card = widgetCard(dayView(currentDate)),
        colorMode = ColorMode.LIGHT,
        refreshMinutes = 60,
    )

    override fun epochMs(): Long = nowMs
}

class Phase6WidgetLogicTest {
    @Test
    fun widgetColorSchemeAndRequestCodesStayCanonicalAndCollisionFree() {
        assertEquals(LightNianjiColors, widgetColorScheme(dark = false))
        assertEquals(DarkNianjiColors, widgetColorScheme(dark = true))

        val codes = (1..4).flatMap { widgetId -> (0..7).map { slot -> widgetRequestCode(widgetId, slot) } }
        assertEquals(codes.size, codes.toSet().size)
    }

    @Test
    fun navigatorPopAllClearsStackAndAllPendingDeliveries() {
        val nav = NianjiNavigator()
        nav.selectTab(MainTab.STATS)
        val entryId = nav.push(NianjiRoute.Settings)
        nav.push(NianjiRoute.ScripturePick(mode = ScripturePickMode.MANAGE, callerEntryId = entryId))
        nav.deliverScripturePick(
            targetEntryId = entryId,
            result = ScripturePickResult(
                scriptureId = "sc-1",
                title = "心经",
                segmentUnit = "卷",
                chapterCount = 1,
            ),
        )
        nav.deliverScriptureCreated(targetEntryId = entryId, scriptureId = "sc-2")
        nav.requestFreeReopen(date = "2026-12-15", scriptureId = "sc-3", targetTab = MainTab.TODAY)

        nav.popAll()
        nav.selectTab(MainTab.TODAY)

        assertTrue(nav.backStack.isEmpty())
        assertNull(nav.currentRoute)
        assertNull(nav.pendingScripturePick)
        assertNull(nav.pendingScriptureCreated)
        assertNull(nav.pendingFreeReopen)
        assertEquals(MainTab.TODAY, nav.selectedTab)
    }

    @Test
    fun recordActionUndoSurvivesWriteDebounceAndStartupPushIfIdle() = runBlocking {
        val host = RecordingWidgetHost()
        lateinit var coordinator: NianjiWidgetCoordinator
        val services = FakeWidgetServices(onWrite = { coordinator.schedulePush() })
        coordinator = NianjiWidgetCoordinator(
            host = host,
            isPrivacyAccepted = { true },
            readyServicesProvider = { services },
            debounceDelayMs = 40L,
            undoHoldMs = 160L,
            dispatcher = Dispatchers.Default,
        )

        coordinator.handleRecordAction(taskId = "t1", cardDate = "2026-12-15")
        assertEquals(1, services.recordCount)
        assertEquals("t1", host.pushedCards.last().undo?.taskId)
        assertEquals("t2", host.pushedCards.last().next?.taskId)

        // 模拟冷启兜底 pushIfIdle() 与 1 秒写防抖窗口过去后：撤销条仍须保持可见（根治 P0-1 & P0-2）。
        coordinator.pushIfIdle()
        delay(80L)
        assertEquals("t1", host.pushedCards.last().undo?.taskId)

        // 手抖快速双击同一项：不重复写库、不抹掉刚生成的撤销条。
        coordinator.handleRecordAction(taskId = "t1", cardDate = "2026-12-15")
        assertEquals(1, services.recordCount)
        assertEquals("t1", host.pushedCards.last().undo?.taskId)

        // 等撤销计时到期后自动收起并推常规态。
        delay(150L)
        assertNull(host.pushedCards.last().undo)
        assertEquals("t2", host.pushedCards.last().next?.taskId)
    }

    @Test
    fun consecutiveRecordsKeepLatestUndoAndUndoRespectsStaleAndTimeout() = runBlocking {
        val host = RecordingWidgetHost()
        lateinit var coordinator: NianjiWidgetCoordinator
        val services = FakeWidgetServices(onWrite = { coordinator.schedulePush() })
        coordinator = NianjiWidgetCoordinator(
            host = host,
            isPrivacyAccepted = { true },
            readyServicesProvider = { services },
            debounceDelayMs = 30L,
            undoHoldMs = 260L,
            dispatcher = Dispatchers.Default,
        )

        // 先记 t1，120ms 后再记 t2：t1 的旧撤销定时器绝不能在 260ms 时误清 t2 的撤销条。
        coordinator.handleRecordAction("t1", "2026-12-15")
        delay(120L)
        coordinator.handleRecordAction("t2", "2026-12-15")
        assertEquals("t2", host.pushedCards.last().undo?.taskId)

        delay(180L)
        assertEquals("t2", host.pushedCards.last().undo?.taskId)

        // 撤销 t2 成功，卡片自动回退到 t2 待办并清除撤销条；二次重复撤销幂等不删库。
        coordinator.handleUndoAction("t2", "2026-12-15")
        assertEquals(1, services.deleteCount)
        assertNull(host.pushedCards.last().undo)
        assertEquals("t2", host.pushedCards.last().next?.taskId)

        coordinator.handleUndoAction("t2", "2026-12-15")
        assertEquals(1, services.deleteCount)

        // 再记 t2 后若数据库返回 STALE_RECORD，安全拒删并推常规态。
        coordinator.handleRecordAction("t2", "2026-12-15")
        services.rejectNextDeleteAsStale = true
        coordinator.handleUndoAction("t2", "2026-12-15")
        assertEquals(1, services.deleteCount)
        assertNull(host.pushedCards.last().undo)
    }

    @Test
    fun privacyGateBlocksServiceAccessAndAllWidgetsRemovedCancelsRollover() = runBlocking {
        val host = RecordingWidgetHost(widgetsPresent = true)
        var serviceRequested = 0
        var accepted = false
        val coordinator = NianjiWidgetCoordinator(
            host = host,
            isPrivacyAccepted = { accepted },
            readyServicesProvider = {
                serviceRequested += 1
                null
            },
            debounceDelayMs = 20L,
            undoHoldMs = 80L,
            dispatcher = Dispatchers.Default,
        )

        coordinator.pushNow()
        coordinator.handleRecordAction("t1", "2026-12-15")
        coordinator.handleUndoAction("t1", "2026-12-15")

        assertEquals(0, serviceRequested)
        assertTrue(host.pushedCards.isNotEmpty())
        assertTrue(host.pushedCards.all { it.unavailable && it.emptyText == "打开念迹" })

        // 仍有小组件在桌面时 onAllWidgetsRemoved 不误删闹钟；全部移走后才取消闹钟。
        val cancelsBefore = host.rolloverCancels
        coordinator.onAllWidgetsRemoved()
        assertEquals(cancelsBefore, host.rolloverCancels)

        host.widgetsPresent = false
        coordinator.onAllWidgetsRemoved()
        assertEquals(cancelsBefore + 1, host.rolloverCancels)
        assertNotNull(host.pushedCards.last())
        assertFalse(host.widgetsPresent)
    }
}
