package com.app.nianji.ui.components

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import com.app.nianji.ui.theme.NianjiMotion
import com.app.nianji.ui.theme.NianjiTheme
import kotlin.math.roundToInt

private val SWITCH_TRACK_WIDTH = 36.dp
private val SWITCH_TRACK_HEIGHT = 20.dp
private val SWITCH_THUMB_SIZE = 16.dp
private val SWITCH_THUMB_PADDING = 2.dp
private val SWITCH_PRESS_STRETCH = 1.5.dp

/**
 * 念迹自绘温润开关（对齐鸿蒙原生 Toggle 纤细比例）：
 * - 36×20dp 修长胶囊轨 + 恒定 16dp 暖白玉圆点（绝不因开关切换忽大忽小）；
 * - 关闭态使用轻透暖灰底轨，开启态切换为 inkFill 浅灰绿，按压时滑块轻微舒展；
 * - 通过 compactTouchFrame 零占位外扩至 48×48dp 真实触控热区（要求所在行高 >= 48dp、左右留白 >= 6dp）。
 */
@Composable
fun NianjiSwitch(
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    contentDescription: String? = null,
) {
    val colors = NianjiTheme.colors
    val dark = NianjiTheme.dark
    val reduced = NianjiTheme.reducedMotion
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()

    val uncheckedTrack = if (dark) colors.text.copy(alpha = 0.16f) else colors.text.copy(alpha = 0.14f)
    val thumbColor = if (dark) colors.text else colors.segThumb

    val trackColor by animateColorAsState(
        targetValue = if (checked) colors.inkFill else uncheckedTrack,
        animationSpec = tween(
            durationMillis = if (reduced) 0 else NianjiMotion.SWITCH_COLOR_MS,
            easing = NianjiMotion.SoftOutEasing,
        ),
        label = "switchTrackColor",
    )
    val progress by animateFloatAsState(
        targetValue = if (checked) 1f else 0f,
        animationSpec = NianjiMotion.switchThumbSpec(reduced),
        label = "switchThumbProgress",
    )
    val stretch by animateDpAsState(
        targetValue = if (pressed && enabled && !reduced) SWITCH_PRESS_STRETCH else 0.dp,
        animationSpec = tween(durationMillis = if (reduced) 0 else 110, easing = NianjiMotion.SoftOutEasing),
        label = "switchThumbStretch",
    )

    val thumbWidth = SWITCH_THUMB_SIZE + stretch
    val maxTravel = (SWITCH_TRACK_WIDTH - SWITCH_THUMB_PADDING * 2 - thumbWidth).coerceAtLeast(0.dp)

    Box(
        modifier = modifier
            .compactTouchFrame(extraHorizontal = 6.dp, extraVertical = 14.dp)
            .toggleable(
                value = checked,
                enabled = enabled,
                role = Role.Switch,
                interactionSource = interactionSource,
                indication = null,
                onValueChange = onCheckedChange,
            )
            .then(
                if (contentDescription != null) {
                    Modifier.semantics { this.contentDescription = contentDescription }
                } else {
                    Modifier
                },
            )
            .padding(horizontal = 6.dp, vertical = 14.dp),
        contentAlignment = Alignment.Center,
    ) {
        Box(
            modifier = Modifier
                .size(width = SWITCH_TRACK_WIDTH, height = SWITCH_TRACK_HEIGHT)
                .alpha(if (enabled) 1f else 0.48f)
                .clip(CircleShape)
                .background(trackColor)
                .padding(SWITCH_THUMB_PADDING),
            contentAlignment = Alignment.CenterStart,
        ) {
            Box(
                modifier = Modifier
                    .offset {
                        val travelPx = maxTravel.toPx() * progress.coerceIn(0f, 1f)
                        IntOffset(travelPx.roundToInt(), 0)
                    }
                    .size(width = thumbWidth, height = SWITCH_THUMB_SIZE)
                    .shadow(
                        elevation = if (dark) 1.dp else 1.5.dp,
                        shape = CircleShape,
                        ambientColor = colors.shadow,
                        spotColor = colors.shadow,
                    )
                    .clip(CircleShape)
                    .background(thumbColor),
            )
        }
    }
}
