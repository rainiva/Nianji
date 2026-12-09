/**
 * 任务的唯一写者：创建、修改资料、排序、改目标、调整开始日期、归档、取消归档与删除。
 * 规则来自 domain（TaskRules、Goals、Scripture、DailyRecord），每个写操作一个事务。
 * 顺序任务的基线修改会改变历史推定，归 SequenceService（计划 B3），这里不提供。
 */
import { isArchivedBy, normalizeEntry, RuleViolation, type TaskKind, type TaskWindow } from '../domain/DailyRecord';
import { goalChangeEffects, rebaseGoalVersions, validateGoalVersion, type GoalVersion, type SubtaskPlan } from '../domain/Goals';
import { addDays, type LocalDate } from '../domain/LocalDate';
import {
  checkPauseInput, rebaseScheduleVersions, scheduleChangeEffects, scheduleOn, validatePauseSpans, validateScheduleSpec,
  type PauseSpan, type ScheduleSpec, type ScheduleVersion
} from '../domain/Schedule';
import type { ScriptureSpec } from '../domain/Scripture';
import {
  checkActiveFromChange, checkArchiveDate, checkStartDate, checkTaskDeletable, validateTaskDefinition, type TaskDefinition
} from '../domain/TaskRules';
import type { Clock } from './Clock';
import { deleteAllTaskRecords, entriesFrom, recordSpan } from './DailyRecordRepository';
import type { IdGenerator } from './Ids';
import { createScriptureIn, requireScripture } from './ScriptureService';
import type { SettingsService } from './SettingsService';
import type { SqlDatabase, SqlExecutor } from './SqlPort';
import {
  allTasks, deleteGoalVersion, deleteGoalVersions, deleteLongGoalHistory, deleteScheduleVersion, deleteScheduleVersions,
  deleteTaskPauseRow, deleteTaskPauses, deleteTaskRow, findTask, goalVersions, insertGoalVersion, insertLongGoalHistory,
  insertScheduleVersion, insertTask, insertTaskPause, moveGoalVersion, moveScheduleVersion, nextSortOrder,
  replaceGoalVersion, replaceScheduleVersion, scheduleVersions, setActiveFrom, setArchivedFrom, setSortOrder, taskPauses,
  updateTaskDetails, updateTaskPause, type StoredPause, type TaskRecord
} from './TaskRepository';

/** key 为 null 表示新加的子项，由服务分配稳定键；已有子项沿用原键。 */
export interface SubtaskInput {
  key: string | null;
  name: string;
  target: number;
}

export interface GoalInput {
  dailyTarget: number | null;
  subtasks: SubtaskInput[];
}

export interface NewTask {
  definition: TaskDefinition;
  activeFrom: LocalDate;
  goal: GoalInput;
  /** 可选重复周期；缺省或 EVERY_DAY 时无需写 task_schedule_version 首行。 */
  schedule?: ScheduleSpec;
  /** 顺序通读当场新建经典时提供，与任务同一事务写入；此时 definition.scriptureId 为 null。 */
  newScripture: ScriptureSpec | null;
}

/** 创建后可直接修改的资料；顺序任务的 unit 为 null、baselineQuantity 为 0。 */
export interface TaskDetails {
  name: string;
  unit: string | null;
  longGoal: number | null;
  baselineQuantity: number;
}

export interface TaskView {
  task: TaskRecord;
  goals: GoalVersion[]; // 按生效日升序
  schedules: ScheduleVersion[]; // 按生效日升序
  currentSchedule: ScheduleSpec; // 今天生效的重复周期
  pendingSchedule: ScheduleVersion | null; // 尚未生效的未来重复周期（effectiveFrom > today）
  activePause: PauseSpan | null; // 当前生效或待生效的未结束暂停
  recordCount: number;  // 为 0 时编辑页才显示“删除”
  lastRecordDate: LocalDate | null; // 默认归档日由此推出
}

/** 改目标或改周期默认从明天起生效，用户确认后可从今天起。 */
export type GoalStart = 'TODAY' | 'TOMORROW';

export interface GoalChange {
  goal: GoalInput;
  start: GoalStart;
}

export interface ScheduleChangeInput {
  spec: ScheduleSpec;
  start: GoalStart;
}

/** 编辑页一次保存的内容；goal、schedule、activeFrom 为 null/undefined 表示不改。 */
export interface TaskEdit {
  details: TaskDetails;
  activeFrom: LocalDate | null;
  goal: GoalChange | null;
  schedule?: ScheduleChangeInput | null;
}

export async function requireTask(sql: SqlExecutor, id: string): Promise<TaskRecord> {
  const task = await findTask(sql, id);
  if (task === null) throw new RuleViolation('TASK_NOT_FOUND', `Task ${id} does not exist`);
  return task;
}

export function windowOf(task: TaskRecord): TaskWindow {
  const window: TaskWindow = { kind: task.definition.kind, activeFrom: task.activeFrom, archivedFrom: task.archivedFrom };
  return window;
}

/**
 * 新目标从生效日起取代所有更晚的版本，所以生效日及以后的已有记录都须能按新配置保存（例如分项的键仍在新配置里）。
 * 通常只有今天可能已有记录；日界改晚后“今天”会回退一天，原先那天的记录就落在“明天”。
 */
async function checkRecordsFit(sql: SqlExecutor, task: TaskRecord, version: GoalVersion): Promise<void> {
  for (const dated of await entriesFrom(sql, task.id, version.effectiveFrom)) {
    try {
      normalizeEntry(windowOf(task), version, dated.entry);
    } catch (error) {
      if (error instanceof RuleViolation) {
        const reason = (error as RuleViolation).code;
        throw new RuleViolation('RECORDS_INCOMPATIBLE', `The record on ${dated.date} does not fit the new goal (${reason})`);
      }
      throw error as Error;
    }
  }
}

/** 所选经典的段数；固定品的品须属于该经。没有经典时为 null。 */
async function chapterCountFor(sql: SqlExecutor, definition: TaskDefinition): Promise<number | null> {
  if (definition.scriptureId === null) return null;
  const scripture = await requireScripture(sql, definition.scriptureId);
  const chapterId = definition.fixedChapterId;
  if (chapterId !== null && !scripture.chapters.some((chapter): boolean => chapter.id === chapterId)) {
    throw new RuleViolation('CHAPTER_NOT_FOUND', `Chapter ${chapterId} is not part of scripture ${scripture.id}`);
  }
  return scripture.chapters.length;
}

function withScripture(definition: TaskDefinition, scriptureId: string): TaskDefinition {
  const copy: TaskDefinition = {
    kind: definition.kind,
    name: definition.name,
    unit: definition.unit,
    scriptureId: scriptureId,
    fixedChapterId: definition.fixedChapterId,
    baselineQuantity: definition.baselineQuantity,
    baselineBooks: definition.baselineBooks,
    baselineProgress: definition.baselineProgress,
    longGoal: definition.longGoal,
  };
  return copy;
}

function withDetails(definition: TaskDefinition, details: TaskDetails): TaskDefinition {
  const copy: TaskDefinition = {
    kind: definition.kind,
    name: details.name,
    unit: details.unit,
    scriptureId: definition.scriptureId,
    fixedChapterId: definition.fixedChapterId,
    baselineQuantity: details.baselineQuantity,
    baselineBooks: definition.baselineBooks,
    baselineProgress: definition.baselineProgress,
    longGoal: details.longGoal,
  };
  return copy;
}

export class TaskService {
  private readonly db: SqlDatabase;
  private readonly ids: IdGenerator;
  private readonly clock: Clock;
  private readonly settings: SettingsService;

  constructor(db: SqlDatabase, ids: IdGenerator, clock: Clock, settings: SettingsService) {
    this.db = db;
    this.ids = ids;
    this.clock = clock;
    this.settings = settings;
  }

  /** 任务与首个目标版本（生效日为开始日期）同一事务写入；顺序通读可当场新建经典。 */
  async createTask(input: NewTask): Promise<string> {
    checkStartDate(input.activeFrom, await this.settings.today());
    const nowMs = this.clock.epochMs();
    const taskId = this.ids.next();
    await this.db.transaction(async (tx): Promise<void> => {
      let definition = input.definition;
      if (input.newScripture !== null) {
        if (definition.kind !== 'SEQUENTIAL' || definition.scriptureId !== null) {
          throw new RuleViolation('NEW_SCRIPTURE_NOT_ALLOWED', 'Only a sequential task without a chosen scripture can create one');
        }
        const created = await createScriptureIn(tx, this.ids, input.newScripture, nowMs);
        definition = withScripture(definition, created.id);
      }
      const valid = validateTaskDefinition(definition, await chapterCountFor(tx, definition));
      const goal = this.goalVersion(valid.kind, input.activeFrom, input.goal);
      const schedule = input.schedule === undefined ? null : validateScheduleSpec(input.schedule);
      await insertTask(tx, taskId, valid, input.activeFrom, await nextSortOrder(tx), nowMs);
      await insertGoalVersion(tx, this.ids.next(), taskId, goal, nowMs);
      if (schedule !== null && schedule.kind !== 'EVERY_DAY') {
        await insertScheduleVersion(tx, this.ids.next(), taskId, input.activeFrom, schedule, nowMs);
      }
    });
    return taskId;
  }

  async getTask(id: string): Promise<TaskView> {
    const today = await this.settings.today();
    const task = await requireTask(this.db, id);
    const span = await recordSpan(this.db, id);
    const schedules = await scheduleVersions(this.db, id);
    const pauses = await taskPauses(this.db, id);
    const openPause = this.findOpenPause(pauses, today);
    let pendingSchedule: ScheduleVersion | null = null;
    for (const version of schedules) {
      if (version.effectiveFrom > today) pendingSchedule = version;
    }
    const view: TaskView = {
      task: task,
      goals: await goalVersions(this.db, id),
      schedules: schedules,
      currentSchedule: scheduleOn(schedules, today),
      pendingSchedule: pendingSchedule,
      activePause: openPause === null ? null : { startDate: openPause.startDate, resumeDate: openPause.resumeDate },
      recordCount: span.count,
      lastRecordDate: span.last,
    };
    return view;
  }

  /** 全部任务（含已归档），按用户排定的顺序。 */
  async listTasks(): Promise<TaskRecord[]> {
    return allTasks(this.db);
  }

  /** 改名称、单位、长期目标与数量任务的基线；已有记录时改单位由界面先提示。 */
  async updateDetails(id: string, details: TaskDetails): Promise<void> {
    const today = await this.settings.today();
    const nowMs = this.clock.epochMs();
    await this.db.transaction(async (tx): Promise<void> => {
      await this.applyDetails(tx, await requireTask(tx, id), details, today, nowMs);
    });
  }

  /**
   * 编辑页一次保存：详情、开始日期、新目标在同一事务内依次写入，任何一步被拒整笔回滚。
   * 先改开始日期再改目标，目标的生效日检查以新的开始日期为准。顺序通读的使用前进度不在此，走 SequenceService 的预览。
   */
  async editTask(id: string, edit: TaskEdit): Promise<void> {
    const today = await this.settings.today();
    const nowMs = this.clock.epochMs();
    await this.db.transaction(async (tx): Promise<void> => {
      await this.applyDetails(tx, await requireTask(tx, id), edit.details, today, nowMs);
      if (edit.activeFrom !== null) {
        await this.applyActiveFrom(tx, await requireTask(tx, id), edit.activeFrom, today, nowMs);
      }
      if (edit.goal !== null) {
        const effectiveFrom = edit.goal.start === 'TODAY' ? today : addDays(today, 1);
        await this.applyGoal(tx, await requireTask(tx, id), edit.goal.goal, effectiveFrom, nowMs);
      }
      if (edit.schedule !== undefined && edit.schedule !== null) {
        const effectiveFrom = edit.schedule.start === 'TODAY' ? today : addDays(today, 1);
        await this.applySchedule(tx, await requireTask(tx, id), edit.schedule.spec, effectiveFrom, today, nowMs);
      }
    });
  }

  /** orderedIds 须恰好是全部任务（含已归档）的一个排列，否则说明列表已变，需重新加载。 */
  async reorderTasks(orderedIds: string[]): Promise<void> {
    await this.db.transaction(async (tx): Promise<void> => {
      const current = (await allTasks(tx)).map((task): string => task.id);
      const same = orderedIds.length === current.length && new Set<string>(orderedIds).size === current.length &&
        current.every((id): boolean => orderedIds.includes(id));
      if (!same) throw new RuleViolation('TASK_LIST_CHANGED', 'The task list has changed; reload and arrange again');
      for (let index = 0; index < orderedIds.length; index++) await setSortOrder(tx, orderedIds[index], index);
    });
  }

  /**
   * 设定新的每日目标。同一生效日再改即覆盖；更晚、尚未生效的版本以这次修改为准删除。
   * 生效日及以后的已有记录须符合新配置，否则整笔拒绝（RECORDS_INCOMPATIBLE），不改写已有记录。
   */
  async changeGoal(id: string, goal: GoalInput, start: GoalStart): Promise<void> {
    const today = await this.settings.today();
    const effectiveFrom = start === 'TODAY' ? today : addDays(today, 1);
    const nowMs = this.clock.epochMs();
    await this.db.transaction(async (tx): Promise<void> => {
      await this.applyGoal(tx, await requireTask(tx, id), goal, effectiveFrom, nowMs);
    });
  }

  /** 设定新的重复周期；同日覆盖、删更晚未生效版，已生效归档日课拒绝修改。 */
  async changeSchedule(id: string, spec: ScheduleSpec, start: GoalStart): Promise<void> {
    const today = await this.settings.today();
    const effectiveFrom = start === 'TODAY' ? today : addDays(today, 1);
    const nowMs = this.clock.epochMs();
    await this.db.transaction(async (tx): Promise<void> => {
      await this.applySchedule(tx, await requireTask(tx, id), spec, effectiveFrom, today, nowMs);
    });
  }

  /** 设置或更新当前/待生效暂停；保留所有已结束历史暂停并校验区间互不重叠。 */
  async pauseTask(id: string, startDate: LocalDate, resumeDate: LocalDate | null): Promise<void> {
    const today = await this.settings.today();
    checkPauseInput(startDate, resumeDate, today);
    const nowMs = this.clock.epochMs();
    await this.db.transaction(async (tx): Promise<void> => {
      const task = await requireTask(tx, id);
      if (isArchivedBy(windowOf(task), today)) {
        throw new RuleViolation('TASK_ARCHIVED', 'Archived tasks cannot be paused');
      }
      const existing = await taskPauses(tx, id);
      const open = this.findOpenPause(existing, today);
      const nextSpan: PauseSpan = { startDate: startDate, resumeDate: resumeDate };
      const merged: PauseSpan[] = [];
      for (const item of existing) {
        if (open !== null && item.id === open.id) continue;
        merged.push({ startDate: item.startDate, resumeDate: item.resumeDate });
      }
      merged.push(nextSpan);
      validatePauseSpans(merged);
      if (open !== null) await updateTaskPause(tx, open.id, nextSpan, nowMs);
      else await insertTaskPause(tx, this.ids.next(), id, nextSpan, nowMs);
    });
  }

  /** 立即恢复日课：start_date >= today 直接删行，start_date < today 截断为 today 保留历史段。 */
  async resumeTask(id: string): Promise<void> {
    const today = await this.settings.today();
    const nowMs = this.clock.epochMs();
    await this.db.transaction(async (tx): Promise<void> => {
      const task = await requireTask(tx, id);
      if (isArchivedBy(windowOf(task), today)) {
        throw new RuleViolation('TASK_ARCHIVED', 'Archived tasks cannot be resumed from pause');
      }
      const open = this.findOpenPause(await taskPauses(tx, id), today);
      if (open === null) return;
      if (open.startDate >= today) {
        await deleteTaskPauseRow(tx, open.id);
      } else {
        await updateTaskPause(tx, open.id, { startDate: open.startDate, resumeDate: today }, nowMs);
      }
    });
  }

  /** 取消尚未生效的未来暂停（startDate > today）；无待生效暂停时幂等返回。 */
  async cancelPause(id: string): Promise<void> {
    const today = await this.settings.today();
    await this.db.transaction(async (tx): Promise<void> => {
      const task = await requireTask(tx, id);
      if (isArchivedBy(windowOf(task), today)) {
        throw new RuleViolation('TASK_ARCHIVED', 'Archived tasks cannot cancel pause');
      }
      const open = this.findOpenPause(await taskPauses(tx, id), today);
      if (open !== null && open.startDate > today) {
        await deleteTaskPauseRow(tx, open.id);
      }
    });
  }

  /** 开始日期可提前，可推后到第一条记录当天，不晚于今天；目标版本按 rebaseGoalVersions 同一事务调整。 */
  async changeActiveFrom(id: string, newActiveFrom: LocalDate): Promise<void> {
    const today = await this.settings.today();
    const nowMs = this.clock.epochMs();
    await this.db.transaction(async (tx): Promise<void> => {
      await this.applyActiveFrom(tx, await requireTask(tx, id), newActiveFrom, today, nowMs);
    });
  }

  /** 归档日当天起不再出现；须晚于最后一条记录。 */
  async archiveTask(id: string, archivedFrom: LocalDate): Promise<void> {
    const nowMs = this.clock.epochMs();
    await this.db.transaction(async (tx): Promise<void> => {
      const task = await requireTask(tx, id);
      checkArchiveDate(windowOf(task), archivedFrom, (await recordSpan(tx, id)).last);
      await setArchivedFrom(tx, id, archivedFrom, nowMs);
    });
  }

  async unarchiveTask(id: string): Promise<void> {
    const nowMs = this.clock.epochMs();
    await this.db.transaction(async (tx): Promise<void> => {
      await requireTask(tx, id);
      await setArchivedFrom(tx, id, null, nowMs);
    });
  }

  /**
   * 从未记录过的，或已归档的任务可以删除。同一事务里依次删除日记录与子项明细、目标版本、
   * 长期目标历史，最后删任务（结构不用级联，ADR-022）。
   */
  async deleteTask(id: string): Promise<void> {
    const today = await this.settings.today();
    await this.db.transaction(async (tx): Promise<void> => {
      const task = await requireTask(tx, id);
      checkTaskDeletable(windowOf(task), (await recordSpan(tx, id)).count, today);
      await deleteAllTaskRecords(tx, id);
      await deleteGoalVersions(tx, id);
      await deleteLongGoalHistory(tx, id);
      await deleteScheduleVersions(tx, id);
      await deleteTaskPauses(tx, id);
      await deleteTaskRow(tx, id);
    });
  }

  /** 长期目标换掉（改成别的数或清空）时，同一事务里记下旧目标，供统计页现算“圆满过”（ADR-029）。 */
  private async applyDetails(
    tx: SqlExecutor, task: TaskRecord, details: TaskDetails, today: LocalDate, nowMs: number
  ): Promise<void> {
    const definition = withDetails(task.definition, details);
    const valid = validateTaskDefinition(definition, await chapterCountFor(tx, definition));
    const previous = task.definition.longGoal;
    if (previous !== null && previous !== valid.longGoal) {
      await insertLongGoalHistory(tx, this.ids.next(), task.id, previous, today, nowMs);
    }
    await updateTaskDetails(tx, task.id, valid, nowMs);
  }

  private async applyActiveFrom(
    tx: SqlExecutor, task: TaskRecord, newActiveFrom: LocalDate, today: LocalDate, nowMs: number
  ): Promise<void> {
    if (newActiveFrom === task.activeFrom) return;
    checkActiveFromChange(windowOf(task), newActiveFrom, (await recordSpan(tx, task.id)).first, today);
    const rebase = rebaseGoalVersions(await goalVersions(tx, task.id), newActiveFrom);
    for (const date of rebase.dropped) await deleteGoalVersion(tx, task.id, date);
    if (rebase.moved !== null) await moveGoalVersion(tx, task.id, rebase.moved.from, rebase.moved.to);
    const scheduleRebase = rebaseScheduleVersions(await scheduleVersions(tx, task.id), task.activeFrom, newActiveFrom);
    for (const date of scheduleRebase.dropped) await deleteScheduleVersion(tx, task.id, date);
    if (scheduleRebase.moved !== null) await moveScheduleVersion(tx, task.id, scheduleRebase.moved.from, scheduleRebase.moved.to);
    await setActiveFrom(tx, task.id, newActiveFrom, nowMs);
  }

  private async applyGoal(
    tx: SqlExecutor, task: TaskRecord, goal: GoalInput, effectiveFrom: LocalDate, nowMs: number
  ): Promise<void> {
    const version = this.goalVersion(task.definition.kind, effectiveFrom, goal);
    await checkRecordsFit(tx, task, version);
    const change = goalChangeEffects(await goalVersions(tx, task.id), effectiveFrom);
    for (const date of change.dropped) await deleteGoalVersion(tx, task.id, date);
    if (change.overwrite) {
      await replaceGoalVersion(tx, task.id, version);
    } else {
      await insertGoalVersion(tx, this.ids.next(), task.id, version, nowMs);
    }
  }

  private async applySchedule(
    tx: SqlExecutor, task: TaskRecord, spec: ScheduleSpec, effectiveFrom: LocalDate, today: LocalDate, nowMs: number
  ): Promise<void> {
    if (isArchivedBy(windowOf(task), today)) {
      throw new RuleViolation('TASK_ARCHIVED', 'Archived tasks cannot change schedule');
    }
    const valid = validateScheduleSpec(spec);
    const change = scheduleChangeEffects(await scheduleVersions(tx, task.id), effectiveFrom);
    for (const date of change.dropped) await deleteScheduleVersion(tx, task.id, date);
    if (change.overwrite) {
      await replaceScheduleVersion(tx, task.id, effectiveFrom, valid);
    } else {
      await insertScheduleVersion(tx, this.ids.next(), task.id, effectiveFrom, valid, nowMs);
    }
  }

  private findOpenPause(pauses: StoredPause[], today: LocalDate): StoredPause | null {
    for (let i = pauses.length - 1; i >= 0; i--) {
      const item = pauses[i];
      if (item.resumeDate === null || item.resumeDate > today) return item;
    }
    return null;
  }

  private goalVersion(kind: TaskKind, effectiveFrom: LocalDate, goal: GoalInput): GoalVersion {
    const subtasks = goal.subtasks.map((subtask): SubtaskPlan => {
      const plan: SubtaskPlan = { key: subtask.key ?? this.ids.next(), name: subtask.name.trim(), target: subtask.target };
      return plan;
    });
    const version: GoalVersion = { effectiveFrom: effectiveFrom, dailyTarget: goal.dailyTarget, subtasks: subtasks };
    validateGoalVersion(version, kind);
    return version;
  }
}
