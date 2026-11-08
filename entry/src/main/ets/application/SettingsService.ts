/**
 * 用户设置（日界时间、单手操作方式、外观）的唯一写者，并按日界时间求“今天”是哪个修习日。
 * 设置存于 app_meta；缺行取默认值，存了非法值视为数据损坏而报错，不静默回落。
 */
import { RuleViolation } from '../domain/DailyRecord';
import {
  DAY_START_HOUR_MAX, DEFAULT_DAY_START_HOUR, isValidDayStartHour, practiceDate, type LocalDate
} from '../domain/LocalDate';
import type { Clock } from './Clock';
import type { SqlDatabase, SqlExecutor } from './SqlPort';

/** 跟随握姿／固定右手。 */
export type OneHandMode = 'FOLLOW_GRIP' | 'FIXED_RIGHT';
export const DEFAULT_ONE_HAND_MODE: OneHandMode = 'FIXED_RIGHT';

/** 跟随系统／始终深色／始终浅色。设置页的两个开关互斥，三种状态见产品规划“设置”。 */
export type ColorMode = 'SYSTEM' | 'DARK' | 'LIGHT';
export const DEFAULT_COLOR_MODE: ColorMode = 'SYSTEM';

export interface Settings {
  dayStartHour: number;
  oneHandMode: OneHandMode;
  colorMode: ColorMode;
}

const DAY_START_KEY: string = 'day_start_hour';
const ONE_HAND_KEY: string = 'one_hand_mode';
const COLOR_MODE_KEY: string = 'color_mode';

function isColorMode(value: string): boolean {
  return value === 'SYSTEM' || value === 'DARK' || value === 'LIGHT';
}

function isOneHandMode(value: string): boolean {
  return value === 'FOLLOW_GRIP' || value === 'FIXED_RIGHT';
}

async function readMeta(sql: SqlExecutor, key: string): Promise<string | null> {
  const rows = await sql.query('SELECT value FROM app_meta WHERE key = ?', [key]);
  return rows.length === 0 ? null : String(rows[0]['value']);
}

// 先 UPDATE，没有该行再 INSERT；不用 REPLACE（见技术设计“事务与幂等”）。
async function writeMeta(db: SqlDatabase, key: string, value: string): Promise<void> {
  await db.transaction(async (tx): Promise<void> => {
    const changed = await tx.update('UPDATE app_meta SET value = ? WHERE key = ?', [value, key]);
    if (changed === 0) await tx.run('INSERT INTO app_meta(key, value) VALUES (?, ?)', [key, value]);
  });
}

export class SettingsService {
  private readonly db: SqlDatabase;
  private readonly clock: Clock;

  constructor(db: SqlDatabase, clock: Clock) {
    this.db = db;
    this.clock = clock;
  }

  async getSettings(): Promise<Settings> {
    const hour = await readMeta(this.db, DAY_START_KEY);
    if (hour !== null && (!/^\d+$/.test(hour) || !isValidDayStartHour(Number(hour)))) {
      throw new Error(`Stored day_start_hour is invalid: ${hour}`);
    }
    const mode = await readMeta(this.db, ONE_HAND_KEY);
    if (mode !== null && !isOneHandMode(mode)) throw new Error(`Stored one_hand_mode is invalid: ${mode}`);
    const colorMode = await readMeta(this.db, COLOR_MODE_KEY);
    if (colorMode !== null && !isColorMode(colorMode)) throw new Error(`Stored color_mode is invalid: ${colorMode}`);
    const settings: Settings = {
      dayStartHour: hour === null ? DEFAULT_DAY_START_HOUR : Number(hour),
      oneHandMode: mode === null ? DEFAULT_ONE_HAND_MODE : mode as OneHandMode,
      colorMode: colorMode === null ? DEFAULT_COLOR_MODE : colorMode as ColorMode,
    };
    return settings;
  }

  /** 只影响之后的新记录；已有记录的日期不变。 */
  async setDayStartHour(hour: number): Promise<void> {
    if (!isValidDayStartHour(hour)) {
      throw new RuleViolation('INVALID_DAY_START_HOUR', `Day start hour must be a whole hour in 0..${DAY_START_HOUR_MAX}`);
    }
    await writeMeta(this.db, DAY_START_KEY, String(hour));
  }

  async setOneHandMode(mode: OneHandMode): Promise<void> {
    await writeMeta(this.db, ONE_HAND_KEY, mode);
  }

  async setColorMode(mode: ColorMode): Promise<void> {
    if (!isColorMode(mode)) throw new RuleViolation('INVALID_COLOR_MODE', `Unknown color mode: ${mode}`);
    await writeMeta(this.db, COLOR_MODE_KEY, mode);
  }

  /** 当前时刻属于哪个修习日。 */
  async today(): Promise<LocalDate> {
    const settings = await this.getSettings();
    return practiceDate(this.clock.localNow(), settings.dayStartHour);
  }
}
