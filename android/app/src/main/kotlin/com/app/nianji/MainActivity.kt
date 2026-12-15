package com.app.nianji

import android.graphics.Color as AndroidColor
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import com.app.nianji.application.ColorMode
import com.app.nianji.ui.navigation.NianjiRootScreen
import com.app.nianji.ui.theme.NianjiTheme

class MainActivity : ComponentActivity() {
    private val appContainer
        get() = (application as NianjiApp).container

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        appContainer.ensureStarted()
        setContent {
            val settings by appContainer.settings.collectAsState()
            val systemDark = isSystemInDarkTheme()
            val darkTheme = when (settings.colorMode) {
                ColorMode.DARK -> true
                ColorMode.LIGHT -> false
                ColorMode.SYSTEM -> systemDark
            }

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
                fontStyle = settings.fontStyle,
                fontScale = settings.fontScale,
            ) {
                NianjiRootScreen(container = appContainer)
            }
        }
    }

    override fun onResume() {
        super.onResume()
        appContainer.onForeground()
    }
}
