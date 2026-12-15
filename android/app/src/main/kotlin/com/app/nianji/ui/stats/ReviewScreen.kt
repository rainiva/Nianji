package com.app.nianji.ui.stats

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.RangeReviewView
import com.app.nianji.infrastructure.AppContainer
import com.app.nianji.infrastructure.AppServices
import com.app.nianji.presentation.CustomPreset
import com.app.nianji.presentation.DateRange
import com.app.nianji.presentation.ErrorContext
import com.app.nianji.presentation.LatestRead
import com.app.nianji.presentation.LotusState
import com.app.nianji.presentation.ReviewTab
import com.app.nianji.presentation.canStepNextMonth
import com.app.nianji.presentation.canStepNextYear
import com.app.nianji.presentation.customPresetRange
import com.app.nianji.presentation.errorMessage
import com.app.nianji.presentation.grouped
import com.app.nianji.presentation.milestoneSummaryText
import com.app.nianji.presentation.periodRange
import com.app.nianji.presentation.reportDatePrefix
import com.app.nianji.presentation.shiftReviewMonth
import com.app.nianji.presentation.shiftReviewYear
import com.app.nianji.presentation.yearMonthOf
import com.app.nianji.ui.components.LoadFailure
import com.app.nianji.ui.components.LotusMarkCanvas
import com.app.nianji.ui.components.NianjiCard
import com.app.nianji.ui.components.NianjiDatePickerDialog
import com.app.nianji.ui.components.NianjiModalSheet
import com.app.nianji.ui.components.NianjiOutlineWideButton
import com.app.nianji.ui.components.NianjiPageHeader
import com.app.nianji.ui.components.SegmentOption
import com.app.nianji.ui.components.SegmentSwitch
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private enum class CustomDatePick {
    NONE,
    FROM,
    TO,
}

private data class ReviewReadResult(
    val today: LocalDate,
    val needInit: Boolean,
    val year: Int,
    val month: Int,
    val customFrom: LocalDate,
    val customTo: LocalDate,
    val view: RangeReviewView,
)

private val REVIEW_TAB_OPTIONS = listOf(
    SegmentOption("月度", ReviewTab.MONTH.name),
    SegmentOption("年度", ReviewTab.YEAR.name),
    SegmentOption("自定义", ReviewTab.CUSTOM.name),
)

/**
 * 「回顾与报数」页面：月度 / 年度 / 自定义三段同构现算，宣纸双指标 + 纯金色圆满轻注
 * + 润玉「各项日课」大卡 + 宣纸自由选品 + 可折叠当期回向 + 底部唤起半屏「报数纸笺」。
 */
@Composable
fun ReviewScreen(
    container: AppContainer,
    services: AppServices,
    onBack: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val reduced = NianjiTheme.reducedMotion
    val density = LocalDensity.current
    val scope = rememberCoroutineScope()
    val scrollState = rememberScrollState()

    val dataVersion by container.dataVersion.collectAsState()
    val foregroundTick by container.foregroundTick.collectAsState()

    val reader = remember { LatestRead<ReviewReadResult>() }
    var headerHeight by remember { mutableStateOf(64.dp) }
    var today by remember { mutableStateOf<LocalDate>("") }
    var tab by remember { mutableStateOf(ReviewTab.MONTH) }
    var year by remember { mutableIntStateOf(2026) }
    var month by remember { mutableIntStateOf(1) }
    var customFrom by remember { mutableStateOf<LocalDate>("") }
    var customTo by remember { mutableStateOf<LocalDate>("") }

    var view by remember { mutableStateOf<RangeReviewView?>(null) }
    var failure by remember { mutableStateOf<String?>(null) }
    var notesExpanded by remember { mutableStateOf(false) }
    var reportOpen by remember { mutableStateOf(false) }
    var copyToast by remember { mutableStateOf("") }
    var toastSeq by remember { mutableIntStateOf(0) }
    var customPick by remember { mutableStateOf(CustomDatePick.NONE) }

    suspend fun loadReview(
        refreshToday: Boolean,
        targetTab: ReviewTab = tab,
        targetYear: Int = year,
        targetMonth: Int = month,
        targetCustomFrom: LocalDate = customFrom,
        targetCustomTo: LocalDate = customTo,
    ) {
        failure = null
        try {
            val result = reader.read { current ->
                val resolvedToday = if (refreshToday || today.isEmpty()) {
                    services.settings.today()
                } else {
                    today
                }
                if (!current()) return@read null
                val needInit = today.isEmpty()
                val effYear: Int
                val effMonth: Int
                val effFrom: LocalDate
                val effTo: LocalDate
                if (needInit) {
                    val ym = yearMonthOf(resolvedToday)
                    val preset = customPresetRange(CustomPreset.D7, resolvedToday)
                    effYear = ym.year
                    effMonth = ym.month
                    effFrom = preset.from
                    effTo = preset.to
                } else {
                    effYear = targetYear
                    effMonth = targetMonth
                    effFrom = targetCustomFrom
                    effTo = targetCustomTo
                }
                val range = when (targetTab) {
                    ReviewTab.CUSTOM -> DateRange(effFrom, effTo)
                    ReviewTab.MONTH, ReviewTab.YEAR -> periodRange(targetTab, effYear, effMonth, resolvedToday)
                }
                if (range.from.isEmpty() || range.to.isEmpty()) return@read null
                val loaded = services.reviews.rangeReview(range.from, range.to)
                if (!current()) return@read null
                ReviewReadResult(
                    today = resolvedToday,
                    needInit = needInit,
                    year = effYear,
                    month = effMonth,
                    customFrom = effFrom,
                    customTo = effTo,
                    view = loaded,
                )
            } ?: return
            if (result.needInit && today.isEmpty()) {
                today = result.today
                year = result.year
                month = result.month
                customFrom = result.customFrom
                customTo = result.customTo
            } else {
                today = result.today
            }
            view = result.view
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            failure = errorMessage(e, ErrorContext.LOAD)
        }
    }

    LaunchedEffect(dataVersion, foregroundTick) {
        loadReview(refreshToday = true)
    }

    LaunchedEffect(toastSeq) {
        if (toastSeq > 0) {
            delay(NianjiDimens.NOTICE_MS)
            copyToast = ""
        }
    }

    LaunchedEffect(notesExpanded) {
        if (notesExpanded) {
            delay(if (reduced) 32L else NianjiDimens.EXPAND_MS.toLong())
            val remaining = scrollState.maxValue - scrollState.value
            if (remaining > 0) {
                val delta = minOf(with(density) { 220.dp.roundToPx() }, remaining)
                val target = scrollState.value + delta
                if (reduced) scrollState.scrollTo(target) else scrollState.animateScrollTo(target)
            }
        }
    }

    val expectedRange = if (today.isEmpty()) {
        null
    } else {
        when (tab) {
            ReviewTab.CUSTOM -> if (customFrom.isNotEmpty() && customTo.isNotEmpty()) DateRange(customFrom, customTo) else null
            ReviewTab.MONTH, ReviewTab.YEAR -> periodRange(tab, year, month, today)
        }
    }
    val matchedView = view?.takeIf { loaded ->
        expectedRange != null && loaded.from == expectedRange.from && loaded.to == expectedRange.to
    }
    val hasReportItems = matchedView != null && (matchedView.tasks.isNotEmpty() || matchedView.freeScriptures.isNotEmpty())
    val canStepNext = when {
        today.isEmpty() -> false
        tab == ReviewTab.MONTH -> canStepNextMonth(year, month, today)
        tab == ReviewTab.YEAR -> canStepNextYear(year, today)
        else -> false
    }
    val milestoneLine = if (matchedView == null || matchedView.milestones.isEmpty()) {
        ""
    } else {
        milestoneSummaryText(tab, matchedView.milestones.map { it.name })
    }
    val navBottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
    val topFog by remember { derivedStateOf { scrollState.value > 2 } }

    Box(modifier = Modifier.fillMaxSize().background(colors.paper)) {
        Column(modifier = Modifier.fillMaxSize()) {
            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .verticalScroll(scrollState)
                        .padding(
                            start = NianjiDimens.Gutter,
                            end = NianjiDimens.Gutter,
                            bottom = if (hasReportItems) NianjiDimens.SpaceM else navBottom + NianjiDimens.SpaceL,
                        ),
                ) {
                    Spacer(modifier = Modifier.height(headerHeight + NianjiDimens.SpaceS))

                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceL),
                    ) {
                        SegmentSwitch(
                            options = REVIEW_TAB_OPTIONS,
                            selected = tab.name,
                            onSelect = { next ->
                                val nextTab = ReviewTab.valueOf(next)
                                if (nextTab != tab) {
                                    tab = nextTab
                                    notesExpanded = false
                                    scope.launch { loadReview(refreshToday = true, targetTab = nextTab) }
                                }
                            },
                        )

                        ReviewPeriodSelector(
                            tab = tab,
                            year = year,
                            month = month,
                            today = today,
                            customFrom = customFrom,
                            customTo = customTo,
                            viewRangePrefix = matchedView?.let { reportDatePrefix(it.from, it.to) },
                            canStepNext = canStepNext,
                            onStep = { delta ->
                                if (today.isEmpty()) return@ReviewPeriodSelector
                                var nextYear = year
                                var nextMonth = month
                                if (tab == ReviewTab.MONTH) {
                                    val moved = shiftReviewMonth(year, month, delta, today)
                                    if (moved.year == year && moved.month == month) return@ReviewPeriodSelector
                                    nextYear = moved.year
                                    nextMonth = moved.month
                                    year = nextYear
                                    month = nextMonth
                                } else if (tab == ReviewTab.YEAR) {
                                    val movedYear = shiftReviewYear(year, delta, today)
                                    if (movedYear == year) return@ReviewPeriodSelector
                                    nextYear = movedYear
                                    year = nextYear
                                }
                                notesExpanded = false
                                scope.launch {
                                    loadReview(
                                        refreshToday = false,
                                        targetTab = tab,
                                        targetYear = nextYear,
                                        targetMonth = nextMonth,
                                    )
                                }
                            },
                            onSelectPreset = { preset ->
                                if (today.isEmpty()) return@ReviewPeriodSelector
                                val range = customPresetRange(preset, today)
                                customFrom = range.from
                                customTo = range.to
                                notesExpanded = false
                                scope.launch {
                                    loadReview(
                                        refreshToday = false,
                                        targetTab = ReviewTab.CUSTOM,
                                        targetCustomFrom = range.from,
                                        targetCustomTo = range.to,
                                    )
                                }
                            },
                            onPickFrom = { if (today.isNotEmpty()) customPick = CustomDatePick.FROM },
                            onPickTo = { if (today.isNotEmpty()) customPick = CustomDatePick.TO },
                        )

                        if (failure != null) {
                            LoadFailure(message = failure!!, onRetry = { scope.launch { loadReview(refreshToday = true) } })
                        }

                        if (matchedView != null) {
                            if (!hasReportItems) {
                                Column(
                                    modifier = Modifier.fillMaxWidth().padding(top = 56.dp, bottom = 32.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceM),
                                ) {
                                    LotusMarkCanvas(
                                        state = LotusState.EMPTY,
                                        markSize = 64.dp,
                                        label = "",
                                        seamColor = colors.paper,
                                        modifier = Modifier.clearAndSetSemantics {},
                                    )
                                    Text(
                                        text = "这段时间没有修习记录",
                                        fontSize = NianjiDimens.FsBody,
                                        color = colors.muted,
                                        textAlign = TextAlign.Center,
                                    )
                                }
                            } else {
                                Column(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth().padding(vertical = NianjiDimens.SpaceS),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Column(
                                            modifier = Modifier.weight(1f),
                                            horizontalAlignment = Alignment.CenterHorizontally,
                                            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                                        ) {
                                            Text(
                                                text = matchedView.recordedDays.toString(),
                                                fontSize = NianjiDimens.FsTitle,
                                                fontWeight = FontWeight.Medium,
                                                color = colors.text,
                                            )
                                            Text(text = "记录天数", fontSize = NianjiDimens.FsMeta, color = colors.muted)
                                        }
                                        Box(modifier = Modifier.width(0.5.dp).height(36.dp).background(colors.rule))
                                        Column(
                                            modifier = Modifier.weight(1f),
                                            horizontalAlignment = Alignment.CenterHorizontally,
                                            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                                        ) {
                                            Text(
                                                text = matchedView.reachedDays.toString(),
                                                fontSize = NianjiDimens.FsTitle,
                                                fontWeight = FontWeight.Medium,
                                                color = colors.text,
                                            )
                                            Text(text = "达标天数", fontSize = NianjiDimens.FsMeta, color = colors.muted)
                                        }
                                    }
                                    if (milestoneLine.isNotEmpty()) {
                                        Text(
                                            text = milestoneLine,
                                            fontSize = NianjiDimens.FsNote,
                                            color = colors.goldText,
                                            textAlign = TextAlign.Center,
                                            modifier = Modifier.fillMaxWidth(),
                                        )
                                    }
                                }

                                if (matchedView.tasks.isNotEmpty()) {
                                    Column(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                                    ) {
                                        Text(text = "各项日课", fontSize = NianjiDimens.FsMeta, color = colors.muted)
                                        NianjiCard {
                                            matchedView.tasks.forEachIndexed { index, item ->
                                                ReviewTaskRowView(item = item, showRule = index > 0)
                                            }
                                        }
                                    }
                                }

                                if (matchedView.freeScriptures.isNotEmpty()) {
                                    Column(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                                    ) {
                                        Text(text = "自由选品", fontSize = NianjiDimens.FsMeta, color = colors.muted)
                                        matchedView.freeScriptures.forEachIndexed { index, item ->
                                            if (index > 0) Box(modifier = Modifier.fillMaxWidth().height(0.5.dp).background(colors.rule))
                                            Row(
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .padding(
                                                        top = if (index == 0) NianjiDimens.SpaceXs else NianjiDimens.SpaceS,
                                                        bottom = if (index == matchedView.freeScriptures.lastIndex) 0.dp else NianjiDimens.SpaceS,
                                                    ),
                                                horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                                                verticalAlignment = Alignment.CenterVertically,
                                            ) {
                                                Text(
                                                    text = item.title,
                                                    fontFamily = fonts.name,
                                                    fontSize = NianjiDimens.FsBody,
                                                    color = colors.text,
                                                    modifier = Modifier.weight(1f),
                                                )
                                                Text(
                                                    text = "${grouped(item.instances)} ${item.segmentUnit}次",
                                                    fontSize = NianjiDimens.FsBody,
                                                    color = colors.muted,
                                                )
                                            }
                                        }
                                    }
                                }
                            }

                            if (matchedView.notes.isNotEmpty()) {
                                ReviewNotesSection(
                                    notes = matchedView.notes,
                                    expanded = notesExpanded,
                                    onToggle = { notesExpanded = !notesExpanded },
                                )
                            }
                        }
                    }
                }

                NianjiPageHeader(
                    title = "回顾与报数",
                    onBack = onBack,
                    fog = true,
                    topFog = topFog,
                    onHeaderHeight = { headerHeight = it },
                )
            }

            if (hasReportItems) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(colors.paper)
                        .padding(
                            start = NianjiDimens.Gutter,
                            end = NianjiDimens.Gutter,
                            top = NianjiDimens.SpaceS,
                            bottom = maxOf(navBottom, NianjiDimens.SpaceM) + NianjiDimens.SpaceS,
                        ),
                ) {
                    NianjiOutlineWideButton(
                        label = "生成报数文字",
                        onClick = { reportOpen = true },
                    )
                }
            }
        }

        AnimatedVisibility(
            visible = copyToast.isNotEmpty(),
            enter = fadeIn(tween(if (reduced) 0 else 180)),
            exit = fadeOut(tween(if (reduced) 0 else 150)),
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(bottom = maxOf(navBottom, NianjiDimens.SpaceM) + 72.dp),
        ) {
            val shape = RoundedCornerShape(NianjiDimens.RadiusPill)
            Box(
                modifier = Modifier
                    .shadow(4.dp, shape = shape, ambientColor = colors.undoShadow, spotColor = colors.undoShadow)
                    .clip(shape)
                    .background(colors.undoSurface)
                    .border(BorderStroke(0.5.dp, colors.undoBorder), shape)
                    .padding(horizontal = 18.dp, vertical = 10.dp),
            ) {
                Text(text = copyToast, fontSize = NianjiDimens.FsNote, color = colors.text)
            }
        }
    }

    if (reportOpen && matchedView != null) {
        NianjiModalSheet(
            onDismissRequest = { reportOpen = false },
            containerColor = colors.surface,
        ) {
            ReportSheetContent(
                from = matchedView.from,
                to = matchedView.to,
                tasks = matchedView.tasks,
                freeScriptures = matchedView.freeScriptures,
                onCopied = {
                    reportOpen = false
                    copyToast = "已复制报数文字"
                    toastSeq += 1
                },
                onClose = { reportOpen = false },
            )
        }
    }

    if (customPick != CustomDatePick.NONE && today.isNotEmpty()) {
        val current = if (customPick == CustomDatePick.FROM) customFrom else customTo
        NianjiDatePickerDialog(
            initialDate = current.ifEmpty { today },
            minDate = "2000-01-01",
            maxDate = today,
            onDismiss = { customPick = CustomDatePick.NONE },
            onConfirm = { picked ->
                val clamped = if (picked > today) today else picked
                var nextFrom = customFrom
                var nextTo = customTo
                if (customPick == CustomDatePick.FROM) {
                    nextFrom = clamped
                    if (nextTo < clamped) nextTo = clamped
                } else {
                    nextTo = clamped
                    if (nextFrom > clamped) nextFrom = clamped
                }
                customFrom = nextFrom
                customTo = nextTo
                customPick = CustomDatePick.NONE
                notesExpanded = false
                scope.launch {
                    loadReview(
                        refreshToday = false,
                        targetTab = ReviewTab.CUSTOM,
                        targetCustomFrom = nextFrom,
                        targetCustomTo = nextTo,
                    )
                }
            },
        )
    }
}
