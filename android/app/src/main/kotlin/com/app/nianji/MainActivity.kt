package com.app.nianji

import android.graphics.Color as AndroidColor
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import com.app.nianji.domain.FontScale
import com.app.nianji.domain.FontStyle
import com.app.nianji.ui.preview.DesignGalleryScreen
import com.app.nianji.ui.theme.NianjiTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            val systemDark = isSystemInDarkTheme()
            var darkOverride by rememberSaveable { mutableStateOf<Boolean?>(null) }
            var fontStyleName by rememberSaveable { mutableStateOf(FontStyle.STANDARD.name) }
            var fontScaleName by rememberSaveable { mutableStateOf(FontScale.STANDARD.name) }
            val darkTheme = darkOverride ?: systemDark

            LaunchedEffect(darkTheme) {
                val statusStyle = if (darkTheme) {
                    SystemBarStyle.dark(AndroidColor.TRANSPARENT)
                } else {
                    SystemBarStyle.light(AndroidColor.TRANSPARENT, AndroidColor.argb(0x80, 0x1B, 0x1B, 0x1B))
                }
                enableEdgeToEdge(
                    statusBarStyle = statusStyle,
                    navigationBarStyle = statusStyle,
                )
            }

            NianjiTheme(
                darkTheme = darkTheme,
                fontStyle = FontStyle.valueOf(fontStyleName),
                fontScale = FontScale.valueOf(fontScaleName),
            ) {
                DesignGalleryScreen(
                    darkTheme = darkTheme,
                    onDarkThemeChange = { darkOverride = it },
                    fontStyle = FontStyle.valueOf(fontStyleName),
                    onFontStyleChange = { fontStyleName = it.name },
                    fontScale = FontScale.valueOf(fontScaleName),
                    onFontScaleChange = { fontScaleName = it.name },
                )
            }
        }
    }
}
