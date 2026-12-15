package com.app.nianji.application

import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.util.concurrent.CopyOnWriteArrayList

/**
 * 单并发串行事务队列：同一时刻只允许一个数据库调用或事务运行；仅在真实写操作提交成功后通知订阅者。
 * 事务回调内必须通过参数 tx 读写，不得再经本实例重入调用。
 */
class SerialDatabase(
    private val inner: SqlDatabase,
) : SqlDatabase {
    private val mutex = Mutex()
    private val listeners = CopyOnWriteArrayList<() -> Unit>()

    fun addWriteListener(listener: () -> Unit) {
        listeners.add(listener)
    }

    override suspend fun run(sql: String, args: List<Any?>) {
        mutex.withLock {
            inner.run(sql, args)
            writeCompleted()
        }
    }

    override suspend fun update(sql: String, args: List<Any?>): Int = mutex.withLock {
        val count = inner.update(sql, args)
        writeCompleted()
        count
    }

    override suspend fun query(sql: String, args: List<Any?>): List<SqlRow> = mutex.withLock {
        inner.query(sql, args)
    }

    override suspend fun <T> read(work: suspend (SqlQuery) -> T): T = mutex.withLock {
        inner.read(work)
    }

    override suspend fun <T> transaction(work: suspend (SqlExecutor) -> T): T = mutex.withLock {
        var written = false
        val result = inner.transaction { tx ->
            val observed = object : SqlExecutor {
                override suspend fun run(sql: String, args: List<Any?>) {
                    tx.run(sql, args)
                    written = true
                }

                override suspend fun update(sql: String, args: List<Any?>): Int {
                    val count = tx.update(sql, args)
                    written = true
                    return count
                }

                override suspend fun query(sql: String, args: List<Any?>): List<SqlRow> =
                    tx.query(sql, args)
            }
            work(observed)
        }
        if (written) writeCompleted()
        result
    }

    private fun writeCompleted() {
        for (listener in listeners) listener()
    }
}
