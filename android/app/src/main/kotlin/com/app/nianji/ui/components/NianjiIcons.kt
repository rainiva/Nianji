package com.app.nianji.ui.components

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.app.nianji.presentation.iconSizeAt
import com.app.nianji.ui.theme.NianjiDimens
import com.app.nianji.ui.theme.NianjiTheme

/** 统一细线矢量图标（24 视口、1.7 线宽、圆头圆角），与设计稿与鸿蒙端几何完全同源。 */
@Immutable
data class NianjiIconGlyph(
    val stroke: String,
    val fill: String = "",
    val knock: String = "",
)

object NianjiIcons {
    val Plus = NianjiIconGlyph("M12 4.5 L12 19.5 M4.5 12 L19.5 12")
    val Minus = NianjiIconGlyph("M5 12 L19 12")
    val Check = NianjiIconGlyph("M5 12 L10 17 L19 7")
    val Settings = NianjiIconGlyph(
        "M7.67 4.5 L16.33 4.5 L20.66 12 L16.33 19.5 L7.67 19.5 L3.34 12 Z " +
            "M9.1 12 A2.9 2.9 0 1 0 14.9 12 A2.9 2.9 0 1 0 9.1 12",
    )
    val Chevron = NianjiIconGlyph("M9 6 L15 12 L9 18")
    val ChevronLeft = NianjiIconGlyph("M15 6 L9 12 L15 18")
    val Close = NianjiIconGlyph("M6 6 L18 18 M18 6 L6 18")
    val Back = NianjiIconGlyph("M15 5 L8 12 L15 19")
    val Expand = NianjiIconGlyph("M6 9 L12 15 L18 9")
    val ExpandPond = NianjiIconGlyph(
        "M14 5 L19 5 L19 10 M19 5 L13.5 10.5 M10 19 L5 19 L5 14 M5 19 L10.5 13.5",
    )
    val DragHandle = NianjiIconGlyph("M6 8 L18 8 M6 12 L18 12 M6 16 L18 16")
    val Info = NianjiIconGlyph(
        "M3 12 A9 9 0 1 0 21 12 A9 9 0 1 0 3 12 M12 7 L12 7.5 M12 11 L12 17",
    )
    val Alert = NianjiIconGlyph(
        "M3 12 A9 9 0 1 0 21 12 A9 9 0 1 0 3 12 M12 7 L12 13 M12 16.5 L12 17",
    )
    val Edit = NianjiIconGlyph(
        "M15.5 4.5 L19.5 8.5 L8.5 19.5 L4.5 19.5 L4.5 15.5 Z M13 7 L17 11",
    )
    val Archive = NianjiIconGlyph(
        "M3.5 5.5 L20.5 5.5 L20.5 9 L3.5 9 Z " +
            "M5 9 L5 18 A1.5 1.5 0 0 0 6.5 19.5 L17.5 19.5 A1.5 1.5 0 0 0 19 18 L19 9 M10 13.5 L14 13.5",
    )
    val Trash = NianjiIconGlyph(
        "M4.5 7 L19.5 7 M9 7 L9 5 A1 1 0 0 1 10 4 L14 4 A1 1 0 0 1 15 5 L15 7 " +
            "M6.5 7 L7.5 18.5 A1.5 1.5 0 0 0 9 20 L15 20 A1.5 1.5 0 0 0 16.5 18.5 L17.5 7 M10 11 L10 16 M14 11 L14 16",
    )
    val Today = NianjiIconGlyph(
        "M4.85 7.7 A2.85 2.85 0 1 0 10.55 7.7 A2.85 2.85 0 1 0 4.85 7.7 " +
            "M13.45 7.7 A2.85 2.85 0 1 0 19.15 7.7 A2.85 2.85 0 1 0 13.45 7.7 " +
            "M4.85 16.3 A2.85 2.85 0 1 0 10.55 16.3 A2.85 2.85 0 1 0 4.85 16.3 " +
            "M13.45 16.3 A2.85 2.85 0 1 0 19.15 16.3 A2.85 2.85 0 1 0 13.45 16.3",
    )
    val History = NianjiIconGlyph(
        "M7.3 5.8 L16.7 5.8 A2.4 2.4 0 0 1 19.1 8.2 L19.1 16.7 A2.4 2.4 0 0 1 16.7 19.1 " +
            "L7.3 19.1 A2.4 2.4 0 0 1 4.9 16.7 L4.9 8.2 A2.4 2.4 0 0 1 7.3 5.8 Z " +
            "M4.9 9.9 L19.1 9.9 M8.8 4 L8.8 5.8 M15.2 4 L15.2 5.8 " +
            "M8.7 14.5 L8.9 14.5 M11.9 14.5 L12.1 14.5 M15.1 14.5 L15.3 14.5",
    )
    val Stats = NianjiIconGlyph(
        "M12 4.6 A7.4 7.4 0 1 1 4.6 12 M12 8 A4 4 0 1 1 12 16",
    )

    val TodaySelected = NianjiIconGlyph(
        stroke = Today.stroke,
        fill = "M13.45 16.3 A2.85 2.85 0 1 0 19.15 16.3 A2.85 2.85 0 1 0 13.45 16.3 Z",
    )
    val HistorySelected = NianjiIconGlyph(
        stroke = "M8.8 4 L8.8 5.6 M15.2 4 L15.2 5.6",
        fill = "M7 5.1 L17 5.1 A2.9 2.9 0 0 1 19.9 8 L19.9 17 A2.9 2.9 0 0 1 17 19.9 " +
            "L7 19.9 A2.9 2.9 0 0 1 4.1 17 L4.1 8 A2.9 2.9 0 0 1 7 5.1 Z",
        knock = "M7.2 10 L16.8 10 M8.7 14.8 L8.9 14.8 M11.9 14.8 L12.1 14.8 M15.1 14.8 L15.3 14.8",
    )
    val StatsSelected = NianjiIconGlyph(
        stroke = "M12 4.6 A7.4 7.4 0 1 0 12 19.4 A7.4 7.4 0 1 0 12 4.6 M12 8 A4 4 0 1 1 8.54 14",
        fill = "M10.15 12 A1.85 1.85 0 1 0 13.85 12 A1.85 1.85 0 1 0 10.15 12 Z",
    )
}

private val ICON_STROKE: Stroke = Stroke(
    width = 1.7f,
    cap = StrokeCap.Round,
    join = StrokeJoin.Round,
)

private fun parsePathOrNull(commands: String): Path? {
    if (commands.isEmpty()) return null
    return PathParser().parsePathString(commands).toPath()
}

internal fun allIconGlyphs(): List<NianjiIconGlyph> = listOf(
    NianjiIcons.Plus, NianjiIcons.Minus, NianjiIcons.Check, NianjiIcons.Settings, NianjiIcons.Chevron,
    NianjiIcons.ChevronLeft, NianjiIcons.Close, NianjiIcons.Back, NianjiIcons.Expand,
    NianjiIcons.ExpandPond, NianjiIcons.DragHandle, NianjiIcons.Info, NianjiIcons.Alert,
    NianjiIcons.Edit, NianjiIcons.Archive, NianjiIcons.Trash, NianjiIcons.Today,
    NianjiIcons.History, NianjiIcons.Stats,
    NianjiIcons.TodaySelected, NianjiIcons.HistorySelected, NianjiIcons.StatsSelected,
)

@Composable
fun NianjiIcon(
    glyph: NianjiIconGlyph,
    modifier: Modifier = Modifier,
    size: Dp = 24.dp,
    color: Color = NianjiTheme.colors.text,
    knockColor: Color = NianjiTheme.colors.paper,
    fixed: Boolean = false,
    rotationDegrees: Float = 0f,
) {
    val renderedSize = if (fixed) size else iconSizeAt(size.value, NianjiTheme.fontScale).dp
    val fillPath = remember(glyph.fill) { parsePathOrNull(glyph.fill) }
    val strokePath = remember(glyph.stroke) { parsePathOrNull(glyph.stroke) }
    val knockPath = remember(glyph.knock) { parsePathOrNull(glyph.knock) }

    Canvas(modifier = modifier.size(renderedSize)) {
        val scale = this.size.minDimension / 24f
        withTransform({
            if (rotationDegrees != 0f) rotate(degrees = rotationDegrees, pivot = center)
            scale(scaleX = scale, scaleY = scale, pivot = androidx.compose.ui.geometry.Offset.Zero)
        }) {
            if (fillPath != null) {
                drawPath(path = fillPath, color = color)
            }
            if (strokePath != null) {
                drawPath(path = strokePath, color = color, style = ICON_STROKE)
            }
            if (knockPath != null) {
                drawPath(path = knockPath, color = knockColor, style = ICON_STROKE)
            }
        }
    }
}

/** 展开箭头：同一个向下箭头平滑旋转 180 度，不换图标。 */
@Composable
fun ExpandChevron(
    expanded: Boolean,
    modifier: Modifier = Modifier,
    color: Color = NianjiTheme.colors.text,
    fixed: Boolean = false,
) {
    val reduced = NianjiTheme.reducedMotion
    val angle by animateFloatAsState(
        targetValue = if (expanded) 180f else 0f,
        animationSpec = tween(
            durationMillis = if (reduced) 0 else NianjiDimens.EXPAND_MS,
            easing = FastOutSlowInEasing,
        ),
        label = "expandChevron",
    )
    NianjiIcon(
        glyph = NianjiIcons.Expand,
        modifier = modifier,
        size = 18.dp,
        color = color,
        fixed = fixed,
        rotationDegrees = angle,
    )
}
