/**
 * 经典与分段的唯一写者。被任务或自由选品引用后只能改名称（ADR-008）；没有日课引用时可删除，连同这部经的自由选品一起删。
 * createScriptureIn 供 TaskService 在创建顺序任务的同一事务内当场新建经典，规则与这里相同。
 */
import { RuleViolation } from '../domain/DailyRecord';
import {
  checkStructureChange, structureChanged, validateScriptureSpec, type ScriptureSpec
} from '../domain/Scripture';
import type { Clock } from './Clock';
import { countFreeDays, deleteScriptureFreeDays } from './FreeChapterRepository';
import type { IdGenerator } from './Ids';
import {
  deleteChapter, deleteScriptureRows, findScripture, insertChapter, insertScripture, isScriptureReferenced, listScriptureIds, renameChapter,
  scriptureTaskUses, specOf, updateScriptureRow, type ChapterRecord, type ScriptureRecord, type TaskUse
} from './ScriptureRepository';
import type { SqlDatabase, SqlExecutor, SqlQuery } from './SqlPort';

export interface ScriptureView {
  scripture: ScriptureRecord;
  locked: boolean; // 已被引用：段数与分段单位不可再改
}

/** 删除判断用：引用它的日课与有自由选品的天数。 */
export interface ScriptureUsage {
  tasks: TaskUse[];
  freeDays: number;
}

export async function requireScripture(sql: SqlQuery, id: string): Promise<ScriptureRecord> {
  const scripture = await findScripture(sql, id);
  if (scripture === null) throw new RuleViolation('SCRIPTURE_NOT_FOUND', `Scripture ${id} does not exist`);
  return scripture;
}

/** 在调用方的事务内新建经典及全部分段。 */
export async function createScriptureIn(tx: SqlExecutor, ids: IdGenerator, spec: ScriptureSpec, nowMs: number): Promise<ScriptureRecord> {
  const valid = validateScriptureSpec(spec);
  const id = ids.next();
  await insertScripture(tx, id, valid, nowMs);
  const chapters: ChapterRecord[] = [];
  for (let index = 0; index < valid.chapterTitles.length; index++) {
    const chapter: ChapterRecord = { id: ids.next(), ordinal: index + 1, title: valid.chapterTitles[index] };
    await insertChapter(tx, chapter.id, id, chapter.ordinal, chapter.title);
    chapters.push(chapter);
  }
  const created: ScriptureRecord = { id: id, title: valid.title, segmentUnit: valid.segmentUnit, structureVersion: 1, chapters: chapters };
  return created;
}

export class ScriptureService {
  private readonly db: SqlDatabase;
  private readonly ids: IdGenerator;
  private readonly clock: Clock;

  constructor(db: SqlDatabase, ids: IdGenerator, clock: Clock) {
    this.db = db;
    this.ids = ids;
    this.clock = clock;
  }

  async createScripture(spec: ScriptureSpec): Promise<string> {
    const nowMs = this.clock.epochMs();
    return this.db.transaction(async (tx): Promise<string> => (await createScriptureIn(tx, this.ids, spec, nowMs)).id);
  }

  /**
   * 整体保存编辑页内容。未被引用时可改段数与分段单位（structure_version 加1），
   * 多出的段删除、新增的段追加，保留的段沿用原 id；被引用后只能改名称。
   */
  async updateScripture(id: string, spec: ScriptureSpec): Promise<void> {
    await this.db.transaction(async (tx): Promise<void> => {
      const current = await requireScripture(tx, id);
      const next = validateScriptureSpec(spec);
      const before = specOf(current);
      checkStructureChange(before, next, await isScriptureReferenced(tx, id));
      const version = current.structureVersion + (structureChanged(before, next) ? 1 : 0);
      await updateScriptureRow(tx, id, next, version);
      for (const chapter of current.chapters) {
        if (chapter.ordinal > next.chapterTitles.length) {
          await deleteChapter(tx, chapter.id);
        } else if (chapter.title !== next.chapterTitles[chapter.ordinal - 1]) {
          await renameChapter(tx, chapter.id, next.chapterTitles[chapter.ordinal - 1]);
        }
      }
      for (let ordinal = current.chapters.length + 1; ordinal <= next.chapterTitles.length; ordinal++) {
        await insertChapter(tx, this.ids.next(), id, ordinal, next.chapterTitles[ordinal - 1]);
      }
    });
  }

  /**
   * 没有被任何日课（含已归档）引用的经典可以删除，连同这部经的全部自由选品；引用在同一事务里复查。
   * 子先父后：自由选品明细、汇总，品目，经典（ADR-022）。
   */
  async deleteScripture(id: string): Promise<void> {
    await this.db.transaction(async (tx): Promise<void> => {
      await requireScripture(tx, id);
      if ((await scriptureTaskUses(tx, id)).length > 0) {
        throw new RuleViolation('SCRIPTURE_REFERENCED', 'A scripture used by a task cannot be deleted');
      }
      await deleteScriptureFreeDays(tx, id);
      await deleteScriptureRows(tx, id);
    });
  }

  async getUsage(id: string): Promise<ScriptureUsage> {
    await requireScripture(this.db, id);
    const usage: ScriptureUsage = { tasks: await scriptureTaskUses(this.db, id), freeDays: await countFreeDays(this.db, id) };
    return usage;
  }

  async getScripture(id: string): Promise<ScriptureView> {
    const scripture = await requireScripture(this.db, id);
    const view: ScriptureView = { scripture: scripture, locked: await isScriptureReferenced(this.db, id) };
    return view;
  }

  async listScriptures(): Promise<ScriptureView[]> {
    const views: ScriptureView[] = [];
    for (const id of await listScriptureIds(this.db)) views.push(await this.getScripture(id));
    return views;
  }
}
