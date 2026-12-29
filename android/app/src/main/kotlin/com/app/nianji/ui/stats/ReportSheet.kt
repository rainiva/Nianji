package com.app.nianji.ui.stats

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.RangeFreeItem
import com.app.nianji.domain.RangeTaskItem
import com.app.nianji.infrastructure.copyPlainTextToClipboard
import com.app.nianji.presentation.CLIPBOARD_COPY_FAILED
import com.app.nianji.presentation.formatReportText
import com.app.nianji.presentation.grouped
import com.app.nianji.presentation.rangeTaskRowText
import com.app.nianji.ui.components.FieldNote
import com.app.nianji.ui.components.NianjiHapticKind
import com.app.nianji.ui.components.NianjiIcon
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.components.NianjiPrimaryButton
import com.app.nianji.ui.components.NoteTone
import com.app.nianji.ui.components.SheetHeader
import com.app.nianji.ui.components.nianjiFlatRowClickable
import com.app.nianji.ui.components.rememberNianjiHaptics
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme

/**
 * 半屏「报数纸笺」：顶部实时纯文本预览笺 + 中部可勾选各项日课与自由选品（自由选品默认不勾选）
 * + 底部固定通栏主按钮「复制报数文字」写入系统剪贴板。
 */
@Composable
fun ReportSheetContent(
    from: LocalDate,
    to: LocalDate,
    tasks: List<RangeTaskItem>,
    freeScriptures: List<RangeFreeItem>,
    onCopied: () -> Unit,
    onClose: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val context = LocalContext.current
    val haptics = rememberNianjiHaptics()
    val maxSheetHeight = (LocalConfiguration.current.screenHeightDp * 0.85f).dp

    var selectedTaskIds by remember(from, to) {
        mutableStateOf(tasks.map { it.taskId }.toSet())
    }
    var selectedFreeIds by remember(from, to) {
        mutableStateOf(emptySet<String>())
    }
    var copyFailure by remember(from, to) { mutableStateOf<String?>(null) }

    val pickedTasks = remember(tasks, selectedTaskIds) { tasks.filter { it.taskId in selectedTaskIds } }
    val pickedFree = remember(freeScriptures, selectedFreeIds) { freeScriptures.filter { it.scriptureId in selectedFreeIds } }
    val previewText = remember(from, to, pickedTasks, pickedFree) {
        formatReportText(from, to, pickedTasks, pickedFree)
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(max = maxSheetHeight)
            .padding(
                start = NianjiDimens.Gutter,
                end = NianjiDimens.Gutter,
                top = NianjiDimens.SpaceS,
                bottom = NianjiDimens.SpaceL,
            ),
    ) {
        SheetHeader(title = "报数纸笺", onClose = onClose)

        Column(
            modifier = Modifier
                .weight(1f, fill = false)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceM),
        ) {
            val previewShape = RoundedCornerShape(NianjiDimens.RadiusCard)
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(previewShape)
                    .background(colors.paper)
                    .border(BorderStroke(0.75.dp, colors.cardBorder), previewShape)
                    .padding(NianjiDimens.SpaceM),
            ) {
                Text(
                    text = previewText.ifEmpty { "请至少勾选一项要报数的日课或自由选品" },
                    fontSize = NianjiDimens.FsBody,
                    color = if (previewText.isEmpty()) colors.muted else colors.text,
                    lineHeight = (NianjiDimens.FsBody.value * 1.6f).sp,
                )
            }

            if (tasks.isNotEmpty()) {
                Column(modifier = Modifier.fillMaxWidth()) {
                    Text(
                        text = "日课",
                        fontSize = NianjiDimens.FsMeta,
                        color = colors.muted,
                        modifier = Modifier.padding(bottom = NianjiDimens.SpaceXs),
                    )
                    tasks.forEachIndexed { index, item ->
                        val checked = item.taskId in selectedTaskIds
                        ReportCheckRowView(
                            title = item.name,
                            summary = rangeTaskRowText(item).value,
                            checked = checked,
                            showRule = index > 0,
                            onToggle = {
                                copyFailure = null
                                selectedTaskIds = if (checked) selectedTaskIds - item.taskId else selectedTaskIds + item.taskId
                            },
                        )
                    }
                }
            }

            if (freeScriptures.isNotEmpty()) {
                Column(modifier = Modifier.fillMaxWidth()) {
                    Text(
                        text = "自由选品",
                        fontSize = NianjiDimens.FsMeta,
                        color = colors.muted,
                        modifier = Modifier.padding(bottom = NianjiDimens.SpaceXs),
                    )
                    freeScriptures.forEachIndexed { index, item ->
                        val checked = item.scriptureId in selectedFreeIds
                        ReportCheckRowView(
                            title = "${item.title}自由选品",
                            summary = "${grouped(item.instances)} ${item.segmentUnit}次",
                            checked = checked,
                            showRule = index > 0,
                            onToggle = {
                                copyFailure = null
                                selectedFreeIds = if (checked) {
                                    selectedFreeIds - item.scriptureId
                                } else {
                                    selectedFreeIds + item.scriptureId
                                }
                            },
                        )
                    }
                }
            }

            FieldNote(text = copyFailure, tone = NoteTone.ERROR, topGap = NianjiDimens.SpaceXs)
        }

        NianjiPrimaryButton(
            label = "复制报数文字",
            fontSize = NianjiDimens.FsBody,
            enabled = previewText.isNotEmpty(),
            disabledBackgroundColor = colors.rule,
            onClick = {
                if (previewText.isEmpty()) return@NianjiPrimaryButton
                val ok = copyPlainTextToClipboard(context, "念迹报数", previewText)
                if (ok) {
                    haptics.perform(NianjiHapticKind.CONFIRM)
                    onCopied()
                } else {
                    copyFailure = CLIPBOARD_COPY_FAILED
                }
            },
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = NianjiDimens.SpaceS),
        )
    }
}

@Composable
private fun ReportCheckRowView(
    title: String,
    summary: String,
    checked: Boolean,
    showRule: Boolean,
    onToggle: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val boxShape = RoundedCornerShape(NianjiDimens.RadiusField)

    Column(modifier = Modifier.fillMaxWidth()) {
        if (showRule) Box(modifier = Modifier.fillMaxWidth().height(0.5.dp).background(colors.rule))
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                .nianjiFlatRowClickable(role = Role.Checkbox, onClick = onToggle)
                .semantics(mergeDescendants = true) {
                    contentDescription = "$title，$summary，${if (checked) "已勾选" else "未勾选"}"
                }
                .padding(vertical = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .size(20.dp)
                    .clip(boxShape)
                    .background(if (checked) colors.inkFill else Color.Transparent)
                    .then(
                        if (checked) Modifier
                        else Modifier.border(BorderStroke(1.dp, colors.control), boxShape),
                    ),
                contentAlignment = Alignment.Center,
            ) {
                if (checked) {
                    NianjiIcon(glyph = NianjiIcons.Check, size = 13.dp, color = colors.onInk, fixed = true)
                }
            }
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
            ) {
                Text(
                    text = title,
                    fontFamily = fonts.name,
                    fontSize = NianjiDimens.FsName,
                    color = colors.text,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(text = summary, fontSize = NianjiDimens.FsNote, color = colors.muted)
            }
        }
    }
}
