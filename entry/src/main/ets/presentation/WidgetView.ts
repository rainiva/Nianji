/**
 * 桌面卡片的显示模型（产品规划“桌面卡片”，ADR-032）：由今日页同一份当天视图算出，行尾写法取自今日页的行。
 * 小卡与中卡共用；只含日课，不含自由选品。点卡片的参数也在这里编码与解析，卡片与应用两边共用。
 */
import { DayQueryService, type DayTask, type DayView } from '../application/DayQueryService';
import type { LunarPort } from '../application/LunarPort';
import { readSettings } from '../application/SettingsService';
import type { SqlReadDatabase } from '../application/SqlPort';
import { minutesUntilNextDayStart, practiceDate, type LocalDate } from '../domain/LocalDate';
import { amount, monthDay } from './Format';
import {
  dayLotus, taskRow, type ClockReading, type LotusState, type QuickUndo, type TaskRowModel, type ValueTone
} from './TodayView';

/** 中卡最多列几项：行要高、点得准（2026-11-22 用户选定）。 */
export const WIDGET_ROWS: number = 2;

export interface WidgetRow {
  taskId: string;
  name: string;
  subtitle: string;             // 中卡玉牌副标题：目标 10,000 声 / 下次第1品 序品 / 未记录 / 已记 1,800 / 3,000 声
  valueText: string;
  valueSuffix: string | null;
  tone: ValueTone;
  accessibilityText: string;
  recordLabel: string | null;   // 能在卡片上直接按目标记录时为“记 450 声”，与今日页行尾按钮同一判断；否则 null
  actionLabel: string;          // 中卡玉牌底部按钮文案：可直记时同 recordLabel，否则为“记录品数”“继续记录”“记录”
}

/** 中卡行 ForEach 键：包含名称、数值、后缀、按钮文案与撤销态，任一变化时触发重画。 */
export function widgetRowKey(row: WidgetRow, undoTaskId: string | null): string {
  return `${row.taskId}|${row.name}|${row.valueText}|${row.valueSuffix}|${row.recordLabel}|${undoTaskId === row.taskId}`;
}

/** 卡片上刚按目标记下、还能撤销的那一项（只用于显示；撤销所需的行版本留在应用里）。 */
export interface WidgetUndo {
  taskId: string;
  name: string;
  amountText: string; // “21 遍”
}

/** 桌面卡片一点即记之前的守卫：卡片仍是今天且该项今天计划内仍可按目标记录时才返回它。 */
export function cardRecordTask(today: LocalDate, cardDate: LocalDate, view: DayView | null, taskId: string): DayTask | null {
  if (today !== cardDate || view === null) return null;
  const task = view.tasks.find((item: DayTask): boolean => item.taskId === taskId);
  if (task === undefined || task.archived || task.planned === false || taskRow(task).primaryAction !== 'RECORD_TARGET') return null;
  return task;
}

export interface WidgetCard {
  unavailable: boolean;        // 读不到数据（库不存在、版本不符、打开失败）：只显示“打开念迹”
  date: LocalDate | '';        // 卡片显示的修习日；占位为空。卡片上记录时带回，应用据此拒绝写进已过去的一天
  undo: WidgetUndo | null;     // 刚在卡片上记下、约 4 秒内可撤销的那一项
  empty: boolean;              // 今天没有日课
  emptyText: string | null;
  title: string;
  dateText: string;
  lotus: LotusState | null;
  allReached: boolean;
  countText: string;           // “4/6”
  recorded: number;            // 小卡大字“4”
  total: number;               // 小卡小字“/6”
  reachedSummary: string | null; // 小卡进度态右端：“达标 1/5”；无目标日课时为 null
  smallSummary: string;        // 小卡：“已记录 · 达标 1/5”或“全部达标”
  mediumSummary: string;       // 中卡达标摘要：“4/6 · 达标 1/5”
  mediumStatus: string;        // 中卡顶栏右端：有未记项时“4/6 · 剩 2 项”，全记完达标时“6/6 · 全部达标”，否则同 mediumSummary
  rows: WidgetRow[];           // 中卡智能递补的最多 2 项待办（可直记未记 → 其余未记 → 部分记录未达标）；全完成为空
  overflowText: string | null; // 其余隐藏项摘要：“另 3 项 · 1 项未记录”
  next: WidgetRow | null;      // 小卡：按今日页顺序第一项能按目标记录的；没有为 null
  nextNote: string | null;     // 小卡：“目标 21 遍”（精简避免窄卡裁掉单位）
  remainingText: string | null; // 小卡：没有能直接记的、但还有未记录的时为“还有 2 项未记录”
  accessibilityText: string;
}

const TITLE: string = '今日日课';

function placeholder(unavailable: boolean, emptyText: string, date: LocalDate | '', dateText: string, spoken: string): WidgetCard {
  const card: WidgetCard = {
    date: date, undo: null,
    unavailable: unavailable, empty: true, emptyText: emptyText, title: TITLE, dateText: dateText, lotus: null,
    allReached: false, countText: '', recorded: 0, total: 0, reachedSummary: null, smallSummary: '', mediumSummary: '', mediumStatus: '', rows: [],
    overflowText: null, next: null, nextNote: null, remainingText: null,
    accessibilityText: spoken,
  };
  return card;
}

function rowSubtitle(task: DayTask, today: TaskRowModel): string {
  if (today.primaryAction === 'RECORD_TARGET') return `目标 ${amount(task.target as number, task.unit)}`;
  if (task.kind === 'SEQUENTIAL' && task.actual === null) return today.note ?? '顺序通读';
  if (task.actual === null) return '未记录';
  return today.valueSuffix === null ? `已记 ${today.valueText}` : `已记 ${today.valueText} ${today.valueSuffix}`;
}

function rowActionLabel(task: DayTask, today: TaskRowModel): string {
  if (today.primaryAction === 'RECORD_TARGET' && today.primaryLabel !== null) return today.primaryLabel;
  if (task.kind === 'SEQUENTIAL') return '记录品数';
  if (task.actual !== null) return '继续记录';
  return '记录';
}

function rowOf(task: DayTask): WidgetRow {
  const today: TaskRowModel = taskRow(task);
  const recordLabel: string | null = today.primaryAction === 'RECORD_TARGET' ? today.primaryLabel : null;
  const row: WidgetRow = {
    taskId: today.taskId, name: today.name, subtitle: rowSubtitle(task, today),
    valueText: today.valueText, valueSuffix: today.valueSuffix,
    tone: today.valueTone, accessibilityText: today.accessibilityText,
    recordLabel: recordLabel, actionLabel: rowActionLabel(task, today),
  };
  return row;
}

/** 中卡智能递补队列：未记录可直记 → 其余未记录 → 已记录未达标，每梯队保持今日页顺序，最多取 WIDGET_ROWS 项。 */
function mediumSlots(tasks: DayTask[]): DayTask[] {
  const oneTap: DayTask[] = [];
  const otherUnrecorded: DayTask[] = [];
  const partial: DayTask[] = [];
  for (const task of tasks) {
    if (taskRow(task).primaryAction === 'RECORD_TARGET') oneTap.push(task);
    else if (task.actual === null) otherUnrecorded.push(task);
    else if (task.target !== null && task.status !== 'REACHED') partial.push(task);
  }
  return oneTap.concat(otherUnrecorded, partial).slice(0, WIDGET_ROWS);
}

function overflowOf(hidden: DayTask[]): string | null {
  if (hidden.length === 0) return null;
  const unrecorded = hidden.filter((task: DayTask): boolean => task.actual === null).length;
  return unrecorded === 0 ? `另 ${hidden.length} 项` : `另 ${hidden.length} 项 · ${unrecorded} 项未记录`;
}

export function widgetCard(view: DayView | null): WidgetCard {
  if (view === null) return placeholder(true, '打开念迹', '', '', '念迹，打开念迹');
  const dateText = monthDay(view.date);
  if (view.tasks.length === 0) return placeholder(false, '从一项日课开始', view.date, dateText, `${TITLE}，从一项日课开始`);
  const plannedTasks = view.tasks.filter((task: DayTask): boolean => task.planned !== false);
  if (plannedTasks.length === 0) {
    return placeholder(false, '今日无计划日课', view.date, dateText, `${TITLE}，今日无计划日课`);
  }
  const summary = view.summary;
  const lotus = dayLotus(view);
  const allReached = lotus === 'FULL';
  const countText = `${summary.recorded}/${summary.total}`;
  const reachedText = summary.targeted > 0 ? `达标 ${summary.reached}/${summary.targeted}` : null;
  let spoken = `${TITLE}，全部达标，${dateText}`;
  if (!allReached) {
    const reachedSpoken = reachedText === null ? '' : `，达标 ${summary.reached} 项，共 ${summary.targeted} 项`;
    spoken = `${TITLE}，已记录 ${summary.recorded} 项，共 ${summary.total} 项${reachedSpoken}，${dateText}`;
  }
  // 小卡的“下一项”与中卡“记 N”同一判断（今日页的按目标记录），仅限今日计划内日课。
  const nextTask = plannedTasks.find((task: DayTask): boolean => taskRow(task).primaryAction === 'RECORD_TARGET');
  const unrecorded = plannedTasks.filter((task: DayTask): boolean => task.actual === null).length;
  const shownTasks = mediumSlots(plannedTasks);
  const shownIds = new Set<string>(shownTasks.map((task: DayTask): string => task.taskId));
  const hiddenTasks = plannedTasks.filter((task: DayTask): boolean => !shownIds.has(task.taskId));
  const mediumSummary = reachedText === null ? countText : `${countText} · ${reachedText}`;
  const mediumStatus = unrecorded > 0 ? `${countText} · 剩 ${unrecorded} 项`
    : (allReached ? `${countText} · 全部达标` : mediumSummary);
  const card: WidgetCard = {
    date: view.date, undo: null,
    unavailable: false, empty: false, emptyText: null, title: TITLE, dateText: dateText, lotus: lotus,
    allReached: allReached, countText: countText, recorded: summary.recorded, total: summary.total,
    reachedSummary: reachedText,
    smallSummary: allReached ? '全部达标' : reachedText === null ? '已记录' : `已记录 · ${reachedText}`,
    mediumSummary: mediumSummary,
    mediumStatus: mediumStatus,
    rows: shownTasks.map(rowOf),
    overflowText: shownTasks.length === 0 ? null : overflowOf(hiddenTasks),
    next: nextTask === undefined ? null : rowOf(nextTask),
    nextNote: nextTask === undefined ? null : `目标 ${amount(nextTask.target as number, nextTask.unit)}`,
    remainingText: nextTask === undefined && unrecorded > 0 ? `还有 ${unrecorded} 项未记录` : null,
    accessibilityText: spoken,
  };
  return card;
}

/** 点卡片后要打开什么：taskId 为 null 只打开今日页，否则再弹出那项的记录面板。 */
export interface WidgetLaunch {
  taskId: string | null;
}

const LAUNCH_KEY: string = 'nianji';
const LAUNCH_TODAY: string = 'today';
const TASK_KEY: string = 'task';

/** 卡片 postCardAction 的 router 参数；系统把它序列化成 JSON 字符串放进 want.parameters.params。 */
export function widgetParams(taskId: string | null): Record<string, string> {
  const params: Record<string, string> = {};
  params[LAUNCH_KEY] = LAUNCH_TODAY;
  if (taskId !== null) params[TASK_KEY] = taskId;
  return params;
}

/** 解析 want.parameters.params；不是念迹卡片发来的一律返回 null。 */
export function widgetLaunch(paramsJson: string | undefined): WidgetLaunch | null {
  const record = parseRecord(paramsJson);
  if (record === null || record[LAUNCH_KEY] !== LAUNCH_TODAY) return null;
  const task = record[TASK_KEY];
  if (task !== undefined && typeof task !== 'string') return null;
  const launch: WidgetLaunch = { taskId: task === undefined ? null : task as string };
  return launch;
}

/** 卡片的定时刷新最短 5 分钟（formProvider.setFormNextRefreshTime）；过日界后多等 1 分钟再刷，免得刷早了还是前一天。 */
export const WIDGET_MIN_REFRESH_MINUTES: number = 5;

export interface WidgetSnapshot {
  card: WidgetCard;
  refreshMinutes: number; // 到下一次换天刷新的分钟数
}

/**
 * 读一次卡片内容：应用用自己的排队连接、卡片扩展用只读连接，走同一个今日查询。
 * 修习日由设置里的日界时间与本机时刻算出，与今日页同一规则。
 */
export async function loadWidget(db: SqlReadDatabase, now: ClockReading, lunar: LunarPort): Promise<WidgetSnapshot> {
  const settings = await readSettings(db);
  const today: LocalDate = practiceDate({ year: now.year, month: now.month, day: now.day, hour: now.hour }, settings.dayStartHour);
  const days = new DayQueryService(db, { today: (): Promise<LocalDate> => Promise.resolve(today) }, lunar);
  const snapshot: WidgetSnapshot = {
    card: widgetCard(await days.dayView(today)),
    refreshMinutes: Math.max(WIDGET_MIN_REFRESH_MINUTES, minutesUntilNextDayStart(now.hour, now.minute, settings.dayStartHour) + 1),
  };
  return snapshot;
}

/** 卡片上按目标记录：一点即记，约 4 秒内原地可撤销（产品规划“桌面卡片”，时长同今日页 QUICK_UNDO_MS）。 */
export const WIDGET_UNDO_LABEL: string = '撤销';
/** 卡片上残留的“撤销”超过这么久再点也不删，只刷新卡片（应用进程被冻结时 4 秒收起会延迟）。 */
export const WIDGET_UNDO_MAX_AGE_MS: number = 10000;
/** “记 N”与“撤销”都经卡片 call 事件在后台拉起 EntryAbility，由它注册的这两个方法处理。 */
export const WIDGET_RECORD_METHOD: string = 'nianjiRecordTarget';
export const WIDGET_UNDO_METHOD: string = 'nianjiUndoTarget';
const RECORD: string = 'record';
const UNDO: string = 'undo';
const DATE_KEY: string = 'date';

/** 同一份卡片内容，标出刚记下、可撤销的那一项；不是卡片显示的那一天（已过日界）时不标。 */
export function withUndo(card: WidgetCard, undo: QuickUndo | null): WidgetCard {
  const shown: WidgetUndo | null = undo === null || undo.date !== card.date ? null
    : { taskId: undo.taskId, name: undo.name, amountText: undo.amountText };
  const marked: WidgetCard = {
    unavailable: card.unavailable, date: card.date, undo: shown, empty: card.empty, emptyText: card.emptyText,
    title: card.title, dateText: card.dateText, lotus: card.lotus, allReached: card.allReached, countText: card.countText,
    recorded: card.recorded, total: card.total, reachedSummary: card.reachedSummary, smallSummary: card.smallSummary, mediumSummary: card.mediumSummary,
    mediumStatus: card.mediumStatus, rows: card.rows, overflowText: card.overflowText, accessibilityText: card.accessibilityText,
    next: card.next, nextNote: card.nextNote, remainingText: card.remainingText,
  };
  return marked;
}

/** 卡片极细进度轨填充百分比（0～100），供小卡 S3 与中卡右格进度卡共用。 */
export function widgetProgressPercent(recorded: number, total: number): number {
  if (total <= 0 || recorded <= 0) return 0;
  return Math.min(100, Math.round(recorded * 100 / total));
}

/** 小卡的重画键：撤销态、下一项、计数、达标摘要与剩余提示任一变化时重画。 */
export function widgetSmallKey(card: WidgetCard, undoTaskId: string = '', undoName: string = ''): string {
  const next = card.next === null ? '' : `${card.next.taskId}|${card.next.name}|${card.next.recordLabel}`;
  return `${undoTaskId}|${undoName}|${next}|${card.countText}|${card.reachedSummary ?? ''}|${card.remainingText ?? ''}|${card.dateText}|${card.allReached}`;
}

/** 中卡的重画键：撤销态、可见玉牌列表、进度状态或空态任一变化时触发整卡重画。 */
export function widgetMediumKey(card: WidgetCard, undoTaskId: string = '', undoName: string = ''): string {
  const slots = card.rows
    .map((row: WidgetRow): string => `${row.taskId}:${row.name}:${row.subtitle}:${row.recordLabel ?? ''}:${row.actionLabel}`)
    .join(';');
  return `${undoTaskId}|${undoName}|${card.empty}|${card.mediumStatus}|${card.allReached}|${card.dateText}|${slots}`;
}

/**
 * 推送给卡片的顶层绑定数据：把撤销态拆成顶层非空基础字段（空串表示无撤销）并附递增序号，
 * 避免跨进程 LocalStorage 更新时忽略嵌套对象中的 null 字段而残留旧的“撤销”按钮。
 */
export function widgetBindingPayload(card: WidgetCard, seq: number): Record<string, Object> {
  const data: Record<string, Object> = {};
  data['card'] = card;
  data['undoTaskId'] = card.undo === null ? '' : card.undo.taskId;
  data['undoName'] = card.undo === null ? '' : card.undo.name;
  data['undoAmount'] = card.undo === null ? '' : card.undo.amountText;
  data['undoSeq'] = seq;
  return data;
}

/** 应用记下的、等待卡片撤销的那一笔；recordedAtMs 为写入时刻。 */
export interface PendingCardUndo {
  undo: QuickUndo;
  recordedAtMs: number;
}

function parseRecord(json: string | undefined): Record<string, Object> | null {
  if (json === undefined || json === '') return null;
  let parsed: Object | null = null;
  try {
    parsed = JSON.parse(json) as Object | null;
  } catch (error) {
    return null;
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  return parsed as Record<string, Object>;
}

export interface WidgetRecordRequest {
  taskId: string;
  date: LocalDate;
}

function cardCallParams(method: string, action: string, taskId: string, date: LocalDate): Record<string, string> {
  const params: Record<string, string> = {};
  params['method'] = method;
  params[LAUNCH_KEY] = action;
  params[TASK_KEY] = taskId;
  params[DATE_KEY] = date;
  return params;
}

function cardCallRequest(json: string | undefined, action: string): WidgetRecordRequest | null {
  let record = parseRecord(json);
  // 系统转交的参数串格式官方文档未写明：也接受包在 params 里一层的写法。
  const nested = record === null ? undefined : record['params'];
  if (record !== null && record[LAUNCH_KEY] === undefined && nested !== undefined) {
    record = typeof nested === 'string' ? parseRecord(nested as string)
      : typeof nested === 'object' && nested !== null ? nested as Record<string, Object> : null;
  }
  if (record === null || record[LAUNCH_KEY] !== action) return null;
  const task = record[TASK_KEY];
  const date = record[DATE_KEY];
  if (typeof task !== 'string' || task === '' || typeof date !== 'string' || date === '') return null;
  const request: WidgetRecordRequest = { taskId: task as string, date: date as string };
  return request;
}

/** 点“记 N”：卡片 call 事件的参数（method 必填）。带上卡片显示的修习日。 */
export function widgetRecordParams(taskId: string, date: LocalDate): Record<string, string> {
  return cardCallParams(WIDGET_RECORD_METHOD, RECORD, taskId, date);
}

/** 解析 call 事件读到的参数串；格式不对一律返回 null，不写入。 */
export function widgetRecordRequest(json: string | undefined): WidgetRecordRequest | null {
  return cardCallRequest(json, RECORD);
}

/** 点“撤销”：卡片 call 事件的参数。 */
export function widgetUndoParams(taskId: string, date: LocalDate): Record<string, string> {
  return cardCallParams(WIDGET_UNDO_METHOD, UNDO, taskId, date);
}

/** 解析撤销请求；不是撤销参数一律返回 null，不删除。 */
export function widgetUndoRequest(json: string | undefined): WidgetRecordRequest | null {
  return cardCallRequest(json, UNDO);
}

/**
 * 卡片上点“撤销”时的守卫：须是应用刚记下的那一笔（同一项、同一天）且未超过 WIDGET_UNDO_MAX_AGE_MS；
 * 时钟倒拨也不删。删除本身仍由行版本守卫，期间被别处改过时拒绝。
 */
export function canUndoCardRecord(pending: PendingCardUndo | null, request: WidgetRecordRequest, nowMs: number): boolean {
  if (pending === null || pending.undo.taskId !== request.taskId || pending.undo.date !== request.date) return false;
  const age = nowMs - pending.recordedAtMs;
  return age >= 0 && age <= WIDGET_UNDO_MAX_AGE_MS;
}
