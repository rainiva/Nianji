package com.app.nianji.ui.theme

import android.database.ContentObserver
import android.os.Handler
import android.os.Looper
import android.provider.Settings as AndroidSettings
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.LocalOverscrollConfiguration
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.text.selection.LocalTextSelectionColors
import androidx.compose.foundation.text.selection.TextSelectionColors
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.sp
import com.app.nianji.R
import com.app.nianji.domain.APP_MAX_FONT_SCALE
import com.app.nianji.domain.DEFAULT_FONT_SCALE
import com.app.nianji.domain.DEFAULT_FONT_STYLE
import com.app.nianji.domain.FONT_SCALE_MULTIPLIERS
import com.app.nianji.domain.FontScale
import com.app.nianji.domain.FontStyle
import com.app.nianji.presentation.FONT_KAI
import com.app.nianji.presentation.fontFamilies

@Immutable
data class NianjiFontRoles(
    val title: FontFamily,
    val name: FontFamily,
    val body: FontFamily,
)

val NianjiKaiFontFamily: FontFamily = FontFamily(
    Font(resId = R.font.lxgw_wenkai_subset),
)

val LocalNianjiColors = staticCompositionLocalOf { LightNianjiColors }
val LocalNianjiDarkTheme = staticCompositionLocalOf { false }
val LocalNianjiFonts = staticCompositionLocalOf {
    NianjiFontRoles(
        title = NianjiKaiFontFamily,
        name = FontFamily.SansSerif,
        body = FontFamily.SansSerif,
    )
}
val LocalNianjiFontScale = staticCompositionLocalOf { 1f }
val LocalReducedMotion = staticCompositionLocalOf { false }

object NianjiTheme {
    val colors: NianjiColorScheme
        @Composable
        @ReadOnlyComposable
        get() = LocalNianjiColors.current

    val dark: Boolean
        @Composable
        @ReadOnlyComposable
        get() = LocalNianjiDarkTheme.current

    val fonts: NianjiFontRoles
        @Composable
        @ReadOnlyComposable
        get() = LocalNianjiFonts.current

    val fontScale: Float
        @Composable
        @ReadOnlyComposable
        get() = LocalNianjiFontScale.current

    val reducedMotion: Boolean
        @Composable
        @ReadOnlyComposable
        get() = LocalReducedMotion.current
}

fun resolveFontRoles(style: FontStyle): NianjiFontRoles {
    val families = fontFamilies(style)
    return NianjiFontRoles(
        title = if (families.title == FONT_KAI) NianjiKaiFontFamily else FontFamily.SansSerif,
        name = if (families.name == FONT_KAI) NianjiKaiFontFamily else FontFamily.SansSerif,
        body = FontFamily.SansSerif,
    )
}

fun resolveEffectiveFontScale(fontScale: FontScale, systemFontScale: Float): Float {
    val target = if (fontScale == FontScale.SYSTEM) {
        systemFontScale
    } else {
        FONT_SCALE_MULTIPLIERS[fontScale] ?: 1f
    }
    return target.coerceIn(1f, APP_MAX_FONT_SCALE)
}

private fun readReducedMotion(context: android.content.Context): Boolean = runCatching {
    AndroidSettings.Global.getFloat(
        context.contentResolver,
        AndroidSettings.Global.ANIMATOR_DURATION_SCALE,
        1f,
    ) == 0f
}.getOrDefault(false)

/** 运行期监听系统「移除动画」设置变更，返回应用即时生效，离场自动注销。 */
@Composable
private fun rememberReducedMotion(): Boolean {
    val context = LocalContext.current
    var reduced by remember(context) { mutableStateOf(readReducedMotion(context)) }
    DisposableEffect(context) {
        val resolver = context.contentResolver
        val observer = object : ContentObserver(Handler(Looper.getMainLooper())) {
            override fun onChange(selfChange: Boolean) {
                reduced = readReducedMotion(context)
            }
        }
        val uri = AndroidSettings.Global.getUriFor(AndroidSettings.Global.ANIMATOR_DURATION_SCALE)
        runCatching { resolver.registerContentObserver(uri, false, observer) }
        reduced = readReducedMotion(context)
        onDispose {
            runCatching { resolver.unregisterContentObserver(observer) }
        }
    }
    return reduced
}

private fun buildMaterialColorScheme(colors: NianjiColorScheme, darkTheme: Boolean): ColorScheme =
    if (darkTheme) {
        darkColorScheme(
            primary = colors.inkFill,
            onPrimary = colors.onInk,
            primaryContainer = colors.inkSoft,
            onPrimaryContainer = colors.ink,
            inversePrimary = colors.ink,
            secondary = colors.sage,
            onSecondary = colors.onInk,
            secondaryContainer = colors.inkSoft,
            onSecondaryContainer = colors.text,
            tertiary = colors.goldFill,
            onTertiary = colors.onInk,
            tertiaryContainer = colors.notice,
            onTertiaryContainer = colors.goldText,
            background = colors.paper,
            onBackground = colors.text,
            surface = colors.surface,
            onSurface = colors.text,
            surfaceVariant = colors.surfaceDone,
            onSurfaceVariant = colors.muted,
            surfaceTint = colors.surface,
            inverseSurface = colors.text,
            inverseOnSurface = colors.paper,
            error = colors.danger,
            onError = colors.onInk,
            errorContainer = colors.dangerWash,
            onErrorContainer = colors.danger,
            outline = colors.control,
            outlineVariant = colors.rule,
            scrim = colors.scrim,
            surfaceBright = colors.undoSurface,
            surfaceDim = colors.paper,
            surfaceContainerLowest = colors.paper,
            surfaceContainerLow = colors.surfaceDone,
            surfaceContainer = colors.surface,
            surfaceContainerHigh = colors.undoSurface,
            surfaceContainerHighest = colors.segThumb,
        )
    } else {
        lightColorScheme(
            primary = colors.inkFill,
            onPrimary = colors.onInk,
            primaryContainer = colors.inkSoft,
            onPrimaryContainer = colors.ink,
            inversePrimary = colors.ink,
            secondary = colors.sage,
            onSecondary = colors.onInk,
            secondaryContainer = colors.inkSoft,
            onSecondaryContainer = colors.text,
            tertiary = colors.goldFill,
            onTertiary = colors.onInk,
            tertiaryContainer = colors.notice,
            onTertiaryContainer = colors.goldText,
            background = colors.paper,
            onBackground = colors.text,
            surface = colors.surface,
            onSurface = colors.text,
            surfaceVariant = colors.surfaceDone,
            onSurfaceVariant = colors.muted,
            surfaceTint = colors.surface,
            inverseSurface = colors.text,
            inverseOnSurface = colors.paper,
            error = colors.danger,
            onError = colors.surface,
            errorContainer = colors.dangerWash,
            onErrorContainer = colors.danger,
            outline = colors.control,
            outlineVariant = colors.rule,
            scrim = colors.scrim,
            surfaceBright = colors.segThumb,
            surfaceDim = colors.paper,
            surfaceContainerLowest = colors.segThumb,
            surfaceContainerLow = colors.surface,
            surfaceContainer = colors.surfaceDone,
            surfaceContainerHigh = colors.notice,
            surfaceContainerHighest = colors.rule,
        )
    }

/**
 * 清除 Material 3 默认强制附加的 24sp 宽行高、0.5sp 拉散字距与 Android 上下字体冗余留白，
 * 全局启用等宽数字（tnum），令所有字号按自身比例自然紧致排布、对齐鸿蒙版润玉排印质感。
 */
private val NianjiBaseTextStyle: TextStyle = TextStyle(
    fontFamily = FontFamily.SansSerif,
    fontSize = NianjiDimens.FsBody,
    lineHeight = TextUnit.Unspecified,
    letterSpacing = 0.sp,
    fontFeatureSettings = "tnum",
    platformStyle = PlatformTextStyle(includeFontPadding = false),
)

private val NianjiTypography: Typography = Typography(
    displayLarge = NianjiBaseTextStyle.copy(fontSize = NianjiDimens.FsTitle),
    displayMedium = NianjiBaseTextStyle.copy(fontSize = NianjiDimens.FsTabTitle),
    displaySmall = NianjiBaseTextStyle.copy(fontSize = NianjiDimens.FsSection),
    headlineLarge = NianjiBaseTextStyle.copy(fontSize = NianjiDimens.FsTitle),
    headlineMedium = NianjiBaseTextStyle.copy(fontSize = NianjiDimens.FsSection),
    headlineSmall = NianjiBaseTextStyle.copy(fontSize = NianjiDimens.FsDayTitle),
    titleLarge = NianjiBaseTextStyle.copy(fontSize = NianjiDimens.FsSection),
    titleMedium = NianjiBaseTextStyle.copy(fontSize = NianjiDimens.FsName),
    titleSmall = NianjiBaseTextStyle.copy(fontSize = NianjiDimens.FsBody),
    bodyLarge = NianjiBaseTextStyle.copy(fontSize = NianjiDimens.FsBody),
    bodyMedium = NianjiBaseTextStyle.copy(fontSize = NianjiDimens.FsNote),
    bodySmall = NianjiBaseTextStyle.copy(fontSize = NianjiDimens.FsMeta),
    labelLarge = NianjiBaseTextStyle.copy(fontSize = NianjiDimens.FsBody),
    labelMedium = NianjiBaseTextStyle.copy(fontSize = NianjiDimens.FsNote),
    labelSmall = NianjiBaseTextStyle.copy(fontSize = NianjiDimens.FsMeta),
)

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun NianjiTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    fontStyle: FontStyle = DEFAULT_FONT_STYLE,
    fontScale: FontScale = DEFAULT_FONT_SCALE,
    content: @Composable () -> Unit,
) {
    val colors = if (darkTheme) DarkNianjiColors else LightNianjiColors
    val fonts = remember(fontStyle) { resolveFontRoles(fontStyle) }
    val baseDensity = LocalDensity.current
    val effectiveScale = resolveEffectiveFontScale(fontScale, baseDensity.fontScale)
    val scaledDensity = remember(baseDensity.density, effectiveScale) {
        Density(density = baseDensity.density, fontScale = effectiveScale)
    }
    val reducedMotion = rememberReducedMotion()
    val selectionColors = remember(colors.ink, colors.inkSoft) {
        TextSelectionColors(handleColor = colors.ink, backgroundColor = colors.inkSoft)
    }
    val materialScheme = remember(colors, darkTheme) { buildMaterialColorScheme(colors, darkTheme) }

    CompositionLocalProvider(
        LocalNianjiColors provides colors,
        LocalNianjiDarkTheme provides darkTheme,
        LocalNianjiFonts provides fonts,
        LocalNianjiFontScale provides effectiveScale,
        LocalReducedMotion provides reducedMotion,
        LocalDensity provides scaledDensity,
        LocalContentColor provides colors.text,
        LocalTextSelectionColors provides selectionColors,
        LocalOverscrollConfiguration provides null,
    ) {
        MaterialTheme(
            colorScheme = materialScheme,
            typography = NianjiTypography,
            content = content,
        )
    }
}
