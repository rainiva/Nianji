package com.app.nianji.ui.stats

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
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
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import com.app.nianji.application.StatsView
import com.app.nianji.infrastructure.AppContainer
import com.app.nianji.infrastructure.AppServices
import com.app.nianji.presentation.ErrorContext
import com.app.nianji.presentation.LatestRead
import com.app.nianji.presentation.StatsPageModel
import com.app.nianji.presentation.errorMessage
import com.app.nianji.presentation.grouped
import com.app.nianji.presentation.pondScrollSceneWidth
import com.app.nianji.presentation.stackedAt
import com.app.nianji.presentation.statsPage
import com.app.nianji.ui.components.LoadFailure
import com.app.nianji.ui.components.NianjiIcon
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.components.NianjiPageHeader
import com.app.nianji.ui.components.nianjiClickable
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * 独立整屏「莲池画卷」：纯净页头「莲池」+ 上下 3:5 黄金居中留白 + 4 项及以上横向漫游长卷（初始居中主峰）
 * + 点花或点远景归档小莲浮出底部润玉小笺直入详情。
 */
@Composable
fun LotusPondScreen(
    container: AppContainer,
    services: AppServices,
    onBack: () -> Unit,
    onOpenTask: (String) -> Unit,
    onOpenArchived: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val reduced = NianjiTheme.reducedMotion
    val density = LocalDensity.current
    val scope = rememberCoroutineScope()
    val horizontalScroll = rememberScrollState()

    val dataVersion by container.dataVersion.collectAsState()
    val foregroundTick by container.foregroundTick.collectAsState()

    val reader = remember { LatestRead<StatsView>() }
    var model by remember { mutableStateOf<StatsPageModel?>(null) }
    var failure by remember { mutableStateOf<String?>(null) }
    var selectedTaskId by remember { mutableStateOf("") }
    var farSelected by remember { mutableStateOf(false) }
    var viewportWidth by remember { mutableStateOf(390.dp) }
    var viewportHeight by remember { mutableStateOf(780.dp) }
    var headerHeight by remember { mutableStateOf(96.dp) }
    var centeredKey by remember { mutableStateOf("") }

    suspend fun reloadSuspend() {
        failure = null
        try {
            val view = reader.read { current ->
                if (current()) services.stats.overview() else null
            } ?: return
            val next = statsPage(view)
            model = next
            if (selectedTaskId.isNotEmpty() && next.pondLotuses.none { it.taskId == selectedTaskId }) {
                selectedTaskId = ""
            }
            if (farSelected && next.archived.isEmpty()) {
                farSelected = false
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            failure = errorMessage(e, ErrorContext.LOAD)
        }
    }

    LaunchedEffect(dataVersion, foregroundTick) {
        reloadSuspend()
    }

    val currentModel = model
    val pondHeight = min(
        280f,
        max(256f, (viewportHeight.value - headerHeight.value - 130f) * 0.44f),
    ).roundToInt().dp
    val sceneW = if (currentModel != null) {
        pondScrollSceneWidth(
            currentModel.pondLotuses.size,
            viewportWidth.value.toDouble(),
            pondHeight.value.toDouble(),
        )
    } else {
        viewportWidth.value.toDouble()
    }
    val canScrollHorizontally = currentModel != null &&
        currentModel.pondLotuses.size >= 4 &&
        sceneW > viewportWidth.value + 1.0
    val centerKey = if (canScrollHorizontally) {
        "${currentModel!!.pondLotuses.size}|${viewportWidth.value.roundToInt()}|${pondHeight.value.roundToInt()}"
    } else {
        ""
    }
    val expectedMaxPx = with(density) { max(0.0, sceneW - viewportWidth.value).dp.toPx().roundToInt() }
    LaunchedEffect(canScrollHorizontally, centerKey, horizontalScroll.maxValue, expectedMaxPx) {
        if (!canScrollHorizontally) {
            centeredKey = ""
        } else if (centerKey.isNotEmpty() &&
            centerKey != centeredKey &&
            horizontalScroll.maxValue > 2 &&
            abs(horizontalScroll.maxValue - expectedMaxPx) <= 6
        ) {
            centeredKey = centerKey
            horizontalScroll.scrollTo((horizontalScroll.maxValue * 0.5f).roundToInt())
        }
    }

    val selectedItem = currentModel?.pondLotuses?.firstOrNull { it.taskId == selectedTaskId }
    val singleArchived = if (currentModel != null && farSelected && currentModel.archived.size == 1) {
        currentModel.archived[0]
    } else {
        null
    }
    val multiArchivedCount = if (currentModel != null && farSelected && currentModel.archived.size > 1) {
        currentModel.archived.size
    } else {
        0
    }
    val navBottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()

    fun clearSelection() {
        selectedTaskId = ""
        farSelected = false
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.paper)
            .onSizeChanged { sz ->
                val wPx = with(density) { sz.width.toDp().value }
                val hPx = with(density) { sz.height.toDp().value }
                if (wPx > 0f && wPx.dp != viewportWidth) viewportWidth = wPx.dp
                if (hPx > 0f && hPx.dp != viewportHeight) viewportHeight = hPx.dp
            },
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            NianjiPageHeader(
                title = "莲池",
                onBack = onBack,
                onHeaderHeight = { headerHeight = it },
            )

            if (failure != null) {
                Box(modifier = Modifier.fillMaxWidth().padding(horizontal = NianjiDimens.TabGutter)) {
                    LoadFailure(message = failure!!, onRetry = { scope.launch { reloadSuspend() } })
                }
            } else if (currentModel != null) {
                val minBottom = 148.dp + navBottom
                val spare = (viewportHeight - headerHeight - pondHeight).coerceAtLeast(0.dp)
                val bottomSpace = max(minBottom.value, spare.value * 5f / 8f).dp
                val topSpace = (spare - bottomSpace).coerceAtLeast(0.dp)

                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(topSpace)
                        .pointerInput(Unit) { detectTapGestures { clearSelection() } },
                )

                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(pondHeight)
                        .then(if (canScrollHorizontally) Modifier.horizontalScroll(horizontalScroll) else Modifier),
                ) {
                    LotusPondCanvas(
                        items = currentModel.pondLotuses,
                        archivedStages = currentModel.archivedStages,
                        pondHeight = pondHeight,
                        viewportWidth = viewportWidth,
                        scrollable = true,
                        interactive = true,
                        selectedTaskId = selectedTaskId,
                        farSelected = farSelected,
                        onSelectTask = { taskId ->
                            farSelected = false
                            selectedTaskId = if (selectedTaskId == taskId) "" else taskId
                        },
                        onSelectFar = {
                            selectedTaskId = ""
                            farSelected = !farSelected
                        },
                        onTapWater = ::clearSelection,
                    )
                }

                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f)
                        .pointerInput(Unit) { detectTapGestures { clearSelection() } }
                        .padding(top = NianjiDimens.SpaceM),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    if (canScrollHorizontally) {
                        PondScrollIndicator(scrollState = horizontalScroll)
                    }
                }
            }
        }

        val currentSlip = when {
            selectedItem != null -> PondSlipData(
                title = selectedItem.name,
                valueText = selectedItem.value,
                noteText = selectedItem.note,
                noteGold = selectedItem.noteGold,
                noteGoldTag = selectedItem.noteGoldTag,
                actionLabel = "查看详情",
                onAction = { onOpenTask(selectedItem.taskId) },
            )

            singleArchived != null -> PondSlipData(
                title = singleArchived.name,
                valueText = singleArchived.value,
                noteText = singleArchived.note,
                noteGold = false,
                noteGoldTag = "",
                actionLabel = "查看已归档",
                onAction = onOpenArchived,
            )

            multiArchivedCount > 1 -> PondSlipData(
                title = "已归档 · ${grouped(multiArchivedCount)} 项",
                valueText = "",
                noteText = "已定格的历史日课",
                noteGold = false,
                noteGoldTag = "",
                actionLabel = "查看已归档",
                onAction = onOpenArchived,
            )

            else -> null
        }
        var renderedSlip by remember { mutableStateOf(currentSlip) }
        if (currentSlip != null) renderedSlip = currentSlip

        AnimatedVisibility(
            visible = currentSlip != null,
            enter = fadeIn(tween(if (reduced) 0 else 180)),
            exit = fadeOut(tween(if (reduced) 0 else 120)),
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .padding(
                    start = NianjiDimens.TabGutter,
                    end = NianjiDimens.TabGutter,
                    bottom = navBottom + NianjiDimens.SpaceL,
                ),
        ) {
            val slip = renderedSlip
            if (slip != null) {
                PondSelectionSlip(
                    title = slip.title,
                    valueText = slip.valueText,
                    noteText = slip.noteText,
                    noteGold = slip.noteGold,
                    noteGoldTag = slip.noteGoldTag,
                    actionLabel = slip.actionLabel,
                    onAction = slip.onAction,
                )
            }
        }
    }
}

private data class PondSlipData(
    val title: String,
    val valueText: String,
    val noteText: String,
    val noteGold: Boolean,
    val noteGoldTag: String,
    val actionLabel: String,
    val onAction: () -> Unit,
)

@Composable
private fun PondScrollIndicator(scrollState: ScrollState) {
    val colors = NianjiTheme.colors
    val density = LocalDensity.current
    val travelPx = with(density) { 34.dp.toPx() }

    Box(
        modifier = Modifier
            .width(56.dp)
            .height(2.dp)
            .clip(RoundedCornerShape(NianjiDimens.RadiusPill))
            .background(colors.rule)
            .clearAndSetSemantics {},
    ) {
        Box(
            modifier = Modifier
                .offset {
                    val ratio = if (scrollState.maxValue > 0) {
                        (scrollState.value.toFloat() / scrollState.maxValue.toFloat()).coerceIn(0f, 1f)
                    } else {
                        0.5f
                    }
                    IntOffset(x = (ratio * travelPx).roundToInt(), y = 0)
                }
                .width(22.dp)
                .height(2.dp)
                .clip(RoundedCornerShape(NianjiDimens.RadiusPill))
                .background(colors.inkFill),
        )
    }
}

@Composable
private fun PondSelectionSlip(
    title: String,
    valueText: String,
    noteText: String,
    noteGold: Boolean,
    noteGoldTag: String,
    actionLabel: String,
    onAction: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)
    val shape = RoundedCornerShape(NianjiDimens.RadiusCard)
    val spoken = listOf(title, valueText, noteText, noteGoldTag, actionLabel).filter { it.isNotEmpty() }.joinToString("，")

    val noteAnnotated = buildAnnotatedString {
        withStyle(SpanStyle(color = if (noteGold) colors.goldText else colors.muted)) {
            append(noteText)
        }
        if (noteGoldTag.isNotEmpty()) {
            withStyle(SpanStyle(color = colors.muted)) { append(" · ") }
            withStyle(SpanStyle(color = colors.goldText)) { append(noteGoldTag) }
        }
    }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = NianjiDimens.MinTouch)
            .shadow(4.dp, shape = shape, ambientColor = colors.undoShadow, spotColor = colors.undoShadow)
            .clip(shape)
            .background(colors.surface)
            .border(BorderStroke(0.75.dp, colors.cardBorder), shape)
            .nianjiClickable(role = Role.Button, onClick = onAction)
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
                Text(
                    text = title,
                    fontFamily = fonts.name,
                    fontSize = NianjiDimens.FsName,
                    color = colors.text,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                if (valueText.isNotEmpty()) {
                    Text(
                        text = valueText,
                        fontSize = NianjiDimens.FsValue,
                        fontWeight = FontWeight.Medium,
                        color = colors.text,
                    )
                }
                if (noteText.isNotEmpty()) {
                    Text(
                        text = noteAnnotated,
                        fontSize = NianjiDimens.FsNote,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        } else {
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
            ) {
                Text(
                    text = title,
                    fontFamily = fonts.name,
                    fontSize = NianjiDimens.FsName,
                    color = colors.text,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (noteText.isNotEmpty()) {
                    Text(
                        text = noteAnnotated,
                        fontSize = NianjiDimens.FsNote,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            if (valueText.isNotEmpty()) {
                Text(
                    text = valueText,
                    fontSize = NianjiDimens.FsValue,
                    fontWeight = FontWeight.Medium,
                    color = colors.text,
                    maxLines = 1,
                )
            }
        }
        NianjiIcon(glyph = NianjiIcons.Chevron, size = 18.dp, color = colors.muted)
    }
}
