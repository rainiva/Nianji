package com.app.nianji.presentation

import com.app.nianji.application.BackupSummary
import com.app.nianji.application.SystemRestoreNoticeKind
import com.app.nianji.domain.LocalDate
import com.app.nianji.domain.RuleViolation
import com.app.nianji.domain.daysBetween
import com.app.nianji.domain.isValidLocalDate

private val ISO_TIMESTAMP_RE = Regex(
    "^([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2}):([0-9]{2})(?:\\.[0-9]+)?(Z|[+-][0-9]{2}:[0-9]{2})$",
)

private data class WallDateTime(
    val year: Int,
    val month: Int,
    val day: Int,
    val hour: Int,
    val minute: Int,
)

private fun floorDiv(a: Long, b: Long): Long {
    var q = a / b
    val r = a % b
    if (r != 0L && (a xor b) < 0L) q -= 1L
    return q
}

private fun floorMod(a: Long, b: Long): Long {
    val r = a % b
    return if (r < 0L) r + b else r
}

private fun civilFromEpochDays(days: Long): Triple<Int, Int, Int> {
    val z = days + 719_468L
    val era = floorDiv(z, 146_097L)
    val doe = z - era * 146_097L
    val yoe = (doe - doe / 1460L + doe / 36_524L - doe / 146_096L) / 365L
    val y = yoe + era * 400L
    val doy = doe - (365L * yoe + yoe / 4L - yoe / 100L)
    val mp = (5L * doy + 2L) / 153L
    val d = (doy - (153L * mp + 2L) / 5L + 1L).toInt()
    val m = (mp + if (mp < 10L) 3L else -9L).toInt()
    val year = (y + if (m <= 2) 1L else 0L).toInt()
    return Triple(year, m, d)
}

private fun parseWallDateTime(iso: String, targetOffsetMinutes: Int): WallDateTime {
    require(targetOffsetMinutes in -1439..1439) { "Invalid timezone offset minutes: $targetOffsetMinutes" }
    val match = requireNotNull(ISO_TIMESTAMP_RE.matchEntire(iso)) { "Invalid backup timestamp: $iso" }
    val year = match.groupValues[1].toInt()
    val month = match.groupValues[2].toInt()
    val day = match.groupValues[3].toInt()
    val hour = match.groupValues[4].toInt()
    val minute = match.groupValues[5].toInt()
    val second = match.groupValues[6].toInt()
    val dateStr = localDate(year, month, day)
    require(isValidLocalDate(dateStr)) { "Invalid backup date: $iso" }
    require(hour in 0..23 && minute in 0..59 && second in 0..59) { "Invalid backup time: $iso" }
    val tz = match.groupValues[7]
    val srcOffsetMinutes = if (tz == "Z") {
        0
    } else {
        val tzHour = tz.substring(1, 3).toInt()
        val tzMinute = tz.substring(4, 6).toInt()
        require(tzHour in 0..23 && tzMinute in 0..59) { "Invalid backup timezone: $iso" }
        val sign = if (tz[0] == '-') -1 else 1
        sign * (tzHour * 60 + tzMinute)
    }
    val epochDays = daysBetween("1970-01-01", dateStr)
    val utcSeconds = epochDays * 86_400L + hour * 3600L + minute * 60L + second - srcOffsetMinutes * 60L
    val shiftedSeconds = utcSeconds + targetOffsetMinutes.toLong() * 60L
    val shiftedDays = floorDiv(shiftedSeconds, 86_400L)
    val secOfDay = floorMod(shiftedSeconds, 86_400L)
    val (ny, nm, nd) = civilFromEpochDays(shiftedDays)
    require(ny in 1..9999) { "Shifted backup year out of range: $ny" }
    return WallDateTime(
        year = ny,
        month = nm,
        day = nd,
        hour = (secOfDay / 3600L).toInt(),
        minute = ((secOfDay % 3600L) / 60L).toInt(),
    )
}

private fun formatMonthDay(dt: WallDateTime): String = "${dt.month}月${dt.day}日"

private fun formatTime(dt: WallDateTime): String =
    "${dt.hour.toString().padStart(2, '0')}:${dt.minute.toString().padStart(2, '0')}"

fun backupFileName(date: LocalDate): String = "念迹备份-$date.json"

/** 自动恢复与手动恢复共用错误文案，避免对回滚不确定状态作成功承诺。 */
fun systemRestoreNoticeText(kind: SystemRestoreNoticeKind, error: Throwable?): String {
    if (kind == SystemRestoreNoticeKind.ROLLBACK) {
        return errorMessage(requireNotNull(error), ErrorContext.BACKUP)
    }
    if (kind == SystemRestoreNoticeKind.CONTENT) {
        return "系统备份中的念迹数据没能恢复：${backupContentReason(requireNotNull(error))}。原数据没有改动。"
    }
    return if (error == null) {
        "已从系统备份恢复念迹数据。恢复前的数据已另存，可在设置里还原。"
    } else {
        "已从系统备份恢复念迹数据，但恢复前的备份尚未整理完成，请重新打开念迹后核对。"
    }
}

/** 手动恢复的结果提示：整理暂存与套用设置可能同时失败，合成一句，不重复“数据已恢复”。 */
fun restoreResultNote(promoteFailed: Boolean, applyFailed: Boolean, revert: Boolean = false): String {
    if (promoteFailed && applyFailed) {
        return "数据已恢复，但恢复前的备份尚未整理完成，部分显示或操作设置也暂未生效，请重新打开念迹后核对"
    }
    if (promoteFailed) return errorMessage(RuleViolation("BACKUP_PROMOTE_FAILED", ""), ErrorContext.BACKUP)
    if (applyFailed) return errorMessage(RuleViolation("BACKUP_APPLY_SETTINGS_FAILED", ""), ErrorContext.BACKUP)
    return if (revert) "已还原" else "已恢复"
}

/** 导出完成提示：只在刚导出成功回到设置页时出现，将结果反馈与未加密保管提醒合二为一。 */
const val EXPORT_DONE_NOTE: String = "已导出。文件含修习记录且未加密，请妥善保管"

/** 设置页数据组的结果提示：只有这三句是完成，其余都要用醒目色提示核对。 */
fun backupNoteIsError(note: String): Boolean =
    note != EXPORT_DONE_NOTE && note != "已恢复" && note != "已还原"

/** 还原到恢复前与从备份恢复共用确认页，按钮按场景用“还原”或“恢复”。 */
fun restoreButtonLabel(revert: Boolean, busy: Boolean): String = when {
    revert && busy -> "正在还原…"
    revert -> "还原"
    busy -> "正在恢复…"
    else -> "恢复"
}

fun lastExportLine(iso: String?, today: LocalDate, offsetMinutes: Int): String {
    if (iso == null) return "还没有导出过"
    val dt = parseWallDateTime(iso, offsetMinutes)
    val prefix = if (dt.year == today.substring(0, 4).toInt()) "" else "${dt.year}年"
    return "上次导出：$prefix${formatMonthDay(dt)}"
}

fun restoreSummary(summary: BackupSummary, offsetMinutes: Int): List<String> {
    val dt = parseWallDateTime(summary.exportedAt, offsetMinutes)
    return listOf(
        "备份日期：${dt.year}年${formatMonthDay(dt)} ${formatTime(dt)}",
        "日课 ${grouped(summary.taskCount)} 项，记录 ${grouped(summary.recordCount)} 条",
        "恢复会替换本机全部念迹数据；恢复前会自动另存当前数据，之后可以还原",
    )
}

fun beforeRestoreLine(iso: String, offsetMinutes: Int): String {
    val dt = parseWallDateTime(iso, offsetMinutes)
    return "回到 ${formatMonthDay(dt)} ${formatTime(dt)} 恢复前的数据"
}
