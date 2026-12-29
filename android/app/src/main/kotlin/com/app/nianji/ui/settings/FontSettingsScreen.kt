package com.app.nianji.ui.settings

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import com.app.nianji.application.DayTask
import com.app.nianji.application.DayView
import com.app.nianji.application.RecordMode
import com.app.nianji.application.SequenceDayView
import com.app.nianji.application.SequenceStateView
import com.app.nianji.domain.DayStatus
import com.app.nianji.domain.EVERY_DAY_SCHEDULE
import com.app.nianji.domain.FontScale
import com.app.nianji.domain.FontStyle
import com.app.nianji.domain.TaskKind
import com.app.nianji.domain.TodaySummary
import com.app.nianji.infrastructure.AppContainer
import com.app.nianji.infrastructure.AppServices
import com.app.nianji.presentation.CHROME_MAX_FONT_SCALE
import com.app.nianji.presentation.ErrorContext
import com.app.nianji.presentation.LotusState
import com.app.nianji.presentation.TextPart
import com.app.nianji.presentation.daySummary
import com.app.nianji.presentation.errorMessage
import com.app.nianji.presentation.fontScaleLevels
import com.app.nianji.presentation.fontStyleLabel
import com.app.nianji.presentation.stackedAt
import com.app.nianji.presentation.taskRow
import com.app.nianji.ui.components.AutoFitSingleLineText
import com.app.nianji.ui.components.FieldNote
import com.app.nianji.ui.components.LotusMarkCanvas
import com.app.nianji.ui.components.NianjiPageHeader
import com.app.nianji.ui.components.NoteTone
import com.app.nianji.ui.components.SegmentOption
import com.app.nianji.ui.components.SegmentSwitch
import com.app.nianji.ui.components.nianjiSpringOverscroll
import com.app.nianji.ui.components.rememberNianjiSpringOverscroll
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import com.app.nianji.ui.today.TaskRowCard
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlin.math.min

private val PREVIEW_COUNT_TASK = DayTask(
    taskId = "font-preview-count",
    name = "每日静心临帖",
    kind = TaskKind.COUNT,
    unit = "字",
    archived = false,
    planned = true,
    offPlanReason = null,
    schedule = EVERY_DAY_SCHEDULE,
    pause = null,
    target = 1000,
    subtasks = emptyList(),
    mode = null,
    actual = null,
    status = DayStatus.NOT_RECORDED,
    version = null,
    scriptureId = null,
    fixedChapter = null,
    sequence = null,
)

private val PREVIEW_SEQUENCE_TASK = DayTask(
    taskId = "font-preview-sequence",
    name = "古文观止通读",
    kind = TaskKind.SEQUENTIAL,
    unit = "篇",
    archived = false,
    planned = true,
    offPlanReason = null,
    schedule = EVERY_DAY_SCHEDULE,
    pause = null,
    target = 2,
    subtasks = emptyList(),
    mode = RecordMode.SEQUENTIAL,
    actual = 2L,
    status = DayStatus.REACHED,
    version = null,
    scriptureId = "font-preview-scripture",
    fixedChapter = null,
    sequence = SequenceStateView(
        chapterCount = 13,
        baselineBooks = 0L,
        totalBooks = 1L,
        progressChapters = 4,
        nextChapter = 5,
        nextChapterTitle = "",
        conflicts = emptyList(),
        day = SequenceDayView(
            quantity = 2,
            startChapter = 12,
            chapterTitles = emptyList(),
            booksCompletedOnDay = 1L,
        ),
    ),
)

private val PREVIEW_ROWS = listOf(taskRow(PREVIEW_COUNT_TASK), taskRow(PREVIEW_SEQUENCE_TASK))
private val PREVIEW_SUMMARY = daySummary(
    DayView(
        date = "2026-11-27",
        tasks = listOf(PREVIEW_COUNT_TASK, PREVIEW_SEQUENCE_TASK),
        freeDays = emptyList(),
        summary = TodaySummary(recorded = 1, total = 2, reached = 1, targeted = 2),
        note = null,
    ),
)

private fun styleDescription(style: FontStyle): String = when (style) {
    FontStyle.KAI -> "标题、日课与书目都用楷体"
    FontStyle.SANS -> "全部文字都用系统黑体"
    FontStyle.STANDARD -> "标题用楷体，日课与书目用系统黑体"
}

private fun scaleDescription(scale: FontScale): String {
    if (scale == FontScale.SYSTEM) return "随手机设置里的字体大小变化"
    val label = fontScaleLevels().firstOrNull { it.value == scale }?.label ?: "标准"
    return "已设为「$label」字号"
}

/** 字体与大小（方案 C-2）：上半屏纯净宣纸真实画卷预览 + 下半屏润玉操控台，点选即生效零跳高。 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun FontSettingsScreen(
    container: AppContainer,
    services: AppServices,
    onBack: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)
    val chromeRatio = min(CHROME_MAX_FONT_SCALE, NianjiTheme.fontScale) / NianjiTheme.fontScale
    val scope = rememberCoroutineScope()

    val settings by container.settings.collectAsState()
    var busy by remember { mutableStateOf(false) }
    var saveFailure by remember { mutableStateOf<String?>(null) }

    BackHandler(enabled = busy) {}

    val styleOptions = remember {
        FontStyle.entries.map { SegmentOption(label = fontStyleLabel(it), value = it.name) }
    }
    val scaleOptions = remember {
        buildList {
            add(SegmentOption(label = "系统", value = FontScale.SYSTEM.name))
            fontScaleLevels().forEach { level ->
                add(SegmentOption(label = level.label, value = level.value.name))
            }
        }
    }

    fun selectStyle(style: FontStyle) {
        if (busy || style == settings.fontStyle) return
        busy = true
        saveFailure = null
        scope.launch {
            try {
                services.settings.setFontStyle(style)
                val synced = container.syncSettingsNow()
                if (!synced) {
                    saveFailure = "字体已保存，暂未生效，请重新打开念迹"
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                saveFailure = errorMessage(e, ErrorContext.SETTINGS)
            } finally {
                busy = false
            }
        }
    }

    fun selectScale(scale: FontScale) {
        if (busy || scale == settings.fontScale) return
        busy = true
        saveFailure = null
        scope.launch {
            try {
                services.settings.setFontScale(scale)
                val synced = container.syncSettingsNow()
                if (!synced) {
                    saveFailure = "字号已保存，暂未生效，请重新打开念迹"
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                saveFailure = errorMessage(e, ErrorContext.SETTINGS)
            } finally {
                busy = false
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.paper),
    ) {
        NianjiPageHeader(
            title = "字体与大小",
            onBack = onBack,
            canBack = !busy,
        )

        BoxWithConstraints(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth(),
        ) {
            val deckMaxHeight = (maxHeight * 0.58f).coerceAtLeast(220.dp)
            Column(modifier = Modifier.fillMaxSize()) {
                FontPreviewStage(
                    chromeRatio = chromeRatio,
                    stacked = stacked,
                    modifier = Modifier.weight(1f).fillMaxWidth(),
                )
                FontControlDeck(
                    deckMaxHeight = deckMaxHeight,
                    chromeRatio = chromeRatio,
                    styleOptions = styleOptions,
                    scaleOptions = scaleOptions,
                    fontStyle = settings.fontStyle,
                    fontScale = settings.fontScale,
                    busy = busy,
                    saveFailure = saveFailure,
                    onSelectStyle = { selectStyle(it) },
                    onSelectScale = { selectScale(it) },
                )
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FontPreviewStage(
    chromeRatio: Float,
    stacked: Boolean,
    modifier: Modifier = Modifier,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val previewScroll = rememberScrollState()
    val previewOverscroll = rememberNianjiSpringOverscroll()

    Box(modifier = modifier.clipToBounds()) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .nianjiSpringOverscroll(previewOverscroll)
                .verticalScroll(previewScroll)
                .padding(
                    start = NianjiDimens.TabGutter,
                    end = NianjiDimens.TabGutter,
                    top = NianjiDimens.SpaceS,
                    bottom = 44.dp,
                )
                .focusProperties { canFocus = false }
                .clearAndSetSemantics {
                    contentDescription = "预览，11月27日 周五，每日静心临帖，记 1,000 字，古文观止通读，2 篇，已达标"
                },
            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = NianjiDimens.SpaceXs),
                verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                    verticalAlignment = Alignment.Bottom,
                ) {
                    AutoFitSingleLineText(
                        text = "11月27日",
                        maxFontSize = NianjiDimens.FsTabTitle * chromeRatio,
                        minFontSize = NianjiDimens.FsSection * chromeRatio,
                        fontFamily = fonts.title,
                        color = colors.text,
                    )
                    Text(
                        text = "周五",
                        fontSize = NianjiDimens.FsNote * chromeRatio,
                        color = colors.muted,
                        maxLines = 1,
                    )
                }

                if (stacked) {
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                    ) {
                        Text(text = "十月十五 · 小雪", fontSize = NianjiDimens.FsNote, color = colors.ink)
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            LotusMarkCanvas(
                                state = LotusState.PARTIAL,
                                markSize = 18.dp,
                                label = "",
                                seamColor = colors.paper,
                            )
                            FlowRow(
                                modifier = Modifier.weight(1f),
                                horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                                verticalArrangement = Arrangement.spacedBy(2.dp),
                            ) {
                                PREVIEW_SUMMARY.segments.forEach { seg ->
                                    Text(
                                        text = styledPreviewParts(seg, colors.text, colors.muted, colors.goldText),
                                        fontSize = NianjiDimens.FsNote,
                                    )
                                }
                            }
                        }
                    }
                } else {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "十月十五 · 小雪",
                            fontSize = NianjiDimens.FsNote,
                            color = colors.ink,
                            modifier = Modifier.weight(1f),
                        )
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            LotusMarkCanvas(
                                state = LotusState.PARTIAL,
                                markSize = 18.dp,
                                label = "",
                                seamColor = colors.paper,
                            )
                            Text(
                                text = styledPreviewParts(PREVIEW_SUMMARY.parts, colors.text, colors.muted, colors.goldText),
                                fontSize = NianjiDimens.FsNote,
                            )
                        }
                    }
                }
            }

            PREVIEW_ROWS.forEach { row ->
                TaskRowCard(
                    row = row,
                    animate = false,
                    busy = false,
                    preview = true,
                    onPrimary = {},
                    onOpen = {},
                    onEdit = {},
                    onOrder = {},
                    onArchiveRequest = {},
                )
            }
        }

        Box(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .height(36.dp)
                .background(
                    Brush.verticalGradient(
                        0f to colors.paperFogZero,
                        0.78f to colors.paperFogHi,
                        1f to colors.paper,
                    ),
                )
                .clearAndSetSemantics {},
        )
    }
}

@Composable
private fun FontControlDeck(
    deckMaxHeight: androidx.compose.ui.unit.Dp,
    chromeRatio: Float,
    styleOptions: List<SegmentOption>,
    scaleOptions: List<SegmentOption>,
    fontStyle: FontStyle,
    fontScale: FontScale,
    busy: Boolean,
    saveFailure: String?,
    onSelectStyle: (FontStyle) -> Unit,
    onSelectScale: (FontScale) -> Unit,
) {
    val colors = NianjiTheme.colors
    val deckShape = RoundedCornerShape(
        topStart = NianjiDimens.RadiusSheet,
        topEnd = NianjiDimens.RadiusSheet,
    )
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(max = deckMaxHeight)
            .shadow(12.dp, shape = deckShape, ambientColor = colors.shadow, spotColor = colors.shadow)
            .clip(deckShape)
            .background(colors.surface)
            .drawWithContent {
                drawContent()
                val r = NianjiDimens.RadiusSheet.toPx().coerceAtMost(size.minDimension / 2f)
                val strokePx = 1.dp.toPx()
                val half = strokePx / 2f
                val topBorder = Path().apply {
                    moveTo(half, r)
                    arcTo(
                        rect = Rect(half, half, r * 2f - half, r * 2f - half),
                        startAngleDegrees = 180f,
                        sweepAngleDegrees = 90f,
                        forceMoveTo = false,
                    )
                    lineTo(size.width - r, half)
                    arcTo(
                        rect = Rect(size.width - r * 2f + half, half, size.width - half, r * 2f - half),
                        startAngleDegrees = 270f,
                        sweepAngleDegrees = 90f,
                        forceMoveTo = false,
                    )
                }
                drawPath(path = topBorder, color = colors.cardBorder, style = Stroke(width = strokePx))
            }
            .verticalScroll(rememberScrollState())
            .navigationBarsPadding()
            .padding(
                start = NianjiDimens.Gutter,
                end = NianjiDimens.Gutter,
                top = 20.dp,
                bottom = 24.dp,
            ),
        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceM),
    ) {
        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
        ) {
            Text(
                text = "字体样式",
                fontSize = NianjiDimens.FsBody * chromeRatio,
                fontWeight = FontWeight.Medium,
                color = colors.text,
            )
            SegmentSwitch(
                options = styleOptions,
                selected = fontStyle.name,
                enabled = !busy,
                onSelect = { value -> onSelectStyle(FontStyle.valueOf(value)) },
            )
            Text(
                text = styleDescription(fontStyle),
                fontSize = NianjiDimens.FsNote * chromeRatio,
                color = colors.muted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }

        Box(modifier = Modifier.fillMaxWidth().height(0.5.dp).background(colors.rule))

        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
        ) {
            Text(
                text = "字体大小",
                fontSize = NianjiDimens.FsBody * chromeRatio,
                fontWeight = FontWeight.Medium,
                color = colors.text,
            )
            SegmentSwitch(
                options = scaleOptions,
                selected = fontScale.name,
                enabled = !busy,
                onSelect = { value -> onSelectScale(FontScale.valueOf(value)) },
            )
            Text(
                text = scaleDescription(fontScale),
                fontSize = NianjiDimens.FsNote * chromeRatio,
                color = colors.muted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }

        if (saveFailure != null) {
            FieldNote(text = saveFailure, tone = NoteTone.ERROR, topGap = 0.dp)
        }
    }
}

private fun styledPreviewParts(
    parts: List<TextPart>,
    strongColor: androidx.compose.ui.graphics.Color,
    mutedColor: androidx.compose.ui.graphics.Color,
    goldColor: androidx.compose.ui.graphics.Color,
) = buildAnnotatedString {
    parts.forEach { part ->
        withStyle(
            SpanStyle(
                color = when {
                    part.gold -> goldColor
                    part.strong -> strongColor
                    else -> mutedColor
                },
                fontWeight = if (part.strong) FontWeight.Medium else FontWeight.Normal,
            ),
        ) {
            append(part.text)
        }
    }
}
