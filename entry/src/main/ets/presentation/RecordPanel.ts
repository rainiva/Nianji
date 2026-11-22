/**
 * 数量与子任务记录面板的文案与输入：按钮写结果（“将今日设为 700 声”），输入解析为正整数，
 * 保存后累计按拟保存的值换算，切换填写方式前提示会替换已有内容。写入一律经 DailyRecordService。
 */
import type { DayTask, RecordMode, SubtaskLine } from '../application/DayQueryService';
import type { SubtaskValue } from '../application/DailyRecordService';
import type { LocalDate } from '../domain/LocalDate';
import { totalAfterSave } from '../domain/Stats';
import { MAX_DAILY_QUANTITY } from '../domain/Sequential';
import { amount, grouped, monthDay } from './Format';
import type { TextPart } from './TodayView';

export type EntryMode = 'DIRECT' | 'SUBTASK';

export interface ParsedQuantity {
  value: number | null; // 可保存的正整数；空或有误为 null
  error: string | null;
}

export interface SubtaskSum {
  total: number;
  error: string | null;
}

export interface SaveAction {
  label: string;
  enabled: boolean;
  danger: boolean;
}

export interface PanelPrefill {
  mode: EntryMode;
  quantityText: string;
  subtaskTexts: string[];
}

const WAITING_LABEL: string = '填写数量后保存';
/** 切换提示条出现期间，保存按钮下方的说明。 */
export const SWITCH_PENDING_HINT: string = '先选“取消”或“切换”';

function dayName(date: LocalDate, today: LocalDate): string {
  return date === today ? '今日' : monthDay(date);
}

export function panelTitle(date: LocalDate): string {
  return panelTitleSegments(date).join(' ');
}

/** 日期与累计说明各自成段，避免放大后只剩一个尾字。 */
export function panelTitleSegments(date: LocalDate): string[] {
  return [`${monthDay(date)} ·`, '当天累计总量'];
}

export function parseQuantity(text: string, hasRecord: boolean = false): ParsedQuantity {
  const trimmed = text.trim();
  let parsed: ParsedQuantity = { value: null, error: null };
  if (trimmed === '') return parsed;
  if (!/^\d+$/.test(trimmed)) {
    parsed = { value: null, error: '请填写整数' };
  } else if (Number(trimmed) === 0) {
    parsed = { value: null, error: hasRecord ? '0 不算记录；清空数字即可删除' : '0 不算记录' };
  } else if (Number(trimmed) > MAX_DAILY_QUANTITY) {
    parsed = { value: null, error: `单日最多 ${grouped(MAX_DAILY_QUANTITY)}` };
  } else {
    parsed = { value: Number(trimmed), error: null };
  }
  return parsed;
}

export function quantitySaveAction(date: LocalDate, today: LocalDate, parsed: ParsedQuantity, unit: string, hasRecord: boolean): SaveAction {
  if (parsed.value === null && parsed.error === null && hasRecord) {
    return { label: clearLabel(date, today), enabled: true, danger: true };
  }
  const value = parsed.value;
  const action: SaveAction = value === null
    ? { label: WAITING_LABEL, enabled: false, danger: false }
    : { label: `将${dayName(date, today)}设为 ${amount(value, unit)}`, enabled: true, danger: false };
  return action;
}

export function clearLabel(date: LocalDate, today: LocalDate): string {
  return date === today ? '删除今日记录' : `删除${monthDay(date)}的记录`;
}

/** 删除前说明影响的是已保存的量，不使用输入框中尚未保存的数量。 */
export function deleteWarning(date: LocalDate, today: LocalDate, actual: number, unit: string): string {
  return `${clearLabel(date, today)}？累计减少 ${amount(actual, unit)}`;
}

/** 顺序通读删除会重排之后的进度；具体影响天数要预览后才知道，有变化时进入影响预览。 */
export function sequenceDeleteWarning(date: LocalDate, today: LocalDate): string {
  return `${clearLabel(date, today)}？之后的进度会重算，有变化时先列出影响再确认`;
}

export type BusyKind = 'READ' | 'SAVE' | 'DELETE';

/** 面板进行中提示按操作区分，删除时不显示“正在保存”。 */
export function busyText(kind: BusyKind): string {
  return kind === 'DELETE' ? '正在删除…' : (kind === 'SAVE' ? '正在保存…' : '正在读取…');
}

export function targetShortcut(target: number): string {
  return `按目标 ${grouped(target)}`;
}

/** “按目标”旁的小字：这天已有记录时写原来的量。 */
export function previousText(task: DayTask): string | null {
  return task.actual === null ? null : `原为 ${amount(task.actual, task.unit)}`;
}

/** savedDay 为这天已保存的量（没有记录为 null），newDay 为保存后这天的量（保存后不再有记录为 null）。 */
export function afterSaveText(savedTotal: number, savedDay: number | null, newDay: number | null, unit: string, danger: boolean = false): string {
  return `${danger ? '删除' : '保存'}后累计 ${amount(totalAfterSave(savedTotal, savedDay, danger ? null : newDay), unit)}`;
}

/** 子项的空格算 0；有一项不是整数就报错，合计只加能解析的项。 */
export function subtaskSum(texts: string[]): SubtaskSum {
  let total = 0;
  let error: string | null = null;
  for (const text of texts) {
    const trimmed = text.trim();
    if (trimmed === '') continue;
    if (!/^\d+$/.test(trimmed) || !Number.isSafeInteger(Number(trimmed))) {
      error = /^\d+$/.test(trimmed) && Number(trimmed) > MAX_DAILY_QUANTITY
        ? `单日最多 ${grouped(MAX_DAILY_QUANTITY)}` : '请填写整数';
      continue;
    }
    total += Number(trimmed);
  }
  if (total > MAX_DAILY_QUANTITY) error = `单日最多 ${grouped(MAX_DAILY_QUANTITY)}`;
  const sum: SubtaskSum = { total: total, error: error };
  return sum;
}

/** 各子项全为 0 时，已有记录的保存即删除这天的记录，没有记录则不可保存。 */
export function subtaskSaveAction(date: LocalDate, today: LocalDate, sum: SubtaskSum, unit: string, hasRecord: boolean): SaveAction {
  let action: SaveAction = { label: WAITING_LABEL, enabled: false, danger: false };
  if (sum.error === null && sum.total > 0) action = { label: `将${dayName(date, today)}设为 ${amount(sum.total, unit)}`, enabled: true, danger: false };
  else if (sum.error === null && hasRecord) action = { label: clearLabel(date, today), enabled: true, danger: true };
  return action;
}

/** 按当日配置的子项顺序给出各项的量；调用前 subtaskSum 已确认没有错误。 */
export function subtaskValues(lines: SubtaskLine[], texts: string[]): SubtaskValue[] {
  return lines.map((line: SubtaskLine, index: number): SubtaskValue => {
    const trimmed = (texts[index] ?? '').trim();
    const value: SubtaskValue = { key: line.key, quantity: trimmed === '' ? 0 : Number(trimmed) };
    return value;
  });
}

/** 这天已有另一种方式的记录时，切换前提示保存会替换它；没有记录或方式相同为 null。 */
export function switchWarning(existing: RecordMode | null, to: EntryMode, date: LocalDate, today: LocalDate): string | null {
  const day = date === today ? '今天' : '这天';
  if (existing === 'SUBTASK' && to === 'DIRECT') return `切换会替换${day}已填的分项`;
  if (existing === 'DIRECT' && to === 'SUBTASK') return `切换会替换${day}已填的总量`;
  return null;
}

/** 打开面板时的预填：有子任务且这天不是直接填总量时用分项，其余用总量。 */
export function panelPrefill(task: DayTask): PanelPrefill {
  const subtaskMode = task.subtasks.length > 0 && task.mode !== 'DIRECT';
  const prefill: PanelPrefill = {
    mode: subtaskMode ? 'SUBTASK' : 'DIRECT',
    quantityText: task.mode === 'DIRECT' && task.actual !== null ? String(task.actual) : '',
    subtaskTexts: task.subtasks.map((line: SubtaskLine): string => line.actual === null || line.actual === 0 ? '' : String(line.actual)),
  };
  return prefill;
}

/** 子项行右侧的“目标 21”。 */
export function partTarget(target: number): string {
  return `目标 ${grouped(target)}`;
}

/** 子项下方的合计行“合计 21 遍”，数字加粗。 */
export function subtaskTotalParts(sum: SubtaskSum, unit: string): TextPart[] {
  const parts: TextPart[] = [
    { text: '合计 ', strong: false }, { text: grouped(sum.total), strong: true }, { text: ` ${unit}`, strong: false },
  ];
  return parts;
}
