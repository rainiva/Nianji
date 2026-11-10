/**
 * 顺序通读统计：完整部数、当前进度、推定段落与历史修改影响。
 * 无 I/O、无数据库访问；输入须先由业务服务校验任务与经典结构。
 * “段”是经典的分段单位（品/卷/分/章），由经典定义，不在这里区分。
 */
import { isValidLocalDate, type LocalDate } from './LocalDate';

export interface SequentialDay {
  date: LocalDate;
  quantity: number;         // 该日按顺序读完的段数（正整数）
  confirmedStart?: number;  // 用户上次确认的推定起始段，作为历史核验锚点
}

export interface Baseline {
  completedBooks: number;
  progressChapters: number;
}

/** 当天起点：部次与品目均从 1 开始；由已校验的当天预览提供。 */
export interface SequenceStart {
  book: number;
  chapter: number;
}

export interface SequentialReach {
  quantity: number;
  startChapter: number;
  endChapter: number;
  endBook: number;
  booksCompletedOnDay: number;
  booksAfterDay: number;
  progressAfterDay: number;
  nextChapterAfterDay: number;
}

/** 与历史投影共用的单日算术；不展开逐品数组，键盘输入多部时也只占常量空间。 */
export function projectSequentialDay(chapterCount: number, start: SequenceStart, quantity: number): SequentialReach {
  const total = start.chapter - 1 + quantity;
  const gained = Math.floor(total / chapterCount);
  const progress = total % chapterCount;
  const books = start.book - 1 + gained;
  if (!Number.isSafeInteger(books)) throw new Error('Unsafe book count');
  return {
    quantity, startChapter: start.chapter,
    endChapter: ((total - 1) % chapterCount) + 1,
    endBook: start.book + Math.floor((total - 1) / chapterCount),
    booksCompletedOnDay: gained, booksAfterDay: books,
    progressAfterDay: progress, nextChapterAfterDay: progress + 1,
  };
}

export interface DayProjection {
  date: LocalDate;
  quantity: number;
  startChapter: number;
  chapterPreview: number[]; // 当天全部推定段落，跨部时保留重复品目
  booksCompletedOnDay: number;
  booksAfterDay: number;
  progressAfterDay: number;
  nextChapterAfterDay: number;
}

export interface SequentialProjection {
  totalBooks: number;
  newBooksDuringApp: number;
  progressChapters: number;
  nextChapter: number;
  days: DayProjection[];
}

export interface SequentialHistory {
  baseline: Baseline;
  days: SequentialDay[];
}

export interface ChangedDay {
  date: LocalDate;
  oldStart: number | null;
  newStart: number | null;
  startChanged: boolean;
  oldBooksAfter: number | null;
  newBooksAfter: number | null;
  oldDailyBooks: number | null;
  newDailyBooks: number | null;
}

export interface HistoryImpact {
  before: SequentialProjection;
  after: SequentialProjection;
  changedDays: ChangedDay[];
  requiresReaffirmation: boolean;
}

export const MAX_CHAPTERS = 1000;
export const MAX_DAILY_QUANTITY = 1000000;

function assertNonNegativeSafeInteger(n: number, name: string): void {
  if (!Number.isSafeInteger(n) || n < 0) {
    throw new Error(`${name} must be a nonnegative safe integer`);
  }
}

export function projectSequential(
  chapterCount: number,
  baseline: Baseline,
  rawDays: SequentialDay[]
): SequentialProjection {
  if (!Number.isSafeInteger(chapterCount) || chapterCount < 1 || chapterCount > MAX_CHAPTERS) {
    throw new Error('Invalid chapterCount');
  }
  assertNonNegativeSafeInteger(baseline.completedBooks, 'baseline.completedBooks');
  assertNonNegativeSafeInteger(baseline.progressChapters, 'baseline.progressChapters');
  if (baseline.progressChapters >= chapterCount) throw new Error('Invalid baseline progress');

  const sorted = rawDays.slice().sort((a: SequentialDay, b: SequentialDay): number => a.date.localeCompare(b.date));
  let currentProgress = baseline.progressChapters;
  let completedBooks = baseline.completedBooks;
  const dayResults: DayProjection[] = [];
  let lastDate = '';

  for (const day of sorted) {
    if (!isValidLocalDate(day.date) || day.date === lastDate) {
      throw new Error('Invalid or duplicate local date');
    }
    if (!Number.isSafeInteger(day.quantity) || day.quantity < 1 || day.quantity > MAX_DAILY_QUANTITY) {
      throw new Error(`Daily chapter quantity must be 1..${MAX_DAILY_QUANTITY}`);
    }
    lastDate = day.date;
    const startChapter = currentProgress + 1;
    const reach = projectSequentialDay(chapterCount, { book: completedBooks + 1, chapter: startChapter }, day.quantity);
    currentProgress = reach.progressAfterDay;
    completedBooks = reach.booksAfterDay;

    const chapterPreview: number[] = [];
    for (let i = 0; i < day.quantity; i++) {
      chapterPreview.push(((startChapter - 1 + i) % chapterCount) + 1);
    }
    dayResults.push({
      date: day.date,
      quantity: day.quantity,
      startChapter,
      chapterPreview,
      booksCompletedOnDay: reach.booksCompletedOnDay,
      booksAfterDay: completedBooks,
      progressAfterDay: currentProgress,
      nextChapterAfterDay: currentProgress + 1
    });
  }
  return {
    totalBooks: completedBooks,
    newBooksDuringApp: completedBooks - baseline.completedBooks,
    progressChapters: currentProgress,
    nextChapter: currentProgress + 1,
    days: dayResults
  };
}

/**
 * 历史修改的影响预览。调用方把拟议的日记录或基线放进 after。
 * editedDate 为被编辑的那一天；修改基线时传 null，此时每个已有日期都视为“其他日期”。
 * 只有其他已有日期的推定起始段发生变化，才要求用户重新确认；
 * 仅完整部数随之变化（例如给旧日加整整一轮）只展示，不要求重新确认。
 */
export function compareHistory(
  chapterCount: number,
  original: SequentialHistory,
  candidate: SequentialHistory,
  editedDate: LocalDate | null
): HistoryImpact {
  if (editedDate !== null && !isValidLocalDate(editedDate)) throw new Error('Invalid edited date');
  const before = projectSequential(chapterCount, original.baseline, original.days);
  const after = projectSequential(chapterCount, candidate.baseline, candidate.days);
  const beforeMap = new Map<string, DayProjection>();
  const afterMap = new Map<string, DayProjection>();
  for (const day of before.days) beforeMap.set(day.date, day);
  for (const day of after.days) afterMap.set(day.date, day);
  const allDates = Array.from(new Set<string>([...beforeMap.keys(), ...afterMap.keys()])).sort();
  const changedDays: ChangedDay[] = [];
  let requiresReaffirmation = false;

  for (const date of allDates) {
    const oldDay = beforeMap.get(date);
    const newDay = afterMap.get(date);
    const startChanged = oldDay !== undefined && newDay !== undefined && oldDay.startChapter !== newDay.startChapter;
    const differs = oldDay?.startChapter !== newDay?.startChapter ||
      oldDay?.quantity !== newDay?.quantity ||
      oldDay?.booksAfterDay !== newDay?.booksAfterDay ||
      oldDay?.booksCompletedOnDay !== newDay?.booksCompletedOnDay;
    if (!differs) continue;
    changedDays.push({
      date,
      oldStart: oldDay?.startChapter ?? null,
      newStart: newDay?.startChapter ?? null,
      startChanged,
      oldBooksAfter: oldDay?.booksAfterDay ?? null,
      newBooksAfter: newDay?.booksAfterDay ?? null,
      oldDailyBooks: oldDay?.booksCompletedOnDay ?? null,
      newDailyBooks: newDay?.booksCompletedOnDay ?? null
    });
    if (startChanged && date !== editedDate) requiresReaffirmation = true;
  }
  return { before, after, changedDays, requiresReaffirmation };
}

/** 某段在本应用顺序记录期间经过的次数（不含基线曾读过的段）。 */
export function chapterVisitCounts(chapterCount: number, projected: SequentialProjection): number[] {
  const counts: number[] = Array.from({ length: chapterCount }, (): number => 0);
  for (const day of projected.days) {
    const cycles = Math.floor(day.quantity / chapterCount);
    const remainder = day.quantity % chapterCount;
    for (let i = 0; i < chapterCount; i++) counts[i] += cycles;
    for (let i = 0; i < remainder; i++) {
      const zeroBased = (day.startChapter - 1 + i) % chapterCount;
      counts[zeroBased] += 1;
    }
  }
  return counts;
}

/** 完成的一部：第几部（连同使用前的部数一起数）与读完最后一段的那天。 */
export interface BookCompletion {
  book: number;
  date: LocalDate;
}

/** 本应用记录期间每完成一部的日期，按部序；一天读完多部时同一天列多条。 */
export function bookCompletions(projected: SequentialProjection): BookCompletion[] {
  const completions: BookCompletion[] = [];
  for (const day of projected.days) {
    for (let book = day.booksAfterDay - day.booksCompletedOnDay + 1; book <= day.booksAfterDay; book++) {
      const completion: BookCompletion = { book: book, date: day.date };
      completions.push(completion);
    }
  }
  return completions;
}

/** 某日已保存的确认起始段与当前推定不一致。 */
export interface AnchorConflict {
  date: LocalDate;
  confirmedStart: number;
  projectedStart: number;
}

/** 已保存的确认起始段与当前投影是否矛盾。 */
export function findAnchorConflicts(projected: SequentialProjection, rawDays: SequentialDay[]): AnchorConflict[] {
  const starts = new Map<string, number>();
  for (const day of projected.days) starts.set(day.date, day.startChapter);
  const conflicts: AnchorConflict[] = [];
  for (const day of rawDays) {
    if (day.confirmedStart === undefined) continue;
    const computed = starts.get(day.date);
    if (computed === undefined) throw new Error('Projected day missing');
    if (computed !== day.confirmedStart) {
      conflicts.push({ date: day.date, confirmedStart: day.confirmedStart, projectedStart: computed });
    }
  }
  return conflicts;
}
