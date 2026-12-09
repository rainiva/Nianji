/**
 * 新建普通日课、顺序通读与固定品表单：把输入的文字解析成 TaskService.createTask 的参数，并给出实时提示（子项合计、同名）。
 * 这里解析文字并就地提示每日目标上限；名称、单位、目标与子项合计、开始日期等完整业务规则由服务判定，
 * 服务报出的错误由 taskErrorField 归到对应字段就地显示。
 */
import type { NewTask, SubtaskInput } from '../application/TaskService';
import { dailyCircles, subtaskCircles, type CircleSegment, type DailyCircles } from '../domain/CountCircles';
import { RuleViolation } from '../domain/DailyRecord';
import type { LocalDate } from '../domain/LocalDate';
import type { ScheduleSpec } from '../domain/Schedule';
import { checkSequentialBaseline, type TaskDefinition } from '../domain/TaskRules';
import { MAX_DAILY_QUANTITY } from '../domain/Sequential';
import { amount, grouped, monthDay } from './Format';
import { circleParts } from './TodayView';

export const UNIT_CHOICES: string[] = ['声', '遍', '部', '次'];

export const DEFAULT_COUNT_UNIT: string = '声';

export const FIXED_DEFAULTS: FixedDefaults = { unit: '遍', dailyTarget: '1' };

/** 新建日课类型切换下方的一行说明；普通日课不加。 */
export function kindHint(kind: 'COUNT' | 'SEQUENTIAL' | 'FIXED'): string | null {
  if (kind === 'SEQUENTIAL') return '按顺序往下读，自动累计部数';
  if (kind === 'FIXED') return '固定读某一品，不计入顺序通读';
  return null;
}

export interface FixedDefaults {
  unit: string;
  dailyTarget: string;
}

export interface SequenceForm {
  name: string;
  scriptureId: string | null;
  chapterCount: number; // 所选经典的段数；未选时为 0
  segmentUnit: string;  // 所选经典的分段单位
  dailyTarget: string;
  longGoal: string;
  baselineBooks: string;
  baselineProgress: string;
  activeFrom: LocalDate;
  schedule?: ScheduleSpec;
}

export interface SubtaskRow {
  key: string | null; // 编辑时沿用原键；键随行移动，过滤空行也不会错配。
  name: string;
  target: string;
}

export interface TaskForm {
  name: string;
  unit: string;
  dailyTarget: string; // 空为不设
  longGoal: string;    // 空为不设
  baseline: string;    // 使用前累计，空为 0
  activeFrom: LocalDate;
  subtasks: SubtaskRow[];
  schedule?: ScheduleSpec;
}

export type TaskField = 'name' | 'unit' | 'dailyTarget' | 'longGoal' | 'baseline' | 'activeFrom' | 'subtasks' | 'scripture';

export interface FieldError {
  field: TaskField;
  message: string;
}

export interface FormResult {
  task: NewTask | null; // 有解析错误时为 null
  errors: FieldError[];
}

const NOT_WHOLE: string = '请填写整数';

// 空为 null；不是非负整数为 undefined。
function parseOptional(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  if (!/^\d+$/.test(trimmed) || !Number.isSafeInteger(Number(trimmed))) return undefined;
  return Number(trimmed);
}

function filledRows(rows: SubtaskRow[]): SubtaskRow[] {
  return rows.filter((row: SubtaskRow): boolean => row.name.trim() !== '' || row.target.trim() !== '');
}

function fieldError(field: TaskField, message: string): FieldError {
  const error: FieldError = { field: field, message: message };
  return error;
}

/** 新建与编辑共用文字解析；业务规则仍由 TaskService 校验。 */
export function parseCountForm(form: TaskForm): FormResult {
  const errors: FieldError[] = [];
  const dailyTarget = parseOptional(form.dailyTarget);
  if (dailyTarget === undefined) errors.push(fieldError('dailyTarget', NOT_WHOLE));
  else if (dailyTarget !== null && dailyTarget > MAX_DAILY_QUANTITY) {
    errors.push(fieldError('dailyTarget', `每日目标不能超过 ${grouped(MAX_DAILY_QUANTITY)}`));
  }
  const longGoal = parseOptional(form.longGoal);
  if (longGoal === undefined) errors.push(fieldError('longGoal', NOT_WHOLE));
  const baseline = parseOptional(form.baseline);
  if (baseline === undefined) errors.push(fieldError('baseline', NOT_WHOLE));
  const subtasks: SubtaskInput[] = [];
  let subtaskError = false;
  for (const row of filledRows(form.subtasks)) {
    const target = parseOptional(row.target);
    if (target === undefined || target === null) {
      subtaskError = true;
      continue;
    }
    const input: SubtaskInput = { key: row.key, name: row.name, target: target };
    subtasks.push(input);
  }
  if (subtaskError) errors.push(fieldError('subtasks', '子项目标请填写整数'));
  if (errors.length > 0) {
    const failed: FormResult = { task: null, errors: errors };
    return failed;
  }
  const definition: TaskDefinition = {
    kind: 'COUNT', name: form.name, unit: form.unit, scriptureId: null, fixedChapterId: null,
    baselineQuantity: baseline === null || baseline === undefined ? 0 : baseline, baselineBooks: 0, baselineProgress: 0,
    longGoal: longGoal === undefined ? null : longGoal,
  };
  const task: NewTask = {
    definition: definition,
    activeFrom: form.activeFrom,
    goal: { dailyTarget: dailyTarget === undefined ? null : dailyTarget, subtasks: subtasks },
    newScripture: null,
  };
  if (form.schedule !== undefined) task.schedule = form.schedule;
  const result: FormResult = { task: task, errors: [] };
  return result;
}

export function buildNewTask(form: TaskForm): FormResult {
  return parseCountForm(form);
}

/** 顺序表单共用解析；编辑保存不把解析出的基线写入 TaskEdit。 */
export function parseSequenceForm(form: SequenceForm): FormResult {
  if (form.scriptureId === null) return failedForm('scripture', '请选择经典');
  const errors: FieldError[] = [];
  const dailyTarget = parseOptional(form.dailyTarget);
  if (dailyTarget === undefined) errors.push(fieldError('dailyTarget', NOT_WHOLE));
  else if (dailyTarget !== null && dailyTarget > MAX_DAILY_QUANTITY) {
    errors.push(fieldError('dailyTarget', `每日目标不能超过 ${grouped(MAX_DAILY_QUANTITY)}`));
  }
  const longGoal = parseOptional(form.longGoal);
  if (longGoal === undefined) errors.push(fieldError('longGoal', NOT_WHOLE));
  const books = parseOptional(form.baselineBooks);
  const progress = parseOptional(form.baselineProgress);
  if (books === undefined || progress === undefined) errors.push(fieldError('baseline', NOT_WHOLE));
  else {
    try {
      checkSequentialBaseline({ completedBooks: books ?? 0, progressChapters: progress ?? 0 }, form.chapterCount);
    } catch (error) {
      if (!(error instanceof RuleViolation)) throw error;
      if (error.code === 'BASELINE_PROGRESS_OUT_OF_RANGE') {
        errors.push(fieldError('baseline', `这一轮已读的须少于 ${amount(form.chapterCount, form.segmentUnit)}`));
      } else if (error.code === 'INVALID_BASELINE') errors.push(fieldError('baseline', NOT_WHOLE));
      else throw error;
    }
  }
  if (errors.length > 0) {
    const failed: FormResult = { task: null, errors: errors };
    return failed;
  }
  const definition: TaskDefinition = {
    kind: 'SEQUENTIAL', name: form.name, unit: null, scriptureId: form.scriptureId, fixedChapterId: null,
    baselineQuantity: 0, baselineBooks: books ?? 0, baselineProgress: progress ?? 0, longGoal: longGoal ?? null,
  };
  const task: NewTask = {
    definition: definition, activeFrom: form.activeFrom,
    goal: { dailyTarget: dailyTarget ?? null, subtasks: [] }, newScripture: null,
  };
  if (form.schedule !== undefined) task.schedule = form.schedule;
  const result: FormResult = { task: task, errors: [] };
  return result;
}

/** 新建顺序通读沿用共用的文字解析与基线校验。 */
export function buildSequenceTask(form: SequenceForm): FormResult {
  return parseSequenceForm(form);
}

/** 固定品与普通日课字段相同，只是多绑定经与品。 */
export function buildFixedTask(form: TaskForm, scriptureId: string | null, chapterId: string | null): FormResult {
  if (scriptureId === null || chapterId === null) return failedForm('scripture', '请选择经典与品');
  const result = buildNewTask(form);
  if (result.task !== null) {
    result.task.definition.scriptureId = scriptureId;
    result.task.definition.fixedChapterId = chapterId;
  }
  return result;
}

function failedForm(field: TaskField, message: string): FormResult {
  const failed: FormResult = { task: null, errors: [fieldError(field, message)] };
  return failed;
}

export type SubtaskSumTone = 'MISSING_TARGET' | 'UNDER' | 'MATCH' | 'OVER';

export interface SubtaskSumState {
  text: string;
  tone: SubtaskSumTone;
}

/** 子项逐行实时核对与色板三态（还差：中阶墨 + ⓘ；齐平：灰绿；超额：赤红；绝不借用金色）。 */
export function subtaskSumState(dailyTarget: string, rows: SubtaskRow[]): SubtaskSumState | null {
  const filled = filledRows(rows);
  if (filled.length === 0) return null;
  const target = parseOptional(dailyTarget);
  if (target === null || target === undefined) return { text: '设子项须先填每日目标', tone: 'MISSING_TARGET' };
  let sum = 0;
  filled.forEach((row: SubtaskRow): void => {
    const value = parseOptional(row.target);
    if (value !== null && value !== undefined) sum += value;
  });
  if (sum < target) return { text: `子项合计 ${grouped(sum)}，还差 ${grouped(target - sum)}`, tone: 'UNDER' };
  if (sum > target) return { text: `子项合计 ${grouped(sum)}，多了 ${grouped(sum - target)}`, tone: 'OVER' };
  return { text: `子项合计 ${grouped(sum)}，与每日目标一致`, tone: 'MATCH' };
}

/** 子项逐行实时核对：“子项合计 450，还差 50”。没有填子项为 null。 */
export function subtaskSumHint(dailyTarget: string, rows: SubtaskRow[]): string | null {
  const state = subtaskSumState(dailyTarget, rows);
  return state === null ? null : state.text;
}

/** 大数字（≥ 10,000）的易读换算轻注，如“10 万声”，避免多敲或漏敲零。 */
export function largeNumberHint(text: string, unit: string): string | null {
  const value = parseOptional(text);
  if (value === null || value === undefined || value < 10000) return null;
  const suffix = unit.trim();
  const formatScaled = (scaled: number, label: string): string => {
    const rounded = Math.round(scaled * 100) / 100;
    const num = Number.isInteger(rounded) ? grouped(rounded) : String(rounded);
    return `${num} ${label}${suffix}`;
  };
  if (value >= 100000000) return formatScaled(value / 100000000, '亿');
  return formatScaled(value / 10000, '万');
}

/** 每日目标下方的实时提示：“49 遍 · 7 圈，每圈 7 遍”。子项已填齐且合计等于目标时按分段换算；目标空、为 1、不是正整数或超过单日上限为 null。 */
export function targetHint(dailyTarget: string, unit: string, rows: SubtaskRow[]): string | null {
  const target = parseOptional(dailyTarget);
  if (target === null || target === undefined || target <= 1 || target > MAX_DAILY_QUANTITY) return null;
  const parts: number[] = [];
  let partsValid = true;
  for (const row of filledRows(rows)) {
    const value = parseOptional(row.target);
    if (value === null || value === undefined || value === 0) partsValid = false;
    else parts.push(value);
  }
  const sum = parts.reduce((total: number, value: number): number => total + value, 0);
  const circles: DailyCircles = partsValid && parts.length > 0 && sum === target
    ? subtaskCircles(parts, parts.map((): number | null => null))
    : dailyCircles(target, null);
  const count = circles.segments.reduce((total: number, segment: CircleSegment): number => total + segment.circles, 0);
  return `${amount(target, unit.trim())} · ` + [`${count} 圈`].concat(circleParts(circles, unit.trim())).join('，');
}

/** 同名允许但提示。 */
export function duplicateNameHint(name: string, existing: string[]): string | null {
  const trimmed = name.trim();
  if (trimmed === '') return null;
  return existing.some((other: string): boolean => other.trim() === trimmed) ? '已有同名日课，仍可保存' : null;
}

export function startDateText(activeFrom: LocalDate, today: LocalDate): string {
  return activeFrom === today ? `${monthDay(activeFrom)}（今天）` : monthDay(activeFrom);
}

/** 服务拒绝新建时，错误该显示在哪个字段；不属于任何字段为 null（显示在保存按钮上方）。 */
export function taskErrorField(error: Error, hasSubtasks: boolean): TaskField | null {
  if (!(error instanceof RuleViolation)) return null;
  const code = (error as RuleViolation).code;
  if (code === 'EMPTY_NAME') return 'name';
  if (code === 'EMPTY_UNIT') return 'unit';
  if (code === 'INVALID_GOAL') return hasSubtasks ? 'subtasks' : 'dailyTarget';
  if (code === 'INVALID_LONG_GOAL') return 'longGoal';
  if (code === 'INVALID_BASELINE') return 'baseline';
  if (code === 'MISSING_SCRIPTURE' || code === 'INCOMPLETE_FIXED_CHAPTER'
    || code === 'SCRIPTURE_NOT_FOUND' || code === 'CHAPTER_NOT_FOUND') return 'scripture';
  if (code === 'BASELINE_PROGRESS_OUT_OF_RANGE') return 'baseline';
  if (code === 'FUTURE_DATE' || code === 'INVALID_DATE') return 'activeFrom';
  return null;
}
