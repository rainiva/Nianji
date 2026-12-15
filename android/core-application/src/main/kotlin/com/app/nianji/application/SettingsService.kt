package com.app.nianji.application

import com.app.nianji.domain.DAY_START_HOUR_MAX
import com.app.nianji.domain.DEFAULT_DAY_START_HOUR
import com.app.nianji.domain.DEFAULT_FONT_SCALE
import com.app.nianji.domain.DEFAULT_FONT_STYLE
import com.app.nianji.domain.FontScale
import com.app.nianji.domain.FontStyle
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.RuleViolation
import com.app.nianji.domain.isFontScale
import com.app.nianji.domain.isFontStyle
import com.app.nianji.domain.isValidDayStartHour
import com.app.nianji.domain.practiceDate
import com.app.nianji.domain.readFontScale

enum class OneHandMode {
    FOLLOW_GRIP,
    FIXED_RIGHT,
}

val DEFAULT_ONE_HAND_MODE: OneHandMode = OneHandMode.FIXED_RIGHT

enum class ColorMode {
    SYSTEM,
    DARK,
    LIGHT,
}

val DEFAULT_COLOR_MODE: ColorMode = ColorMode.SYSTEM

data class Settings(
    val dayStartHour: Int,
    val oneHandMode: OneHandMode,
    val colorMode: ColorMode,
    val fontStyle: FontStyle,
    val fontScale: FontScale,
    val lunarMarks: Boolean,
)

interface TodayPort {
    suspend fun today(): LocalDate
}

private const val DAY_START_KEY: String = "day_start_hour"
private const val ONE_HAND_KEY: String = "one_hand_mode"
private const val COLOR_MODE_KEY: String = "color_mode"
private const val FONT_STYLE_KEY: String = "font_style"
private const val FONT_SCALE_KEY: String = "font_scale"
private const val LUNAR_MARKS_KEY: String = "lunar_marks"

val SETTING_KEYS: List<String> = listOf(
    DAY_START_KEY,
    ONE_HAND_KEY,
    COLOR_MODE_KEY,
    FONT_STYLE_KEY,
    FONT_SCALE_KEY,
    LUNAR_MARKS_KEY,
)

private val SETTING_KEY_SET: Set<String> = SETTING_KEYS.toSet()
private val DIGITS_ONLY = Regex("^\\d+$")

private fun readOneHandMode(value: String): OneHandMode? =
    OneHandMode.entries.firstOrNull { it.name == value }

private fun readColorMode(value: String): ColorMode? =
    ColorMode.entries.firstOrNull { it.name == value }

private fun readFontStyle(value: String): FontStyle? =
    FontStyle.entries.firstOrNull { it.name == value }

fun parseSettings(entries: Map<String, Any?>): Settings {
    for ((key, value) in entries) {
        if (!SETTING_KEY_SET.contains(key) || value !is String) {
            throw IllegalArgumentException("Unknown setting: $key")
        }
    }
    val hourRaw = entries[DAY_START_KEY] as? String
    val modeRaw = entries[ONE_HAND_KEY] as? String
    val colorRaw = entries[COLOR_MODE_KEY] as? String
    val fontStyleRaw = entries[FONT_STYLE_KEY] as? String
    val fontScaleRaw = entries[FONT_SCALE_KEY] as? String
    val lunarRaw = entries[LUNAR_MARKS_KEY] as? String

    val dayStartHour = if (hourRaw == null) {
        DEFAULT_DAY_START_HOUR
    } else {
        val parsed = if (DIGITS_ONLY.matches(hourRaw)) hourRaw.toIntOrNull() else null
        if (parsed == null || !isValidDayStartHour(parsed)) {
            throw IllegalArgumentException("Stored day_start_hour is invalid: $hourRaw")
        }
        parsed
    }

    val oneHandMode = if (modeRaw == null) {
        DEFAULT_ONE_HAND_MODE
    } else {
        readOneHandMode(modeRaw) ?: throw IllegalArgumentException("Stored one_hand_mode is invalid: $modeRaw")
    }

    val colorMode = if (colorRaw == null) {
        DEFAULT_COLOR_MODE
    } else {
        readColorMode(colorRaw) ?: throw IllegalArgumentException("Stored color_mode is invalid: $colorRaw")
    }

    val fontStyle = if (fontStyleRaw == null) {
        DEFAULT_FONT_STYLE
    } else {
        if (!isFontStyle(fontStyleRaw)) throw IllegalArgumentException("Stored font_style is invalid: $fontStyleRaw")
        readFontStyle(fontStyleRaw) ?: throw IllegalArgumentException("Stored font_style is invalid: $fontStyleRaw")
    }

    val fontScale = if (fontScaleRaw == null) {
        DEFAULT_FONT_SCALE
    } else {
        readFontScale(fontScaleRaw) ?: throw IllegalArgumentException("Stored font_scale is invalid: $fontScaleRaw")
    }

    if (lunarRaw != null && lunarRaw != "on" && lunarRaw != "off") {
        throw IllegalArgumentException("Stored lunar_marks is invalid: $lunarRaw")
    }

    return Settings(
        dayStartHour = dayStartHour,
        oneHandMode = oneHandMode,
        colorMode = colorMode,
        fontStyle = fontStyle,
        fontScale = fontScale,
        lunarMarks = lunarRaw != "off",
    )
}

private suspend fun readMeta(sql: SqlQuery, key: String): String? {
    val rows = sql.query("SELECT value FROM app_meta WHERE key = ?", listOf(key))
    return if (rows.isEmpty()) null else rows[0].str("value")
}

suspend fun readSettings(sql: SqlQuery): Settings {
    val entries = LinkedHashMap<String, String>()
    for (key in SETTING_KEYS) {
        val value = readMeta(sql, key)
        if (value != null) entries[key] = value
    }
    return parseSettings(entries)
}

suspend fun practiceToday(sql: SqlQuery, clock: Clock): LocalDate {
    val settings = readSettings(sql)
    return practiceDate(clock.localNow(), settings.dayStartHour)
}

suspend fun writeMeta(db: SqlDatabase, key: String, value: String) {
    db.transaction { tx -> writeMetaIn(tx, key, value) }
}

suspend fun writeMetaIn(tx: SqlExecutor, key: String, value: String) {
    val changed = tx.update("UPDATE app_meta SET value = ? WHERE key = ?", listOf(value, key))
    if (changed == 0) tx.run("INSERT INTO app_meta(key, value) VALUES (?, ?)", listOf(key, value))
}

class SettingsService(
    private val db: SqlDatabase,
    private val clock: Clock,
    private val onFontStyleChanged: (FontStyle) -> Unit = {},
) : TodayPort {
    suspend fun getSettings(): Settings = readSettings(db)

    suspend fun setDayStartHour(hour: Int) {
        if (!isValidDayStartHour(hour)) {
            throw RuleViolation("INVALID_DAY_START_HOUR", "Day start hour must be a whole hour in 0..$DAY_START_HOUR_MAX")
        }
        writeMeta(db, DAY_START_KEY, hour.toString())
    }

    suspend fun setOneHandMode(mode: OneHandMode) {
        writeMeta(db, ONE_HAND_KEY, mode.name)
    }

    suspend fun setLunarMarks(shown: Boolean) {
        writeMeta(db, LUNAR_MARKS_KEY, if (shown) "on" else "off")
    }

    suspend fun setColorMode(mode: ColorMode) {
        writeMeta(db, COLOR_MODE_KEY, mode.name)
    }

    suspend fun setFontStyle(style: FontStyle) {
        writeMeta(db, FONT_STYLE_KEY, style.name)
        onFontStyleChanged(style)
    }

    suspend fun setFontScale(scale: FontScale) {
        if (!isFontScale(scale.name)) {
            throw RuleViolation("INVALID_FONT_SCALE", "Unknown font scale: ${scale.name}")
        }
        writeMeta(db, FONT_SCALE_KEY, scale.name)
    }

    override suspend fun today(): LocalDate = practiceToday(db, clock)
}
