package com.app.nianji.ui.settings

import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.app.nianji.application.ColorMode
import com.app.nianji.application.backupTimestamp
import com.app.nianji.domain.LocalDate
import com.app.nianji.infrastructure.AppContainer
import com.app.nianji.infrastructure.AppServices
import com.app.nianji.infrastructure.readAppVersionName
import com.app.nianji.presentation.AppearanceSwitch
import com.app.nianji.presentation.EXPORT_DONE_NOTE
import com.app.nianji.presentation.ErrorContext
import com.app.nianji.presentation.LatestRead
import com.app.nianji.presentation.appearanceSwitches
import com.app.nianji.presentation.backupFileName
import com.app.nianji.presentation.backupNoteIsError
import com.app.nianji.presentation.beforeRestoreLine
import com.app.nianji.presentation.dayStartExample
import com.app.nianji.presentation.dayStartLabel
import com.app.nianji.presentation.errorMessage
import com.app.nianji.presentation.fontSummary
import com.app.nianji.presentation.lastExportLine
import com.app.nianji.presentation.manageModel
import com.app.nianji.presentation.nextColorMode
import com.app.nianji.presentation.scriptureSummary
import com.app.nianji.presentation.taskSummary
import com.app.nianji.ui.components.FieldNote
import com.app.nianji.ui.components.LinkRow
import com.app.nianji.ui.components.LoadFailure
import com.app.nianji.ui.components.NianjiCard
import com.app.nianji.ui.components.NianjiCardRule
import com.app.nianji.ui.components.NianjiHapticKind
import com.app.nianji.ui.components.NianjiPageHeader
import com.app.nianji.ui.components.NoteTone
import com.app.nianji.ui.components.rememberNianjiHaptics
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private data class SettingsOverview(
    val today: LocalDate,
    val taskDetail: String,
    val scriptureDetail: String,
    val lastExportLine: String,
    val undoLine: String?,
    val backupReadFailure: String?,
)

/** 正式设置主页：日课 / 显示 / 数据 / 关于四张润玉分组大卡，外观与农历即时持久化并广播重绘。 */
@Composable
fun SettingsScreen(
    container: AppContainer,
    services: AppServices,
    restoreBusy: Boolean,
    onBack: () -> Unit,
    onOpenTasks: () -> Unit,
    onOpenScriptures: () -> Unit,
    onOpenDayStart: () -> Unit,
    onOpenFont: () -> Unit,
    onOpenHelp: () -> Unit,
    onOpenAbout: () -> Unit,
    onRequestRestoreBackup: () -> Unit,
    onRequestRevertBackup: () -> Unit,
    backupNotice: String?,
    onBackupNotice: (String?) -> Unit,
) {
    val colors = NianjiTheme.colors
    val reduced = NianjiTheme.reducedMotion
    val haptics = rememberNianjiHaptics()
    val scope = rememberCoroutineScope()
    val scrollState = rememberScrollState()
    val latestOnBackupNotice by rememberUpdatedState(onBackupNotice)

    val settings by container.settings.collectAsState()
    val dataVersion by container.dataVersion.collectAsState()
    val foregroundTick by container.foregroundTick.collectAsState()

    val reader = remember { LatestRead<SettingsOverview>() }
    val versionName = remember { readAppVersionName() }

    var headerHeight by remember { mutableStateOf(64.dp) }
    var overview by remember { mutableStateOf<SettingsOverview?>(null) }
    var loadFailure by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var backupBusy by remember { mutableStateOf(false) }
    var launchingExport by remember { mutableStateOf(false) }
    var appearanceFailure by remember { mutableStateOf<String?>(null) }
    var lunarFailure by remember { mutableStateOf<String?>(null) }
    var exportNoticeSeq by remember { mutableIntStateOf(0) }

    val backupInFlight = backupBusy || restoreBusy || launchingExport
    BackHandler(enabled = backupInFlight || busy) {}

    suspend fun reloadOverview() {
        loadFailure = null
        try {
            val loaded = reader.read { current ->
                val today = services.settings.today()
                val tasks = services.tasks.listTasks()
                val managed = manageModel(tasks, today)
                val scriptures = services.scriptures.listScriptures()
                if (!current()) return@read null

                var exportLine = ""
                var undoLine: String? = null
                var readFailure: String? = null
                try {
                    val offset = services.clock.localOffsetMinutes()
                    exportLine = lastExportLine(services.backups.lastExport(), today, offset)
                    val beforeText = services.backupStore.readBeforeRestore()
                    undoLine = if (beforeText == null) {
                        null
                    } else {
                        beforeRestoreLine(services.backups.inspect(beforeText).exportedAt, offset)
                    }
                } catch (e: CancellationException) {
                    throw e
                } catch (_: Throwable) {
                    undoLine = null
                    readFailure = "备份信息暂时无法读取，请重新打开念迹后核对"
                }
                SettingsOverview(
                    today = today,
                    taskDetail = taskSummary(managed.active.size, managed.archived.size),
                    scriptureDetail = scriptureSummary(scriptures.size),
                    lastExportLine = exportLine,
                    undoLine = undoLine,
                    backupReadFailure = readFailure,
                )
            } ?: return
            overview = loaded
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            loadFailure = errorMessage(e, ErrorContext.LOAD)
        }
    }

    LaunchedEffect(dataVersion, foregroundTick) {
        reloadOverview()
    }

    LaunchedEffect(backupNotice, exportNoticeSeq) {
        if (exportNoticeSeq > 0 && backupNotice == EXPORT_DONE_NOTE) {
            delay(NianjiDimens.NOTICE_MS)
            latestOnBackupNotice(null)
        }
    }

    val exportLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument("application/json"),
    ) { uri: Uri? ->
        if (uri == null || busy || backupBusy || restoreBusy) return@rememberLauncherForActivityResult
        scope.launch {
            backupBusy = true
            latestOnBackupNotice(null)
            try {
                val nowMs = services.clock.epochMs()
                val exportedAt = backupTimestamp(nowMs, services.clock.localOffsetMinutes(nowMs))
                val payload = services.backups.exportBackup(exportedAt)
                services.backupStore.writeUserFile(uri.toString(), payload)
                services.backups.markExported(exportedAt)
                haptics.perform(NianjiHapticKind.CONFIRM)
                latestOnBackupNotice(EXPORT_DONE_NOTE)
                exportNoticeSeq += 1
                reloadOverview()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                latestOnBackupNotice(errorMessage(e, ErrorContext.BACKUP))
            } finally {
                backupBusy = false
            }
        }
    }

    fun startExportFlow() {
        if (busy || backupInFlight) return
        launchingExport = true
        latestOnBackupNotice(null)
        scope.launch {
            val fileName = try {
                backupFileName(services.settings.today())
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                latestOnBackupNotice(errorMessage(e, ErrorContext.BACKUP))
                null
            } finally {
                launchingExport = false
            }
            if (fileName != null) {
                exportLauncher.launch(fileName)
            }
        }
    }

    fun changeAppearance(which: AppearanceSwitch, on: Boolean) {
        if (busy || backupInFlight) return
        val next: ColorMode = nextColorMode(settings.colorMode, which, on)
        if (next == settings.colorMode) return
        busy = true
        appearanceFailure = null
        scope.launch {
            try {
                services.settings.setColorMode(next)
                val synced = container.syncSettingsNow()
                if (!synced) {
                    appearanceFailure = "外观已保存，暂未生效，请重新打开念迹"
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                appearanceFailure = errorMessage(e, ErrorContext.SETTINGS)
            } finally {
                busy = false
            }
        }
    }

    fun changeLunar(on: Boolean) {
        if (on == settings.lunarMarks || busy || backupInFlight) return
        busy = true
        lunarFailure = null
        scope.launch {
            try {
                services.settings.setLunarMarks(on)
                val synced = container.syncSettingsNow()
                if (!synced) {
                    lunarFailure = "农历设置已保存，暂未生效，请重新打开念迹"
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                lunarFailure = errorMessage(e, ErrorContext.SETTINGS)
            } finally {
                busy = false
            }
        }
    }

    val topFog by remember { derivedStateOf { scrollState.value > 2 } }
    val switches = appearanceSwitches(settings.colorMode)
    val actionsEnabled = !busy && !backupInFlight
    val curOverview = overview

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.paper),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(scrollState)
                .navigationBarsPadding()
                .padding(horizontal = NianjiDimens.TabGutter),
            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceL),
        ) {
            Spacer(modifier = Modifier.height(headerHeight + NianjiDimens.SpaceXs))

            if (loadFailure != null) {
                LoadFailure(
                    message = loadFailure!!,
                    canRetry = actionsEnabled,
                    onRetry = { scope.launch { reloadOverview() } },
                )
            }

            SettingsGroup(title = "日课") {
                NianjiCard {
                    LinkRow(
                        title = "日课管理",
                        note = "排序、编辑与取消归档",
                        detail = curOverview?.taskDetail.orEmpty(),
                        enabled = actionsEnabled,
                        onOpen = onOpenTasks,
                    )
                    NianjiCardRule(insetHorizontal = NianjiDimens.SpaceM)
                    LinkRow(
                        title = "经典",
                        detail = curOverview?.scriptureDetail.orEmpty(),
                        enabled = actionsEnabled,
                        onOpen = onOpenScriptures,
                    )
                    NianjiCardRule(insetHorizontal = NianjiDimens.SpaceM)
                    LinkRow(
                        title = "日界时间",
                        note = dayStartExample(settings.dayStartHour),
                        detail = dayStartLabel(settings.dayStartHour),
                        enabled = actionsEnabled,
                        onOpen = onOpenDayStart,
                    )
                }
            }

            SettingsGroup(title = "显示") {
                NianjiCard {
                    SettingsSwitchRow(
                        title = "跟随系统",
                        note = "随手机的深浅色切换",
                        checked = switches.followSystem,
                        enabled = actionsEnabled,
                        onCheckedChange = { changeAppearance(AppearanceSwitch.FOLLOW_SYSTEM, it) },
                    )
                    AnimatedVisibility(
                        visible = switches.darkEnabled,
                        enter = fadeIn(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)) +
                            expandVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
                        exit = fadeOut(tween(if (reduced) 0 else NianjiDimens.EXPAND_FADE_OUT_MS)) +
                            shrinkVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
                    ) {
                        Column(modifier = Modifier.fillMaxWidth()) {
                            NianjiCardRule(insetHorizontal = NianjiDimens.SpaceM)
                            SettingsSwitchRow(
                                title = "深色模式",
                                note = null,
                                checked = switches.dark,
                                enabled = actionsEnabled,
                                onCheckedChange = { changeAppearance(AppearanceSwitch.DARK, it) },
                            )
                        }
                    }
                    NianjiCardRule(insetHorizontal = NianjiDimens.SpaceM)
                    LinkRow(
                        title = "字体与大小",
                        detail = fontSummary(settings),
                        enabled = actionsEnabled,
                        onOpen = onOpenFont,
                    )
                    NianjiCardRule(insetHorizontal = NianjiDimens.SpaceM)
                    SettingsSwitchRow(
                        title = "农历与斋日",
                        note = "在日期旁显示农历、十斋日和佛菩萨纪念日",
                        checked = settings.lunarMarks,
                        enabled = actionsEnabled,
                        onCheckedChange = { changeLunar(it) },
                    )
                }
                if (appearanceFailure != null) {
                    FieldNote(
                        text = appearanceFailure,
                        tone = NoteTone.ERROR,
                        topGap = 0.dp,
                        modifier = Modifier.padding(horizontal = 12.dp),
                    )
                }
                if (lunarFailure != null) {
                    FieldNote(
                        text = lunarFailure,
                        tone = NoteTone.ERROR,
                        topGap = 0.dp,
                        modifier = Modifier.padding(horizontal = 12.dp),
                    )
                }
            }

            SettingsGroup(title = "数据") {
                NianjiCard {
                    LinkRow(
                        title = "导出备份",
                        note = curOverview?.lastExportLine.orEmpty(),
                        enabled = actionsEnabled,
                        onOpen = { startExportFlow() },
                    )
                    NianjiCardRule(insetHorizontal = NianjiDimens.SpaceM)
                    LinkRow(
                        title = "从备份恢复",
                        note = "恢复前会自动保存当前数据",
                        enabled = actionsEnabled,
                        onOpen = {
                            if (actionsEnabled) {
                                onBackupNotice(null)
                                onRequestRestoreBackup()
                            }
                        },
                    )
                    val undoLine = curOverview?.undoLine
                    if (undoLine != null) {
                        NianjiCardRule(insetHorizontal = NianjiDimens.SpaceM)
                        LinkRow(
                            title = "还原到恢复前",
                            note = undoLine,
                            enabled = actionsEnabled,
                            onOpen = {
                                if (actionsEnabled) {
                                    onBackupNotice(null)
                                    onRequestRevertBackup()
                                }
                            },
                        )
                    }
                }
                if (!backupNotice.isNullOrEmpty()) {
                    FieldNote(
                        text = backupNotice,
                        tone = if (backupNoteIsError(backupNotice)) NoteTone.ERROR else NoteTone.HELP,
                        topGap = 0.dp,
                        modifier = Modifier.padding(horizontal = 12.dp),
                    )
                }
                val readFailure = curOverview?.backupReadFailure
                if (readFailure != null) {
                    FieldNote(
                        text = readFailure,
                        tone = NoteTone.ERROR,
                        topGap = 0.dp,
                        modifier = Modifier.padding(horizontal = 12.dp),
                    )
                }
            }

            SettingsGroup(title = "关于") {
                NianjiCard {
                    LinkRow(
                        title = "帮助与反馈",
                        enabled = actionsEnabled,
                        onOpen = onOpenHelp,
                    )
                    NianjiCardRule(insetHorizontal = NianjiDimens.SpaceM)
                    LinkRow(
                        title = "关于与隐私",
                        detail = versionName,
                        enabled = actionsEnabled,
                        onOpen = onOpenAbout,
                    )
                }
            }

            Spacer(modifier = Modifier.height(28.dp))
        }

        NianjiPageHeader(
            title = "设置",
            onBack = onBack,
            canBack = actionsEnabled,
            fog = true,
            topFog = topFog,
            onHeaderHeight = { headerHeight = it },
        )
    }
}

@Composable
private fun SettingsGroup(
    title: String,
    content: @Composable () -> Unit,
) {
    val colors = NianjiTheme.colors
    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
    ) {
        Text(
            text = title,
            fontSize = NianjiDimens.FsNote,
            color = colors.muted,
            modifier = Modifier.padding(start = 12.dp),
        )
        content()
    }
}

@Composable
private fun SettingsSwitchRow(
    title: String,
    note: String?,
    checked: Boolean,
    enabled: Boolean,
    onCheckedChange: (Boolean) -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = NianjiDimens.MinTouch)
            .padding(horizontal = 16.dp, vertical = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
        ) {
            Text(text = title, fontFamily = fonts.name, fontSize = NianjiDimens.FsName, color = colors.text)
            if (!note.isNullOrEmpty()) {
                Text(text = note, fontSize = NianjiDimens.FsNote, color = colors.muted)
            }
        }
        Switch(
            checked = checked,
            enabled = enabled,
            onCheckedChange = onCheckedChange,
            modifier = Modifier.semantics { contentDescription = title },
            colors = SwitchDefaults.colors(
                checkedThumbColor = colors.onInk,
                checkedTrackColor = colors.inkFill,
                uncheckedThumbColor = colors.surface,
                uncheckedTrackColor = colors.control,
                uncheckedBorderColor = colors.control,
                disabledCheckedThumbColor = colors.onInk.copy(alpha = 0.6f),
                disabledCheckedTrackColor = colors.inkFill.copy(alpha = 0.45f),
                disabledUncheckedThumbColor = colors.surface.copy(alpha = 0.7f),
                disabledUncheckedTrackColor = colors.control.copy(alpha = 0.5f),
            ),
        )
    }
}
