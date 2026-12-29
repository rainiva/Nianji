package com.app.nianji.ui.stats

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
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
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.app.nianji.application.StatsView
import com.app.nianji.domain.POND_HOME_LIMIT
import com.app.nianji.infrastructure.AppContainer
import com.app.nianji.infrastructure.AppServices
import com.app.nianji.presentation.ErrorContext
import com.app.nianji.presentation.LatestRead
import com.app.nianji.presentation.LotusState
import com.app.nianji.presentation.StatsListRow
import com.app.nianji.presentation.StatsListRowKind
import com.app.nianji.presentation.StatsPageModel
import com.app.nianji.presentation.errorMessage
import com.app.nianji.presentation.statsListRows
import com.app.nianji.presentation.statsPage
import com.app.nianji.presentation.tabBarHeight
import com.app.nianji.ui.components.EdgeFog
import com.app.nianji.ui.components.FogEdge
import com.app.nianji.ui.components.NianjiFogBox
import com.app.nianji.ui.components.isTopFogActive
import com.app.nianji.ui.components.nianjiFogSource
import com.app.nianji.ui.components.nianjiSpringOverscroll
import com.app.nianji.ui.components.rememberNianjiSpringOverscroll
import com.app.nianji.ui.components.LoadFailure
import com.app.nianji.ui.components.LotusMarkCanvas
import com.app.nianji.ui.components.NianjiCard
import com.app.nianji.ui.components.NianjiIcon
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.navigation.NianjiNavigator
import com.app.nianji.ui.navigation.NianjiRoute
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.max

/** 统计主页：宣纸通底 + 顶部双行页头与口径气泡 + 无缝「一池修习」+ 纯净润玉汇总大卡 + 宣纸平铺次级入口。 */
@Composable
fun StatsScreen(
    container: AppContainer,
    services: AppServices,
    navigator: NianjiNavigator,
    playSignal: Int,
    active: Boolean = true,
) {
    val colors = NianjiTheme.colors
    val density = LocalDensity.current
    val scope = rememberCoroutineScope()
    val scrollState = rememberScrollState()

    val dataVersion by container.dataVersion.collectAsState()
    val foregroundTick by container.foregroundTick.collectAsState()

    val reader = remember { LatestRead<StatsView>() }
    var model by remember { mutableStateOf<StatsPageModel?>(null) }
    var loadError by remember { mutableStateOf<String?>(null) }
    var showExplanation by remember { mutableStateOf(false) }
    var headerHeight by remember { mutableStateOf(108.dp) }
    var pageWidth by remember { mutableStateOf(390.dp) }
    var pondPlay by remember { mutableIntStateOf(playSignal) }

    LaunchedEffect(playSignal) {
        if (playSignal != pondPlay) pondPlay = playSignal
    }

    suspend fun reloadSuspend() {
        loadError = null
        try {
            val view = reader.read { current ->
                if (current()) services.stats.overview() else null
            } ?: return
            model = statsPage(view)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            loadError = errorMessage(e, ErrorContext.LOAD)
        }
    }

    var loadedStamp by remember { mutableStateOf<Pair<Long, Long>?>(null) }
    val currentStamp = dataVersion to foregroundTick
    LaunchedEffect(active, currentStamp) {
        if (active && loadedStamp != currentStamp) {
            reloadSuspend()
            if (loadError == null) loadedStamp = currentStamp
        }
    }

    val currentModel = model
    val allRows = remember(currentModel) {
        if (currentModel == null) emptyList() else statsListRows(currentModel)
    }
    val taskRows = remember(allRows) { allRows.filter { it.kind == StatsListRowKind.TASK } }
    val secondaryRows = remember(allRows) { allRows.filter { it.kind != StatsListRowKind.TASK } }
    val homePondItems = remember(currentModel) {
        currentModel?.pondLotuses?.take(POND_HOME_LIMIT).orEmpty()
    }
    val showPond = currentModel != null &&
        (currentModel.pondLotuses.isNotEmpty() || currentModel.archivedStages.isNotEmpty())

    fun openRow(row: StatsListRow) {
        when (row.kind) {
            StatsListRowKind.TASK -> navigator.push(NianjiRoute.StatsTask(row.taskId))
            StatsListRowKind.TABLE -> navigator.push(NianjiRoute.StatsTable(row.scriptureId))
            StatsListRowKind.ARCHIVED -> navigator.push(NianjiRoute.StatsArchived)
        }
    }

    val navBottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
    val bottomBarSpace = tabBarHeight(
        NianjiDimens.TabBarHeight.value,
        NianjiDimens.FsMeta.value,
        NianjiTheme.fontScale,
    ).dp + navBottom
    val overscroll = rememberNianjiSpringOverscroll()
    val topFog by remember { derivedStateOf { isTopFogActive(scrollState, overscroll) } }
    val bottomFog by remember { derivedStateOf { scrollState.canScrollForward } }
    val pondTopOverlap = if (showPond && loadError == null) {
        if (currentModel.archivedStages.isNotEmpty()) 16.dp else 36.dp
    } else {
        0.dp
    }

    NianjiFogBox(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.paper)
            .onSizeChanged { sz ->
                val w = max(300f, with(density) { sz.width.toDp().value }).dp
                if (w != pageWidth) pageWidth = w
            },
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .nianjiFogSource(scrollState, overscroll)
                .nianjiSpringOverscroll(overscroll)
                .verticalScroll(scrollState)
                .padding(bottom = bottomBarSpace + NianjiDimens.SpaceL),
        ) {
            Spacer(modifier = Modifier.height((headerHeight - pondTopOverlap).coerceAtLeast(0.dp)))

            if (loadError != null) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = NianjiDimens.TabGutter, vertical = NianjiDimens.SpaceS),
                ) {
                    LoadFailure(message = loadError!!, onRetry = { scope.launch { reloadSuspend() } })
                }
            }

            if (currentModel != null) {
                if (currentModel.empty) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 24.dp, vertical = 80.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceL),
                    ) {
                        LotusMarkCanvas(
                            state = LotusState.EMPTY,
                            markSize = 72.dp,
                            label = "",
                            seamColor = colors.paper,
                            modifier = Modifier.clearAndSetSemantics {},
                        )
                        Text(
                            text = "记下第一笔日课，点滴修习便会在此汇集。",
                            fontSize = NianjiDimens.FsBody,
                            color = colors.muted,
                            textAlign = TextAlign.Center,
                        )
                    }
                } else {
                    if (showPond) {
                        val pondInteraction = remember { MutableInteractionSource() }
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(NianjiDimens.PondHomeHeight)
                                .clickable(
                                    interactionSource = pondInteraction,
                                    indication = null,
                                    role = Role.Button,
                                    onClick = { navigator.push(NianjiRoute.LotusPond) },
                                )
                                .semantics(mergeDescendants = true) { contentDescription = "打开莲池画卷" },
                        ) {
                            LotusPondCanvas(
                                items = homePondItems,
                                archivedStages = currentModel.archivedStages,
                                pondHeight = NianjiDimens.PondHomeHeight,
                                viewportWidth = pageWidth,
                                scrollable = false,
                                interactive = false,
                                play = pondPlay,
                            )
                            Box(
                                modifier = Modifier
                                    .align(Alignment.BottomEnd)
                                    .padding(end = NianjiDimens.SpaceM, bottom = NianjiDimens.SpaceXs)
                                    .clearAndSetSemantics {},
                            ) {
                                NianjiIcon(glyph = NianjiIcons.ExpandPond, size = 15.dp, color = colors.muted)
                            }
                        }
                    }

                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(
                                start = NianjiDimens.TabGutter,
                                end = NianjiDimens.TabGutter,
                                top = if (showPond) NianjiDimens.SpaceS else NianjiDimens.SpaceM,
                            ),
                        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceM),
                    ) {
                        if (taskRows.isNotEmpty()) {
                            NianjiCard {
                                taskRows.forEachIndexed { index, row ->
                                    StatsTaskRowView(
                                        row = row,
                                        showRule = index > 0,
                                        onOpen = { openRow(row) },
                                    )
                                }
                            }
                        }

                        if (secondaryRows.isNotEmpty()) {
                            Column(modifier = Modifier.fillMaxWidth()) {
                                secondaryRows.forEachIndexed { index, row ->
                                    StatsSecondaryRowView(
                                        row = row,
                                        showBottomRule = index < secondaryRows.lastIndex,
                                        onOpen = { openRow(row) },
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        EdgeFog(
            edge = FogEdge.TOP,
            active = topFog,
            height = headerHeight + NianjiDimens.FogTail,
            modifier = Modifier.align(Alignment.TopCenter),
        )

        StatsHeaderSection(
            model = currentModel,
            showExplanation = showExplanation,
            onToggleExplanation = { showExplanation = !showExplanation },
            onDismissExplanation = { showExplanation = false },
            onOpenReview = { navigator.push(NianjiRoute.Review) },
            onHeaderHeight = { next ->
                if (next > 0.dp && abs(next.value - headerHeight.value) > 0.5f) {
                    headerHeight = next
                }
            },
            modifier = Modifier.align(Alignment.TopCenter),
        )

        EdgeFog(
            edge = FogEdge.BOTTOM,
            active = bottomFog,
            height = bottomBarSpace + NianjiDimens.FogTail,
            modifier = Modifier.align(Alignment.BottomCenter),
        )
    }
}
