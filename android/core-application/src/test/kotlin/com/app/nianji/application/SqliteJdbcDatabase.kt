package com.app.nianji.application

import java.sql.Connection
import java.sql.DriverManager
import java.sql.PreparedStatement
import java.sql.SQLException
import java.sql.Types

class SqliteJdbcDatabase(path: String = ":memory:") : SqlDatabase, AutoCloseable {
    private val conn: Connection = DriverManager.getConnection("jdbc:sqlite:$path")
    private var inTransaction: Boolean = false

    private val executor = object : SqlExecutor {
        override suspend fun run(sql: String, args: List<Any?>) {
            guarded {
                if (args.isEmpty()) {
                    conn.createStatement().use { st -> st.execute(sql) }
                } else {
                    conn.prepareStatement(sql).use { ps ->
                        bindArgs(ps, args)
                        ps.execute()
                    }
                }
            }
        }

        override suspend fun update(sql: String, args: List<Any?>): Int {
            assertUpdateStatement(sql)
            return guarded {
                conn.prepareStatement(sql).use { ps ->
                    bindArgs(ps, args)
                    ps.executeUpdate()
                }
            }
        }

        override suspend fun query(sql: String, args: List<Any?>): List<SqlRow> = guarded {
            conn.prepareStatement(sql).use { ps ->
                bindArgs(ps, args)
                ps.executeQuery().use { rs ->
                    val meta = rs.metaData
                    val count = meta.columnCount
                    val rows = ArrayList<SqlRow>()
                    while (rs.next()) {
                        val row = LinkedHashMap<String, Any?>(count)
                        for (i in 1..count) {
                            row[meta.getColumnLabel(i)] = rs.getObject(i)
                        }
                        rows.add(row)
                    }
                    rows
                }
            }
        }
    }

    override suspend fun run(sql: String, args: List<Any?>) = executor.run(sql, args)

    override suspend fun update(sql: String, args: List<Any?>): Int = executor.update(sql, args)

    override suspend fun query(sql: String, args: List<Any?>): List<SqlRow> = executor.query(sql, args)

    override suspend fun <T> read(work: suspend (SqlQuery) -> T): T = transaction { tx -> work(tx) }

    override suspend fun <T> transaction(work: suspend (SqlExecutor) -> T): T {
        if (inTransaction) throw IllegalStateException("Nested transactions are not supported")
        inTransaction = true
        var begun = false
        try {
            execRaw("BEGIN IMMEDIATE")
            begun = true
            execRaw("PRAGMA defer_foreign_keys = ON")
            val result = work(executor)
            guarded { execRaw("COMMIT") }
            begun = false
            return result
        } catch (failure: Throwable) {
            if (begun) {
                try {
                    execRaw("ROLLBACK")
                } catch (rollbackError: Throwable) {
                    throw SqlRollbackError(failure, rollbackError)
                }
            }
            throw failure
        } finally {
            inTransaction = false
        }
    }

    override fun close() {
        conn.close()
    }

    private fun execRaw(sql: String) {
        conn.createStatement().use { st -> st.execute(sql) }
    }

    private fun bindArgs(ps: PreparedStatement, args: List<Any?>) {
        for (index in args.indices) {
            val paramIndex = index + 1
            when (val value = args[index]) {
                null -> ps.setNull(paramIndex, Types.NULL)
                is String -> ps.setString(paramIndex, value)
                is Int -> ps.setInt(paramIndex, value)
                is Long -> ps.setLong(paramIndex, value)
                is Double -> ps.setDouble(paramIndex, value)
                is Boolean -> ps.setInt(paramIndex, if (value) 1 else 0)
                else -> throw IllegalArgumentException("Unsupported SQL arg type: ${value::class.simpleName}")
            }
        }
    }

    private inline fun <T> guarded(block: () -> T): T = try {
        block()
    } catch (error: SQLException) {
        val msg = error.message.orEmpty()
        if ((error.errorCode and 0xFF) == 19 || msg.contains("SQLITE_CONSTRAINT", ignoreCase = true) ||
            msg.contains("constraint failed", ignoreCase = true)
        ) {
            throw SqlConstraintError(msg)
        }
        throw error
    }
}

class SequentialIds(private val prefix: String = "id") : IdGenerator {
    private var counter = 0
    override fun next(): String = "$prefix-${++counter}"
}

class FixedClock(
    var now: com.app.nianji.domain.LocalClock = com.app.nianji.domain.LocalClock(2026, 11, 8, 10),
    var epoch: Long = 1_762_568_400_000L,
) : Clock {
    override fun localNow(): com.app.nianji.domain.LocalClock = now
    override fun epochMs(): Long = epoch
}
