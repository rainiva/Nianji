/**
 * 错误对应的提示：写明问题、原记录是否受影响和下一步（产品“状态与无障碍”）。
 * 收录数量、经典、顺序通读与设置界面能触发的错误码；其余错误一律给出不会误导的通用提示。
 * 记录面板的通用失败旁边有“重试”按钮（设计稿 sheet-error），所以 RECORD 的通用提示不再写“请重试”。
 */
import { RuleViolation } from '../domain/DailyRecord';
import { BackupRollbackError } from '../application/BackupService';
import { MAX_DAILY_NOTE_LENGTH } from '../domain/DailyNote';
import { DAY_START_HOUR_MAX } from '../domain/LocalDate';
import { MAX_CHAPTERS, MAX_DAILY_QUANTITY } from '../domain/Sequential';
import { grouped } from './Format';

/** BACKUP 的通用错误只用于服务已确认回滚的失败；提交后失败必须使用专门错误码。 */
export type ErrorContext = 'RECORD' | 'NOTE' | 'TASK' | 'TASK_EDIT' | 'SCRIPTURE' | 'SETTINGS' | 'LOAD' | 'BACKUP';

const BACKUP_MESSAGES: Map<string, string> = new Map<string, string>([
  ['BACKUP_NOT_JSON', '文件格式不对，原数据没有改动。请选择完整的念迹备份'],
  ['BACKUP_NOT_NIANJI', '这个文件不是念迹备份，原数据没有改动。请重新选择'],
  ['BACKUP_TOO_NEW', '这份备份由更新的念迹导出，原数据没有改动。请更新念迹后重试'],
  ['BACKUP_DAMAGED', '备份校验不一致，文件可能已损坏，原数据没有改动。请选择其他备份'],
  ['BACKUP_INVALID', '备份格式或设置无效，原数据没有改动。请选择其他备份'],
  ['BACKUP_INCONSISTENT', '备份数据不一致，原数据没有改动。请选择其他备份'],
  ['BACKUP_SAVE_CURRENT_FAILED', '未能另存当前数据，原数据没有改动。请重试'],
  ['BACKUP_ROLLBACK_FAILED', '恢复中断，数据可能不完整；恢复前的数据已另存，可在设置里还原'],
  ['BACKUP_PROMOTE_FAILED', '数据已恢复，恢复前备份尚未整理完成，请重新打开念迹后核对'],
  ['BACKUP_APPLY_SETTINGS_FAILED', '数据已恢复，部分显示或操作设置暂未生效，请重新打开念迹'],
  ['BACKUP_EXPORT_FAILED', '导出没有完成，这个文件可能不完整，请重新导出'],
]);

const RECORD_MESSAGES: Map<string, string> = new Map<string, string>([
  ['STALE_PREVIEW', '这条记录刚在别处更新过，请重新查看影响'],
  ['ANCHOR_CONFLICT', '这部经的顺序记录前后对不上，暂时不能修改'],
  ['REAFFIRMATION_REQUIRED', '这次修改会改变之后的品目，请先查看影响'],
  ['STALE_RECORD', '这条记录刚在别处更新过，原记录没有改动。请关闭面板重新打开核对'],
  ['FUTURE_DATE', '不能记录未来的日期，原记录没有改动'],
  ['INVALID_DATE', '日期无效，原记录没有改动'],
  ['BEFORE_ACTIVE', '这一天早于日课的开始日期，原记录没有改动。之前的数量请记在“使用前累计”'],
  ['AFTER_ARCHIVED', '这项日课在这一天已归档，原记录没有改动'],
  ['INVALID_QUANTITY', `数量须是 1 到 ${grouped(MAX_DAILY_QUANTITY)} 之间的整数，原记录没有改动`],
  ['UNKNOWN_SUBTASK', '这天的子任务设置已经变了，原记录没有改动。请关闭面板重新打开'],
  ['TASK_NOT_FOUND', '这项日课已不存在，原记录没有改动。请回到今日页刷新'],
]);

const NOTE_MESSAGES: Map<string, string> = new Map<string, string>([
  ['NOTE_TOO_LONG', `回向与备注最多 ${MAX_DAILY_NOTE_LENGTH} 字，原内容没有改动`],
  ['FUTURE_DATE', '不能给未来的日期写回向与备注，原内容没有改动'],
  ['INVALID_DATE', '日期无效，原内容没有改动'],
]);

const TASK_MESSAGES: Map<string, string> = new Map<string, string>([
  ['MISSING_SCRIPTURE', '请选择经典'],
  ['INCOMPLETE_FIXED_CHAPTER', '请选择经典与品'],
  ['BASELINE_PROGRESS_OUT_OF_RANGE', '这一轮已读的须少于总段数'],
  ['SCRIPTURE_NOT_FOUND', '这部经典已不存在，请重新选择'],
  ['CHAPTER_NOT_FOUND', '这一品已不存在，请重新选择'],
  ['EMPTY_NAME', '请填写名称'],
  ['EMPTY_UNIT', '请填写单位'],
  ['INVALID_GOAL', `每日目标须是不超过 ${grouped(MAX_DAILY_QUANTITY)} 的正整数；设了子任务时，各子项须有名称、目标是正整数，且合计等于每日目标`],
  ['INVALID_LONG_GOAL', '长期目标须是正整数，或留空'],
  ['INVALID_BASELINE', '使用前累计须是 0 或正整数'],
  ['FUTURE_DATE', '开始日期不能晚于今天'],
  ['INVALID_DATE', '开始日期无效'],
  ['INVALID_SCHEDULE', '重复周期至少选择一天'],
]);

const SCRIPTURE_MESSAGES: Map<string, string> = new Map<string, string>([
  ['EMPTY_TITLE', '请填写名称'],
  ['EMPTY_UNIT', '请填写分段单位'],
  ['INVALID_CHAPTER_COUNT', `段数须是 1 到 ${grouped(MAX_CHAPTERS)} 之间的整数`],
  ['EMPTY_CHAPTER_TITLE', '段名不能为空'],
  ['SCRIPTURE_LOCKED', '这部经已有日课或记录引用，分段单位与段数不能再改，只能改名称'],
  ['SCRIPTURE_REFERENCED', '这部经典已被日课引用，不能删除'],
  ['SCRIPTURE_NOT_FOUND', '这部经典已不存在，返回列表可看到最新内容'],
]);

const SETTINGS_MESSAGES: Map<string, string> = new Map<string, string>([
  ['INVALID_COLOR_MODE', '外观选项无效，设置没有改动'],
  ['INVALID_DAY_START_HOUR', `日界时间只能选 0 点到 ${DAY_START_HOUR_MAX} 点的整点`],
]);

const TASK_EDIT_MESSAGES: Map<string, string> = new Map<string, string>([
  ['HAS_RECORDS', '这项日课已有记录，归档后才能删除，原记录没有改动'],
  ['RECORDS_INCOMPATIBLE', '新目标生效那天已有的分项记录对不上新的子任务，原记录没有改动。请先改那天的记录，或换一个生效日'],
  ['AFTER_ARCHIVED', '开始日期不能晚于归档日，原记录没有改动'],
  ['RECORDS_AFTER_ARCHIVE', '归档日须晚于最后一条记录，原记录没有改动'],
  ['RECORDS_BEFORE_ACTIVE', '开始日期不能晚于第一条记录，原记录没有改动'],
  ['TASK_LIST_CHANGED', '日课列表刚在别处改过，已重新载入，原记录没有改动。请再调整一次'],
  ['PAST_PAUSE_START', '暂停开始日期不能早于今天，日课没有改动'],
  ['INVALID_PAUSE_RANGE', '恢复日期须晚于开始暂停日期，日课没有改动'],
  ['PAUSE_OVERLAP', '暂停日期与已有暂停记录重叠，日课没有改动'],
  ['TASK_ARCHIVED', '已归档日课只能修改名称，原记录没有改动'],
]);

function taskEditMessage(code: string): string | undefined {
  const specific = TASK_EDIT_MESSAGES.get(code);
  if (specific !== undefined) return specific;
  // 使用前进度也走顺序预览；复用相同提示，不把记录日期等错误混入详情编辑。
  if (code === 'STALE_PREVIEW' || code === 'ANCHOR_CONFLICT' || code === 'REAFFIRMATION_REQUIRED') {
    return RECORD_MESSAGES.get(code);
  }
  const field = TASK_MESSAGES.get(code);
  return field === undefined ? undefined : `${field}，原记录没有改动`;
}

const FALLBACKS: Map<ErrorContext, string> = new Map<ErrorContext, string>([
  ['RECORD', '没有保存成功，原记录没有改动'],
  ['NOTE', '没有保存成功，原内容没有改动'],
  ['TASK', '没有保存成功，日课没有建立。请重试'],
  ['TASK_EDIT', '没有保存成功，日课没有改动'],
  ['SCRIPTURE', '没有保存成功，经典没有改动。请重试'],
  ['SETTINGS', '没有保存成功，设置没有改动。请重试'],
  ['LOAD', '没有读取成功，记录没有改动。请重试'],
  ['BACKUP', '没有完成，原数据没有改动。请重试'],
]);

/** 不涉及修习记录的失败（打开反馈网页、版本号、许可全文、剪贴板复制），不说“记录没有改动”。 */
export const FEEDBACK_OPEN_FAILED: string = '没能打开浏览器，请稍后再试';
export const VERSION_READ_FAILED: string = '没能读出版本号，可以返回后重新进入';
export const LICENSE_READ_FAILED: string = '没能读出许可全文，请重试';
export const CLIPBOARD_COPY_FAILED: string = '没能复制到剪贴板，请稍后再试';

export function errorMessage(error: Error, context: ErrorContext): string {
  const fallback = FALLBACKS.get(context) as string;
  // 回滚与另存同时失败时，不能沿用“已另存”的提示；仍明确数据状态未知。
  if (context === 'BACKUP' && error instanceof BackupRollbackError && !error.recoverySaved) {
    return '恢复中断，数据可能不完整；恢复前的数据也未能另存，请保留已有备份并核对数据';
  }
  if (!(error instanceof RuleViolation) || context === 'LOAD') return fallback;
  if (context === 'BACKUP') return BACKUP_MESSAGES.get((error as RuleViolation).code) ?? fallback;
  if (context === 'TASK_EDIT') return taskEditMessage((error as RuleViolation).code) ?? fallback;
  if (context === 'SETTINGS') return SETTINGS_MESSAGES.get((error as RuleViolation).code) ?? fallback;
  if (context === 'NOTE') return NOTE_MESSAGES.get((error as RuleViolation).code) ?? fallback;
  const messages = context === 'RECORD' ? RECORD_MESSAGES : (context === 'SCRIPTURE' ? SCRIPTURE_MESSAGES : TASK_MESSAGES);
  return messages.get((error as RuleViolation).code) ?? fallback;
}

/** 自动恢复没有文件选择流程；只复用内容原因，由调用方交代数据状态。 */
export function backupContentReason(error: Error): string {
  return errorMessage(error, 'BACKUP').split('，原数据没有改动')[0];
}

/** “按目标记录”后撤销没成：记录期间在别处改过时说明没有撤销；其余同记录失败的提示。 */
export function quickUndoFailure(error: Error): string {
  if (error instanceof RuleViolation && (error as RuleViolation).code === 'STALE_RECORD') {
    return '这条记录刚在别处改过，没有撤销，今日页已刷新';
  }
  return errorMessage(error, 'RECORD');
}

/** 规则拒绝通常须先改输入；编辑上下文未识别的错误与读写失败一样允许重试。 */
export function retryable(error: Error, context: ErrorContext = 'RECORD'): boolean {
  if (!(error instanceof RuleViolation)) return true;
  // 编辑中未知的规则错误也走通用失败；已识别的拒绝须先修改输入再试。
  return context === 'TASK_EDIT' && taskEditMessage((error as RuleViolation).code) === undefined;
}
