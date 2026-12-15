package com.app.nianji

import android.app.Application
import com.app.nianji.infrastructure.AndroidPrivacyConsent
import com.app.nianji.infrastructure.AppContainer

class NianjiApp : Application() {
    lateinit var privacyConsent: AndroidPrivacyConsent
        private set

    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        privacyConsent = AndroidPrivacyConsent(applicationContext)
        container = AppContainer(applicationContext)
        if (privacyConsent.isAccepted()) {
            container.ensureStarted()
        }
    }
}
