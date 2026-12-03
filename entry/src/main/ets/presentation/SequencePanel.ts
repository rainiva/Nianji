/**
 * 顺序记录面板：品数解析、读到哪品的方块与区间、保存与素面删除确认、半屏影响预览与冲突说明。
 * 当天起点来自服务；选择后的区间委托领域单日投影，历史影响仍由服务计算。
 */
import type { SequencePreview } from '../application/SequenceService';
import type { LocalDate } from '../domain/LocalDate';
import {
  MAX_DAILY_QUANTITY, projectSequentialDay, type SequenceStart, type SequentialReach,
  type AnchorConflict, type ChangedDay, type DayProjection, type SequentialProjection
} from '../domain/Sequential';
import { amount, chapterLabel, grouped, monthDay } from './Format';
import { type ParsedQuantity, type SaveAction } from './RecordPanel';

/** 日期与顺序阅读说明各自成段，今日与历史通用“读到第几品”。 */
export function sequenceTitleSegments(date: LocalDate, _today: LocalDate, unit: string): string[] {
  return [`${monthDay(date)} ·`, `读到第几${unit}`];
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
  bookNumber: number;
  chapters: SequenceChapterChip[];
}

export interface SequencePicker {
  startBook: number;
  startChapter: number;
  nextBookNumber: number;
  chapterCount: number;
  spansNextBook: boolean;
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
    const bookNumber = start.book + book;
    books.push({ heading: `第 ${bookNumber} 部`, bookNumber: bookNumber, chapters: chapters });
  }
  const endPrefix = reach === null || reach.endBook === start.book ? ''
    : `第 ${reach.endBook} 部`;
  const range = reach === null ? '' : (endPrefix === ''
    ? `${start.chapter === reach.endChapter ? `第 ${start.chapter} ` : `第 ${start.chapter}～${reach.endChapter} `}${unit}`
    : `第 ${start.chapter} ${unit}～${endPrefix}第 ${reach.endChapter} ${unit}`);
  const spansNextBook = quantity > count - start.chapter + 1;
  return {
    startBook: start.book,
    startChapter: start.chapter,
    nextBookNumber: start.book + 1,
    chapterCount: count,
    spansNextBook: spansNextBook,
    books: books,
    range: range,
    titles: reach === null ? '' : (endPrefix === '' && start.chapter === reach.endChapter
      ? titles[start.chapter - 1] : `${titles[start.chapter - 1]} 至 ${titles[reach.endChapter - 1]}`),
    after: reach === null ? '' : reachAfter(reach, count, unit),
    next: reach === null ? '' : `续读 ${chapterText(reach.nextChapterAfterDay, titles, unit)}`,
    finished: reach === null ? null : reachFinished(reach),
  };
}

function reachAfter(day: SequentialReach | DayProjection, count: number, unit: string): string {
  return `读完后 第 ${day.booksAfterDay + 1} 部 · ${day.progressAfterDay} / ${count} ${unit}`;
}

function reachFinished(day: SequentialReach | DayProjection): string | null {
  return day.booksCompletedOnDay === 0 ? null
    : (day.booksCompletedOnDay === 1 ? '读完一部' : `读完 ${day.booksCompletedOnDay} 部`);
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
  finished: string | null; // 这天读完一部或多部时“读完一部”或“读完 2 部”
}

export interface ImpactRow {
  date: string;          // 月日，如“11月5日”
  from: string;          // 旧起始序号，如“第5品”（不带品名）
  to: string;            // 新起始序号，如“第4品”（不带品名）
  accessibility: string; // 读屏整句，如“11月5日，起始品从第5品改为第4品”
}

export interface ImpactTotal {
  label: string;         // 如“完整部数”“第 5 部完成”
  from: string | null;   // 旧值；无旧值（如新增完成）为 null
  to: string;            // 新值
  accessibility: string; // 读屏整句
}

export interface ImpactView {
  title: string;         // “累计部数会变”或“影响 N 天已有记录”
  subtitle: string;      // “已记品目不变”或“每天品数不变”
  rows: ImpactRow[];
  totals: ImpactTotal[];
  nextText: string;      // 卡外轻注“下次续读”的内容，如“第 2 品 · 分身集会品”
  needsReaffirmation: boolean; // 之后的起始品会变，须用户确认；为 false 时只展示部数变化
}

export type ImpactButtonTone = 'SOLID' | 'OUTLINE' | 'SOFT';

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

function nextChapterSummary(ordinal: number, titles: string[], unit: string): string {
  const title = titles[ordinal - 1] ?? '';
  const head = `第 ${ordinal} ${unit}`;
  return title === '' ? head : `${head} · ${title}`;
}

function dayName(date: LocalDate, today: LocalDate): string {
  return date === today ? '今日' : monthDay(date);
}

export function sequencePrefill(task: SequenceTaskBrief): string {
  if (task.actual !== null) return String(task.actual);
  return String(task.target ?? 1);
}

/** 0 不算记录，空为待填；删除统一由右上角垃圾桶触发。 */
export function parseChapters(text: string, _hasRecord: boolean = false): ParsedQuantity {
  const trimmed = text.trim();
  let parsed: ParsedQuantity = { value: null, error: null };
  if (trimmed === '') return parsed;
  if (!/^\d+$/.test(trimmed)) {
    parsed = { value: null, error: '请填写整数' };
  } else if (Number(trimmed) === 0) {
    parsed = { value: null, error: '0 不算记录' };
  } else if (Number(trimmed) > MAX_DAILY_QUANTITY) {
    parsed = { value: null, error: `单日最多 ${grouped(MAX_DAILY_QUANTITY)}` };
  } else {
    parsed = { value: Number(trimmed), error: null };
  }
  return parsed;
}

export function stepChapters(current: number, delta: number): number {
  return Math.min(MAX_DAILY_QUANTITY, Math.max(1, current + delta));
}

export function sequenceSaveAction(date: LocalDate, today: LocalDate, value: number | null, unit: string, _hasRecord: boolean = false): SaveAction {
  if (value !== null && value > 0) {
    return { label: `${dayName(date, today)}记为 ${amount(value, unit)}`, enabled: true, danger: false };
  }
  return { label: `填写${unit}数后保存`, enabled: false, danger: false };
}

/** 顺序通读素面删除确认标题。 */
export function sequenceDeleteTitle(date: LocalDate, today: LocalDate, actual: number, unit: string): string {
  return `删除${dayName(date, today)} ${amount(actual, unit)}记录？`;
}

/** 顺序通读素面删除确认副句：直接告诉用户进度将退回第几品（若恰撤回当天成部则一并点出）。 */
export function sequenceDeleteNote(start: SequenceStart | null, actual: number, chapterCount: number, unit: string): string {
  if (start === null) return '删除后将重新推算进度';
  const completed = chapterCount > 0 ? projectSequentialDay(chapterCount, start, actual).booksCompletedOnDay : 0;
  if (completed > 0) return `累计减少 ${completed} 部，退回第 ${start.chapter} ${unit}`;
  return `进度将退回第 ${start.chapter} ${unit}`;
}

export function chapterCountText(value: number, unit: string): string {
  return amount(value, unit);
}

export function readingLines(day: DayProjection, titles: string[], chapterCount: number, unit: string): ReadingLines {
  const lines: ReadingLines = {
    chapters: day.chapterPreview.map((ordinal: number): string => chapterText(ordinal, titles, unit)),
    after: reachAfter(day, chapterCount, unit),
    next: `续读 ${chapterText(day.nextChapterAfterDay, titles, unit)}`,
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

function impactTotals(before: SequentialProjection, after: SequentialProjection): ImpactTotal[] {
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

/** 右侧“返回修改”统一为无框浅实底胶囊；起始品变化时左“仍然保存”（描边），仅部数变化时左“确认保存”（实心）。 */
export function impactActions(needsReaffirmation: boolean): ImpactActions {
  if (needsReaffirmation) {
    const actions: ImpactActions = {
      confirm: { label: '仍然保存', accessibility: '仍然保存', tone: 'OUTLINE' },
      back: { label: '返回修改', accessibility: '返回修改', tone: 'SOFT' },
    };
    return actions;
  }
  const actions: ImpactActions = {
    confirm: { label: '确认保存', accessibility: '确认保存', tone: 'SOLID' },
    back: { label: '返回修改', accessibility: '返回修改', tone: 'SOFT' },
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
  const title = rows.length > 0 ? `影响 ${rows.length} 天已有记录` : '累计部数会变';
  const subtitle = rows.length > 0 ? `每天${unit}数不变` : '已记品目不变';
  const view: ImpactView = {
    title: title,
    subtitle: subtitle,
    rows: rows,
    totals: impactTotals(impact.before, impact.after),
    nextText: nextChapterSummary(impact.after.nextChapter, titles, unit),
    needsReaffirmation: impact.requiresReaffirmation,
  };
  return view;
}

export function conflictLines(conflicts: AnchorConflict[], titles: string[], unit: string): string[] {
  return conflicts.map((conflict: AnchorConflict): string =>
    `${monthDay(conflict.date)}：保存时从${chapterText(conflict.confirmedStart, titles, unit)}起，`
      + `现在推出${chapterText(conflict.projectedStart, titles, unit)}`);
}
