package com.app.nianji.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.app.nianji.presentation.QuickUndo
import com.app.nianji.presentation.quickUndoText
import com.app.nianji.presentation.stackedAt
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme

/**
 * 今日页“按目标记录”之后浮在底栏上方的撤销浮签：
 * 素宣白玉紧凑浮签，常规字号居中收紧并保 48dp 触控热区，大字号撑宽切 12dp 圆角。
 */
@Composable
fun QuickUndoBar(
    undo: QuickUndo,
    onUndo: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NianjiTheme.colors
    val stacked = stackedAt(NianjiTheme.fontScale)
    val radius = if (stacked) NianjiDimens.RadiusCard else NianjiDimens.RadiusPill
    val shape = RoundedCornerShape(radius)
    val spoken = quickUndoText(undo)

    Row(
        modifier = modifier
            .then(if (stacked) Modifier.fillMaxWidth() else Modifier)
            .defaultMinSize(minHeight = if (stacked) NianjiDimens.MinTouch else 40.dp)
            .shadow(
                elevation = 4.dp,
                shape = shape,
                ambientColor = colors.undoShadow,
                spotColor = colors.undoShadow,
            )
            .clip(shape)
            .background(colors.undoSurface)
            .border(BorderStroke(0.5.dp, colors.undoBorder), shape = shape)
            .padding(start = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (stacked) {
            Text(
                text = spoken,
                fontSize = NianjiDimens.FsNote,
                color = colors.text,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier
                    .weight(1f)
                    .padding(top = 10.dp, bottom = 10.dp, end = 12.dp),
            )
        } else {
            Row(
                modifier = Modifier
                    .weight(1f, fill = false)
                    .padding(end = 12.dp)
                    .semantics(mergeDescendants = true) { contentDescription = spoken },
                horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "已记",
                    fontSize = NianjiDimens.FsNote,
                    color = colors.muted,
                    maxLines = 1,
                )
                Text(
                    text = undo.name,
                    fontSize = NianjiDimens.FsNote,
                    color = colors.text,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                Text(
                    text = undo.amountText,
                    fontSize = NianjiDimens.FsNote,
                    color = colors.text,
                    maxLines = 1,
                )
            }
        }
        Box(
            modifier = Modifier
                .width(1.dp)
                .height(if (stacked) 16.dp else 12.dp)
                .background(colors.undoBorder),
        )
        Box(
            modifier = Modifier
                .compactTouchFrame(extraVertical = if (stacked) 0.dp else 4.dp)
                .defaultMinSize(minWidth = NianjiDimens.MinTouch, minHeight = NianjiDimens.MinTouch)
                .nianjiClickable(role = Role.Button, onClick = onUndo)
                .padding(start = 12.dp, end = 16.dp),
            contentAlignment = Alignment.Center,
        ) {
            AutoFitSingleLineText(
                text = "撤销",
                maxFontSize = NianjiDimens.FsNote,
                minFontSize = NianjiDimens.FsMeta,
                fontWeight = FontWeight.Medium,
                color = colors.ink,
            )
        }
    }
}
