package com.app.nianji.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import com.app.nianji.R

val LocalNianjiColors = staticCompositionLocalOf { LightNianjiColors }

val NianjiKaiFontFamily: FontFamily = FontFamily(
    Font(resId = R.font.lxgw_wenkai_subset),
)

@Composable
fun NianjiTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit,
) {
    val colors = if (darkTheme) DarkNianjiColors else LightNianjiColors
    CompositionLocalProvider(LocalNianjiColors provides colors) {
        content()
    }
}
