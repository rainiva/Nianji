/**
 * 今日页的显示模型：无框双行页头（日期主标题、星期与日界标签、去双分母概览、三档莲花）与三类日课卡片行
 * （名称、当日数值、记数圈/经卷进度轨/固定品经源、小字说明、主按钮、读屏整句）。记数圈换算用 domain/CountCircles，页面只按这里的结果绘制。
 */
import type { DayTask, DayView, SequenceStateView, SubtaskLine } from '../application/DayQueryService';
import type { SubtaskValue } from '../application/DailyRecordService';
import type { RowVersion } from '../application/RowVersion';
import { dailyCircles, subtaskCircles, type CircleSegment, type DailyCircles } from '../domain/CountCircles';
import { DEFAULT_DAY_START_HOUR, practiceDate, type LocalDate } from '../domain/LocalDate';
import { amount, chapterLabel, grouped, monthDay, weekday } from './Format';
import { LatestRead } from './LatestRead';
import type { LunarLines } from './LunarText';
import { CHROME_MAX_FONT_SCALE, stackedAt } from './TextScale';

export interface TodayReadPort {
  today(): Promise<string>;
  dayView(date: string): Promise<DayView>;
}

/** 与历史共用迟到结果/错误的屏障；连接服务、取修习日也属于本次读取。 */
export class TodayRead {
  private latest: LatestRead<DayView> = new LatestRead<DayView>();

  read(connect: () => Promise<TodayReadPort>): Promise<DayView | null> {
    return this.latest.read(async (): Promise<DayView> => {
      const port = await connect();
      return port.dayView(await port.today());
    });
  }
}

/** 本机时钟读数，含分钟；只用于显示日界提示。 */
export interface ClockReading {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

export type LotusState = 'EMPTY' | 'PARTIAL' | 'FULL';

/** 一段文字；strong 为真时加粗（概览里的数字或状态），gold 为真时用金色。 */
export interface TextPart {
  text: string;
  strong: boolean;
  gold?: boolean;
}

export interface TodayHeader {
  title: string;                 // 日期主标题（26vp 楷体，如“11月23日”；跨日界直写昨日）
  weekLabel: string;             // “周一”或凌晨跨日界时的“周日 · 日界前”
  beforeCutoff: boolean;
  dateText: string;              // “11月23日 周一”
  hint: string | null;           // 尚未到日界时间时提示仍记为前一天
  summaryLine: string | null;    // 概览整句，读屏用；没有计划内日课时为 null
  summaryParts: TextPart[];      // 同一句拆成段，数字加粗、达标着金
  summarySegments: TextPart[][]; // 大字号优先整段换行，分隔点留在前段
  allReached: boolean;           // 有目标的计划内日课全部达标时为真（莲花转金、显示“全部达标”）
  allOffPlan: boolean;           // 有生效日课但今日全部不在计划内或已暂停
  progressRatio: number;         // 今日计划内已记录占比（0..1），没有计划内日课时为 0
  lotus: LotusState | null;
  lotusLabel: string | null;     // 莲花的读屏文字
}

export interface CircleRow {
  startIndex: number; // 本段第一个圈在整组里的序号，填充动画按它错开
  fills: number[];    // 每圈填充比例 0..1，保留两位小数
}

export interface RowCircles {
  segments: CircleRow[];
  overflowText: string | null; // “+400 声”
}

/** 无子项分段时只在第六圈前分组，避免与子项目标的分段含义混淆。 */
export function circleGroupBefore(segments: CircleRow[], index: number): boolean {
  return segments.length === 1 && segments[0].fills.length >= 6 && index === 5;
}

export type RowAction = 'RECORD_TARGET' | 'OPEN_PANEL';
export type ValueTone = 'NORMAL' | 'MUTED' | 'GOLD';
export type TodayCardKind = 'COUNT' | 'SEQUENTIAL' | 'FIXED';

export interface TaskRowModel {
  taskId: string;
  cardKind: TodayCardKind;
  name: string;
  nameNote: string | null;           // 顺序通读的完整部次说明（读屏用：“第 6 部 · 7 / 28 品”）
  sequenceProgressText: string | null; // 顺序通读底部进度轨旁紧凑坐标（“第 6 部 7/28”）
  sequenceProgressRatio: number;     // 顺序通读本轮进度 0..1，用于底部 2vp 进度轨
  sequenceFinishedTag: string | null; // 当天读完一部或多部时的独立高亮标签（“读完一部”/“读完 2 部”）
  fixedSource: string | null;        // 固定品经源出处（“法华经 第25品”）
  valueText: string;                 // “1,800”“108 遍”“未记录”
  valueSuffix: string | null;        // 小字：“/ 3,000 声”；没有目标时为单位；达标时为“· 已达标”
  valueTone: ValueTone;              // 未记录为次要灰；已达标时只有小字“· 已达标”为金色
  circles: RowCircles | null;        // 没有目标不画圈
  circleCount: number;               // 记数圈总数，用于固定品判断同行右置或换行落入扩展卡
  inlineCircles: boolean;            // 固定品 2..5 圈且无子项与超额时与经源同行右置
  tallCard: boolean;                 // 扩展卡（~82vp）：顺序通读，或固定品多圈/子项换行
  note: string | null;               // 行下方 L2 主说明：未记顺序为“下次第N品 品名”，已记顺序为当日区间“第1～5品”；固定品为出处
  circleNote: string | null;         // 普通日课记数圈完整说明（分项与换算拼接，供兼容与测试）
  subtaskNote: string | null;        // 普通日课当日分项明细或“直接填总量”（L2 FS_NOTE）
  scaleNote: string | null;          // 普通日课纯圈换算注脚（如“每圈 300 声”“每圈 2 遍 · 末圈 1 遍”，L3 FS_META）
  primaryLabel: string | null;       // 只在未记录的行；已记录的行在右上角以箭头提示修改
  primaryAction: RowAction | null;
  recorded: boolean;                 // 当天已有记录（已记录或已达标）
  reached: boolean;                  // 当天已达标；实卡微退、满圈柔化为浅灰绿
  accessibilityText: string;         // 整行的读屏文字：日课名加一句完整进度
}

/** 行上“按目标记录”要写入的内容：数量写 quantity，有子任务时写 values。 */
export interface TargetRecord {
  mode: 'DIRECT' | 'SUBTASK';
  quantity: number;
  values: SubtaskValue[];
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function textPart(text: string, strong: boolean, gold: boolean = false): TextPart {
  if (gold) {
    const part: TextPart = { text: text, strong: strong, gold: true };
    return part;
  }
  const part: TextPart = { text: text, strong: strong };
  return part;
}

function lotusOf(recorded: number, reached: number, targeted: number): LotusState {
  if (recorded === 0) return 'EMPTY';
  return targeted > 0 && reached === targeted ? 'FULL' : 'PARTIAL';
}

const LOTUS_LABELS: Map<LotusState, string> = new Map<LotusState, string>([
  ['EMPTY', '今天还没有记录'],
  ['PARTIAL', '今天已有记录'],
  ['FULL', '今天有目标的日课全部达标'],
]);

export interface DaySummaryText {
  line: string | null;
  parts: TextPart[];
  segments: TextPart[][];
  allReached: boolean;
}

/** 折叠区标题：组内仅有暂停项时写“已暂停 · N 项”，含周期外或混合时写“不在计划内 · N 项”。 */
export function offPlanGroupTitle(tasks: DayTask[]): string {
  const onlyPaused = tasks.length > 0 && tasks.every((task: DayTask): boolean => task.offPlanReason === 'PAUSED');
  return onlyPaused ? `已暂停 · ${tasks.length} 项` : `不在计划内 · ${tasks.length} 项`;
}

/** 今日页去双分母概览：“已记 X / Y · 达标 Z”或金色“已记 X / Y · 全部达标”；无计划内日课时返回空。 */
export function daySummary(view: DayView): DaySummaryText {
  const summary = view.summary;
  const summaryParts: TextPart[] = [];
  const segments: TextPart[][] = [];
  const hasPlanned = view.tasks.length > 0 && summary.total > 0;
  const allReached = hasPlanned && summary.targeted > 0 && summary.reached === summary.targeted;
  if (hasPlanned) {
    const recorded: TextPart[] = [textPart('已记 ', false), textPart(`${summary.recorded} / ${summary.total}`, true)];
    summaryParts.push(...recorded);
    segments.push(recorded);
    if (allReached) {
      const done = textPart('全部达标', true, true);
      summaryParts.push(textPart(' · ', false), done);
      recorded.push(textPart(' ·', false));
      segments.push([done]);
    } else if (summary.targeted > 0) {
      const reached = textPart(`${summary.reached}`, true, summary.reached > 0);
      summaryParts.push(textPart(' · 达标 ', false), reached);
      recorded.push(textPart(' ·', false));
      segments.push([textPart('达标 ', false), reached]);
    }
  }
  const result: DaySummaryText = {
    line: summaryParts.length === 0 ? null : summaryParts.map((part: TextPart): string => part.text).join(''),
    parts: summaryParts,
    segments: segments,
    allReached: allReached,
  };
  return result;
}

/** 今日页第二行左侧农历入口文案：有斋日/纪念日时连写，长文案自然折行不截断。 */
export function todayLunarText(lunar: LunarLines): string {
  return lunar.marks !== null ? `${lunar.lunar} · ${lunar.marks}` : lunar.lunar;
}

/** 三档莲花；没有日课时不画，全在计划外或已暂停时保持静雅未达标态 EMPTY。今日页与桌面卡片共用。 */
export function dayLotus(view: DayView): LotusState | null {
  if (view.tasks.length === 0) return null;
  if (view.summary.total === 0) return 'EMPTY';
  return lotusOf(view.summary.recorded, view.summary.reached, view.summary.targeted);
}

export interface TodayPreviewHead {
  title: string;
  weekLabel: string;
}

/** 冷启动首帧尚未读回权威修习日时按默认日界算出标题预览，避免先闪“今日日课”再跳成日期；权威值由 reload 覆盖。 */
export function todayPreviewHead(now: ClockReading, dayStartHour: number = DEFAULT_DAY_START_HOUR): TodayPreviewHead {
  const calendar = practiceDate({ year: now.year, month: now.month, day: now.day, hour: now.hour }, 0);
  const date = practiceDate({ year: now.year, month: now.month, day: now.day, hour: now.hour }, dayStartHour);
  const week = weekday(date);
  const head: TodayPreviewHead = {
    title: monthDay(date),
    weekLabel: calendar !== date ? `${week} · 日界前` : week,
  };
  return head;
}

/** 首帧 onAreaChange 回调前估算今日页双行页头高度（含状态栏安全区），避免首帧下方卡片错位跳动。 */
export function todayHeaderEstimate(safeAreaTop: number, fontScale: number): number {
  const scale: number = Math.min(CHROME_MAX_FONT_SCALE, Math.max(1, fontScale));
  const titleRow: number = Math.max(48, Math.ceil(26 * scale * 1.35));
  const noteLine: number = Math.ceil(13 * Math.max(1, fontScale) * 1.35);
  const secondRow: number = stackedAt(fontScale) ? noteLine * 2 + 4 : noteLine;
  return safeAreaTop + 12 + titleRow + 4 + secondRow + 8;
}

export function todayHeader(view: DayView, now: ClockReading): TodayHeader {
  const calendar = practiceDate({ year: now.year, month: now.month, day: now.day, hour: now.hour }, 0);
  const beforeCutoff = calendar !== view.date;
  const dateMain = monthDay(view.date);
  const week = weekday(view.date);
  const weekLabel = beforeCutoff ? `${week} · 日界前` : week;
  const hint = beforeCutoff ? `凌晨 ${now.hour}:${pad2(now.minute)} · 仍记为 ${dateMain}` : null;
  const summary = daySummary(view);
  const lotus = dayLotus(view);
  const header: TodayHeader = {
    title: dateMain,
    weekLabel: weekLabel,
    beforeCutoff: beforeCutoff,
    dateText: `${dateMain} ${week}`,
    hint: hint,
    summaryLine: summary.line,
    summaryParts: summary.parts,
    summarySegments: summary.segments,
    allReached: summary.allReached,
    allOffPlan: view.tasks.length > 0 && view.summary.total === 0,
    progressRatio: view.summary.total === 0 ? 0 : Math.min(1, view.summary.recorded / view.summary.total),
    lotus: lotus,
    lotusLabel: lotus === null ? null : LOTUS_LABELS.get(lotus) as string,
  };
  return header;
}

function circlesOf(task: DayTask, target: number): DailyCircles {
  if (task.subtasks.length > 0 && task.mode !== 'DIRECT') {
    return subtaskCircles(
      task.subtasks.map((line: SubtaskLine): number => line.target),
      task.subtasks.map((line: SubtaskLine): number | null => line.actual));
  }
  return dailyCircles(target, task.actual);
}

function rowsOf(circles: DailyCircles): CircleRow[] {
  const rows: CircleRow[] = [];
  let start = 0;
  circles.segments.forEach((segment: CircleSegment): void => {
    const fills: number[] = [];
    for (let i = 0; i < segment.circles; i++) fills.push(Math.round(Math.max(0, Math.min(1, segment.filled - i)) * 100) / 100);
    const row: CircleRow = { startIndex: start, fills: fills };
    rows.push(row);
    start += segment.circles;
  });
  return rows;
}

/** 记数圈的说明：“每圈 7 遍”；不分段且不整除时再加“末圈 1 遍”。新建日课的目标提示也用它。 */
export function circleParts(circles: DailyCircles, unit: string): string[] {
  const parts: string[] = [`每圈 ${amount(circles.unit, unit)}`.trim()];
  const last = circles.segments.length === 1 ? circles.segments[0].lastCircle : null;
  if (last !== null) parts.push(`末圈 ${amount(last, unit)}`.trim());
  return parts;
}

// 带前导空格，拼成“进度 6 圈半”“进度不到 1 圈”。
function circleWords(filled: number): string {
  if (filled === Math.floor(filled)) return ` ${filled} 圈`;
  if (filled < 1) return '不到 1 圈';
  return ` ${Math.floor(filled)} 圈半`;
}

function spoken(task: DayTask, circles: DailyCircles | null): string {
  const name = task.kind === 'SEQUENTIAL' ? `${task.name}，${sequenceNameNote(task, task.sequence as SequenceStateView)}` : task.name;
  const value = task.actual === null ? '未记录' : amount(task.actual, task.unit);
  if (task.target === null || circles === null) return `${name}，${value}，未设目标`;
  let total = 0;
  let filled = 0;
  circles.segments.forEach((segment: CircleSegment): void => {
    total += segment.circles;
    filled += segment.filled;
  });
  let ending = `目标 ${amount(task.target, task.unit)}`;
  if (circles.overflow > 0) ending = `${ending}，超 ${amount(circles.overflow, task.unit)}`;
  else if (task.status === 'REACHED') ending = '已达标';
  return `${name}，进度${circleWords(Math.round(filled * 100) / 100)}，共 ${total} 圈，${value}，${ending}`;
}

function chapterRange(start: number, quantity: number, count: number, unit: string): string {
  if (quantity === 1) return `第${start}${unit}`;
  const end = ((start - 1 + quantity - 1) % count) + 1;
  return `第${start}～${end}${unit}`;
}

function sequenceNote(task: DayTask, sequence: SequenceStateView): string {
  const day = sequence.day;
  if (day === null) return `续读 ${chapterLabel(sequence.nextChapter, sequence.nextChapterTitle, task.unit)}`;
  return chapterRange(day.startChapter, day.quantity, sequence.chapterCount, task.unit);
}

function sequenceFinishedTag(sequence: SequenceStateView): string | null {
  const day = sequence.day;
  if (day === null || day.booksCompletedOnDay <= 0) return null;
  return day.booksCompletedOnDay === 1 ? '读完一部' : `读完 ${day.booksCompletedOnDay} 部`;
}

function sequenceNameNote(task: DayTask, sequence: SequenceStateView): string {
  return `第 ${sequence.totalBooks + 1} 部 · ${sequence.progressChapters} / ${sequence.chapterCount} ${task.unit}`;
}

function sequenceProgressText(sequence: SequenceStateView): string {
  return `第 ${sequence.totalBooks + 1} 部 ${sequence.progressChapters} / ${sequence.chapterCount}`;
}

function fixedPrefix(task: DayTask): string | null {
  const fixed = task.fixedChapter;
  return fixed === null ? null : `${fixed.scriptureTitle} 第${fixed.ordinal}${fixed.segmentUnit}`;
}

function subtaskDetailParts(task: DayTask): string[] {
  const parts: string[] = [];
  if (task.subtasks.length > 0 && task.mode === 'DIRECT') parts.push('直接填总量');
  if (task.subtasks.length > 0 && task.mode === 'SUBTASK') {
    task.subtasks.forEach((line: SubtaskLine): void => {
      // 留空的子项按 0 保存；0 与没填一样读作“未填”。
      parts.push(`${line.name} ${line.actual === null || line.actual === 0 ? '未填' : grouped(line.actual)}`);
    });
  }
  return parts;
}

function countDetailParts(task: DayTask, circles: DailyCircles): string[] {
  const parts: string[] = subtaskDetailParts(task);
  circleParts(circles, task.unit).forEach((part: string): void => {
    parts.push(part);
  });
  return parts;
}

function noteOf(task: DayTask, circles: DailyCircles | null): string | null {
  if (task.kind === 'SEQUENTIAL') return sequenceNote(task, task.sequence as SequenceStateView);
  const parts: string[] = [];
  const prefix = fixedPrefix(task);
  if (prefix !== null) parts.push(prefix);
  if (circles === null) return parts.length === 0 ? null : parts.join(' · ');
  countDetailParts(task, circles).forEach((part: string): void => {
    parts.push(part);
  });
  return parts.join(' · ');
}

function circleCountOf(circles: DailyCircles | null): number {
  if (circles === null) return 0;
  let total = 0;
  circles.segments.forEach((segment: CircleSegment): void => {
    total += segment.circles;
  });
  return total;
}

export function taskRow(task: DayTask): TaskRowModel {
  const target = task.target;
  const circles = target === null ? null : circlesOf(task, target);
  const reached = task.status === 'REACHED';
  const cardKind: TodayCardKind = task.kind === 'SEQUENTIAL' ? 'SEQUENTIAL'
    : (task.fixedChapter !== null ? 'FIXED' : 'COUNT');
  let valueText = '未记录';
  let valueSuffix: string | null = null;
  let valueTone: ValueTone = 'MUTED';
  let primaryLabel: string | null = null;
  let primaryAction: RowAction | null = null;
  if (task.actual === null) {
    primaryLabel = task.kind === 'SEQUENTIAL' ? `记录${task.unit}数` : target === null ? '记录' : `记 ${amount(target, task.unit)}`;
    primaryAction = task.kind === 'SEQUENTIAL' || target === null ? 'OPEN_PANEL' : 'RECORD_TARGET';
  } else if (reached) {
    valueText = amount(task.actual, task.unit);
    valueSuffix = '· 已达标';
    valueTone = 'GOLD';
  } else {
    valueText = grouped(task.actual);
    valueSuffix = target === null ? task.unit : `/ ${amount(target, task.unit)}`;
    valueTone = 'NORMAL';
  }
  let rowCircles: RowCircles | null = null;
  if (circles !== null) {
    const built: RowCircles = {
      segments: rowsOf(circles), overflowText: circles.overflow > 0 ? `+${amount(circles.overflow, task.unit)}` : null,
    };
    rowCircles = built;
  }
  const circleCount = circleCountOf(circles);
  const hasSubtasks = task.subtasks.length > 0;
  const hasOverflow = rowCircles !== null && rowCircles.overflowText !== null;
  // 固定品 2..5 圈且无子任务、无超额时与经源同行右置，保持标准卡高度；>=6 圈或有子任务自动换行进扩展卡。
  const inlineCircles = cardKind === 'FIXED' && circleCount >= 2 && circleCount <= 5 && !hasSubtasks && !hasOverflow;
  const fixedWrappedCircles = cardKind === 'FIXED' && (circleCount >= 6 || hasSubtasks || (circleCount >= 2 && hasOverflow));
  const tallCard = cardKind === 'SEQUENTIAL' || fixedWrappedCircles;
  const seq = task.kind === 'SEQUENTIAL' ? task.sequence as SequenceStateView : null;
  const sequenceProgressRatio = seq !== null && seq.chapterCount > 0
    ? Math.max(0, Math.min(1, seq.progressChapters / seq.chapterCount)) : 0;
  const circleNote = cardKind === 'COUNT' && circles !== null
    ? countDetailParts(task, circles).join(' · ') : null;
  const subtaskParts = cardKind === 'COUNT' && circles !== null ? subtaskDetailParts(task) : [];
  const subtaskNote = subtaskParts.length > 0 ? subtaskParts.join(' · ') : null;
  const scaleNote = cardKind === 'COUNT' && circles !== null ? circleParts(circles, task.unit).join(' · ') : null;
  const row: TaskRowModel = {
    taskId: task.taskId,
    cardKind: cardKind,
    name: task.name,
    nameNote: seq !== null ? sequenceNameNote(task, seq) : null,
    sequenceProgressText: seq !== null ? sequenceProgressText(seq) : null,
    sequenceProgressRatio: sequenceProgressRatio,
    sequenceFinishedTag: seq !== null ? sequenceFinishedTag(seq) : null,
    fixedSource: fixedPrefix(task),
    valueText: valueText,
    valueSuffix: valueSuffix,
    valueTone: valueTone,
    circles: rowCircles,
    circleCount: circleCount,
    inlineCircles: inlineCircles,
    tallCard: tallCard,
    note: noteOf(task, circles),
    circleNote: circleNote,
    subtaskNote: subtaskNote,
    scaleNote: scaleNote,
    primaryLabel: primaryLabel,
    primaryAction: primaryAction,
    accessibilityText: spoken(task, circles),
    recorded: task.actual !== null,
    reached: reached,
  };
  return row;
}

/** 行上的“按目标记录”：没有子任务写目标总量，有子任务把各子项填为各自目标。 */
export function targetRecord(task: DayTask): TargetRecord {
  const target = task.target;
  if (target === null) throw new Error('Recording the goal needs a daily goal');
  const values = task.subtasks.map((line: SubtaskLine): SubtaskValue => {
    const value: SubtaskValue = { key: line.key, quantity: line.target };
    return value;
  });
  const record: TargetRecord = { mode: values.length > 0 ? 'SUBTASK' : 'DIRECT', quantity: target, values: values };
  return record;
}

/**
 * “按目标记录”之后的撤销（产品规划“今日页”“桌面卡片”）：今日页底部撤销条与桌面卡片共用这一时长与这份内容。
 * version 是这一下新建的那一行，撤销时原样带回删除；期间被别处改过或删掉时由版本守卫拒绝。
 */
export const QUICK_UNDO_MS: number = 4000;
/** 读屏开着时停留更久，方便聚焦到“撤销”。 */
export const QUICK_UNDO_ACCESSIBLE_MS: number = 8000;

export interface QuickUndo {
  taskId: string;
  date: LocalDate;
  version: RowVersion;
  name: string;
  amountText: string; // “21 遍”
}

export function quickUndoOf(task: DayTask, date: LocalDate, version: RowVersion): QuickUndo {
  if (task.target === null) throw new Error('Recording the goal needs a daily goal');
  const undo: QuickUndo = {
    taskId: task.taskId, date: date, version: version, name: task.name, amountText: amount(task.target, task.unit),
  };
  return undo;
}

/** 撤销条的整句：大字号折行显示与读屏都用它。 */
export function quickUndoText(undo: QuickUndo): string {
  return `已记 ${undo.name} ${undo.amountText}`;
}
