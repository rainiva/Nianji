package com.app.nianji

import android.app.Application
import com.app.nianji.infrastructure.AppContainer

class NianjiApp : Application() {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(applicationContext)
        container.ensureStarted()
    }
}
