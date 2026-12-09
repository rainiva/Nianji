/**
 * 回顾与报数的只读查询服务（ADR-034）：月度、年度与自定义区间共用同一套现算引擎，不存储缓存。
 */
import { dayActual, isArchivedBy, isEffectiveOn, RuleViolation } from '../domain/DailyRecord';
import { goalOn, type GoalVersion } from '../domain/Goals';
import { isValidLocalDate, type LocalDate } from '../domain/LocalDate';
import type { LunarDay } from '../domain/Observances';
import {
  taskReachedMilestoneInRange, type GoalTargetCandidate, type RangeFreeItem, type RangeMilestone,
  type RangeNoteItem, type RangeReviewView, type RangeTaskItem
} from '../domain/RangeStats';
import { isPausedOn, isScheduledOn, scheduleOn, type PauseSpan, type ScheduleVersion } from '../domain/Schedule';
import { bookCompletions, type BookCompletion } from '../domain/Sequential';
import { practiceDayStats, type PracticeDay, type TaskDay } from '../domain/Stats';
import { listDailyNotesBetween } from './DailyNoteRepository';
import { entriesFrom } from './DailyRecordRepository';
import { freeInstancesByDateBetween, freeScriptureInstancesBetween, type ScriptureRangeInstances } from './FreeChapterRepository';
import type { LunarPort } from './LunarPort';
import { readSequence } from './SequenceService';
import type { SettingsService } from './SettingsService';
import type { SqlDatabase, SqlExecutor } from './SqlPort';
import {
  allTasks, goalVersions, longGoalHistory, scheduleVersions, taskPauses,
  type ReplacedLongGoal, type StoredPause, type TaskRecord
} from './TaskRepository';
import { windowOf } from './TaskService';

export type { RangeFreeItem, RangeMilestone, RangeNoteItem, RangeReviewView, RangeTaskItem } from '../domain/RangeStats';

interface LoadedRangeTask {
  task: TaskRecord;
  versions: GoalVersion[];
  schedules: ScheduleVersion[];
  pauses: PauseSpan[];
  actuals: Map<string, number>;
}

async function loadRangeTask(sql: SqlExecutor, task: TaskRecord): Promise<LoadedRangeTask> {
  const actuals = new Map<string, number>();
  for (const dated of await entriesFrom(sql, task.id, task.activeFrom)) actuals.set(dated.date, dayActual(dated.entry));
  const pauses: PauseSpan[] = (await taskPauses(sql, task.id)).map((item: StoredPause): PauseSpan => ({
    startDate: item.startDate, resumeDate: item.resumeDate,
  }));
  return {
    task: task,
    versions: await goalVersions(sql, task.id),
    schedules: await scheduleVersions(sql, task.id),
    pauses: pauses,
    actuals: actuals,
  };
}

function rangePracticeDays(
  loaded: LoadedRangeTask[],
  freeByDate: Map<string, number>,
  from: LocalDate,
  to: LocalDate,
  lunar: LunarPort
): PracticeDay[] {
  const lunarCache = new Map<string, LunarDay>();
  const lunarOf = (date: LocalDate): LunarDay => {
    const cached = lunarCache.get(date);
    if (cached !== undefined) return cached;
    const computed = lunar.lunarOf(date);
    lunarCache.set(date, computed);
    return computed;
  };
  const dates = new Set<string>();
  for (const item of loaded) {
    item.actuals.forEach((actual: number, date: string): void => {
      if (date >= from && date <= to) dates.add(date);
    });
  }
  freeByDate.forEach((count: number, date: string): void => {
    if (date >= from && date <= to) dates.add(date);
  });
  const days: PracticeDay[] = [];
  dates.forEach((date: string): void => {
    const tasks: TaskDay[] = [];
    for (const item of loaded) {
      if (!isEffectiveOn(windowOf(item.task), date)) continue;
      const goal = goalOn(item.versions, date);
      const actual = item.actuals.get(date);
      const planned = !isPausedOn(item.pauses, date)
        && isScheduledOn(scheduleOn(item.schedules, date), date, lunarOf);
      tasks.push({
        target: goal === null ? null : goal.dailyTarget,
        actual: actual === undefined ? null : actual,
        planned: planned,
      });
    }
    const free = freeByDate.get(date);
    days.push({ date: date, tasks: tasks, freeChapterInstances: free === undefined ? 0 : free });
  });
  return days;
}

function candidatesOf(longGoal: number | null, history: ReplacedLongGoal[]): GoalTargetCandidate[] {
  const list: GoalTargetCandidate[] = [];
  for (const old of history) list.push({ goal: old.goal, replacedOn: old.replacedOn });
  if (longGoal !== null) list.push({ goal: longGoal, replacedOn: null });
  return list;
}

export class ReviewService {
  private readonly db: SqlDatabase;
  private readonly settings: SettingsService;
  private readonly lunar: LunarPort;

  constructor(db: SqlDatabase, settings: SettingsService, lunar: LunarPort) {
    this.db = db;
    this.settings = settings;
    this.lunar = lunar;
  }

  async rangeReview(from: LocalDate, to: LocalDate): Promise<RangeReviewView> {
    if (!isValidLocalDate(from) || !isValidLocalDate(to)) {
      throw new RuleViolation('INVALID_DATE', `Invalid date range: ${from}..${to}`);
    }
    if (from > to) {
      throw new RuleViolation('INVALID_RANGE', 'The range must not end before it starts');
    }
    const today = await this.settings.today();
    return this.db.transaction(async (tx): Promise<RangeReviewView> => {
      const loaded: LoadedRangeTask[] = [];
      for (const task of await allTasks(tx)) loaded.push(await loadRangeTask(tx, task));
      const freeByDate = new Map<string, number>();
      for (const dated of await freeInstancesByDateBetween(tx, from, to)) freeByDate.set(dated.date, dated.count);
      const days = practiceDayStats(rangePracticeDays(loaded, freeByDate, from, to, this.lunar));

      const tasks: RangeTaskItem[] = [];
      const milestones: RangeMilestone[] = [];
      for (const item of loaded) {
        const task = item.task;
        const definition = task.definition;
        const archived = isArchivedBy(windowOf(task), today);
        let rangeSum = 0;
        let rangeDays = 0;
        item.actuals.forEach((actual: number, date: string): void => {
          if (date >= from && date <= to) {
            rangeSum += actual;
            rangeDays++;
          }
        });
        const history = await longGoalHistory(tx, task.id);
        const candidates = candidatesOf(definition.longGoal, history);

        if (definition.kind === 'SEQUENTIAL') {
          const snapshot = await readSequence(tx, task);
          const completions: BookCompletion[] = bookCompletions(snapshot.projection);
          const booksInRange = completions.filter((done: BookCompletion): boolean => done.date >= from && done.date <= to).length;
          if (candidates.length > 0) {
            const booksThrough = (date: LocalDate): number => definition.baselineBooks
              + completions.filter((done: BookCompletion): boolean => done.date <= date).length;
            if (taskReachedMilestoneInRange(from, to, candidates, booksThrough)) {
              milestones.push({ taskId: task.id, name: definition.name });
            }
          }
          if (rangeDays > 0) {
            tasks.push({
              taskId: task.id,
              name: definition.name,
              kind: 'SEQUENTIAL',
              unit: snapshot.scripture.segmentUnit,
              archived: archived,
              total: rangeSum,
              recordedDays: rangeDays,
              booksCompleted: booksInRange,
              chaptersRead: rangeSum,
            });
          }
        } else {
          if (candidates.length > 0) {
            const totalThrough = (date: LocalDate): number => {
              let sum = definition.baselineQuantity;
              item.actuals.forEach((actual: number, day: string): void => {
                if (day <= date) sum += actual;
              });
              return sum;
            };
            if (taskReachedMilestoneInRange(from, to, candidates, totalThrough)) {
              milestones.push({ taskId: task.id, name: definition.name });
            }
          }
          if (rangeDays > 0) {
            tasks.push({
              taskId: task.id,
              name: definition.name,
              kind: 'COUNT',
              unit: definition.unit as string,
              archived: archived,
              total: rangeSum,
              recordedDays: rangeDays,
              booksCompleted: 0,
              chaptersRead: 0,
            });
          }
        }
      }

      const freeScriptures: RangeFreeItem[] = (await freeScriptureInstancesBetween(tx, from, to))
        .map((row: ScriptureRangeInstances): RangeFreeItem => ({
          scriptureId: row.scriptureId,
          title: row.title,
          segmentUnit: row.segmentUnit,
          instances: row.instances,
        }));
      const notes: RangeNoteItem[] = await listDailyNotesBetween(tx, from, to);

      const view: RangeReviewView = {
        from: from,
        to: to,
        recordedDays: days.recordedDays,
        reachedDays: days.reachedDays,
        milestones: milestones,
        tasks: tasks,
        freeScriptures: freeScriptures,
        notes: notes,
      };
      return view;
    });
  }
}
