/**
 * 每日一行回向与备注的唯一写者（ADR-034）：
 * 按修习日唯一，上限 100 码点，清空即删行，未来日期只拦新建（同日记录与自由选品），
 * 绝不计入记录天数、达标天数或历史日历圆点。
 */
import { normalizeDailyNote } from '../domain/DailyNote';
import { checkNotFutureDate, RuleViolation } from '../domain/DailyRecord';
import { isValidLocalDate, type LocalDate } from '../domain/LocalDate';
import type { Clock } from './Clock';
import {
  deleteDailyNoteRow, findDailyNote, listDailyNotesBetween, upsertDailyNote, type DailyNoteEntry
} from './DailyNoteRepository';
import type { SettingsService } from './SettingsService';
import type { SqlDatabase } from './SqlPort';

export type { DailyNoteEntry } from './DailyNoteRepository';

export class DailyNoteService {
  private readonly db: SqlDatabase;
  private readonly clock: Clock;
  private readonly settings: SettingsService;

  constructor(db: SqlDatabase, clock: Clock, settings: SettingsService) {
    this.db = db;
    this.clock = clock;
    this.settings = settings;
  }

  async getNote(date: LocalDate): Promise<string | null> {
    if (!isValidLocalDate(date)) throw new RuleViolation('INVALID_DATE', `Invalid date: ${date}`);
    return this.db.read((tx): Promise<string | null> => findDailyNote(tx, date));
  }

  /** 保存某日回向与备注；清空即删除该行。未来日期仅在尚无备注时拒绝新建。 */
  async setNote(date: LocalDate, rawContent: string): Promise<string | null> {
    if (!isValidLocalDate(date)) throw new RuleViolation('INVALID_DATE', `Invalid date: ${date}`);
    const normalized = normalizeDailyNote(rawContent);
    const today = await this.settings.today();
    const nowMs = this.clock.epochMs();
    await this.db.transaction(async (tx): Promise<void> => {
      const existing = await findDailyNote(tx, date);
      if (normalized === null) {
        await deleteDailyNoteRow(tx, date);
        return;
      }
      if (existing === null) checkNotFutureDate(date, today);
      await upsertDailyNote(tx, date, normalized, nowMs);
    });
    return normalized;
  }

  async deleteNote(date: LocalDate): Promise<void> {
    if (!isValidLocalDate(date)) throw new RuleViolation('INVALID_DATE', `Invalid date: ${date}`);
    await this.db.transaction(async (tx): Promise<void> => {
      await deleteDailyNoteRow(tx, date);
    });
  }

  async listNotesBetween(from: LocalDate, to: LocalDate): Promise<DailyNoteEntry[]> {
    if (!isValidLocalDate(from) || !isValidLocalDate(to)) {
      throw new RuleViolation('INVALID_DATE', `Invalid date range: ${from}..${to}`);
    }
    if (from > to) throw new RuleViolation('INVALID_RANGE', 'The range must not end before it starts');
    return this.db.read((tx): Promise<DailyNoteEntry[]> => listDailyNotesBetween(tx, from, to));
  }
}
