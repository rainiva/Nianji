package com.app.nianji.ui.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.app.nianji.infrastructure.readAssetUtf8
import com.app.nianji.presentation.LICENSE_READ_FAILED
import com.app.nianji.presentation.PRIVACY_POLICY_EFFECTIVE_DATE
import com.app.nianji.presentation.PRIVACY_POLICY_SECTIONS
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
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** 应用内完整离线《念迹隐私政策》阅读页（首启同意弹窗与「关于与隐私」共用，零联网）。 */
@Composable
fun PrivacyPolicyScreen(
    onBack: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val scrollState = rememberScrollState()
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
                    start = NianjiDimens.Gutter,
                    end = NianjiDimens.Gutter,
                    top = headerHeight + NianjiDimens.SpaceS,
                    bottom = 28.dp,
                ),
            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceL),
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs)) {
                Text(
                    text = "念迹隐私政策",
                    fontFamily = fonts.title,
                    fontSize = NianjiDimens.FsTitle,
                    color = colors.text,
                )
                Text(
                    text = "生效日期：$PRIVACY_POLICY_EFFECTIVE_DATE",
                    fontSize = NianjiDimens.FsNote,
                    color = colors.muted,
                )
            }

            PRIVACY_POLICY_SECTIONS.forEach { section ->
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                ) {
                    Text(
                        text = section.title,
                        fontSize = NianjiDimens.FsName,
                        fontWeight = FontWeight.Medium,
                        color = colors.ink,
                    )
                    section.paragraphs.forEach { paragraph ->
                        Text(
                            text = paragraph,
                            fontSize = NianjiDimens.FsBody,
                            lineHeight = (NianjiDimens.FsBody.value * 1.65f).sp,
                            color = colors.text,
                        )
                    }
                }
            }
        }

        NianjiPageHeader(
            title = "隐私政策",
            onBack = onBack,
            fog = true,
            topFog = topFog,
            onHeaderHeight = { headerHeight = it },
        )
    }
}

/** 霞鹜文楷 SIL OFL 1.1 许可全文页（直接离线读取打包资产 assets/fonts/OFL.txt）。 */
@Composable
fun LicenseScreen(
    onBack: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val appContext = LocalContext.current.applicationContext
    val scrollState = rememberScrollState()
    var headerHeight by remember { mutableStateOf(64.dp) }
    var licenseText by remember { mutableStateOf("") }
    var failure by remember { mutableStateOf<String?>(null) }
    var loading by remember { mutableStateOf(false) }
    var reloadSeq by remember { mutableIntStateOf(0) }

    LaunchedEffect(reloadSeq) {
        loading = true
        failure = null
        try {
            licenseText = withContext(Dispatchers.IO) { readAssetUtf8(appContext, "fonts/OFL.txt") }
        } catch (e: CancellationException) {
            throw e
        } catch (_: Throwable) {
            failure = LICENSE_READ_FAILED
        } finally {
            loading = false
        }
    }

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
            Spacer(modifier = Modifier.height(headerHeight + NianjiDimens.SpaceM))

            if (failure != null) {
                LoadFailure(
                    message = failure!!,
                    canRetry = !loading,
                    onRetry = { reloadSeq += 1 },
                    modifier = Modifier.padding(bottom = NianjiDimens.SpaceM),
                )
            }

            if (licenseText.isNotEmpty()) {
                Text(
                    text = licenseText,
                    fontSize = NianjiDimens.FsBody,
                    lineHeight = (NianjiDimens.FsBody.value * 1.55f).sp,
                    color = colors.text,
                )
            }

            Spacer(modifier = Modifier.height(28.dp))
        }

        NianjiPageHeader(
            title = "字体许可",
            onBack = onBack,
            fog = true,
            topFog = topFog,
            onHeaderHeight = { headerHeight = it },
        )
    }
}
