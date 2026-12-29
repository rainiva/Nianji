package com.app.nianji.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.indication
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.zIndex
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlin.math.max

/** 单行自适应缩字文本：超宽时先按 1sp 步进缩小至 minFontSize，触底后再省略（大字号原则 3）。 */
@Composable
fun AutoFitSingleLineText(
    text: String,
    maxFontSize: TextUnit,
    minFontSize: TextUnit,
    color: Color,
    modifier: Modifier = Modifier,
    fontWeight: FontWeight = FontWeight.Normal,
    fontFamily: FontFamily = NianjiTheme.fonts.body,
    textAlign: TextAlign = TextAlign.Start,
) {
    val maxSp = maxFontSize.value
    val minSp = minFontSize.value.coerceAtMost(maxSp)
    val fontScale = NianjiTheme.fontScale
    var currentSp by remember(text, maxSp, minSp, fontScale, fontFamily) { mutableFloatStateOf(maxSp) }

    Text(
        text = text,
        fontSize = currentSp.sp,
        fontWeight = fontWeight,
        fontFamily = fontFamily,
        color = color,
        textAlign = textAlign,
        maxLines = 1,
        softWrap = false,
        overflow = TextOverflow.Ellipsis,
        onTextLayout = { result ->
            if (result.didOverflowWidth && currentSp > minSp) {
                currentSp = max(minSp, currentSp - 1f)
            }
        },
        modifier = modifier,
    )
}

/** 润玉浅宣圆角卡片（默认 surface 底 + 0.75dp cardBorder 细描边）。 */
@Composable
fun NianjiCard(
    modifier: Modifier = Modifier,
    backgroundColor: Color = NianjiTheme.colors.surface,
    borderColor: Color = NianjiTheme.colors.cardBorder,
    radius: Dp = NianjiDimens.RadiusCard,
    content: @Composable ColumnScope.() -> Unit,
) {
    val shape = RoundedCornerShape(radius)
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(shape)
            .background(backgroundColor)
            .border(BorderStroke(0.75.dp, borderColor), shape = shape),
        content = content,
    )
}

/** 卡片内发丝分界细线（0.5dp 发丝质感 rule 色，可左右内缩；全站不用 Material Divider）。 */
@Composable
fun NianjiCardRule(
    modifier: Modifier = Modifier,
    insetHorizontal: Dp = 16.dp,
) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = insetHorizontal)
            .height(0.5.dp)
            .background(NianjiTheme.colors.rule),
    )
}

/** 通栏实心主按钮（inkFill 底 + onInk 字；禁用态默认退为 softBtn + muted，可按需覆盖禁用底色）。 */
@Composable
fun NianjiPrimaryButton(
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    fontSize: TextUnit = NianjiDimens.FsValue,
    enabled: Boolean = true,
    disabledBackgroundColor: Color = NianjiTheme.colors.softBtn,
) {
    val colors = NianjiTheme.colors
    val stacked = stackedAt(NianjiTheme.fontScale)
    val shape = RoundedCornerShape(NianjiDimens.RadiusPill)
    Box(
        modifier = modifier
            .defaultMinSize(minHeight = NianjiDimens.WideButtonHeight)
            .clip(shape)
            .background(if (enabled) colors.inkFill else disabledBackgroundColor)
            .nianjiClickable(enabled = enabled, role = Role.Button, pill = true, onClick = onClick)
            .padding(horizontal = 16.dp, vertical = if (stacked) 12.dp else 0.dp),
        contentAlignment = Alignment.Center,
    ) {
        AutoFitSingleLineText(
            text = label,
            maxFontSize = fontSize,
            minFontSize = NianjiDimens.FsNote,
            fontWeight = FontWeight.Medium,
            color = if (enabled) colors.onInk else colors.muted,
            textAlign = TextAlign.Center,
        )
    }
}

/** 无框极淡浅底次按钮（softBtn 底 + text 字），用于确认面板取消与返回修改。 */
@Composable
fun NianjiSoftButton(
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    fontSize: TextUnit = NianjiDimens.FsBody,
    enabled: Boolean = true,
) {
    val colors = NianjiTheme.colors
    val stacked = stackedAt(NianjiTheme.fontScale)
    val shape = RoundedCornerShape(NianjiDimens.RadiusPill)
    Box(
        modifier = modifier
            .defaultMinSize(minHeight = NianjiDimens.WideButtonHeight)
            .clip(shape)
            .background(colors.softBtn)
            .nianjiClickable(enabled = enabled, role = Role.Button, pill = true, onClick = onClick)
            .padding(horizontal = 16.dp, vertical = if (stacked) 12.dp else 0.dp),
        contentAlignment = Alignment.Center,
    ) {
        AutoFitSingleLineText(
            text = label,
            maxFontSize = fontSize,
            minFontSize = NianjiDimens.FsNote,
            fontWeight = FontWeight.Medium,
            color = if (enabled) colors.text else colors.muted,
            textAlign = TextAlign.Center,
        )
    }
}

/** 通栏空心胶囊次要按钮（1dp ink 边 + ink 字，默认 48dp 与鸿蒙一致，并排场景可传 WideButtonHeight 等齐）。 */
@Composable
fun NianjiOutlineWideButton(
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: NianjiIconGlyph? = null,
    minHeight: Dp = NianjiDimens.MinTouch,
    enabled: Boolean = true,
) {
    val colors = NianjiTheme.colors
    val stacked = stackedAt(NianjiTheme.fontScale)
    val shape = RoundedCornerShape(NianjiDimens.RadiusPill)
    val tint = if (enabled) colors.ink else colors.muted
    Row(
        modifier = modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = minHeight)
            .clip(shape)
            .border(BorderStroke(1.dp, tint), shape = shape)
            .nianjiClickable(enabled = enabled, role = Role.Button, pill = true, onClick = onClick)
            .semantics(mergeDescendants = true) { contentDescription = label }
            .padding(horizontal = 16.dp, vertical = if (stacked) 10.dp else 0.dp),
        horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) {
            NianjiIcon(glyph = icon, size = NianjiDimens.OutlineIconSize, color = tint)
        }
        AutoFitSingleLineText(
            text = label,
            maxFontSize = NianjiDimens.FsBody,
            minFontSize = NianjiDimens.FsNote,
            color = tint,
        )
    }
}

/** 紧凑空心胶囊按钮（今日页行主按钮 / 表单添加子项）：零占位外扩至 48dp 真热区，按压态严格锁在可视胶囊边框内。 */
@Composable
fun NianjiCompactOutlineButton(
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: NianjiIconGlyph? = null,
    softBorder: Boolean = false,
    minHeight: Dp = NianjiDimens.ButtonHeight,
    minWidth: Dp = 0.dp,
    fontSize: TextUnit = NianjiDimens.FsNote,
    enabled: Boolean = true,
    interactive: Boolean = true,
) {
    val colors = NianjiTheme.colors
    val stacked = stackedAt(NianjiTheme.fontScale)
    val shape = RoundedCornerShape(NianjiDimens.RadiusPill)
    val tint = if (enabled) colors.ink else colors.muted
    val borderColor = if (!enabled) colors.rule else if (softBorder) colors.inkBorderSoft else colors.inkBorderBtn
    val visualMinHeight = if (stacked) NianjiDimens.MinTouch else minHeight
    val touchExtraV = ((NianjiDimens.MinTouch - visualMinHeight) / 2f).coerceAtLeast(0.dp)
    val interaction = remember { MutableInteractionSource() }
    val pressIndication = remember(colors.pressWash) {
        NianjiPressIndication(color = colors.pressWash, pill = true)
    }

    Box(
        modifier = modifier
            .then(
                if (interactive) {
                    Modifier
                        .compactTouchFrame(extraVertical = touchExtraV)
                        .clickable(
                            enabled = enabled,
                            role = Role.Button,
                            interactionSource = interaction,
                            indication = null,
                            onClick = onClick,
                        )
                        .semantics(mergeDescendants = true) { contentDescription = label }
                        .padding(vertical = touchExtraV)
                } else {
                    Modifier
                },
            ),
        contentAlignment = Alignment.Center,
    ) {
        Row(
            modifier = Modifier
                .defaultMinSize(minWidth = maxOf(minWidth, NianjiDimens.MinTouch), minHeight = visualMinHeight)
                .clip(shape)
                .border(BorderStroke(if (softBorder) 0.75.dp else 1.dp, borderColor), shape = shape)
                .then(if (interactive) Modifier.indication(interaction, pressIndication) else Modifier)
                .padding(
                    horizontal = 14.dp,
                    vertical = if (stacked) 8.dp else 0.dp,
                ),
            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs, Alignment.CenterHorizontally),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (icon != null) {
                NianjiIcon(glyph = icon, size = 16.dp, color = tint)
            }
            AutoFitSingleLineText(
                text = label,
                maxFontSize = fontSize,
                minFontSize = NianjiDimens.FsMeta,
                fontWeight = FontWeight.Medium,
                color = tint,
            )
        }
    }
}

/** 底部保存栏向上投射柔和暖墨阴影（对齐鸿蒙 offsetY: -2 阴影；列表未触底时浮起分界，触底时平滑融回宣纸）。 */
@Composable
fun Modifier.nianjiFooterTopShadow(raised: Boolean): Modifier {
    if (!raised) return this
    val colors = NianjiTheme.colors
    val dark = NianjiTheme.dark
    val peakAlpha = if (dark) 0.24f else 0.08f
    return this
        .zIndex(1f)
        .drawBehind {
            val shadowHeight = 10.dp.toPx()
            drawRect(
                brush = Brush.verticalGradient(
                    colors = listOf(Color.Transparent, colors.shadow.copy(alpha = peakAlpha)),
                    startY = -shadowHeight,
                    endY = 0f,
                ),
                topLeft = Offset(0f, -shadowHeight),
                size = Size(size.width, shadowHeight),
            )
        }
}
