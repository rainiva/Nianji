package com.app.nianji.ui.components

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.ModalBottomSheetProperties
import androidx.compose.material3.SheetValue
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.layout
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme

/**
 * 宣纸/润玉底部半屏面板容器：无系统灰拖拽条、无默认分隔线，自然贴底并避让导航栏与输入法。
 * 写库进行中传入 dismissible = false，通过 confirmValueChange 与返回键拦截防止面板隐形假死或取消写入。
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NianjiModalSheet(
    onDismissRequest: () -> Unit,
    modifier: Modifier = Modifier,
    containerColor: Color = NianjiTheme.colors.surface,
    dismissible: Boolean = true,
    content: @Composable ColumnScope.() -> Unit,
) {
    val colors = NianjiTheme.colors
    val latestDismissible by rememberUpdatedState(dismissible)
    val sheetState = rememberModalBottomSheetState(
        skipPartiallyExpanded = true,
        confirmValueChange = { target -> target != SheetValue.Hidden || latestDismissible },
    )
    ModalBottomSheet(
        onDismissRequest = { if (latestDismissible) onDismissRequest() },
        sheetState = sheetState,
        modifier = modifier,
        shape = RoundedCornerShape(
            topStart = NianjiDimens.RadiusSheet,
            topEnd = NianjiDimens.RadiusSheet,
        ),
        containerColor = containerColor,
        contentColor = colors.text,
        scrimColor = colors.scrim,
        dragHandle = null,
        contentWindowInsets = { WindowInsets(0, 0, 0, 0) },
        properties = ModalBottomSheetProperties(shouldDismissOnBackPress = dismissible),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .imePadding(),
            content = content,
        )
    }
}

/** 半屏面板共用页头：楷体标题 + 右上角垃圾桶（可选）与关闭 ×，用 layout 精确扣减右侧与顶部 12dp 热区留白。 */
@Composable
fun SheetHeader(
    title: String,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
    showDelete: Boolean = false,
    deleteLabel: String = "删除",
    onDelete: (() -> Unit)? = null,
    busy: Boolean = false,
    bottomGap: Dp = NianjiDimens.SpaceS,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(bottom = bottomGap),
        verticalAlignment = Alignment.Top,
    ) {
        Text(
            text = title,
            fontFamily = fonts.title,
            fontSize = NianjiDimens.FsSection,
            color = colors.text,
            modifier = Modifier.weight(1f),
        )
        Row(
            modifier = Modifier.layout { measurable, constraints ->
                val placeable = measurable.measure(constraints)
                val trim = 12.dp.roundToPx()
                val layoutW = (placeable.width - trim).coerceAtLeast(0)
                val layoutH = (placeable.height - trim).coerceAtLeast(0)
                layout(layoutW, layoutH) {
                    placeable.placeRelative(0, -trim)
                }
            },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (showDelete && onDelete != null) {
                HeaderIconButton(
                    glyph = NianjiIcons.Trash,
                    contentDescription = deleteLabel,
                    onClick = onDelete,
                    color = colors.muted,
                    enabled = !busy,
                )
            }
            HeaderIconButton(
                glyph = NianjiIcons.Close,
                contentDescription = "关闭",
                onClick = onClose,
                color = colors.text,
                enabled = !busy,
            )
        }
    }
}
