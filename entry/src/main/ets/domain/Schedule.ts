/**
 * 日课重复周期与暂停区间纯规则：校验、版本取用、重基准、农历/周日判定及暂停区间集一致性校验。
 * 无 I/O、不依赖平台；农历换算由调用方经 lunarOf 传入。
 */
import { RuleViolation } from './DailyRecord';
import { isValidLocalDate, type LocalDate } from './LocalDate';
import { isTenFastDay, type LunarDay } from './Observances';

export type ScheduleKind = 'EVERY_DAY' | 'WEEKLY' | 'LUNAR_FIRST_FIFTEENTH' | 'LUNAR_TEN_FAST' | 'LUNAR_CUSTOM';

export interface ScheduleSpec {
  kind: ScheduleKind;
  weekdays?: number[];  // 1=周一 .. 7=周日
  lunarDays?: number[]; // 1=初一 .. 30=三十
}

export interface ScheduleVersion {
  effectiveFrom: LocalDate;
  spec: ScheduleSpec;
}

export interface PauseSpan {
  startDate: LocalDate;
  resumeDate: LocalDate | null; // 左闭右开 [startDate, resumeDate)；null 表示手动恢复
}

export interface ScheduleChange {
  overwrite: boolean;
  dropped: LocalDate[];
}

export interface ScheduleMove {
  from: LocalDate;
  to: LocalDate;
}

export interface ScheduleRebase {
  dropped: LocalDate[];
  moved: ScheduleMove | null;
}

export const EVERY_DAY_SCHEDULE: ScheduleSpec = { kind: 'EVERY_DAY' };

function normalizeIntList(values: number[] | undefined, min: number, max: number, label: string): number[] {
  if (values === undefined || !Array.isArray(values) || values.length === 0) {
    throw new RuleViolation('INVALID_SCHEDULE', `${label} must contain at least one day`);
  }
  const seen = new Set<number>();
  for (const value of values) {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
      throw new RuleViolation('INVALID_SCHEDULE', `${label} day out of range: ${value}`);
    }
    seen.add(value);
  }
  return Array.from<number>(seen).sort((a: number, b: number): number => a - b);
}

/** 校验并归一化重复周期；每周全选 7 天自动归一为 EVERY_DAY。 */
export function validateScheduleSpec(spec: ScheduleSpec): ScheduleSpec {
  if (spec === null || typeof spec !== 'object') {
    throw new RuleViolation('INVALID_SCHEDULE', 'Schedule spec must be an object');
  }
  if (spec.kind === 'EVERY_DAY') return { kind: 'EVERY_DAY' };
  if (spec.kind === 'LUNAR_FIRST_FIFTEENTH') return { kind: 'LUNAR_FIRST_FIFTEENTH' };
  if (spec.kind === 'LUNAR_TEN_FAST') return { kind: 'LUNAR_TEN_FAST' };
  if (spec.kind === 'WEEKLY') {
    const days = normalizeIntList(spec.weekdays, 1, 7, 'WEEKLY');
    if (days.length === 7) return { kind: 'EVERY_DAY' };
    return { kind: 'WEEKLY', weekdays: days };
  }
  if (spec.kind === 'LUNAR_CUSTOM') {
    const days = normalizeIntList(spec.lunarDays, 1, 30, 'LUNAR_CUSTOM');
    return { kind: 'LUNAR_CUSTOM', lunarDays: days };
  }
  throw new RuleViolation('INVALID_SCHEDULE', `Unknown schedule kind: ${String(spec.kind)}`);
}

export function serializeScheduleSpec(spec: ScheduleSpec): string {
  const valid = validateScheduleSpec(spec);
  if (valid.kind === 'WEEKLY') {
    return JSON.stringify({ kind: valid.kind, weekdays: valid.weekdays });
  }
  if (valid.kind === 'LUNAR_CUSTOM') {
    return JSON.stringify({ kind: valid.kind, lunarDays: valid.lunarDays });
  }
  return JSON.stringify({ kind: valid.kind });
}

export function parseScheduleSpec(json: string): ScheduleSpec {
  let parsed: Object | null = null;
  try {
    parsed = JSON.parse(json) as Object | null;
  } catch (_) {
    throw new RuleViolation('INVALID_SCHEDULE', `Malformed schedule JSON: ${json}`);
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new RuleViolation('INVALID_SCHEDULE', `Schedule JSON must be an object: ${json}`);
  }
  return validateScheduleSpec(parsed as ScheduleSpec);
}

export function sameScheduleSpec(left: ScheduleSpec, right: ScheduleSpec): boolean {
  return serializeScheduleSpec(left) === serializeScheduleSpec(right);
}

/** 取 date 当天生效的重复周期；缺版本默认为每天。 */
export function scheduleOn(versions: ScheduleVersion[], date: LocalDate): ScheduleSpec {
  let found: ScheduleVersion | null = null;
  for (const version of versions) {
    if (version.effectiveFrom <= date && (found === null || version.effectiveFrom > found.effectiveFrom)) {
      found = version;
    }
  }
  return found === null ? EVERY_DAY_SCHEDULE : found.spec;
}

/** 在 effectiveFrom 设定新周期时，已有版本同日覆盖、更晚的删除。 */
export function scheduleChangeEffects(versions: ScheduleVersion[], effectiveFrom: LocalDate): ScheduleChange {
  const change: ScheduleChange = {
    overwrite: versions.some((version: ScheduleVersion): boolean => version.effectiveFrom === effectiveFrom),
    dropped: versions
      .filter((version: ScheduleVersion): boolean => version.effectiveFrom > effectiveFrom)
      .map((version: ScheduleVersion): LocalDate => version.effectiveFrom)
      .sort(),
  };
  return change;
}

/**
 * 开始日期从 oldActiveFrom 改为 newActiveFrom 后周期版本的去留。
 * 推后：取 newActiveFrom 当天生效的版本移到 newActiveFrom，删除更早版本；若当时仍是隐式 EVERY_DAY 则不变。
 * 提前：仅当首个显式版本的生效日不晚于 oldActiveFrom 时，随开始日期一起前移；若老任务起初是隐式 EVERY_DAY
 * （首版晚于 oldActiveFrom），绝不前移后续版本以免回溯篡改历史周期。
 */
export function rebaseScheduleVersions(
  versions: ScheduleVersion[], oldActiveFrom: LocalDate, newActiveFrom: LocalDate
): ScheduleRebase {
  if (versions.length === 0 || oldActiveFrom === newActiveFrom) {
    return { dropped: [], moved: null };
  }
  let first = versions[0];
  for (const version of versions) {
    if (version.effectiveFrom < first.effectiveFrom) first = version;
  }
  if (newActiveFrom < oldActiveFrom) {
    if (first.effectiveFrom <= oldActiveFrom) {
      return { dropped: [], moved: { from: first.effectiveFrom, to: newActiveFrom } };
    }
    return { dropped: [], moved: null };
  }
  let kept: ScheduleVersion | null = null;
  for (const version of versions) {
    if (version.effectiveFrom <= newActiveFrom && (kept === null || version.effectiveFrom > kept.effectiveFrom)) {
      kept = version;
    }
  }
  if (kept === null) {
    return { dropped: [], moved: null };
  }
  const keptDate = kept.effectiveFrom;
  return {
    dropped: versions
      .filter((version: ScheduleVersion): boolean => version.effectiveFrom < keptDate)
      .map((version: ScheduleVersion): LocalDate => version.effectiveFrom)
      .sort(),
    moved: keptDate === newActiveFrom ? null : { from: keptDate, to: newActiveFrom },
  };
}

/** ISO 星期：1=周一 .. 7=周日。 */
function isoWeekday(date: LocalDate): number {
  const parts = date.split('-').map((part: string): number => Number(part));
  const utcDay = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay();
  return utcDay === 0 ? 7 : utcDay;
}

/**
 * 判断某修习日是否落在重复周期的计划内。
 * 仅农历周期才调用 lunarOf；小月三十落廿九，十斋日复用 isTenFastDay，闰月照常。
 */
export function isScheduledOn(spec: ScheduleSpec, date: LocalDate, lunarOf: (d: LocalDate) => LunarDay): boolean {
  if (spec.kind === 'EVERY_DAY') return true;
  if (spec.kind === 'WEEKLY') {
    const days = spec.weekdays ?? [];
    return days.includes(isoWeekday(date));
  }
  const lunar = lunarOf(date);
  if (spec.kind === 'LUNAR_FIRST_FIFTEENTH') {
    return lunar.day === 1 || lunar.day === 15;
  }
  if (spec.kind === 'LUNAR_TEN_FAST') {
    return isTenFastDay(lunar);
  }
  const days = spec.lunarDays ?? [];
  if (days.includes(lunar.day)) return true;
  return lunar.smallMonth && lunar.day === 29 && days.includes(30);
}

/** 某日是否落在任务的任一暂停区间 [startDate, resumeDate) 内。 */
export function isPausedOn(pauses: PauseSpan[], date: LocalDate): boolean {
  for (const pause of pauses) {
    if (pause.startDate <= date && (pause.resumeDate === null || date < pause.resumeDate)) {
      return true;
    }
  }
  return false;
}

/** 校验用户新设或修改暂停的输入：只允许今天或未来起暂停，恢复日若非空须严格晚于开始日。 */
export function checkPauseInput(startDate: LocalDate, resumeDate: LocalDate | null, today: LocalDate): void {
  if (!isValidLocalDate(startDate)) throw new RuleViolation('INVALID_DATE', `Invalid pause start date: ${startDate}`);
  if (resumeDate !== null && !isValidLocalDate(resumeDate)) {
    throw new RuleViolation('INVALID_DATE', `Invalid pause resume date: ${resumeDate}`);
  }
  if (startDate < today) {
    throw new RuleViolation('PAST_PAUSE_START', 'Pause start date cannot be earlier than today');
  }
  if (resumeDate !== null && resumeDate <= startDate) {
    throw new RuleViolation('INVALID_PAUSE_RANGE', 'Pause resume date must be strictly after start date');
  }
}

/**
 * 无时钟依赖的暂停区间集一致性校验（供 DatasetCheck 与服务写前复核）：
 * 每段日期合法、resumeDate > startDate、至多 1 段 resumeDate === null、任意两段 [start, resume) 互不重叠。
 */
export function validatePauseSpans(pauses: PauseSpan[]): void {
  let openCount = 0;
  for (const pause of pauses) {
    if (!isValidLocalDate(pause.startDate)) throw new RuleViolation('INVALID_DATE', `Invalid pause start date: ${pause.startDate}`);
    if (pause.resumeDate !== null) {
      if (!isValidLocalDate(pause.resumeDate)) throw new RuleViolation('INVALID_DATE', `Invalid pause resume date: ${pause.resumeDate}`);
      if (pause.resumeDate <= pause.startDate) {
        throw new RuleViolation('INVALID_PAUSE_RANGE', 'Pause resume date must be strictly after start date');
      }
    } else {
      openCount++;
    }
  }
  if (openCount > 1) {
    throw new RuleViolation('PAUSE_OVERLAP', 'A task cannot have more than one open-ended pause');
  }
  const sorted = pauses.slice().sort((a: PauseSpan, b: PauseSpan): number => {
    if (a.startDate !== b.startDate) return a.startDate < b.startDate ? -1 : 1;
    if (a.resumeDate === b.resumeDate) return 0;
    if (a.resumeDate === null) return 1;
    if (b.resumeDate === null) return -1;
    return a.resumeDate < b.resumeDate ? -1 : 1;
  });
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (prev.resumeDate === null || curr.startDate < prev.resumeDate) {
      throw new RuleViolation('PAUSE_OVERLAP', `Overlapping pause spans around ${curr.startDate}`);
    }
  }
}
