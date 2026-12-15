package com.app.nianji.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.ripple
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.app.nianji.presentation.CHROME_MAX_FONT_SCALE
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlin.math.min

/** 48dp 圆形细线图标按钮，页头返回、新建、设置等共用。 */
@Composable
fun HeaderIconButton(
    glyph: NianjiIconGlyph,
    contentDescription: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    color: Color = NianjiTheme.colors.text,
    enabled: Boolean = true,
) {
    val colors = NianjiTheme.colors
    val interaction = remember { MutableInteractionSource() }
    Box(
        modifier = modifier
            .size(NianjiDimens.MinTouch)
            .clip(CircleShape)
            .clickable(
                enabled = enabled,
                role = Role.Button,
                interactionSource = interaction,
                indication = ripple(bounded = true, color = colors.pressWash),
                onClick = onClick,
            )
            .semantics { this.contentDescription = contentDescription },
        contentAlignment = Alignment.Center,
    ) {
        NianjiIcon(
            glyph = glyph,
            size = 24.dp,
            color = if (enabled) color else colors.placeholder,
            fixed = true,
        )
    }
}

/** 带返回箭头的整页共用页头；标题单行超宽先缩至 FsBody 再省略；开启 fog 后叠接顶部渐进羽化雾。 */
@Composable
fun NianjiPageHeader(
    title: String,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    titleAsName: Boolean = false,
    canBack: Boolean = true,
    fog: Boolean = false,
    topFog: Boolean = false,
    onHeaderHeight: ((Dp) -> Unit)? = null,
    trailing: @Composable RowScope.() -> Unit = {},
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val density = LocalDensity.current
    var measuredHeight by remember { mutableStateOf(60.dp) }
    var reportedHeight by remember { mutableStateOf<Dp?>(null) }
    val chromeRatio = min(CHROME_MAX_FONT_SCALE, NianjiTheme.fontScale) / NianjiTheme.fontScale
    val titleMaxFontSize = NianjiDimens.FsSection * chromeRatio
    val titleMinFontSize = NianjiDimens.FsBody * chromeRatio

    val headerContent: @Composable () -> Unit = {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(if (fog) Color.Transparent else colors.paper)
                .onSizeChanged { sz ->
                    val next = with(density) { sz.height.toDp() }
                    if (next > 0.dp && next != reportedHeight) {
                        measuredHeight = next
                        reportedHeight = next
                        onHeaderHeight?.invoke(next)
                    }
                }
                .statusBarsPadding()
                .padding(start = 0.dp, end = 12.dp, top = 4.dp, bottom = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            HeaderIconButton(
                glyph = NianjiIcons.Back,
                contentDescription = "返回",
                onClick = onBack,
                enabled = canBack,
            )
            AutoFitSingleLineText(
                text = title,
                maxFontSize = titleMaxFontSize,
                minFontSize = titleMinFontSize,
                fontFamily = if (titleAsName) fonts.name else fonts.title,
                color = colors.text,
                modifier = Modifier
                    .weight(1f)
                    .padding(start = NianjiDimens.SpaceXs),
            )
            trailing()
        }
    }

    if (fog) {
        Box(modifier = modifier.fillMaxWidth(), contentAlignment = Alignment.TopStart) {
            EdgeFog(
                edge = FogEdge.TOP,
                active = topFog,
                height = measuredHeight + NianjiDimens.FogTail,
            )
            headerContent()
        }
    } else {
        Box(modifier = modifier.fillMaxWidth()) {
            headerContent()
        }
    }
}
