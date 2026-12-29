package com.app.nianji.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.indication
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.app.nianji.presentation.CHROME_MAX_FONT_SCALE
import com.app.nianji.presentation.iconSizeAt
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlin.math.min

enum class NoteTone {
    HELP,
    INFO,
    INK,
    ERROR,
}

/** 全站表单字段主标题：label + FsNote Medium，“（选填）”与次要附注退为 muted。 */
@Composable
fun FieldLabel(
    title: String,
    modifier: Modifier = Modifier,
    optional: Boolean = false,
    detail: String = "",
    count: String = "",
    bottomGap: Dp = NianjiDimens.SpaceXs,
) {
    val colors = NianjiTheme.colors
    val annotated = buildAnnotatedString {
        append(title)
        if (optional) {
            withStyle(SpanStyle(color = colors.muted, fontWeight = FontWeight.Normal)) {
                append("（选填）")
            }
        }
        if (detail.isNotEmpty()) {
            withStyle(SpanStyle(color = colors.muted, fontWeight = FontWeight.Normal)) {
                append(detail)
            }
        }
    }
    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(bottom = bottomGap),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = annotated,
            fontSize = NianjiDimens.FsNote,
            fontWeight = FontWeight.Medium,
            color = colors.label,
            modifier = Modifier.weight(1f),
        )
        if (count.isNotEmpty()) {
            Text(
                text = count,
                fontSize = NianjiDimens.FsNote,
                color = colors.muted,
            )
        }
    }
}

/** 字段下方的一行提示小字（HELP / INFO 带图标 / INK / ERROR），退场时保帧淡出并丝滑收高防跳变。 */
@Composable
fun FieldNote(
    text: String?,
    modifier: Modifier = Modifier,
    tone: NoteTone = NoteTone.HELP,
    topGap: Dp = NianjiDimens.SpaceXs,
) {
    val colors = NianjiTheme.colors
    val reduced = NianjiTheme.reducedMotion
    var renderedText by remember { mutableStateOf(text) }
    if (text != null) renderedText = text
    AnimatedVisibility(
        visible = text != null,
        enter = fadeIn(tween(if (reduced) 0 else 150)) +
            expandVertically(tween(if (reduced) 0 else 150)),
        exit = fadeOut(tween(if (reduced) 0 else 100)) +
            shrinkVertically(tween(if (reduced) 0 else 150)),
        modifier = modifier.fillMaxWidth(),
    ) {
        val display = renderedText
        if (display != null) {
            if (tone == NoteTone.INFO) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = topGap),
                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                    verticalAlignment = Alignment.Top,
                ) {
                    Box(modifier = Modifier.padding(top = 2.dp)) {
                        NianjiIcon(glyph = NianjiIcons.Info, size = 14.dp, color = colors.ink)
                    }
                    Text(
                        text = display,
                        fontSize = NianjiDimens.FsNote,
                        color = colors.label,
                        modifier = Modifier.weight(1f),
                    )
                }
            } else {
                Text(
                    text = display,
                    fontSize = if (tone == NoteTone.HELP) NianjiDimens.FsMeta else NianjiDimens.FsNote,
                    color = when (tone) {
                        NoteTone.ERROR -> colors.danger
                        NoteTone.INK -> colors.ink
                        else -> colors.muted
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = topGap),
                )
            }
        }
    }
}

/** 透明底细边输入框：全框点击聚焦、48dp 清除钮热区、支持单行与多行自然对齐。 */
@Composable
fun NianjiTextField(
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    placeholder: String = "",
    numeric: Boolean = false,
    suffix: String = "",
    singleLine: Boolean = true,
    enabled: Boolean = true,
) {
    val colors = NianjiTheme.colors
    val scale = NianjiTheme.fontScale
    var focused by remember { mutableStateOf(false) }
    val focusRequester = remember { FocusRequester() }
    val showClear = enabled && !numeric && suffix.isEmpty() && focused && value.isNotEmpty()
    val fieldShape = RoundedCornerShape(NianjiDimens.RadiusField)
    val minHeight = if (stackedAt(scale)) {
        maxOf(NianjiDimens.FieldHeight, (NianjiDimens.FsValue.value * scale + 26f).dp)
    } else {
        NianjiDimens.FieldHeight
    }

    Row(
        modifier = modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = minHeight)
            .clip(fieldShape)
            .border(
                BorderStroke(
                    width = if (focused && enabled) 1.dp else 0.5.dp,
                    color = if (focused && enabled) colors.ink else colors.control,
                ),
                shape = fieldShape,
            )
            .pointerInput(focusRequester, enabled) {
                if (!enabled) return@pointerInput
                detectTapGestures { focusRequester.requestFocus() }
            }
            .padding(
                start = 14.dp,
                end = if (showClear) 0.dp else 14.dp,
                top = if (singleLine) 0.dp else 12.dp,
                bottom = if (singleLine) 0.dp else 12.dp,
            ),
        verticalAlignment = if (singleLine) Alignment.CenterVertically else Alignment.Top,
    ) {
        Box(
            modifier = Modifier
                .weight(1f)
                .padding(vertical = if (singleLine) 10.dp else 0.dp),
            contentAlignment = if (singleLine) Alignment.CenterStart else Alignment.TopStart,
        ) {
            if (value.isEmpty() && placeholder.isNotEmpty()) {
                Text(
                    text = placeholder,
                    fontSize = NianjiDimens.FsValue,
                    color = colors.placeholder,
                    maxLines = if (singleLine) 1 else Int.MAX_VALUE,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            BasicTextField(
                value = value,
                onValueChange = { if (enabled) onValueChange(it) },
                enabled = enabled,
                singleLine = singleLine,
                keyboardOptions = KeyboardOptions(
                    keyboardType = if (numeric) KeyboardType.Number else KeyboardType.Text,
                ),
                textStyle = LocalTextStyle.current.copy(
                    fontSize = NianjiDimens.FsValue,
                    color = colors.text,
                    fontFamily = NianjiTheme.fonts.body,
                ),
                cursorBrush = SolidColor(colors.ink),
                modifier = Modifier
                    .fillMaxWidth()
                    .focusRequester(focusRequester)
                    .onFocusChanged { focused = it.isFocused },
            )
        }
        if (showClear) {
            val clearSize = iconSizeAt(20f, scale).dp
            val clearInteraction = remember { MutableInteractionSource() }
            val clearIndication = remember(colors.pressWash) {
                NianjiPressIndication(color = colors.pressWash, pill = true)
            }
            Box(
                modifier = Modifier
                    .size(NianjiDimens.MinTouch)
                    .clickable(
                        role = Role.Button,
                        interactionSource = clearInteraction,
                        indication = null,
                        onClick = { onValueChange("") },
                    )
                    .semantics { contentDescription = "清空" },
                contentAlignment = Alignment.Center,
            ) {
                Box(
                    modifier = Modifier
                        .size(clearSize)
                        .clip(CircleShape)
                        .background(colors.rule)
                        .indication(clearInteraction, clearIndication),
                    contentAlignment = Alignment.Center,
                ) {
                    NianjiIcon(glyph = NianjiIcons.Close, size = 12.dp, color = colors.muted)
                }
            }
        }
        if (suffix.isNotEmpty()) {
            Text(
                text = suffix,
                fontSize = NianjiDimens.FsBody,
                color = colors.muted,
                modifier = Modifier.padding(start = NianjiDimens.SpaceS),
            )
        }
    }
}

@Immutable
data class SegmentOption(
    val label: String,
    val value: String,
)

/** 分段切换（segTrack 轨道 + segThumb 丝滑滑块，带无障碍 Selected 状态）。 */
@Composable
fun SegmentSwitch(
    options: List<SegmentOption>,
    selected: String,
    onSelect: (String) -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    compact: Boolean = false,
) {
    if (options.isEmpty()) return
    val colors = NianjiTheme.colors
    val reduced = NianjiTheme.reducedMotion
    val itemHeight = if (compact) 32.dp else 42.dp
    val selectedIndex = options.indexOfFirst { it.value == selected }.coerceAtLeast(0)
    val duration = if (reduced) 0 else 220
    val chromeRatio = min(CHROME_MAX_FONT_SCALE, NianjiTheme.fontScale) / NianjiTheme.fontScale
    val maxLabelSize = (if (compact) NianjiDimens.FsNote else NianjiDimens.FsBody) * chromeRatio
    val minLabelSize = (if (compact) NianjiDimens.FsMeta else NianjiDimens.FsNote) * chromeRatio
    val pillShape = RoundedCornerShape(NianjiDimens.RadiusPill)

    BoxWithConstraints(
        modifier = modifier
            .fillMaxWidth()
            .clip(pillShape)
            .background(colors.segTrack)
            .padding(3.dp),
    ) {
        val segmentWidth = maxWidth / options.size
        val thumbOffset by animateDpAsState(
            targetValue = segmentWidth * selectedIndex,
            animationSpec = tween(durationMillis = duration, easing = FastOutSlowInEasing),
            label = "segmentThumbOffset",
        )

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(itemHeight),
        ) {
            Box(
                modifier = Modifier
                    .offset(x = thumbOffset)
                    .width(segmentWidth)
                    .fillMaxHeight()
                    .shadow(
                        elevation = 1.dp,
                        shape = pillShape,
                        ambientColor = colors.undoShadow,
                        spotColor = colors.undoShadow,
                    )
                    .clip(pillShape)
                    .background(colors.segThumb)
                    .border(BorderStroke(0.5.dp, colors.undoBorder), shape = pillShape),
            )
            Row(modifier = Modifier.fillMaxWidth().fillMaxHeight()) {
                options.forEach { option ->
                    val isSelected = option.value == selected
                    val textColor by animateColorAsState(
                        targetValue = if (isSelected) colors.ink else colors.muted,
                        animationSpec = tween(durationMillis = duration, easing = FastOutSlowInEasing),
                        label = "segmentTextColor",
                    )
                    val interaction = remember(option.value) { MutableInteractionSource() }
                    val segIndication = remember(colors.pressWash) {
                        NianjiPressIndication(color = colors.pressWash, pill = true)
                    }
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .clip(pillShape)
                            .selectable(
                                selected = isSelected,
                                enabled = enabled,
                                role = Role.Tab,
                                interactionSource = interaction,
                                indication = segIndication,
                                onClick = { onSelect(option.value) },
                            ),
                        contentAlignment = Alignment.Center,
                    ) {
                        AutoFitSingleLineText(
                            text = option.label,
                            maxFontSize = maxLabelSize,
                            minFontSize = minLabelSize,
                            fontWeight = if (isSelected) FontWeight.Medium else FontWeight.Normal,
                            color = textColor,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.padding(horizontal = 4.dp),
                        )
                    }
                }
            }
        }
    }
}

/** 单位/选项胶囊片：视觉保持紧凑 36dp 不撑松行距，零占位外扩触控热区，按压态严锁在边框内。 */
@Composable
fun UnitChip(
    label: String,
    selected: Boolean,
    onSelect: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    val colors = NianjiTheme.colors
    val stacked = stackedAt(NianjiTheme.fontScale)
    val shape = RoundedCornerShape(NianjiDimens.RadiusPill)
    val interaction = remember { MutableInteractionSource() }
    val chipIndication = remember(colors.pressWash) {
        NianjiPressIndication(color = colors.pressWash, pill = true)
    }
    val visualHeight = if (stacked) NianjiDimens.MinTouch else NianjiDimens.ButtonHeight
    val touchExtraV = if (stacked) 0.dp else 4.dp

    Box(
        modifier = modifier
            .compactTouchFrame(extraVertical = touchExtraV)
            .selectable(
                selected = selected,
                enabled = enabled,
                role = Role.RadioButton,
                interactionSource = interaction,
                indication = null,
                onClick = onSelect,
            )
            .padding(vertical = touchExtraV),
        contentAlignment = Alignment.Center,
    ) {
        Box(
            modifier = Modifier
                .defaultMinSize(minWidth = NianjiDimens.MinTouch, minHeight = visualHeight)
                .clip(shape)
                .background(if (selected) colors.inkSoft else Color.Transparent)
                .border(
                    BorderStroke(
                        width = if (selected) 1.dp else 0.5.dp,
                        color = if (selected) colors.ink else colors.control,
                    ),
                    shape = shape,
                )
                .indication(interaction, chipIndication)
                .padding(horizontal = 14.dp, vertical = if (stacked) 8.dp else 0.dp),
            contentAlignment = Alignment.Center,
        ) {
            AutoFitSingleLineText(
                text = label,
                maxFontSize = NianjiDimens.FsBody,
                minFontSize = NianjiDimens.FsNote,
                fontWeight = if (selected) FontWeight.Medium else FontWeight.Normal,
                color = if (selected) colors.ink else colors.text,
            )
        }
    }
}
