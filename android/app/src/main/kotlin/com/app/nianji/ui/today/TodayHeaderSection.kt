package com.app.nianji.ui.today

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import com.app.nianji.presentation.CHROME_MAX_FONT_SCALE
import com.app.nianji.presentation.LunarLines
import com.app.nianji.presentation.TextPart
import com.app.nianji.presentation.TodayHeader
import com.app.nianji.presentation.TodayPreviewHead
import com.app.nianji.presentation.stackedAt
import com.app.nianji.presentation.todayLunarText
import com.app.nianji.ui.components.AutoFitSingleLineText
import com.app.nianji.ui.components.HeaderIconButton
import com.app.nianji.ui.components.LocalNianjiSheetPortal
import com.app.nianji.ui.components.LotusMarkCanvas
import com.app.nianji.ui.components.NianjiIcon
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.components.nianjiClickable
import com.app.nianji.ui.components.nianjiInlineActionClickable
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiMotion
import com.app.nianji.ui.theme.NianjiTheme
import kotlin.math.min
import kotlin.math.roundToInt

/** 今日页无框双行页头：首行日期楷体 + 星期/日界前 + 右上贴边加号菜单与设置；次行紧凑农历入口 + 莲花概览。 */
@Composable
fun TodayHeaderSection(
    header: TodayHeader?,
    previewHead: TodayPreviewHead,
    lunarLines: LunarLines?,
    systemRestoreNotice: String?,
    dismissingNotice: Boolean,
    menuExpanded: Boolean,
    busy: Boolean,
    onMenuExpandedChange: (Boolean) -> Unit,
    onOpenFree: () -> Unit,
    onCreateTask: () -> Unit,
    onOpenNote: () -> Unit,
    onOpenSettings: () -> Unit,
    onOpenMemorials: () -> Unit,
    onDismissRestoreNotice: () -> Unit,
    onHeaderHeight: (Dp) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NianjiTheme.colors
    val fonts = NianjiTheme.fonts
    val reduced = NianjiTheme.reducedMotion
    val stacked = stackedAt(NianjiTheme.fontScale)
    val density = LocalDensity.current
    val chromeRatio = min(CHROME_MAX_FONT_SCALE, NianjiTheme.fontScale) / NianjiTheme.fontScale
    val portal = LocalNianjiSheetPortal.current
    val menuOwnerId = remember(portal) { portal?.allocateId() ?: 0L }
    var plusBottomWindowPx by remember { mutableIntStateOf(0) }
    var immediateClose by remember { mutableStateOf(false) }
    val menuProgress = remember { Animatable(0f) }

    LaunchedEffect(menuExpanded, reduced) {
        if (menuExpanded) {
            immediateClose = false
            if (reduced) {
                menuProgress.snapTo(1f)
            } else {
                menuProgress.animateTo(
                    targetValue = 1f,
                    animationSpec = tween(
                        durationMillis = NianjiMotion.MENU_ENTER_MS,
                        easing = NianjiMotion.SoftOutEasing,
                    ),
                )
            }
        } else if (menuProgress.value > 0f) {
            if (reduced || immediateClose) {
                menuProgress.snapTo(0f)
                immediateClose = false
            } else {
                menuProgress.animateTo(
                    targetValue = 0f,
                    animationSpec = tween(
                        durationMillis = NianjiMotion.MENU_EXIT_MS,
                        easing = NianjiMotion.QuickExitEasing,
                    ),
                )
            }
        }
    }

    val animatingMenu by remember { derivedStateOf { menuProgress.value > 0.001f } }
    val showMenuOverlay = menuExpanded || animatingMenu
    if (portal != null) {
        SideEffect {
            if (showMenuOverlay) {
                portal.setMenuOverlay(menuOwnerId) {
                    TodayAddMenuOverlay(
                        readProgress = { menuProgress.value },
                        anchorBottomPx = plusBottomWindowPx,
                        interactive = menuExpanded && !busy,
                        onDismiss = { onMenuExpandedChange(false) },
                        onOpenFree = {
                            immediateClose = true
                            onMenuExpandedChange(false)
                            onOpenFree()
                        },
                        onCreateTask = {
                            immediateClose = true
                            onMenuExpandedChange(false)
                            onCreateTask()
                        },
                        onOpenNote = {
                            immediateClose = true
                            onMenuExpandedChange(false)
                            onOpenNote()
                        },
                    )
                }
            } else {
                portal.clearMenuOverlay(menuOwnerId)
            }
        }
        DisposableEffect(portal, menuOwnerId) {
            onDispose { portal.clearMenuOverlay(menuOwnerId) }
        }
    }

    val titleText = header?.title ?: previewHead.title
    val weekLabel = header?.weekLabel ?: previewHead.weekLabel

    Column(
        modifier = modifier
            .fillMaxWidth()
            .onSizeChanged { sz ->
                val height = with(density) { sz.height.toDp() }
                if (height > 0.dp) onHeaderHeight(height)
            }
            .statusBarsPadding(),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = 12.dp, bottom = NianjiDimens.SpaceS),
            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
        ) {
            // 首行右侧留 4dp（抵消 48dp 圆形按钮内置 12dp 透明边距），使设置图标视觉右缘与下方 16dp 卡片严丝合缝对齐。
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = NianjiDimens.TabGutter, end = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    modifier = Modifier.weight(1f),
                    horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                    verticalAlignment = Alignment.Bottom,
                ) {
                    AutoFitSingleLineText(
                        text = titleText,
                        maxFontSize = NianjiDimens.FsTabTitle * chromeRatio,
                        minFontSize = NianjiDimens.FsSection * chromeRatio,
                        fontFamily = fonts.title,
                        color = colors.text,
                    )
                    Text(
                        text = weekLabel,
                        fontSize = NianjiDimens.FsNote * chromeRatio,
                        color = colors.muted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(bottom = 3.dp),
                    )
                }

                HeaderIconButton(
                    glyph = NianjiIcons.Plus,
                    contentDescription = "新建",
                    color = colors.text,
                    enabled = !busy,
                    modifier = Modifier.onGloballyPositioned { coords ->
                        // 锚定在 24dp 图标可视底缘（比 48dp 圆形热区底边上缩 12dp），对齐鸿蒙 bindMenu 视觉位置。
                        val boxBottom = coords.boundsInWindow().bottom
                        val trimPx = with(density) { 12.dp.toPx() }
                        plusBottomWindowPx = (boxBottom - trimPx).roundToInt().coerceAtLeast(0)
                    },
                    onClick = { onMenuExpandedChange(true) },
                )
                HeaderIconButton(
                    glyph = NianjiIcons.Settings,
                    contentDescription = "设置",
                    color = colors.text,
                    enabled = !busy,
                    onClick = onOpenSettings,
                )
            }

            val hasSecondLine = lunarLines != null || (header?.summaryLine != null)
            if (hasSecondLine) {
                val lunarBlock: @Composable (Modifier) -> Unit = { mod ->
                    if (lunarLines != null) {
                        val lunarDisplay = todayLunarText(lunarLines)
                        Row(
                            modifier = mod
                                .nianjiInlineActionClickable(
                                    enabled = !busy,
                                    role = Role.Button,
                                    expandHorizontal = 8.dp,
                                    expandVertical = 6.dp,
                                    onClick = onOpenMemorials,
                                )
                                .semantics(mergeDescendants = true) {
                                    contentDescription = "${lunarLines.spoken}，查看佛菩萨纪念日"
                                },
                            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = lunarDisplay,
                                fontSize = NianjiDimens.FsNote,
                                color = colors.ink,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f, fill = false),
                            )
                            NianjiIcon(
                                glyph = NianjiIcons.Chevron,
                                size = if (stacked) 14.dp else 13.dp,
                                color = colors.ink,
                                fixed = true,
                            )
                        }
                    }
                }

                val summaryBlock: @Composable () -> Unit = {
                    if (header != null && header.summaryParts.isNotEmpty()) {
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            if (header.lotus != null) {
                                LotusMarkCanvas(
                                    state = header.lotus!!,
                                    label = header.lotusLabel.orEmpty(),
                                    markSize = 18.dp,
                                    seamColor = colors.paper,
                                )
                            }
                            SummaryPartsText(parts = header.summaryParts)
                        }
                    }
                }

                Box(modifier = Modifier.fillMaxWidth().padding(horizontal = NianjiDimens.TabGutter)) {
                    if (stacked) {
                        Column(
                            modifier = Modifier.fillMaxWidth(),
                            verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs),
                        ) {
                            lunarBlock(Modifier.fillMaxWidth())
                            summaryBlock()
                        }
                    } else {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = if (lunarLines != null) Arrangement.SpaceBetween else Arrangement.Start,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            if (lunarLines != null) {
                                Box(modifier = Modifier.weight(1f).padding(end = NianjiDimens.SpaceS)) {
                                    lunarBlock(Modifier)
                                }
                            }
                            summaryBlock()
                        }
                    }
                }
            }

            if (header?.hint != null) {
                Text(
                    text = header.hint!!,
                    fontSize = NianjiDimens.FsNote,
                    color = colors.muted,
                    modifier = Modifier.padding(horizontal = NianjiDimens.TabGutter),
                )
            }
        }

        if (systemRestoreNotice != null) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = NianjiDimens.TabGutter, end = NianjiDimens.TabGutter, bottom = 10.dp),
                horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = systemRestoreNotice,
                    fontSize = NianjiDimens.FsNote,
                    color = colors.muted,
                    modifier = Modifier.weight(1f),
                )
                Box(
                    modifier = Modifier
                        .defaultMinSize(minWidth = NianjiDimens.MinTouch, minHeight = NianjiDimens.ButtonHeight)
                        .nianjiInlineActionClickable(
                            enabled = !dismissingNotice,
                            role = Role.Button,
                            expandHorizontal = 4.dp,
                            expandVertical = 2.dp,
                            onClick = onDismissRestoreNotice,
                        )
                        .padding(horizontal = 8.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = "关闭",
                        fontSize = NianjiDimens.FsNote,
                        color = colors.ink,
                    )
                }
            }
        }
    }
}

/** 今日页右上加号同窗口根级浮层菜单：1:1 对齐鸿蒙原生 bindMenu（清透无暗幕、20dp 大润角、纯 surface 实底、无项间硬横线、柔和宽幅浮影）。 */
@Composable
private fun TodayAddMenuOverlay(
    readProgress: () -> Float,
    anchorBottomPx: Int,
    interactive: Boolean,
    onDismiss: () -> Unit,
    onOpenFree: () -> Unit,
    onCreateTask: () -> Unit,
    onOpenNote: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val dark = NianjiTheme.dark
    val density = LocalDensity.current
    val shape = RoundedCornerShape(20.dp)
    var cardHeightPx by remember { mutableIntStateOf(0) }

    BackHandler(enabled = interactive) {
        onDismiss()
    }

    BoxWithConstraints(
        modifier = Modifier
            .fillMaxSize()
            .pointerInput(interactive) {
                awaitPointerEventScope {
                    while (true) {
                        val event = awaitPointerEvent(PointerEventPass.Final)
                        event.changes.forEach { it.consume() }
                    }
                }
            }
            .pointerInput(interactive) {
                detectTapGestures {
                    if (interactive) onDismiss()
                }
            },
    ) {
        val statusTopDp = WindowInsets.statusBars.asPaddingValues().calculateTopPadding()
        val navBottomDp = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
        val safeTopPx = with(density) { (statusTopDp + 8.dp).roundToPx() }
        val safeBottomPx = with(density) { (navBottomDp + 16.dp).roundToPx() }
        val maxHeightPx = constraints.maxHeight
        val availableMaxH = (maxHeight - statusTopDp - navBottomDp - 24.dp).coerceAtLeast(160.dp)
        val preferredY = if (anchorBottomPx > 0) {
            anchorBottomPx + with(density) { 6.dp.roundToPx() }
        } else {
            with(density) { (statusTopDp + 50.dp).roundToPx() }
        }
        val maxTopY = (maxHeightPx - safeBottomPx - cardHeightPx).coerceAtLeast(safeTopPx)
        val clampedY = preferredY.coerceIn(safeTopPx, maxTopY)
        val softShadowColor = colors.shadow.copy(alpha = if (dark) 0.42f else 0.16f)

        Box(
            modifier = Modifier
                .align(Alignment.TopEnd)
                .offset { IntOffset(0, clampedY) }
                .padding(end = 20.dp)
                .onSizeChanged { sz ->
                    if (sz.height > 0) cardHeightPx = sz.height
                }
                .graphicsLayer {
                    val p = readProgress().coerceIn(0f, 1f)
                    alpha = p
                    val scale = 0.92f + 0.08f * p
                    scaleX = scale
                    scaleY = scale
                    transformOrigin = TransformOrigin(0.84f, 0f)
                }
                .shadow(
                    elevation = if (dark) 22.dp else 18.dp,
                    shape = shape,
                    ambientColor = softShadowColor,
                    spotColor = softShadowColor,
                )
                .clip(shape)
                .background(colors.surface)
                .pointerInput(Unit) { detectTapGestures { } },
        ) {
            Column(
                modifier = Modifier
                    .width(IntrinsicSize.Max)
                    .widthIn(min = 224.dp, max = 300.dp)
                    .heightIn(max = availableMaxH)
                    .verticalScroll(rememberScrollState())
                    .padding(vertical = 6.dp),
            ) {
                TodayAddMenuItem(
                    title = "自由选品",
                    subtitle = "临时诵读的品目，各填次数",
                    enabled = interactive,
                    onClick = onOpenFree,
                )
                TodayAddMenuItem(
                    title = "新建日课",
                    subtitle = "普通日课、顺序通读或固定品",
                    enabled = interactive,
                    onClick = onCreateTask,
                )
                TodayAddMenuItem(
                    title = "回向与备注",
                    subtitle = "记一句今日回向或简短备忘",
                    enabled = interactive,
                    onClick = onOpenNote,
                )
            }
        }
    }
}

@Composable
private fun TodayAddMenuItem(
    title: String,
    subtitle: String,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val itemShape = RoundedCornerShape(12.dp)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 6.dp)
            .defaultMinSize(minHeight = 56.dp)
            .clip(itemShape)
            .nianjiClickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceXs, Alignment.CenterVertically),
    ) {
        Text(
            text = title,
            fontSize = NianjiDimens.FsBody,
            fontWeight = FontWeight.Medium,
            color = colors.text,
        )
        Text(
            text = subtitle,
            fontSize = NianjiDimens.FsNote,
            color = colors.muted,
        )
    }
}

@Composable
private fun SummaryPartsText(parts: List<TextPart>) {
    val colors = NianjiTheme.colors
    val text = buildAnnotatedString {
        parts.forEach { part ->
            withStyle(
                SpanStyle(
                    fontWeight = if (part.strong) FontWeight.Medium else FontWeight.Normal,
                    color = when {
                        part.gold -> colors.goldText
                        part.strong -> colors.text
                        else -> colors.muted
                    },
                ),
            ) {
                append(part.text)
            }
        }
    }
    Text(
        text = text,
        fontSize = NianjiDimens.FsNote,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
    )
}
