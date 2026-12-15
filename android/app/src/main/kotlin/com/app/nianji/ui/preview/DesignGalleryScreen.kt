package com.app.nianji.ui.preview

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.app.nianji.application.RowVersion
import com.app.nianji.domain.FontScale
import com.app.nianji.domain.FontStyle
import com.app.nianji.presentation.CircleRow
import com.app.nianji.presentation.LotusState
import com.app.nianji.presentation.QuickUndo
import com.app.nianji.presentation.RowCircles
import com.app.nianji.presentation.UNIT_CHOICES
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.components.ActionRow
import com.app.nianji.ui.components.ConfirmSheetBody
import com.app.nianji.ui.components.CountCirclesCanvas
import com.app.nianji.ui.components.EdgeFog
import com.app.nianji.ui.components.FieldLabel
import com.app.nianji.ui.components.FieldNote
import com.app.nianji.ui.components.FogEdge
import com.app.nianji.ui.components.HeaderIconButton
import com.app.nianji.ui.components.LinkRow
import com.app.nianji.ui.components.LoadFailure
import com.app.nianji.ui.components.LotusMarkCanvas
import com.app.nianji.ui.components.MoreSettingsRow
import com.app.nianji.ui.components.NianjiCard
import com.app.nianji.ui.components.NianjiCardRule
import com.app.nianji.ui.components.NianjiCompactOutlineButton
import com.app.nianji.ui.components.NianjiHapticKind
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.components.NianjiModalSheet
import com.app.nianji.ui.components.NianjiOutlineWideButton
import com.app.nianji.ui.components.NianjiPrimaryButton
import com.app.nianji.ui.components.NianjiTextField
import com.app.nianji.ui.components.NoteTone
import com.app.nianji.ui.components.QuickUndoBar
import com.app.nianji.ui.components.SegmentOption
import com.app.nianji.ui.components.SegmentSwitch
import com.app.nianji.ui.components.SheetHeader
import com.app.nianji.ui.components.UnitChip
import com.app.nianji.ui.components.rememberNianjiHaptics
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme

/** Phase 2 视觉与交互验收页，Phase 3 将替换为三标签主壳。 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun DesignGalleryScreen(
    darkTheme: Boolean,
    onDarkThemeChange: (Boolean) -> Unit,
    fontStyle: FontStyle,
    onFontStyleChange: (FontStyle) -> Unit,
    fontScale: FontScale,
    onFontScaleChange: (FontScale) -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)
    val density = LocalDensity.current
    val haptics = rememberNianjiHaptics()
    val scrollState = rememberScrollState()
    var headerHeight by remember { mutableStateOf(88.dp) }
    var nameInput by remember { mutableStateOf("阿弥陀佛") }
    var unitSelected by remember { mutableStateOf("声") }
    var moreOpen by remember { mutableStateOf(false) }
    var showConfirmSheet by remember { mutableStateOf(false) }
    var showUndo by remember { mutableStateOf(true) }
    var statusNote by remember { mutableStateOf<String?>(null) }

    val partialCircles = remember {
        RowCircles(
            segments = listOf(CircleRow(0, listOf(1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 0.5, 0.0, 0.0, 0.0))),
            overflowText = null,
        )
    }
    val reachedSubtaskCircles = remember {
        RowCircles(
            segments = listOf(
                CircleRow(0, listOf(1.0, 1.0, 1.0)),
                CircleRow(3, listOf(1.0, 1.0)),
            ),
            overflowText = "+400 声",
        )
    }
    val sampleUndo = remember {
        QuickUndo(
            taskId = "demo-1",
            date = "2026-04-15",
            version = RowVersion("r1", 1),
            name = "普门品",
            amountText = "3 遍",
        )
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
                .padding(horizontal = NianjiDimens.TabGutter)
                .padding(top = headerHeight + 8.dp, bottom = 96.dp),
            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceM),
        ) {
            NianjiCard {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                ) {
                    FieldLabel(title = "外观")
                    SegmentSwitch(
                        options = listOf(
                            SegmentOption("浅色", "LIGHT"),
                            SegmentOption("深色", "DARK"),
                        ),
                        selected = if (darkTheme) "DARK" else "LIGHT",
                        onSelect = { onDarkThemeChange(it == "DARK") },
                        compact = true,
                    )
                    FieldLabel(title = "字体")
                    SegmentSwitch(
                        options = listOf(
                            SegmentOption("默认", FontStyle.STANDARD.name),
                            SegmentOption("楷体", FontStyle.KAI.name),
                            SegmentOption("黑体", FontStyle.SANS.name),
                        ),
                        selected = fontStyle.name,
                        onSelect = { onFontStyleChange(FontStyle.valueOf(it)) },
                        compact = true,
                    )
                    FieldLabel(title = "大小")
                    SegmentSwitch(
                        options = listOf(
                            SegmentOption("标准", FontScale.STANDARD.name),
                            SegmentOption("大", FontScale.LARGE.name),
                            SegmentOption("最大", FontScale.MAXIMUM.name),
                        ),
                        selected = if (fontScale == FontScale.SYSTEM) FontScale.STANDARD.name else fontScale.name,
                        onSelect = { onFontScaleChange(FontScale.valueOf(it)) },
                        compact = true,
                    )
                }
            }

            NianjiCard {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 14.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(
                        modifier = Modifier.weight(1f),
                        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                    ) {
                        Text(
                            text = "三档莲花",
                            fontFamily = fonts.name,
                            fontSize = NianjiDimens.FsName,
                            color = colors.text,
                        )
                        Text(
                            text = "未记录 · 已有记录 · 全部达标",
                            fontSize = NianjiDimens.FsMeta,
                            color = colors.muted,
                        )
                    }
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        LotusMarkCanvas(state = LotusState.EMPTY, markSize = 28.dp, seamColor = colors.surface)
                        LotusMarkCanvas(state = LotusState.PARTIAL, markSize = 28.dp, seamColor = colors.surface)
                        LotusMarkCanvas(state = LotusState.FULL, markSize = 28.dp, seamColor = colors.surface)
                    }
                }
            }

            NianjiCard {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "阿弥陀佛",
                            fontFamily = fonts.name,
                            fontSize = NianjiDimens.FsName,
                            color = colors.text,
                        )
                        Text(
                            text = "1,950 / 3,000 声",
                            fontSize = NianjiDimens.FsBody,
                            color = colors.text,
                        )
                    }
                    CountCirclesCanvas(circles = partialCircles, reached = false, animate = true)
                    Text(
                        text = "每圈 300 声",
                        fontSize = NianjiDimens.FsMeta,
                        color = colors.muted,
                    )
                }
            }

            NianjiCard(backgroundColor = colors.surfaceDone) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "早晚课",
                            fontFamily = fonts.name,
                            fontSize = NianjiDimens.FsName,
                            color = colors.text,
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs)) {
                            Text(text = "2,400 声", fontSize = NianjiDimens.FsBody, color = colors.text)
                            Text(
                                text = "· 已达标",
                                fontSize = NianjiDimens.FsNote,
                                fontWeight = FontWeight.Medium,
                                color = colors.goldText,
                            )
                        }
                    }
                    CountCirclesCanvas(circles = reachedSubtaskCircles, reached = true, animate = true)
                    if (stacked) {
                        Column(verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS)) {
                            Text(text = "早课 1,200 · 晚课 1,200", fontSize = NianjiDimens.FsNote, color = colors.muted)
                            NianjiCompactOutlineButton(
                                label = "记 3,000 声",
                                minHeight = NianjiDimens.TodayButtonHeight,
                                minWidth = NianjiDimens.TodayButtonMinWidth,
                                onClick = {
                                    haptics.perform(NianjiHapticKind.CONFIRM)
                                    showUndo = true
                                },
                            )
                        }
                    } else {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = "早课 1,200 · 晚课 1,200",
                                fontSize = NianjiDimens.FsNote,
                                color = colors.muted,
                                modifier = Modifier.weight(1f),
                            )
                            NianjiCompactOutlineButton(
                                label = "记 3,000 声",
                                minHeight = NianjiDimens.TodayButtonHeight,
                                minWidth = NianjiDimens.TodayButtonMinWidth,
                                onClick = {
                                    haptics.perform(NianjiHapticKind.CONFIRM)
                                    showUndo = true
                                },
                            )
                        }
                    }
                }
            }

            NianjiCard {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                ) {
                    FieldLabel(title = "名称", optional = false)
                    NianjiTextField(
                        value = nameInput,
                        onValueChange = { nameInput = it },
                        placeholder = "请填写名称",
                    )
                    FieldNote(text = "单位只改显示的名称，不会换算已经记下的数", tone = NoteTone.INFO)
                    FieldLabel(title = "单位", modifier = Modifier.padding(top = NianjiDimens.SpaceXs))
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                    ) {
                        UNIT_CHOICES.forEach { u ->
                            UnitChip(label = u, selected = unitSelected == u, onSelect = { unitSelected = u })
                        }
                    }
                    MoreSettingsRow(
                        expanded = moreOpen,
                        note = "开始日期 · 长期目标 · 重复周期",
                        onToggle = { moreOpen = !moreOpen },
                    )
                    if (moreOpen) {
                        FieldNote(text = "只影响之后的新记录，已有记录的日期不变。", tone = NoteTone.HELP)
                    }
                }
            }

            NianjiCard {
                LinkRow(title = "日课管理", detail = "3 项", onOpen = { statusNote = "已打开日课管理" })
                NianjiCardRule()
                LinkRow(title = "经典", detail = "2 部", onOpen = { statusNote = "已打开经典" })
            }

            statusNote?.let { noteText ->
                LoadFailure(
                    message = noteText,
                    showRetry = true,
                    onRetry = { statusNote = null },
                )
            }

            NianjiOutlineWideButton(
                label = "打开按住删除确认面板",
                icon = NianjiIcons.Trash,
                onClick = { showConfirmSheet = true },
            )
            NianjiPrimaryButton(
                label = "今日记为 3,000 $unitSelected",
                onClick = {
                    haptics.perform(NianjiHapticKind.CONFIRM)
                    showUndo = true
                },
                modifier = Modifier.fillMaxWidth(),
            )
            ActionRow(
                title = "归档日课",
                note = "不再出现在今日页，历史与统计保留",
                onOpen = { showConfirmSheet = true },
            )
            Spacer(modifier = Modifier.height(8.dp))
        }

        // 顶部宣纸页头 + 动态测量高度驱动渐进羽化雾
        Box(modifier = Modifier.fillMaxWidth().align(Alignment.TopCenter)) {
            EdgeFog(
                edge = FogEdge.TOP,
                active = scrollState.value > 4,
                height = headerHeight + NianjiDimens.FogTail,
            )
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .onSizeChanged { sz ->
                        val next = with(density) { sz.height.toDp() }
                        if (next > 0.dp) headerHeight = next
                    }
                    .statusBarsPadding()
                    .padding(horizontal = NianjiDimens.TabGutter, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "4月15日",
                        fontFamily = fonts.title,
                        fontSize = NianjiDimens.FsTabTitle,
                        color = colors.text,
                    )
                    Text(
                        text = "周三 · 农历二月廿八 · 十斋日",
                        fontSize = NianjiDimens.FsNote,
                        color = colors.muted,
                    )
                }
                HeaderIconButton(
                    glyph = NianjiIcons.Plus,
                    contentDescription = "新建",
                    onClick = { showConfirmSheet = true },
                )
                HeaderIconButton(
                    glyph = NianjiIcons.Settings,
                    contentDescription = "设置",
                    onClick = { onDarkThemeChange(!darkTheme) },
                )
            }
        }

        if (showUndo) {
            Box(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .navigationBarsPadding()
                    .padding(horizontal = NianjiDimens.TabGutter, vertical = 16.dp),
            ) {
                QuickUndoBar(
                    undo = sampleUndo,
                    onUndo = {
                        haptics.perform(NianjiHapticKind.LIGHT)
                        showUndo = false
                        statusNote = "已撤销"
                    },
                )
            }
        }

        if (showConfirmSheet) {
            NianjiModalSheet(
                onDismissRequest = { showConfirmSheet = false },
                containerColor = colors.surface,
            ) {
                SheetHeader(
                    title = "删除确认",
                    onClose = { showConfirmSheet = false },
                    showDelete = true,
                    onDelete = {},
                    modifier = Modifier.padding(start = NianjiDimens.Gutter, end = NianjiDimens.Gutter, top = 20.dp),
                )
                ConfirmSheetBody(
                    title = "删除「阿弥陀佛」？",
                    note = "30 天的记录将一并删除，无法恢复",
                    confirmLabel = "确认删除",
                    danger = true,
                    hold = true,
                    onConfirm = {
                        showConfirmSheet = false
                        statusNote = "按住 1 秒已确认"
                    },
                    onCancel = { showConfirmSheet = false },
                )
            }
        }
    }
}

@Preview(showBackground = true, name = "宣纸浅色", widthDp = 360, heightDp = 780)
@Composable
private fun DesignGalleryLightPreview() {
    NianjiTheme(darkTheme = false) {
        DesignGalleryScreen(
            darkTheme = false,
            onDarkThemeChange = {},
            fontStyle = FontStyle.STANDARD,
            onFontStyleChange = {},
            fontScale = FontScale.STANDARD,
            onFontScaleChange = {},
        )
    }
}

@Preview(showBackground = true, name = "夜墨深色", widthDp = 360, heightDp = 780)
@Composable
private fun DesignGalleryDarkPreview() {
    NianjiTheme(darkTheme = true) {
        DesignGalleryScreen(
            darkTheme = true,
            onDarkThemeChange = {},
            fontStyle = FontStyle.KAI,
            onFontStyleChange = {},
            fontScale = FontScale.STANDARD,
            onFontScaleChange = {},
        )
    }
}
