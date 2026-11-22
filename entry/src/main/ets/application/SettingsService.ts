/**
 * 用户设置（日界时间、单手操作方式、外观、字体、农历与斋日开关）的唯一写者，并按日界时间求“今天”是哪个修习日。
 * 设置存于 app_meta；缺行取默认值，存了非法值视为数据损坏而报错，不静默回落。
 */
import { RuleViolation } from '../domain/DailyRecord';
import { DEFAULT_FONT_STYLE, DEFAULT_FONT_SCALE, isFontStyle, isFontScale, readFontScale, type FontStyle, type FontScale } from '../domain/FontPreferences';
export { DEFAULT_FONT_STYLE, DEFAULT_FONT_SCALE, type FontStyle, type FontScale } from '../domain/FontPreferences';
import {
  DAY_START_HOUR_MAX, DEFAULT_DAY_START_HOUR, isValidDayStartHour, practiceDate, type LocalDate
} from '../domain/LocalDate';
import type { Clock } from './Clock';
import type { SqlDatabase, SqlExecutor, SqlQuery } from './SqlPort';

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
  fontStyle: FontStyle;
  fontScale: FontScale;
  lunarMarks: boolean; // 日期旁显示农历与斋日；缺行为打开
}

const DAY_START_KEY: string = 'day_start_hour';
const ONE_HAND_KEY: string = 'one_hand_mode';
const COLOR_MODE_KEY: string = 'color_mode';
const FONT_STYLE_KEY: string = 'font_style';
const FONT_SCALE_KEY: string = 'font_scale';
const LUNAR_MARKS_KEY: string = 'lunar_marks';
export const SETTING_KEYS: string[] = [DAY_START_KEY, ONE_HAND_KEY, COLOR_MODE_KEY, FONT_STYLE_KEY, FONT_SCALE_KEY, LUNAR_MARKS_KEY];

/** A restore validates settings without calling the outer database from its queued transaction. */
export function parseSettings(entries: Record<string, string>): Settings {
  for (const key of Object.keys(entries)) {
    if (SETTING_KEYS.indexOf(key) < 0 || typeof entries[key] !== 'string') throw new Error(`Unknown setting: ${key}`);
  }
  const hour = entries[DAY_START_KEY];
  const mode = entries[ONE_HAND_KEY];
  const color = entries[COLOR_MODE_KEY];
  const fontStyle = entries[FONT_STYLE_KEY];
  const fontScale = entries[FONT_SCALE_KEY];
  if (hour !== undefined && (!/^\d+$/.test(hour) || !isValidDayStartHour(Number(hour)))) throw new Error(`Stored day_start_hour is invalid: ${hour}`);
  if (mode !== undefined && !isOneHandMode(mode)) throw new Error(`Stored one_hand_mode is invalid: ${mode}`);
  if (color !== undefined && !isColorMode(color)) throw new Error(`Stored color_mode is invalid: ${color}`);
  if (fontStyle !== undefined && !isFontStyle(fontStyle)) throw new Error(`Stored font_style is invalid: ${fontStyle}`);
  const scale: FontScale | null = fontScale === undefined ? DEFAULT_FONT_SCALE : readFontScale(fontScale);
  if (scale === null) throw new Error(`Stored font_scale is invalid: ${fontScale}`);
  const lunar = entries[LUNAR_MARKS_KEY];
  if (lunar !== undefined && lunar !== 'on' && lunar !== 'off') throw new Error(`Stored lunar_marks is invalid: ${lunar}`);
  return { dayStartHour: hour === undefined ? DEFAULT_DAY_START_HOUR : Number(hour),
    oneHandMode: mode === undefined ? DEFAULT_ONE_HAND_MODE : mode as OneHandMode,
    colorMode: color === undefined ? DEFAULT_COLOR_MODE : color as ColorMode,
    fontStyle: fontStyle === undefined ? DEFAULT_FONT_STYLE : fontStyle as FontStyle,
    fontScale: scale,
    lunarMarks: lunar !== 'off' };
}

function isColorMode(value: string): boolean {
  return value === 'SYSTEM' || value === 'DARK' || value === 'LIGHT';
}

function isOneHandMode(value: string): boolean {
  return value === 'FOLLOW_GRIP' || value === 'FIXED_RIGHT';
}

async function readMeta(sql: SqlQuery, key: string): Promise<string | null> {
  const rows = await sql.query('SELECT value FROM app_meta WHERE key = ?', [key]);
  return rows.length === 0 ? null : String(rows[0]['value']);
}

/** 只读取设置；应用与桌面卡片的只读连接共用。 */
export async function readSettings(sql: SqlQuery): Promise<Settings> {
  const entries: Record<string, string> = {};
  for (const key of SETTING_KEYS) {
    const value = await readMeta(sql, key);
    if (value !== null) entries[key] = value;
  }
  return parseSettings(entries);
}

/** 当前时刻属于哪个修习日；“今天”只在这里按日界时间算。 */
export async function practiceToday(sql: SqlQuery, clock: Clock): Promise<LocalDate> {
  const settings = await readSettings(sql);
  return practiceDate(clock.localNow(), settings.dayStartHour);
}

// 先 UPDATE，没有该行再 INSERT；不用 REPLACE（见技术设计“事务与幂等”）。
export async function writeMeta(db: SqlDatabase, key: string, value: string): Promise<void> {
  await db.transaction(async (tx): Promise<void> => {
    await writeMetaIn(tx, key, value);
  });
}

/** Shared metadata upsert for settings and backup metadata, including inside restore's single transaction. */
export async function writeMetaIn(tx: SqlExecutor, key: string, value: string): Promise<void> {
  const changed = await tx.update('UPDATE app_meta SET value = ? WHERE key = ?', [value, key]);
  if (changed === 0) await tx.run('INSERT INTO app_meta(key, value) VALUES (?, ?)', [key, value]);
}

export class SettingsService {
  private readonly db: SqlDatabase;
  private readonly clock: Clock;
  private readonly onFontStyleChanged: (style: FontStyle) => void;

  constructor(db: SqlDatabase, clock: Clock, onFontStyleChanged: (style: FontStyle) => void = (): void => {}) {
    this.db = db;
    this.clock = clock;
    this.onFontStyleChanged = onFontStyleChanged;
  }

  getSettings(): Promise<Settings> {
    return readSettings(this.db);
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

  async setLunarMarks(shown: boolean): Promise<void> {
    await writeMeta(this.db, LUNAR_MARKS_KEY, shown ? 'on' : 'off');
  }

  async setColorMode(mode: ColorMode): Promise<void> {
    if (!isColorMode(mode)) throw new RuleViolation('INVALID_COLOR_MODE', `Unknown color mode: ${mode}`);
    await writeMeta(this.db, COLOR_MODE_KEY, mode);
  }

  async setFontStyle(style: FontStyle): Promise<void> {
    if (!isFontStyle(style)) throw new RuleViolation('INVALID_FONT_STYLE', `Unknown font style: ${style}`);
    await writeMeta(this.db, FONT_STYLE_KEY, style);
    // Runtime consumers may change their font only after the preference is committed.
    this.onFontStyleChanged(style);
  }

  async setFontScale(scale: FontScale): Promise<void> {
    if (!isFontScale(scale)) throw new RuleViolation('INVALID_FONT_SCALE', `Unknown font scale: ${scale}`);
    await writeMeta(this.db, FONT_SCALE_KEY, scale);
  }

  /** 当前时刻属于哪个修习日。 */
  today(): Promise<LocalDate> {
    return practiceToday(this.db, this.clock);
  }
}
