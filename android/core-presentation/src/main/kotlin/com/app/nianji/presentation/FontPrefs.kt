package com.app.nianji.presentation

import com.app.nianji.application.Settings
import com.app.nianji.domain.FONT_SCALE_MULTIPLIERS
import com.app.nianji.domain.FontScale
import com.app.nianji.domain.FontStyle

const val FONT_KAI: String = "NianjiWenKai"
const val FONT_SYSTEM: String = "SystemSans"

data class FontFamilies(
    val title: String,
    val name: String,
)

/** Only title/name roles vary; numbers, buttons and notes keep the platform font. */
fun fontFamilies(style: FontStyle): FontFamilies = FontFamilies(
    title = if (style == FontStyle.SANS) FONT_SYSTEM else FONT_KAI,
    name = if (style == FontStyle.KAI) FONT_KAI else FONT_SYSTEM,
)

const val FOLLOW_RESTART_NOTE: String = "手机字号再变化时，重新打开念迹后生效"

data class FontScaleLevel(
    val value: FontScale,
    val multiplier: Float,
    val label: String,
)

fun fontScaleLevels(): List<FontScaleLevel> = listOf(
    FontScaleLevel(FontScale.STANDARD, FONT_SCALE_MULTIPLIERS.getValue(FontScale.STANDARD), "标准"),
    FontScaleLevel(FontScale.LARGE, FONT_SCALE_MULTIPLIERS.getValue(FontScale.LARGE), "大"),
    FontScaleLevel(FontScale.MAXIMUM, FONT_SCALE_MULTIPLIERS.getValue(FontScale.MAXIMUM), "最大"),
)

/** 字体样式的显示名；设置页摘要与字体页共用。 */
fun fontStyleLabel(style: FontStyle): String = when (style) {
    FontStyle.STANDARD -> "默认"
    FontStyle.KAI -> "楷体"
    FontStyle.SANS -> "黑体"
}

fun fontSummary(settings: Settings): String {
    val style = fontStyleLabel(settings.fontStyle)
    val level = fontScaleLevels().firstOrNull { it.value == settings.fontScale }
    return "$style · ${level?.label ?: "跟随系统"}"
}
