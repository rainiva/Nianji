package com.app.nianji.infrastructure

import android.content.Context
import android.net.Uri
import com.app.nianji.application.BackupStore
import com.app.nianji.domain.RuleViolation
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.SyncFailedException
import java.nio.ByteBuffer
import java.nio.channels.FileChannel
import java.nio.charset.CharacterCodingException
import java.nio.charset.CodingErrorAction
import java.nio.file.AtomicMoveNotSupportedException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.nio.file.StandardOpenOption

class AndroidBackupStore(
    context: Context,
    baseDir: File = context.applicationContext.filesDir,
) : BackupStore {
    private val appContext = context.applicationContext
    private val directory = File(baseDir, "backups")
    private val pending = File(directory, "before-restore.pending.json")
    private val pendingTmp = File(directory, "before-restore.pending.json.tmp")
    private val unreadable = File(directory, "before-restore.unreadable.json")
    private val before = File(directory, "before-restore.json")

    override suspend fun writeUserFile(uri: String, text: String) {
        withContext(Dispatchers.IO) {
            try {
                if (uri.startsWith("content://")) {
                    val parsed = Uri.parse(uri)
                    val pfd = appContext.contentResolver.openFileDescriptor(parsed, "wt")
                        ?: throw IOException("Cannot open content URI for write")
                    pfd.use { descriptor ->
                        FileOutputStream(descriptor.fileDescriptor).use { out ->
                            out.write(text.toByteArray(Charsets.UTF_8))
                            out.flush()
                            try {
                                descriptor.fileDescriptor.sync()
                            } catch (_: SyncFailedException) {
                                // Proxy/cloud DocumentsProviders may reject fsync; readback below verifies completeness.
                            }
                        }
                    }
                } else {
                    writeCompleteFile(resolveLocalFile(uri), text)
                }
                val saved = readUserFileInternal(uri)
                if (saved != text) throw IOException("Backup readback differs")
            } catch (error: Exception) {
                if (error is CancellationException) throw error
                throw RuleViolation("BACKUP_EXPORT_FAILED", "导出没有完成，这个文件可能不完整，请重新导出")
            }
        }
    }

    override suspend fun readUserFile(uri: String): String =
        withContext(Dispatchers.IO) { readUserFileInternal(uri) }

    override suspend fun writePending(text: String) {
        withContext(Dispatchers.IO) {
            if (!directory.exists() && !directory.mkdirs() && !directory.isDirectory) {
                throw IOException("Cannot create backup directory: ${directory.absolutePath}")
            }
            writeCompleteFile(pendingTmp, text)
            atomicReplace(pendingTmp, pending)
        }
    }

    override suspend fun readPending(): String? = withContext(Dispatchers.IO) {
        try {
            readOptional(pending)
        } catch (_: CharacterCodingException) {
            throw RuleViolation("BACKUP_NOT_JSON", "Pending backup encoding is corrupted")
        }
    }

    override suspend fun promotePending() {
        withContext(Dispatchers.IO) { atomicReplace(pending, before) }
    }

    override suspend fun discardPending() {
        withContext(Dispatchers.IO) {
            var firstFailure: IOException? = null
            for (target in listOf(pending, pendingTmp)) {
                try {
                    Files.deleteIfExists(target.toPath())
                } catch (error: IOException) {
                    if (firstFailure == null) firstFailure = error else firstFailure.addSuppressed(error)
                }
            }
            if (firstFailure != null) throw firstFailure
        }
    }

    override suspend fun quarantinePending() {
        withContext(Dispatchers.IO) { atomicReplace(pending, unreadable) }
    }

    override suspend fun readBeforeRestore(): String? =
        withContext(Dispatchers.IO) { readOptional(before) }

    private fun resolveLocalFile(uri: String): File {
        if (uri.startsWith("file://")) {
            val path = Uri.parse(uri).path
            if (path.isNullOrEmpty()) throw IOException("Invalid file URI: $uri")
            return File(path)
        }
        if (uri.contains("://")) throw IOException("Unsupported backup URI scheme: $uri")
        return File(uri)
    }

    private fun readUserFileInternal(uri: String): String {
        val bytes = if (uri.startsWith("content://")) {
            val parsed = Uri.parse(uri)
            val input = appContext.contentResolver.openInputStream(parsed)
                ?: throw IOException("Cannot open content URI for read")
            input.use { readLimitedBytes(it, MAX_BACKUP_FILE_BYTES) }
        } else {
            FileInputStream(resolveLocalFile(uri)).use { readLimitedBytes(it, MAX_BACKUP_FILE_BYTES) }
        }
        return decodeStrictUtf8(bytes)
    }

    private fun readOptional(file: File): String? {
        if (!file.exists()) return null
        val bytes = FileInputStream(file).use { readLimitedBytes(it, MAX_BACKUP_FILE_BYTES) }
        return decodeStrictUtf8(bytes)
    }

    private fun readLimitedBytes(input: InputStream, maxBytes: Int): ByteArray =
        readStreamWithinLimit(input, maxBytes)

    companion object {
        const val MAX_BACKUP_FILE_BYTES: Int = 32 * 1024 * 1024

        internal fun readStreamWithinLimit(input: InputStream, maxBytes: Int): ByteArray {
            val out = ByteArrayOutputStream()
            val buffer = ByteArray(16 * 1024)
            var total = 0
            while (true) {
                val read = input.read(buffer)
                if (read < 0) break
                total += read
                if (total > maxBytes) {
                    throw RuleViolation("BACKUP_NOT_JSON", "备份文件过大，原数据没有改动")
                }
                out.write(buffer, 0, read)
            }
            return out.toByteArray()
        }
    }

    private fun writeCompleteFile(file: File, text: String) {
        val parent = file.parentFile
        if (parent != null && !parent.exists() && !parent.mkdirs() && !parent.isDirectory) {
            throw IOException("Cannot create parent directory: ${parent.absolutePath}")
        }
        val bytes = text.toByteArray(Charsets.UTF_8)
        FileOutputStream(file, false).use { out ->
            out.write(bytes)
            out.flush()
            out.fd.sync()
        }
    }

    private fun atomicReplace(source: File, target: File) {
        try {
            Files.move(
                source.toPath(),
                target.toPath(),
                StandardCopyOption.REPLACE_EXISTING,
                StandardCopyOption.ATOMIC_MOVE,
            )
        } catch (_: AtomicMoveNotSupportedException) {
            Files.move(source.toPath(), target.toPath(), StandardCopyOption.REPLACE_EXISTING)
        }
        try {
            FileChannel.open(directory.toPath(), StandardOpenOption.READ).use { channel ->
                channel.force(true)
            }
        } catch (_: IOException) {
            // Directory fsync is best-effort on filesystems that disallow read-open on directories.
        }
    }

    private fun decodeStrictUtf8(bytes: ByteArray): String {
        val decoder = Charsets.UTF_8.newDecoder()
            .onMalformedInput(CodingErrorAction.REPORT)
            .onUnmappableCharacter(CodingErrorAction.REPORT)
        return decoder.decode(ByteBuffer.wrap(bytes)).toString()
    }
}
