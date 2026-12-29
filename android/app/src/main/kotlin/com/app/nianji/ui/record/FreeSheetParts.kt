package com.app.nianji.ui.record

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.indication
import androidx.compose.foundation.interaction.MutableInteractionSource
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
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.layout
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.app.nianji.presentation.ChapterChoice
import com.app.nianji.presentation.FREE_CARD_HEIGHT
import com.app.nianji.presentation.FreePickerLayout
import com.app.nianji.presentation.FreeSheetState
import com.app.nianji.presentation.chapterHeadLabel
import com.app.nianji.presentation.chapterLabel
import com.app.nianji.presentation.freeCardSubtitle
import com.app.nianji.presentation.freePickerColumns
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.components.AutoFitSingleLineText
import com.app.nianji.ui.components.NianjiIcon
import com.app.nianji.ui.components.NianjiIconGlyph
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.components.NianjiPressIndication
import com.app.nianji.ui.components.compactTouchFrame
import com.app.nianji.ui.components.horizontalFadingEdge
import com.app.nianji.ui.components.nianjiClickable
import com.app.nianji.ui.components.verticalFadingEdge
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme

private val SELECTED_LIST_HEIGHT = 156.dp

@Composable
internal fun FreeScriptureTabs(
    state: FreeSheetState,
    enabled: Boolean,
    onSelect: (String) -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)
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
        val tabScroll = rememberScrollState()
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(bottom = NianjiDimens.SpaceS)
                .layout { measurable, constraints ->
                    if (!constraints.hasBoundedWidth) {
                        val placeable = measurable.measure(constraints)
                        layout(placeable.width, placeable.height) {
                            placeable.placeRelative(0, 0)
                        }
                    } else {
                        val bleed = 10.dp.roundToPx()
                        val expandedWidth = constraints.maxWidth + bleed * 2
                        val placeable = measurable.measure(
                            constraints.copy(minWidth = expandedWidth, maxWidth = expandedWidth),
                        )
                        layout(constraints.maxWidth, placeable.height) {
                            placeable.placeRelative(-bleed, 0)
                        }
                    }
                }
                .horizontalFadingEdge(tabScroll, colors.paper, enabled = !stacked)
                .horizontalScroll(tabScroll),
            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
        ) {
            val reduced = NianjiTheme.reducedMotion
            state.scriptures.forEach { scripture ->
                val selected = state.scriptureId == scripture.id
                val indicatorAlpha by animateFloatAsState(
                    targetValue = if (selected) 1f else 0f,
                    animationSpec = tween(if (reduced) 0 else 160),
                    label = "freeTabIndicatorAlpha",
                )
                Box(
                    modifier = Modifier
                        .defaultMinSize(minHeight = if (stacked) NianjiDimens.MinTouch else NianjiDimens.ButtonHeight)
                        .clip(RoundedCornerShape(NianjiDimens.RadiusPill))
                        .nianjiClickable(enabled = enabled, role = Role.Tab, pill = true) { onSelect(scripture.id) }
                        .padding(horizontal = 10.dp)
                        .semantics {
                            contentDescription = "${scripture.title}，${if (selected) "已选中" else "未选"}"
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = scripture.title,
                        fontFamily = fonts.name,
                        fontSize = NianjiDimens.FsBody,
                        fontWeight = if (selected) FontWeight.Medium else FontWeight.Normal,
                        color = if (selected) colors.text else colors.muted,
                        maxLines = 1,
                        modifier = Modifier.padding(top = 6.dp, bottom = 8.dp),
                    )
                    Box(
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .width(20.dp)
                            .height(2.dp)
                            .alpha(indicatorAlpha)
                            .clip(RoundedCornerShape(NianjiDimens.RadiusPill))
                            .background(colors.ink),
                    )
                }
            }
        }
    }
}

@Composable
internal fun FreeChapterPicker(
    chapters: List<ChapterChoice>,
    segmentUnit: String,
    counts: Map<String, Int>,
    layout: FreePickerLayout,
    gridHeight: Dp,
    gridScroll: ScrollState,
    enabled: Boolean,
    onToggle: (String) -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)
    val cols = freePickerColumns(layout)

    val containerMod = if (stacked) {
        Modifier.fillMaxWidth()
    } else {
        Modifier
            .fillMaxWidth()
            .height(gridHeight)
            .verticalFadingEdge(gridScroll, colors.paper)
            .verticalScroll(gridScroll)
    }

    Column(
        modifier = containerMod,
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
                            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs, Alignment.CenterVertically),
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

@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun FreeSelectedList(
    selectedChapters: List<ChapterChoice>,
    segmentUnit: String,
    longTitles: Boolean,
    counts: Map<String, Int>,
    listScroll: ScrollState,
    revealChapterId: String?,
    onRevealed: () -> Unit,
    enabled: Boolean,
    onStep: (String, Int) -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)

    val listMod = if (stacked) {
        Modifier
            .fillMaxWidth()
            .padding(top = NianjiDimens.SpaceM)
    } else {
        Modifier
            .fillMaxWidth()
            .padding(top = NianjiDimens.SpaceM)
            .height(SELECTED_LIST_HEIGHT)
            .verticalFadingEdge(listScroll, colors.paper)
            .verticalScroll(listScroll)
    }

    LaunchedEffect(stacked, revealChapterId) {
        if (stacked && revealChapterId != null) onRevealed()
    }

    Column(modifier = listMod) {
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
            key(chapter.id) {
                val count = counts[chapter.id] ?: 1
                val requester = remember(chapter.id) { BringIntoViewRequester() }
                LaunchedEffect(revealChapterId, stacked) {
                    if (!stacked && revealChapterId == chapter.id) {
                        withFrameNanos { }
                        requester.bringIntoView()
                        onRevealed()
                    }
                }
                Column(modifier = Modifier.fillMaxWidth().bringIntoViewRequester(requester)) {
                    if (index > 0) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(0.5.dp)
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
                        val canMinus = enabled && count > 1
                        val spokenLabel = chapterLabel(chapter.ordinal, chapter.title, segmentUnit)
                        if (stacked) {
                            Column(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                            ) {
                                Text(
                                    text = count.toString(),
                                    fontSize = NianjiDimens.FsBody,
                                    fontWeight = FontWeight.Medium,
                                    color = colors.text,
                                )
                                Row(
                                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceL),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    FreeStepperButton(
                                        glyph = NianjiIcons.Minus,
                                        description = "${spokenLabel}减少一次",
                                        enabled = canMinus,
                                        stacked = true,
                                        onClick = { onStep(chapter.id, -1) },
                                    )
                                    FreeStepperButton(
                                        glyph = NianjiIcons.Plus,
                                        description = "${spokenLabel}增加一次",
                                        enabled = enabled,
                                        stacked = true,
                                        onClick = { onStep(chapter.id, 1) },
                                    )
                                }
                            }
                        } else {
                            Box(
                                modifier = Modifier
                                    .compactTouchFrame(extraVertical = 6.dp)
                                    .padding(vertical = 6.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Row(
                                    modifier = Modifier
                                        .height(NianjiDimens.ButtonHeight)
                                        .background(colors.surface, shape = pillShape)
                                        .border(BorderStroke(0.75.dp, colors.cardBorder), shape = pillShape)
                                        .padding(horizontal = 2.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    FreeStepperButton(
                                        glyph = NianjiIcons.Minus,
                                        description = "${spokenLabel}减少一次",
                                        enabled = canMinus,
                                        stacked = false,
                                        onClick = { onStep(chapter.id, -1) },
                                    )
                                    Text(
                                        text = count.toString(),
                                        fontSize = NianjiDimens.FsBody,
                                        fontWeight = FontWeight.Medium,
                                        color = colors.text,
                                        textAlign = TextAlign.Center,
                                        modifier = Modifier.widthIn(min = 24.dp),
                                    )
                                    FreeStepperButton(
                                        glyph = NianjiIcons.Plus,
                                        description = "${spokenLabel}增加一次",
                                        enabled = enabled,
                                        stacked = false,
                                        onClick = { onStep(chapter.id, 1) },
                                    )
                                }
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
    }
}

@Composable
private fun FreeStepperButton(
    glyph: NianjiIconGlyph,
    description: String,
    enabled: Boolean,
    stacked: Boolean,
    onClick: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val baseMod = if (stacked) {
        Modifier
            .size(NianjiDimens.StepperLarge)
            .clip(CircleShape)
            .border(BorderStroke(1.dp, colors.control), CircleShape)
            .nianjiClickable(enabled = enabled, role = Role.Button, pill = true, onClick = onClick)
    } else {
        Modifier
            .compactTouchFrame(extraHorizontal = 6.dp, extraVertical = 6.dp)
            .clickable(
                interactionSource = interactionSource,
                indication = null,
                enabled = enabled,
                role = Role.Button,
                onClick = onClick,
            )
            .padding(6.dp)
            .size(NianjiDimens.ButtonHeight)
            .clip(CircleShape)
            .indication(interactionSource, NianjiPressIndication(color = colors.pressWash, pill = true))
    }
    Box(
        modifier = baseMod.semantics { contentDescription = description },
        contentAlignment = Alignment.Center,
    ) {
        NianjiIcon(
            glyph = glyph,
            size = 16.dp,
            color = if (enabled) colors.text else colors.muted,
        )
    }
}
