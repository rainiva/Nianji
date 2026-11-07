/** 历史页：周日期条、整月网格、选中日期的标题，以及历史日课行（在今日行模型上改“补记”“已归档”“当日目标”）。 */
import type { DayTask } from '../application/DayQueryService';
import { addDays, type LocalDate } from '../domain/LocalDate';
import { amount, monthDay, weekday } from './Format';
import { taskRow, type TaskRowModel } from './TodayView';

export type DayState = 'RECORDED' | 'EMPTY' | 'FUTURE' | 'FUTURE_RECORDED';

export interface DateRange {
  from: LocalDate;
  to: LocalDate;
}

export interface DayCell {
  date: LocalDate;
  day: string;     // “4”
  weekday: string; // “三”
  state: DayState;
  selected: boolean;
}

export interface WeekStrip {
  monthTitle: string;
  days: DayCell[];
}

export interface MonthGrid {
  title: string;
  weeks: (DayCell | null)[][];
}

export interface HistoryRowModel extends TaskRowModel {
  archivedTag: string | null;
}

const WEEKDAY_NAMES: string[] = ['一', '二', '三', '四', '五', '六', '日'];

function parts(date: LocalDate): number[] {
  return date.split('-').map((part: string): number => Number(part));
}

/** 周一为 0，周日为 6。 */
function weekIndex(date: LocalDate): number {
  const p = parts(date);
  return (new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay() + 6) % 7;
}

function cell(date: LocalDate, selected: LocalDate, today: LocalDate, recorded: Set<string>): DayCell {
  let state: DayState = recorded.has(date) ? 'RECORDED' : 'EMPTY';
  // 日界改晚后“明天”可能已有记录：可以点进去改已有的，不能新建（产品 P-08）。
  if (date > today) state = recorded.has(date) ? 'FUTURE_RECORDED' : 'FUTURE';
  const result: DayCell = {
    date: date, day: String(parts(date)[2]), weekday: WEEKDAY_NAMES[weekIndex(date)], state: state, selected: date === selected,
  };
  return result;
}

function monthTitleOf(date: LocalDate): string {
  const p = parts(date);
  return `${p[0]}年${p[1]}月`;
}

export function weekRange(selected: LocalDate): DateRange {
  const from = addDays(selected, -weekIndex(selected));
  const range: DateRange = { from: from, to: addDays(from, 6) };
  return range;
}

export function weekStrip(selected: LocalDate, today: LocalDate, recordedDates: LocalDate[]): WeekStrip {
  const recorded = new Set<string>(recordedDates);
  const from = weekRange(selected).from;
  const days: DayCell[] = [];
  for (let i = 0; i < 7; i++) days.push(cell(addDays(from, i), selected, today, recorded));
  const strip: WeekStrip = { monthTitle: monthTitleOf(selected), days: days };
  return strip;
}

export function shiftWeek(selected: LocalDate, weeks: number, today: LocalDate): LocalDate {
  const moved = addDays(selected, weeks * 7);
  return moved > today ? today : moved;
}

export function monthGrid(selected: LocalDate, today: LocalDate, recordedDates: LocalDate[]): MonthGrid {
  const recorded = new Set<string>(recordedDates);
  const p = parts(selected);
  const first = `${p[0]}-${String(p[1]).padStart(2, '0')}-01`;
  const weeks: (DayCell | null)[][] = [];
  let row: (DayCell | null)[] = [];
  for (let i = 0; i < weekIndex(first); i++) row.push(null);
  for (let date = first; parts(date)[1] === p[1]; date = addDays(date, 1)) {
    row.push(cell(date, selected, today, recorded));
    if (row.length === 7) {
      weeks.push(row);
      row = [];
    }
  }
  if (row.length > 0) {
    while (row.length < 7) row.push(null);
    weeks.push(row);
  }
  const grid: MonthGrid = { title: monthTitleOf(selected), weeks: weeks };
  return grid;
}

export function dayTitle(date: LocalDate, today: LocalDate): string {
  const base = `${monthDay(date)} ${weekday(date)}`;
  return date === today ? `${base} · 今天` : base;
}

export function historyRow(task: DayTask): HistoryRowModel {
  const row = taskRow(task);
  const goal = task.target === null ? null : `当日目标 ${amount(task.target, task.unit)}`;
  const model: HistoryRowModel = {
    taskId: row.taskId, name: row.name, nameNote: row.nameNote, valueText: row.valueText, valueSuffix: row.valueSuffix,
    valueTone: row.valueTone, circles: row.circles,
    note: goal === null ? row.note : `${goal} · ${row.note}`,
    primaryLabel: task.actual === null ? '补记' : null,
    primaryAction: task.actual === null ? 'OPEN_PANEL' : null,
    accessibilityText: task.archived ? `${row.accessibilityText}，已归档` : row.accessibilityText,
    archivedTag: task.archived ? '已归档' : null,
  };
  return model;
}
