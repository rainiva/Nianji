package com.app.nianji.ui.settings

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.scale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.app.nianji.domain.DAY_START_HOUR_MAX
import com.app.nianji.domain.DEFAULT_DAY_START_HOUR
import com.app.nianji.infrastructure.AppContainer
import com.app.nianji.infrastructure.AppServices
import com.app.nianji.presentation.DAY_START_NOTE
import com.app.nianji.presentation.ErrorContext
import com.app.nianji.presentation.dayStartExplanation
import com.app.nianji.presentation.dayStartLabel
import com.app.nianji.presentation.errorMessage
import com.app.nianji.ui.components.FieldNote
import com.app.nianji.ui.components.NianjiCard
import com.app.nianji.ui.components.NianjiCardRule
import com.app.nianji.ui.components.NianjiFogBox
import com.app.nianji.ui.components.NianjiIcon
import com.app.nianji.ui.components.NianjiIcons
import com.app.nianji.ui.components.NianjiPageHeader
import com.app.nianji.ui.components.NoteTone
import com.app.nianji.ui.components.isTopFogActive
import com.app.nianji.ui.components.nianjiFogSource
import com.app.nianji.ui.components.nianjiSpringOverscroll
import com.app.nianji.ui.components.rememberNianjiSpringOverscroll
import com.app.nianji.ui.components.nianjiClickable
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** 日界时间专页（方案 A）：宣纸通底 + 顶部等高动态演示 + 0～6 点润玉圆角大卡 + 切换时短暂淡出边界提示。 */
@Composable
fun DayStartScreen(
    container: AppContainer,
    services: AppServices,
    onBack: () -> Unit,
) {
    val colors = NianjiTheme.colors
    val reduced = NianjiTheme.reducedMotion
    val scope = rememberCoroutineScope()
    val scrollState = rememberScrollState()

    val settings by container.settings.collectAsState()
    var headerHeight by remember { mutableStateOf(64.dp) }
    var selected by remember { mutableIntStateOf(settings.dayStartHour) }
    var busy by remember { mutableStateOf(false) }
    var saveFailure by remember { mutableStateOf<String?>(null) }
    var changeNotice by remember { mutableStateOf(false) }
    var noticeSeq by remember { mutableIntStateOf(0) }

    BackHandler(enabled = busy) {}

    LaunchedEffect(settings.dayStartHour) {
        if (!busy) {
            selected = settings.dayStartHour
        }
    }

    LaunchedEffect(noticeSeq) {
        if (noticeSeq > 0) {
            delay(NianjiDimens.NOTICE_MS)
            changeNotice = false
        }
    }

    fun selectHour(hour: Int) {
        if (busy || hour == selected) return
        val previous = selected
        selected = hour
        changeNotice = true
        noticeSeq += 1
        busy = true
        saveFailure = null
        scope.launch {
            try {
                services.settings.setDayStartHour(hour)
                val synced = container.syncSettingsNow()
                if (!synced) {
                    saveFailure = "日界时间已保存，暂未生效，请重新打开念迹"
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                selected = previous
                changeNotice = false
                saveFailure = errorMessage(e, ErrorContext.SETTINGS)
            } finally {
                busy = false
            }
        }
    }

    val overscroll = rememberNianjiSpringOverscroll()
    val topFog by remember { derivedStateOf { isTopFogActive(scrollState, overscroll) } }
    val hours = remember { (0..DAY_START_HOUR_MAX).toList() }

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
            // 不可见最长句等高占位，切换 0 点与凌晨时不引起下方大卡上下跳动。
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp),
            ) {
                Text(
                    text = dayStartExplanation(DEFAULT_DAY_START_HOUR),
                    fontSize = NianjiDimens.FsBody,
                    lineHeight = (NianjiDimens.FsBody.value * 1.55f).sp,
                    modifier = Modifier
                        .fillMaxWidth()
                        .alpha(0f)
                        .clearAndSetSemantics {},
                )
                Text(
                    text = dayStartExplanation(selected),
                    fontSize = NianjiDimens.FsBody,
                    lineHeight = (NianjiDimens.FsBody.value * 1.55f).sp,
                    color = colors.muted,
                    modifier = Modifier.fillMaxWidth(),
                )
            }

            NianjiCard {
                hours.forEachIndexed { index, hour ->
                    if (index > 0) NianjiCardRule(insetHorizontal = NianjiDimens.SpaceM)
                    val isSelected = selected == hour
                    val labelColor by animateColorAsState(
                        targetValue = if (isSelected) colors.ink else colors.text,
                        animationSpec = tween(if (reduced) 0 else 160, easing = FastOutSlowInEasing),
                        label = "dayStartText",
                    )
                    val checkAlpha by animateFloatAsState(
                        targetValue = if (isSelected) 1f else 0f,
                        animationSpec = tween(if (reduced) 0 else 160, easing = FastOutSlowInEasing),
                        label = "dayStartCheckAlpha",
                    )
                    val checkScale by animateFloatAsState(
                        targetValue = if (isSelected) 1f else 0.84f,
                        animationSpec = tween(if (reduced) 0 else 160, easing = FastOutSlowInEasing),
                        label = "dayStartCheckScale",
                    )
                    val label = dayStartLabel(hour)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .defaultMinSize(minHeight = NianjiDimens.MinTouch)
                            .nianjiClickable(enabled = !busy, role = Role.RadioButton) { selectHour(hour) }
                            .semantics(mergeDescendants = true) {
                                contentDescription = label + if (isSelected) "，已选中" else ""
                            }
                            .padding(horizontal = 16.dp, vertical = 12.dp),
                        horizontalArrangement = Arrangement.spacedBy(NianjiDimens.SpaceS),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = label,
                            fontSize = NianjiDimens.FsName,
                            fontWeight = if (isSelected) FontWeight.Medium else FontWeight.Normal,
                            color = labelColor.copy(alpha = if (isSelected) 1f else 0.80f),
                            modifier = Modifier.weight(1f),
                        )
                        NianjiIcon(
                            glyph = NianjiIcons.Check,
                            size = 24.dp,
                            color = colors.ink,
                            modifier = Modifier
                                .alpha(checkAlpha)
                                .scale(checkScale)
                                .clearAndSetSemantics {},
                        )
                    }
                }
            }

            if (saveFailure != null) {
                FieldNote(
                    text = saveFailure,
                    tone = NoteTone.ERROR,
                    topGap = 0.dp,
                    modifier = Modifier.padding(horizontal = 16.dp),
                )
            }

            AnimatedVisibility(
                visible = changeNotice && saveFailure == null,
                enter = fadeIn(tween(if (reduced) 0 else 180)),
                exit = fadeOut(tween(if (reduced) 0 else 180)),
            ) {
                Text(
                    text = DAY_START_NOTE,
                    fontSize = NianjiDimens.FsMeta,
                    lineHeight = (NianjiDimens.FsMeta.value * 1.55f).sp,
                    color = colors.muted,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp),
                )
            }
        }

        NianjiPageHeader(
            title = "日界时间",
            onBack = onBack,
            canBack = !busy,
            fog = true,
            topFog = topFog,
            onHeaderHeight = { headerHeight = it },
        )
    }
}
