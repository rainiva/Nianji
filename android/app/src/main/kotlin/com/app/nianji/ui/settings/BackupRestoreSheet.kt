package com.app.nianji.ui.settings

import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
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
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.components.AutoFitSingleLineText
import com.app.nianji.ui.components.NianjiHapticKind
import com.app.nianji.ui.components.NianjiPageHeader
import com.app.nianji.ui.components.nianjiClickable
import com.app.nianji.ui.components.nianjiSpringOverscroll
import com.app.nianji.ui.components.rememberNianjiHaptics
import com.app.nianji.ui.components.rememberNianjiSpringOverscroll
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

@Stable
internal data class PendingRestore(
    val token: Long,
    val text: String,
    val summary: BackupSummary,
    val revert: Boolean,
)

@Stable
class BackupRestoreController internal constructor(
    private val launchPicker: () -> Unit,
    private val launchRevert: () -> Unit,
    private val confirmAction: (onFinished: () -> Unit) -> Unit,
    private val cancelAction: (expectedToken: Long?) -> Unit,
    private val busyProvider: () -> Boolean,
    private val restoringProvider: () -> Boolean,
    private val pendingProvider: () -> PendingRestore?,
    private val failureProvider: () -> String?,
) {
    val isBusy: Boolean
        get() = busyProvider()

    val isRestoring: Boolean
        get() = restoringProvider()

    internal val pending: PendingRestore?
        get() = pendingProvider()

    internal val failure: String?
        get() = failureProvider()

    fun pickBackupFile() = launchPicker()
    fun openRevertConfirm() = launchRevert()
    internal fun confirmRestore(onFinished: () -> Unit) = confirmAction(onFinished)
    internal fun cancelConfirm(expectedToken: Long? = null) = cancelAction(expectedToken)
}

/**
 * 全站共用的 SAF 备份恢复控制器：
 * 单协程读文件并 inspect、重入受 busy 互斥保护、成功后推入独立整页确认（与鸿蒙 RestoreConfirmPage 一致）；
 * 恢复完成（含 promotePending）后同步最新外观设置并广播版本，杜绝竞态漏刷。
 */
@Composable
fun rememberBackupRestoreController(
    container: AppContainer,
    services: AppServices,
    onOpenConfirm: () -> Unit,
    onResultMessage: (String) -> Unit,
    onRestoredSuccess: () -> Unit = {},
): BackupRestoreController {
    val haptics = rememberNianjiHaptics()
    val scope = rememberCoroutineScope()
    val latestOnOpenConfirm by rememberUpdatedState(onOpenConfirm)
    val latestOnResult by rememberUpdatedState(onResultMessage)
    val latestOnSuccess by rememberUpdatedState(onRestoredSuccess)

    var pending by remember { mutableStateOf<PendingRestore?>(null) }
    var nextToken by remember { mutableStateOf(1L) }
    var loading by remember { mutableStateOf(false) }
    var restoring by remember { mutableStateOf(false) }
    var failure by remember { mutableStateOf<String?>(null) }

    val openLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument(),
    ) { uri: Uri? ->
        if (uri == null || loading || restoring) return@rememberLauncherForActivityResult
        scope.launch {
            loading = true
            failure = null
            try {
                val text = services.backupStore.readUserFile(uri.toString())
                val summary = services.backups.inspect(text)
                pending = PendingRestore(token = nextToken++, text = text, summary = summary, revert = false)
                latestOnOpenConfirm()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                latestOnResult(errorMessage(e, ErrorContext.BACKUP))
            } finally {
                loading = false
            }
        }
    }

    val pickAction by rememberUpdatedState {
        if (!loading && !restoring && pending == null) {
            openLauncher.launch(arrayOf("application/json", "text/plain", "*/*"))
        }
    }
    val revertAction by rememberUpdatedState {
        if (!loading && !restoring && pending == null) {
            scope.launch {
                loading = true
                failure = null
                try {
                    val saved = services.backupStore.readBeforeRestore()
                    if (saved == null) {
                        latestOnResult("当前没有可还原的恢复前备份")
                    } else {
                        val summary = services.backups.inspect(saved)
                        pending = PendingRestore(token = nextToken++, text = saved, summary = summary, revert = true)
                        latestOnOpenConfirm()
                    }
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Throwable) {
                    latestOnResult(errorMessage(e, ErrorContext.BACKUP))
                } finally {
                    loading = false
                }
            }
        }
    }
    val confirmAction by rememberUpdatedState { onFinished: () -> Unit ->
        val active = pending ?: return@rememberUpdatedState
        if (restoring || active.text.isEmpty()) return@rememberUpdatedState
        restoring = true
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
                onFinished()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                failure = errorMessage(e, ErrorContext.BACKUP)
            } finally {
                restoring = false
            }
        }
    }
    val cancelAction by rememberUpdatedState { expectedToken: Long? ->
        if (!restoring && (expectedToken == null || pending?.token == expectedToken)) {
            pending = null
            failure = null
        }
    }

    return remember {
        BackupRestoreController(
            launchPicker = { pickAction() },
            launchRevert = { revertAction() },
            confirmAction = { onFinished -> confirmAction(onFinished) },
            cancelAction = { expectedToken -> cancelAction(expectedToken) },
            busyProvider = { loading || restoring || pending != null },
            restoringProvider = { restoring },
            pendingProvider = { pending },
            failureProvider = { failure },
        )
    }
}

/** 独立整页备份恢复确认（1:1 复刻鸿蒙 RestoreConfirmPage：宣纸底 + 24dp 段距 + 朱砂红空心描边主钮 + 透明取消）。 */
@Composable
fun RestoreConfirmScreen(
    services: AppServices,
    controller: BackupRestoreController,
    onBack: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val stacked = stackedAt(NianjiTheme.fontScale)
    val active = controller.pending
    val restoring = controller.isRestoring
    val failure = controller.failure
    val scrollState = rememberScrollState()
    val overscroll = rememberNianjiSpringOverscroll()
    val pillShape = RoundedCornerShape(NianjiDimens.RadiusPill)

    val ownedToken = remember { active?.token }

    fun cancelAndExit() {
        if (!restoring) {
            controller.cancelConfirm(ownedToken)
            onBack()
        }
    }

    BackHandler(enabled = restoring) {}

    DisposableEffect(ownedToken) {
        onDispose {
            if (!controller.isRestoring && ownedToken != null) {
                controller.cancelConfirm(ownedToken)
            }
        }
    }

    val title = if (active?.revert == true) "还原到恢复前" else "从备份恢复"
    val offsetMinutes = remember(active?.summary?.exportedAt) { services.clock.localOffsetMinutes() }
    val lines = remember(active?.summary, offsetMinutes) {
        if (active != null) restoreSummary(active.summary, offsetMinutes) else emptyList()
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.paper),
    ) {
        NianjiPageHeader(
            title = title,
            canBack = !restoring,
            onBack = { cancelAndExit() },
        )
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
                .clipToBounds(),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .nianjiSpringOverscroll(overscroll)
                    .verticalScroll(scrollState)
                    .navigationBarsPadding()
                    .padding(start = NianjiDimens.Gutter, end = NianjiDimens.Gutter, top = 24.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceL),
            ) {
                lines.forEach { line ->
                    Text(
                        text = line,
                        fontSize = NianjiDimens.FsBody,
                        color = colors.text,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                if (failure != null) {
                    Text(
                        text = failure,
                        fontSize = NianjiDimens.FsBody,
                        color = colors.danger,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                val canConfirm = !restoring && active != null && active.text.isNotEmpty()
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .defaultMinSize(minHeight = NianjiDimens.WideButtonHeight)
                        .clip(pillShape)
                        .background(Color.Transparent)
                        .border(
                            BorderStroke(1.dp, if (canConfirm) colors.danger else colors.danger.copy(alpha = 0.45f)),
                            shape = pillShape,
                        )
                        .nianjiClickable(enabled = canConfirm, role = Role.Button) {
                            controller.confirmRestore(onFinished = onBack)
                        }
                        .padding(horizontal = 16.dp, vertical = if (stacked) 12.dp else 0.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    AutoFitSingleLineText(
                        text = restoreButtonLabel(active?.revert == true, restoring),
                        maxFontSize = NianjiDimens.FsBody,
                        minFontSize = NianjiDimens.FsNote,
                        color = if (canConfirm) colors.danger else colors.danger.copy(alpha = 0.45f),
                        textAlign = TextAlign.Center,
                    )
                }
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                        .clip(pillShape)
                        .background(Color.Transparent)
                        .nianjiClickable(enabled = !restoring, role = Role.Button) {
                            cancelAndExit()
                        }
                        .padding(horizontal = 16.dp, vertical = if (stacked) 12.dp else 0.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    AutoFitSingleLineText(
                        text = "取消",
                        maxFontSize = NianjiDimens.FsBody,
                        minFontSize = NianjiDimens.FsNote,
                        color = if (!restoring) colors.muted else colors.muted.copy(alpha = 0.45f),
                        textAlign = TextAlign.Center,
                    )
                }
            }
        }
    }
}
