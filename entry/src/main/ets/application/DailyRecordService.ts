/**
 * 数量任务（含固定品）日记录的唯一写者：按 SET 语义写当天总量或分项、删除当天记录。
 * 顺序任务的记录会重新解释之后各天的推定段落，只能经 SequenceService 预览后写入（计划 B3b）。
 * 修改或删除已有记录须带回读取时的行身份与版本；内容与已存相同的重复提交、删除已不存在的记录都视为成功。
 */
import { checkRecordDate, normalizeEntry, RuleViolation, sameEntry, type DailyEntry } from '../domain/DailyRecord';
import { goalOn, type GoalVersion } from '../domain/Goals';
import type { LocalDate } from '../domain/LocalDate';
import type { Clock } from './Clock';
import {
  deleteRecordRow, deleteSubtaskDetails, findRecord, insertCountRecord, insertSubtaskDetails, updateCountRecord,
  type StoredRecord, type SubtaskDetail
} from './DailyRecordRepository';
import type { IdGenerator } from './Ids';
import type { RowVersion } from './RowVersion';
import type { SettingsService } from './SettingsService';
import type { SqlDatabase, SqlExecutor } from './SqlPort';
import { goalVersions, type TaskRecord } from './TaskRepository';
import { requireTask, windowOf } from './TaskService';

/** 要写的那一天；expected 为读取时的记录身份与版本，读取时当天还没有记录则为 null。 */
export interface RecordTarget {
  taskId: string;
  date: LocalDate;
  expected: RowVersion | null;
}

export interface SubtaskValue {
  key: string;
  quantity: number;
}

export interface DailyRecordView {
  version: RowVersion; // 修改或删除时原样带回
  entry: DailyEntry;
}

function staleRecord(): RuleViolation {
  return new RuleViolation('STALE_RECORD', 'The record was changed elsewhere; reload and check');
}

// 调用方读取的必须正是这一行；身份不同说明读取后原记录已删除、当天又建了新记录。
function readThisRow(expected: RowVersion | null, existing: StoredRecord): RowVersion {
  if (expected === null || expected.id !== existing.id) throw staleRecord();
  return expected;
}

async function requireCountTask(sql: SqlExecutor, taskId: string): Promise<TaskRecord> {
  const task = await requireTask(sql, taskId);
  if (task.definition.kind === 'SEQUENTIAL') {
    throw new RuleViolation('SEQUENTIAL_NEEDS_PREVIEW', 'Sequential records change later days and must go through the sequence preview');
  }
  return task;
}

// 分项明细连同当天目标里的名称一起写入，历史显示用这份快照。normalizeEntry 已确认每个键都在当天配置里。
function detailsOf(entry: DailyEntry, goal: GoalVersion | null): SubtaskDetail[] {
  if (entry.mode !== 'SUBTASK' || goal === null) return [];
  const names = new Map<string, string>();
  for (const subtask of goal.subtasks) names.set(subtask.key, subtask.name);
  return entry.values.map((value): SubtaskDetail => {
    const detail: SubtaskDetail = { key: value.key, title: names.get(value.key) as string, quantity: value.quantity };
    return detail;
  });
}

// 删除已有记录：先删明细，再比对版本删记录行；对不上时整笔回滚。
async function removeRecord(sql: SqlExecutor, existing: StoredRecord, expected: RowVersion | null): Promise<void> {
  const version = readThisRow(expected, existing);
  await deleteSubtaskDetails(sql, existing.id);
  if ((await deleteRecordRow(sql, existing.id, version.revision)) === 0) throw staleRecord();
}

export class DailyRecordService {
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

  /** 记录面板打开时读取当天内容与版本；当天没有记录时为 null。 */
  async getDailyRecord(taskId: string, date: LocalDate): Promise<DailyRecordView | null> {
    const record = await findRecord(this.db, taskId, date);
    if (record === null) return null;
    const view: DailyRecordView = { version: { id: record.id, revision: record.revision }, entry: record.entry };
    return view;
  }

  /** 写当天实际总量（SET 语义）；“按目标记录”也走这里。当天原为分项时，分项被替换。 */
  async setDailyQuantity(target: RecordTarget, quantity: number): Promise<void> {
    const entry: DailyEntry = { mode: 'DIRECT', quantity: quantity };
    await this.save(target, entry);
  }

  /** 整体替换当天分项；各项全为 0 等于当天没有记录，已有记录随之删除。 */
  async replaceDailySubtasks(target: RecordTarget, values: SubtaskValue[]): Promise<void> {
    const entry: DailyEntry = { mode: 'SUBTASK', values: values };
    await this.save(target, entry);
  }

  /** 删除当天记录；已不存在时视为成功。 */
  async deleteDailyRecord(target: RecordTarget): Promise<void> {
    await this.db.transaction(async (tx): Promise<void> => {
      await requireCountTask(tx, target.taskId);
      const existing = await findRecord(tx, target.taskId, target.date);
      if (existing !== null) await removeRecord(tx, existing, target.expected);
    });
  }

  private async save(target: RecordTarget, requested: DailyEntry): Promise<void> {
    const today = await this.settings.today();
    const nowMs = this.clock.epochMs();
    await this.db.transaction(async (tx): Promise<void> => {
      const task = await requireCountTask(tx, target.taskId);
      checkRecordDate(windowOf(task), target.date, today);
      const goal = goalOn(await goalVersions(tx, task.id), target.date);
      const entry = normalizeEntry(windowOf(task), goal, requested);
      const existing = await findRecord(tx, task.id, target.date);
      if (entry === null) {
        if (existing !== null) await removeRecord(tx, existing, target.expected);
        return;
      }
      if (existing === null) {
        if (target.expected !== null) throw staleRecord();
        const id = this.ids.next();
        await insertCountRecord(tx, id, task.id, target.date, entry, nowMs);
        await insertSubtaskDetails(tx, id, detailsOf(entry, goal));
        return;
      }
      if (sameEntry(existing.entry, entry)) return;
      const version = readThisRow(target.expected, existing);
      if ((await updateCountRecord(tx, existing.id, entry, version.revision, nowMs)) === 0) throw staleRecord();
      await deleteSubtaskDetails(tx, existing.id);
      await insertSubtaskDetails(tx, existing.id, detailsOf(entry, goal));
    });
  }
}
