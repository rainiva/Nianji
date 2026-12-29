package com.app.nianji.ui

import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.app.nianji.application.FreeDayTarget
import com.app.nianji.application.FreeItemInput
import com.app.nianji.application.GoalInput
import com.app.nianji.application.NewTask
import com.app.nianji.application.RecordTarget
import com.app.nianji.application.SubtaskInput
import com.app.nianji.domain.FontScale
import com.app.nianji.domain.ScriptureSpec
import com.app.nianji.domain.TaskDefinition
import com.app.nianji.domain.TaskKind
import com.app.nianji.domain.addDays
import com.app.nianji.infrastructure.AppContainer
import com.app.nianji.infrastructure.AppServices
import com.app.nianji.ui.navigation.MainTab
import com.app.nianji.ui.navigation.NianjiNavigator
import com.app.nianji.ui.navigation.NianjiRootScreen
import com.app.nianji.ui.navigation.NianjiRoute
import com.app.nianji.ui.navigation.ScripturePickMode
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertNotNull
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

private const val SMOKE_DB = "nianji-ui-smoke.db"

/**
 * 真机全页面 Compose UI 自动化巡检：
 * 使用独立隔离数据库挂载完整根界面，覆盖 3 主 Tab、全部 18 条二级路由、
 * 曾闪退的 ReviewScreen + ReportSheet、核心记录弹层及大字号 FreeSheet 删除确认防崩溃。
 */
@RunWith(AndroidJUnit4::class)
class FullAppSmokeUiTest {
    @get:Rule
    val composeRule = createComposeRule()

    private val context = InstrumentationRegistry.getInstrumentation().targetContext
    private lateinit var container: AppContainer
    private lateinit var services: AppServices
    private lateinit var navigator: NianjiNavigator

    private lateinit var today: String
    private lateinit var scriptureId: String
    private lateinit var countTaskId: String
    private lateinit var seqTaskId: String
    private lateinit var fixedTaskId: String
    private lateinit var archivedTaskId: String

    @Before
    fun setUp() = runBlocking {
        context.deleteDatabase(SMOKE_DB)
        container = AppContainer(context, SMOKE_DB)
        services = requireNotNull(container.awaitReadyServices())
        today = services.settings.today()

        val chapters = (1..28).map { i -> if (i == 25) "观世音菩萨普门品" else "第${i}品" }
        scriptureId = services.scriptures.createScripture(
            ScriptureSpec(title = "妙法莲华经", segmentUnit = "品", chapterTitles = chapters),
        )
        val ch25Id = services.scriptures.getScripture(scriptureId).scripture.chapters[24].id

        countTaskId = services.tasks.createTask(
            NewTask(
                definition = TaskDefinition(
                    kind = TaskKind.COUNT,
                    name = "念佛号",
                    unit = "声",
                    scriptureId = null,
                    fixedChapterId = null,
                    baselineQuantity = 0L,
                    baselineBooks = 0L,
                    baselineProgress = 0,
                    longGoal = null,
                ),
                activeFrom = today,
                goal = GoalInput(
                    dailyTarget = 1000,
                    subtasks = listOf(
                        SubtaskInput(key = null, name = "早课", target = 500),
                        SubtaskInput(key = null, name = "晚课", target = 500),
                    ),
                ),
            ),
        )

        seqTaskId = services.tasks.createTask(
            NewTask(
                definition = TaskDefinition(
                    kind = TaskKind.SEQUENTIAL,
                    name = "诵法华经",
                    unit = null,
                    scriptureId = scriptureId,
                    fixedChapterId = null,
                    baselineQuantity = 0L,
                    baselineBooks = 0L,
                    baselineProgress = 0,
                    longGoal = null,
                ),
                activeFrom = today,
                goal = GoalInput(dailyTarget = null, subtasks = emptyList()),
            ),
        )
        val seqPreview = services.sequences.previewDay(seqTaskId, today, 2)
        services.sequences.confirmEdit(seqPreview, reaffirmed = false)

        fixedTaskId = services.tasks.createTask(
            NewTask(
                definition = TaskDefinition(
                    kind = TaskKind.COUNT,
                    name = "普门品",
                    unit = "遍",
                    scriptureId = scriptureId,
                    fixedChapterId = ch25Id,
                    baselineQuantity = 0L,
                    baselineBooks = 0L,
                    baselineProgress = 0,
                    longGoal = null,
                ),
                activeFrom = today,
                goal = GoalInput(dailyTarget = 3, subtasks = emptyList()),
            ),
        )
        services.records.setDailyQuantity(RecordTarget(fixedTaskId, today, expected = null), 3)

        val yesterday = addDays(today, -1)
        archivedTaskId = services.tasks.createTask(
            NewTask(
                definition = TaskDefinition(
                    kind = TaskKind.COUNT,
                    name = "已归档旧课",
                    unit = "遍",
                    scriptureId = null,
                    fixedChapterId = null,
                    baselineQuantity = 0L,
                    baselineBooks = 0L,
                    baselineProgress = 0,
                    longGoal = null,
                ),
                activeFrom = yesterday,
                goal = GoalInput(dailyTarget = 108, subtasks = emptyList()),
            ),
        )
        services.records.setDailyQuantity(RecordTarget(archivedTaskId, yesterday, expected = null), 108)
        services.tasks.archiveTask(archivedTaskId, today)

        services.freeDays.replaceFreeChapterDay(
            target = FreeDayTarget(scriptureId = scriptureId, date = today, expected = null),
            items = listOf(FreeItemInput(chapterId = ch25Id, repeatCount = 1)),
        )
        services.notes.setNote(today, "愿以此功德，庄严佛净土。")

        navigator = NianjiNavigator()
        assertNotNull(services)
    }

    @After
    fun tearDown() {
        services.close()
        context.deleteDatabase(SMOKE_DB)
    }

    private fun mountApp() {
        composeRule.setContent {
            val settings by container.settings.collectAsState()
            NianjiTheme(
                darkTheme = false,
                fontStyle = settings.fontStyle,
                fontScale = settings.fontScale,
            ) {
                NianjiRootScreen(container = container, navigator = navigator)
            }
        }
        composeRule.waitUntil(timeoutMillis = 8000L) {
            composeRule.onAllNodesWithText("念佛号", substring = true).fetchSemanticsNodes().isNotEmpty()
        }
    }

    private fun waitForText(text: String, substring: Boolean = false) {
        composeRule.waitUntil(timeoutMillis = 6000L) {
            composeRule.onAllNodesWithText(text, substring = substring).fetchSemanticsNodes().isNotEmpty()
        }
    }

    private fun visitRoute(route: NianjiRoute, expectedText: String, substring: Boolean = false) {
        composeRule.runOnIdle { navigator.push(route) }
        waitForText(expectedText, substring = substring)
        composeRule.onAllNodesWithText(expectedText, substring = substring).onFirst().assertIsDisplayed()
        composeRule.runOnIdle { navigator.pop() }
        composeRule.waitForIdle()
    }

    @Test
    fun fullAppAllTabsRoutesAndSheetsSmokeTest() {
        mountApp()

        // 1. 今日页：快记 + 撤销条闭环 + 自由选品/备注展示
        composeRule.onNodeWithText("念佛号", substring = true).assertIsDisplayed()
        composeRule.onNodeWithText("记 1,000 声").performClick()
        waitForText("撤销")
        composeRule.onNodeWithText("撤销").performClick()
        waitForText("记 1,000 声")

        // 2. 切三个主 Tab（今日 -> 历史 -> 统计 -> 今日）
        composeRule.onNodeWithText("历史").performClick()
        waitForText("自由选品", substring = true)
        composeRule.onNodeWithText("统计").performClick()
        waitForText("回顾与报数")

        // 3. 重点回归：统计 -> 回顾与报数（原 VerifyError 闪退页）+ 报数纸笺
        composeRule.onNodeWithText("回顾与报数").performClick()
        waitForText("生成报数文字")
        composeRule.onNodeWithText("生成报数文字").performClick()
        waitForText("报数纸笺")
        composeRule.onNodeWithText("复制报数文字").assertIsDisplayed()
        composeRule.onNodeWithContentDescription("关闭").performClick()
        composeRule.waitForIdle()
        composeRule.runOnIdle { navigator.pop() }
        composeRule.waitForIdle()

        // 4. 遍历其余全部 17 条二级路由（覆盖全量页面 ART 类验证与布局渲染）
        visitRoute(NianjiRoute.TaskCreate, "新建日课")
        visitRoute(NianjiRoute.TaskEdit(countTaskId), "编辑日课")
        visitRoute(NianjiRoute.TaskManage, "日课管理")
        visitRoute(NianjiRoute.ScripturePick(ScripturePickMode.MANAGE), "经典", substring = true)
        visitRoute(NianjiRoute.ScriptureEdit(scriptureId), "编辑经典")
        visitRoute(NianjiRoute.ScriptureEdit(null), "新建经典")
        visitRoute(NianjiRoute.Memorials(today), "佛菩萨纪念日")
        visitRoute(NianjiRoute.Settings, "设置")
        visitRoute(NianjiRoute.DayStart, "日界时间")
        visitRoute(NianjiRoute.FontSettings, "字体与大小")
        visitRoute(NianjiRoute.Help, "帮助与反馈")
        visitRoute(NianjiRoute.About, "关于与隐私")
        visitRoute(NianjiRoute.PrivacyPolicy, "隐私政策")
        visitRoute(NianjiRoute.License, "字体许可")
        visitRoute(NianjiRoute.LotusPond, "莲池")
        visitRoute(NianjiRoute.StatsTask(countTaskId), "念佛号", substring = true)
        visitRoute(NianjiRoute.StatsTask(seqTaskId), "诵法华经", substring = true)
        visitRoute(NianjiRoute.StatsTable(scriptureId), "妙法莲华经", substring = true)
        visitRoute(NianjiRoute.StatsArchived, "已归档旧课", substring = true)

        // 5. 返回今日页测试核心半屏弹层（RecordSheet + SequenceSheet + NoteSheet）
        composeRule.onNodeWithText("今日").performClick()
        waitForText("念佛号", substring = true)

        composeRule.onNodeWithText("念佛号", substring = true).performClick()
        waitForText("直接填总量")
        composeRule.onNodeWithText("直接填总量").performClick()
        composeRule.waitForIdle()
        composeRule.onNodeWithContentDescription("关闭").performClick()
        composeRule.waitForIdle()

        composeRule.onNodeWithText("诵法华经", substring = true).performClick()
        waitForText("续读第", substring = true)
        composeRule.onNodeWithContentDescription("关闭").performClick()
        composeRule.waitForIdle()

        // 6. 超大字号模式下回归自由选品删除确认态（防 P0-1 无限嵌套滚动崩溃）
        runBlocking {
            services.settings.setFontScale(FontScale.MAXIMUM)
            container.syncSettingsNow()
        }
        composeRule.waitForIdle()
        composeRule.onNodeWithContentDescription("新建").performClick()
        waitForText("自由选品")
        composeRule.onNodeWithText("自由选品").performClick()
        composeRule.waitUntil(timeoutMillis = 6000L) {
            composeRule.onAllNodesWithText("不计入顺序通读", substring = true).fetchSemanticsNodes().isNotEmpty()
        }
        composeRule.onNodeWithContentDescription("删除当天自由选品").performClick()
        waitForText("确认删除")
        composeRule.onNodeWithText("取消").performClick()
        composeRule.waitForIdle()
        composeRule.onNodeWithContentDescription("关闭").performClick()
        composeRule.waitForIdle()
    }
}
