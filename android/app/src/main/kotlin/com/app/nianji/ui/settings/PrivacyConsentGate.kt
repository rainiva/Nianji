package com.app.nianji.ui.settings

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.app.nianji.presentation.LotusState
import com.app.nianji.presentation.PRIVACY_CONSENT_HIGHLIGHTS
import com.app.nianji.presentation.PRIVACY_CONSENT_SUMMARY
import com.app.nianji.ui.components.FieldNote
import com.app.nianji.ui.components.LotusMarkCanvas
import com.app.nianji.ui.components.NianjiIcon
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.components.NianjiPrimaryButton
import com.app.nianji.ui.components.NianjiSoftButton
import com.app.nianji.ui.components.NoteTone
import com.app.nianji.ui.components.nianjiClickable
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme

/**
 * 首次启动宣纸风隐私同意门禁：
 * 在用户明确点「同意并继续」前不初始化业务数据库、不写入修习数据，支持应用内离线完整阅读隐私政策。
 */
@Composable
fun PrivacyConsentGate(
    onAccept: () -> Boolean,
    onDeclineExit: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    var readingPolicy by remember { mutableStateOf(false) }
    var saveError by remember { mutableStateOf<String?>(null) }

    BackHandler(enabled = readingPolicy) {
        readingPolicy = false
    }

    if (readingPolicy) {
        PrivacyPolicyScreen(onBack = { readingPolicy = false })
        return
    }

    val cardShape = RoundedCornerShape(NianjiDimens.RadiusSheet)
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.paper)
            .statusBarsPadding()
            .navigationBarsPadding()
            .padding(horizontal = NianjiDimens.Gutter, vertical = NianjiDimens.SpaceL),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            modifier = Modifier
                .widthIn(max = 420.dp)
                .fillMaxWidth()
                .shadow(10.dp, shape = cardShape, ambientColor = colors.shadow, spotColor = colors.shadow)
                .clip(cardShape)
                .background(colors.surface)
                .border(BorderStroke(0.75.dp, colors.cardBorder), cardShape)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 22.dp, vertical = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceM),
        ) {
            LotusMarkCanvas(
                state = LotusState.PARTIAL,
                markSize = 56.dp,
                label = "",
                seamColor = colors.surface,
                modifier = Modifier.clearAndSetSemantics {},
            )

            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
            ) {
                Text(
                    text = "欢迎使用念迹",
                    fontFamily = fonts.title,
                    fontSize = NianjiDimens.FsTitle,
                    color = colors.ink,
                    textAlign = TextAlign.Center,
                )
                Text(
                    text = PRIVACY_CONSENT_HIGHLIGHTS,
                    fontSize = NianjiDimens.FsMeta,
                    color = colors.muted,
                    textAlign = TextAlign.Center,
                )
            }

            Text(
                text = PRIVACY_CONSENT_SUMMARY,
                fontSize = NianjiDimens.FsBody,
                lineHeight = (NianjiDimens.FsBody.value * 1.6f).sp,
                color = colors.text,
                modifier = Modifier.fillMaxWidth(),
            )

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                    .clip(RoundedCornerShape(NianjiDimens.RadiusField))
                    .background(colors.paper)
                    .border(BorderStroke(0.5.dp, colors.cardBorder), RoundedCornerShape(NianjiDimens.RadiusField))
                    .nianjiClickable(role = Role.Button) { readingPolicy = true }
                    .semantics(mergeDescendants = true) { contentDescription = "查看完整《念迹隐私政策》" }
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "查看完整《念迹隐私政策》",
                    fontSize = NianjiDimens.FsNote,
                    fontWeight = FontWeight.Medium,
                    color = colors.ink,
                    modifier = Modifier.weight(1f),
                )
                NianjiIcon(glyph = NianjiIcons.Chevron, size = 16.dp, color = colors.ink, fixed = true)
            }

            if (saveError != null) {
                FieldNote(text = saveError, tone = NoteTone.ERROR, topGap = 0.dp)
            }

            Spacer(modifier = Modifier.height(NianjiDimens.SpaceXs))

            Column(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
            ) {
                NianjiPrimaryButton(
                    label = "同意并继续",
                    onClick = {
                        saveError = null
                        if (!onAccept()) {
                            saveError = "没能保存同意状态，请重试"
                        }
                    },
                    modifier = Modifier.fillMaxWidth(),
                )
                NianjiSoftButton(
                    label = "暂不同意并退出",
                    onClick = onDeclineExit,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}
