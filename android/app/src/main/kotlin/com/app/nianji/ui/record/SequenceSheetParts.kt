package com.app.nianji.ui.record

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import com.app.nianji.application.DayTask
import com.app.nianji.domain.LocalDate
import com.app.nianji.presentation.SequenceChapterChip
import com.app.nianji.presentation.SequenceChipState
import com.app.nianji.presentation.SequencePicker
import com.app.nianji.presentation.SequenceSheetState
import com.app.nianji.presentation.parseChapters
import com.app.nianji.presentation.sequenceTitleSegments
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.components.AutoFitSingleLineText
import com.app.nianji.ui.components.HeaderIconButton
import com.app.nianji.ui.components.LocalNianjiSheetDismiss
import com.app.nianji.ui.components.NianjiIcon
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.components.nianjiClickable
import com.app.nianji.ui.components.nianjiInlineActionClickable
import com.app.nianji.ui.components.verticalFadingEdge
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

@Composable
internal fun SequenceHeader(
    task: DayTask,
    date: LocalDate,
    today: LocalDate,
    scriptureTitle: String,
    inImpact: Boolean,
    canDelete: Boolean,
    busy: Boolean,
    onDelete: () -> Unit,
    onClose: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val smoothDismiss = LocalNianjiSheetDismiss.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(bottom = if (inImpact) NianjiDimens.SpaceS else NianjiDimens.SpaceM),
        verticalAlignment = Alignment.Top,
    ) {
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
        ) {
            Text(
                text = sequenceTitleSegments(date, today, task.unit).joinToString(" "),
                fontSize = NianjiDimens.FsNote,
                color = colors.muted,
            )
            Text(
                text = task.name,
                fontFamily = fonts.name,
                fontSize = if (inImpact) NianjiDimens.FsNote else NianjiDimens.FsSection,
                color = if (inImpact) colors.muted else colors.text,
            )
            if (task.name != scriptureTitle) {
                Text(
                    text = scriptureTitle,
                    fontFamily = fonts.name,
                    fontSize = NianjiDimens.FsNote,
                    color = colors.muted,
                )
            }
        }
        Row(
            modifier = Modifier.layout { measurable, constraints ->
                val placeable = measurable.measure(constraints)
                val trim = 12.dp.roundToPx()
                layout((placeable.width - trim).coerceAtLeast(0), (placeable.height - trim).coerceAtLeast(0)) {
                    placeable.placeRelative(0, -trim)
                }
            },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (canDelete) {
                HeaderIconButton(
                    glyph = NianjiIcons.Trash,
                    contentDescription = "删除当天记录",
                    color = colors.muted,
                    enabled = !busy,
                    onClick = onDelete,
                )
            }
            HeaderIconButton(
                glyph = NianjiIcons.Close,
                contentDescription = "关闭",
                color = colors.text,
                enabled = !busy,
                onClick = {
                    if (smoothDismiss != null) smoothDismiss { onClose() } else onClose()
                },
            )
        }
    }
}

@Composable
internal fun SequenceChapterGrid(
    picker: SequencePicker?,
    totalChapters: Int,
    unit: String,
    showNextBook: Boolean,
    userToggleSeq: Int,
    enabled: Boolean,
    hasFailure: Boolean,
    onToggleNextBook: () -> Unit,
    onSelectChip: (SequenceChapterChip) -> Unit,
) {
    val colors = NianjiTheme.colors
    val stacked = stackedAt(NianjiTheme.fontScale)
    val reduced = NianjiTheme.reducedMotion
    val density = LocalDensity.current
    val gridScroll = rememberScrollState()
    var startScrolled by remember { mutableStateOf(false) }

    if (picker == null) {
        if (!hasFailure) {
            val estRows = max(1, (max(1, totalChapters) + 4) / 5)
            val estGridH = min(
                NianjiDimens.ChipGridHeight.value,
                estRows * NianjiDimens.ChipPitch.value - NianjiDimens.SpaceS.value,
            )
            val placeholderH = if (stacked) NianjiDimens.ChipGridHeight
            else (estGridH + NianjiDimens.ButtonHeight.value + NianjiDimens.SpaceS.value).dp
            Box(
                modifier = Modifier.fillMaxWidth().height(placeholderH),
                contentAlignment = Alignment.CenterStart,
            ) {
                Text(text = "正在推算…", fontSize = NianjiDimens.FsBody, color = colors.muted)
            }
        }
        return
    }

    val nextVisible = showNextBook || picker.spansNextBook
    val books = if (nextVisible) picker.books else listOf(picker.books[0])
    val chipPitchPx = with(density) { NianjiDimens.ChipPitch.roundToPx() }
    val needsScroll = !stacked && (nextVisible || picker.chapterCount > 15)

    LaunchedEffect(picker.startBook, picker.startChapter, stacked) {
        if (!startScrolled && !stacked) {
            val startIdx = picker.books[0].chapters.indexOfFirst { it.start }
            if (startIdx >= 0) {
                withFrameNanos { }
                gridScroll.scrollTo((startIdx / 5) * chipPitchPx)
            }
            startScrolled = true
        }
    }

    LaunchedEffect(userToggleSeq) {
        if (userToggleSeq > 0 && showNextBook && !stacked) {
            withFrameNanos { }
            withFrameNanos { }
            val currentRows = (picker.chapterCount + 4) / 5
            val targetPx = ((currentRows - 1).coerceAtLeast(0) * chipPitchPx)
                .coerceAtMost(gridScroll.maxValue)
            if (reduced) gridScroll.scrollTo(targetPx)
            else gridScroll.animateScrollTo(targetPx)
        }
    }

    val startLabel = "第 ${picker.startBook} 部 · 第 ${picker.startChapter} ${unit}起"
    val nextToggleLabel = if (showNextBook) "收起第 ${picker.nextBookNumber} 部" else "+ 续读第 ${picker.nextBookNumber} 部"
    if (stacked) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(bottom = NianjiDimens.SpaceS),
            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
        ) {
            Text(text = startLabel, fontSize = NianjiDimens.FsNote, color = colors.muted)
            if (!picker.spansNextBook) {
                Box(
                    modifier = Modifier
                        .nianjiInlineActionClickable(
                            enabled = enabled,
                            role = Role.Button,
                            expandHorizontal = 8.dp,
                            expandVertical = 6.dp,
                            onClick = onToggleNextBook,
                        ),
                    contentAlignment = Alignment.CenterStart,
                ) {
                    Text(text = nextToggleLabel, fontSize = NianjiDimens.FsNote, color = colors.muted)
                }
            }
        }
    } else {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = 36.dp)
                .padding(bottom = NianjiDimens.SpaceS),
            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = startLabel,
                fontSize = NianjiDimens.FsNote,
                color = colors.muted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            if (!picker.spansNextBook) {
                Box(
                    modifier = Modifier
                        .nianjiInlineActionClickable(
                            enabled = enabled,
                            role = Role.Button,
                            expandHorizontal = 8.dp,
                            expandVertical = 6.dp,
                            onClick = onToggleNextBook,
                        ),
                    contentAlignment = Alignment.CenterEnd,
                ) {
                    Text(text = nextToggleLabel, fontSize = NianjiDimens.FsNote, color = colors.muted, maxLines = 1)
                }
            }
        }
    }

    val gridContainerMod = if (needsScroll) {
        Modifier
            .fillMaxWidth()
            .height(NianjiDimens.ChipGridHeight)
            .verticalFadingEdge(gridScroll, colors.paper)
            .verticalScroll(gridScroll)
    } else {
        Modifier.fillMaxWidth()
    }

    Column(
        modifier = gridContainerMod,
        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
    ) {
        books.forEachIndexed { bookIndex, book ->
            if (bookIndex == 1) {
                Text(
                    text = book.heading,
                    fontSize = NianjiDimens.FsNote,
                    fontWeight = FontWeight.Medium,
                    color = colors.label,
                    modifier = Modifier.padding(top = NianjiDimens.SpaceS),
                )
            }
            book.chapters.chunked(5).forEach { rowChips ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                ) {
                    rowChips.forEach { chip ->
                        val chipShape = RoundedCornerShape(NianjiDimens.RadiusField)
                        val borderWidth = if (chip.end) 1.4.dp else 0.75.dp
                        val bg = if (chip.selected) colors.inkSoft else colors.surface
                        val borderColor = when {
                            chip.end -> colors.ink
                            chip.selected -> colors.inkBorderBtn
                            else -> colors.cardBorder
                        }
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                                .alpha(if (chip.state == SequenceChipState.READ) 0.38f else 1f)
                                .clip(chipShape)
                                .background(bg)
                                .border(BorderStroke(borderWidth, borderColor), shape = chipShape)
                                .nianjiClickable(
                                    enabled = chip.state != SequenceChipState.READ && enabled,
                                    role = Role.Button,
                                    onClick = { onSelectChip(chip) },
                                )
                                .semantics { contentDescription = chip.accessibility },
                            contentAlignment = Alignment.Center,
                        ) {
                            AutoFitSingleLineText(
                                text = chip.ordinal.toString(),
                                maxFontSize = NianjiDimens.FsBody,
                                minFontSize = NianjiDimens.FsNote,
                                fontWeight = if (chip.selected) FontWeight.Medium else FontWeight.Normal,
                                color = if (chip.selected) colors.ink else colors.text,
                                textAlign = TextAlign.Center,
                            )
                        }
                    }
                    repeat(5 - rowChips.size) {
                        Spacer(modifier = Modifier.weight(1f))
                    }
                }
            }
        }
    }
}

@Composable
internal fun SequenceSummaryAndStepper(
    task: DayTask,
    state: SequenceSheetState,
    enabled: Boolean,
    onChangeText: (String) -> Unit,
    onStep: (Int) -> Unit,
) {
    val colors = NianjiTheme.colors
    val fontScale = NianjiTheme.fontScale
    val stacked = stackedAt(fontScale)
    val parsedError = parseChapters(state.quantityText, task.actual != null).error
    var inputFocused by remember { mutableStateOf(false) }
    val summaryMinH = if (stacked) {
        0.dp
    } else {
        max(44, ceil((NianjiDimens.FsValue.value + NianjiDimens.FsNote.value) * fontScale * 1.35f + NianjiDimens.SpaceXs.value).toInt()).dp
    }
    val stepperHeight = if (stacked) {
        max(44, (NianjiDimens.FsValue.value * fontScale + 30f).roundToInt()).dp
    } else {
        44.dp
    }

    val summaryContent: @Composable (Modifier) -> Unit = { mod ->
        Column(
            modifier = mod.defaultMinSize(minHeight = summaryMinH),
            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs, Alignment.CenterVertically),
        ) {
            when {
                parsedError != null -> Text(
                    text = parsedError,
                    fontSize = NianjiDimens.FsNote,
                    color = colors.danger,
                    maxLines = if (stacked) 3 else 1,
                    overflow = TextOverflow.Ellipsis,
                )
                state.value != null && state.value != 0 -> {
                    val range = state.picker?.range.orEmpty()
                    val finished = state.picker?.finished
                    val rangeText = buildAnnotatedString {
                        withStyle(SpanStyle(fontWeight = FontWeight.Medium, color = colors.text)) { append(range) }
                        if (!finished.isNullOrEmpty()) {
                            withStyle(
                                SpanStyle(
                                    fontSize = NianjiDimens.FsNote,
                                    fontWeight = FontWeight.Medium,
                                    color = colors.goldText,
                                ),
                            ) { append(" · $finished") }
                        }
                    }
                    Text(
                        text = rangeText,
                        fontSize = NianjiDimens.FsValue,
                        maxLines = if (stacked) 2 else 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = state.picker?.titles.orEmpty(),
                        fontSize = NianjiDimens.FsNote,
                        color = colors.muted,
                        maxLines = if (stacked) 2 else 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                else -> Text(
                    text = "点选品目或填写${task.unit}数",
                    fontSize = NianjiDimens.FsNote,
                    color = colors.muted,
                )
            }
        }
    }

    val stepperContent: @Composable () -> Unit = {
        val pillShape = RoundedCornerShape(NianjiDimens.RadiusPill)
        val canMinus = enabled && (state.value ?: 0) > 1
        Row(
            modifier = Modifier
                .defaultMinSize(minHeight = stepperHeight)
                .clip(pillShape)
                .background(colors.surface)
                .border(BorderStroke(1.dp, if (inputFocused) colors.ink else colors.cardBorder), shape = pillShape)
                .padding(horizontal = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .size(width = 40.dp, height = 44.dp)
                    .clip(CircleShape)
                    .nianjiClickable(enabled = canMinus, role = Role.Button) { onStep(-1) }
                    .semantics { contentDescription = "减少一${task.unit}" },
                contentAlignment = Alignment.Center,
            ) {
                NianjiIcon(glyph = NianjiIcons.Minus, size = 18.dp, color = if (canMinus) colors.text else colors.muted)
            }
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    BasicTextField(
                        value = state.quantityText,
                        onValueChange = { if (enabled) onChangeText(it) },
                        enabled = enabled,
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        textStyle = LocalTextStyle.current.copy(
                            fontSize = NianjiDimens.FsValue,
                            fontWeight = FontWeight.Medium,
                            textAlign = TextAlign.Center,
                            color = colors.text,
                            fontFamily = NianjiTheme.fonts.body,
                        ),
                        cursorBrush = SolidColor(colors.ink),
                        modifier = Modifier
                            .width(if (stacked) (42f * min(1.6f, fontScale)).roundToInt().dp else 42.dp)
                            .onFocusChanged { inputFocused = it.isFocused },
                    )
                    Box(
                        modifier = Modifier
                            .width(30.dp)
                            .height(1.dp)
                            .background(if (inputFocused) colors.ink else colors.rule),
                    )
                }
                Text(text = task.unit, fontSize = NianjiDimens.FsNote, color = colors.muted)
            }
            Box(
                modifier = Modifier
                    .size(width = 40.dp, height = 44.dp)
                    .clip(CircleShape)
                    .nianjiClickable(enabled = enabled, role = Role.Button) { onStep(1) }
                    .semantics { contentDescription = "增加一${task.unit}" },
                contentAlignment = Alignment.Center,
            ) {
                NianjiIcon(glyph = NianjiIcons.Plus, size = 18.dp, color = if (enabled) colors.text else colors.muted)
            }
        }
    }

    if (stacked) {
        Column(modifier = Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceM)) {
            summaryContent(Modifier.fillMaxWidth())
            stepperContent()
        }
    } else {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceM),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            summaryContent(Modifier.weight(1f))
            stepperContent()
        }
    }
}
