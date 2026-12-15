package com.app.nianji.ui.record

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import com.app.nianji.presentation.ImpactView
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.components.NianjiCard
import com.app.nianji.ui.components.NianjiCardRule
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme

/** 影响预览结论标题与副注，留在滚动区外固定在顶部。 */
@Composable
fun ImpactTitle(
    title: String,
    subtitle: String = "",
    modifier: Modifier = Modifier,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
    ) {
        Text(
            text = title,
            fontFamily = fonts.title,
            fontSize = NianjiDimens.FsSection,
            color = colors.text,
            modifier = Modifier.fillMaxWidth(),
        )
        if (subtitle.isNotEmpty()) {
            Text(
                text = subtitle,
                fontSize = NianjiDimens.FsNote,
                color = colors.muted,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@Composable
private fun ImpactChangeText(from: String, to: String) {
    val colors = NianjiTheme.colors
    val annotated = buildAnnotatedString {
        withStyle(SpanStyle(color = colors.muted, fontSize = NianjiDimens.FsNote)) {
            append(from)
            append(" → ")
        }
        withStyle(
            SpanStyle(
                color = colors.ink,
                fontSize = NianjiDimens.FsValue,
                fontWeight = FontWeight.Medium,
            ),
        ) {
            append(to)
        }
    }
    Text(text = annotated)
}

/** 顺序日记录与使用前进度共用的影响中段：润玉卡内仅列变化项，卡外单行轻注“下次续读”。 */
@Composable
fun ImpactPreview(
    impact: ImpactView,
    modifier: Modifier = Modifier,
    dimmed: Boolean = false,
    summaryBg: Color = NianjiTheme.colors.surface,
) {
    val colors = NianjiTheme.colors
    val stacked = stackedAt(NianjiTheme.fontScale)

    Column(
        modifier = modifier
            .fillMaxWidth()
            .alpha(if (dimmed) 0.45f else 1f),
    ) {
        if (impact.rows.isNotEmpty() || impact.totals.isNotEmpty()) {
            NianjiCard(backgroundColor = summaryBg) {
                impact.rows.forEachIndexed { index, row ->
                    if (index > 0) NianjiCardRule(insetHorizontal = 16.dp)
                    val rowMod = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 12.dp)
                        .semantics(mergeDescendants = true) { contentDescription = row.accessibility }
                    if (stacked) {
                        Column(
                            modifier = rowMod,
                            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                        ) {
                            Text(
                                text = row.date,
                                fontSize = NianjiDimens.FsBody,
                                fontWeight = FontWeight.Medium,
                                color = colors.label,
                            )
                            ImpactChangeText(from = row.from, to = row.to)
                        }
                    } else {
                        Row(
                            modifier = rowMod,
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = row.date,
                                fontSize = NianjiDimens.FsBody,
                                fontWeight = FontWeight.Medium,
                                color = colors.label,
                            )
                            ImpactChangeText(from = row.from, to = row.to)
                        }
                    }
                }
                impact.totals.forEachIndexed { index, item ->
                    if (impact.rows.isNotEmpty() || index > 0) NianjiCardRule(insetHorizontal = 16.dp)
                    val itemMod = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 12.dp)
                        .semantics(mergeDescendants = true) { contentDescription = item.accessibility }
                    if (stacked) {
                        Column(
                            modifier = itemMod,
                            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                        ) {
                            Text(
                                text = item.label,
                                fontSize = NianjiDimens.FsBody,
                                fontWeight = FontWeight.Medium,
                                color = colors.label,
                            )
                            if (item.from != null) {
                                ImpactChangeText(from = item.from!!, to = item.to)
                            } else {
                                Text(
                                    text = item.to,
                                    fontSize = NianjiDimens.FsValue,
                                    fontWeight = FontWeight.Medium,
                                    color = colors.ink,
                                )
                            }
                        }
                    } else {
                        Row(
                            modifier = itemMod,
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = item.label,
                                fontSize = NianjiDimens.FsBody,
                                fontWeight = FontWeight.Medium,
                                color = colors.label,
                            )
                            if (item.from != null) {
                                ImpactChangeText(from = item.from!!, to = item.to)
                            } else {
                                Text(
                                    text = item.to,
                                    fontSize = NianjiDimens.FsValue,
                                    fontWeight = FontWeight.Medium,
                                    color = colors.ink,
                                )
                            }
                        }
                    }
                }
            }
        }

        if (impact.nextText.isNotEmpty()) {
            val nextMod = Modifier
                .fillMaxWidth()
                .padding(top = NianjiDimens.SpaceM)
                .semantics(mergeDescendants = true) { contentDescription = "下次续读 ${impact.nextText}" }
            if (stacked) {
                Column(
                    modifier = nextMod,
                    verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                ) {
                    Text(
                        text = "下次续读",
                        fontSize = NianjiDimens.FsNote,
                        color = colors.muted,
                    )
                    Text(
                        text = impact.nextText,
                        fontSize = NianjiDimens.FsNote,
                        fontWeight = FontWeight.Medium,
                        color = colors.label,
                    )
                }
            } else {
                Row(
                    modifier = nextMod,
                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "下次续读",
                        fontSize = NianjiDimens.FsNote,
                        color = colors.muted,
                    )
                    Text(
                        text = impact.nextText,
                        fontSize = NianjiDimens.FsNote,
                        fontWeight = FontWeight.Medium,
                        color = colors.label,
                        textAlign = TextAlign.End,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }
}
