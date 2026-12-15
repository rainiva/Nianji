package com.app.nianji.presentation

import org.junit.Assert.assertEquals
import org.junit.Test

class BrandCopyTest {
    @Test
    fun exposesConsistentAppName() {
        assertEquals("念迹", BrandCopy.APP_NAME)
    }
}
