package com.app.nianji.application

typealias SqlRow = Map<String, Any?>

interface SqlQuery {
    suspend fun query(sql: String, args: List<Any?> = emptyList()): List<SqlRow>
}

interface SqlExecutor : SqlQuery {
    suspend fun run(sql: String, args: List<Any?> = emptyList())
    suspend fun update(sql: String, args: List<Any?> = emptyList()): Int
}

interface SqlDatabase : SqlExecutor {
    suspend fun <T> read(work: suspend (SqlQuery) -> T): T
    suspend fun <T> transaction(work: suspend (SqlExecutor) -> T): T
}
