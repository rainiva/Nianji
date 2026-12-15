/** 编辑页的输入与确认文字；详情保存和顺序基线确认各自持有独立的已保存值。 */
import type { ScriptureView } from '../application/ScriptureService';
import { windowOf } from '../application/TaskRepository';
import type { GoalInput, GoalStart, TaskEdit, TaskView } from '../application/TaskService';
import { isArchivedBy, type TaskKind } from '../domain/DailyRecord';
import { addDays, type LocalDate } from '../domain/LocalDate';
import { EVERY_DAY_SCHEDULE, sameScheduleSpec, type ScheduleSpec } from '../domain/Schedule';
import type { Baseline } from '../domain/Sequential';
import { canDeleteTask } from '../domain/TaskRules';
import { grouped, monthDay } from './Format';
import { scheduleSummary } from './ScheduleForm';
import { parseCountForm, parseSequenceForm, type FieldError, type FormResult, type SequenceForm, type SubtaskRow, type TaskForm } from './TaskForm';

export interface EditInitial {
  kind: TaskKind;
  count: TaskForm | null;
  sequence: SequenceForm | null;
  recordCount: number;
}

export interface EditDraft {
  initial: EditInitial;
  count: TaskForm | null;
  sequence: SequenceForm | null;
  goalStart: GoalStart; // 页面默认 TOMORROW。
  unitConfirmed: boolean;
}

export interface EditResult {
  edit: TaskEdit | null;
  baseline: Baseline | null; // 顺序日课改了使用前进度且合法时返回拟议基线，由保存入口统一预览与提交
  errors: FieldError[];
  unitConfirmLine: string | null;
  showGoalStart: boolean; // 目标或重复周期任一改动时显示生效时间开关
  effectiveStartTitle: string; // “新目标生效” / “新周期生效” / “新设置生效”
}

export interface EditActions {
  archive: boolean;
  unarchive: boolean;
  delete: boolean;
}

function optionalText(value: number | null): string {
  return value === null ? '' : String(value);
}

export function editInitial(view: TaskView, scripture: ScriptureView | null): EditInitial {
  const definition = view.task.definition;
  const latest = view.goals[view.goals.length - 1];
  const latestSchedule: ScheduleSpec = view.pendingSchedule !== undefined && view.pendingSchedule !== null
    ? view.pendingSchedule.spec
    : (view.currentSchedule ?? EVERY_DAY_SCHEDULE);
  const initial: EditInitial = { kind: definition.kind, count: null, sequence: null, recordCount: view.recordCount };
  if (definition.kind === 'SEQUENTIAL') {
    const form: SequenceForm = {
      name: definition.name, scriptureId: definition.scriptureId,
      chapterCount: scripture === null ? 0 : scripture.scripture.chapters.length,
      segmentUnit: scripture === null ? '' : scripture.scripture.segmentUnit,
      dailyTarget: optionalText(latest.dailyTarget), longGoal: optionalText(definition.longGoal),
      baselineBooks: String(definition.baselineBooks), baselineProgress: String(definition.baselineProgress), activeFrom: view.task.activeFrom,
      schedule: latestSchedule,
    };
    initial.sequence = form;
  } else {
    const form: TaskForm = {
      name: definition.name, unit: definition.unit as string, dailyTarget: optionalText(latest.dailyTarget),
      longGoal: optionalText(definition.longGoal), baseline: String(definition.baselineQuantity), activeFrom: view.task.activeFrom,
      subtasks: latest.subtasks.map((subtask): SubtaskRow => {
        const row: SubtaskRow = { key: subtask.key, name: subtask.name, target: String(subtask.target) };
        return row;
      }),
      schedule: latestSchedule,
    };
    initial.count = form;
  }
  return initial;
}

/** 存在尚未生效的周期变更时，在重复周期行下轻示。 */
export function pendingScheduleNote(view: TaskView, today: LocalDate): string | null {
  if (view.pendingSchedule === undefined || view.pendingSchedule === null) return null;
  const when = view.pendingSchedule.effectiveFrom === addDays(today, 1)
    ? '明天起' : `${monthDay(view.pendingSchedule.effectiveFrom)}起`;
  return `${when}生效（当前：${scheduleSummary(view.currentSchedule)}）`;
}

function sameGoal(left: GoalInput, right: GoalInput): boolean {
  return left.dailyTarget === right.dailyTarget && left.subtasks.length === right.subtasks.length
    && left.subtasks.every((row, index: number): boolean => {
      const other = right.subtasks[index];
      return row.key === other.key && row.name.trim() === other.name.trim() && row.target === other.target;
    });
}

export function buildTaskEdit(draft: EditDraft, today: LocalDate): EditResult {
  // 生效日由服务按最新日界决定；此处只收集用户所选 TODAY/TOMORROW，避免复制日期校验。
  // 顺序基线统一在这里校验并在保存时一并交由 SequenceService 预览与提交。
  const parsed: FormResult = draft.count !== null ? parseCountForm(draft.count)
    : parseSequenceForm(draft.sequence as SequenceForm);
  const original: FormResult = draft.initial.count !== null ? parseCountForm(draft.initial.count) : parseSequenceForm(draft.initial.sequence as SequenceForm);
  const errors: FieldError[] = parsed.errors.slice();
  const result: EditResult = {
    edit: null, baseline: null, errors: errors, unitConfirmLine: null, showGoalStart: false, effectiveStartTitle: '新目标生效',
  };
  if (parsed.task === null || original.task === null) return result;
  const goalChanged = !sameGoal(parsed.task.goal, original.task.goal);
  const nextSchedule = parsed.task.schedule ?? EVERY_DAY_SCHEDULE;
  const oldSchedule = original.task.schedule ?? EVERY_DAY_SCHEDULE;
  const scheduleChanged = !sameScheduleSpec(nextSchedule, oldSchedule);
  result.showGoalStart = goalChanged || scheduleChanged;
  result.effectiveStartTitle = goalChanged && scheduleChanged ? '新设置生效'
    : (scheduleChanged ? '新周期生效' : '新目标生效');
  if (draft.count !== null && draft.initial.count !== null && draft.initial.recordCount > 0
    && draft.count.unit.trim() !== draft.initial.count.unit.trim() && !draft.unitConfirmed) {
    result.unitConfirmLine = `已有 ${grouped(draft.initial.recordCount)} 天记录，单位从「${draft.initial.count.unit}」改为「${draft.count.unit}」只改显示，不换算数量`;
    return result;
  }
  const definition = parsed.task.definition;
  const edit: TaskEdit = {
    details: { name: definition.name, unit: definition.unit, longGoal: definition.longGoal, baselineQuantity: definition.baselineQuantity },
    activeFrom: parsed.task.activeFrom === original.task.activeFrom ? null : parsed.task.activeFrom,
    goal: goalChanged ? { goal: parsed.task.goal, start: draft.goalStart } : null,
  };
  if (scheduleChanged) edit.schedule = { spec: nextSchedule, start: draft.goalStart };
  result.edit = edit;
  if (draft.sequence !== null && baselineChanged(draft)) {
    result.baseline = { completedBooks: definition.baselineBooks, progressChapters: definition.baselineProgress };
  }
  return result;
}

export function startDateNote(activeFrom: LocalDate, initialActiveFrom: LocalDate): string | null {
  return activeFrom === initialActiveFrom ? null : `使用前累计变为 ${monthDay(activeFrom)} 之前的累计`;
}

export function baselineChanged(draft: EditDraft): boolean {
  if (draft.sequence === null || draft.initial.sequence === null) return false;
  return Number(draft.sequence.baselineBooks) !== Number(draft.initial.sequence.baselineBooks)
    || Number(draft.sequence.baselineProgress) !== Number(draft.initial.sequence.baselineProgress);
}

export type EditConfirmAction = 'ARCHIVE' | 'UNARCHIVE' | 'DELETE';

/** 今日页菜单与编辑页归档行共用的说明。 */
export const ARCHIVE_NOTE: string = '不再出现在今日页，历史与统计保留';

export function archiveNote(view: TaskView, today: LocalDate): string {
  if (view.recordCount > 0 && !canDeleteTask(windowOf(view.task), view.recordCount, today)) {
    return `${ARCHIVE_NOTE}；归档后才能删除`;
  }
  return ARCHIVE_NOTE;
}

export function unarchiveNote(view: TaskView, today: LocalDate): string {
  if (isArchivedEdit(view, today)) return '恢复后可改目标等设置';
  return `${monthDay(view.task.archivedFrom as LocalDate)}起归档，那天起可以删除`;
}

export function editConfirmTitle(action: EditConfirmAction, name: string): string {
  if (action === 'DELETE') return `删除「${name}」？`;
  if (action === 'UNARCHIVE') return `取消归档「${name}」？`;
  return `归档「${name}」？`;
}

export function editConfirmButton(action: EditConfirmAction): string {
  if (action === 'DELETE') return '确认删除';
  if (action === 'UNARCHIVE') return '确认恢复';
  return '确认归档';
}

export function deleteRequiresHold(recordCount: number): boolean {
  return recordCount > 0;
}

export function editConfirmNote(action: EditConfirmAction, view: TaskView, archiveDate: LocalDate, today: LocalDate): string {
  if (action === 'DELETE') {
    return view.recordCount === 0 ? '尚无记录，删除后无法恢复' : `${grouped(view.recordCount)} 天的记录将一并删除，无法恢复`;
  }
  if (action === 'UNARCHIVE') return '恢复后将重新出现在今日页';
  const when = archiveDate === today ? '今天起' : (archiveDate === addDays(today, 1) ? '明天起' : `${monthDay(archiveDate)}起`);
  return `${when}不再出现在今日页，历史与统计保留`;
}

export function archiveConfirm(name: string, archivedFrom: LocalDate, today: LocalDate, lastRecordDate: LocalDate | null): string {
  if (archivedFrom === today) return `归档「${name}」？今天起不再出现在今日页，历史与统计保留。`;
  if (archivedFrom === addDays(today, 1)) {
    return lastRecordDate === today ? `归档「${name}」？今天已有记录，明天起不再出现在今日页，历史与统计保留。`
      : `归档「${name}」？明天起不再出现在今日页，历史与统计保留。`;
  }
  return `归档「${name}」？${monthDay(archivedFrom)}起不再出现在今日页，历史与统计保留。`;
}

export function deleteNote(recordCount: number): string {
  return recordCount === 0 ? '这项日课没有记录' : `连同 ${grouped(recordCount)} 天的记录一起删除`;
}

/** 归档已生效的日课只能改名称，编辑页换成只读概要；只安排了以后归档的仍是完整表单。 */
export function isArchivedEdit(view: TaskView, today: LocalDate): boolean {
  return isArchivedBy(windowOf(view.task), today);
}

export function archivedSummary(view: TaskView): string {
  const records = view.recordCount === 0 ? '没有记录' : `记录 ${grouped(view.recordCount)} 天`;
  return `${monthDay(view.task.activeFrom)}开始 · ${monthDay(view.task.archivedFrom as LocalDate)}起归档 · ${records}`;
}

export function editActions(view: TaskView, today: LocalDate): EditActions {
  const scheduled = view.task.archivedFrom !== null;
  const actions: EditActions = {
    archive: !scheduled, unarchive: scheduled, delete: canDeleteTask(windowOf(view.task), view.recordCount, today),
  };
  return actions;
}

function withBaseline(form: SequenceForm, baseline: Baseline): SequenceForm {
  const updated: SequenceForm = {
    name: form.name, scriptureId: form.scriptureId, chapterCount: form.chapterCount, segmentUnit: form.segmentUnit,
    dailyTarget: form.dailyTarget, longGoal: form.longGoal, activeFrom: form.activeFrom,
    baselineBooks: String(baseline.completedBooks), baselineProgress: String(baseline.progressChapters),
    schedule: form.schedule,
  };
  return updated;
}

/** 只确认使用前进度，不把其他尚未保存的字段当成已保存。 */
export function afterBaselineSaved(draft: EditDraft, baseline: Baseline): EditDraft {
  const initial: EditInitial = {
    kind: draft.initial.kind, count: draft.initial.count, recordCount: draft.initial.recordCount,
    sequence: draft.initial.sequence === null ? null : withBaseline(draft.initial.sequence, baseline),
  };
  const updated: EditDraft = {
    initial: initial, count: draft.count, sequence: draft.sequence === null ? null : withBaseline(draft.sequence, baseline),
    goalStart: draft.goalStart, unitConfirmed: draft.unitConfirmed,
  };
  return updated;
}
