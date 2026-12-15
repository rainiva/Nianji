/**
 * 数量任务（含固定品）日记录的唯一写者：按 SET 语义写当天总量或分项、删除当天记录。
 * 顺序任务的记录会重新解释之后各天的推定段落，只能经 SequenceService 预览后写入（计划 B3b）。
 * 修改或删除已有记录须带回读取时的行身份与版本；内容与已存相同的重复提交、删除已不存在的记录都视为成功。
 * 写入返回本次新建那一行的版本，供“按目标记录”之后的撤销带回删除；没有新建行（修改、相同内容、清空）时为 null。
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
import { readThisRow, staleRecord, type RowVersion } from './RowVersion';
import type { SettingsService } from './SettingsService';
import type { SqlDatabase, SqlExecutor } from './SqlPort';
import { goalVersions } from './TaskGoalRepository';
import { requireTask, windowOf, type TaskRecord } from './TaskRepository';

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
  const version = readThisRow(expected, existing.id);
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
  setDailyQuantity(target: RecordTarget, quantity: number): Promise<RowVersion | null> {
    const entry: DailyEntry = { mode: 'DIRECT', quantity: quantity };
    return this.save(target, entry);
  }

  /** 整体替换当天分项；各项全为 0 等于当天没有记录，已有记录随之删除。 */
  replaceDailySubtasks(target: RecordTarget, values: SubtaskValue[]): Promise<RowVersion | null> {
    const entry: DailyEntry = { mode: 'SUBTASK', values: values };
    return this.save(target, entry);
  }

  /** 删除当天记录；已不存在时视为成功。 */
  async deleteDailyRecord(target: RecordTarget): Promise<void> {
    await this.db.transaction(async (tx): Promise<void> => {
      await requireCountTask(tx, target.taskId);
      const existing = await findRecord(tx, target.taskId, target.date);
      if (existing !== null) await removeRecord(tx, existing, target.expected);
    });
  }

  // 只有新建行才返回版本：撤销据此只删这一下写入的记录，不会删掉别处刚记的同样内容或改动前的原记录。
  private async save(target: RecordTarget, requested: DailyEntry): Promise<RowVersion | null> {
    const today = await this.settings.today();
    const nowMs = this.clock.epochMs();
    return this.db.transaction(async (tx): Promise<RowVersion | null> => {
      const task = await requireCountTask(tx, target.taskId);
      const existing = await findRecord(tx, task.id, target.date);
      // 已有记录的日期当初已校验；日界改晚后原先那天会落在“明天”，那天已有的记录仍可修改或清空，只是不能新建。
      if (existing === null) checkRecordDate(windowOf(task), target.date, today);
      const goal = goalOn(await goalVersions(tx, task.id), target.date);
      const entry = normalizeEntry(windowOf(task), goal, requested);
      if (entry === null) {
        if (existing !== null) await removeRecord(tx, existing, target.expected);
        return null;
      }
      if (existing === null) {
        if (target.expected !== null) throw staleRecord();
        const id = this.ids.next();
        await insertCountRecord(tx, id, task.id, target.date, entry, nowMs);
        await insertSubtaskDetails(tx, id, detailsOf(entry, goal));
        const created: RowVersion = { id: id, revision: 1 };
        return created;
      }
      if (sameEntry(existing.entry, entry)) return null;
      const version = readThisRow(target.expected, existing.id);
      if ((await updateCountRecord(tx, existing.id, entry, version.revision, nowMs)) === 0) throw staleRecord();
      await deleteSubtaskDetails(tx, existing.id);
      await insertSubtaskDetails(tx, existing.id, detailsOf(entry, goal));
      return null;
    });
  }
}
