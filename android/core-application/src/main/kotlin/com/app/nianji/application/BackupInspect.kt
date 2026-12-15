package com.app.nianji.application

import com.app.nianji.domain.RuleViolation
import com.app.nianji.domain.SCHEMA_VERSION
import com.app.nianji.domain.isValidLocalDate
import com.app.nianji.domain.trimEcma

private const val MAX_SAFE_INTEGER: Long = 9_007_199_254_740_991L
private val BACKUP_TIME_REGEX =
    Regex("^\\d{4}-\\d{2}-\\d{2}T(?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:Z|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$")
private val SHA256_HEX_REGEX = Regex("^[a-f0-9]{64}$")

private fun invalid(reason: String): Nothing = throw RuleViolation("BACKUP_INVALID", reason)

private fun objectOf(value: Any?, label: String): Map<String, Any?> {
    if (value !is Map<*, *>) invalid("$label 必须是对象")
    val result = LinkedHashMap<String, Any?>(value.size)
    for ((k, v) in value) {
        if (k !is String) invalid("$label 键必须是字符串")
        result[k] = v
    }
    return result
}

private fun safeLongOrNull(value: Any?): Long? = when (value) {
    is Long -> if (value in -MAX_SAFE_INTEGER..MAX_SAFE_INTEGER) value else null
    is Int -> value.toLong()
    else -> null
}

fun isBackupTime(value: Any?): Boolean {
    if (value !is String) return false
    if (!BACKUP_TIME_REGEX.matches(value)) return false
    return isValidLocalDate(value.substring(0, 10))
}

private fun checkRows(value: Any?, spec: BackupTable): List<SqlRow> {
    if (value !is List<*>) invalid("缺少 ${spec.key} 数组")
    val identities = HashSet<String>(value.size)
    val positions = HashSet<Long>(value.size)
    val primary = spec.columns.filter { it.pk > 0 }.sortedBy { it.pk }
    val rows = ArrayList<SqlRow>(value.size)
    for (item in value) {
        val row = objectOf(item, spec.key)
        for (column in spec.columns) {
            if (!row.containsKey(column.name)) invalid("${spec.key}.${column.name} 类型不正确")
            val field = row[column.name]
            if (field == null && column.nullable && column.pk == 0) continue
            val validType = if (column.type == "TEXT") field is String else safeLongOrNull(field) != null
            if (!validType) invalid("${spec.key}.${column.name} 类型不正确")
            if (column.pk > 0 && (field !is String || field.isEmpty())) invalid("${spec.key} 主键为空")
        }
        val identity = canonicalJson(primary.map { row[it.name] })
        if (!identities.add(identity)) invalid("${spec.key} 主键重复")
        if (spec.key == "scriptures") {
            val position = safeLongOrNull(row["list_position"])
            if (position == null || position < 1L || !positions.add(position)) invalid("经典列表顺序不正确")
        }
        rows.add(row)
    }
    if (spec.key == "scriptures") {
        for (i in 1L..positions.size.toLong()) {
            if (!positions.contains(i)) invalid("经典列表顺序不连续")
        }
    }
    return rows
}

suspend fun parseBackup(text: String, digest: Digest): BackupDocument {
    val parsed = try {
        CoreJson.parse(text)
    } catch (_: JsonDepthException) {
        invalid("备份内容嵌套过深")
    } catch (_: JsonFormatException) {
        throw RuleViolation("BACKUP_NOT_JSON", "文件不是有效的 JSON")
    }
    val doc = objectOf(parsed, "备份")
    if (doc["format"] != BACKUP_FORMAT) throw RuleViolation("BACKUP_NOT_NIANJI", "文件不是念迹备份")

    val formatVer = readVersionField(doc, "backupFormatVersion", BACKUP_FORMAT_VERSION)
    val schemaVer = readVersionField(doc, "schemaVersion", SCHEMA_VERSION)
    if (formatVer != schemaVer) invalid("格式版本与结构版本不一致")

    val absentKeys = HashSet<String>()
    if (schemaVer < 2) absentKeys.addAll(ADDED_IN_VERSION_2)
    if (schemaVer < 3) absentKeys.addAll(ADDED_IN_VERSION_3)

    val datasetId = doc["datasetId"] as? String
    if (datasetId == null || datasetId.trimEcma().isEmpty()) invalid("缺少数据集身份")
    val exportedAt = doc["exportedAt"]
    if (!isBackupTime(exportedAt)) invalid("备份时间不正确")
    val rawPayload = objectOf(doc["payload"], "payload")
    val declaredHash = doc["payloadHashSha256"] as? String
    if (declaredHash == null || !SHA256_HEX_REGEX.matches(declaredHash)) invalid("缺少有效摘要")

    val canonicalPayload = try {
        canonicalJson(rawPayload)
    } catch (_: JsonDepthException) {
        invalid("备份内容嵌套过深")
    }
    if (digest.sha256Hex(canonicalPayload) != declaredHash) {
        throw RuleViolation("BACKUP_DAMAGED", "备份内容与摘要不符")
    }

    val tableRows = HashMap<String, List<SqlRow>>(BACKUP_TABLES.size)
    for (spec in BACKUP_TABLES) {
        if (absentKeys.contains(spec.key)) {
            if (rawPayload.containsKey(spec.key)) invalid("版本 $schemaVer 的备份不应有 ${spec.key}")
            tableRows[spec.key] = emptyList()
            continue
        }
        tableRows[spec.key] = checkRows(rawPayload[spec.key], spec)
    }

    val rawSettings = objectOf(rawPayload["settings"], "settings")
    try {
        parseSettings(rawSettings)
    } catch (error: RuntimeException) {
        invalid("设置不正确：${error.message.orEmpty()}")
    }
    val settings = LinkedHashMap<String, String>(rawSettings.size)
    for ((k, v) in rawSettings) settings[k] = v as String

    val payload = BackupPayload(
        scriptures = tableRows.getValue("scriptures"),
        chapters = tableRows.getValue("chapters"),
        tasks = tableRows.getValue("tasks"),
        goalVersions = tableRows.getValue("goalVersions"),
        longGoalHistory = tableRows.getValue("longGoalHistory"),
        scheduleVersions = tableRows.getValue("scheduleVersions"),
        pauses = tableRows.getValue("pauses"),
        dailyNotes = tableRows.getValue("dailyNotes"),
        dailyRecords = tableRows.getValue("dailyRecords"),
        subtaskDetails = tableRows.getValue("subtaskDetails"),
        freeDays = tableRows.getValue("freeDays"),
        freeItems = tableRows.getValue("freeItems"),
        settings = settings,
    )
    return BackupDocument(
        format = BACKUP_FORMAT,
        backupFormatVersion = formatVer,
        schemaVersion = schemaVer,
        datasetId = datasetId,
        exportedAt = exportedAt as String,
        payloadHashSha256 = declaredHash,
        payload = payload,
    )
}

private fun readVersionField(doc: Map<String, Any?>, key: String, supported: Int): Int {
    val raw = safeLongOrNull(doc[key]) ?: invalid("$key 类型不正确")
    if (raw > supported.toLong()) throw RuleViolation("BACKUP_TOO_NEW", "这份备份由更新的念迹导出")
    if (raw < OLDEST_READABLE_VERSION.toLong()) invalid("$key 不受支持")
    return raw.toInt()
}

fun backupSummary(backup: BackupDocument): BackupSummary = BackupSummary(
    exportedAt = backup.exportedAt,
    taskCount = backup.payload.tasks.size,
    recordCount = backup.payload.dailyRecords.size + backup.payload.freeDays.size,
    scriptureCount = backup.payload.scriptures.size,
)
