package com.app.nianji.ui.today

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.app.nianji.presentation.CHROME_MAX_FONT_SCALE
import com.app.nianji.presentation.LunarLines
import com.app.nianji.presentation.TextPart
import com.app.nianji.presentation.TodayHeader
import com.app.nianji.presentation.TodayPreviewHead
import com.app.nianji.presentation.stackedAt
import com.app.nianji.presentation.todayLunarText
import com.app.nianji.ui.components.HeaderIconButton
import com.app.nianji.ui.components.LotusMarkCanvas
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.components.nianjiClickable
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlin.math.min

/** 今日页无框双行页头：首行日期楷体 + 星期/日界前 + 右上加号菜单与设置；次行农历入口 + 莲花与去双分母概览。 */
@Composable
fun TodayHeaderSection(
    header: TodayHeader?,
    previewHead: TodayPreviewHead,
    lunarLines: LunarLines?,
    systemRestoreNotice: String?,
    dismissingNotice: Boolean,
    menuExpanded: Boolean,
    busy: Boolean,
    onMenuExpandedChange: (Boolean) -> Unit,
    onOpenFree: () -> Unit,
    onCreateTask: () -> Unit,
    onOpenNote: () -> Unit,
    onOpenSettings: () -> Unit,
    onOpenMemorials: () -> Unit,
    onDismissRestoreNotice: () -> Unit,
    onHeaderHeight: (Dp) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)
    val density = LocalDensity.current
    val chromeRatio = min(CHROME_MAX_FONT_SCALE, NianjiTheme.fontScale) / NianjiTheme.fontScale

    val titleText = header?.title ?: previewHead.title
    val weekLabel = header?.weekLabel ?: previewHead.weekLabel

    Column(
        modifier = modifier
            .fillMaxWidth()
            .onSizeChanged { sz ->
                val height = with(density) { sz.height.toDp() }
                if (height > 0.dp) onHeaderHeight(height)
            }
            .statusBarsPadding(),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(
                    start = NianjiDimens.TabGutter,
                    end = NianjiDimens.TabGutter,
                    top = 12.dp,
                    bottom = NianjiDimens.SpaceS,
                ),
            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    modifier = Modifier.weight(1f),
                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                    verticalAlignment = Alignment.Bottom,
                ) {
                    Text(
                        text = titleText,
                        fontFamily = fonts.title,
                        fontSize = NianjiDimens.FsTabTitle * chromeRatio,
                        color = colors.text,
                        maxLines = 1,
                    )
                    Text(
                        text = weekLabel,
                        fontSize = NianjiDimens.FsNote * chromeRatio,
                        color = if (header?.beforeCutoff == true) colors.ink else colors.muted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(bottom = 3.dp),
                    )
                }

                Box {
                    HeaderIconButton(
                        glyph = NianjiIcons.Plus,
                        contentDescription = "新增或记录",
                        color = colors.text,
                        enabled = !busy,
                        onClick = { onMenuExpandedChange(true) },
                    )
                    DropdownMenu(
                        expanded = menuExpanded,
                        onDismissRequest = { onMenuExpandedChange(false) },
                        containerColor = colors.surface,
                        shape = RoundedCornerShape(NianjiDimens.RadiusCard),
                        border = BorderStroke(0.75.dp, colors.cardBorder),
                    ) {
                        DropdownMenuItem(
                            text = { Text("自由选品", fontSize = NianjiDimens.FsBody, color = colors.text) },
                            onClick = {
                                onMenuExpandedChange(false)
                                onOpenFree()
                            },
                        )
                        DropdownMenuItem(
                            text = { Text("新建日课", fontSize = NianjiDimens.FsBody, color = colors.text) },
                            onClick = {
                                onMenuExpandedChange(false)
                                onCreateTask()
                            },
                        )
                        DropdownMenuItem(
                            text = { Text("回向与备注", fontSize = NianjiDimens.FsBody, color = colors.text) },
                            onClick = {
                                onMenuExpandedChange(false)
                                onOpenNote()
                            },
                        )
                    }
                }
                HeaderIconButton(
                    glyph = NianjiIcons.Settings,
                    contentDescription = "设置",
                    color = colors.text,
                    enabled = !busy,
                    onClick = onOpenSettings,
                )
            }

            val hasSecondLine = lunarLines != null || (header?.summaryLine != null)
            if (hasSecondLine) {
                val lunarBlock: @Composable (Modifier) -> Unit = { mod ->
                    if (lunarLines != null) {
                        val lunarDisplay = todayLunarText(lunarLines)
                        Box(
                            modifier = mod
                                .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                                .clip(RoundedCornerShape(NianjiDimens.RadiusField))
                                .nianjiClickable(enabled = !busy, role = Role.Button, onClick = onOpenMemorials)
                                .padding(vertical = 4.dp)
                                .semantics { contentDescription = "${lunarLines.spoken}，查看佛菩萨纪念日" },
                            contentAlignment = Alignment.CenterStart,
                        ) {
                            Text(
                                text = lunarDisplay,
                                fontSize = NianjiDimens.FsNote,
                                color = if (lunarLines.marks != null) colors.ink else colors.muted,
                                maxLines = if (stacked) 2 else 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }

                val summaryBlock: @Composable () -> Unit = {
                    if (header != null && header.summaryParts.isNotEmpty()) {
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            if (header.lotus != null) {
                                LotusMarkCanvas(
                                    state = header.lotus!!,
                                    label = header.lotusLabel.orEmpty(),
                                    markSize = 16.dp,
                                    seamColor = colors.paper,
                                )
                            }
                            SummaryPartsText(parts = header.summaryParts)
                        }
                    }
                }

                if (stacked) {
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                    ) {
                        lunarBlock(Modifier.fillMaxWidth())
                        summaryBlock()
                    }
                } else {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        if (lunarLines != null) {
                            lunarBlock(Modifier.weight(1f).padding(end = NianjiDimens.SpaceS))
                        } else {
                            Box(modifier = Modifier.weight(1f))
                        }
                        summaryBlock()
                    }
                }
            }

            if (header?.hint != null) {
                Text(
                    text = header.hint!!,
                    fontSize = NianjiDimens.FsNote,
                    color = colors.muted,
                )
            }
        }

        if (systemRestoreNotice != null) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = NianjiDimens.TabGutter, end = NianjiDimens.TabGutter, bottom = 10.dp)
                    .clip(RoundedCornerShape(NianjiDimens.RadiusField))
                    .background(colors.notice)
                    .padding(start = 12.dp, end = 4.dp, top = 4.dp, bottom = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = systemRestoreNotice,
                    fontSize = NianjiDimens.FsNote,
                    color = colors.muted,
                    modifier = Modifier.weight(1f),
                )
                Box(
                    modifier = Modifier
                        .defaultMinSize(minWidth = NianjiDimens.MinTouch, minHeight = NianjiDimens.MinTouch)
                        .clip(RoundedCornerShape(NianjiDimens.RadiusField))
                        .nianjiClickable(enabled = !dismissingNotice, role = Role.Button, onClick = onDismissRestoreNotice)
                        .padding(horizontal = 8.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = "关闭",
                        fontSize = NianjiDimens.FsNote,
                        color = colors.ink,
                    )
                }
            }
        }
    }
}

@Composable
private fun SummaryPartsText(parts: List<TextPart>) {
    val colors = NianjiTheme.colors
    val text = buildAnnotatedString {
        parts.forEach { part ->
            withStyle(
                SpanStyle(
                    fontWeight = if (part.strong) FontWeight.Medium else FontWeight.Normal,
                    color = when {
                        part.gold -> colors.goldText
                        part.strong -> colors.text
                        else -> colors.muted
                    },
                ),
            ) {
                append(part.text)
            }
        }
    }
    Text(
        text = text,
        fontSize = NianjiDimens.FsNote,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
    )
}
