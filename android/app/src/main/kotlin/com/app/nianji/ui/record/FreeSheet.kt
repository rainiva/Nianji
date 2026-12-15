package com.app.nianji.ui.record

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.layout
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import com.app.nianji.domain.LocalDate
import com.app.nianji.presentation.ChapterChoice
import com.app.nianji.presentation.FREE_CARD_HEIGHT
import com.app.nianji.presentation.FREE_EMPTY_LIBRARY
import com.app.nianji.presentation.FreePickerLayout
import com.app.nianji.presentation.FreeSheetFlow
import com.app.nianji.presentation.FreeSheetState
import com.app.nianji.presentation.FreeSheetView
import com.app.nianji.presentation.chapterHeadLabel
import com.app.nianji.presentation.chapterLabel
import com.app.nianji.presentation.freeCardSubtitle
import com.app.nianji.presentation.freeDateSegments
import com.app.nianji.presentation.freeDeleteNote
import com.app.nianji.presentation.freeDeleteTitle
import com.app.nianji.presentation.freePickerColumns
import com.app.nianji.presentation.freePickerLayout
import com.app.nianji.presentation.isLongChapterLibrary
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.components.AutoFitSingleLineText
import com.app.nianji.ui.components.HeaderIconButton
import com.app.nianji.ui.components.LoadFailure
import com.app.nianji.ui.components.NianjiIcon
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.components.NianjiOutlineWideButton
import com.app.nianji.ui.components.NianjiPrimaryButton
import com.app.nianji.ui.components.SheetDeleteConfirm
import com.app.nianji.ui.components.nianjiClickable
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.launch

/** 自由选品面板：自适应 5 列数字格 / 2 列玉牌 / 1 列宽牌 + 已选品目步进 + 素面删除确认。 */
@Composable
fun FreeSheetContent(
    date: LocalDate,
    today: LocalDate,
    session: Int,
    flow: FreeSheetFlow,
    state: FreeSheetState,
    onCreateScripture: (session: Int) -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)
    val reduced = NianjiTheme.reducedMotion
    val scope = rememberCoroutineScope()

    val layout = freePickerLayout(state.chapters, state.segmentUnit, stacked)
    val longTitles = isLongChapterLibrary(state.chapters)
    val selectedChapters = state.chapters.filter { state.counts.containsKey(it.id) }
    val canSave = state.action.enabled && state.view == FreeSheetView.EDIT
    val editorAlpha by animateFloatAsState(
        targetValue = if (state.view == FreeSheetView.CONFIRM_DELETE) 0f else 1f,
        animationSpec = tween(if (reduced) 0 else 180),
        label = "freeEditorAlpha",
    )

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = NianjiDimens.Gutter, end = NianjiDimens.Gutter, top = 24.dp, bottom = 28.dp),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(bottom = NianjiDimens.SpaceS),
            verticalAlignment = Alignment.Top,
        ) {
            if (stacked) {
                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                ) {
                    Text(
                        text = "自由选品",
                        fontFamily = fonts.title,
                        fontSize = NianjiDimens.FsSection,
                        color = colors.text,
                    )
                    Text(
                        text = freeDateSegments(date).joinToString(" "),
                        fontSize = NianjiDimens.FsBody,
                        color = colors.muted,
                    )
                }
            } else {
                Row(
                    modifier = Modifier.weight(1f),
                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                    verticalAlignment = Alignment.Bottom,
                ) {
                    Text(
                        text = "自由选品",
                        fontFamily = fonts.title,
                        fontSize = NianjiDimens.FsSection,
                        color = colors.text,
                    )
                    Text(
                        text = freeDateSegments(date).joinToString(" "),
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
                if (state.existing != null && state.view == FreeSheetView.EDIT) {
                    HeaderIconButton(
                        glyph = NianjiIcons.Trash,
                        contentDescription = "删除当天自由选品",
                        color = colors.muted,
                        enabled = !state.busy,
                        onClick = { flow.requestDelete() },
                    )
                }
                HeaderIconButton(
                    glyph = NianjiIcons.Close,
                    contentDescription = "关闭",
                    color = colors.text,
                    enabled = !state.busy,
                    onClick = { flow.close() },
                )
            }
        }

        Box(
            modifier = Modifier.weight(1f, fill = false).fillMaxWidth(),
            contentAlignment = Alignment.Center,
        ) {
            val confirmingDelete = state.view == FreeSheetView.CONFIRM_DELETE
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .alpha(editorAlpha)
                    .then(if (confirmingDelete) Modifier.clearAndSetSemantics {} else Modifier),
            ) {
                if (state.busy && (state.scriptures.isEmpty() || state.busyText != "正在读取…")) {
                    Text(
                        text = state.busyText,
                        fontSize = NianjiDimens.FsNote,
                        color = colors.muted,
                        modifier = Modifier.padding(bottom = NianjiDimens.SpaceS),
                    )
                }

                if (state.empty) {
                    Text(
                        text = FREE_EMPTY_LIBRARY,
                        fontSize = NianjiDimens.FsBody,
                        color = colors.muted,
                        modifier = Modifier.padding(bottom = NianjiDimens.SpaceM),
                    )
                    NianjiOutlineWideButton(
                        label = "新建经典",
                        icon = NianjiIcons.Plus,
                        onClick = { onCreateScripture(session) },
                    )
                } else if (state.scriptures.isNotEmpty()) {
                    FreeScriptureTabs(
                        state = state,
                        enabled = !state.busy && state.view == FreeSheetView.EDIT,
                        onSelect = { id -> scope.launch { flow.selectScripture(id) } },
                    )

                    Column(
                        modifier = Modifier
                            .weight(1f, fill = false)
                            .fillMaxWidth()
                            .verticalScroll(rememberScrollState()),
                    ) {
                        FreeChapterPicker(
                            chapters = state.chapters,
                            segmentUnit = state.segmentUnit,
                            counts = state.counts,
                            layout = layout,
                            enabled = !state.busy && state.view == FreeSheetView.EDIT,
                            onToggle = { chapterId -> flow.toggle(chapterId) },
                        )

                        FreeSelectedList(
                            selectedChapters = selectedChapters,
                            segmentUnit = state.segmentUnit,
                            longTitles = longTitles,
                            counts = state.counts,
                            enabled = !state.busy && state.view == FreeSheetView.EDIT,
                            onStep = { chapterId, delta -> flow.step(chapterId, delta) },
                        )
                    }

                    val caption = buildAnnotatedString {
                        withStyle(SpanStyle(color = colors.text, fontWeight = FontWeight.Medium)) {
                            append(state.totalText)
                        }
                        withStyle(SpanStyle(color = colors.muted)) {
                            append(" · 不计入顺序通读")
                        }
                    }
                    Text(
                        text = caption,
                        fontSize = if (stacked) NianjiDimens.FsBody else NianjiDimens.FsNote,
                        modifier = Modifier.padding(vertical = NianjiDimens.SpaceM),
                    )

                    NianjiPrimaryButton(
                        label = state.action.label,
                        enabled = canSave,
                        onClick = { scope.launch { flow.primary() } },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }

                if (state.failure != null && state.view != FreeSheetView.CONFIRM_DELETE) {
                    LoadFailure(
                        message = state.failure!!,
                        showRetry = state.canRetry,
                        canRetry = !state.busy,
                        onRetry = { scope.launch { flow.retry() } },
                        modifier = Modifier.padding(top = NianjiDimens.SpaceM),
                    )
                }
            }

            androidx.compose.animation.AnimatedVisibility(
                visible = state.view == FreeSheetView.CONFIRM_DELETE,
                enter = fadeIn(tween(if (reduced) 0 else 180)),
                exit = fadeOut(tween(if (reduced) 0 else 120)),
            ) {
                Column(modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState())) {
                    SheetDeleteConfirm(
                        title = freeDeleteTitle(date, today, state.existingInstances),
                        note = freeDeleteNote(state.existingInstances),
                        canAct = !state.busy,
                        failure = state.failure,
                        onCancel = { flow.cancelDelete() },
                        onConfirm = { scope.launch { flow.confirmDelete() } },
                    )
                }
            }
        }
    }
}

@Composable
private fun FreeScriptureTabs(
    state: FreeSheetState,
    enabled: Boolean,
    onSelect: (String) -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    if (state.scriptures.size == 1) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = NianjiDimens.SpaceXs, bottom = NianjiDimens.SpaceM),
            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
            verticalAlignment = Alignment.Bottom,
        ) {
            Text(
                text = state.scriptures[0].title,
                fontFamily = fonts.name,
                fontSize = NianjiDimens.FsBody,
                fontWeight = FontWeight.Medium,
                color = colors.text,
            )
            Text(
                text = "${state.chapters.size} ${state.segmentUnit}",
                fontSize = NianjiDimens.FsMeta,
                color = colors.muted,
            )
        }
    } else {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(bottom = NianjiDimens.SpaceS),
            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
        ) {
            state.scriptures.forEach { scripture ->
                val selected = state.scriptureId == scripture.id
                Column(
                    modifier = Modifier
                        .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                        .clip(RoundedCornerShape(NianjiDimens.RadiusField))
                        .nianjiClickable(enabled = enabled, role = Role.Tab) { onSelect(scripture.id) }
                        .padding(horizontal = 10.dp, vertical = 6.dp)
                        .semantics {
                            contentDescription = "${scripture.title}，${if (selected) "已选中" else "未选"}"
                        },
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center,
                ) {
                    Text(
                        text = scripture.title,
                        fontFamily = fonts.name,
                        fontSize = NianjiDimens.FsBody,
                        fontWeight = if (selected) FontWeight.Medium else FontWeight.Normal,
                        color = if (selected) colors.text else colors.muted,
                        maxLines = 1,
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Box(
                        modifier = Modifier
                            .width(20.dp)
                            .height(2.dp)
                            .clip(RoundedCornerShape(NianjiDimens.RadiusPill))
                            .background(if (selected) colors.ink else Color.Transparent),
                    )
                }
            }
        }
    }
}

@Composable
private fun FreeChapterPicker(
    chapters: List<ChapterChoice>,
    segmentUnit: String,
    counts: Map<String, Int>,
    layout: FreePickerLayout,
    enabled: Boolean,
    onToggle: (String) -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)
    val cols = freePickerColumns(layout)

    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
    ) {
        chapters.chunked(cols).forEach { row ->
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
            ) {
                row.forEach { chapter ->
                    val selected = counts.containsKey(chapter.id)
                    val spoken = "${chapterLabel(chapter.ordinal, chapter.title, segmentUnit)}，${if (selected) "已选中" else "未选"}"
                    if (layout == FreePickerLayout.COMPACT_GRID) {
                        val shape = RoundedCornerShape(NianjiDimens.RadiusField)
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                                .clip(shape)
                                .background(if (selected) colors.inkSoft else colors.surface)
                                .border(
                                    BorderStroke(0.75.dp, if (selected) colors.inkBorderBtn else colors.cardBorder),
                                    shape = shape,
                                )
                                .nianjiClickable(enabled = enabled, role = Role.Checkbox) { onToggle(chapter.id) }
                                .semantics { contentDescription = spoken },
                            contentAlignment = Alignment.Center,
                        ) {
                            AutoFitSingleLineText(
                                text = chapter.ordinal.toString(),
                                maxFontSize = NianjiDimens.FsBody,
                                minFontSize = NianjiDimens.FsNote,
                                fontWeight = if (selected) FontWeight.Medium else FontWeight.Normal,
                                color = if (selected) colors.ink else colors.text,
                                textAlign = TextAlign.Center,
                            )
                        }
                    } else {
                        val shape = RoundedCornerShape(NianjiDimens.RadiusCard)
                        val subtitle = freeCardSubtitle(chapter, segmentUnit)
                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .defaultMinSize(minHeight = if (stacked) NianjiDimens.MinTouch else FREE_CARD_HEIGHT.dp)
                                .clip(shape)
                                .background(if (selected) colors.inkSoft else colors.surface)
                                .border(
                                    BorderStroke(0.75.dp, if (selected) colors.inkBorderBtn else colors.cardBorder),
                                    shape = shape,
                                )
                                .nianjiClickable(enabled = enabled, role = Role.Checkbox) { onToggle(chapter.id) }
                                .semantics(mergeDescendants = true) { contentDescription = spoken }
                                .padding(horizontal = 12.dp, vertical = 7.dp),
                            verticalArrangement = Arrangement.Center,
                        ) {
                            Text(
                                text = chapterHeadLabel(chapter.ordinal, segmentUnit),
                                fontSize = NianjiDimens.FsMeta,
                                color = if (selected) colors.ink else colors.muted,
                                maxLines = 1,
                            )
                            if (subtitle.isNotEmpty()) {
                                Text(
                                    text = subtitle,
                                    fontFamily = fonts.name,
                                    fontSize = NianjiDimens.FsBody,
                                    fontWeight = if (selected) FontWeight.Medium else FontWeight.Normal,
                                    color = if (selected) colors.ink else colors.text,
                                    maxLines = if (layout == FreePickerLayout.ONE_COLUMN_CARDS) 2 else 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }
                    }
                }
                repeat(cols - row.size) {
                    Spacer(modifier = Modifier.weight(1f))
                }
            }
        }
    }
}

@Composable
private fun FreeSelectedList(
    selectedChapters: List<ChapterChoice>,
    segmentUnit: String,
    longTitles: Boolean,
    counts: Map<String, Int>,
    enabled: Boolean,
    onStep: (String, Int) -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = NianjiDimens.SpaceM),
    ) {
        if (selectedChapters.isEmpty()) {
            Text(
                text = "未选品目",
                fontSize = NianjiDimens.FsBody,
                color = colors.muted,
                modifier = Modifier.padding(vertical = 16.dp),
            )
            return
        }
        selectedChapters.forEachIndexed { index, chapter ->
            val count = counts[chapter.id] ?: 1
            if (index > 0) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(1.dp)
                        .background(colors.rule),
                )
            }
            val labelContent: @Composable (Modifier) -> Unit = { mod ->
                if (longTitles) {
                    Column(
                        modifier = mod,
                        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                    ) {
                        Text(
                            text = chapterHeadLabel(chapter.ordinal, segmentUnit),
                            fontFamily = fonts.name,
                            fontSize = NianjiDimens.FsBody,
                            fontWeight = FontWeight.Medium,
                            color = colors.text,
                        )
                        if (chapter.title.isNotEmpty()) {
                            Text(
                                text = chapter.title,
                                fontSize = NianjiDimens.FsMeta,
                                color = colors.muted,
                                maxLines = if (stacked) 2 else 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                } else {
                    Text(
                        text = chapterLabel(chapter.ordinal, chapter.title, segmentUnit),
                        fontFamily = fonts.name,
                        fontSize = NianjiDimens.FsBody,
                        color = colors.text,
                        maxLines = if (stacked) 3 else 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = mod,
                    )
                }
            }

            val stepperRow: @Composable () -> Unit = {
                val pillShape = RoundedCornerShape(NianjiDimens.RadiusPill)
                Row(
                    modifier = Modifier
                        .clip(pillShape)
                        .background(colors.surface)
                        .border(BorderStroke(0.75.dp, colors.cardBorder), shape = pillShape)
                        .padding(horizontal = 2.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    val canMinus = enabled && count > 1
                    Box(
                        modifier = Modifier
                            .size(if (stacked) NianjiDimens.StepperLarge else NianjiDimens.MinTouch)
                            .clip(CircleShape)
                            .nianjiClickable(enabled = canMinus, role = Role.Button) { onStep(chapter.id, -1) }
                            .semantics {
                                contentDescription = "${chapterLabel(chapter.ordinal, chapter.title, segmentUnit)}减少一次"
                            },
                        contentAlignment = Alignment.Center,
                    ) {
                        NianjiIcon(
                            glyph = NianjiIcons.Minus,
                            size = 16.dp,
                            color = if (canMinus) colors.text else colors.muted,
                        )
                    }
                    Text(
                        text = count.toString(),
                        fontSize = NianjiDimens.FsBody,
                        fontWeight = FontWeight.Medium,
                        color = colors.text,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.widthIn(min = 24.dp),
                    )
                    Box(
                        modifier = Modifier
                            .size(if (stacked) NianjiDimens.StepperLarge else NianjiDimens.MinTouch)
                            .clip(CircleShape)
                            .nianjiClickable(enabled = enabled, role = Role.Button) { onStep(chapter.id, 1) }
                            .semantics {
                                contentDescription = "${chapterLabel(chapter.ordinal, chapter.title, segmentUnit)}增加一次"
                            },
                        contentAlignment = Alignment.Center,
                    ) {
                        NianjiIcon(
                            glyph = NianjiIcons.Plus,
                            size = 16.dp,
                            color = if (enabled) colors.text else colors.muted,
                        )
                    }
                }
            }

            if (stacked) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                ) {
                    labelContent(Modifier.fillMaxWidth())
                    stepperRow()
                }
            } else {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 6.dp),
                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    labelContent(Modifier.weight(1f))
                    stepperRow()
                }
            }
        }
    }
}
