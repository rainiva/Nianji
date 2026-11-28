/**
 * 数量与子项记录面板的文案与输入：按钮写结果（“今日记为 700 声”），输入解析为正整数，
 * 保存后总计按拟保存的值换算；删除统一由右上角垃圾桶触发，清空输入不再把主按钮变成删除。写入一律经 DailyRecordService。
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

export interface SubtaskProgress {
  text: string;
  reached: boolean;
}

function dayName(date: LocalDate, today: LocalDate): string {
  return date === today ? '今日' : monthDay(date);
}

export function panelTitle(date: LocalDate): string {
  return panelTitleSegments(date).join(' ');
}

/** 日期与总量说明各自成段，避免放大后只剩一个尾字。 */
export function panelTitleSegments(date: LocalDate): string[] {
  return [`${monthDay(date)} ·`, '当天总量'];
}

export function quantityPlaceholder(date: LocalDate, today: LocalDate): string {
  return date === today ? '输入今日总数' : '输入当天总数';
}

export function parseQuantity(text: string, _hasRecord: boolean = false): ParsedQuantity {
  const trimmed = text.trim();
  let parsed: ParsedQuantity = { value: null, error: null };
  if (trimmed === '') return parsed;
  if (!/^\d+$/.test(trimmed)) {
    parsed = { value: null, error: '请填写整数' };
  } else if (Number(trimmed) === 0) {
    parsed = { value: null, error: '0 不算记录' };
  } else if (Number(trimmed) > MAX_DAILY_QUANTITY) {
    parsed = { value: null, error: `单日最多 ${grouped(MAX_DAILY_QUANTITY)}` };
  } else {
    parsed = { value: Number(trimmed), error: null };
  }
  return parsed;
}

/** 清空输入框时主按钮安全停留在禁用态，删除统一由右上角垃圾桶触发。 */
export function quantitySaveAction(date: LocalDate, today: LocalDate, parsed: ParsedQuantity, unit: string, _hasRecord: boolean = false): SaveAction {
  const value = parsed.value;
  const waiting = date === today ? '请输入今日总数' : '请输入当天总数';
  const action: SaveAction = value === null
    ? { label: waiting, enabled: false, danger: false }
    : { label: `${dayName(date, today)}记为 ${amount(value, unit)}`, enabled: true, danger: false };
  return action;
}

export function clearLabel(date: LocalDate, today: LocalDate): string {
  return date === today ? '删除今日记录' : `删除${monthDay(date)}的记录`;
}

/** 素面零跳动删除确认标题（使用已保存的量，不取未保存草稿）。 */
export function recordDeleteTitle(date: LocalDate, today: LocalDate, actual: number, unit: string): string {
  return `删除${dayName(date, today)} ${amount(actual, unit)}记录？`;
}

/** 素面零跳动删除确认副句。 */
export function recordDeleteNote(actual: number, unit: string): string {
  return `总计将减少 ${amount(actual, unit)}`;
}

/** 删除前说明影响的是已保存的量，不使用输入框中尚未保存的数量。 */
export function deleteWarning(date: LocalDate, today: LocalDate, actual: number, unit: string): string {
  return `${clearLabel(date, today)}？总计将减少 ${amount(actual, unit)}`;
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
  return task.actual === null ? null : `已记 ${amount(task.actual, task.unit)}`;
}

/** savedDay 为这天已保存的量（没有记录为 null），newDay 为保存后这天的量（保存后不再有记录为 null）。 */
export function afterSaveText(savedTotal: number, savedDay: number | null, newDay: number | null, unit: string, danger: boolean = false): string {
  return `${danger ? '删除' : '保存'}后总计 ${amount(totalAfterSave(savedTotal, savedDay, danger ? null : newDay), unit)}`;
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

/** 各子项全空或为 0 时主按钮安全禁用；删除统一由右上角垃圾桶触发。 */
export function subtaskSaveAction(date: LocalDate, today: LocalDate, sum: SubtaskSum, unit: string, _hasRecord: boolean = false): SaveAction {
  const waiting = date === today ? '填写分项后保存' : '填写当天分项后保存';
  const action: SaveAction = sum.error === null && sum.total > 0
    ? { label: `${dayName(date, today)}记为 ${amount(sum.total, unit)}`, enabled: true, danger: false }
    : { label: waiting, enabled: false, danger: false };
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

/** 无阻塞自由切换方式后，若当天已有另一种方式的记录，给出单行轻注。 */
export function switchReplaceHint(existing: RecordMode | null, current: EntryMode, date: LocalDate, today: LocalDate): string | null {
  const day = date === today ? '今日' : '这天';
  if (existing === 'SUBTASK' && current === 'DIRECT') return `保存后将替换${day}分项记录`;
  if (existing === 'DIRECT' && current === 'SUBTASK') return `保存后将替换${day}总量记录`;
  return null;
}

/** 打开面板时的预填：有子项且这天不是直接填总量时用分项，其余用总量。 */
export function panelPrefill(task: DayTask): PanelPrefill {
  const subtaskMode = task.subtasks.length > 0 && task.mode !== 'DIRECT';
  const prefill: PanelPrefill = {
    mode: subtaskMode ? 'SUBTASK' : 'DIRECT',
    quantityText: task.mode === 'DIRECT' && task.actual !== null ? String(task.actual) : '',
    subtaskTexts: task.subtasks.map((line: SubtaskLine): string => line.actual === null || line.actual === 0 ? '' : String(line.actual)),
  };
  return prefill;
}

/** 子项行名称下方的“目标 500 声”。 */
export function partTarget(target: number, unit: string = ''): string {
  const suffix = unit.trim();
  return suffix === '' ? `目标 ${grouped(target)}` : `目标 ${amount(target, suffix)}`;
}

/** 分项汇总行：增量进度；达标后明确反馈并供界面收起“全部按目标”胶囊。 */
export function subtaskProgress(sum: SubtaskSum, dailyTarget: number | null, unit: string, date: LocalDate, today: LocalDate): SubtaskProgress {
  if (dailyTarget !== null && sum.error === null && sum.total >= dailyTarget) {
    const day = date === today ? '今日' : '当天';
    const text = sum.total === dailyTarget
      ? `已达${day}目标 ${amount(dailyTarget, unit)}`
      : `已填 ${amount(sum.total, unit)}（目标 ${grouped(dailyTarget)}）`;
    return { text: text, reached: true };
  }
  if (dailyTarget !== null) {
    return { text: `已填 ${grouped(sum.total)} / ${amount(dailyTarget, unit)}`, reached: false };
  }
  return { text: `已填 ${amount(sum.total, unit)}`, reached: false };
}

/** 所有子项是否都已按各自目标填齐（用于收起“全部按目标”死胶囊）。 */
export function allSubtasksAtTarget(lines: SubtaskLine[], texts: string[]): boolean {
  return lines.length > 0 && lines.every((line: SubtaskLine, index: number): boolean => {
    const trimmed = (texts[index] ?? '').trim();
    return /^\d+$/.test(trimmed) && Number(trimmed) >= line.target;
  });
}

/** 子项下方的合计行“合计 21 遍”，数字加粗。 */
export function subtaskTotalParts(sum: SubtaskSum, unit: string): TextPart[] {
  const parts: TextPart[] = [
    { text: '合计 ', strong: false }, { text: grouped(sum.total), strong: true }, { text: ` ${unit}`, strong: false },
  ];
  return parts;
}
