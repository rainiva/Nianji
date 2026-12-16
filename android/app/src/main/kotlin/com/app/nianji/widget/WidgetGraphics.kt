package com.app.nianji.widget

import android.content.Context
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.widget.RemoteViews
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import com.app.nianji.application.ColorMode
import com.app.nianji.presentation.LOTUS_BOX_HEIGHT
import com.app.nianji.presentation.LOTUS_BOX_WIDTH
import com.app.nianji.presentation.LOTUS_CENTER
import com.app.nianji.presentation.LOTUS_EMPTY_MAX_STROKE_DP
import com.app.nianji.presentation.LOTUS_PETAL_BEZIERS
import com.app.nianji.presentation.LotusState
import com.app.nianji.presentation.lotusEmptyStrokePx
import com.app.nianji.presentation.lotusSeamPx
import com.app.nianji.ui.theme.DarkNianjiColors
import com.app.nianji.ui.theme.LightNianjiColors
import com.app.nianji.ui.theme.NianjiColorScheme
import kotlin.math.max
import kotlin.math.roundToInt

/** 根据应用内设置与系统夜间模式解析小组件浅/深色，保持与主界面 100% 色彩同源。 */
internal fun resolveWidgetDarkTheme(context: Context, mode: ColorMode): Boolean = when (mode) {
    ColorMode.DARK -> true
    ColorMode.LIGHT -> false
    ColorMode.SYSTEM -> {
        val uiMode = context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
        uiMode == Configuration.UI_MODE_NIGHT_YES
    }
}

internal fun widgetColorScheme(dark: Boolean): NianjiColorScheme =
    if (dark) DarkNianjiColors else LightNianjiColors

/**
 * 给纯白模板 ImageView 精准着色：拆分不透明 RGB 与独立 ImageAlpha，
 * 避免部分系统 ROM 对单参数 setColorFilter 忽略半透明 alpha。
 */
internal fun tintMaskImage(views: RemoteViews, viewId: Int, color: Color) {
    val argb = color.toArgb()
    val opaqueRgb = argb or (0xFF shl 24)
    val alpha = (argb ushr 24) and 0xFF
    views.setInt(viewId, "setColorFilter", opaqueRgb)
    views.setInt(viewId, "setImageAlpha", alpha)
}

/**
 * 以原生 Canvas 精准渲染与今日页 LotusMarkCanvas 100% 同源的三档五瓣莲花位图。
 * 花瓣顺序、中缝宽与空心线宽上限均直取 core-presentation 的 Lotus.kt。
 */
internal fun renderLotusBitmap(
    state: LotusState,
    widthDp: Float,
    colors: NianjiColorScheme,
    density: Float,
): Bitmap {
    val safeDensity = density.coerceIn(1f, 4f)
    val widthPx = max(1, (widthDp * safeDensity).roundToInt())
    val heightPx = max(1, (widthPx * (LOTUS_BOX_HEIGHT / LOTUS_BOX_WIDTH)).roundToInt())
    val bitmap = Bitmap.createBitmap(widthPx, heightPx, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)

    val pathScale = widthPx.toFloat() / LOTUS_BOX_WIDTH
    val isEmpty = state == LotusState.EMPTY
    val emptyStroke = lotusEmptyStrokePx(pathScale, LOTUS_EMPTY_MAX_STROKE_DP * safeDensity)

    val seamFillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
        color = colors.paper.toArgb()
    }
    val seamStrokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeJoin = Paint.Join.ROUND
        color = colors.paper.toArgb()
    }
    val petalFillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
    }
    val emptyStrokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeJoin = Paint.Join.ROUND
        strokeWidth = emptyStroke
        color = colors.control.toArgb()
    }

    val path = Path()
    LOTUS_PETAL_BEZIERS.forEachIndexed { index, petal ->
        path.reset()
        path.moveTo(petal.moveX * pathScale, petal.moveY * pathScale)
        path.cubicTo(
            petal.c1x1 * pathScale,
            petal.c1y1 * pathScale,
            petal.c1x2 * pathScale,
            petal.c1y2 * pathScale,
            petal.c1x * pathScale,
            petal.c1y * pathScale,
        )
        path.cubicTo(
            petal.c2x1 * pathScale,
            petal.c2y1 * pathScale,
            petal.c2x2 * pathScale,
            petal.c2y2 * pathScale,
            petal.c2x * pathScale,
            petal.c2y * pathScale,
        )
        path.close()

        canvas.drawPath(path, seamFillPaint)
        val seamWidth = lotusSeamPx(isEmpty, index, pathScale)
        if (seamWidth > 0f) {
            seamStrokePaint.strokeWidth = seamWidth
            canvas.drawPath(path, seamStrokePaint)
        }

        if (isEmpty) {
            canvas.drawPath(path, emptyStrokePaint)
        } else {
            val fillColor = when (state) {
                LotusState.FULL -> if (index == LOTUS_CENTER) colors.goldFill else colors.goldFill.copy(alpha = 0.5f)
                LotusState.PARTIAL -> if (index == LOTUS_CENTER) colors.ink else colors.sage
                LotusState.EMPTY -> colors.paper
            }
            petalFillPaint.color = fillColor.toArgb()
            canvas.drawPath(path, petalFillPaint)
        }
    }
    return bitmap
}

/** 渲染极细圆角胶囊进度轨位图（竹墨 ink / 描金 goldFill），确保各厂商桌面配色零失真。 */
internal fun renderProgressBarBitmap(
    percent: Int,
    widthDp: Float,
    heightDp: Float,
    fillColor: Color,
    trackColor: Color,
    density: Float,
): Bitmap {
    val safeDensity = density.coerceIn(1f, 4f)
    val widthPx = max(4, (widthDp * safeDensity).roundToInt())
    val heightPx = max(2, (heightDp * safeDensity).roundToInt())
    val bitmap = Bitmap.createBitmap(widthPx, heightPx, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val radius = heightPx / 2f

    val trackPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
        color = trackColor.toArgb()
    }
    canvas.drawRoundRect(RectF(0f, 0f, widthPx.toFloat(), heightPx.toFloat()), radius, radius, trackPaint)

    val clamped = percent.coerceIn(0, 100)
    if (clamped > 0) {
        val fillWidth = max(heightPx.toFloat(), widthPx * (clamped / 100f)).coerceAtMost(widthPx.toFloat())
        val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.FILL
            color = fillColor.toArgb()
        }
        canvas.drawRoundRect(RectF(0f, 0f, fillWidth, heightPx.toFloat()), radius, radius, fillPaint)
    }
    return bitmap
}
