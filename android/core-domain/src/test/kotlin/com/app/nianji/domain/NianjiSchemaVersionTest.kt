package com.app.nianji.domain

import org.junit.Assert.assertEquals
import org.junit.Test

class NianjiSchemaVersionTest {
    @Test
    fun schemaVersionMatchesHarmonyV3() {
        assertEquals(3, SCHEMA_VERSION)
    }
}
