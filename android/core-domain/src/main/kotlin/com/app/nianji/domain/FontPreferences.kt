package com.app.nianji.domain

enum class FontStyle {
    STANDARD,
    KAI,
    SANS,
}

enum class FontScale {
    SYSTEM,
    STANDARD,
    LARGE,
    MAXIMUM,
}

val DEFAULT_FONT_STYLE: FontStyle = FontStyle.STANDARD
val DEFAULT_FONT_SCALE: FontScale = FontScale.SYSTEM

const val APP_MAX_FONT_SCALE: Float = 2f

val FONT_SCALE_MULTIPLIERS: Map<FontScale, Float> = mapOf(
    FontScale.STANDARD to 1f,
    FontScale.LARGE to 1.25f,
    FontScale.MAXIMUM to 1.8f,
)

private val RETIRED_FONT_SCALES: Map<String, FontScale> = mapOf(
    "EXTRA_LARGE" to FontScale.LARGE,
    "HUGE" to FontScale.MAXIMUM,
)

fun readFontScale(stored: String): FontScale? {
    FontScale.entries.firstOrNull { it.name == stored }?.let { return it }
    return RETIRED_FONT_SCALES[stored]
}

fun readFontStyle(stored: String): FontStyle? = FontStyle.entries.firstOrNull { it.name == stored }

fun isFontStyle(value: String): Boolean = readFontStyle(value) != null

fun isFontScale(value: String): Boolean = FontScale.entries.any { it.name == value }
