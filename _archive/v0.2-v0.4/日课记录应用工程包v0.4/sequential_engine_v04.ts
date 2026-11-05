/**
 * 念迹 v0.4：平台无关的顺序通读统计参考实现。
 * 无 I/O、无数据库访问；示例输入必须先由业务服务校验日期、任务和经典结构。
 * 注意：这是 TypeScript 可执行参考版本，迁移 ArkTS 时需在目标 SDK 做编译核验。
 */
export interface SequentialDay {
  date: string;             // ISO 本地自然日 YYYY-MM-DD
  quantity: number;         // 该日按顺序读完的品数（正整数）
  confirmedStart?: number;  // 用户上次确认的推定起始品，作为历史核验锚点
}

export interface Baseline {
  completedBooks: number;
  progressChapters: number;
}

export interface DayProjection {
  date: string;
  quantity: number;
  startChapter: number;
  chapterPreview: number[]; // 仅用于 UI 的前若干品，可能截断
  previewTruncated: boolean;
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

export interface ChangedDay {
  date: string;
  oldStart: number | null;
  newStart: number | null;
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

function assertNonNegativeSafeInteger(n: number, name: string): void {
  if (!Number.isSafeInteger(n) || n < 0) {
    throw new Error(`${name} must be a nonnegative safe integer`);
  }
}

export function projectSequential(
  chapterCount: number,
  baseline: Baseline,
  rawDays: SequentialDay[],
  chapterPreviewLimit: number = 16
): SequentialProjection {
  if (!Number.isSafeInteger(chapterCount) || chapterCount < 1 || chapterCount > 1000) {
    throw new Error('Invalid chapterCount');
  }
  assertNonNegativeSafeInteger(baseline.completedBooks, 'baseline.completedBooks');
  assertNonNegativeSafeInteger(baseline.progressChapters, 'baseline.progressChapters');
  if (baseline.progressChapters >= chapterCount) throw new Error('Invalid baseline progress');
  if (!Number.isSafeInteger(chapterPreviewLimit) || chapterPreviewLimit < 0) throw new Error('Invalid preview limit');

  const sorted = rawDays.slice().sort((a: SequentialDay, b: SequentialDay): number => a.date.localeCompare(b.date));
  let currentProgress = baseline.progressChapters;
  let completedBooks = baseline.completedBooks;
  const dayResults: DayProjection[] = [];
  let lastDate = '';

  for (const day of sorted) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day.date) || (lastDate !== '' && day.date === lastDate)) {
      throw new Error('Invalid or duplicate local date');
    }
    if (!Number.isSafeInteger(day.quantity) || day.quantity < 1 || day.quantity > 1000000) {
      throw new Error('Daily chapter quantity must be 1..1000000');
    }
    lastDate = day.date;
    const startChapter = currentProgress + 1;
    const total = currentProgress + day.quantity;
    const gained = Math.floor(total / chapterCount);
    currentProgress = total % chapterCount;
    completedBooks += gained;
    if (!Number.isSafeInteger(completedBooks)) throw new Error('Unsafe book count');

    const length = Math.min(day.quantity, chapterPreviewLimit);
    const chapterPreview: number[] = [];
    for (let i = 0; i < length; i++) {
      chapterPreview.push(((startChapter - 1 + i) % chapterCount) + 1);
    }
    dayResults.push({
      date: day.date,
      quantity: day.quantity,
      startChapter,
      chapterPreview,
      previewTruncated: day.quantity > chapterPreviewLimit,
      booksCompletedOnDay: gained,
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

/** 创建纯计算影响预览；调用方先将拟议记录替换到 candidateDays 中。 */
export function compareHistory(
  chapterCount: number,
  baseline: Baseline,
  originalDays: SequentialDay[],
  candidateDays: SequentialDay[],
  changedDate: string
): HistoryImpact {
  const before = projectSequential(chapterCount, baseline, originalDays);
  const after = projectSequential(chapterCount, baseline, candidateDays);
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
    const differs = oldDay?.startChapter !== newDay?.startChapter ||
      oldDay?.quantity !== newDay?.quantity ||
      oldDay?.booksAfterDay !== newDay?.booksAfterDay ||
      oldDay?.booksCompletedOnDay !== newDay?.booksCompletedOnDay;
    if (!differs) continue;
    changedDays.push({
      date,
      oldStart: oldDay?.startChapter ?? null,
      newStart: newDay?.startChapter ?? null,
      oldBooksAfter: oldDay?.booksAfterDay ?? null,
      newBooksAfter: newDay?.booksAfterDay ?? null,
      oldDailyBooks: oldDay?.booksCompletedOnDay ?? null,
      newDailyBooks: newDay?.booksCompletedOnDay ?? null
    });
    // 非被编辑日期的后续记录发生变化时，必须由用户确认其实际念诵与新推断相符。
    if (date > changedDate && oldDay && newDay) requiresReaffirmation = true;
  }
  return { before, after, changedDays, requiresReaffirmation };
}

/** 计算某品在本应用顺序记录期间经过的次数（不含基线曾读过的品）。 */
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

/** 若已有日记录保存过确认起始品，则检测其与当前投影是否矛盾。 */
export function findAnchorConflicts(
  projected: SequentialProjection,
  rawDays: SequentialDay[]
): { date: string; confirmedStart: number; projectedStart: number }[] {
  const starts = new Map<string, number>();
  for (const day of projected.days) starts.set(day.date, day.startChapter);
  const conflicts: { date: string; confirmedStart: number; projectedStart: number }[] = [];
  for (const day of rawDays) {
    if (day.confirmedStart === undefined) continue;
    const computed = starts.get(day.date);
    if (computed === undefined) throw new Error('Projected day missing');
    if (computed !== day.confirmedStart) {
      conflicts.push({date: day.date, confirmedStart: day.confirmedStart, projectedStart: computed});
    }
  }
  return conflicts;
}
