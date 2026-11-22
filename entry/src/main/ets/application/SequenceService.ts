/**
 * 顺序通读记录的唯一写者：某日段数的记录、修改、删除，以及创建后顺序基线的修改。
 * 一律先预览再确认。预览生成修改意图，用 compareHistory 算出对各日推定起始段与部数的影响，不写数据；
 * 确认只执行预览里的修改意图：在一个事务内重算，比对并递增 task.record_revision，再把各日写成新投影（起始段即新锚点）。
 * 预览后顺序历史被别处改过返回 STALE_PREVIEW；其他已有日期的起始段变了，须带用户的重新确认。
 * 内容与已存相同的确认视为成功、不写数据，所以重复点击不会报冲突。
 */
import { checkRecordDate, normalizeEntry, RuleViolation, type DailyEntry } from '../domain/DailyRecord';
import { isValidLocalDate, type LocalDate } from '../domain/LocalDate';
import {
  compareHistory, findAnchorConflicts, projectSequential,
  type AnchorConflict, type Baseline, type HistoryImpact, type SequentialDay, type SequentialHistory, type SequentialProjection
} from '../domain/Sequential';
import { checkSequentialBaseline } from '../domain/TaskRules';
import type { Clock } from './Clock';
import {
  deleteSequentialRecord, insertSequentialRecord, sequentialDays, updateSequentialRecord, type StoredSequentialDay
} from './DailyRecordRepository';
import type { IdGenerator } from './Ids';
import type { ScriptureRecord } from './ScriptureRepository';
import { requireScripture } from './ScriptureService';
import type { SettingsService } from './SettingsService';
import type { SqlDatabase, SqlExecutor, SqlQuery } from './SqlPort';
import { requireTask, windowOf } from './TaskService';
import { bumpRecordRevision, recordRevision, setSequentialBaseline, type TaskRecord } from './TaskRepository';

/** 预览过的修改意图，只由预览生成：改某日段数（date、quantity，0 即删除该日），或改基线（baseline）。 */
export interface SequenceEdit {
  taskId: string;
  date: LocalDate | null;    // 改基线时为 null
  quantity: number;          // 改基线时为 0
  baseline: Baseline | null; // 改某日时为 null
}

/** 预览结果；确认时整份带回。 */
export interface SequencePreview {
  edit: SequenceEdit;
  recordRevision: number;
  impact: HistoryImpact;
}

/** 某顺序任务从库里还原的顺序历史、当前推定与锚点冲突；写入与查询共用。 */
export interface SequenceSnapshot {
  scripture: ScriptureRecord;
  stored: StoredSequentialDay[];
  history: SequentialHistory;
  projection: SequentialProjection;
  conflicts: AnchorConflict[]; // 非空表示记录前后对不上，顺序修改会被拒绝
}

/** 读取顺序任务的顺序历史；锚点冲突只列出，不报错，由调用方决定如何处理。 */
export async function readSequence(sql: SqlQuery, task: TaskRecord): Promise<SequenceSnapshot> {
  const scripture = await requireScripture(sql, task.definition.scriptureId as string);
  const stored = await sequentialDays(sql, task.id);
  const baseline: Baseline = { completedBooks: task.definition.baselineBooks, progressChapters: task.definition.baselineProgress };
  const days = stored.map((day: StoredSequentialDay): SequentialDay => {
    const history: SequentialDay = { date: day.date, quantity: day.quantity, confirmedStart: day.confirmedStart };
    return history;
  });
  const projection = projectSequential(scripture.chapters.length, baseline, days);
  const snapshot: SequenceSnapshot = {
    scripture: scripture,
    stored: stored,
    history: { baseline: baseline, days: days },
    projection: projection,
    conflicts: findAnchorConflicts(projection, days),
  };
  return snapshot;
}

// 当前顺序历史。
interface Current {
  task: TaskRecord;
  chapterCount: number;
  stored: StoredSequentialDay[];
  history: SequentialHistory;
}

// 一次拟议修改。
interface Draft {
  candidate: SequentialHistory;
  editedDate: LocalDate | null; // 改基线时为 null
  unchanged: boolean;           // 与已存内容相同，确认时不写
}

async function requireSequentialTask(sql: SqlExecutor, taskId: string): Promise<TaskRecord> {
  const task = await requireTask(sql, taskId);
  if (task.definition.kind !== 'SEQUENTIAL') {
    throw new RuleViolation('NOT_SEQUENTIAL', 'Only sequential tasks are recorded through the sequence preview');
  }
  return task;
}

// 读取当前顺序历史；已存锚点与当前推定不一致说明数据需要核查，禁止在其上继续做顺序修改。
async function loadCurrent(sql: SqlExecutor, taskId: string): Promise<Current> {
  const task = await requireSequentialTask(sql, taskId);
  const sequence = await readSequence(sql, task);
  if (sequence.conflicts.length > 0) {
    throw new RuleViolation('ANCHOR_CONFLICT', 'Saved chapter starts no longer match the sequence; check the records or restore a backup');
  }
  const current: Current = {
    task: task, chapterCount: sequence.scripture.chapters.length, stored: sequence.stored, history: sequence.history,
  };
  return current;
}

// 把 date 的段数改为 quantity，0 即删除该日。日期必须真实，只有新建记录检查任务窗口与未来日期：
// 日界改晚后落在“明天”的那天仍可修改或删除；删除已不存在的日直接视为成功，与 deleteDailyRecord 一致。
function dayDraft(current: Current, date: LocalDate, quantity: number, today: LocalDate): Draft {
  if (!isValidLocalDate(date)) throw new RuleViolation('INVALID_DATE', `Invalid date: ${date}`);
  const existing = current.stored.find((day: StoredSequentialDay): boolean => day.date === date);
  if (existing === undefined && quantity !== 0) checkRecordDate(windowOf(current.task), date, today);
  const days = current.history.days.filter((day: SequentialDay): boolean => day.date !== date);
  if (quantity !== 0) {
    const entry: DailyEntry = { mode: 'SEQUENTIAL', quantity: quantity };
    normalizeEntry(windowOf(current.task), null, entry);
    const edited: SequentialDay = { date: date, quantity: quantity };
    days.push(edited);
  }
  const candidate: SequentialHistory = { baseline: current.history.baseline, days: days };
  const unchanged = quantity === 0 ? existing === undefined : existing !== undefined && existing.quantity === quantity;
  const draft: Draft = { candidate: candidate, editedDate: date, unchanged: unchanged };
  return draft;
}

// 改顺序基线：所有已有日期都视为“其他日期”参与预览（editedDate 为 null）。
function baselineDraft(current: Current, baseline: Baseline): Draft {
  checkSequentialBaseline(baseline, current.chapterCount);
  const old = current.history.baseline;
  const candidate: SequentialHistory = { baseline: baseline, days: current.history.days };
  const unchanged = old.completedBooks === baseline.completedBooks && old.progressChapters === baseline.progressChapters;
  const draft: Draft = { candidate: candidate, editedDate: null, unchanged: unchanged };
  return draft;
}

function draftOf(current: Current, edit: SequenceEdit, today: LocalDate): Draft {
  if (edit.baseline !== null) return baselineDraft(current, edit.baseline);
  return dayDraft(current, edit.date as LocalDate, edit.quantity, today);
}

export class SequenceService {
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

  /** 预览把 date 的段数改为 quantity（0 即删除该日）的影响；不写数据。 */
  async previewDay(taskId: string, date: LocalDate, quantity: number): Promise<SequencePreview> {
    const edit: SequenceEdit = { taskId: taskId, date: date, quantity: quantity, baseline: null };
    return this.preview(edit);
  }

  /** 预览把顺序基线改为 baseline 的影响；不写数据。 */
  async previewBaseline(taskId: string, baseline: Baseline): Promise<SequencePreview> {
    const copy: Baseline = { completedBooks: baseline.completedBooks, progressChapters: baseline.progressChapters };
    const edit: SequenceEdit = { taskId: taskId, date: null, quantity: 0, baseline: copy };
    return this.preview(edit);
  }

  /**
   * 执行预览里的修改。reaffirmed：预览要求重新确认时，用户已确认新推定符合实际所读。
   * 预览后顺序历史被改过返回 STALE_PREVIEW；要求重新确认而未确认返回 REAFFIRMATION_REQUIRED。两者都不写数据。
   */
  async confirmEdit(preview: SequencePreview, reaffirmed: boolean): Promise<void> {
    const today = await this.settings.today();
    const nowMs = this.clock.epochMs();
    const taskId = preview.edit.taskId;
    await this.db.transaction(async (tx): Promise<void> => {
      const current = await loadCurrent(tx, taskId);
      const draft = draftOf(current, preview.edit, today);
      if (draft.unchanged) return;
      if ((await bumpRecordRevision(tx, taskId, preview.recordRevision)) === 0) {
        throw new RuleViolation('STALE_PREVIEW', 'The sequence changed after the preview; preview again');
      }
      const impact = compareHistory(current.chapterCount, current.history, draft.candidate, draft.editedDate);
      if (impact.requiresReaffirmation && !reaffirmed) {
        throw new RuleViolation('REAFFIRMATION_REQUIRED', 'Later days would start from other chapters; the user must confirm first');
      }
      if (draft.editedDate === null) await setSequentialBaseline(tx, taskId, draft.candidate.baseline, nowMs);
      await this.writeDays(tx, current, impact, nowMs);
    });
  }

  // 预览也在事务内读取，保证返回的版本号与据以计算的历史是同一时刻的；事务只覆盖读取和计算。
  private async preview(edit: SequenceEdit): Promise<SequencePreview> {
    const today = await this.settings.today();
    return this.db.transaction(async (tx): Promise<SequencePreview> => {
      const current = await loadCurrent(tx, edit.taskId);
      const draft = draftOf(current, edit, today);
      const preview: SequencePreview = {
        edit: edit,
        recordRevision: await recordRevision(tx, edit.taskId),
        impact: compareHistory(current.chapterCount, current.history, draft.candidate, draft.editedDate),
      };
      return preview;
    });
  }

  // 把已存各日写成新投影：不再存在的删除，新出现的插入，段数或起始段变了的改写；起始段即新锚点。
  private async writeDays(tx: SqlExecutor, current: Current, impact: HistoryImpact, nowMs: number): Promise<void> {
    const kept = new Set<string>();
    for (const day of impact.after.days) kept.add(day.date);
    const stored = new Map<string, StoredSequentialDay>();
    for (const day of current.stored) {
      stored.set(day.date, day);
      if (!kept.has(day.date)) await deleteSequentialRecord(tx, day.id);
    }
    for (const day of impact.after.days) {
      const old = stored.get(day.date);
      if (old === undefined) {
        await insertSequentialRecord(tx, this.ids.next(), current.task.id, day.date, day.quantity, day.startChapter, nowMs);
      } else if (old.quantity !== day.quantity || old.confirmedStart !== day.startChapter) {
        await updateSequentialRecord(tx, old.id, day.quantity, day.startChapter, nowMs);
      }
    }
  }
}
