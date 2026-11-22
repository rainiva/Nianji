/**
 * 顺序记录面板：品数解析、读到哪品的方块与区间、保存或删除按钮、影响与冲突说明。
 * 当天起点来自服务；选择后的区间委托领域单日投影，历史影响仍由服务计算。
 */
import type { SequencePreview } from '../application/SequenceService';
import type { LocalDate } from '../domain/LocalDate';
import {
  MAX_DAILY_QUANTITY, projectSequentialDay, type SequenceStart, type SequentialReach,
  type AnchorConflict, type Baseline, type ChangedDay, type DayProjection, type SequentialProjection
} from '../domain/Sequential';
import { amount, chapterLabel, grouped, monthDay } from './Format';
import { clearLabel, type ParsedQuantity, type SaveAction } from './RecordPanel';
import type { TextPart } from './TodayView';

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
  date: string;
  quantity: string;
  start: string;   // “第5品 药草喻品 → 第4品 信解品”，不变时“第1品 序品（不变）”
  books: string;   // 这天完成第几部：“完成第 6 部”“—”，有变化时“— → 完成第 6 部”
  edited: boolean; // 所改的那一天
}

export interface ImpactView {
  heading: string;
  title: string;
  count: string | null;
  countParts: TextPart[] | null;
  rows: ImpactRow[];
  books: string;
  booksParts: TextPart[];
  completions: string[]; // 各部完成日期的变化：“第 6 部完成日期 11月3日 → 11月2日”“第 7 部于 11月3日 完成（新增）”
  progress: string;
  progressParts: TextPart[];
  needsReaffirmation: boolean; // 之后的起始品会变，须用户确认；为 false 时只展示部数变化，按普通保存处理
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
    action = { label: `将${dayName(date, today)}设为 ${amount(value, unit)}`, enabled: true, danger: false };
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

function quantityOn(projection: SequentialProjection, date: LocalDate): number {
  const found = projection.days.find((day: DayProjection): boolean => day.date === date);
  return found === undefined ? 0 : found.quantity;
}

function dayBooks(daily: number | null, after: number | null): string {
  if (daily === null || after === null || daily === 0) return '—';
  return daily === 1 ? `完成第 ${after} 部` : `完成第 ${after - daily + 1}～${after} 部`;
}

function booksText(change: ChangedDay): string {
  const before = dayBooks(change.oldDailyBooks, change.oldBooksAfter);
  const after = dayBooks(change.newDailyBooks, change.newBooksAfter);
  return before === after ? after : `${before} → ${after}`;
}

/** 每一部（只含本应用记录期间完成的）完成于哪天。 */
function bookDates(projection: SequentialProjection): Map<number, LocalDate> {
  const dates = new Map<number, LocalDate>();
  projection.days.forEach((day: DayProjection): void => {
    for (let book = day.booksAfterDay - day.booksCompletedOnDay + 1; book <= day.booksAfterDay; book++) dates.set(book, day.date);
  });
  return dates;
}

function completionLines(before: SequentialProjection, after: SequentialProjection): string[] {
  const old = bookDates(before);
  const now = bookDates(after);
  const books: number[] = [];
  old.forEach((_: LocalDate, book: number): void => { books.push(book); });
  now.forEach((_: LocalDate, book: number): void => { if (!old.has(book)) books.push(book); });
  books.sort((a: number, b: number): number => a - b);
  const lines: string[] = [];
  books.forEach((book: number): void => {
    const was = old.get(book);
    const is = now.get(book);
    if (was !== undefined && is !== undefined && was !== is) lines.push(`第 ${book} 部完成日期 ${monthDay(was)} → ${monthDay(is)}`);
    if (was === undefined && is !== undefined) lines.push(`第 ${book} 部于 ${monthDay(is)} 完成（新增）`);
    if (was !== undefined && is === undefined) lines.push(`第 ${book} 部不再完成（原于 ${monthDay(was)}）`);
  });
  return lines;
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

function startText(change: ChangedDay, titles: string[], unit: string): string {
  if (change.newStart === null) return '（删除）';
  if (!change.startChanged || change.oldStart === null) return `${chapterText(change.newStart, titles, unit)}（不变）`;
  return `${chapterText(change.oldStart, titles, unit)} → ${chapterText(change.newStart, titles, unit)}`;
}

export function impactView(preview: SequencePreview, scriptureTitle: string, titles: string[], unit: string): ImpactView {
  const impact = preview.impact;
  const date = preview.edit.date as LocalDate;
  const oldQuantity = quantityOn(impact.before, date);
  const newQuantity = preview.edit.quantity;
  const change = newQuantity === 0 ? '删除这天的记录'
    : (oldQuantity === 0 ? `新增 ${amount(newQuantity, unit)}` : `从 ${amount(oldQuantity, unit)} 改为 ${amount(newQuantity, unit)}`);
  return impactDetails(preview, `${monthDay(date)} · ${scriptureTitle} · ${change}`, titles, unit, date);
}

/** 基线没有所改当天；与日记录预览共用各日行、部数及进度的绘制数据。 */
/** 影响预览的确认按钮与“返回修改”并排，大字号下各约半屏宽，全称放不下，改为四个字；读屏始终读全称。 */
export const IMPACT_CONFIRM_FULL: string = '确认调整记录';

export function impactConfirmLabel(stacked: boolean): string {
  return stacked ? '确认调整' : IMPACT_CONFIRM_FULL;
}

/** 需要重新确认时主按钮给“返回修改”、确认描边；仅保存时“保存”为实心、“返回修改”为无边文字按钮。 */
export function impactActions(needsReaffirmation: boolean, stacked: boolean = false): ImpactActions {
  if (needsReaffirmation) {
    const actions: ImpactActions = {
      confirm: { label: impactConfirmLabel(stacked), accessibility: IMPACT_CONFIRM_FULL, tone: 'OUTLINE' },
      back: { label: '返回修改', accessibility: '返回修改', tone: 'SOLID' },
    };
    return actions;
  }
  const actions: ImpactActions = {
    confirm: { label: '保存', accessibility: '保存', tone: 'SOLID' },
    back: { label: '返回修改', accessibility: '返回修改', tone: 'TEXT' },
  };
  return actions;
}

export function baselineImpactView(
  preview: SequencePreview, scriptureTitle: string, titles: string[], unit: string, before: Baseline, after: Baseline
): ImpactView {
  const heading = `使用前进度 · ${scriptureTitle} · 已完成 ${before.completedBooks} 部、这一轮已读 ${before.progressChapters} ${unit}`
    + ` → 已完成 ${after.completedBooks} 部、这一轮已读 ${after.progressChapters} ${unit}`;
  return impactDetails(preview, heading, titles, unit, null);
}

function impactDetails(preview: SequencePreview, heading: string, titles: string[], unit: string, date: LocalDate | null): ImpactView {
  const impact = preview.impact;
  const moved = impact.changedDays.filter((day: ChangedDay): boolean => day.date !== date && day.startChanged).length;
  const count = titles.length;
  const unitLabel = unit === '品' ? '品目' : unit;
  const title = impact.requiresReaffirmation
    ? `这次修改会改变之后的${unitLabel}`
    : '这次修改会改变之后的部数';
  const countParts: TextPart[] | null = moved === 0 ? null : (moved > 10
    ? [{ text: '共影响 ', strong: false }, { text: `${moved} 天`, strong: true }]
    : [{ text: '之后 ', strong: false }, { text: `${moved} 天`, strong: true }, { text: `推定读到的${unitLabel}会变`, strong: false }]);
  const countText: string | null = countParts === null ? null
    : countParts.map((part: TextPart): string => part.text).join('');
  const booksParts: TextPart[] = impact.before.totalBooks === impact.after.totalBooks
    ? [{ text: '完整部数不变，共 ', strong: false }, { text: `${impact.after.totalBooks} 部`, strong: true }]
    : [{ text: `完整部数 ${impact.before.totalBooks} 部 → `, strong: false }, { text: `${impact.after.totalBooks} 部`, strong: true }];
  const books: string = booksParts.map((part: TextPart): string => part.text).join('');
  const progressParts: TextPart[] = [
    { text: `当前进度 ${impact.before.progressChapters} / ${count} ${unit} → `, strong: false },
    { text: `${impact.after.progressChapters} / ${count} ${unit}`, strong: true },
    { text: `，下次${chapterText(impact.after.nextChapter, titles, unit)}`, strong: false },
  ];
  const progress: string = progressParts.map((part: TextPart): string => part.text).join('');
  const view: ImpactView = {
    heading: heading,
    title: title,
    count: countText,
    countParts: countParts,
    rows: impact.changedDays.map((day: ChangedDay): ImpactRow => {
      const row: ImpactRow = {
        date: monthDay(day.date), quantity: String(quantityOn(impact.after, day.date)),
        start: startText(day, titles, unit), books: booksText(day), edited: day.date === date,
      };
      return row;
    }),
    books: books,
    booksParts: booksParts,
    completions: completionLines(impact.before, impact.after),
    needsReaffirmation: impact.requiresReaffirmation,
    progress: progress,
    progressParts: progressParts,
  };
  return view;
}

export function conflictLines(conflicts: AnchorConflict[], titles: string[], unit: string): string[] {
  return conflicts.map((conflict: AnchorConflict): string =>
    `${monthDay(conflict.date)}：保存时从${chapterText(conflict.confirmedStart, titles, unit)}起，`
      + `现在推出${chapterText(conflict.projectedStart, titles, unit)}`);
}
