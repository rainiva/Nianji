package com.app.nianji.ui.settings

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.app.nianji.infrastructure.openFeedbackPage
import com.app.nianji.infrastructure.readAppVersionName
import com.app.nianji.presentation.FAQ
import com.app.nianji.presentation.FEEDBACK_OPEN_FAILED
import com.app.nianji.ui.components.ExpandChevron
import com.app.nianji.ui.components.FieldNote
import com.app.nianji.ui.components.NianjiFogBox
import com.app.nianji.ui.components.NianjiOutlineWideButton
import com.app.nianji.ui.components.NianjiPageHeader
import com.app.nianji.ui.components.NoteTone
import com.app.nianji.ui.components.isTopFogActive
import com.app.nianji.ui.components.nianjiFogSource
import com.app.nianji.ui.components.nianjiSpringOverscroll
import com.app.nianji.ui.components.rememberNianjiSpringOverscroll
import com.app.nianji.ui.components.nianjiFlatRowClickable
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme

/** 帮助与反馈页：14 条常见问题全程离线展开阅读；底部「问题反馈」经系统浏览器打开独立反馈网页。 */
@Composable
fun HelpScreen(
    onBack: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val reduced = NianjiTheme.reducedMotion
    val context = LocalContext.current
    val scrollState = rememberScrollState()
    val versionName = remember { readAppVersionName() }

    var headerHeight by remember { mutableStateOf(64.dp) }
    var expandedSet by remember { mutableStateOf(emptySet<Int>()) }
    var openFailed by remember { mutableStateOf(false) }

    val overscroll = rememberNianjiSpringOverscroll()
    val topFog by remember { derivedStateOf { isTopFogActive(scrollState, overscroll) } }

    NianjiFogBox(modifier = Modifier.fillMaxSize().background(colors.paper)) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .nianjiFogSource(scrollState, overscroll)
                .nianjiSpringOverscroll(overscroll)
                .verticalScroll(scrollState)
                .navigationBarsPadding()
                .padding(horizontal = NianjiDimens.Gutter),
        ) {
            Spacer(modifier = Modifier.height(headerHeight + NianjiDimens.SpaceXs))

            Text(
                text = "常见问题",
                fontSize = NianjiDimens.FsNote,
                color = colors.muted,
                modifier = Modifier.padding(bottom = 6.dp),
            )

            FAQ.forEachIndexed { index, item ->
                if (index > 0) {
                    Box(modifier = Modifier.fillMaxWidth().height(0.5.dp).background(colors.rule))
                }
                val expanded = index in expandedSet
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                        .nianjiFlatRowClickable(role = Role.Button) {
                            expandedSet = if (expanded) expandedSet - index else expandedSet + index
                        }
                        .semantics(mergeDescendants = true) {
                            contentDescription = "${item.question}，${if (expanded) "已展开" else "已收起"}"
                        }
                        .padding(vertical = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = item.question,
                        fontSize = NianjiDimens.FsBody,
                        fontWeight = if (expanded) FontWeight.Medium else FontWeight.Normal,
                        color = if (expanded) colors.ink else colors.text,
                        modifier = Modifier.weight(1f),
                    )
                    ExpandChevron(
                        expanded = expanded,
                        color = if (expanded) colors.ink else colors.muted,
                    )
                }

                AnimatedVisibility(
                    visible = expanded,
                    enter = fadeIn(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)) +
                        expandVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
                    exit = fadeOut(tween(if (reduced) 0 else NianjiDimens.EXPAND_FADE_OUT_MS)) +
                        shrinkVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(bottom = 14.dp)
                            .height(IntrinsicSize.Min),
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .width(2.dp)
                                .fillMaxHeight()
                                .background(colors.rule),
                        )
                        Text(
                            text = item.answer,
                            fontSize = NianjiDimens.FsBody,
                            lineHeight = (NianjiDimens.FsBody.value * 1.65f).sp,
                            color = colors.muted,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(NianjiDimens.SpaceL))

            NianjiOutlineWideButton(
                label = "问题反馈",
                onClick = {
                    openFailed = !openFeedbackPage(context, versionName)
                },
            )
            Text(
                text = "在浏览器中填写，发送给开发者",
                fontSize = NianjiDimens.FsNote,
                color = colors.muted,
                textAlign = TextAlign.Center,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = NianjiDimens.SpaceS),
            )
            FieldNote(
                text = if (openFailed) FEEDBACK_OPEN_FAILED else null,
                tone = NoteTone.ERROR,
            )

            Spacer(modifier = Modifier.height(28.dp))
        }

        NianjiPageHeader(
            title = "帮助与反馈",
            onBack = onBack,
            fog = true,
            topFog = topFog,
            onHeaderHeight = { headerHeight = it },
        )
    }
}
