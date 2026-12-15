package com.app.nianji.application

interface Digest {
    suspend fun sha256Hex(text: String): String
}

interface BackupStore {
    suspend fun writeUserFile(uri: String, text: String)
    suspend fun readUserFile(uri: String): String
    suspend fun writePending(text: String)
    suspend fun readPending(): String?
    suspend fun promotePending()
    suspend fun discardPending()
    suspend fun quarantinePending()
    suspend fun readBeforeRestore(): String?
}
