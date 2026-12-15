package com.app.nianji.infrastructure

import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteConstraintException
import android.database.sqlite.SQLiteCursor
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteException
import android.database.sqlite.SQLiteProgram
import com.app.nianji.application.DATABASE_NAME
import com.app.nianji.application.SqlConstraintError
import com.app.nianji.application.SqlDatabase
import com.app.nianji.application.SqlExecutor
import com.app.nianji.application.SqlQuery
import com.app.nianji.application.SqlRollbackError
import com.app.nianji.application.SqlRow
import com.app.nianji.application.assertUpdateStatement
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.withContext
import java.io.Closeable
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

private val FOREIGN_KEYS_ON_REGEX = Regex("^\\s*PRAGMA\\s+foreign_keys\\s*=\\s*(?:ON|1)\\s*;?\\s*$", RegexOption.IGNORE_CASE)

class AndroidSqliteDatabase private constructor(
    private val db: SQLiteDatabase,
) : SqlDatabase, Closeable {
    @Volatile
    private var dbThread: Thread? = null
    private val executor = Executors.newSingleThreadExecutor { runnable ->
        Thread(runnable, "nianji-db").apply {
            isDaemon = true
            dbThread = this
        }
    }
    private val dispatcher = executor.asCoroutineDispatcher()
    private val closed = AtomicBoolean(false)
    private var inTransaction: Boolean = false

    companion object {
        fun open(context: Context, name: String = DATABASE_NAME): AndroidSqliteDatabase {
            val appContext = context.applicationContext
            val database = appContext.openOrCreateDatabase(name, Context.MODE_PRIVATE, null)
            return AndroidSqliteDatabase(database)
        }
    }

    override suspend fun run(sql: String, args: List<Any?>) {
        withContext(dispatcher) {
            assertNoActiveTransaction()
            execStatement(sql, args)
        }
    }

    override suspend fun update(sql: String, args: List<Any?>): Int {
        assertUpdateStatement(sql)
        return withContext(dispatcher) {
            assertNoActiveTransaction()
            execUpdate(sql, args)
        }
    }

    override suspend fun query(sql: String, args: List<Any?>): List<SqlRow> =
        withContext(dispatcher) {
            assertNoActiveTransaction()
            execQuery(sql, args)
        }

    override suspend fun <T> read(work: suspend (SqlQuery) -> T): T = transaction { tx -> work(tx) }

    override suspend fun <T> transaction(work: suspend (SqlExecutor) -> T): T {
        var ownsTransaction = false
        var begun = false
        var wrote = false
        val txExecutor = object : SqlExecutor {
            override suspend fun run(sql: String, args: List<Any?>) {
                withContext(dispatcher) {
                    execStatement(sql, args)
                    wrote = true
                }
            }

            override suspend fun update(sql: String, args: List<Any?>): Int {
                assertUpdateStatement(sql)
                return withContext(dispatcher) {
                    val changed = execUpdate(sql, args)
                    wrote = true
                    changed
                }
            }

            override suspend fun query(sql: String, args: List<Any?>): List<SqlRow> =
                withContext(dispatcher) { execQuery(sql, args) }
        }
        try {
            withContext(dispatcher) {
                if (inTransaction) throw IllegalStateException("Nested transactions are not supported")
                inTransaction = true
                ownsTransaction = true
                guarded { db.beginTransactionNonExclusive() }
                begun = true
                guarded { db.execSQL("PRAGMA defer_foreign_keys = ON") }
            }
            val result = work(txExecutor)
            withContext(dispatcher) {
                if (wrote) assertNoForeignKeyViolations()
                db.setTransactionSuccessful()
                begun = false
                guarded { db.endTransaction() }
            }
            return result
        } catch (failure: Throwable) {
            if (begun) {
                withContext(NonCancellable + dispatcher) {
                    if (db.inTransaction()) {
                        try {
                            db.endTransaction()
                        } catch (rollbackError: Throwable) {
                            throw SqlRollbackError(failure, rollbackError)
                        }
                    }
                }
            }
            throw failure
        } finally {
            if (ownsTransaction) {
                withContext(NonCancellable + dispatcher) {
                    inTransaction = false
                }
            }
        }
    }

    override fun close() {
        if (!closed.compareAndSet(false, true)) return
        try {
            if (Thread.currentThread() === dbThread) {
                db.close()
            } else {
                executor.submit { db.close() }.get()
            }
        } finally {
            dispatcher.close()
        }
    }

    private fun assertNoActiveTransaction() {
        if (inTransaction) {
            throw IllegalStateException("Use transaction executor while a transaction is active")
        }
    }

    private fun execStatement(sql: String, args: List<Any?>) {
        guarded {
            if (args.isEmpty()) {
                if (FOREIGN_KEYS_ON_REGEX.matches(sql)) {
                    db.setForeignKeyConstraintsEnabled(true)
                    return@guarded
                }
                db.execSQL(sql)
            } else {
                db.compileStatement(sql).use { stmt ->
                    bindProgram(stmt, args)
                    stmt.execute()
                }
            }
        }
    }

    private fun execUpdate(sql: String, args: List<Any?>): Int = guarded {
        db.compileStatement(sql).use { stmt ->
            bindProgram(stmt, args)
            stmt.executeUpdateDelete()
        }
    }

    private fun execQuery(sql: String, args: List<Any?>): List<SqlRow> = guarded {
        val factory = SQLiteDatabase.CursorFactory { _, driver, editTable, query ->
            bindProgram(query, args)
            SQLiteCursor(driver, editTable, query)
        }
        db.rawQueryWithFactory(factory, sql, emptyArray(), "").use { cursor ->
            val count = cursor.columnCount
            val names = Array(count) { i -> cursor.getColumnName(i) }
            val rows = ArrayList<SqlRow>()
            while (cursor.moveToNext()) {
                val row = LinkedHashMap<String, Any?>(count)
                for (i in 0 until count) {
                    row[names[i]] = when (cursor.getType(i)) {
                        Cursor.FIELD_TYPE_NULL -> null
                        Cursor.FIELD_TYPE_INTEGER -> cursor.getLong(i)
                        Cursor.FIELD_TYPE_FLOAT -> cursor.getDouble(i)
                        Cursor.FIELD_TYPE_STRING -> cursor.getString(i)
                        Cursor.FIELD_TYPE_BLOB -> cursor.getBlob(i)
                        else -> cursor.getString(i)
                    }
                }
                rows.add(row)
            }
            rows
        }
    }

    private fun assertNoForeignKeyViolations() {
        val violations = execQuery("PRAGMA foreign_key_check", emptyList())
        if (violations.isNotEmpty()) {
            val first = violations[0]
            throw SqlConstraintError("FOREIGN KEY constraint failed: ${first["table"]} -> ${first["parent"]}")
        }
    }

    private fun bindProgram(program: SQLiteProgram, args: List<Any?>) {
        for (index in args.indices) {
            val bindIndex = index + 1
            when (val value = args[index]) {
                null -> program.bindNull(bindIndex)
                is String -> program.bindString(bindIndex, value)
                is Int -> program.bindLong(bindIndex, value.toLong())
                is Long -> program.bindLong(bindIndex, value)
                is Double -> program.bindDouble(bindIndex, value)
                is Float -> program.bindDouble(bindIndex, value.toDouble())
                is Boolean -> program.bindLong(bindIndex, if (value) 1L else 0L)
                is ByteArray -> program.bindBlob(bindIndex, value)
                else -> throw IllegalArgumentException("Unsupported SQL arg type: ${value::class.simpleName}")
            }
        }
    }

    private inline fun <T> guarded(block: () -> T): T = try {
        block()
    } catch (error: SQLiteConstraintException) {
        throw SqlConstraintError(error.message ?: "SQLite constraint failed")
    } catch (error: SQLiteException) {
        val msg = error.message.orEmpty()
        if (msg.contains("SQLITE_CONSTRAINT", ignoreCase = true) || msg.contains("constraint failed", ignoreCase = true)) {
            throw SqlConstraintError(msg)
        }
        throw error
    }
}
