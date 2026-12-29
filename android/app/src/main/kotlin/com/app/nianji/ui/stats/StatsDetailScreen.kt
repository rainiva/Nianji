package com.app.nianji.ui.stats

import androidx.compose.foundation.background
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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.app.nianji.application.StatsView
import com.app.nianji.infrastructure.AppContainer
import com.app.nianji.infrastructure.AppServices
import com.app.nianji.presentation.ErrorContext
import com.app.nianji.presentation.LatestRead
import com.app.nianji.presentation.StatsPageModel
import com.app.nianji.presentation.errorMessage
import com.app.nianji.presentation.statsPage
import com.app.nianji.presentation.statsTableDetail
import com.app.nianji.presentation.statsTaskDetail
import com.app.nianji.ui.components.LoadFailure
import com.app.nianji.ui.components.NianjiFogBox
import com.app.nianji.ui.components.NianjiPageHeader
import com.app.nianji.ui.components.isTopFogActive
import com.app.nianji.ui.components.nianjiFogSource
import com.app.nianji.ui.components.nianjiSpringOverscroll
import com.app.nianji.ui.components.rememberNianjiSpringOverscroll
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

enum class StatsDetailKind {
    TASK,
    TABLE,
    ARCHIVED,
}

/** 统计详情共用页（单日课详情 / 独立各品次数表 / 已归档只读列表）：仅凭业务 ID 现算重读。 */
@Composable
fun StatsDetailScreen(
    container: AppContainer,
    services: AppServices,
    kind: StatsDetailKind,
    targetId: String = "",
    onBack: () -> Unit,
    onEditGoal: (taskId: String) -> Unit = {},
) {
    val colors = NianjiTheme.colors
    val scope = rememberCoroutineScope()
    val scrollState = rememberScrollState()

    val dataVersion by container.dataVersion.collectAsState()
    val foregroundTick by container.foregroundTick.collectAsState()

    val reader = remember(kind, targetId) { LatestRead<StatsView>() }
    var model by remember(kind, targetId) { mutableStateOf<StatsPageModel?>(null) }
    var failure by remember(kind, targetId) { mutableStateOf<String?>(null) }
    var headerHeight by remember(kind, targetId) { mutableStateOf(64.dp) }

    suspend fun reloadSuspend() {
        failure = null
        try {
            val view = reader.read { current ->
                if (current()) services.stats.overview() else null
            } ?: return
            model = statsPage(view)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            failure = errorMessage(e, ErrorContext.LOAD)
        }
    }

    LaunchedEffect(dataVersion, foregroundTick, kind, targetId) {
        reloadSuspend()
    }

    val currentModel = model
    val section = if (currentModel != null && kind == StatsDetailKind.TASK) {
        statsTaskDetail(currentModel, targetId)
    } else {
        null
    }
    val table = if (currentModel != null && kind == StatsDetailKind.TABLE) {
        statsTableDetail(currentModel, targetId)
    } else {
        null
    }
    val title = when (kind) {
        StatsDetailKind.ARCHIVED -> "已归档"
        StatsDetailKind.TABLE -> table?.title ?: "各品次数"
        StatsDetailKind.TASK -> section?.name ?: "日课详情"
    }
    val navBottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
    val overscroll = rememberNianjiSpringOverscroll()
    val topFog by remember { derivedStateOf { isTopFogActive(scrollState, overscroll) } }

    NianjiFogBox(modifier = Modifier.fillMaxSize().background(colors.paper)) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .nianjiFogSource(scrollState, overscroll)
                .nianjiSpringOverscroll(overscroll)
                .verticalScroll(scrollState)
                .padding(
                    start = NianjiDimens.Gutter,
                    end = NianjiDimens.Gutter,
                    bottom = navBottom + 28.dp,
                ),
        ) {
            Spacer(modifier = Modifier.height(headerHeight))

            if (failure != null) {
                LoadFailure(
                    message = failure!!,
                    onRetry = { scope.launch { reloadSuspend() } },
                    modifier = Modifier.padding(bottom = NianjiDimens.SpaceM),
                )
            }

            if (currentModel != null) {
                when {
                    kind == StatsDetailKind.ARCHIVED && currentModel.archived.isEmpty() -> Text(
                        text = "没有已归档的日课",
                        fontSize = NianjiDimens.FsBody,
                        color = colors.muted,
                        modifier = Modifier.padding(top = NianjiDimens.SpaceL),
                    )

                    kind == StatsDetailKind.ARCHIVED -> StatsArchivedLinesView(lines = currentModel.archived)

                    kind == StatsDetailKind.TASK && section != null -> StatsTaskSectionView(
                        section = section,
                        onNewGoal = { onEditGoal(targetId) },
                    )

                    kind == StatsDetailKind.TABLE && table != null -> StatsChapterTable(
                        table = table,
                        showTitle = false,
                    )

                    else -> Text(
                        text = if (kind == StatsDetailKind.TABLE) "这部经典已不存在" else "这项日课已不存在",
                        fontSize = NianjiDimens.FsBody,
                        color = colors.muted,
                        modifier = Modifier.padding(top = NianjiDimens.SpaceL),
                    )
                }
            }
        }

        NianjiPageHeader(
            title = title,
            titleAsName = kind == StatsDetailKind.TASK && section != null,
            onBack = onBack,
            fog = true,
            topFog = topFog,
            onHeaderHeight = { headerHeight = it },
        )
    }
}
