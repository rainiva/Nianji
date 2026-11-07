/**
 * 错误对应的提示：写明问题、原记录是否受影响和下一步（产品“状态与无障碍”）。
 * 收录数量、经典与顺序通读界面能触发的错误码；其余错误一律给出不会误导的通用提示。
 * 记录面板的通用失败旁边有“重试”按钮（设计稿 sheet-error），所以 RECORD 的通用提示不再写“请重试”。
 */
import { RuleViolation } from '../domain/DailyRecord';
import { MAX_CHAPTERS, MAX_DAILY_QUANTITY } from '../domain/Sequential';
import { grouped } from './Format';

/** RECORD：保存或删除日记录；TASK：新建日课（返回字段级的问题）；SCRIPTURE：新建或编辑经典；LOAD：读取页面数据。 */
export type ErrorContext = 'RECORD' | 'TASK' | 'SCRIPTURE' | 'LOAD';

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
]);

const FALLBACKS: Map<ErrorContext, string> = new Map<ErrorContext, string>([
  ['RECORD', '没有保存成功，原记录未改动'],
  ['TASK', '没有保存成功，日课没有建立。请重试'],
  ['SCRIPTURE', '没有保存成功，经典没有改动。请重试'],
  ['LOAD', '没有读取成功，记录没有改动。请重试'],
]);

export function errorMessage(error: Error, context: ErrorContext): string {
  const fallback = FALLBACKS.get(context) as string;
  if (!(error instanceof RuleViolation) || context === 'LOAD') return fallback;
  const messages = context === 'RECORD' ? RECORD_MESSAGES : (context === 'SCRIPTURE' ? SCRIPTURE_MESSAGES : TASK_MESSAGES);
  return messages.get((error as RuleViolation).code) ?? fallback;
}

/** 规则拒绝（如记录刚在别处更新过）重试也一样，不提供“重试”；其余失败（如读写出错）可以原样再试一次。 */
export function retryable(error: Error): boolean {
  return !(error instanceof RuleViolation);
}
