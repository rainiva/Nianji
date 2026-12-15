package com.app.nianji.presentation

import com.app.nianji.application.BackupRollbackError
import com.app.nianji.domain.DAY_START_HOUR_MAX
import com.app.nianji.domain.MAX_CHAPTERS
import com.app.nianji.domain.MAX_DAILY_NOTE_LENGTH
import com.app.nianji.domain.MAX_DAILY_QUANTITY
import com.app.nianji.domain.RuleViolation

/** BACKUP 的通用错误只用于服务已确认回滚的失败；提交后失败必须使用专门错误码。 */
enum class ErrorContext {
    RECORD,
    NOTE,
    TASK,
    TASK_EDIT,
    SCRIPTURE,
    SETTINGS,
    LOAD,
    BACKUP,
}

private val BACKUP_MESSAGES: Map<String, String> = mapOf(
    "BACKUP_NOT_JSON" to "文件格式不对，原数据没有改动。请选择完整的念迹备份",
    "BACKUP_NOT_NIANJI" to "这个文件不是念迹备份，原数据没有改动。请重新选择",
    "BACKUP_TOO_NEW" to "这份备份由更新的念迹导出，原数据没有改动。请更新念迹后重试",
    "BACKUP_DAMAGED" to "备份校验不一致，文件可能已损坏，原数据没有改动。请选择其他备份",
    "BACKUP_INVALID" to "备份格式或设置无效，原数据没有改动。请选择其他备份",
    "BACKUP_INCONSISTENT" to "备份数据不一致，原数据没有改动。请选择其他备份",
    "BACKUP_SAVE_CURRENT_FAILED" to "未能另存当前数据，原数据没有改动。请重试",
    "BACKUP_ROLLBACK_FAILED" to "恢复中断，数据可能不完整；恢复前的数据已另存，可在设置里还原",
    "BACKUP_PROMOTE_FAILED" to "数据已恢复，恢复前备份尚未整理完成，请重新打开念迹后核对",
    "BACKUP_APPLY_SETTINGS_FAILED" to "数据已恢复，部分显示或操作设置暂未生效，请重新打开念迹",
    "BACKUP_EXPORT_FAILED" to "导出没有完成，这个文件可能不完整，请重新导出",
)

private val RECORD_MESSAGES: Map<String, String> = mapOf(
    "STALE_PREVIEW" to "这条记录刚在别处更新过，请重新查看影响",
    "ANCHOR_CONFLICT" to "这部经的顺序记录前后对不上，暂时不能修改",
    "REAFFIRMATION_REQUIRED" to "这次修改会改变之后的品目，请先查看影响",
    "STALE_RECORD" to "这条记录刚在别处更新过，原记录没有改动。请关闭面板重新打开核对",
    "FUTURE_DATE" to "不能记录未来的日期，原记录没有改动",
    "INVALID_DATE" to "日期无效，原记录没有改动",
    "BEFORE_ACTIVE" to "这一天早于日课的开始日期，原记录没有改动。之前的数量请记在“使用前累计”",
    "AFTER_ARCHIVED" to "这项日课在这一天已归档，原记录没有改动",
    "INVALID_QUANTITY" to "数量须是 1 到 ${grouped(MAX_DAILY_QUANTITY)} 之间的整数，原记录没有改动",
    "UNKNOWN_SUBTASK" to "这天的子任务设置已经变了，原记录没有改动。请关闭面板重新打开",
    "TASK_NOT_FOUND" to "这项日课已不存在，原记录没有改动。请回到今日页刷新",
)

private val NOTE_MESSAGES: Map<String, String> = mapOf(
    "NOTE_TOO_LONG" to "回向与备注最多 $MAX_DAILY_NOTE_LENGTH 字，原内容没有改动",
    "FUTURE_DATE" to "不能给未来的日期写回向与备注，原内容没有改动",
    "INVALID_DATE" to "日期无效，原内容没有改动",
)

private val TASK_MESSAGES: Map<String, String> = mapOf(
    "MISSING_SCRIPTURE" to "请选择经典",
    "INCOMPLETE_FIXED_CHAPTER" to "请选择经典与品",
    "BASELINE_PROGRESS_OUT_OF_RANGE" to "这一轮已读的须少于总段数",
    "SCRIPTURE_NOT_FOUND" to "这部经典已不存在，请重新选择",
    "CHAPTER_NOT_FOUND" to "这一品已不存在，请重新选择",
    "EMPTY_NAME" to "请填写名称",
    "EMPTY_UNIT" to "请填写单位",
    "INVALID_GOAL" to "每日目标须是不超过 ${grouped(MAX_DAILY_QUANTITY)} 的正整数；设了子任务时，各子项须有名称、目标是正整数，且合计等于每日目标",
    "INVALID_LONG_GOAL" to "长期目标须是正整数，或留空",
    "INVALID_BASELINE" to "使用前累计须是 0 或正整数",
    "FUTURE_DATE" to "开始日期不能晚于今天",
    "INVALID_DATE" to "开始日期无效",
    "INVALID_SCHEDULE" to "重复周期至少选择一天",
)

private val SCRIPTURE_MESSAGES: Map<String, String> = mapOf(
    "EMPTY_TITLE" to "请填写名称",
    "EMPTY_UNIT" to "请填写分段单位",
    "INVALID_CHAPTER_COUNT" to "段数须是 1 到 ${grouped(MAX_CHAPTERS)} 之间的整数",
    "EMPTY_CHAPTER_TITLE" to "段名不能为空",
    "SCRIPTURE_LOCKED" to "这部经已有日课或记录引用，分段单位与段数不能再改，只能改名称",
    "SCRIPTURE_REFERENCED" to "这部经典已被日课引用，不能删除",
    "SCRIPTURE_NOT_FOUND" to "这部经典已不存在，返回列表可看到最新内容",
)

private val SETTINGS_MESSAGES: Map<String, String> = mapOf(
    "INVALID_COLOR_MODE" to "外观选项无效，设置没有改动",
    "INVALID_DAY_START_HOUR" to "日界时间只能选 0 点到 $DAY_START_HOUR_MAX 点的整点",
)

private val TASK_EDIT_MESSAGES: Map<String, String> = mapOf(
    "HAS_RECORDS" to "这项日课已有记录，归档后才能删除，原记录没有改动",
    "RECORDS_INCOMPATIBLE" to "新目标生效那天已有的分项记录对不上新的子任务，原记录没有改动。请先改那天的记录，或换一个生效日",
    "AFTER_ARCHIVED" to "开始日期不能晚于归档日，原记录没有改动",
    "RECORDS_AFTER_ARCHIVE" to "归档日须晚于最后一条记录，原记录没有改动",
    "RECORDS_BEFORE_ACTIVE" to "开始日期不能晚于第一条记录，原记录没有改动",
    "TASK_LIST_CHANGED" to "日课列表刚在别处改过，已重新载入，原记录没有改动。请再调整一次",
    "PAST_PAUSE_START" to "暂停开始日期不能早于今天，日课没有改动",
    "INVALID_PAUSE_RANGE" to "恢复日期须晚于开始暂停日期，日课没有改动",
    "PAUSE_OVERLAP" to "暂停日期与已有暂停记录重叠，日课没有改动",
    "TASK_ARCHIVED" to "已归档日课只能修改名称，原记录没有改动",
)

private fun taskEditMessage(code: String): String? {
    TASK_EDIT_MESSAGES[code]?.let { return it }
    if (code == "STALE_PREVIEW" || code == "ANCHOR_CONFLICT" || code == "REAFFIRMATION_REQUIRED") {
        return RECORD_MESSAGES[code]
    }
    val field = TASK_MESSAGES[code] ?: return null
    return "${field}，原记录没有改动"
}

private val FALLBACKS: Map<ErrorContext, String> = mapOf(
    ErrorContext.RECORD to "没有保存成功，原记录没有改动",
    ErrorContext.NOTE to "没有保存成功，原内容没有改动",
    ErrorContext.TASK to "没有保存成功，日课没有建立。请重试",
    ErrorContext.TASK_EDIT to "没有保存成功，日课没有改动",
    ErrorContext.SCRIPTURE to "没有保存成功，经典没有改动。请重试",
    ErrorContext.SETTINGS to "没有保存成功，设置没有改动。请重试",
    ErrorContext.LOAD to "没有读取成功，记录没有改动。请重试",
    ErrorContext.BACKUP to "没有完成，原数据没有改动。请重试",
)

const val FEEDBACK_OPEN_FAILED: String = "没能打开浏览器，请稍后再试"
const val VERSION_READ_FAILED: String = "没能读出版本号，可以返回后重新进入"
const val LICENSE_READ_FAILED: String = "没能读出许可全文，请重试"
const val CLIPBOARD_COPY_FAILED: String = "没能复制到剪贴板，请稍后再试"

fun errorMessage(error: Throwable, context: ErrorContext): String {
    val fallback = FALLBACKS.getValue(context)
    if (context == ErrorContext.BACKUP && error is BackupRollbackError && !error.recoverySaved) {
        return "恢复中断，数据可能不完整；恢复前的数据也未能另存，请保留已有备份并核对数据"
    }
    if (error !is RuleViolation || context == ErrorContext.LOAD) return fallback
    return when (context) {
        ErrorContext.BACKUP -> BACKUP_MESSAGES[error.code] ?: fallback
        ErrorContext.TASK_EDIT -> taskEditMessage(error.code) ?: fallback
        ErrorContext.SETTINGS -> SETTINGS_MESSAGES[error.code] ?: fallback
        ErrorContext.NOTE -> NOTE_MESSAGES[error.code] ?: fallback
        ErrorContext.RECORD -> RECORD_MESSAGES[error.code] ?: fallback
        ErrorContext.SCRIPTURE -> SCRIPTURE_MESSAGES[error.code] ?: fallback
        ErrorContext.TASK -> TASK_MESSAGES[error.code] ?: fallback
        ErrorContext.LOAD -> fallback
    }
}

/** 自动恢复没有文件选择流程；只复用内容原因，由调用方交代数据状态。 */
fun backupContentReason(error: Throwable): String =
    errorMessage(error, ErrorContext.BACKUP).split("，原数据没有改动")[0]

/** “按目标记录”后撤销没成：记录期间在别处改过时说明没有撤销；其余同记录失败的提示。 */
fun quickUndoFailure(error: Throwable): String {
    if (error is RuleViolation && error.code == "STALE_RECORD") {
        return "这条记录刚在别处改过，没有撤销，今日页已刷新"
    }
    return errorMessage(error, ErrorContext.RECORD)
}

/** 规则拒绝通常须先改输入；编辑上下文未识别的错误与读写失败一样允许重试。 */
fun retryable(error: Throwable, context: ErrorContext = ErrorContext.RECORD): Boolean {
    if (error !is RuleViolation) return true
    return context == ErrorContext.TASK_EDIT && taskEditMessage(error.code) == null
}
