package com.app.nianji.ui.settings

import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.app.nianji.application.ColorMode
import com.app.nianji.application.backupTimestamp
import com.app.nianji.domain.DAY_START_HOUR_MAX
import com.app.nianji.domain.FontScale
import com.app.nianji.domain.FontStyle
import com.app.nianji.infrastructure.AppContainer
import com.app.nianji.infrastructure.AppServices
import com.app.nianji.presentation.DAY_START_NOTE
import com.app.nianji.presentation.EXPORT_DONE_NOTE
import com.app.nianji.presentation.ErrorContext
import com.app.nianji.presentation.backupFileName
import com.app.nianji.presentation.backupNoteIsError
import com.app.nianji.presentation.beforeRestoreLine
import com.app.nianji.presentation.dayStartExplanation
import com.app.nianji.presentation.dayStartLabel
import com.app.nianji.presentation.errorMessage
import com.app.nianji.presentation.fontScaleLevels
import com.app.nianji.presentation.fontStyleLabel
import com.app.nianji.presentation.lastExportLine
import com.app.nianji.presentation.manageModel
import com.app.nianji.presentation.scriptureSummary
import com.app.nianji.presentation.taskSummary
import com.app.nianji.ui.components.FieldNote
import com.app.nianji.ui.components.LinkRow
import com.app.nianji.ui.components.NianjiCard
import com.app.nianji.ui.components.NianjiCardRule
import com.app.nianji.ui.components.NianjiHapticKind
import com.app.nianji.ui.components.NianjiPageHeader
import com.app.nianji.ui.components.NoteTone
import com.app.nianji.ui.components.SegmentOption
import com.app.nianji.ui.components.SegmentSwitch
import com.app.nianji.ui.components.UnitChip
import com.app.nianji.ui.components.rememberNianjiHaptics
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/** 设置页（Phase 3 实装外观/字体/字号/日界/农历/日课与经典管理/SAF 备份导出与恢复）。 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun QuickSettingsScreen(
    container: AppContainer,
    services: AppServices,
    onBack: () -> Unit,
    onOpenTasks: () -> Unit,
    onOpenScriptures: () -> Unit,
    onRequestRestoreBackup: () -> Unit,
    onRequestRevertBackup: () -> Unit,
    backupNotice: String?,
    onBackupNotice: (String?) -> Unit,
) {
    val colors = NianjiTheme.colors
    val haptics = rememberNianjiHaptics()
    val scope = rememberCoroutineScope()
    val scrollState = rememberScrollState()

    val settings by container.settings.collectAsState()
    val dataVersion by container.dataVersion.collectAsState()
    var headerHeight by remember { mutableStateOf(64.dp) }
    var busy by remember { mutableStateOf(false) }
    var today by remember { mutableStateOf("") }
    var taskDetail by remember { mutableStateOf("") }
    var scriptureDetail by remember { mutableStateOf("") }
    var lastExportNote by remember { mutableStateOf("") }
    var beforeRestoreNote by remember { mutableStateOf<String?>(null) }
    var settingsError by remember { mutableStateOf<String?>(null) }

    BackHandler(enabled = busy) {}

    LaunchedEffect(dataVersion) {
        try {
            val t = services.settings.today()
            today = t
            val allTasks = services.tasks.listTasks()
            val managed = manageModel(allTasks, t)
            taskDetail = taskSummary(managed.active.size, managed.archived.size)
            scriptureDetail = scriptureSummary(services.scriptures.listScriptures().size)
            val offset = services.clock.localOffsetMinutes()
            lastExportNote = lastExportLine(services.backups.lastExport(), t, offset)
            val beforeText = services.backupStore.readBeforeRestore()
            beforeRestoreNote = if (beforeText != null) {
                try {
                    beforeRestoreLine(services.backups.inspect(beforeText).exportedAt, offset)
                } catch (e: CancellationException) {
                    throw e
                } catch (_: Throwable) {
                    null
                }
            } else {
                null
            }
        } catch (e: CancellationException) {
            throw e
        } catch (_: Throwable) {
            // 摘要刷新偶发失败不影响页面已展示项。
        }
    }

    val exportLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument("application/json"),
    ) { uri: Uri? ->
        if (uri == null || busy) return@rememberLauncherForActivityResult
        scope.launch {
            busy = true
            onBackupNotice(null)
            try {
                val nowMs = services.clock.epochMs()
                val exportedAt = backupTimestamp(nowMs, services.clock.localOffsetMinutes(nowMs))
                val payload = services.backups.exportBackup(exportedAt)
                services.backupStore.writeUserFile(uri.toString(), payload)
                services.backups.markExported(exportedAt)
                haptics.perform(NianjiHapticKind.CONFIRM)
                onBackupNotice(EXPORT_DONE_NOTE)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                onBackupNotice(errorMessage(e, ErrorContext.BACKUP))
            } finally {
                busy = false
            }
        }
    }

    fun applySetting(block: suspend () -> Unit) {
        if (busy) return
        busy = true
        settingsError = null
        scope.launch {
            try {
                block()
                container.notifySettingsChanged()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                settingsError = errorMessage(e, ErrorContext.SETTINGS)
            } finally {
                busy = false
            }
        }
    }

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

            FieldNote(text = settingsError, tone = NoteTone.ERROR, topGap = 0.dp)

            Column(verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS)) {
                Text(text = "管理", fontSize = NianjiDimens.FsNote, color = colors.muted)
                NianjiCard {
                    LinkRow(
                        title = "日课管理",
                        detail = taskDetail,
                        enabled = !busy,
                        onOpen = onOpenTasks,
                    )
                    NianjiCardRule(insetHorizontal = 16.dp)
                    LinkRow(
                        title = "经典管理",
                        detail = scriptureDetail,
                        enabled = !busy,
                        onOpen = onOpenScriptures,
                    )
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS)) {
                Text(text = "显示", fontSize = NianjiDimens.FsNote, color = colors.muted)
                NianjiCard {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceM),
                    ) {
                        Column(verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS)) {
                            Text(text = "外观", fontSize = NianjiDimens.FsNote, color = colors.label)
                            SegmentSwitch(
                                options = listOf(
                                    SegmentOption("跟随系统", ColorMode.SYSTEM.name),
                                    SegmentOption("浅宣纸", ColorMode.LIGHT.name),
                                    SegmentOption("夜墨深", ColorMode.DARK.name),
                                ),
                                selected = settings.colorMode.name,
                                enabled = !busy,
                                onSelect = { mode ->
                                    applySetting { services.settings.setColorMode(ColorMode.valueOf(mode)) }
                                },
                            )
                        }

                        Column(verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS)) {
                            Text(text = "字体", fontSize = NianjiDimens.FsNote, color = colors.label)
                            SegmentSwitch(
                                options = FontStyle.entries.map { SegmentOption(fontStyleLabel(it), it.name) },
                                selected = settings.fontStyle.name,
                                enabled = !busy,
                                onSelect = { style ->
                                    applySetting { services.settings.setFontStyle(FontStyle.valueOf(style)) }
                                },
                            )
                        }

                        Column(verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS)) {
                            Text(text = "字号", fontSize = NianjiDimens.FsNote, color = colors.label)
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                                verticalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                UnitChip(
                                    label = "跟随系统",
                                    selected = settings.fontScale == FontScale.SYSTEM,
                                    enabled = !busy,
                                    onSelect = { applySetting { services.settings.setFontScale(FontScale.SYSTEM) } },
                                )
                                fontScaleLevels().forEach { level ->
                                    UnitChip(
                                        label = level.label,
                                        selected = settings.fontScale == level.value,
                                        enabled = !busy,
                                        onSelect = { applySetting { services.settings.setFontScale(level.value) } },
                                    )
                                }
                            }
                        }
                    }

                    NianjiCardRule(insetHorizontal = 16.dp)

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                            .padding(horizontal = 16.dp, vertical = 10.dp),
                        horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(
                            modifier = Modifier.weight(1f),
                            verticalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            Text(text = "显示农历与斋日", fontSize = NianjiDimens.FsBody, color = colors.text)
                            Text(text = "在今日页与历史页标注农历与斋日", fontSize = NianjiDimens.FsMeta, color = colors.muted)
                        }
                        Switch(
                            checked = settings.lunarMarks,
                            enabled = !busy,
                            onCheckedChange = { checked ->
                                applySetting { services.settings.setLunarMarks(checked) }
                            },
                            colors = SwitchDefaults.colors(
                                checkedThumbColor = colors.onInk,
                                checkedTrackColor = colors.inkFill,
                                uncheckedThumbColor = colors.surface,
                                uncheckedTrackColor = colors.control,
                                uncheckedBorderColor = colors.control,
                            ),
                        )
                    }
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS)) {
                Text(text = "日界时间", fontSize = NianjiDimens.FsNote, color = colors.muted)
                NianjiCard {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                    ) {
                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            for (hour in 0..DAY_START_HOUR_MAX) {
                                UnitChip(
                                    label = dayStartLabel(hour),
                                    selected = settings.dayStartHour == hour,
                                    enabled = !busy,
                                    onSelect = { applySetting { services.settings.setDayStartHour(hour) } },
                                )
                            }
                        }
                        Text(
                            text = dayStartExplanation(settings.dayStartHour),
                            fontSize = NianjiDimens.FsNote,
                            color = colors.label,
                        )
                        Text(
                            text = DAY_START_NOTE,
                            fontSize = NianjiDimens.FsMeta,
                            color = colors.muted,
                        )
                    }
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS)) {
                Text(text = "数据备份", fontSize = NianjiDimens.FsNote, color = colors.muted)
                NianjiCard {
                    LinkRow(
                        title = "导出备份",
                        note = lastExportNote,
                        enabled = !busy,
                        onOpen = {
                            if (!busy) {
                                val fileName = backupFileName(today.ifEmpty { "nianji" })
                                exportLauncher.launch(fileName)
                            }
                        },
                    )
                    NianjiCardRule(insetHorizontal = 16.dp)
                    LinkRow(
                        title = "从备份恢复",
                        note = "兼容鸿蒙与安卓念迹备份文件",
                        enabled = !busy,
                        onOpen = {
                            if (!busy) {
                                onBackupNotice(null)
                                onRequestRestoreBackup()
                            }
                        },
                    )
                    if (beforeRestoreNote != null) {
                        NianjiCardRule(insetHorizontal = 16.dp)
                        LinkRow(
                            title = "还原到恢复前",
                            note = beforeRestoreNote!!,
                            enabled = !busy,
                            onOpen = {
                                if (!busy) {
                                    onBackupNotice(null)
                                    onRequestRevertBackup()
                                }
                            },
                        )
                    }
                }
                if (backupNotice != null) {
                    FieldNote(
                        text = backupNotice,
                        tone = if (backupNoteIsError(backupNotice)) NoteTone.ERROR else NoteTone.INK,
                    )
                }
            }

            Spacer(modifier = Modifier.height(24.dp))
        }

        NianjiPageHeader(
            title = "设置",
            onBack = onBack,
            canBack = !busy,
            fog = true,
            topFog = scrollState.value > 2,
            onHeaderHeight = { headerHeight = it },
        )
    }
}
