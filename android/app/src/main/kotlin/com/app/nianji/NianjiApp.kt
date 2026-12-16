package com.app.nianji

import android.app.Application
import com.app.nianji.infrastructure.AndroidPrivacyConsent
import com.app.nianji.infrastructure.AppContainer
import com.app.nianji.widget.AndroidWidgetHost
import com.app.nianji.widget.AppServicesWidgetAdapter
import com.app.nianji.widget.NianjiWidgetCoordinator

class NianjiApp : Application() {
    lateinit var privacyConsent: AndroidPrivacyConsent
        private set

    lateinit var container: AppContainer
        private set

    lateinit var widgetCoordinator: NianjiWidgetCoordinator
        private set

    override fun onCreate() {
        super.onCreate()
        privacyConsent = AndroidPrivacyConsent(applicationContext)
        container = AppContainer(applicationContext)
        widgetCoordinator = NianjiWidgetCoordinator(
            host = AndroidWidgetHost(applicationContext),
            isPrivacyAccepted = { privacyConsent.isAccepted() },
            readyServicesProvider = { container.awaitReadyServices()?.let(::AppServicesWidgetAdapter) },
        )
        container.bindWidgetHooks(
            onSchedule = { widgetCoordinator.schedulePush() },
            onPushNow = { widgetCoordinator.pushNow() },
            onPushIfIdle = { widgetCoordinator.pushIfIdle() },
        )
        if (privacyConsent.isAccepted()) {
            container.ensureStarted()
        }
    }
}
