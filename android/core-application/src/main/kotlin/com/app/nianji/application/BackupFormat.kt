package com.app.nianji.application

const val BACKUP_FORMAT: String = "nianji-backup"
const val BACKUP_FORMAT_VERSION: Int = 3
const val OLDEST_READABLE_VERSION: Int = 1

val ADDED_IN_VERSION_2: List<String> = listOf("longGoalHistory")
val ADDED_IN_VERSION_3: List<String> = listOf("scheduleVersions", "pauses", "dailyNotes")

data class BackupColumn(
    val name: String,
    val type: String,
    val nullable: Boolean,
    val pk: Int,
)

data class BackupTable(
    val key: String,
    val table: String,
    val columns: List<BackupColumn>,
)

private fun backupTable(key: String, name: String, fields: String): BackupTable {
    val columns = fields.split(' ').map { field ->
        val parts = field.split(':')
        BackupColumn(
            name = parts[0],
            type = if (parts[1] == "i") "INTEGER" else "TEXT",
            nullable = parts[2] == "?" || parts[2] == "p",
            pk = if (parts[2] == "p") 1 else parts.getOrNull(3)?.toInt() ?: 0,
        )
    }
    return BackupTable(key = key, table = name, columns = columns)
}

val BACKUP_TABLES: List<BackupTable> = listOf(
    backupTable("scriptures", "scripture", "id:t:p title:t:! segment_unit:t:! chapter_count:i:! structure_version:i:! archived:i:! created_at_ms:i:!"),
    backupTable("chapters", "scripture_chapter", "id:t:p scripture_id:t:! ordinal:i:! title:t:!"),
    backupTable(
        "tasks",
        "task",
        "id:t:p kind:t:! name:t:! unit:t:? scripture_id:t:? fixed_chapter_id:t:? active_from:t:! archived_from:t:? baseline_quantity:i:! baseline_books:i:! baseline_progress:i:! long_goal:i:? record_revision:i:! sort_order:i:! created_at_ms:i:! updated_at_ms:i:!",
    ),
    backupTable("goalVersions", "task_goal_version", "id:t:p task_id:t:! effective_from:t:! daily_target:i:? subtask_plan_json:t:! created_at_ms:i:!"),
    backupTable("longGoalHistory", "task_long_goal_history", "id:t:p task_id:t:! long_goal:i:! replaced_on:t:! created_at_ms:i:!"),
    backupTable("scheduleVersions", "task_schedule_version", "id:t:p task_id:t:! effective_from:t:! schedule_json:t:! created_at_ms:i:!"),
    backupTable("pauses", "task_pause", "id:t:p task_id:t:! start_date:t:! resume_date:t:? created_at_ms:i:! updated_at_ms:i:!"),
    backupTable("dailyNotes", "daily_note", "local_date:t:p content:t:! created_at_ms:i:! updated_at_ms:i:!"),
    backupTable(
        "dailyRecords",
        "daily_record",
        "id:t:p task_id:t:! local_date:t:! mode:t:! actual_quantity:i:? seq_confirmed_start_ordinal:i:? row_revision:i:! note:t:? created_at_ms:i:! updated_at_ms:i:!",
    ),
    backupTable("subtaskDetails", "daily_subtask_detail", "record_id:t:!:1 subtask_key:t:!:2 title_snapshot:t:! actual_quantity:i:!"),
    backupTable("freeDays", "free_chapter_day", "id:t:p scripture_id:t:! local_date:t:! note:t:? row_revision:i:! created_at_ms:i:! updated_at_ms:i:!"),
    backupTable("freeItems", "free_chapter_item", "free_day_id:t:!:1 scripture_id:t:! chapter_id:t:!:2 repeat_count:i:!"),
)

data class BackupPayload(
    val scriptures: List<SqlRow>,
    val chapters: List<SqlRow>,
    val tasks: List<SqlRow>,
    val goalVersions: List<SqlRow>,
    val longGoalHistory: List<SqlRow>,
    val scheduleVersions: List<SqlRow>,
    val pauses: List<SqlRow>,
    val dailyNotes: List<SqlRow>,
    val dailyRecords: List<SqlRow>,
    val subtaskDetails: List<SqlRow>,
    val freeDays: List<SqlRow>,
    val freeItems: List<SqlRow>,
    val settings: Map<String, String>,
) {
    fun rowsFor(key: String): List<SqlRow> = when (key) {
        "scriptures" -> scriptures
        "chapters" -> chapters
        "tasks" -> tasks
        "goalVersions" -> goalVersions
        "longGoalHistory" -> longGoalHistory
        "scheduleVersions" -> scheduleVersions
        "pauses" -> pauses
        "dailyNotes" -> dailyNotes
        "dailyRecords" -> dailyRecords
        "subtaskDetails" -> subtaskDetails
        "freeDays" -> freeDays
        "freeItems" -> freeItems
        else -> throw IllegalArgumentException("Unknown backup table key: $key")
    }

    fun toMap(): Map<String, Any?> = linkedMapOf(
        "scriptures" to scriptures,
        "chapters" to chapters,
        "tasks" to tasks,
        "goalVersions" to goalVersions,
        "longGoalHistory" to longGoalHistory,
        "scheduleVersions" to scheduleVersions,
        "pauses" to pauses,
        "dailyNotes" to dailyNotes,
        "dailyRecords" to dailyRecords,
        "subtaskDetails" to subtaskDetails,
        "freeDays" to freeDays,
        "freeItems" to freeItems,
        "settings" to settings,
    )
}

data class BackupDocument(
    val format: String,
    val backupFormatVersion: Int,
    val schemaVersion: Int,
    val datasetId: String,
    val exportedAt: String,
    val payloadHashSha256: String,
    val payload: BackupPayload,
) {
    fun toMap(): Map<String, Any?> = linkedMapOf(
        "format" to format,
        "backupFormatVersion" to backupFormatVersion,
        "schemaVersion" to schemaVersion,
        "datasetId" to datasetId,
        "exportedAt" to exportedAt,
        "payloadHashSha256" to payloadHashSha256,
        "payload" to payload.toMap(),
    )
}

data class BackupSummary(
    val exportedAt: String,
    val taskCount: Int,
    val recordCount: Int,
    val scriptureCount: Int,
)

fun canonicalJson(value: Any?): String = CoreJson.stringifyCanonical(value)
