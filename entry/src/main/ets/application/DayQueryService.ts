/**
 * 今日页与历史页某一天的只读视图：当天生效的日课（含当天仍生效、后来归档的，按用户排定的顺序）、
 * 各自当日目标与记录、顺序任务的推定品目与当前进度，以及当天的自由选品。今日页就是“今天”这一天，与历史页共用。
 * 全部由记录现算，不存储；写入一律经各自的记录服务。
 */
import { dayActual, isArchivedBy, isEffectiveOn, RuleViolation, type TaskKind } from '../domain/DailyRecord';
import { dayStatus, goalOn, type DayStatus, type GoalVersion, type SubtaskPlan } from '../domain/Goals';
import { isValidLocalDate, type LocalDate } from '../domain/LocalDate';
import type { LunarDay } from '../domain/Observances';
import { isPausedOn, isScheduledOn, scheduleOn, type PauseSpan, type ScheduleSpec } from '../domain/Schedule';
import type { AnchorConflict, DayProjection } from '../domain/Sequential';
import { todaySummary, type TaskDay, type TodaySummary } from '../domain/Stats';
import { findDailyNote } from './DailyNoteRepository';
import { findRecord, recordDatesBetween, subtaskDetails, type SubtaskDetail } from './DailyRecordRepository';
import {
  findFreeDay, freeDayDatesBetween, freeDayScripturesOn, type StoredFreeDay, type StoredFreeItem
} from './FreeChapterRepository';
import type { LunarPort } from './LunarPort';
import type { RowVersion } from './RowVersion';
import type { ChapterRecord } from './ScriptureRepository';
import { requireScripture } from './ScriptureService';
import { readSequence, type SequenceSnapshot } from './SequenceService';
import type { SqlQuery, SqlReadDatabase } from './SqlPort';
import { allTasks, goalVersions, scheduleVersions, taskPauses, type StoredPause, type TaskRecord } from './TaskRepository';
import { windowOf } from './TaskService';

export type RecordMode = 'DIRECT' | 'SUBTASK' | 'SEQUENTIAL';

/** 当日配置的一个子项。 */
export interface SubtaskLine {
  key: string;
  name: string;          // 有记录时取保存时的名称快照，否则取当日配置里的名称
  target: number;
  actual: number | null; // 该子项当天的量；当天没有分项记录或该项没填为 null
}

/** 顺序任务在所查这天推定读到的段。 */
export interface SequenceDayView {
  quantity: number;
  startChapter: number;
  chapterTitles: string[]; // 当天全部推定品目，跨部时保留重复
  booksCompletedOnDay: number;
}

/** 顺序任务读到哪里了（按全部记录推定），以及所查这天的推定品目。 */
export interface SequenceStateView {
  chapterCount: number;
  baselineBooks: number;
  totalBooks: number;
  progressChapters: number;
  nextChapter: number;
  nextChapterTitle: string;
  conflicts: AnchorConflict[];   // 非空表示记录前后对不上，顺序修改会被拒绝；页面据此列出是哪几天
  day: SequenceDayView | null;   // 所查这天没有记录为 null
}

/** 固定品绑定的经与品。 */
export interface FixedChapterView {
  scriptureTitle: string;
  segmentUnit: string;
  ordinal: number;
  title: string;
}

export type OffPlanReason = 'SCHEDULE' | 'PAUSED';

export interface DayTask {
  taskId: string;
  name: string;
  kind: TaskKind;
  unit: string;                 // 数量任务的单位；顺序任务取经典的分段单位
  archived: boolean;            // 今天起已不再出现（归档日不晚于今天）；历史页标“已归档”
  planned: boolean;             // 当天是否在重复周期内且未暂停
  offPlanReason: OffPlanReason | null; // 不在计划内的原因；既暂停又不在周期内时优先为 PAUSED
  schedule: ScheduleSpec;       // 当天生效的重复周期
  pause: PauseSpan | null;      // 若当天处于暂停中，返回命中的暂停区间
  target: number | null;        // 当日生效的目标
  subtasks: SubtaskLine[];      // 当日配置的子项，按配置顺序；没有子任务为空
  mode: RecordMode | null;      // 当天记录的方式；未记录为 null
  actual: number | null;        // 当天实际量；未记录为 null（不是 0）
  status: DayStatus;
  version: RowVersion | null;   // 数量与固定品已有记录时修改须带回；顺序任务经预览确认，为 null
  scriptureId: string | null;            // 顺序任务与固定品所属的经典；普通数量任务为 null
  fixedChapter: FixedChapterView | null; // 仅固定品
  sequence: SequenceStateView | null; // 仅顺序任务
}

export interface FreeItemLine {
  chapterId: string;
  ordinal: number;
  title: string;
  repeatCount: number;
}

export interface FreeDayLine {
  scriptureId: string;
  title: string;
  segmentUnit: string;
  version: RowVersion;    // 修改或删除时带回
  items: FreeItemLine[];  // 按段序
  instances: number;      // 品次之和
}

export interface DayView {
  date: LocalDate;
  tasks: DayTask[];
  freeDays: FreeDayLine[];
  summary: TodaySummary;  // 只算日课，不含自由选品
  note?: string | null;   // 当日一行回向与备注；无内容为 null
}

function subtaskLines(goal: GoalVersion | null, details: SubtaskDetail[]): SubtaskLine[] {
  if (goal === null) return [];
  const saved = new Map<string, SubtaskDetail>();
  for (const detail of details) saved.set(detail.key, detail);
  return goal.subtasks.map((plan: SubtaskPlan): SubtaskLine => {
    const detail = saved.get(plan.key);
    const line: SubtaskLine = {
      key: plan.key,
      name: detail === undefined ? plan.name : detail.title,
      target: plan.target,
      actual: detail === undefined ? null : detail.quantity,
    };
    return line;
  });
}

function sequenceView(sequence: SequenceSnapshot, date: LocalDate): SequenceStateView {
  const chapters: ChapterRecord[] = sequence.scripture.chapters;
  const projection = sequence.projection;
  const projected = projection.days.find((day: DayProjection): boolean => day.date === date);
  let day: SequenceDayView | null = null;
  if (projected !== undefined) {
    const view: SequenceDayView = {
      quantity: projected.quantity,
      startChapter: projected.startChapter,
      chapterTitles: projected.chapterPreview.map((ordinal: number): string => chapters[ordinal - 1].title),
      booksCompletedOnDay: projected.booksCompletedOnDay,
    };
    day = view;
  }
  const state: SequenceStateView = {
    chapterCount: chapters.length,
    baselineBooks: sequence.history.baseline.completedBooks,
    totalBooks: projection.totalBooks,
    progressChapters: projection.progressChapters,
    nextChapter: projection.nextChapter,
    nextChapterTitle: chapters[projection.nextChapter - 1].title,
    conflicts: sequence.conflicts,
    day: day,
  };
  return state;
}

async function dayTask(
  sql: SqlQuery, task: TaskRecord, date: LocalDate, today: LocalDate, lunarOf: (d: LocalDate) => LunarDay
): Promise<DayTask> {
  const goal = goalOn(await goalVersions(sql, task.id), date);
  const target = goal === null ? null : goal.dailyTarget;
  const schedules = await scheduleVersions(sql, task.id);
  const schedule = scheduleOn(schedules, date);
  const pauses: PauseSpan[] = (await taskPauses(sql, task.id)).map((item: StoredPause): PauseSpan => ({
    startDate: item.startDate, resumeDate: item.resumeDate,
  }));
  let activePause: PauseSpan | null = null;
  for (const item of pauses) {
    if (item.startDate <= date && (item.resumeDate === null || date < item.resumeDate)) {
      activePause = item;
      break;
    }
  }
  const paused = activePause !== null || isPausedOn(pauses, date);
  const scheduled = isScheduledOn(schedule, date, lunarOf);
  const planned = !paused && scheduled;
  const offPlanReason: OffPlanReason | null = paused ? 'PAUSED' : (scheduled ? null : 'SCHEDULE');
  const record = await findRecord(sql, task.id, date);
  const actual = record === null ? null : dayActual(record.entry);
  const details = record !== null && record.entry.mode === 'SUBTASK' ? await subtaskDetails(sql, record.id) : [];
  const sequential = task.definition.kind === 'SEQUENTIAL';
  let unit = task.definition.unit as string;
  let sequence: SequenceStateView | null = null;
  if (sequential) {
    const snapshot = await readSequence(sql, task);
    unit = snapshot.scripture.segmentUnit;
    sequence = sequenceView(snapshot, date);
  }
  let fixedChapter: FixedChapterView | null = null;
  const fixedId = task.definition.fixedChapterId;
  if (fixedId !== null) {
    const scripture = await requireScripture(sql, task.definition.scriptureId as string);
    // 固定品的品由外键保证属于这部经。
    const chapter = scripture.chapters.find((item: ChapterRecord): boolean => item.id === fixedId) as ChapterRecord;
    const view: FixedChapterView = {
      scriptureTitle: scripture.title, segmentUnit: scripture.segmentUnit, ordinal: chapter.ordinal, title: chapter.title,
    };
    fixedChapter = view;
  }
  let version: RowVersion | null = null;
  if (record !== null && !sequential) {
    const rowVersion: RowVersion = { id: record.id, revision: record.revision };
    version = rowVersion;
  }
  const view: DayTask = {
    taskId: task.id,
    name: task.definition.name,
    kind: task.definition.kind,
    unit: unit,
    archived: isArchivedBy(windowOf(task), today),
    planned: planned,
    offPlanReason: offPlanReason,
    schedule: schedule,
    pause: activePause,
    target: target,
    subtasks: subtaskLines(goal, details),
    mode: record === null ? null : record.entry.mode,
    actual: actual,
    status: dayStatus(actual, target),
    version: version,
    scriptureId: task.definition.scriptureId,
    fixedChapter: fixedChapter,
    sequence: sequence,
  };
  return view;
}

async function freeDayLines(sql: SqlQuery, date: LocalDate): Promise<FreeDayLine[]> {
  const lines: FreeDayLine[] = [];
  for (const scriptureId of await freeDayScripturesOn(sql, date)) {
    const scripture = await requireScripture(sql, scriptureId);
    // 同一事务内刚列出的汇总必然存在。
    const day = await findFreeDay(sql, scriptureId, date) as StoredFreeDay;
    let instances = 0;
    const items = day.items.map((item: StoredFreeItem): FreeItemLine => {
      instances += item.repeatCount;
      const line: FreeItemLine = {
        chapterId: item.chapterId,
        ordinal: item.ordinal,
        title: scripture.chapters[item.ordinal - 1].title,
        repeatCount: item.repeatCount,
      };
      return line;
    });
    const line: FreeDayLine = {
      scriptureId: scriptureId,
      title: scripture.title,
      segmentUnit: scripture.segmentUnit,
      version: { id: day.id, revision: day.revision },
      items: items,
      instances: instances,
    };
    lines.push(line);
  }
  return lines;
}

/** 今天是哪个修习日；应用传 SettingsService，桌面卡片传只读连接上的同一算法（practiceToday）。 */
export interface TodayPort {
  today(): Promise<LocalDate>;
}

// 只经只读端口读取：应用的排队连接与桌面卡片的只读连接共用这一份查询（ADR-032）。
export class DayQueryService {
  private readonly db: SqlReadDatabase;
  private readonly settings: TodayPort;
  private readonly lunar: LunarPort;

  constructor(db: SqlReadDatabase, settings: TodayPort, lunar: LunarPort) {
    this.db = db;
    this.settings = settings;
    this.lunar = lunar;
  }

  /**
   * 某修习日的视图；今日页传今天（SettingsService.today）。
   * 整份视图在一次一致读取里读完，读到一半时别处的写入（例如刚删除一条自由选品）不会让视图前后不一致。
   */
  async dayView(date: LocalDate): Promise<DayView> {
    if (!isValidLocalDate(date)) throw new RuleViolation('INVALID_DATE', `Invalid date: ${date}`);
    const today = await this.settings.today();
    let cachedLunar: LunarDay | null = null;
    const lunarOf = (d: LocalDate): LunarDay => {
      if (d === date) {
        if (cachedLunar === null) cachedLunar = this.lunar.lunarOf(d);
        return cachedLunar;
      }
      return this.lunar.lunarOf(d);
    };
    return this.db.read(async (tx): Promise<DayView> => {
      const tasks: DayTask[] = [];
      for (const task of await allTasks(tx)) {
        if (isEffectiveOn(windowOf(task), date)) tasks.push(await dayTask(tx, task, date, today, lunarOf));
      }
      const summary = todaySummary(tasks.map((task: DayTask): TaskDay => {
        const day: TaskDay = { target: task.target, actual: task.actual, planned: task.planned };
        return day;
      }));
      const view: DayView = {
        date: date, tasks: tasks, freeDays: await freeDayLines(tx, date), summary: summary,
        note: await findDailyNote(tx, date),
      };
      return view;
    });
  }

  /** from 到 to（含）之间有任何日课记录或自由选品的日期，升序、不重复；历史页的日期条用。两处来源在同一次一致读取里读。 */
  async recordedDates(from: LocalDate, to: LocalDate): Promise<LocalDate[]> {
    if (!isValidLocalDate(from) || !isValidLocalDate(to)) throw new RuleViolation('INVALID_DATE', `Invalid date range: ${from}..${to}`);
    if (from > to) throw new RuleViolation('INVALID_RANGE', 'The range must not end before it starts');
    return this.db.read(async (tx): Promise<LocalDate[]> => {
      const dates = new Set<string>();
      for (const date of await recordDatesBetween(tx, from, to)) dates.add(date);
      for (const date of await freeDayDatesBetween(tx, from, to)) dates.add(date);
      return Array.from(dates).sort();
    });
  }
}
