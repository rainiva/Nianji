package com.app.nianji.ui.record

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import com.app.nianji.domain.LocalDate
import com.app.nianji.presentation.FREE_EMPTY_LIBRARY
import com.app.nianji.presentation.FreePickerLayout
import com.app.nianji.presentation.FreeSheetFlow
import com.app.nianji.presentation.FreeSheetState
import com.app.nianji.presentation.FreeSheetView
import com.app.nianji.presentation.chapterRowCount
import com.app.nianji.presentation.freeCardGridHeight
import com.app.nianji.presentation.freeDateSegments
import com.app.nianji.presentation.freeDeleteNote
import com.app.nianji.presentation.freeDeleteTitle
import com.app.nianji.presentation.freePickerLayout
import com.app.nianji.presentation.isLongChapterLibrary
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.components.HeaderIconButton
import com.app.nianji.ui.components.LoadFailure
import com.app.nianji.ui.components.LocalNianjiSheetDismiss
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.components.NianjiOutlineWideButton
import com.app.nianji.ui.components.NianjiPrimaryButton
import com.app.nianji.ui.components.SheetDeleteConfirm
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiMotion
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlin.math.min

/** 自由选品面板：自适应 5 列数字格 / 2 列玉牌 / 1 列宽牌 + 上下双独立滚动区与渐隐边 + 素面删除确认。 */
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
    val smoothDismiss = LocalNianjiSheetDismiss.current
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

    val gridScroll = rememberScrollState()
    val listScroll = rememberScrollState()
    var revealChapterId by remember(session) { mutableStateOf<String?>(null) }
    val density = LocalDensity.current
    val slideDistancePx = with(density) { 18.dp.toPx() }
    var lastScriptureId by remember(session) { mutableStateOf<String?>(null) }
    var lastScriptureIdx by remember(session) { mutableIntStateOf(-1) }
    val switchSlideX = remember(session) { Animatable(0f) }
    val switchAlpha = remember(session) { Animatable(1f) }

    LaunchedEffect(state.scriptureId) {
        revealChapterId = null
        gridScroll.scrollTo(0)
        listScroll.scrollTo(0)
        val curId = state.scriptureId
        val nextIdx = state.scriptures.indexOfFirst { it.id == curId }
        val prevId = lastScriptureId
        val prevIdx = lastScriptureIdx
        lastScriptureId = curId
        lastScriptureIdx = nextIdx
        if (prevId != null && curId != null && prevId != curId && !reduced) {
            val dir = if (prevIdx >= 0 && nextIdx >= 0 && nextIdx < prevIdx) -1f else 1f
            switchSlideX.snapTo(dir * slideDistancePx)
            switchAlpha.snapTo(0f)
            coroutineScope {
                launch {
                    switchSlideX.animateTo(0f, tween(180, easing = NianjiMotion.SoftOutEasing))
                }
                launch {
                    switchAlpha.animateTo(1f, tween(160, easing = NianjiMotion.SoftOutEasing))
                }
            }
        } else {
            switchSlideX.snapTo(0f)
            switchAlpha.snapTo(1f)
        }
    }

    val gridHeightDp = if (layout == FreePickerLayout.COMPACT_GRID) {
        val raw = chapterRowCount(state.maxChapters) * NianjiDimens.ChipPitch.value - NianjiDimens.SpaceS.value
        min(NianjiDimens.ChipGridHeight.value, raw).dp
    } else {
        freeCardGridHeight(state.chapters.size, layout).dp
    }

    val headerBlock: @Composable () -> Unit = {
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
                    onClick = {
                        if (smoothDismiss != null) smoothDismiss { flow.close() } else flow.close()
                    },
                )
            }
        }
    }

    val deleteConfirmBlock: @Composable () -> Unit = {
        AnimatedVisibility(
            visible = state.view == FreeSheetView.CONFIRM_DELETE,
            enter = fadeIn(tween(if (reduced) 0 else 180)),
            exit = fadeOut(tween(if (reduced) 0 else 120)),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState()),
            ) {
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

    val editorColumn: @Composable () -> Unit = {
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
                        .fillMaxWidth()
                        .graphicsLayer {
                            translationX = switchSlideX.value
                            alpha = switchAlpha.value
                        },
                ) {
                    FreeChapterPicker(
                        chapters = state.chapters,
                        segmentUnit = state.segmentUnit,
                        counts = state.counts,
                        layout = layout,
                        gridHeight = gridHeightDp,
                        gridScroll = gridScroll,
                        enabled = !state.busy && state.view == FreeSheetView.EDIT,
                        onToggle = { chapterId ->
                            if (!state.counts.containsKey(chapterId)) revealChapterId = chapterId
                            flow.toggle(chapterId)
                        },
                    )

                    FreeSelectedList(
                        selectedChapters = selectedChapters,
                        segmentUnit = state.segmentUnit,
                        longTitles = longTitles,
                        counts = state.counts,
                        listScroll = listScroll,
                        revealChapterId = revealChapterId,
                        onRevealed = { revealChapterId = null },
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
    }

    if (stacked) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = NianjiDimens.SpaceS, bottom = 28.dp),
        ) {
            Box(modifier = Modifier.fillMaxWidth().padding(horizontal = NianjiDimens.Gutter)) {
                headerBlock()
            }
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f, fill = false),
                contentAlignment = Alignment.Center,
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .verticalScroll(rememberScrollState(), enabled = state.view != FreeSheetView.CONFIRM_DELETE)
                        .padding(horizontal = NianjiDimens.Gutter),
                ) {
                    editorColumn()
                }
                Box(modifier = Modifier.fillMaxWidth().padding(horizontal = NianjiDimens.Gutter)) {
                    deleteConfirmBlock()
                }
            }
        }
    } else {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = NianjiDimens.Gutter, end = NianjiDimens.Gutter, top = NianjiDimens.SpaceS, bottom = 28.dp),
        ) {
            headerBlock()
            Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                editorColumn()
                deleteConfirmBlock()
            }
        }
    }
}
