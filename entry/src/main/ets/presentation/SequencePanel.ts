/**
 * 顺序记录面板：品数解析、读到哪品的方块与区间、保存或删除按钮、影响与冲突说明。
 * 当天起点来自服务；选择后的区间委托领域单日投影，历史影响仍由服务计算。
 */
import type { SequencePreview } from '../application/SequenceService';
import type { LocalDate } from '../domain/LocalDate';
import {
  MAX_DAILY_QUANTITY, projectSequentialDay, type SequenceStart, type SequentialReach,
  type AnchorConflict, type ChangedDay, type DayProjection, type SequentialProjection
} from '../domain/Sequential';
import { amount, chapterLabel, grouped, monthDay } from './Format';
import { clearLabel, type ParsedQuantity, type SaveAction } from './RecordPanel';

/** 日期与顺序阅读说明各自成段，默认字号仍用空格拼接的完整文案。 */
export function sequenceTitleSegments(date: LocalDate, today: LocalDate, unit: string): string[] {
  return [`${monthDay(date)} ·`, `${date === today ? '今天' : '当天'}读到第几${unit}`];
}

export interface SequenceChapterChip {
  id: string;
  ordinal: number;
  quantity: number;
  state: 'READ' | 'SELECTED' | 'AVAILABLE';
  selected: boolean;
  start: boolean;
  end: boolean;
  accessibility: string;
}

export interface SequencePickerBook {
  heading: string;
  chapters: SequenceChapterChip[];
}

export interface SequencePicker {
  books: SequencePickerBook[];
  range: string;
  titles: string;
  after: string;
  next: string;
  finished: string | null;
}

/** 只呈现本部和下一部；更长的输入保留真实终点，不能把可见末格误标成终点。 */
export function sequencePicker(start: SequenceStart, quantity: number, titles: string[], unit: string): SequencePicker {
  const count = titles.length;
  const reach = quantity > 0 ? projectSequentialDay(count, start, quantity) : null;
  const books: SequencePickerBook[] = [];
  for (let book = 0; book < 2; book++) {
    const chapters: SequenceChapterChip[] = [];
    for (let ordinal = 1; ordinal <= count; ordinal++) {
      const distance = book * count + ordinal - start.chapter + 1;
      const read = distance <= 0;
      const selected = !read && distance <= quantity;
      chapters.push({
        id: `sequence-chapter-${book}-${ordinal}`, ordinal, quantity: distance,
        state: read ? 'READ' : (selected ? 'SELECTED' : 'AVAILABLE'), selected,
        start: book === 0 && ordinal === start.chapter, end: selected && distance === quantity,
        accessibility: `${chapterText(ordinal, titles, unit)}，${read ? '已读' : (selected ? '已选' : '未选')}`,
      });
    }
    books.push({ heading: book === 0 ? `第 ${start.book} 部` : '下一部', chapters });
  }
  const endPrefix = reach === null || reach.endBook === start.book ? ''
    : (reach.endBook === start.book + 1 ? '下一部' : `第${reach.endBook}部`);
  const range = reach === null ? '' : (endPrefix === ''
    ? `${start.chapter === reach.endChapter ? `第${start.chapter}` : `第${start.chapter}～${reach.endChapter}`}${unit}`
    : `第${start.chapter}${unit}～${endPrefix}第${reach.endChapter}${unit}`);
  return {
    books, range, titles: reach === null ? '' : (endPrefix === '' && start.chapter === reach.endChapter
      ? titles[start.chapter - 1] : `${titles[start.chapter - 1]} → ${titles[reach.endChapter - 1]}`),
    after: reach === null ? '' : reachAfter(reach, count, unit),
    next: reach === null ? '' : `下次${chapterText(reach.nextChapterAfterDay, titles, unit)}`,
    finished: reach === null ? null : reachFinished(reach),
  };
}

function reachAfter(day: SequentialReach | DayProjection, count: number, unit: string): string {
  return `读完后 第 ${day.booksAfterDay + 1} 部 · ${day.progressAfterDay} / ${count} ${unit}`;
}

function reachFinished(day: SequentialReach | DayProjection): string | null {
  return day.booksCompletedOnDay === 0 ? null
    : (day.booksCompletedOnDay === 1 ? '这天读完一部' : `这天读完 ${day.booksCompletedOnDay} 部`);
}

export interface SequenceTaskBrief {
  actual: number | null;
  target: number | null;
  unit: string;
}

export interface ReadingLines {
  chapters: string[];      // “第3品 譬喻品”，按顺序列出当天全部品目
  after: string;           // “读完后 第 6 部 · 4/8 品”
  next: string;            // “下次第5品 药草喻品”
  finished: string | null; // 这天读完一部或多部时“这天读完 2 部”
}

export interface ImpactRow {
  date: string;          // 月日，如“11月5日”
  from: string;          // 旧起始序号，如“第5品”（不带品名）
  to: string;            // 新起始序号，如“第4品”（不带品名）
  accessibility: string; // 读屏整句，如“11月5日，起始品从第5品改为第4品”
}

export interface ImpactTotal {
  label: string;         // 如“完整部数”“第 5 部完成”“下次”
  from: string | null;   // 旧值；无旧值（如新增完成、下次）为 null
  to: string;            // 新值
  accessibility: string; // 读屏整句
}

export interface ImpactView {
  title: string;
  rows: ImpactRow[];
  totals: ImpactTotal[];
  needsReaffirmation: boolean; // 之后的起始品会变，须用户确认；为 false 时只展示部数变化
}

export type ImpactButtonTone = 'SOLID' | 'OUTLINE' | 'TEXT';

export interface ImpactAction {
  label: string;
  accessibility: string;
  tone: ImpactButtonTone;
}

export interface ImpactActions {
  confirm: ImpactAction;
  back: ImpactAction;
}

export const CONFLICT_READ_FAILURE: string = '没有读出是哪几天';

function chapterText(ordinal: number, titles: string[], unit: string): string {
  return chapterLabel(ordinal, titles[ordinal - 1], unit);
}

function dayName(date: LocalDate, today: LocalDate): string {
  return date === today ? '今日' : monthDay(date);
}

export function sequencePrefill(task: SequenceTaskBrief): string {
  if (task.actual !== null) return String(task.actual);
  return String(task.target ?? 1);
}

/** 空与 0 在已有记录时表示删除（值为 0）；没有记录时 0 不算记录、空为待填。 */
export function parseChapters(text: string, hasRecord: boolean): ParsedQuantity {
  const trimmed = text.trim();
  let parsed: ParsedQuantity = { value: null, error: null };
  if (trimmed === '' || trimmed === '0') {
    if (hasRecord) parsed = { value: 0, error: null };
    else if (trimmed === '0') parsed = { value: null, error: '0 不算记录' };
  } else if (!/^\d+$/.test(trimmed)) {
    parsed = { value: null, error: '请填写整数' };
  } else if (Number(trimmed) > MAX_DAILY_QUANTITY) {
    parsed = { value: null, error: `单日最多 ${grouped(MAX_DAILY_QUANTITY)}` };
  } else {
    parsed = { value: Number(trimmed), error: null };
  }
  return parsed;
}

export function stepChapters(current: number, delta: number): number {
  return Math.max(0, current + delta);
}

export function sequenceSaveAction(date: LocalDate, today: LocalDate, value: number | null, unit: string, hasRecord: boolean): SaveAction {
  let action: SaveAction = { label: `填写${unit}数后保存`, enabled: false, danger: false };
  if (value !== null && value > 0) {
    action = { label: `${dayName(date, today)}记为 ${amount(value, unit)}`, enabled: true, danger: false };
  } else if (value === 0 && hasRecord) {
    action = { label: clearLabel(date, today), enabled: true, danger: true };
  }
  return action;
}

export function chapterCountText(value: number, unit: string): string {
  return amount(value, unit);
}

export function readingLines(day: DayProjection, titles: string[], chapterCount: number, unit: string): ReadingLines {
  const lines: ReadingLines = {
    chapters: day.chapterPreview.map((ordinal: number): string => chapterText(ordinal, titles, unit)),
    after: reachAfter(day, chapterCount, unit),
    next: `下次${chapterText(day.nextChapterAfterDay, titles, unit)}`,
    finished: reachFinished(day),
  };
  return lines;
}

/** 每一部（只含本应用记录期间完成的）完成于哪天。 */
function bookDates(projection: SequentialProjection): Map<number, LocalDate> {
  const dates = new Map<number, LocalDate>();
  projection.days.forEach((day: DayProjection): void => {
    for (let book = day.booksAfterDay - day.booksCompletedOnDay + 1; book <= day.booksAfterDay; book++) dates.set(book, day.date);
  });
  return dates;
}

function impactTotals(
  before: SequentialProjection, after: SequentialProjection, hasRows: boolean, titles: string[], unit: string
): ImpactTotal[] {
  const totals: ImpactTotal[] = [];
  if (before.totalBooks !== after.totalBooks) {
    totals.push({
      label: '完整部数',
      from: String(before.totalBooks),
      to: `${after.totalBooks} 部`,
      accessibility: `完整部数从 ${before.totalBooks} 部改为 ${after.totalBooks} 部`,
    });
  }
  const old = bookDates(before);
  const now = bookDates(after);
  const books: number[] = [];
  old.forEach((_: LocalDate, book: number): void => { books.push(book); });
  now.forEach((_: LocalDate, book: number): void => { if (!old.has(book)) books.push(book); });
  books.sort((a: number, b: number): number => a - b);
  books.forEach((book: number): void => {
    const was = old.get(book);
    const is = now.get(book);
    if (was !== undefined && is !== undefined && was !== is) {
      const fromText = monthDay(was);
      const toText = monthDay(is);
      totals.push({
        label: `第 ${book} 部完成`, from: fromText, to: toText,
        accessibility: `第 ${book} 部完成日期从 ${fromText} 改为 ${toText}`,
      });
    } else if (was === undefined && is !== undefined) {
      const toText = monthDay(is);
      totals.push({
        label: `第 ${book} 部完成`, from: null, to: `${toText}（新增）`,
        accessibility: `第 ${book} 部于 ${toText} 完成（新增）`,
      });
    } else if (was !== undefined && is === undefined) {
      const fromText = monthDay(was);
      totals.push({
        label: `第 ${book} 部完成`, from: fromText, to: '不再完成',
        accessibility: `第 ${book} 部不再完成，原于 ${fromText}`,
      });
    }
  });
  if (!hasRows) {
    const nextText = chapterText(after.nextChapter, titles, unit);
    totals.push({ label: '下次', from: null, to: nextText, accessibility: `下次从${nextText}起` });
  }
  return totals;
}

/** 预览只对它所算的那份输入有效：任务、日期、品数都要与面板当前一致才能拿去确认。 */
export function previewFits(preview: SequencePreview | null, taskId: string, date: LocalDate, quantity: number): boolean {
  return preview !== null && preview.edit.taskId === taskId && preview.edit.date === date && preview.edit.quantity === quantity;
}

/** 其他日期的完成部次或部数有变化才额外展示；所改当天的完成信息已在编辑页展示。 */
export function showsBookChange(preview: SequencePreview): boolean {
  return preview.impact.changedDays.some((day: ChangedDay): boolean => day.date !== preview.edit.date
    && (day.oldBooksAfter !== day.newBooksAfter || day.oldDailyBooks !== day.newDailyBooks));
}

export function impactView(preview: SequencePreview, titles: string[], unit: string): ImpactView {
  return impactDetails(preview, titles, unit, preview.edit.date as LocalDate);
}

/** 需要重新确认时主按钮给“返回修改”、确认描边；仅部数变化时“确认调整”为实心、“返回修改”为无边文字按钮。 */
export function impactActions(needsReaffirmation: boolean): ImpactActions {
  if (needsReaffirmation) {
    const actions: ImpactActions = {
      confirm: { label: '确认调整', accessibility: '确认调整', tone: 'OUTLINE' },
      back: { label: '返回修改', accessibility: '返回修改', tone: 'SOLID' },
    };
    return actions;
  }
  const actions: ImpactActions = {
    confirm: { label: '确认调整', accessibility: '确认调整', tone: 'SOLID' },
    back: { label: '返回修改', accessibility: '返回修改', tone: 'TEXT' },
  };
  return actions;
}

/** 基线没有所改当天；与日记录预览共用变化行与汇总的绘制数据。 */
export function baselineImpactView(preview: SequencePreview, titles: string[], unit: string): ImpactView {
  return impactDetails(preview, titles, unit, null);
}

function impactDetails(preview: SequencePreview, titles: string[], unit: string, date: LocalDate | null): ImpactView {
  const impact = preview.impact;
  const rows: ImpactRow[] = [];
  impact.changedDays.forEach((day: ChangedDay): void => {
    if (day.date === date || !day.startChanged || day.oldStart === null || day.newStart === null) return;
    const dayText = monthDay(day.date);
    const from = `第${day.oldStart}${unit}`;
    const to = `第${day.newStart}${unit}`;
    rows.push({ date: dayText, from: from, to: to, accessibility: `${dayText}，起始${unit}从${from}改为${to}` });
  });
  const title = rows.length > 0 ? `之后 ${rows.length} 天的起始${unit}会变` : '完整部数会变';
  const view: ImpactView = {
    title: title,
    rows: rows,
    totals: impactTotals(impact.before, impact.after, rows.length > 0, titles, unit),
    needsReaffirmation: impact.requiresReaffirmation,
  };
  return view;
}

export function conflictLines(conflicts: AnchorConflict[], titles: string[], unit: string): string[] {
  return conflicts.map((conflict: AnchorConflict): string =>
    `${monthDay(conflict.date)}：保存时从${chapterText(conflict.confirmedStart, titles, unit)}起，`
      + `现在推出${chapterText(conflict.projectedStart, titles, unit)}`);
}
