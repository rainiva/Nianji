package com.app.nianji.infrastructure

import com.app.nianji.application.IdGenerator
import java.util.UUID

class UuidGenerator : IdGenerator {
    override fun next(): String = UUID.randomUUID().toString()
}
