package com.app.nianji

import android.content.Intent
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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.app.nianji.application.ColorMode
import com.app.nianji.ui.navigation.NianjiRootScreen
import com.app.nianji.ui.settings.PrivacyConsentGate
import com.app.nianji.ui.theme.NianjiTheme
import com.app.nianji.widget.EXTRA_FROM_WIDGET
import com.app.nianji.widget.EXTRA_WIDGET_TASK_ID

class MainActivity : ComponentActivity() {
    private val nianjiApp
        get() = application as NianjiApp

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val consentStore = nianjiApp.privacyConsent
        val container = nianjiApp.container
        handleWidgetLaunchIntent(intent)
        val initiallyAccepted = consentStore.isAccepted()
        if (initiallyAccepted) {
            container.ensureStarted()
        }
        setContent {
            var privacyAccepted by remember { mutableStateOf(initiallyAccepted) }
            val settings by container.settings.collectAsState()
            val systemDark = isSystemInDarkTheme()
            val darkTheme = if (!privacyAccepted) {
                systemDark
            } else {
                when (settings.colorMode) {
                    ColorMode.DARK -> true
                    ColorMode.LIGHT -> false
                    ColorMode.SYSTEM -> systemDark
                }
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
                if (!privacyAccepted) {
                    PrivacyConsentGate(
                        onAccept = {
                            val saved = consentStore.accept()
                            if (saved) {
                                container.ensureStarted()
                                privacyAccepted = true
                            }
                            saved
                        },
                        onDeclineExit = { finishAffinity() },
                    )
                } else {
                    NianjiRootScreen(container = container)
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleWidgetLaunchIntent(intent)
    }

    override fun onResume() {
        super.onResume()
        if (nianjiApp.privacyConsent.isAccepted()) {
            nianjiApp.container.onForeground()
        }
    }

    private fun handleWidgetLaunchIntent(launchIntent: Intent?) {
        if (launchIntent?.getBooleanExtra(EXTRA_FROM_WIDGET, false) != true) return
        val taskId = launchIntent.getStringExtra(EXTRA_WIDGET_TASK_ID)
        launchIntent.removeExtra(EXTRA_FROM_WIDGET)
        launchIntent.removeExtra(EXTRA_WIDGET_TASK_ID)
        if (!nianjiApp.privacyConsent.isAccepted()) return
        nianjiApp.container.requestWidgetLaunch(taskId)
    }
}
