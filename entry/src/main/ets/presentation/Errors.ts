/**
 * 错误对应的提示：写明问题、原记录是否受影响和下一步（产品“状态与无障碍”）。
 * 收录数量、经典、顺序通读与设置界面能触发的错误码；其余错误一律给出不会误导的通用提示。
 * 记录面板的通用失败旁边有“重试”按钮（设计稿 sheet-error），所以 RECORD 的通用提示不再写“请重试”。
 */
import { RuleViolation } from '../domain/DailyRecord';
import { DAY_START_HOUR_MAX } from '../domain/LocalDate';
import { MAX_CHAPTERS, MAX_DAILY_QUANTITY } from '../domain/Sequential';
import { grouped } from './Format';

/** RECORD：日记录；TASK：新建日课；TASK_EDIT：编辑、归档、删除与排序；SCRIPTURE：经典；SETTINGS：设置；LOAD：读取。 */
export type ErrorContext = 'RECORD' | 'TASK' | 'TASK_EDIT' | 'SCRIPTURE' | 'SETTINGS' | 'LOAD';

const RECORD_MESSAGES: Map<string, string> = new Map<string, string>([
  ['STALE_PREVIEW', '这条记录刚在别处更新过，请重新查看影响'],
  ['ANCHOR_CONFLICT', '这部经的顺序记录前后对不上，暂时不能修改'],
  ['REAFFIRMATION_REQUIRED', '这次修改会改变之后的品目，请先查看影响'],
  ['STALE_RECORD', '这条记录刚在别处更新过，原记录未改动。请关闭面板重新打开核对'],
  ['FUTURE_DATE', '不能记录未来的日期，原记录未改动'],
  ['INVALID_DATE', '日期无效，原记录未改动'],
  ['BEFORE_ACTIVE', '这一天早于日课的开始日期，原记录未改动。之前的数量请记在“使用前累计”'],
  ['AFTER_ARCHIVED', '这项日课在这一天已归档，原记录未改动'],
  ['INVALID_QUANTITY', `数量须是 1 到 ${grouped(MAX_DAILY_QUANTITY)} 之间的整数，原记录未改动`],
  ['UNKNOWN_SUBTASK', '这天的子任务设置已经变了，原记录未改动。请关闭面板重新打开'],
  ['TASK_NOT_FOUND', '这项日课已不存在，原记录未改动。请回到今日页刷新'],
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
]);

const SCRIPTURE_MESSAGES: Map<string, string> = new Map<string, string>([
  ['EMPTY_TITLE', '请填写名称'],
  ['EMPTY_UNIT', '请填写分段单位'],
  ['INVALID_CHAPTER_COUNT', `段数须是 1 到 ${grouped(MAX_CHAPTERS)} 之间的整数`],
  ['EMPTY_CHAPTER_TITLE', '段名不能为空'],
  ['SCRIPTURE_LOCKED', '这部经已有记录引用，段数与分段单位不能再改，只能改名称'],
  ['SCRIPTURE_REFERENCED', '这部经典已被日课或记录引用，不能删除'],
  ['SCRIPTURE_NOT_FOUND', '这部经典已不存在，返回列表可看到最新内容'],
]);

const SETTINGS_MESSAGES: Map<string, string> = new Map<string, string>([
  ['INVALID_COLOR_MODE', '外观选项无效，设置没有改动'],
  ['INVALID_DAY_START_HOUR', `日界时间只能选 0 点到 ${DAY_START_HOUR_MAX} 点的整点`],
]);

const TASK_EDIT_MESSAGES: Map<string, string> = new Map<string, string>([
  ['HAS_RECORDS', '这项日课已有记录，只能归档，原记录未改动'],
  ['RECORDS_INCOMPATIBLE', '新目标生效那天已有的分项记录对不上新的子任务，原记录未改动。请先改那天的记录，或换一个生效日'],
  ['AFTER_ARCHIVED', '开始日期不能晚于归档日，原记录未改动'],
  ['RECORDS_AFTER_ARCHIVE', '归档日须晚于最后一条记录，原记录未改动'],
  ['RECORDS_BEFORE_ACTIVE', '开始日期不能晚于第一条记录，原记录未改动'],
  ['TASK_LIST_CHANGED', '日课列表刚在别处改过，已重新载入，原记录未改动。请再调整一次'],
]);

function taskEditMessage(code: string): string | undefined {
  const specific = TASK_EDIT_MESSAGES.get(code);
  if (specific !== undefined) return specific;
  // 使用前进度也走顺序预览；复用相同提示，不把记录日期等错误混入详情编辑。
  if (code === 'STALE_PREVIEW' || code === 'ANCHOR_CONFLICT' || code === 'REAFFIRMATION_REQUIRED') {
    return RECORD_MESSAGES.get(code);
  }
  const field = TASK_MESSAGES.get(code);
  return field === undefined ? undefined : `${field}，原记录未改动`;
}

const FALLBACKS: Map<ErrorContext, string> = new Map<ErrorContext, string>([
  ['RECORD', '没有保存成功，原记录未改动'],
  ['TASK', '没有保存成功，日课没有建立。请重试'],
  ['TASK_EDIT', '没有保存成功，日课未改动'],
  ['SCRIPTURE', '没有保存成功，经典没有改动。请重试'],
  ['SETTINGS', '没有保存成功，设置没有改动。请重试'],
  ['LOAD', '没有读取成功，记录没有改动。请重试'],
]);

export function errorMessage(error: Error, context: ErrorContext): string {
  const fallback = FALLBACKS.get(context) as string;
  if (!(error instanceof RuleViolation) || context === 'LOAD') return fallback;
  if (context === 'TASK_EDIT') return taskEditMessage((error as RuleViolation).code) ?? fallback;
  if (context === 'SETTINGS') return SETTINGS_MESSAGES.get((error as RuleViolation).code) ?? fallback;
  const messages = context === 'RECORD' ? RECORD_MESSAGES : (context === 'SCRIPTURE' ? SCRIPTURE_MESSAGES : TASK_MESSAGES);
  return messages.get((error as RuleViolation).code) ?? fallback;
}

/** 规则拒绝通常须先改输入；编辑上下文未识别的错误与读写失败一样允许重试。 */
export function retryable(error: Error, context: ErrorContext = 'RECORD'): boolean {
  if (!(error instanceof RuleViolation)) return true;
  // 编辑中未知的规则错误也走通用失败；已识别的拒绝须先修改输入再试。
  return context === 'TASK_EDIT' && taskEditMessage((error as RuleViolation).code) === undefined;
}
