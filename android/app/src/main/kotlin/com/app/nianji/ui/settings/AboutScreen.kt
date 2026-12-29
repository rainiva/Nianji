package com.app.nianji.ui.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.app.nianji.infrastructure.readAppVersionName
import com.app.nianji.presentation.LotusState
import com.app.nianji.ui.components.LinkRow
import com.app.nianji.ui.components.LotusMarkCanvas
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

private val ABOUT_LOTUS_SIZE = 88.dp

/** 关于与隐私扉页：居中莲花与口号印于宣纸，下方润玉双入口直达离线隐私政策全文与霞鹜文楷许可。 */
@Composable
fun AboutScreen(
    onBack: () -> Unit,
    onOpenPrivacyPolicy: () -> Unit,
    onOpenLicense: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val scrollState = rememberScrollState()
    val versionName = remember { readAppVersionName() }
    var headerHeight by remember { mutableStateOf(64.dp) }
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
                .padding(
                    start = NianjiDimens.TabGutter,
                    end = NianjiDimens.TabGutter,
                    top = headerHeight + NianjiDimens.SpaceS,
                    bottom = NianjiDimens.SpaceL,
                ),
            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceM),
        ) {
            val brandSpoken = if (versionName.isEmpty()) {
                "念迹，念念有迹，久久成章"
            } else {
                "念迹，念念有迹，久久成章，版本 $versionName"
            }
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = NianjiDimens.SpaceM, bottom = NianjiDimens.SpaceS)
                    .semantics(mergeDescendants = true) { contentDescription = brandSpoken },
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
            ) {
                LotusMarkCanvas(
                    state = LotusState.PARTIAL,
                    markSize = ABOUT_LOTUS_SIZE,
                    label = "",
                    seamColor = colors.paper,
                    modifier = Modifier.clearAndSetSemantics {},
                )
                Text(
                    text = "念迹",
                    fontFamily = fonts.title,
                    fontSize = NianjiDimens.FsTitle,
                    color = colors.ink,
                    modifier = Modifier.padding(top = NianjiDimens.SpaceS),
                )
                Text(
                    text = "念念有迹，久久成章",
                    fontFamily = fonts.title,
                    fontSize = NianjiDimens.FsNote,
                    color = colors.muted,
                    letterSpacing = 2.sp,
                )
                if (versionName.isNotEmpty()) {
                    Text(
                        text = "版本 $versionName",
                        fontSize = NianjiDimens.FsNote,
                        color = colors.muted,
                        modifier = Modifier.padding(top = NianjiDimens.SpaceM),
                    )
                }
            }

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(vertical = NianjiDimens.SpaceXs),
                contentAlignment = Alignment.Center,
            ) {
                Box(modifier = Modifier.width(40.dp).height(0.75.dp).background(colors.rule))
            }

            Text(
                text = "无需账号 · App 本身不联网 · 记录仅存本机",
                fontSize = NianjiDimens.FsNote,
                lineHeight = (NianjiDimens.FsNote.value * 1.6f).sp,
                color = colors.muted,
                textAlign = TextAlign.Center,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = NianjiDimens.Gutter - NianjiDimens.TabGutter),
            )

            NianjiCard(modifier = Modifier.padding(top = NianjiDimens.SpaceS)) {
                LinkRow(
                    title = "隐私政策",
                    note = "离线查看完整声明",
                    onOpen = onOpenPrivacyPolicy,
                )
                NianjiCardRule(insetHorizontal = NianjiDimens.SpaceM)
                LinkRow(
                    title = "字体许可",
                    note = "霞鹜文楷 · SIL OFL 1.1",
                    onOpen = onOpenLicense,
                )
            }
        }

        NianjiPageHeader(
            title = "关于与隐私",
            onBack = onBack,
            fog = true,
            topFog = topFog,
            onHeaderHeight = { headerHeight = it },
        )
    }
}
