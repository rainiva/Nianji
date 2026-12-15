package com.app.nianji.application

import com.app.nianji.domain.SCHEMA_MIGRATIONS
import com.app.nianji.domain.SCHEMA_STATEMENTS
import com.app.nianji.domain.SCHEMA_VERSION

const val DATABASE_NAME: String = "nianji.db"
const val UITEST_DATABASE_PARAM: String = "nianji.uitestDatabase"
private val UITEST_DATABASE_PATTERN = Regex("^nianji-uitest[a-z0-9-]*\\.db$")
private val DIGITS_ONLY = Regex("^\\d+$")

fun databaseNameFor(requested: Any?, allowTestDatabase: Boolean): String {
    if (!allowTestDatabase) return DATABASE_NAME
    return if (requested is String && UITEST_DATABASE_PATTERN.matches(requested)) requested else DATABASE_NAME
}

fun participatesInSystemBackup(databaseName: String): Boolean = databaseName == DATABASE_NAME

class DatabaseSetupError(
    val code: String,
    override val message: String,
) : RuntimeException(message)

private suspend fun storedSchemaVersion(db: SqlDatabase): Int? {
    val tables = db.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'app_meta'")
    if (tables.isEmpty()) return null
    val rows = db.query("SELECT value FROM app_meta WHERE key = 'schema_version'")
    if (rows.isEmpty()) throw DatabaseSetupError("SCHEMA_VERSION_MISSING", "app_meta has no schema_version")
    val raw = rows[0].strOrNull("value") ?: "null"
    if (!DIGITS_ONLY.matches(raw)) throw DatabaseSetupError("SCHEMA_VERSION_INVALID", "Invalid schema_version: $raw")
    return raw.toIntOrNull()
        ?: throw DatabaseSetupError("SCHEMA_VERSION_INVALID", "Invalid schema_version: $raw")
}

private suspend fun assertForeignKeysEnforced(db: SqlDatabase) {
    try {
        db.run(
            "INSERT INTO task_goal_version(id, task_id, effective_from, daily_target, subtask_plan_json, created_at_ms) " +
                "VALUES ('__fk_probe__', '__missing__', '2000-01-01', NULL, '[]', 0)",
        )
    } catch (_: SqlConstraintError) {
        return
    }
    db.run("DELETE FROM task_goal_version WHERE id = '__fk_probe__'")
    throw DatabaseSetupError("FOREIGN_KEYS_OFF", "Foreign keys are not enforced")
}

private suspend fun migrate(db: SqlDatabase, from: Int) {
    for (version in from until SCHEMA_VERSION) {
        val statements = SCHEMA_MIGRATIONS[version]
            ?: throw DatabaseSetupError("NO_MIGRATION", "No migration from schema $version to $SCHEMA_VERSION")
        db.transaction { tx ->
            for (statement in statements) tx.run(statement)
            tx.run("UPDATE app_meta SET value = ? WHERE key = 'schema_version'", listOf((version + 1).toString()))
        }
    }
}

suspend fun prepareDatabase(db: SqlDatabase, ids: IdGenerator) {
    db.run("PRAGMA foreign_keys = ON")

    val version = storedSchemaVersion(db)
    when {
        version == null -> db.transaction { tx ->
            for (statement in SCHEMA_STATEMENTS) tx.run(statement)
        }
        version > SCHEMA_VERSION -> throw DatabaseSetupError(
            "SCHEMA_TOO_NEW",
            "Stored schema $version is newer than $SCHEMA_VERSION",
        )
        version < SCHEMA_VERSION -> migrate(db, version)
    }

    assertForeignKeysEnforced(db)

    db.transaction { tx ->
        val existing = tx.query("SELECT value FROM app_meta WHERE key = 'dataset_id'")
        if (existing.isEmpty()) {
            tx.run("INSERT INTO app_meta(key, value) VALUES('dataset_id', ?)", listOf(ids.next()))
        }
    }
}
