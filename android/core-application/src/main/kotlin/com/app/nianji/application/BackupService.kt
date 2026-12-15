package com.app.nianji.application

import com.app.nianji.domain.RuleViolation
import com.app.nianji.domain.SCHEMA_VERSION
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

enum class SystemRestoreNoticeKind {
    SUCCESS,
    CONTENT,
    ROLLBACK,
}

data class SystemRestoreNotice(
    val kind: SystemRestoreNoticeKind,
    val text: String,
    val at: String,
)

class BackupRollbackError(
    val transactionError: SqlRollbackError,
    val recoverySaved: Boolean,
) : RuleViolation("BACKUP_ROLLBACK_FAILED", transactionError.message ?: "Backup rollback failed")

class BackupService(
    private val db: SqlDatabase,
    private val digest: Digest,
    private val store: BackupStore,
    private val clock: Clock,
) {
    private val recoveryMutex = Mutex()

    suspend fun exportBackup(exportedAt: String): String {
        if (!isBackupTime(exportedAt)) throw RuleViolation("BACKUP_INVALID", "备份时间不正确")
        return db.transaction { tx -> snapshotIn(tx, exportedAt) }
    }

    suspend fun markExported(exportedAt: String) {
        if (!isBackupTime(exportedAt)) throw RuleViolation("BACKUP_INVALID", "导出时间不正确")
        writeMeta(db, "last_export_at", exportedAt)
    }

    suspend fun lastExport(): String? {
        val rows = db.query("SELECT value FROM app_meta WHERE key = 'last_export_at'")
        return if (rows.isEmpty()) null else rows[0].str("value")
    }

    suspend fun readSystemRestoreNotice(): SystemRestoreNotice? {
        val rows = db.query("SELECT value FROM app_meta WHERE key = 'system_restore_notice'")
        if (rows.isEmpty()) return null
        val parsed = CoreJson.parse(rows[0].str("value")) as? Map<*, *> ?: return null
        val kind = SystemRestoreNoticeKind.valueOf(parsed["kind"] as String)
        val text = parsed["text"] as String
        val at = parsed["at"] as String
        return SystemRestoreNotice(kind = kind, text = text, at = at)
    }

    suspend fun saveSystemRestoreNotice(notice: SystemRestoreNotice) {
        val json = CoreJson.stringifyOrderedObject(
            listOf("kind" to notice.kind.name, "text" to notice.text, "at" to notice.at),
        )
        writeMeta(db, "system_restore_notice", json)
    }

    suspend fun clearSystemRestoreNotice() {
        db.run("DELETE FROM app_meta WHERE key = 'system_restore_notice'")
    }

    suspend fun inspect(text: String): BackupSummary =
        backupSummary(parseBackup(text, digest))

    suspend fun restore(text: String) {
        recoveryMutex.withLock { restoreOne(text) }
    }

    suspend fun settlePendingSnapshot() {
        recoveryMutex.withLock {
            val hasPending = try {
                store.readPending() != null
            } catch (_: RuleViolation) {
                true
            }
            if (!hasPending) return@withLock
            db.transaction { tx -> settleIn(tx) }
        }
    }

    private suspend fun restoreOne(text: String) {
        val incoming = parseBackup(text, digest)
        var snapshot: String? = null
        var pendingAttempted = false
        var pendingWritten = false
        try {
            db.transaction { tx ->
                settleIn(tx)
                val currentSnapshot = snapshotIn(tx, backupTimestampUtc(clock.epochMs()))
                snapshot = currentSnapshot
                replaceIn(tx, incoming)
                try {
                    checkBackupDataset(tx)
                } catch (error: Exception) {
                    if (error is CancellationException) throw error
                    throw RuleViolation("BACKUP_INCONSISTENT", error.message.orEmpty())
                }
                pendingAttempted = true
                try {
                    store.writePending(currentSnapshot)
                    pendingWritten = true
                } catch (error: Exception) {
                    if (error is CancellationException) throw error
                    throw RuleViolation("BACKUP_SAVE_CURRENT_FAILED", "恢复前的数据未能另存")
                }
            }
        } catch (error: Throwable) {
            if (error is SqlRollbackError) {
                var recoverySaved = pendingWritten
                val snap = snapshot
                if (snap != null) {
                    withContext(NonCancellable) {
                        try {
                            if (!pendingWritten) store.writePending(snap)
                            recoverySaved = true
                            store.promotePending()
                        } catch (_: Exception) {
                            // Preserve the rollback failure; any written pending snapshot remains recoverable.
                        }
                    }
                }
                throw BackupRollbackError(error, recoverySaved)
            }
            if (pendingAttempted) {
                withContext(NonCancellable) {
                    try {
                        store.discardPending()
                    } catch (discardError: Exception) {
                        error.addSuppressed(discardError)
                    }
                }
            }
            if (error is CancellationException || error is Error) throw error
            if (error is SqlConstraintError) throw RuleViolation("BACKUP_INCONSISTENT", error.message.orEmpty())
            if (error is RuleViolation) throw error
            throw RuleViolation("BACKUP_RESTORE_FAILED", error.message.orEmpty())
        }
        try {
            store.promotePending()
        } catch (error: Exception) {
            if (error is CancellationException) throw error
            throw RuleViolation("BACKUP_PROMOTE_FAILED", "数据已恢复；恢复前的数据仍在暂存文件中")
        }
    }

    private suspend fun settleIn(tx: SqlExecutor) {
        val pendingText = try {
            store.readPending() ?: return
        } catch (_: RuleViolation) {
            store.quarantinePending()
            return
        }
        val pending = try {
            parseBackup(pendingText, digest)
        } catch (_: RuleViolation) {
            store.quarantinePending()
            return
        }
        val current = parseBackup(snapshotIn(tx, backupTimestampUtc(clock.epochMs())), digest)
        if (pending.payloadHashSha256 == current.payloadHashSha256) store.discardPending()
        else store.promotePending()
    }

    private suspend fun snapshotIn(tx: SqlExecutor, exportedAt: String): String {
        val arrays = HashMap<String, List<SqlRow>>(BACKUP_TABLES.size)
        for (spec in BACKUP_TABLES) {
            val primary = spec.columns.filter { it.pk > 0 }.sortedBy { it.pk }
            val cols = spec.columns.joinToString(", ") { it.name }
            val orderBy = primary.joinToString(", ") { it.name }
            arrays[spec.key] = tx.query("SELECT $cols FROM ${spec.table} ORDER BY $orderBy")
        }
        val positions = tx.query("SELECT id FROM scripture ORDER BY rowid").map { it.str("id") }
        val positionIndex = positions.withIndex().associate { (idx, id) -> id to (idx + 1) }
        val scripturesWithPos = arrays.getValue("scriptures").map { row ->
            val mutable = LinkedHashMap<String, Any?>(row)
            mutable["list_position"] = requireNotNull(positionIndex[row.str("id")])
            mutable
        }
        arrays["scriptures"] = scripturesWithPos

        val settings = LinkedHashMap<String, String>()
        for (key in SETTING_KEYS) {
            val rows = tx.query("SELECT value FROM app_meta WHERE key = ?", listOf(key))
            if (rows.isNotEmpty()) settings[key] = rows[0].str("value")
        }

        val payload = BackupPayload(
            scriptures = arrays.getValue("scriptures"),
            chapters = arrays.getValue("chapters"),
            tasks = arrays.getValue("tasks"),
            goalVersions = arrays.getValue("goalVersions"),
            longGoalHistory = arrays.getValue("longGoalHistory"),
            scheduleVersions = arrays.getValue("scheduleVersions"),
            pauses = arrays.getValue("pauses"),
            dailyNotes = arrays.getValue("dailyNotes"),
            dailyRecords = arrays.getValue("dailyRecords"),
            subtaskDetails = arrays.getValue("subtaskDetails"),
            freeDays = arrays.getValue("freeDays"),
            freeItems = arrays.getValue("freeItems"),
            settings = settings,
        )
        val datasetRows = tx.query("SELECT value FROM app_meta WHERE key = 'dataset_id'")
        val datasetId = datasetRows[0].str("value")
        val payloadHash = digest.sha256Hex(canonicalJson(payload.toMap()))
        val document = BackupDocument(
            format = BACKUP_FORMAT,
            backupFormatVersion = BACKUP_FORMAT_VERSION,
            schemaVersion = SCHEMA_VERSION,
            datasetId = datasetId,
            exportedAt = exportedAt,
            payloadHashSha256 = payloadHash,
            payload = payload,
        )
        return canonicalJson(document.toMap())
    }

    private suspend fun replaceIn(tx: SqlExecutor, backup: BackupDocument) {
        for (spec in BACKUP_TABLES.asReversed()) {
            tx.run("DELETE FROM ${spec.table}")
        }
        for (key in SETTING_KEYS) {
            tx.run("DELETE FROM app_meta WHERE key = ?", listOf(key))
        }
        for (spec in BACKUP_TABLES) {
            val rows = backup.payload.rowsFor(spec.key).let { list ->
                if (spec.key == "scriptures") list.sortedBy { it.int("list_position") } else list
            }
            val columns = spec.columns.map { it.name }
            val placeholders = columns.joinToString(", ") { "?" }
            val insertSql = "INSERT INTO ${spec.table}(${columns.joinToString(", ")}) VALUES ($placeholders)"
            for (row in rows) {
                val values = columns.map { col -> row[col] }
                tx.run(insertSql, values)
            }
        }
        for ((key, value) in backup.payload.settings) {
            writeMetaIn(tx, key, value)
        }
        writeMetaIn(tx, "dataset_id", backup.datasetId)
    }
}
