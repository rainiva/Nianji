package com.app.nianji.application

typealias SqlRow = Map<String, Any?>

interface SqlQuery {
    suspend fun query(sql: String, args: List<Any?> = emptyList()): List<SqlRow>
}

interface SqlExecutor : SqlQuery {
    suspend fun run(sql: String, args: List<Any?> = emptyList())
    suspend fun update(sql: String, args: List<Any?> = emptyList()): Int
}

interface SqlReadDatabase : SqlQuery {
    suspend fun <T> read(work: suspend (SqlQuery) -> T): T
}

interface SqlDatabase : SqlExecutor, SqlReadDatabase {
    suspend fun <T> transaction(work: suspend (SqlExecutor) -> T): T
}

private val UPDATE_STATEMENT_REGEX = Regex("^\\s*(?:UPDATE|DELETE)\\b", RegexOption.IGNORE_CASE)

fun assertUpdateStatement(sql: String) {
    require(UPDATE_STATEMENT_REGEX.containsMatchIn(sql)) {
        "update() accepts only UPDATE or DELETE statements"
    }
}

class SqlConstraintError(message: String) : RuntimeException(message)

class SqlRollbackError(
    val failure: Throwable,
    val rollbackFailure: Throwable,
) : RuntimeException("Rollback failed (${rollbackFailure.message}) after: ${failure.message}", failure)

internal fun SqlRow.str(column: String): String =
    requireNotNull(this[column]) { "Column $column is null" }.toString()

internal fun SqlRow.strOrNull(column: String): String? =
    this[column]?.toString()

internal fun SqlRow.int(column: String): Int {
    val raw = requireNotNull(this[column]) { "Column $column is null" }
    require(raw is Number) { "Column $column is not a number: $raw" }
    val value = raw.toLong()
    require(value in Int.MIN_VALUE.toLong()..Int.MAX_VALUE.toLong()) { "Column $column out of Int range: $value" }
    return value.toInt()
}

internal fun SqlRow.intOrNull(column: String): Int? {
    val raw = this[column] ?: return null
    require(raw is Number) { "Column $column is not a number: $raw" }
    val value = raw.toLong()
    require(value in Int.MIN_VALUE.toLong()..Int.MAX_VALUE.toLong()) { "Column $column out of Int range: $value" }
    return value.toInt()
}

internal fun SqlRow.long(column: String): Long {
    val raw = requireNotNull(this[column]) { "Column $column is null" }
    require(raw is Number) { "Column $column is not a number: $raw" }
    return raw.toLong()
}

internal fun SqlRow.longOrNull(column: String): Long? {
    val raw = this[column] ?: return null
    require(raw is Number) { "Column $column is not a number: $raw" }
    return raw.toLong()
}
