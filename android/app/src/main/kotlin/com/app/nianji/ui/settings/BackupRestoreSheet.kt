package com.app.nianji.ui.settings

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.app.nianji.application.BackupSummary
import com.app.nianji.domain.RuleViolation
import com.app.nianji.infrastructure.AppContainer
import com.app.nianji.infrastructure.AppServices
import com.app.nianji.presentation.ErrorContext
import com.app.nianji.presentation.errorMessage
import com.app.nianji.presentation.restoreButtonLabel
import com.app.nianji.presentation.restoreResultNote
import com.app.nianji.presentation.restoreSummary
import com.app.nianji.ui.components.FieldNote
import com.app.nianji.ui.components.NianjiHapticKind
import com.app.nianji.ui.components.NianjiModalSheet
import com.app.nianji.ui.components.NianjiPrimaryButton
import com.app.nianji.ui.components.NianjiSoftButton
import com.app.nianji.ui.components.NoteTone
import com.app.nianji.ui.components.SheetHeader
import com.app.nianji.ui.components.rememberNianjiHaptics
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

@Stable
class BackupRestoreController(
    private val launchPicker: () -> Unit,
    private val launchRevert: () -> Unit,
    private val busyProvider: () -> Boolean,
) {
    val isBusy: Boolean
        get() = busyProvider()

    fun pickBackupFile() = launchPicker()
    fun openRevertConfirm() = launchRevert()
}

private data class PendingRestore(
    val text: String,
    val summary: BackupSummary,
    val revert: Boolean,
)

/**
 * 全站共用的 SAF 备份恢复宿主：
 * 单协程读文件并 inspect、重入受 busy 互斥保护、恢复中禁用下滑与返回键，
 * 恢复完成（含 promotePending）后同步最新外观设置并广播版本，杜绝竞态漏刷。
 */
@Composable
fun rememberBackupRestoreController(
    container: AppContainer,
    services: AppServices,
    onResultMessage: (String) -> Unit,
    onRestoredSuccess: () -> Unit = {},
): BackupRestoreController {
    val colors = NianjiTheme.colors
    val haptics = rememberNianjiHaptics()
    val scope = rememberCoroutineScope()
    val latestOnResult by rememberUpdatedState(onResultMessage)
    val latestOnSuccess by rememberUpdatedState(onRestoredSuccess)

    var pending by remember { mutableStateOf<PendingRestore?>(null) }
    var busy by remember { mutableStateOf(false) }
    var failure by remember { mutableStateOf<String?>(null) }

    val openLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument(),
    ) { uri: Uri? ->
        if (uri == null || busy) return@rememberLauncherForActivityResult
        scope.launch {
            busy = true
            failure = null
            try {
                val text = services.backupStore.readUserFile(uri.toString())
                val summary = services.backups.inspect(text)
                pending = PendingRestore(text = text, summary = summary, revert = false)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                latestOnResult(errorMessage(e, ErrorContext.BACKUP))
            } finally {
                busy = false
            }
        }
    }

    val active = pending
    if (active != null) {
        val offsetMinutes = remember(active.summary.exportedAt) { services.clock.localOffsetMinutes() }
        val lines = remember(active.summary, offsetMinutes) { restoreSummary(active.summary, offsetMinutes) }
        NianjiModalSheet(
            onDismissRequest = { if (!busy) pending = null },
            containerColor = colors.surface,
            dismissible = !busy,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = NianjiDimens.Gutter, vertical = 20.dp),
            ) {
                SheetHeader(
                    title = if (active.revert) "还原到恢复前" else "从备份恢复",
                    onClose = { if (!busy) pending = null },
                    busy = busy,
                    bottomGap = NianjiDimens.SpaceM,
                )
                Column(verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS)) {
                    lines.forEach { line ->
                        Text(
                            text = line,
                            fontSize = NianjiDimens.FsBody,
                            color = colors.text,
                        )
                    }
                }
                FieldNote(text = failure, tone = NoteTone.ERROR)
                Spacer(modifier = Modifier.height(NianjiDimens.SpaceL))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                ) {
                    NianjiPrimaryButton(
                        label = restoreButtonLabel(active.revert, busy),
                        enabled = !busy,
                        onClick = {
                            if (busy) return@NianjiPrimaryButton
                            busy = true
                            failure = null
                            scope.launch {
                                var promoteFailed = false
                                try {
                                    try {
                                        services.backups.restore(active.text)
                                    } catch (e: RuleViolation) {
                                        if (e.code == "BACKUP_PROMOTE_FAILED") {
                                            promoteFailed = true
                                        } else {
                                            failure = errorMessage(e, ErrorContext.BACKUP)
                                            return@launch
                                        }
                                    }
                                    val applied = container.syncSettingsNow()
                                    haptics.perform(NianjiHapticKind.CONFIRM)
                                    pending = null
                                    latestOnResult(
                                        restoreResultNote(
                                            promoteFailed = promoteFailed,
                                            applyFailed = !applied,
                                            revert = active.revert,
                                        ),
                                    )
                                    latestOnSuccess()
                                } catch (e: CancellationException) {
                                    throw e
                                } catch (e: Throwable) {
                                    failure = errorMessage(e, ErrorContext.BACKUP)
                                } finally {
                                    busy = false
                                }
                            }
                        },
                        modifier = Modifier.weight(1f),
                    )
                    NianjiSoftButton(
                        label = "取消",
                        enabled = !busy,
                        onClick = { if (!busy) pending = null },
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }

    val pickAction by rememberUpdatedState {
        if (!busy && pending == null) {
            openLauncher.launch(arrayOf("application/json", "text/plain", "*/*"))
        }
    }
    val revertAction by rememberUpdatedState {
        if (!busy && pending == null) {
            scope.launch {
                busy = true
                failure = null
                try {
                    val saved = services.backupStore.readBeforeRestore()
                    if (saved == null) {
                        latestOnResult("当前没有可还原的恢复前备份")
                    } else {
                        val summary = services.backups.inspect(saved)
                        pending = PendingRestore(text = saved, summary = summary, revert = true)
                    }
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Throwable) {
                    latestOnResult(errorMessage(e, ErrorContext.BACKUP))
                } finally {
                    busy = false
                }
            }
        }
    }

    return remember {
        BackupRestoreController(
            launchPicker = { pickAction() },
            launchRevert = { revertAction() },
            busyProvider = { busy || pending != null },
        )
    }
}
