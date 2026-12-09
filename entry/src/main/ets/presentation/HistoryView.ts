/** 历史页：周日期条、整月网格、选中日期的方案 A 抬头与已记/未记分组折叠模型。 */
import type { DayTask, DayView } from '../application/DayQueryService';
import { addDays, DEFAULT_DAY_START_HOUR, practiceDate, type LocalClock, type LocalDate } from '../domain/LocalDate';
import { amount, monthDay, weekday } from './Format';
import { CHROME_MAX_FONT_SCALE } from './TextScale';
import { offPlanGroupTitle, taskRow, type ValueTone } from './TodayView';
import { LatestRead } from './LatestRead';
import type { LunarLines } from './LunarText';

export type DayState = 'RECORDED' | 'EMPTY' | 'FUTURE' | 'FUTURE_RECORDED';

/** 已记录组默认展示条数与全展上限（总数 <= 5 全展，>= 6 折叠为前 4 条 + 卡底展开）。 */
export const HISTORY_RECORDED_LIMIT: number = 4;
export const HISTORY_RECORDED_NO_COLLAPSE_MAX: number = 5;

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
  taskIndex: number; // 在当天过滤后 tasks 中的原索引，便于打开对应记录面板与生成稳定 ID
  name: string;
  archivedTag: string | null;
  valueText: string;
  valueTag: string | null; // 达标时的“· 已达标”，单独上金色
  valueTone: ValueTone;
  reached: boolean;        // 已达标：左侧 2vp 细竖签着金色，否则深灰绿
  dropReachedTag: boolean; // 长经名配大数字时将“已达标”下沉到第二行右侧，避免首行截断
  note: string | null;         // 顺序通读的完整回看短句（兼容旧语义与长经名达标下沉回退）；非顺序日课为 null
  subNote: string | null;      // 卡片副行左侧 L2 文本：顺序已记为当日区间、顺序未记为部次坐标、固定品为经源出处
  subHighlight: string | null; // 紧随 subNote 的独立高亮标签（如顺序已记“读完一部”，用 ink 深灰绿点亮）
  subTrail: string | null;     // 卡片副行右侧 L3 坐标（顺序已记“第 1 部 5/13”，与今日页右下角同位同档）
  backfill: boolean;           // 当天没有记录：退回纸面平铺，行尾画“＋ 记录／补记”轻入口
  offPlanReason: 'SCHEDULE' | 'PAUSED' | null; // 非计划日或暂停日原因；计划内为 null
  accessibilityText: string;
}

export interface HistoryDayGroups {
  recorded: HistoryRowModel[];
  unrecorded: HistoryRowModel[];
  offPlan: HistoryRowModel[];
  offPlanTitle: string;
  recordedCount: number;
  reachedCount: number;
  allReached: boolean;
  collapsible: boolean;
  hiddenCount: number;
  defaultUnrecordedOpen: boolean;
}

export const WEEKDAY_NAMES: string[] = ['一', '二', '三', '四', '五', '六', '日'];

/** 首帧尚未读回权威修习日时按默认日界算出预览日期，稳定页头月份宽度与周日历高度；权威日期仍由 HistoryRead 覆盖。 */
export function initialHistoryDate(clock: LocalClock, dayStartHour: number = DEFAULT_DAY_START_HOUR): LocalDate {
  return practiceDate(clock, dayStartHour);
}

/** 首帧 onAreaChange 回调前估算收起态顶部栏高度（含状态栏安全区、页头、星期行、周条与把手），避免冷启动切入时内容区错位跳动。 */
export function historyTopChromeEstimate(safeAreaTop: number, fontScale: number): number {
  const scale: number = Math.min(CHROME_MAX_FONT_SCALE, Math.max(1, fontScale));
  const pageHead: number = 12 + Math.max(48, Math.ceil(26 * scale * 1.35)) + 4;
  const weekdayRow: number = 12 + Math.ceil(13 * scale * 1.35);
  const dateRow: number = Math.max(48, 16 + Math.ceil(17 * scale * 1.35) + 4 + 5);
  return safeAreaTop + pageHead + weekdayRow + dateRow + 23.5;
}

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

export function dayMainTitle(date: LocalDate): string {
  return monthDay(date);
}

export function daySubTitle(date: LocalDate, today: LocalDate): string {
  return date === today ? `${weekday(date)} · 今天` : weekday(date);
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
  if (day.state === 'FUTURE_RECORDED') state = '已记录，只能修改已有记录';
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

/** 历史页右上角农历入口文案：农历与斋日/纪念日合为一行短句，点击进佛菩萨纪念日页。 */
export function historyLunarText(lunar: LunarLines): string {
  return lunar.marks !== null ? `${lunar.lunar} · ${lunar.marks}` : lunar.lunar;
}

export function historyRow(task: DayTask, isToday: boolean = false, taskIndex: number = 0): HistoryRowModel {
  const row = taskRow(task);
  const reached = row.valueTone === 'GOLD';
  const value = task.actual === null ? (isToday ? '记录' : '补记')
    : row.valueSuffix === null || reached ? row.valueText : `${row.valueText} ${row.valueSuffix}`;
  // 达标时今日读屏句可能省略目标；历史仍须交代当日生效的目标。
  const goal = task.target === null ? null : `目标 ${amount(task.target, task.unit)}`;
  const spoken = goal !== null && !row.accessibilityText.includes(goal)
    ? `${row.accessibilityText}，${goal}` : row.accessibilityText;
  // 顺序通读历史行只回看当日事实与部次坐标，不出现面向此刻的“下次”提示；已记行左右分层（左 L2 品目/读完，右 L3 部次坐标）。
  let seqNote: string | null = null;
  let subNote: string | null = row.fixedSource;
  let subHighlight: string | null = null;
  let subTrail: string | null = null;
  if (task.kind === 'SEQUENTIAL' && row.sequenceProgressText !== null) {
    if (task.actual === null) {
      seqNote = row.sequenceProgressText;
      subNote = row.sequenceProgressText;
    } else {
      const parts: string[] = [];
      if (row.note !== null) parts.push(row.note);
      if (row.sequenceFinishedTag !== null) parts.push(row.sequenceFinishedTag);
      parts.push(row.sequenceProgressText);
      seqNote = parts.join(' · ');
      subNote = row.note;
      subHighlight = row.sequenceFinishedTag;
      subTrail = row.sequenceProgressText;
    }
  }
  // 长经名配大数字且已达标时，将“已达标”下沉到第 2 行右侧，防止首行经名被挤断。
  const dropReachedTag = reached && ((row.name.length >= 8 && value.length >= 5) || row.name.length + value.length >= 15);
  const model: HistoryRowModel = {
    taskId: row.taskId,
    taskIndex: taskIndex,
    name: row.name,
    valueText: value,
    valueTag: reached ? row.valueSuffix : null,
    valueTone: row.valueTone,
    reached: reached,
    dropReachedTag: dropReachedTag,
    note: seqNote,
    subNote: subNote,
    subHighlight: subHighlight,
    subTrail: subTrail,
    backfill: task.actual === null,
    offPlanReason: task.planned === false ? (task.offPlanReason ?? 'SCHEDULE') : null,
    accessibilityText: task.archived ? `${spoken}，已归档` : spoken,
    archivedTag: task.archived ? '已归档' : null,
  };
  return model;
}

/** 按当天记录与计划状态分三组：已记录（含计划外临时补记）/ 计划内未记录 / 计划外或已暂停且未记录。 */
export function historyDayGroups(view: DayView, today: LocalDate): HistoryDayGroups {
  const tasks = historyTasks(view, today);
  const isToday = view.date === today;
  const recorded: HistoryRowModel[] = [];
  const unrecorded: HistoryRowModel[] = [];
  const offPlan: HistoryRowModel[] = [];
  const offPlanRaw: DayTask[] = [];
  tasks.forEach((task: DayTask, index: number): void => {
    const model = historyRow(task, isToday, index);
    if (!model.backfill) {
      recorded.push(model);
    } else if (task.planned === false) {
      offPlan.push(model);
      offPlanRaw.push(task);
    } else {
      unrecorded.push(model);
    }
  });
  const collapsible = recorded.length > HISTORY_RECORDED_NO_COLLAPSE_MAX;
  const reachedCount = view.summary.reached;
  const allReached = recorded.length > 0 && view.summary.targeted > 0 && reachedCount === view.summary.targeted;
  const groups: HistoryDayGroups = {
    recorded: recorded,
    unrecorded: unrecorded,
    offPlan: offPlan,
    offPlanTitle: offPlanRaw.length > 0 ? offPlanGroupTitle(offPlanRaw) : '',
    recordedCount: recorded.length,
    reachedCount: reachedCount,
    allReached: allReached,
    collapsible: collapsible,
    hiddenCount: collapsible ? recorded.length - HISTORY_RECORDED_LIMIT : 0,
    defaultUnrecordedOpen: false,
  };
  return groups;
}

/** 已记录组当前可见行：总数不超过 5 条或已展开时全展，否则只展示前 4 条。 */
export function visibleRecordedRows(recorded: HistoryRowModel[], expanded: boolean): HistoryRowModel[] {
  if (expanded || recorded.length <= HISTORY_RECORDED_NO_COLLAPSE_MAX) return recorded;
  return recorded.slice(0, HISTORY_RECORDED_LIMIT);
}
