/** 历史页：周日期条、整月网格、选中日期的标题与紧凑日课行。 */
import type { DayTask, DayView } from '../application/DayQueryService';
import { addDays, type LocalDate } from '../domain/LocalDate';
import { amount, monthDay, weekday } from './Format';
import { taskRow, type ValueTone } from './TodayView';
import { LatestRead } from './LatestRead';
import type { LunarLines } from './LunarText';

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
  weekdays: string[];
  weeks: (DayCell | null)[][];
}

/** 日期条只有一套格子：周条是整月里选中周这一行，拉开收起只改露出多少行，不换格子。 */
export interface StripCell {
  day: DayCell;
  inMonth: boolean; // 选中周补上的邻月日期只在周条里显示，整月时淡成空位
}

export interface StripRow {
  cells: (StripCell | null)[];
  selected: boolean;
}

export interface DateStripModel {
  weekdays: string[];
  rows: StripRow[];
}

export interface HistoryRowModel {
  taskId: string;
  name: string;
  archivedTag: string | null;
  valueText: string;
  valueTag: string | null; // 达标时的“· 已达标”，单独上金色
  valueTone: ValueTone;
  note: string | null;
  backfill: boolean; // 当天没有记录：行尾画“补记”胶囊；整行仍是唯一点击区
  accessibilityText: string;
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

export function maxNavigableDate(today: LocalDate, recordedDates: LocalDate[]): LocalDate {
  return recordedDates.reduce((latest: string, date: string): string => date > latest ? date : latest, today);
}

/** 未来空格不可选；保留原来的日数/星期意图，再落到最近的可选日（同距取较早日）。 */
function allowedDate(moved: LocalDate, today: LocalDate, recordedDates: LocalDate[]): LocalDate {
  const max = maxNavigableDate(today, recordedDates);
  const target = moved > max ? max : moved;
  if (target <= today || recordedDates.includes(target)) return target;
  let nearest = today;
  for (const date of recordedDates) {
    if (date <= today) continue;
    const distance = Math.abs(Date.parse(date) - Date.parse(target));
    const best = Math.abs(Date.parse(nearest) - Date.parse(target));
    if (distance < best || (distance === best && date < nearest)) nearest = date;
  }
  return nearest;
}

export function shiftWeek(selected: LocalDate, weeks: number, today: LocalDate, recordedDates: LocalDate[] = []): LocalDate {
  const moved = addDays(selected, weeks * 7);
  return allowedDate(moved, today, recordedDates);
}

/** 先定位目标月再截断日数，避免 31 日直接加月溢出；未来只落到已有记录日。 */
export function shiftMonth(selected: LocalDate, months: number, today: LocalDate, recordedDates: LocalDate[] = []): LocalDate {
  const p = parts(selected);
  const last = new Date(Date.UTC(p[0], p[1] + months, 0));
  const moved = new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), Math.min(p[2], last.getUTCDate())))
    .toISOString().slice(0, 10);
  return allowedDate(moved, today, recordedDates);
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
  const grid: MonthGrid = { title: monthTitleOf(selected), weekdays: WEEKDAY_NAMES, weeks: weeks };
  return grid;
}

export type HistoryBody = 'ERROR' | 'LOADING' | 'DAY';

/** 重读期间仍显示上一次读到的那天，只有第一次读到之前显示“正在读取…”，切换日期不闪屏。 */
export function historyBody(loadError: string | null, view: DayView | null): HistoryBody {
  if (loadError !== null) return 'ERROR';
  return view === null ? 'LOADING' : 'DAY';
}

export function dayTitle(date: LocalDate, today: LocalDate, lunar: LunarLines | null = null): string {
  return dayTitleSegments(date, today, lunar).join(' ');
}

/** 日期、星期与“今天”分别换行，分隔点留在星期末尾。 */
export function dayTitleSegments(date: LocalDate, today: LocalDate, lunar: LunarLines | null = null): string[] {
  if (lunar !== null) return lunar.segments; // 农历与斋日开关打开时，标题已由 withLunar 接上农历
  return date === today ? [monthDay(date), `${weekday(date)} ·`, '今天'] : [monthDay(date), weekday(date)];
}

/** 未来日只展示可更正的已有记录，保留实际量为 0 的记录。 */
export function historyTasks(view: DayView, today: LocalDate): DayTask[] {
  return view.tasks.filter((task: DayTask): boolean => view.date <= today || task.actual !== null);
}

/** 日期格合并为一个读屏焦点，未来已有记录要说明只能更正。 */
export function dayCellText(day: DayCell): string {
  let state = '没有记录';
  if (day.state === 'RECORDED') state = '已记录';
  if (day.state === 'FUTURE') state = '未来日期，不可选';
  if (day.state === 'FUTURE_RECORDED') state = '已记录，仅可修改已有记录';
  return `${monthDay(day.date)} 周${day.weekday}，${state}${day.selected ? '，已选中' : ''}`;
}

export function dateStrip(selected: LocalDate, today: LocalDate, recordedDates: LocalDate[]): DateStripModel {
  const grid = monthGrid(selected, today, recordedDates);
  const week = weekStrip(selected, today, recordedDates).days;
  const rows = grid.weeks.map((cells: (DayCell | null)[]): StripRow => {
    const isSelected = cells.some((day: DayCell | null): boolean => day !== null && day.selected);
    const row: StripRow = {
      selected: isSelected,
      cells: cells.map((day: DayCell | null, index: number): StripCell | null => {
        if (day !== null) {
          const inside: StripCell = { day: day, inMonth: true };
          return inside;
        }
        if (!isSelected) return null;
        const outside: StripCell = { day: week[index], inMonth: false };
        return outside;
      }),
    };
    return row;
  });
  const model: DateStripModel = { weekdays: grid.weekdays, rows: rows };
  return model;
}

export interface HistoryReadPort {
  today(): Promise<LocalDate>;
  recordedDates(from: LocalDate, to: LocalDate): Promise<LocalDate[]>;
  dayView(date: LocalDate): Promise<DayView>;
}

export interface HistoryReadResult {
  date: LocalDate;
  today: LocalDate;
  recordedDates: LocalDate[];
  view: DayView;
}

/** 查询编号在任何 await 前递增；同一天的刷新也不能接受旧结果或旧错误。 */
export class HistoryRead {
  private latest: LatestRead<HistoryReadResult> = new LatestRead<HistoryReadResult>();

  async read(selected: LocalDate, connect: () => Promise<HistoryReadPort>): Promise<HistoryReadResult | null> {
    return this.latest.read(async (current: () => boolean): Promise<HistoryReadResult | null> => {
      const port = await connect();
      const today = await port.today();
      const date = selected === '' ? today : selected;
      // 周与整月都从这里取：拉开收起不用等读取，点下去就能动。
      const week = weekRange(date).from;
      const month = `${date.slice(0, 7)}-01`;
      const from = week < month ? week : month;
      // 同时发现可见范围之外的未来旧记录，才有依据允许跨周/月前进。
      const recordedDates = await port.recordedDates(from < today ? from : today, '9999-12-31');
      if (!current()) return null;
      const view = await port.dayView(date);
      const result: HistoryReadResult = { date: date, today: today, recordedDates: recordedDates, view: view };
      return result;
    });
  }
}

export function historyRow(task: DayTask): HistoryRowModel {
  const row = taskRow(task);
  const reached = row.valueTone === 'GOLD';
  const value = task.actual === null ? '补记'
    : row.valueSuffix === null || reached ? row.valueText : `${row.valueText} ${row.valueSuffix}`;
  // 达标时今日读屏句可能省略目标；历史仍须交代当日生效的目标。
  const goal = task.target === null ? null : `目标 ${amount(task.target, task.unit)}`;
  const spoken = goal !== null && !row.accessibilityText.includes(goal)
    ? `${row.accessibilityText}，${goal}` : row.accessibilityText;
  const model: HistoryRowModel = {
    taskId: row.taskId, name: row.name, valueText: value,
    valueTag: reached ? row.valueSuffix : null,
    valueTone: row.valueTone,
    // 部次放到第二行，给名称与当日数量留出首行空间。
    note: task.kind === 'SEQUENTIAL' ? `${row.nameNote} · ${row.note}` : null,
    backfill: task.actual === null,
    accessibilityText: task.archived ? `${spoken}，已归档` : spoken,
    archivedTag: task.archived ? '已归档' : null,
  };
  return model;
}
