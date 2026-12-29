package com.app.nianji.ui.today

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.nextMemorials
import com.app.nianji.infrastructure.AppServices
import com.app.nianji.presentation.MemorialRowModel
import com.app.nianji.presentation.memorialPageModel
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.components.NianjiCard
import com.app.nianji.ui.components.NianjiCardRule
import com.app.nianji.ui.components.NianjiFogBox
import com.app.nianji.ui.components.NianjiPageHeader
import com.app.nianji.ui.components.isTopFogActive
import com.app.nianji.ui.components.nianjiFogSource
import com.app.nianji.ui.components.nianjiSpringOverscroll
import com.app.nianji.ui.components.rememberNianjiSpringOverscroll
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme

/** 佛菩萨纪念日页：顶部 EdgeFog 渐进柔雾 + 最近/今日独立润玉轻卡 + 年份润玉大卡 + 十斋日注脚。 */
@Composable
fun MemorialScreen(
    services: AppServices,
    startDate: LocalDate,
    onBack: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val scrollState = rememberScrollState()
    val overscroll = rememberNianjiSpringOverscroll()
    val topFog by remember { derivedStateOf { isTopFogActive(scrollState, overscroll) } }
    var headerHeight by remember { mutableStateOf(64.dp) }
    val model = remember(startDate) {
        memorialPageModel(nextMemorials(startDate) { date -> services.lunar.lunarOf(date) })
    }

    NianjiFogBox(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.paper),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .nianjiFogSource(scrollState, overscroll)
                .nianjiSpringOverscroll(overscroll)
                .verticalScroll(scrollState)
                .navigationBarsPadding()
                .padding(
                    start = NianjiDimens.TabGutter,
                    end = NianjiDimens.TabGutter,
                    top = headerHeight + NianjiDimens.SpaceXs,
                    bottom = 28.dp,
                ),
            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceL),
        ) {
            val featured = model.featured
            val featuredLabel = model.featuredLabel
            if (featured != null && featuredLabel != null) {
                Column(verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS)) {
                    Text(
                        text = featuredLabel,
                        fontSize = NianjiDimens.FsNote,
                        color = colors.muted,
                    )
                    NianjiCard {
                        MemorialRowItem(row = featured, featured = true)
                    }
                }
            }

            model.sections.forEach { section ->
                Column(verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS)) {
                    Text(
                        text = section.title,
                        fontSize = NianjiDimens.FsNote,
                        color = colors.muted,
                    )
                    NianjiCard {
                        section.rows.forEachIndexed { index, row ->
                            if (index > 0) NianjiCardRule(insetHorizontal = NianjiDimens.SpaceS)
                            MemorialRowItem(row = row, featured = false)
                        }
                    }
                }
            }

            Text(
                text = model.fastDaysNote,
                fontSize = NianjiDimens.FsMeta,
                lineHeight = (NianjiDimens.FsMeta.value * 1.6f).sp,
                color = colors.muted,
            )
        }

        NianjiPageHeader(
            title = "佛菩萨纪念日",
            onBack = onBack,
            fog = true,
            topFog = topFog,
            onHeaderHeight = { headerHeight = it },
        )
    }
}

@Composable
private fun MemorialRowItem(
    row: MemorialRowModel,
    featured: Boolean,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)
    val accent = when {
        row.isToday -> colors.goldText
        featured -> colors.ink
        else -> colors.muted
    }

    val countdown: @Composable () -> Unit = {
        if (featured && !row.isToday) {
            Text(
                text = buildAnnotatedString {
                    withStyle(SpanStyle(fontSize = NianjiDimens.FsMeta, color = colors.muted)) { append("还有 ") }
                    withStyle(
                        SpanStyle(
                            fontSize = NianjiDimens.FsDayTitle,
                            fontWeight = FontWeight.Medium,
                            color = colors.ink,
                        ),
                    ) {
                        append(row.daysAway.toString())
                    }
                    withStyle(SpanStyle(fontSize = NianjiDimens.FsMeta, color = colors.muted)) { append(" 天") }
                },
            )
        } else {
            Text(
                text = row.countdown,
                fontSize = if (featured) NianjiDimens.FsBody else NianjiDimens.FsNote,
                fontWeight = if (row.isToday) FontWeight.Medium else FontWeight.Normal,
                color = accent,
            )
        }
    }

    val mod = Modifier
        .fillMaxWidth()
        .padding(horizontal = 14.dp, vertical = 12.dp)
        .semantics(mergeDescendants = true) { contentDescription = row.spoken }

    if (stacked) {
        Column(modifier = mod, verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs)) {
            Text(
                text = row.name,
                fontFamily = fonts.name,
                fontSize = NianjiDimens.FsValue,
                color = colors.text,
            )
            Text(
                text = row.detail,
                fontSize = NianjiDimens.FsNote,
                color = colors.muted,
            )
            countdown()
        }
    } else {
        Row(
            modifier = mod,
            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceM),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
            ) {
                Text(
                    text = row.name,
                    fontFamily = fonts.name,
                    fontSize = NianjiDimens.FsValue,
                    color = colors.text,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = row.detail,
                    fontSize = NianjiDimens.FsNote,
                    color = colors.muted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            countdown()
        }
    }
}
