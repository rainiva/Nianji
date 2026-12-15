package com.app.nianji.infrastructure

import com.app.nianji.application.Digest
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.security.MessageDigest

class AndroidDigest : Digest {
    override suspend fun sha256Hex(text: String): String = withContext(Dispatchers.Default) {
        val bytes = MessageDigest.getInstance("SHA-256").digest(text.toByteArray(Charsets.UTF_8))
        val sb = StringBuilder(bytes.size * 2)
        for (b in bytes) {
            val v = b.toInt() and 0xFF
            sb.append(HEX[v ushr 4])
            sb.append(HEX[v and 0x0F])
        }
        sb.toString()
    }

    private companion object {
        private const val HEX = "0123456789abcdef"
    }
}
