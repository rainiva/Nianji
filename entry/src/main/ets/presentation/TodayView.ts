/**
 * 今日页的显示模型：页头（日期、日界提示、概览、三档莲花）与记数台账的每一行
 * （名称、当日数值、记数圈、小字说明、主按钮、读屏整句）。记数圈换算用 domain/CountCircles，页面只按这里的结果绘制。
 */
import type { DayTask, DayView, SequenceStateView, SubtaskLine } from '../application/DayQueryService';
import type { SubtaskValue } from '../application/DailyRecordService';
import { dailyCircles, subtaskCircles, type CircleSegment, type DailyCircles } from '../domain/CountCircles';
import { practiceDate } from '../domain/LocalDate';
import { amount, chapterLabel, grouped, monthDay, weekday } from './Format';
import { LatestRead } from './LatestRead';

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

/** 一段文字；strong 为真时加粗（概览里的数字）。 */
export interface TextPart {
  text: string;
  strong: boolean;
}

export interface TodayHeader {
  title: string;
  dateText: string;
  hint: string | null;          // 尚未到日界时间时提示仍记为前一天
  summaryLine: string | null;   // 概览整句，读屏用；没有日课时为 null
  summaryParts: TextPart[];     // 同一句拆成段，数字加粗
  summarySegments: TextPart[][]; // 大字号优先整段换行，分隔点留在前段
  lotus: LotusState | null;
  lotusLabel: string | null;    // 莲花的读屏文字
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

export interface TaskRowModel {
  taskId: string;
  name: string;
  nameNote: string | null;     // 名称旁小字：顺序通读的部次与本轮进度
  valueText: string;           // “1,800”“108 遍”“未记录”
  valueSuffix: string | null;  // 小字：“/ 3,000 声”；没有目标时为单位；达标时为“· 已达标”
  valueTone: ValueTone;        // 未记录为次要灰；已达标时只有小字“· 已达标”为金色，数值仍为正文色
  circles: RowCircles | null;  // 没有目标不画圈
  note: string;                // 行下方小字：分项、每圈多少、末圈，或“未设目标”
  primaryLabel: string | null; // 只在未记录的行；已记录的行尾是箭头，点整行修改
  primaryAction: RowAction | null;
  recorded: boolean;           // 当天已有记录（已记录或已达标）；界面据此淡化名称并收紧整行，位置不变
  accessibilityText: string;   // 整行的读屏文字：日课名加一句完整进度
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

function textPart(text: string, strong: boolean): TextPart {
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
}

/** 今日与历史共用概览；只含日课，不把自由选品算入完成情况。 */
export function daySummary(view: DayView): DaySummaryText {
  const summary = view.summary;
  const summaryParts: TextPart[] = [];
  const segments: TextPart[][] = [];
  if (view.tasks.length > 0) {
    const recorded: TextPart[] = [textPart('已记录 ', false), textPart(`${summary.recorded}/${summary.total}`, true)];
    summaryParts.push(...recorded);
    segments.push(recorded);
    if (summary.targeted > 0) {
      const reached = textPart(`${summary.reached}/${summary.targeted}`, true);
      summaryParts.push(textPart(' · 达标 ', false), reached);
      recorded.push(textPart(' ·', false));
      segments.push([textPart('达标 ', false), reached]);
    }
  }
  const result: DaySummaryText = {
    line: summaryParts.length === 0 ? null : summaryParts.map((part: TextPart): string => part.text).join(''),
    parts: summaryParts,
    segments: segments,
  };
  return result;
}

/** 三档莲花；没有日课时不画。今日页与桌面卡片共用。 */
export function dayLotus(view: DayView): LotusState | null {
  return view.tasks.length === 0 ? null : lotusOf(view.summary.recorded, view.summary.reached, view.summary.targeted);
}

export function todayHeader(view: DayView, now: ClockReading): TodayHeader {
  const calendar = practiceDate({ year: now.year, month: now.month, day: now.day, hour: now.hour }, 0);
  const hint = calendar === view.date ? null : `凌晨 ${now.hour}:${pad2(now.minute)} · 仍记为 ${monthDay(view.date)}`;
  const summary = daySummary(view);
  const lotus = dayLotus(view);
  const header: TodayHeader = {
    title: '今日日课', dateText: `${monthDay(view.date)} ${weekday(view.date)}`, hint: hint,
    summaryLine: summary.line,
    summaryParts: summary.parts,
    summarySegments: summary.segments,
    lotus: lotus, lotusLabel: lotus === null ? null : LOTUS_LABELS.get(lotus) as string,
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
  const next = `下次${chapterLabel(sequence.nextChapter, sequence.nextChapterTitle, task.unit)}`;
  const day = sequence.day;
  if (day === null) return next;
  let note = `${chapterRange(day.startChapter, day.quantity, sequence.chapterCount, task.unit)} · ${next}`;
  if (day.booksCompletedOnDay === 1) note = `${note} · 读完一部`;
  if (day.booksCompletedOnDay > 1) note = `${note} · 读完 ${day.booksCompletedOnDay} 部`;
  return note;
}

function sequenceNameNote(task: DayTask, sequence: SequenceStateView): string {
  return `第 ${sequence.totalBooks + 1} 部 · ${sequence.progressChapters} / ${sequence.chapterCount} ${task.unit}`;
}

function fixedPrefix(task: DayTask): string | null {
  const fixed = task.fixedChapter;
  return fixed === null ? null : `${fixed.scriptureTitle} 第${fixed.ordinal}${fixed.segmentUnit}`;
}

function noteOf(task: DayTask, circles: DailyCircles | null): string {
  if (task.kind === 'SEQUENTIAL') return sequenceNote(task, task.sequence as SequenceStateView);
  const parts: string[] = [];
  const prefix = fixedPrefix(task);
  if (prefix !== null) parts.push(prefix);
  if (circles === null) {
    parts.push('未设目标');
    return parts.join(' · ');
  }
  if (task.subtasks.length > 0 && task.mode === 'DIRECT') parts.push('直接填总量');
  if (task.subtasks.length > 0 && task.mode === 'SUBTASK') {
    task.subtasks.forEach((line: SubtaskLine): void => {
      // 留空的子项按 0 保存；0 与没填一样读作“未填”。
      parts.push(`${line.name} ${line.actual === null || line.actual === 0 ? '未填' : grouped(line.actual)}`);
    });
  }
  circleParts(circles, task.unit).forEach((part: string): void => {
    parts.push(part);
  });
  return parts.join(' · ');
}

export function taskRow(task: DayTask): TaskRowModel {
  const target = task.target;
  const circles = target === null ? null : circlesOf(task, target);
  const reached = task.status === 'REACHED';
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
  const row: TaskRowModel = {
    taskId: task.taskId,
    name: task.name,
    nameNote: task.kind === 'SEQUENTIAL' ? sequenceNameNote(task, task.sequence as SequenceStateView) : null,
    valueText: valueText,
    valueSuffix: valueSuffix,
    valueTone: valueTone,
    circles: rowCircles,
    note: noteOf(task, circles),
    primaryLabel: primaryLabel,
    primaryAction: primaryAction,
    accessibilityText: spoken(task, circles),
    recorded: task.actual !== null,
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
