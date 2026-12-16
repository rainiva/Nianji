package com.app.nianji.ui.navigation

import androidx.activity.compose.BackHandler
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.app.nianji.infrastructure.AppContainer
import com.app.nianji.infrastructure.AppServices
import com.app.nianji.infrastructure.AppStartState
import com.app.nianji.presentation.CHROME_MAX_FONT_SCALE
import com.app.nianji.presentation.tabBarHeight
import com.app.nianji.ui.components.NianjiIcon
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.components.NianjiPrimaryButton
import com.app.nianji.ui.history.HistoryScreen
import com.app.nianji.ui.scripture.ScriptureEditScreen
import com.app.nianji.ui.scripture.ScripturePickScreen
import com.app.nianji.ui.settings.AboutScreen
import com.app.nianji.ui.settings.DayStartScreen
import com.app.nianji.ui.settings.FontSettingsScreen
import com.app.nianji.ui.settings.HelpScreen
import com.app.nianji.ui.settings.LicenseScreen
import com.app.nianji.ui.settings.PrivacyPolicyScreen
import com.app.nianji.ui.settings.SettingsScreen
import com.app.nianji.ui.settings.rememberBackupRestoreController
import com.app.nianji.ui.stats.LotusPondScreen
import com.app.nianji.ui.stats.ReviewScreen
import com.app.nianji.ui.stats.StatsDetailKind
import com.app.nianji.ui.stats.StatsDetailScreen
import com.app.nianji.ui.stats.StatsScreen
import com.app.nianji.ui.task.TaskCreateScreen
import com.app.nianji.ui.task.TaskEditScreen
import com.app.nianji.ui.task.TaskManageScreen
import com.app.nianji.ui.today.MemorialScreen
import com.app.nianji.ui.today.TodayScreen
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlin.math.min

private enum class RestoreTriggerSource {
    TODAY,
    SETTINGS,
}

/** 念迹根界面：处理数据库冷启动、失败兜底页、三标签底栏主壳与保活式二级路由栈。 */
@Composable
fun NianjiRootScreen(container: AppContainer) {
    val startState by container.startState.collectAsState()
    val colors = NianjiTheme.colors

    when (val state = startState) {
        AppStartState.Loading -> {
            Box(modifier = Modifier.fillMaxSize().background(colors.paper))
        }

        is AppStartState.Failed -> {
            StartFailureScreen(
                message = state.message,
                onRetry = { container.retryStart() },
            )
        }

        is AppStartState.Ready -> {
            NianjiAppShell(
                container = container,
                services = state.services,
            )
        }
    }
}

@Composable
private fun StartFailureScreen(
    message: String,
    onRetry: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.paper)
            .statusBarsPadding()
            .navigationBarsPadding()
            .padding(horizontal = NianjiDimens.Gutter, vertical = 56.dp),
        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceM),
    ) {
        Text(
            text = "念迹没能打开数据",
            fontFamily = fonts.title,
            fontSize = NianjiDimens.FsSection,
            color = colors.text,
        )
        Text(
            text = message,
            fontSize = NianjiDimens.FsBody,
            lineHeight = (NianjiDimens.FsBody.value * 1.6f).sp,
            color = colors.muted,
        )
        Spacer(modifier = Modifier.height(NianjiDimens.SpaceS))
        NianjiPrimaryButton(
            label = "重试",
            onClick = onRetry,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

/** 全屏宣纸阻断底座：捕获所有未被前景子组件处理的指针事件，严防穿透到底层主壳或下层路由。 */
@Composable
private fun RouteOverlayContainer(
    visible: Boolean,
    content: @Composable () -> Unit,
) {
    val colors = NianjiTheme.colors
    Box(
        modifier = Modifier
            .fillMaxSize()
            .alpha(if (visible) 1f else 0f)
            .focusProperties { canFocus = visible }
            .then(if (!visible) Modifier.clearAndSetSemantics {} else Modifier),
    ) {
        if (visible) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(colors.paper)
                    .pointerInput(Unit) {
                        awaitPointerEventScope {
                            while (true) {
                                val event = awaitPointerEvent(PointerEventPass.Main)
                                event.changes.forEach { it.consume() }
                            }
                        }
                    },
            )
        }
        content()
    }
}

@Composable
private fun NianjiAppShell(
    container: AppContainer,
    services: AppServices,
) {
    val colors = NianjiTheme.colors
    val reduced = NianjiTheme.reducedMotion
    val focusManager = LocalFocusManager.current
    val navigator = rememberNianjiNavigator()
    var restoreSource by remember { mutableStateOf(RestoreTriggerSource.TODAY) }
    var todayRestoreNotice by remember { mutableStateOf<String?>(null) }
    var settingsBackupNotice by remember { mutableStateOf<String?>(null) }
    var statsPlaySignal by remember { mutableIntStateOf(0) }

    fun popRoute() {
        if (navigator.currentRoute == NianjiRoute.Settings) {
            settingsBackupNotice = null
        }
        navigator.pop()
    }

    LaunchedEffect(navigator.backStack.lastOrNull()?.id) {
        focusManager.clearFocus(force = true)
    }

    val widgetLaunch by container.widgetLaunch.collectAsState()
    LaunchedEffect(widgetLaunch) {
        val req = widgetLaunch ?: return@LaunchedEffect
        settingsBackupNotice = null
        navigator.popAll()
        navigator.selectTab(MainTab.TODAY)
        if (req.taskId.isNullOrEmpty()) {
            container.consumeWidgetLaunch(req.serial)
        }
    }

    val restoreController = rememberBackupRestoreController(
        container = container,
        services = services,
        onResultMessage = { message ->
            if (restoreSource == RestoreTriggerSource.SETTINGS) {
                settingsBackupNotice = message
            } else {
                todayRestoreNotice = message
            }
        },
        onRestoredSuccess = {
            if (navigator.currentRoute == null) {
                navigator.selectTab(MainTab.TODAY)
            }
        },
    )

    BackHandler(enabled = navigator.backStack.isNotEmpty()) {
        popRoute()
    }

    val hasOverlay = navigator.backStack.isNotEmpty()

    Box(modifier = Modifier.fillMaxSize().background(colors.paper)) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .focusProperties { canFocus = !hasOverlay }
                .then(if (hasOverlay) Modifier.clearAndSetSemantics {} else Modifier),
        ) {
            Crossfade(
                targetState = navigator.selectedTab,
                animationSpec = tween(if (reduced) 0 else NianjiDimens.TAB_FADE_MS),
                label = "mainTabCrossfade",
            ) { tab ->
                when (tab) {
                    MainTab.TODAY -> TodayScreen(
                        container = container,
                        services = services,
                        navigator = navigator,
                        restoreNotice = todayRestoreNotice,
                        onClearRestoreNotice = { todayRestoreNotice = null },
                        onRequestRestoreBackup = {
                            restoreSource = RestoreTriggerSource.TODAY
                            todayRestoreNotice = null
                            restoreController.pickBackupFile()
                        },
                    )

                    MainTab.HISTORY -> HistoryScreen(
                        container = container,
                        services = services,
                        navigator = navigator,
                    )

                    MainTab.STATS -> StatsScreen(
                        container = container,
                        services = services,
                        navigator = navigator,
                        playSignal = statsPlaySignal,
                    )
                }
            }

            if (!hasOverlay) {
                NianjiBottomTabBar(
                    selectedTab = navigator.selectedTab,
                    onSelectTab = { next ->
                        if (next == MainTab.STATS && navigator.selectedTab != MainTab.STATS) {
                            statsPlaySignal += 1
                        }
                        navigator.selectTab(next)
                    },
                    modifier = Modifier.align(Alignment.BottomCenter),
                )
            }
        }

        // 全栈保活组合：压入新路由时不销毁下层页面，保留表单草稿与滚动位置；非栈顶层隐藏并退出无障碍树。
        navigator.backStack.forEachIndexed { index, entry ->
            val isTop = index == navigator.backStack.lastIndex
            key(entry.id) {
                RouteOverlayContainer(visible = isTop) {
                    when (val route = entry.route) {
                        NianjiRoute.TaskCreate -> TaskCreateScreen(
                            services = services,
                            entryId = entry.id,
                            navigator = navigator,
                            onBack = { navigator.pop() },
                        )

                        is NianjiRoute.TaskEdit -> TaskEditScreen(
                            services = services,
                            taskId = route.taskId,
                            expandMore = route.expandMore,
                            onBack = { navigator.pop() },
                        )

                        NianjiRoute.TaskManage -> TaskManageScreen(
                            container = container,
                            services = services,
                            onBack = { navigator.pop() },
                            onCreateTask = { navigator.push(NianjiRoute.TaskCreate) },
                            onEditTask = { taskId -> navigator.push(NianjiRoute.TaskEdit(taskId)) },
                        )

                        is NianjiRoute.ScripturePick -> ScripturePickScreen(
                            container = container,
                            services = services,
                            entryId = entry.id,
                            mode = route.mode,
                            callerEntryId = route.callerEntryId,
                            navigator = navigator,
                            onBack = { navigator.pop() },
                        )

                        is NianjiRoute.ScriptureEdit -> ScriptureEditScreen(
                            services = services,
                            scriptureId = route.scriptureId,
                            onBack = { navigator.pop() },
                            onSavedCreated = { createdId ->
                                route.callerEntryId?.let { target ->
                                    navigator.deliverScriptureCreated(target, createdId)
                                }
                                route.freeReopenDate?.let { originDate ->
                                    navigator.requestFreeReopen(originDate, createdId, route.freeReopenTab)
                                }
                            },
                        )

                        is NianjiRoute.Memorials -> MemorialScreen(
                            services = services,
                            startDate = route.startDate,
                            onBack = { navigator.pop() },
                        )

                        NianjiRoute.Settings -> SettingsScreen(
                            container = container,
                            services = services,
                            restoreBusy = restoreController.isBusy,
                            onBack = { popRoute() },
                            onOpenTasks = { navigator.push(NianjiRoute.TaskManage) },
                            onOpenScriptures = {
                                navigator.push(NianjiRoute.ScripturePick(mode = ScripturePickMode.MANAGE))
                            },
                            onOpenDayStart = { navigator.push(NianjiRoute.DayStart) },
                            onOpenFont = { navigator.push(NianjiRoute.FontSettings) },
                            onOpenHelp = { navigator.push(NianjiRoute.Help) },
                            onOpenAbout = { navigator.push(NianjiRoute.About) },
                            onRequestRestoreBackup = {
                                restoreSource = RestoreTriggerSource.SETTINGS
                                settingsBackupNotice = null
                                restoreController.pickBackupFile()
                            },
                            onRequestRevertBackup = {
                                restoreSource = RestoreTriggerSource.SETTINGS
                                settingsBackupNotice = null
                                restoreController.openRevertConfirm()
                            },
                            backupNotice = settingsBackupNotice,
                            onBackupNotice = { settingsBackupNotice = it },
                        )

                        NianjiRoute.DayStart -> DayStartScreen(
                            container = container,
                            services = services,
                            onBack = { popRoute() },
                        )

                        NianjiRoute.FontSettings -> FontSettingsScreen(
                            container = container,
                            services = services,
                            onBack = { popRoute() },
                        )

                        NianjiRoute.Help -> HelpScreen(
                            onBack = { popRoute() },
                        )

                        NianjiRoute.About -> AboutScreen(
                            onBack = { popRoute() },
                            onOpenPrivacyPolicy = { navigator.push(NianjiRoute.PrivacyPolicy) },
                            onOpenLicense = { navigator.push(NianjiRoute.License) },
                        )

                        NianjiRoute.PrivacyPolicy -> PrivacyPolicyScreen(
                            onBack = { popRoute() },
                        )

                        NianjiRoute.License -> LicenseScreen(
                            onBack = { popRoute() },
                        )

                        NianjiRoute.LotusPond -> LotusPondScreen(
                            container = container,
                            services = services,
                            onBack = { popRoute() },
                            onOpenTask = { taskId -> navigator.push(NianjiRoute.StatsTask(taskId)) },
                            onOpenArchived = { navigator.push(NianjiRoute.StatsArchived) },
                        )

                        is NianjiRoute.StatsTask -> StatsDetailScreen(
                            container = container,
                            services = services,
                            kind = StatsDetailKind.TASK,
                            targetId = route.taskId,
                            onBack = { popRoute() },
                            onEditGoal = { taskId ->
                                navigator.push(NianjiRoute.TaskEdit(taskId, expandMore = true))
                            },
                        )

                        is NianjiRoute.StatsTable -> StatsDetailScreen(
                            container = container,
                            services = services,
                            kind = StatsDetailKind.TABLE,
                            targetId = route.scriptureId,
                            onBack = { popRoute() },
                        )

                        NianjiRoute.StatsArchived -> StatsDetailScreen(
                            container = container,
                            services = services,
                            kind = StatsDetailKind.ARCHIVED,
                            onBack = { popRoute() },
                        )

                        NianjiRoute.Review -> ReviewScreen(
                            container = container,
                            services = services,
                            onBack = { popRoute() },
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun NianjiBottomTabBar(
    selectedTab: MainTab,
    onSelectTab: (MainTab) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NianjiTheme.colors
    val chromeRatio = min(CHROME_MAX_FONT_SCALE, NianjiTheme.fontScale) / NianjiTheme.fontScale
    val barHeight = tabBarHeight(NianjiDimens.TabBarHeight.value, NianjiDimens.FsMeta.value, NianjiTheme.fontScale).dp

    Row(
        modifier = modifier
            .fillMaxWidth()
            .background(Color.Transparent)
            .navigationBarsPadding()
            .height(barHeight),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        MainTab.entries.forEach { tab ->
            val isSelected = tab == selectedTab
            val glyph = when (tab) {
                MainTab.TODAY -> if (isSelected) NianjiIcons.TodaySelected else NianjiIcons.Today
                MainTab.HISTORY -> if (isSelected) NianjiIcons.HistorySelected else NianjiIcons.History
                MainTab.STATS -> if (isSelected) NianjiIcons.StatsSelected else NianjiIcons.Stats
            }
            val tint = if (isSelected) colors.ink else colors.muted
            val interaction = remember(tab) { MutableInteractionSource() }
            Column(
                modifier = Modifier
                    .weight(1f)
                    .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                    .clickable(
                        interactionSource = interaction,
                        indication = null,
                        role = Role.Tab,
                        onClick = { onSelectTab(tab) },
                    )
                    .semantics(mergeDescendants = true) { selected = isSelected },
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(2.dp, Alignment.CenterVertically),
            ) {
                NianjiIcon(
                    glyph = glyph,
                    size = 24.dp,
                    color = tint,
                    knockColor = colors.paper,
                    fixed = true,
                )
                Text(
                    text = tab.label,
                    fontSize = NianjiDimens.FsMeta * chromeRatio,
                    fontWeight = if (isSelected) FontWeight.Medium else FontWeight.Normal,
                    color = tint,
                    maxLines = 1,
                )
            }
        }
    }
}
