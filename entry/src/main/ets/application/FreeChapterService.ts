/**
 * 自由选品的唯一写者：同一经同一天只有一份汇总，整体替换；明细清空即删除当天汇总。
 * 只写自由选品表、不碰顺序记录，因而永不改变顺序通读进度（ADR-004、ADR-005）。
 * 修改或删除已有汇总须带回读取时的行身份与版本；内容与已存相同的重复提交、删除已不存在的汇总都视为成功。
 */
import { checkNotFutureDate, normalizeFreeDay, RuleViolation, sameFreeItems, type FreeItem } from '../domain/DailyRecord';
import type { LocalDate } from '../domain/LocalDate';
import type { Clock } from './Clock';
import {
  deleteFreeDayRow, deleteFreeItems, findFreeDay, insertFreeDay, insertFreeItems, scripturesByLatestFreeDay, touchFreeDay,
  type StoredFreeDay, type StoredFreeItem
} from './FreeChapterRepository';
import type { IdGenerator } from './Ids';
import { readThisRow, staleRecord, type RowVersion } from './RowVersion';
import type { ChapterRecord } from './ScriptureRepository';
import { requireScripture } from './ScriptureService';
import type { SettingsService } from './SettingsService';
import type { SqlDatabase, SqlExecutor } from './SqlPort';

/** 要写的那一经那一天；expected 为读取时的汇总身份与版本，读取时还没有记录则为 null。 */
export interface FreeDayTarget {
  scriptureId: string;
  date: LocalDate;
  expected: RowVersion | null;
}

export interface FreeItemInput {
  chapterId: string;
  repeatCount: number;
}

export interface FreeDayView {
  version: RowVersion;    // 修改或删除时原样带回
  items: FreeItemInput[]; // 按段序
}

function asFreeItems(items: StoredFreeItem[]): FreeItem[] {
  return items.map((item): FreeItem => {
    const free: FreeItem = { chapterOrdinal: item.ordinal, repeatCount: item.repeatCount };
    return free;
  });
}

// 删除已有汇总：先删明细，再比对版本删汇总；对不上时整笔回滚。
async function removeFreeDay(sql: SqlExecutor, existing: StoredFreeDay, expected: RowVersion | null): Promise<void> {
  const version = readThisRow(expected, existing.id);
  await deleteFreeItems(sql, existing.id);
  if ((await deleteFreeDayRow(sql, existing.id, version.revision)) === 0) throw staleRecord();
}

export class FreeChapterService {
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

  /** 自由选品面板的经典快捷项排序用：最近用过的在前。 */
  async scripturesByRecentUse(): Promise<string[]> {
    return this.db.transaction(async (tx): Promise<string[]> => scripturesByLatestFreeDay(tx));
  }

  /** 同经同日再打开时预填已有内容；没有记录时为 null。 */
  async getFreeChapterDay(scriptureId: string, date: LocalDate): Promise<FreeDayView | null> {
    const day = await findFreeDay(this.db, scriptureId, date);
    if (day === null) return null;
    const view: FreeDayView = {
      version: { id: day.id, revision: day.revision },
      items: day.items.map((item): FreeItemInput => {
        const input: FreeItemInput = { chapterId: item.chapterId, repeatCount: item.repeatCount };
        return input;
      }),
    };
    return view;
  }

  /** 整体替换某经某天的自由选品；items 为空即删除当天汇总。 */
  async replaceFreeChapterDay(target: FreeDayTarget, items: FreeItemInput[]): Promise<void> {
    const today = await this.settings.today();
    const nowMs = this.clock.epochMs();
    await this.db.transaction(async (tx): Promise<void> => {
      const scripture = await requireScripture(tx, target.scriptureId);
      const chapters = new Map<string, ChapterRecord>();
      for (const chapter of scripture.chapters) chapters.set(chapter.id, chapter);
      const requested = items.map((item): FreeItem => {
        const chapter = chapters.get(item.chapterId);
        if (chapter === undefined) {
          throw new RuleViolation('UNKNOWN_CHAPTER', `Chapter ${item.chapterId} does not belong to this scripture`);
        }
        const free: FreeItem = { chapterOrdinal: chapter.ordinal, repeatCount: item.repeatCount };
        return free;
      });
      const normalized = normalizeFreeDay(scripture.chapters.length, requested);
      const existing = await findFreeDay(tx, target.scriptureId, target.date);
      // 已有汇总的日期当初已校验；日界改晚后原先那天会落在“明天”，那天已有的汇总仍可修改或清空，只是不能新建。
      if (existing === null) checkNotFutureDate(target.date, today);
      if (normalized === null) {
        if (existing !== null) await removeFreeDay(tx, existing, target.expected);
        return;
      }
      // 经典的段按序号 1～N 排列，序号减一即下标。
      const stored = normalized.map((item): StoredFreeItem => {
        const record: StoredFreeItem = {
          chapterId: scripture.chapters[item.chapterOrdinal - 1].id,
          ordinal: item.chapterOrdinal,
          repeatCount: item.repeatCount,
        };
        return record;
      });
      if (existing === null) {
        if (target.expected !== null) throw staleRecord();
        const id = this.ids.next();
        await insertFreeDay(tx, id, target.scriptureId, target.date, nowMs);
        await insertFreeItems(tx, id, target.scriptureId, stored);
        return;
      }
      if (sameFreeItems(asFreeItems(existing.items), normalized)) return;
      const version = readThisRow(target.expected, existing.id);
      if ((await touchFreeDay(tx, existing.id, version.revision, nowMs)) === 0) throw staleRecord();
      await deleteFreeItems(tx, existing.id);
      await insertFreeItems(tx, existing.id, target.scriptureId, stored);
    });
  }

  /** 删除某经某天的自由选品；已不存在时视为成功。 */
  async deleteFreeChapterDay(target: FreeDayTarget): Promise<void> {
    await this.db.transaction(async (tx): Promise<void> => {
      const existing = await findFreeDay(tx, target.scriptureId, target.date);
      if (existing !== null) await removeFreeDay(tx, existing, target.expected);
    });
  }
}
