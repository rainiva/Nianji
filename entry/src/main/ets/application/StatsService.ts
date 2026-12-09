/**
 * 统计页的只读视图：记录与达标天数、各日课的累计与长期目标、顺序通读的部数与各部完成日期，
 * 以及每部经各段按顺序、固定、自由三种来源的次数。全部由记录现算，不存储、不缓存。
 * 各段三种来源都只计本应用记录的次数，不含使用前累计；只作参考，不能折算成完整部数。
 */
import { dayActual, isArchivedBy, isEffectiveOn, type TaskKind } from '../domain/DailyRecord';
import { goalOn, type GoalVersion } from '../domain/Goals';
import type { LocalDate } from '../domain/LocalDate';
import type { LunarDay } from '../domain/Observances';
import { isPausedOn, isScheduledOn, scheduleOn, type PauseSpan, type ScheduleVersion } from '../domain/Schedule';
import { bookCompletions, chapterVisitCounts, type BookCompletion } from '../domain/Sequential';
import type { ReplacedGoal, YearAmount } from '../domain/LotusPond';
import { countTotal, practiceDayStats, type PracticeDay, type TaskDay } from '../domain/Stats';
import { entriesFrom } from './DailyRecordRepository';
import { freeChapterCounts, freeInstancesByDate } from './FreeChapterRepository';
import type { LunarPort } from './LunarPort';
import { listScriptureIds, type ChapterRecord, type ScriptureRecord } from './ScriptureRepository';
import { requireScripture } from './ScriptureService';
import { readSequence } from './SequenceService';
import type { SettingsService } from './SettingsService';
import type { SqlDatabase, SqlExecutor } from './SqlPort';
import {
  allTasks, goalVersions, longGoalHistory, scheduleVersions, taskPauses,
  type ReplacedLongGoal, type StoredPause, type TaskRecord
} from './TaskRepository';
import { requireTask, windowOf } from './TaskService';

/** 顺序通读的部数与进度。 */
export interface SequenceStats {
  chapterCount: number;
  newBooks: number;              // 本应用记录期间完成的部数
  progressChapters: number;      // 当前一轮已读段数
  nextChapter: number;
  nextChapterTitle: string;
  completions: BookCompletion[]; // 全部完成日期，按部序；是否折叠由展示入口决定。
}

export interface FixedChapterStats {
  scriptureTitle: string;
  ordinal: number;
  unit: string;
}

export interface TaskStats {
  taskId: string;
  name: string;
  kind: TaskKind;
  unit: string;                   // 数量任务的单位；顺序任务取经典的分段单位（累计与长期目标按“部”）
  archived: boolean;              // 今天已不再出现（归档日不晚于今天），收在最后一节
  archivedFrom: LocalDate | null; // 归档日；archived 为真时页面写“某月某日起已归档”
  scriptureId: string | null;     // 顺序通读与固定品所属经典，页面据此放“各品次数”
  baseline: number;               // 数量任务：使用前累计；顺序任务：使用前完成的部数
  total: number;                  // 数量任务（含固定品）：使用前累计 + 各日实际量；顺序任务：完整部数（含使用前）
  longGoal: number | null;        // 与 total 比较
  sequence: SequenceStats | null; // 仅顺序任务
  fixedChapter?: FixedChapterStats; // 固定品的来源身份；不能从可编辑的日课名称推断。
  // 以下供统计页莲池与详情现算（domain/LotusPond）：
  recordedDays: number;           // 这项日课有记录的天数
  recordedDaysThisYear: number;   // 其中今年（今天所在的修习年）的天数
  startAmount: number;            // 使用前的量：数量任务为使用前累计；顺序任务按段数，为使用前部数 × 段数 + 本轮已读段数
  yearAmounts: YearAmount[];      // 本应用记录按修习日所在年份的量，单位同 startAmount，年份升序，只列有记录的年
  monthAmount: number;            // 本应用记录在今天所在修习月的量，单位同 yearAmounts
  replacedGoals: ReplacedGoal[];  // 被替换掉的旧长期目标与替换当天（含）的累计；顺序任务按完整部数
}

/** 某段三种来源的次数。 */
export interface ChapterSources {
  ordinal: number;
  title: string;
  sequential: number; // 顺序通读经过的次数
  fixed: number;      // 固定品记录的次数
  free: number;       // 自由选品的次数
  total: number;      // 三者之和
}

export interface ScriptureStats {
  scriptureId: string;
  title: string;
  segmentUnit: string;
  freeInstances: number;      // 自由品次累计
  chapters: ChapterSources[]; // 按段序，含次数为 0 的段
}

export interface StatsView {
  year: number;                 // 今天所在的修习年，“今年”与年初高度以它为准
  recordedDays: number;
  reachedDays: number;
  tasks: TaskStats[];           // 先列今天仍出现的，再列已归档的，各按用户排定的顺序
  scriptures: ScriptureStats[]; // 按经典列表顺序；只列至少有一种来源次数的经
}

// 一个任务的目标版本、周期版本、暂停区间与各日实际量（修习日 → 当天实际量）。
interface LoadedTask {
  task: TaskRecord;
  versions: GoalVersion[];
  schedules: ScheduleVersion[];
  pauses: PauseSpan[];
  actuals: Map<string, number>;
}

// 一部经各段三种来源的次数，下标为段序减一。
interface SourceCounts {
  scripture: ScriptureRecord;
  sequential: number[];
  fixed: number[];
  free: number[];
}

function zeros(count: number): number[] {
  const values: number[] = [];
  for (let i = 0; i < count; i++) values.push(0);
  return values;
}

async function loadTask(sql: SqlExecutor, task: TaskRecord): Promise<LoadedTask> {
  const actuals = new Map<string, number>();
  for (const dated of await entriesFrom(sql, task.id, task.activeFrom)) actuals.set(dated.date, dayActual(dated.entry));
  const pauses: PauseSpan[] = (await taskPauses(sql, task.id)).map((item: StoredPause): PauseSpan => ({
    startDate: item.startDate, resumeDate: item.resumeDate,
  }));
  const loaded: LoadedTask = {
    task: task,
    versions: await goalVersions(sql, task.id),
    schedules: await scheduleVersions(sql, task.id),
    pauses: pauses,
    actuals: actuals,
  };
  return loaded;
}

// 只需判定有日记录或自由选品的日子：没有任何记录的日子既不算记录天，也不可能达标。
// 每个这样的日子按当天生效的日课、当日目标、重复周期与暂停区间判定；同日农历在本次查询内局部缓存。
function practiceDays(loaded: LoadedTask[], freeByDate: Map<string, number>, lunar: LunarPort): PracticeDay[] {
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
      dates.add(date);
    });
  }
  freeByDate.forEach((count: number, date: string): void => {
    dates.add(date);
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
      const day: TaskDay = {
        target: goal === null ? null : goal.dailyTarget,
        actual: actual === undefined ? null : actual,
        planned: planned,
      };
      tasks.push(day);
    }
    const free = freeByDate.get(date);
    const practice: PracticeDay = { date: date, tasks: tasks, freeChapterInstances: free === undefined ? 0 : free };
    days.push(practice);
  });
  return days;
}

function recordedDaysIn(item: LoadedTask, year: number): number {
  let days = 0;
  item.actuals.forEach((actual: number, date: string): void => {
    if (Number(date.slice(0, 4)) === year) days++;
  });
  return days;
}

// 修习日落在 month（YYYY-MM）里的量。
function amountInMonth(item: LoadedTask, month: string): number {
  let sum = 0;
  item.actuals.forEach((actual: number, date: string): void => {
    if (date.slice(0, 7) === month) sum += actual;
  });
  return sum;
}

// 按修习日所在年份合计，年份升序。
function yearAmountsOf(item: LoadedTask): YearAmount[] {
  const byYear = new Map<number, number>();
  item.actuals.forEach((actual: number, date: string): void => {
    const year = Number(date.slice(0, 4));
    byYear.set(year, (byYear.get(year) ?? 0) + actual);
  });
  const years: YearAmount[] = [];
  byYear.forEach((amount: number, year: number): void => {
    const entry: YearAmount = { year: year, amount: amount };
    years.push(entry);
  });
  return years.sort((a: YearAmount, b: YearAmount): number => a.year - b.year);
}

// 替换当天的累计由 totalThrough 按当前记录现算；补记、删除后结果随之变化。
function replacedGoalsOf(history: ReplacedLongGoal[], totalThrough: (date: LocalDate) => number): ReplacedGoal[] {
  return history.map((old: ReplacedLongGoal): ReplacedGoal => {
    const item: ReplacedGoal = { goal: old.goal, totalOnReplacedDay: totalThrough(old.replacedOn) };
    return item;
  });
}

function actualsOf(item: LoadedTask): number[] {
  const values: number[] = [];
  item.actuals.forEach((actual: number): void => {
    values.push(actual);
  });
  return values;
}

async function taskStats(sql: SqlExecutor, item: LoadedTask, sources: Map<string, SourceCounts>, today: LocalDate): Promise<TaskStats> {
  const task = item.task;
  const definition = task.definition;
  const archived = isArchivedBy(windowOf(task), today);
  if (definition.kind === 'SEQUENTIAL') {
    const snapshot = await readSequence(sql, task);
    const chapters: ChapterRecord[] = snapshot.scripture.chapters;
    const projection = snapshot.projection;
    const counts = sources.get(snapshot.scripture.id) as SourceCounts;
    const visits = chapterVisitCounts(chapters.length, projection);
    for (let i = 0; i < visits.length; i++) counts.sequential[i] += visits[i];
    const sequence: SequenceStats = {
      chapterCount: chapters.length,
      newBooks: projection.newBooksDuringApp,
      progressChapters: projection.progressChapters,
      nextChapter: projection.nextChapter,
      nextChapterTitle: chapters[projection.nextChapter - 1].title,
      completions: bookCompletions(projection),
    };
    const history = await longGoalHistory(sql, task.id);
    const booksThrough = (date: LocalDate): number => definition.baselineBooks +
      sequence.completions.filter((done: BookCompletion): boolean => done.date <= date).length;
    const stats: TaskStats = {
      taskId: task.id, name: definition.name, kind: definition.kind, unit: snapshot.scripture.segmentUnit, archived: archived,
      archivedFrom: task.archivedFrom, scriptureId: snapshot.scripture.id,
      baseline: definition.baselineBooks, total: projection.totalBooks, longGoal: definition.longGoal, sequence: sequence,
      recordedDays: item.actuals.size, recordedDaysThisYear: recordedDaysIn(item, Number(today.slice(0, 4))),
      startAmount: definition.baselineBooks * chapters.length + definition.baselineProgress,
      yearAmounts: yearAmountsOf(item), monthAmount: amountInMonth(item, today.slice(0, 7)), replacedGoals: replacedGoalsOf(history, booksThrough),
    };
    return stats;
  }
  const actuals = actualsOf(item);
  const fixedChapterId = definition.fixedChapterId;
  let fixedChapter: FixedChapterStats | undefined;
  if (fixedChapterId !== null) {
    const counts = sources.get(definition.scriptureId as string) as SourceCounts;
    const chapter = counts.scripture.chapters.find((candidate: ChapterRecord): boolean => candidate.id === fixedChapterId) as ChapterRecord;
    fixedChapter = { scriptureTitle: counts.scripture.title, ordinal: chapter.ordinal, unit: counts.scripture.segmentUnit };
    counts.fixed[chapter.ordinal - 1] += countTotal(0, actuals); // 不含使用前累计
  }
  const history = await longGoalHistory(sql, task.id);
  const totalThrough = (date: LocalDate): number => {
    let sum = definition.baselineQuantity;
    item.actuals.forEach((actual: number, day: string): void => {
      if (day <= date) sum += actual;
    });
    return sum;
  };
  const stats: TaskStats = {
    taskId: task.id, name: definition.name, kind: definition.kind, unit: definition.unit as string, archived: archived,
    archivedFrom: task.archivedFrom, scriptureId: definition.scriptureId,
    baseline: definition.baselineQuantity, total: countTotal(definition.baselineQuantity, actuals), longGoal: definition.longGoal,
    sequence: null, fixedChapter: fixedChapter,
    recordedDays: item.actuals.size, recordedDaysThisYear: recordedDaysIn(item, Number(today.slice(0, 4))),
    startAmount: definition.baselineQuantity,
    yearAmounts: yearAmountsOf(item), monthAmount: amountInMonth(item, today.slice(0, 7)), replacedGoals: replacedGoalsOf(history, totalThrough),
  };
  return stats;
}

function scriptureStats(counts: SourceCounts): ScriptureStats | null {
  const chapters: ChapterSources[] = [];
  let freeInstances = 0;
  let used = false;
  for (let i = 0; i < counts.scripture.chapters.length; i++) {
    const chapter = counts.scripture.chapters[i];
    const total = counts.sequential[i] + counts.fixed[i] + counts.free[i];
    if (total > 0) used = true;
    freeInstances += counts.free[i];
    const row: ChapterSources = {
      ordinal: chapter.ordinal, title: chapter.title,
      sequential: counts.sequential[i], fixed: counts.fixed[i], free: counts.free[i], total: total,
    };
    chapters.push(row);
  }
  if (!used) return null;
  const stats: ScriptureStats = {
    scriptureId: counts.scripture.id, title: counts.scripture.title, segmentUnit: counts.scripture.segmentUnit,
    freeInstances: freeInstances, chapters: chapters,
  };
  return stats;
}

async function buildOverview(sql: SqlExecutor, today: LocalDate, lunar: LunarPort): Promise<StatsView> {
  const loaded: LoadedTask[] = [];
  for (const task of await allTasks(sql)) loaded.push(await loadTask(sql, task));
  const freeByDate = new Map<string, number>();
  for (const dated of await freeInstancesByDate(sql)) freeByDate.set(dated.date, dated.count);
  const days = practiceDayStats(practiceDays(loaded, freeByDate, lunar));

  const scriptureIds = await listScriptureIds(sql);
  const sources = new Map<string, SourceCounts>();
  for (const id of scriptureIds) {
    const scripture = await requireScripture(sql, id);
    const n = scripture.chapters.length;
    const counts: SourceCounts = { scripture: scripture, sequential: zeros(n), fixed: zeros(n), free: zeros(n) };
    sources.set(id, counts);
  }
  const current: TaskStats[] = [];
  const archived: TaskStats[] = [];
  for (const item of loaded) {
    const stats = await taskStats(sql, item, sources, today);
    if (stats.archived) archived.push(stats);
    else current.push(stats);
  }
  for (const free of await freeChapterCounts(sql)) {
    (sources.get(free.scriptureId) as SourceCounts).free[free.ordinal - 1] += free.count;
  }
  const scriptures: ScriptureStats[] = [];
  for (const id of scriptureIds) {
    const stats = scriptureStats(sources.get(id) as SourceCounts);
    if (stats !== null) scriptures.push(stats);
  }
  const view: StatsView = {
    year: Number(today.slice(0, 4)), recordedDays: days.recordedDays, reachedDays: days.reachedDays, tasks: current.concat(archived), scriptures: scriptures,
  };
  return view;
}

// 数据库同一时刻只允许一个事务（见 SqlPort）；页面须串行调用。
export class StatsService {
  private readonly db: SqlDatabase;
  private readonly settings: SettingsService;
  private readonly lunar: LunarPort;

  constructor(db: SqlDatabase, settings: SettingsService, lunar: LunarPort) {
    this.db = db;
    this.settings = settings;
    this.lunar = lunar;
  }

  /**
   * 一项数量日课（含固定品）已保存的累计：使用前累计加各日实际量，与 overview 的 total 同一算法。
   * 记录面板据此用 totalAfterSave 换算“保存后累计”。顺序任务按部数统计，不适用。
   */
  async savedTotal(taskId: string): Promise<number> {
    return this.db.transaction(async (tx): Promise<number> => {
      const task = await requireTask(tx, taskId);
      if (task.definition.kind === 'SEQUENTIAL') throw new Error('Sequential tasks count books, not a quantity total');
      return countTotal(task.definition.baselineQuantity, actualsOf(await loadTask(tx, task)));
    });
  }

  /** 统计页的全部数据（已保存的记录）。整份在一个短事务里读完。 */
  async overview(): Promise<StatsView> {
    const today = await this.settings.today();
    return this.db.transaction(async (tx): Promise<StatsView> => buildOverview(tx, today, this.lunar));
  }
}
