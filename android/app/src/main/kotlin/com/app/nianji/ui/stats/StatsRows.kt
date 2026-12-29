package com.app.nianji.ui.stats

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.indication
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.zIndex
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupProperties
import com.app.nianji.presentation.CHROME_MAX_FONT_SCALE
import com.app.nianji.presentation.StatsListRow
import com.app.nianji.presentation.StatsListRowKind
import com.app.nianji.presentation.StatsPageModel
import com.app.nianji.presentation.TextPart
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.components.AutoFitSingleLineText
import com.app.nianji.ui.components.NianjiCardRule
import com.app.nianji.ui.components.NianjiIcon
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.components.NianjiPressIndication
import com.app.nianji.ui.components.compactTouchFrame
import com.app.nianji.ui.components.nianjiClickable
import com.app.nianji.ui.components.nianjiFlatRowClickable
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlin.math.min

/** 统计页双行页头（大标题 + 「回顾与报数」胶囊入口 + 记录天/全达标天与口径气泡）。 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun StatsHeaderSection(
    model: StatsPageModel?,
    showExplanation: Boolean,
    onToggleExplanation: () -> Unit,
    onDismissExplanation: () -> Unit,
    onOpenReview: () -> Unit,
    onHeaderHeight: (Dp) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)
    val density = LocalDensity.current
    val chromeRatio = min(CHROME_MAX_FONT_SCALE, NianjiTheme.fontScale) / NianjiTheme.fontScale
    val reviewShape = RoundedCornerShape(NianjiDimens.RadiusPill)

    Column(
        modifier = modifier
            .fillMaxWidth()
            .onSizeChanged { sz -> onHeaderHeight(with(density) { sz.height.toDp() }) }
            .statusBarsPadding()
            .padding(
                start = NianjiDimens.TabGutter,
                end = NianjiDimens.TabGutter,
                top = 12.dp,
                bottom = NianjiDimens.SpaceS,
            ),
        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = NianjiDimens.MinTouch),
            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            AutoFitSingleLineText(
                text = "统计",
                maxFontSize = NianjiDimens.FsTabTitle * chromeRatio,
                minFontSize = NianjiDimens.FsSection * chromeRatio,
                fontFamily = fonts.title,
                color = colors.text,
                modifier = Modifier.weight(1f),
            )
            val reviewInteraction = remember { MutableInteractionSource() }
            val reviewIndication = remember(colors.pressWash) {
                NianjiPressIndication(color = colors.pressWash, pill = true)
            }
            val reviewTouchExtraV = if (stacked) 0.dp else 6.dp
            Box(
                modifier = Modifier
                    .compactTouchFrame(extraVertical = reviewTouchExtraV)
                    .clickable(
                        role = Role.Button,
                        interactionSource = reviewInteraction,
                        indication = null,
                        onClick = onOpenReview,
                    )
                    .semantics(mergeDescendants = true) { contentDescription = "回顾与报数" }
                    .padding(vertical = reviewTouchExtraV),
                contentAlignment = Alignment.Center,
            ) {
                Row(
                    modifier = Modifier
                        .defaultMinSize(minHeight = if (stacked) NianjiDimens.MinTouch else NianjiDimens.ButtonHeight)
                        .clip(reviewShape)
                        .background(colors.surface)
                        .border(BorderStroke(0.75.dp, colors.cardBorder), reviewShape)
                        .indication(reviewInteraction, reviewIndication)
                        .padding(
                            start = 12.dp,
                            end = 10.dp,
                            top = if (stacked) 6.dp else 0.dp,
                            bottom = if (stacked) 6.dp else 0.dp,
                        ),
                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    AutoFitSingleLineText(
                        text = "回顾与报数",
                        maxFontSize = NianjiDimens.FsNote * chromeRatio,
                        minFontSize = NianjiDimens.FsMeta * chromeRatio,
                        color = colors.text,
                    )
                    NianjiIcon(glyph = NianjiIcons.Chevron, size = 14.dp, color = colors.muted, fixed = true)
                }
            }
        }

        if (model != null) {
            val infoBtn: @Composable (Modifier) -> Unit = { btnModifier ->
                val infoInteraction = remember { MutableInteractionSource() }
                val infoIndication = remember(colors.pressWash) {
                    NianjiPressIndication(color = colors.pressWash, pill = true)
                }
                var anchorScreenCenterX by remember { mutableFloatStateOf(Float.NaN) }
                Box(
                    modifier = btnModifier.onGloballyPositioned { coords ->
                        anchorScreenCenterX = coords.localToScreen(Offset(coords.size.width / 2f, 0f)).x
                    },
                ) {
                    Box(
                        modifier = Modifier
                            .layout { measurable, _ ->
                                val touchPx = NianjiDimens.MinTouch.roundToPx()
                                val placeable = measurable.measure(Constraints.fixed(touchPx, touchPx))
                                val layoutW = 28.dp.roundToPx()
                                val layoutH = 24.dp.roundToPx()
                                layout(layoutW, layoutH) {
                                    placeable.placeRelative(
                                        x = (layoutW - placeable.width) / 2,
                                        y = (layoutH - placeable.height) / 2,
                                    )
                                }
                            }
                            .clickable(
                                role = Role.Button,
                                interactionSource = infoInteraction,
                                indication = null,
                                onClick = onToggleExplanation,
                            )
                            .semantics { contentDescription = "口径说明" },
                        contentAlignment = Alignment.Center,
                    ) {
                        Box(
                            modifier = Modifier
                                .defaultMinSize(minWidth = 24.dp, minHeight = 24.dp)
                                .clip(CircleShape)
                                .indication(infoInteraction, infoIndication),
                            contentAlignment = Alignment.Center,
                        ) {
                            NianjiIcon(glyph = NianjiIcons.Info, size = 15.dp, color = colors.muted)
                        }
                    }
                    if (showExplanation) {
                        val popupOffsetY = with(density) { 26.dp.roundToPx() }
                        Popup(
                            alignment = Alignment.TopStart,
                            offset = IntOffset(0, popupOffsetY),
                            onDismissRequest = onDismissExplanation,
                            properties = PopupProperties(focusable = true),
                        ) {
                            StatsExplanationPopup(
                                model = model,
                                anchorScreenCenterX = anchorScreenCenterX,
                            )
                        }
                    }
                }
            }

            if (stacked) {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                ) {
                    FlowRow(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                    ) {
                        model.daysSegments.forEach { segment ->
                            Text(
                                text = partsAnnotated(segment, colors.text, colors.muted),
                                fontSize = NianjiDimens.FsNote,
                                modifier = Modifier.align(Alignment.CenterVertically),
                            )
                        }
                        infoBtn(Modifier.align(Alignment.CenterVertically))
                    }
                    if (model.goldSummaryText.isNotEmpty()) {
                        Text(
                            text = model.goldSummaryText,
                            fontSize = NianjiDimens.FsNote,
                            color = colors.goldText,
                        )
                    }
                }
            } else {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(
                        modifier = Modifier.weight(1f),
                        horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = partsAnnotated(model.daysText, colors.text, colors.muted),
                            fontSize = NianjiDimens.FsNote,
                        )
                        infoBtn(Modifier)
                    }
                    if (model.goldSummaryText.isNotEmpty()) {
                        Text(
                            text = model.goldSummaryText,
                            fontSize = NianjiDimens.FsNote,
                            color = colors.goldText,
                            maxLines = 1,
                        )
                    }
                }
            }
        } else {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = 24.dp)
                    .alpha(0f)
                    .clearAndSetSemantics {},
                contentAlignment = Alignment.CenterStart,
            ) {
                Text(text = "记录 0 天", fontSize = NianjiDimens.FsNote)
            }
        }
    }
}

private fun partsAnnotated(parts: List<TextPart>, strongColor: Color, mutedColor: Color) =
    buildAnnotatedString {
        parts.forEach { part ->
            withStyle(
                SpanStyle(
                    color = if (part.strong) strongColor else mutedColor,
                    fontWeight = if (part.strong) FontWeight.Medium else FontWeight.Normal,
                ),
            ) {
                append(part.text)
            }
        }
    }

@Composable
private fun StatsExplanationPopup(
    model: StatsPageModel,
    anchorScreenCenterX: Float,
) {
    val colors = NianjiTheme.colors
    val dark = NianjiTheme.dark
    val density = LocalDensity.current
    val arrowHeight = 7.dp
    val arrowHalfWidthPx = with(density) { 7.dp.toPx() }
    val cornerRadiusPx = with(density) { NianjiDimens.RadiusCard.toPx() }
    val cardShape = RoundedCornerShape(NianjiDimens.RadiusCard)
    var bubbleScreenLeftX by remember { mutableFloatStateOf(Float.NaN) }
    val measured = !bubbleScreenLeftX.isNaN()

    Box(
        modifier = Modifier
            .alpha(if (measured) 1f else 0f)
            .padding(
                start = NianjiDimens.TabGutter,
                end = NianjiDimens.TabGutter,
                top = 2.dp,
                bottom = 12.dp,
            ),
    ) {
        Box(
            modifier = Modifier
                .widthIn(max = 280.dp)
                .onGloballyPositioned { coords ->
                    bubbleScreenLeftX = coords.localToScreen(Offset.Zero).x
                },
        ) {
            Box(modifier = Modifier.graphicsLayer {}) {
                Column(
                    modifier = Modifier
                        .padding(top = arrowHeight)
                        .heightIn(max = 420.dp)
                        .shadow(
                            elevation = if (dark) 12.dp else 10.dp,
                            shape = cardShape,
                            ambientColor = colors.shadow,
                            spotColor = colors.shadow,
                        )
                        .clip(cardShape)
                        .background(colors.surface)
                        .verticalScroll(rememberScrollState())
                        .padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceM),
                ) {
                    model.explanation.forEach { item ->
                        Column(verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs)) {
                            Text(text = item.term, fontSize = NianjiDimens.FsNote, color = colors.ink)
                            Text(
                                text = item.text,
                                fontSize = NianjiDimens.FsNote,
                                color = colors.text,
                                lineHeight = (NianjiDimens.FsNote.value * 1.6f).sp,
                            )
                        }
                    }
                    Text(
                        text = model.explanationNote,
                        fontSize = NianjiDimens.FsNote,
                        color = colors.muted,
                        lineHeight = (NianjiDimens.FsNote.value * 1.6f).sp,
                        modifier = Modifier
                            .fillMaxWidth()
                            .drawBehind {
                                drawLine(
                                    color = colors.control,
                                    start = Offset(0f, 0f),
                                    end = Offset(size.width, 0f),
                                    strokeWidth = 0.5.dp.toPx(),
                                )
                            }
                            .padding(top = NianjiDimens.SpaceS),
                    )
                }
            }

            // 独立顶层实心圆润尖角（底边微下探 1.5dp 与下方凸圆角卡片无缝衔接，保证 API 26-36 全版本卡片硬件阴影稳定）。
            Canvas(
                modifier = Modifier
                    .matchParentSize()
                    .zIndex(1f),
            ) {
                val arrowH = arrowHeight.toPx()
                val minCenter = cornerRadiusPx + arrowHalfWidthPx + 2f
                val maxCenter = (size.width - cornerRadiusPx - arrowHalfWidthPx - 2f).coerceAtLeast(minCenter)
                val rawCenter = if (!anchorScreenCenterX.isNaN() && !bubbleScreenLeftX.isNaN()) {
                    anchorScreenCenterX - bubbleScreenLeftX
                } else {
                    minCenter
                }
                val tipX = rawCenter.coerceIn(minCenter, maxCenter)
                val overlap = 1.5.dp.toPx()
                val path = Path().apply {
                    moveTo(tipX - arrowHalfWidthPx, arrowH + overlap)
                    lineTo(tipX - arrowHalfWidthPx, arrowH)
                    quadraticTo(tipX - arrowHalfWidthPx * 0.25f, arrowH * 0.45f, tipX, 0f)
                    quadraticTo(tipX + arrowHalfWidthPx * 0.25f, arrowH * 0.45f, tipX + arrowHalfWidthPx, arrowH)
                    lineTo(tipX + arrowHalfWidthPx, arrowH + overlap)
                    close()
                }
                drawPath(path = path, color = colors.surface)
            }
        }
    }
}

/** 润玉汇总大卡内单条活跃日课行。 */
@Composable
internal fun StatsTaskRowView(
    row: StatsListRow,
    showRule: Boolean,
    onOpen: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)
    val spoken = listOf(row.title, row.value, row.note, row.noteGoldTag).filter { it.isNotEmpty() }.joinToString("，")
    val mainColor = if (row.muted) colors.muted else colors.text

    Column(modifier = Modifier.fillMaxWidth()) {
        if (showRule) NianjiCardRule(insetHorizontal = 16.dp)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                .nianjiClickable(role = Role.Button, onClick = onOpen)
                .semantics(mergeDescendants = true) { contentDescription = spoken }
                .padding(start = 16.dp, end = 12.dp, top = 14.dp, bottom = 14.dp),
            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (stacked) {
                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                ) {
                    Text(text = row.title, fontFamily = fonts.name, fontSize = NianjiDimens.FsName, color = mainColor, maxLines = 3)
                    AutoFitSingleLineText(
                        text = row.value,
                        maxFontSize = NianjiDimens.FsValue,
                        minFontSize = NianjiDimens.FsNote,
                        fontWeight = if (row.muted) FontWeight.Normal else FontWeight.Medium,
                        color = mainColor,
                    )
                    if (row.note.isNotEmpty()) {
                        row.note.split(" · ").forEach { part ->
                            Text(
                                text = part,
                                fontSize = NianjiDimens.FsNote,
                                color = if (row.noteGold) colors.goldText else colors.muted,
                            )
                        }
                        if (row.noteGoldTag.isNotEmpty()) {
                            Text(text = row.noteGoldTag, fontSize = NianjiDimens.FsNote, color = colors.goldText)
                        }
                    }
                }
            } else {
                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                ) {
                    Text(
                        text = row.title,
                        fontFamily = fonts.name,
                        fontSize = NianjiDimens.FsName,
                        color = mainColor,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    if (row.note.isNotEmpty()) {
                        val noteText = buildAnnotatedString {
                            withStyle(SpanStyle(color = if (row.noteGold) colors.goldText else colors.muted)) {
                                append(row.note)
                            }
                            if (row.noteGoldTag.isNotEmpty()) {
                                withStyle(SpanStyle(color = colors.muted)) { append(" · ") }
                                withStyle(SpanStyle(color = colors.goldText)) { append(row.noteGoldTag) }
                            }
                        }
                        Text(
                            text = noteText,
                            fontSize = NianjiDimens.FsNote,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
                Text(
                    text = row.value,
                    fontSize = NianjiDimens.FsValue,
                    fontWeight = if (row.muted) FontWeight.Normal else FontWeight.Medium,
                    color = mainColor,
                    maxLines = 1,
                )
            }
            NianjiIcon(glyph = NianjiIcons.Chevron, size = 18.dp, color = colors.muted)
        }
    }
}

/** 汇总大卡下方退回宣纸面平铺的次级入口行（独立各品次数表 / 已归档收纳）。 */
@Composable
internal fun StatsSecondaryRowView(
    row: StatsListRow,
    showBottomRule: Boolean,
    onOpen: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val spoken = if (row.kind == StatsListRowKind.ARCHIVED) {
        listOf(row.title, row.value).filter { it.isNotEmpty() }.joinToString("，")
    } else {
        listOf(row.title, row.note).filter { it.isNotEmpty() }.joinToString("，")
    }

    Column(modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                .nianjiFlatRowClickable(role = Role.Button, onClick = onOpen)
                .semantics(mergeDescendants = true) { contentDescription = spoken }
                .padding(vertical = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (row.kind == StatsListRowKind.ARCHIVED) {
                Text(
                    text = row.title,
                    fontSize = NianjiDimens.FsBody,
                    color = colors.muted,
                    modifier = Modifier.weight(1f),
                )
                if (row.value.isNotEmpty()) {
                    Text(text = row.value, fontSize = NianjiDimens.FsNote, color = colors.muted)
                }
            } else {
                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                ) {
                    Text(text = row.title, fontFamily = fonts.name, fontSize = NianjiDimens.FsName, color = colors.text)
                    if (row.note.isNotEmpty()) {
                        Text(text = row.note, fontSize = NianjiDimens.FsNote, color = colors.muted)
                    }
                }
            }
            NianjiIcon(glyph = NianjiIcons.Chevron, size = 18.dp, color = colors.muted)
        }
        if (showBottomRule) {
            Box(modifier = Modifier.fillMaxWidth().height(0.5.dp).background(colors.rule))
        }
    }
}
