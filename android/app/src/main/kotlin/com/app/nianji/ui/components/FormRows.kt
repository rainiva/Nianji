package com.app.nianji.ui.components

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
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme

/** 设置与列表跳转行（带右箭头，大字号自动将行尾摘要折到第二行）。 */
@Composable
fun LinkRow(
    title: String,
    onOpen: () -> Unit,
    modifier: Modifier = Modifier,
    note: String = "",
    detail: String = "",
    danger: Boolean = false,
    inCard: Boolean = true,
    enabled: Boolean = true,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val stacked = stackedAt(NianjiTheme.fontScale)
    Row(
        modifier = modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = NianjiDimens.MinTouch)
            .then(
                if (inCard) {
                    Modifier.nianjiClickable(enabled = enabled, role = Role.Button, onClick = onOpen)
                } else {
                    Modifier.nianjiFlatRowClickable(enabled = enabled, role = Role.Button, onClick = onOpen)
                },
            )
            .padding(
                start = if (inCard) 16.dp else 0.dp,
                end = if (inCard) 12.dp else 0.dp,
                top = if (inCard) 12.dp else 8.dp,
                bottom = if (inCard) 12.dp else 8.dp,
            ),
        horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
        ) {
            Text(
                text = title,
                fontFamily = fonts.name,
                fontSize = NianjiDimens.FsName,
                color = if (danger) colors.danger else colors.text,
            )
            if (note.isNotEmpty()) {
                Text(
                    text = note,
                    fontSize = NianjiDimens.FsNote,
                    color = colors.muted,
                )
            }
            if (stacked && detail.isNotEmpty()) {
                Text(
                    text = detail,
                    fontSize = NianjiDimens.FsNote,
                    color = colors.muted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        if (!stacked && detail.isNotEmpty()) {
            Text(
                text = detail,
                fontSize = NianjiDimens.FsNote,
                color = colors.muted,
            )
        }
        NianjiIcon(
            glyph = NianjiIcons.Chevron,
            size = if (inCard) 18.dp else 20.dp,
            color = colors.muted,
        )
    }
}

/** 表单末尾不带箭头的行动行（归档、删除等唤起底部轻确认面板的入口）。 */
@Composable
fun ActionRow(
    title: String,
    onOpen: () -> Unit,
    modifier: Modifier = Modifier,
    note: String = "",
    danger: Boolean = false,
    enabled: Boolean = true,
) {
    val colors = NianjiTheme.colors
    Column(
        modifier = modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = NianjiDimens.MinTouch)
            .nianjiFlatRowClickable(enabled = enabled, role = Role.Button, onClick = onOpen)
            .padding(vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
    ) {
        Text(
            text = title,
            fontSize = NianjiDimens.FsBody,
            fontWeight = FontWeight.Medium,
            color = if (danger) colors.danger else colors.text,
        )
        if (note.isNotEmpty()) {
            Text(
                text = note,
                fontSize = NianjiDimens.FsMeta,
                color = colors.muted,
            )
        }
    }
}

/** 页面与记录面板失败的统一提示条；重试按钮恒保 48dp 触控热区。 */
@Composable
fun LoadFailure(
    message: String,
    modifier: Modifier = Modifier,
    showRetry: Boolean = true,
    canRetry: Boolean = true,
    onRetry: () -> Unit = {},
) {
    val colors = NianjiTheme.colors
    val shape = RoundedCornerShape(NianjiDimens.RadiusField)
    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(shape)
            .background(colors.notice)
            .padding(start = 14.dp, end = if (showRetry) 6.dp else 14.dp, top = 8.dp, bottom = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        NianjiIcon(glyph = NianjiIcons.Alert, size = 20.dp, color = colors.text)
        Text(
            text = message,
            fontSize = NianjiDimens.FsBody,
            color = colors.text,
            modifier = Modifier
                .weight(1f)
                .padding(vertical = 4.dp),
        )
        if (showRetry) {
            Box(
                modifier = Modifier
                    .defaultMinSize(minWidth = NianjiDimens.MinTouch, minHeight = NianjiDimens.ButtonHeight)
                    .nianjiInlineActionClickable(
                        enabled = canRetry,
                        role = Role.Button,
                        expandHorizontal = 4.dp,
                        expandVertical = 2.dp,
                        onClick = onRetry,
                    )
                    .padding(horizontal = 8.dp),
                contentAlignment = Alignment.Center,
            ) {
                AutoFitSingleLineText(
                    text = "重试",
                    maxFontSize = NianjiDimens.FsBody,
                    minFontSize = NianjiDimens.FsNote,
                    fontWeight = FontWeight.Medium,
                    color = if (canRetry) colors.ink else colors.muted,
                )
            }
        }
    }
}

/** 表单“更多设置”折叠展开行：主行顶锚定纹丝不动，收起时副标题在下方柔滑显隐、零上下跳动。 */
@Composable
fun MoreSettingsRow(
    expanded: Boolean,
    note: String,
    onToggle: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NianjiTheme.colors
    val reduced = NianjiTheme.reducedMotion
    Column(modifier = modifier.fillMaxWidth()) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = NianjiDimens.SpaceS)
                .height(0.5.dp)
                .background(colors.rule),
        )
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                .nianjiFlatRowClickable(role = Role.Button, onClick = onToggle)
                .semantics(mergeDescendants = true) {
                    contentDescription = if (expanded) "更多设置，已展开" else "更多设置，已收起"
                }
                .padding(vertical = 12.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "更多设置",
                    fontSize = NianjiDimens.FsBody,
                    fontWeight = FontWeight.Medium,
                    color = colors.text,
                    modifier = Modifier.weight(1f),
                )
                ExpandChevron(
                    expanded = expanded,
                    color = if (expanded) colors.ink else colors.muted,
                )
            }
            AnimatedVisibility(
                visible = !expanded,
                enter = fadeIn(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)) +
                    expandVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
                exit = fadeOut(tween(if (reduced) 0 else NianjiDimens.EXPAND_FADE_OUT_MS)) +
                    shrinkVertically(tween(if (reduced) 0 else NianjiDimens.EXPAND_MS)),
            ) {
                Text(
                    text = note,
                    fontSize = NianjiDimens.FsMeta,
                    color = colors.muted,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = NianjiDimens.SpaceXs),
                )
            }
        }
    }
}
