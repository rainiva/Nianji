package com.app.nianji.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.changedToUpIgnoreConsumed
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch

const val HOLD_DELETE_LABEL: String = "按住删除"
private const val HOLD_DELETE_SHORT_HINT: String = "需按住不松约 1 秒"
private const val HOLD_SLOP_DP: Float = 12f

/** 按真实单调物理时钟计算按住进度（0..1），完全不受系统「移除动画」时长归零影响。 */
internal fun holdProgressFraction(elapsedNanos: Long, durationMs: Long = NianjiDimens.HOLD_DELETE_MS): Float {
    if (durationMs <= 0L) return 1f
    if (elapsedNanos <= 0L) return 0f
    return (elapsedNanos.toDouble() / (durationMs.toDouble() * 1_000_000.0)).toFloat().coerceIn(0f, 1f)
}

/** 检测指针是否仍在按钮包围盒（带轻微抖动容差）之内。 */
internal fun isInsideHoldBounds(position: Offset, bounds: IntSize, slopPx: Float): Boolean =
    position.x >= -slopPx &&
        position.y >= -slopPx &&
        position.x <= bounds.width + slopPx &&
        position.y <= bounds.height + slopPx

/**
 * 按住确认删除进度按钮（朱砂红细边胶囊）：
 * - 使用物理单调时钟（System.nanoTime + withFrameNanos）驱动 1 秒防误触，系统「移除动画」下依然必须实按满 1 秒；
 * - 计时协程绑定在 pointerInput(enabled) 的结构化 coroutineScope 内，enabled 变化、离场、抬手或移出按钮范围均立即取消并清零；
 * - TalkBack 读屏开启时屏蔽长按手势并开放单焦点双击确认，避免手势冲突或无障碍阻断。
 */
@Composable
fun HoldToDeleteButton(
    onConfirm: () -> Unit,
    modifier: Modifier = Modifier,
    label: String = HOLD_DELETE_LABEL,
    enabled: Boolean = true,
    minHeight: Dp = NianjiDimens.WideButtonHeight,
    showHintBelow: Boolean = true,
) {
    val colors = NianjiTheme.colors
    val context = LocalContext.current
    val haptics = rememberNianjiHaptics()
    var holdProgress by remember { mutableFloatStateOf(0f) }
    var shortReleaseHint by remember { mutableStateOf(false) }
    val latestOnConfirm by rememberUpdatedState(onConfirm)
    val latestEnabled by rememberUpdatedState(enabled)
    val stacked = stackedAt(NianjiTheme.fontScale)
    val shape = RoundedCornerShape(NianjiDimens.RadiusPill)

    LaunchedEffect(enabled) {
        if (!enabled) holdProgress = 0f
    }

    Column(
        modifier = modifier.fillMaxWidth(),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = minHeight)
                .clip(shape)
                .border(
                    BorderStroke(
                        width = 1.2.dp,
                        color = if (enabled) colors.danger else colors.danger.copy(alpha = 0.4f),
                    ),
                    shape = shape,
                )
                .drawBehind {
                    val fraction = holdProgress.coerceIn(0f, 1f)
                    if (fraction > 0f) {
                        drawRect(
                            color = colors.dangerWash,
                            size = Size(width = size.width * fraction, height = size.height),
                        )
                    }
                }
                .pointerInput(enabled) {
                    if (!enabled) return@pointerInput
                    val slopPx = HOLD_SLOP_DP.dp.toPx()
                    coroutineScope {
                        awaitEachGesture {
                            val down = awaitFirstDown(requireUnconsumed = false)
                            if (isScreenReaderActive(context)) return@awaitEachGesture
                            shortReleaseHint = false
                            var completed = false
                            var interruptedByParent = false
                            val timerJob = launch {
                                val startNs = System.nanoTime()
                                holdProgress = 0f
                                while (true) {
                                    withFrameNanos { }
                                    val fraction = holdProgressFraction(System.nanoTime() - startNs)
                                    holdProgress = fraction
                                    if (fraction >= 1f) {
                                        completed = true
                                        haptics.perform(NianjiHapticKind.WARNING)
                                        holdProgress = 0f
                                        if (latestEnabled) latestOnConfirm()
                                        break
                                    }
                                }
                            }
                            try {
                                while (timerJob.isActive) {
                                    val event = awaitPointerEvent(PointerEventPass.Main)
                                    val pointer = event.changes.firstOrNull { it.id == down.id }
                                    if (pointer == null ||
                                        pointer.changedToUpIgnoreConsumed() ||
                                        !pointer.pressed ||
                                        !isInsideHoldBounds(pointer.position, size, slopPx)
                                    ) {
                                        break
                                    }
                                    val finalEvent = awaitPointerEvent(PointerEventPass.Final)
                                    val finalPointer = finalEvent.changes.firstOrNull { it.id == down.id }
                                    if (finalPointer == null || finalPointer.isConsumed) {
                                        interruptedByParent = true
                                        break
                                    }
                                }
                            } finally {
                                val aborted = !completed && timerJob.isActive
                                timerJob.cancel()
                                holdProgress = 0f
                                if (aborted && !interruptedByParent && latestEnabled) {
                                    shortReleaseHint = true
                                }
                            }
                        }
                    }
                }
                .semantics(mergeDescendants = true) {
                    role = Role.Button
                    contentDescription = label
                    if (!latestEnabled) disabled()
                    onClick(label = label) {
                        if (latestEnabled && isScreenReaderActive(context)) {
                            haptics.perform(NianjiHapticKind.WARNING)
                            latestOnConfirm()
                            true
                        } else {
                            false
                        }
                    }
                }
                .padding(
                    horizontal = 16.dp,
                    vertical = if (stacked) 12.dp else 0.dp,
                ),
            contentAlignment = Alignment.Center,
        ) {
            AutoFitSingleLineText(
                text = label,
                maxFontSize = NianjiDimens.FsValue,
                minFontSize = NianjiDimens.FsNote,
                fontWeight = FontWeight.Medium,
                color = if (enabled) colors.danger else colors.danger.copy(alpha = 0.45f),
                textAlign = TextAlign.Center,
            )
        }
        if (showHintBelow) {
            AnimatedVisibility(
                visible = shortReleaseHint,
                enter = fadeIn(tween(if (NianjiTheme.reducedMotion) 0 else 150)),
                exit = fadeOut(tween(if (NianjiTheme.reducedMotion) 0 else 100)),
            ) {
                Text(
                    text = HOLD_DELETE_SHORT_HINT,
                    fontSize = NianjiDimens.FsMeta,
                    color = colors.muted,
                    textAlign = TextAlign.Center,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = NianjiDimens.SpaceS),
                )
            }
        }
    }
}

/** 底部轻确认面板正文（归档、取消归档、删除日课、删除经典共用）。 */
@Composable
fun ConfirmSheetBody(
    title: String,
    note: String,
    confirmLabel: String,
    onConfirm: () -> Unit,
    onCancel: () -> Unit,
    modifier: Modifier = Modifier,
    cancelLabel: String = "取消",
    danger: Boolean = false,
    hold: Boolean = false,
    canAct: Boolean = true,
    failure: String? = null,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    Column(
        modifier = modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(start = NianjiDimens.Gutter, end = NianjiDimens.Gutter, top = NianjiDimens.SpaceS, bottom = 20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = title,
            fontFamily = fonts.title,
            fontSize = NianjiDimens.FsSection,
            color = colors.text,
            textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth(),
        )
        Text(
            text = note,
            fontFamily = fonts.body,
            fontSize = NianjiDimens.FsNote,
            color = colors.muted,
            textAlign = TextAlign.Center,
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = NianjiDimens.SpaceS),
        )
        if (failure != null) {
            FieldNote(text = failure, tone = NoteTone.ERROR, topGap = NianjiDimens.SpaceS)
        }
        Spacer(modifier = Modifier.height(NianjiDimens.SpaceL))
        if (hold) {
            Column(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
            ) {
                HoldToDeleteButton(
                    onConfirm = onConfirm,
                    enabled = canAct,
                )
                NianjiSoftButton(
                    label = cancelLabel,
                    onClick = onCancel,
                    fontSize = NianjiDimens.FsValue,
                    enabled = canAct,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        } else {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
            ) {
                if (danger) {
                    NianjiDangerOutlineButton(
                        label = confirmLabel,
                        onClick = onConfirm,
                        enabled = canAct,
                        modifier = Modifier.weight(1f),
                    )
                } else {
                    NianjiPrimaryButton(
                        label = confirmLabel,
                        onClick = onConfirm,
                        fontSize = NianjiDimens.FsBody,
                        enabled = canAct,
                        modifier = Modifier.weight(1f),
                    )
                }
                NianjiSoftButton(
                    label = cancelLabel,
                    onClick = onCancel,
                    enabled = canAct,
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
}

/** 记录面板素面零跳动删除确认正文（数量、分项、顺序通读、自由选品共用）。 */
@Composable
fun SheetDeleteConfirm(
    title: String,
    note: String,
    onConfirm: () -> Unit,
    onCancel: () -> Unit,
    modifier: Modifier = Modifier,
    canAct: Boolean = true,
    failure: String? = null,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(vertical = NianjiDimens.SpaceM),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = title,
            fontFamily = fonts.title,
            fontSize = NianjiDimens.FsSection,
            color = colors.text,
            textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth(),
        )
        Text(
            text = note,
            fontFamily = fonts.body,
            fontSize = NianjiDimens.FsNote,
            color = colors.muted,
            textAlign = TextAlign.Center,
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = NianjiDimens.SpaceS),
        )
        if (failure != null) {
            FieldNote(text = failure, tone = NoteTone.ERROR, topGap = NianjiDimens.SpaceS)
        }
        Spacer(modifier = Modifier.height(NianjiDimens.SpaceL))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
        ) {
            NianjiDangerOutlineButton(
                label = "确认删除",
                onClick = onConfirm,
                enabled = canAct,
                modifier = Modifier.weight(1f),
            )
            NianjiSoftButton(
                label = "取消",
                onClick = onCancel,
                enabled = canAct,
                modifier = Modifier.weight(1f),
            )
        }
    }
}

@Composable
fun NianjiDangerOutlineButton(
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    borderWidth: Dp = 1.2.dp,
) {
    val colors = NianjiTheme.colors
    val stacked = stackedAt(NianjiTheme.fontScale)
    val shape = RoundedCornerShape(NianjiDimens.RadiusPill)
    Box(
        modifier = modifier
            .defaultMinSize(minHeight = NianjiDimens.WideButtonHeight)
            .clip(shape)
            .background(Color.Transparent)
            .border(
                BorderStroke(borderWidth, if (enabled) colors.danger else colors.danger.copy(alpha = 0.4f)),
                shape = shape,
            )
            .nianjiClickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = 16.dp, vertical = if (stacked) 12.dp else 0.dp),
        contentAlignment = Alignment.Center,
    ) {
        AutoFitSingleLineText(
            text = label,
            maxFontSize = NianjiDimens.FsBody,
            minFontSize = NianjiDimens.FsNote,
            fontWeight = FontWeight.Medium,
            color = if (enabled) colors.danger else colors.danger.copy(alpha = 0.45f),
            textAlign = TextAlign.Center,
        )
    }
}
