package com.app.nianji.ui.history

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.app.nianji.presentation.HistoryRowModel
import com.app.nianji.presentation.ValueTone
import com.app.nianji.presentation.dotSegments
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.components.AutoFitSingleLineText
import com.app.nianji.ui.components.NianjiCardRule
import com.app.nianji.ui.components.NianjiIcon
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.components.nianjiClickable
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * 历史页单行：
 * - 已记录行放在润玉大卡内，左侧圆头细竖签对齐首行楷体中线；长经名配大数字时“已达标”下沉第二行右侧；
 * - 未记录行退回宣纸面平铺，降灰去框配“＋ 记录/补记”轻入口。整行始终是唯一交互与读屏焦点。
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun HistoryRowItem(
    row: HistoryRowModel,
    showTopDivider: Boolean,
    enabled: Boolean,
    onOpen: () -> Unit,
    modifier: Modifier = Modifier,
) {
    if (row.backfill) {
        UnrecordedHistoryRow(row = row, enabled = enabled, onOpen = onOpen, modifier = modifier)
    } else {
        RecordedHistoryRow(
            row = row,
            showTopDivider = showTopDivider,
            enabled = enabled,
            onOpen = onOpen,
            modifier = modifier,
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun RecordedHistoryRow(
    row: HistoryRowModel,
    showTopDivider: Boolean,
    enabled: Boolean,
    onOpen: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val scale = NianjiTheme.fontScale.coerceIn(1f, 2f)
    val stacked = stackedAt(NianjiTheme.fontScale)
    val barHeight = (14f * scale).roundToInt().dp
    val barWidth = (min(3f, 2f + (scale - 1f) * 0.8f) * 10f).roundToInt() / 10f
    val barTopOffset = (4f * scale).roundToInt().dp
    val valueColor = if (row.valueTone == ValueTone.MUTED) colors.muted else colors.text

    Column(modifier = modifier.fillMaxWidth()) {
        if (showTopDivider) {
            NianjiCardRule(insetHorizontal = NianjiDimens.SpaceS)
        }
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                .nianjiClickable(enabled = enabled, role = Role.Button, onClick = onOpen)
                .semantics(mergeDescendants = true) { contentDescription = row.accessibilityText }
                .padding(horizontal = 14.dp, vertical = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
            verticalAlignment = Alignment.Top,
        ) {
            Box(modifier = Modifier.padding(top = barTopOffset)) {
                Box(
                    modifier = Modifier
                        .width(barWidth.dp)
                        .height(barHeight)
                        .clip(RoundedCornerShape(NianjiDimens.RadiusPill))
                        .background(if (row.reached) colors.goldFill else colors.ink),
                )
            }

            Column(modifier = Modifier.weight(1f)) {
                val titleRow: @Composable (Modifier) -> Unit = { mod ->
                    Row(
                        modifier = mod,
                        horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                        verticalAlignment = Alignment.Top,
                    ) {
                        Text(
                            text = row.name,
                            fontFamily = fonts.name,
                            fontSize = NianjiDimens.FsName,
                            color = colors.text,
                            maxLines = if (stacked) 3 else 2,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f, fill = false),
                        )
                        if (row.archivedTag != null) {
                            Text(
                                text = row.archivedTag!!,
                                fontSize = NianjiDimens.FsNote,
                                color = colors.muted,
                            )
                        }
                    }
                }
                val valueRow: @Composable (Modifier) -> Unit = { mod ->
                    Row(
                        modifier = mod,
                        horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        AutoFitSingleLineText(
                            text = row.valueText,
                            maxFontSize = NianjiDimens.FsBody,
                            minFontSize = NianjiDimens.FsNote,
                            fontWeight = FontWeight.Medium,
                            color = valueColor,
                            modifier = Modifier.weight(1f, fill = false),
                        )
                        if (!row.dropReachedTag && row.valueTag != null) {
                            Text(
                                text = row.valueTag!!,
                                fontSize = NianjiDimens.FsNote,
                                color = colors.goldText,
                                maxLines = 1,
                            )
                        }
                        NianjiIcon(glyph = NianjiIcons.Chevron, size = 16.dp, color = colors.muted)
                    }
                }

                if (stacked) {
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                    ) {
                        titleRow(Modifier.fillMaxWidth())
                        valueRow(Modifier.fillMaxWidth())
                    }
                } else {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                        verticalAlignment = Alignment.Top,
                    ) {
                        titleRow(Modifier.weight(1f))
                        valueRow(Modifier.padding(top = 2.dp))
                    }
                }

                val hasSub = row.subNote != null || row.subTrail != null || (row.dropReachedTag && row.valueTag != null)
                if (hasSub) {
                    RecordedRowSubline(row = row, stacked = stacked)
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun RecordedRowSubline(
    row: HistoryRowModel,
    stacked: Boolean,
) {
    val colors = NianjiTheme.colors
    if (stacked) {
        if (row.subHighlight != null) {
            FlowRow(
                modifier = Modifier.fillMaxWidth().padding(top = NianjiDimens.SpaceXs),
                horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
            ) {
                if (row.subNote != null) {
                    Text(text = "${row.subNote} ·", fontSize = NianjiDimens.FsNote, color = colors.muted)
                }
                Text(
                    text = row.subHighlight!!,
                    fontSize = NianjiDimens.FsNote,
                    fontWeight = FontWeight.Medium,
                    color = colors.ink,
                )
            }
        } else if (row.subNote != null) {
            FlowRow(
                modifier = Modifier.fillMaxWidth().padding(top = NianjiDimens.SpaceXs),
                horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                dotSegments(row.subNote!!).forEach { seg ->
                    Text(text = seg, fontSize = NianjiDimens.FsNote, color = colors.muted)
                }
            }
        }
        if (row.subTrail != null) {
            Text(
                text = row.subTrail!!,
                fontSize = NianjiDimens.FsMeta,
                color = colors.muted,
                modifier = Modifier.padding(top = NianjiDimens.SpaceXs),
            )
        }
        if (row.dropReachedTag && row.valueTag != null) {
            Text(
                text = "已达标",
                fontSize = NianjiDimens.FsNote,
                color = colors.goldText,
                modifier = Modifier.padding(top = NianjiDimens.SpaceXs),
            )
        }
    } else if (row.dropReachedTag && row.valueTag != null) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(top = NianjiDimens.SpaceXs),
            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = row.note ?: row.subNote.orEmpty(),
                fontSize = NianjiDimens.FsNote,
                color = colors.muted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            Text(text = "已达标", fontSize = NianjiDimens.FsNote, color = colors.goldText)
        }
    } else {
        Row(
            modifier = Modifier.fillMaxWidth().padding(top = NianjiDimens.SpaceXs),
            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (row.subHighlight != null) {
                Row(
                    modifier = Modifier.weight(1f),
                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (row.subNote != null) {
                        Text(
                            text = row.subNote!!,
                            fontSize = NianjiDimens.FsNote,
                            color = colors.muted,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f, fill = false),
                        )
                        Text(text = "·", fontSize = NianjiDimens.FsNote, color = colors.muted)
                    }
                    Text(
                        text = row.subHighlight!!,
                        fontSize = NianjiDimens.FsNote,
                        fontWeight = FontWeight.Medium,
                        color = colors.ink,
                        maxLines = 1,
                    )
                }
            } else {
                Text(
                    text = row.subNote.orEmpty(),
                    fontSize = NianjiDimens.FsNote,
                    color = colors.muted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
            }
            if (row.subTrail != null) {
                Text(
                    text = row.subTrail!!,
                    fontSize = NianjiDimens.FsMeta,
                    color = colors.muted,
                    maxLines = 1,
                )
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun UnrecordedHistoryRow(
    row: HistoryRowModel,
    enabled: Boolean,
    onOpen: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)

    Column(modifier = modifier.fillMaxWidth()) {
        val leftBlock: @Composable (Modifier) -> Unit = { mod ->
            Column(
                modifier = mod,
                verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
            ) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                    verticalAlignment = Alignment.Top,
                ) {
                    Text(
                        text = row.name,
                        fontFamily = fonts.name,
                        fontSize = NianjiDimens.FsBody,
                        color = colors.muted,
                        maxLines = if (stacked) 3 else 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    if (row.archivedTag != null) {
                        Text(text = row.archivedTag!!, fontSize = NianjiDimens.FsNote, color = colors.muted)
                    }
                }
                if (row.subNote != null) {
                    if (stacked) {
                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                            verticalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            dotSegments(row.subNote!!).forEach { seg ->
                                Text(text = seg, fontSize = NianjiDimens.FsNote, color = colors.muted)
                            }
                        }
                    } else {
                        Text(
                            text = row.subNote!!,
                            fontSize = NianjiDimens.FsNote,
                            color = colors.muted,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.alpha(0.8f),
                        )
                    }
                }
            }
        }
        val actionChip: @Composable (Modifier) -> Unit = { mod ->
            Row(
                modifier = mod,
                horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                NianjiIcon(glyph = NianjiIcons.Plus, size = 13.dp, color = colors.ink)
                Text(
                    text = row.valueText,
                    fontSize = NianjiDimens.FsNote,
                    fontWeight = FontWeight.Medium,
                    color = colors.ink,
                    maxLines = 1,
                )
            }
        }

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                .clip(RoundedCornerShape(NianjiDimens.RadiusField))
                .nianjiClickable(enabled = enabled, role = Role.Button, onClick = onOpen)
                .semantics(mergeDescendants = true) { contentDescription = row.accessibilityText }
                .padding(vertical = 12.dp),
        ) {
            if (stacked) {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                ) {
                    leftBlock(Modifier.fillMaxWidth())
                    actionChip(Modifier)
                }
            } else {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                    verticalAlignment = Alignment.Top,
                ) {
                    leftBlock(Modifier.weight(1f))
                    actionChip(Modifier.padding(top = 2.dp))
                }
            }
        }
        Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(colors.rule))
    }
}
