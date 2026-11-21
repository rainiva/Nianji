/**
 * 统计页莲座塔的图形规则（产品规划“莲座塔”，ADR-029）：塔填多少、是否圆满过、沙堆多大、各年分层与年初高度。
 * 全部由记录与日课设置现算，不存储；图只表示大概，准确数字以文字为准。
 */

/** 被替换掉的旧长期目标，与替换当天（含当天）的累计。累计由调用方按当前记录算出。 */
export interface ReplacedGoal {
  goal: number;
  totalOnReplacedDay: number;
}

/** 一年攒的量，单位与累计相同。 */
export interface YearAmount {
  year: number;
  amount: number;
}

/** 塔里的一层：year 为 null 表示使用前的累计；from、to 为占塔高的比例（0 到 1）。 */
export interface YearLayer {
  year: number | null;
  from: number;
  to: number;
}

/** 沙堆记满这么多天（三年）长到最高，之后不再变（2026-11-21 用户选定）。 */
export const HEAP_FULL_DAYS: number = 1095;
const DAYS_PER_YEAR: number = 365;
/** 第一年长到最高的这一成数；之后每年添一点，前几年添得多些。 */
const FIRST_YEAR_SHARE: number = 0.62;
const LATER_YEARS_CURVE: number = 1.5;

function assertCount(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(`${name} must be a nonnegative integer`);
}

function assertGoal(goal: number): void {
  if (!Number.isSafeInteger(goal) || goal < 1) throw new Error('goal must be a positive integer');
}

/** 累计占长期目标的比例，到满为止；目标不超过 30 的也按比例。 */
export function pagodaFill(total: number, goal: number): number {
  assertCount(total, 'total');
  assertGoal(goal);
  return Math.min(1, total / goal);
}

/** 顺序通读：已读完的部数加上正在读的这部按品数折算，占部数目标的比例。 */
export function sequenceFill(books: number, progressChapters: number, chapterCount: number, goalBooks: number): number {
  assertCount(books, 'books');
  assertGoal(goalBooks);
  assertGoal(chapterCount);
  if (!Number.isSafeInteger(progressChapters) || progressChapters < 0 || progressChapters >= chapterCount) {
    throw new Error('Invalid progress');
  }
  return Math.min(1, (books + progressChapters / chapterCount) / goalBooks);
}

/** 当前目标已达到，或某个旧目标在被替换当天的累计已达到，即圆满过；圆满后塔定格为金色。 */
export function everReached(currentGoal: number | null, total: number, replaced: ReplacedGoal[]): boolean {
  assertCount(total, 'total');
  if (currentGoal !== null && total >= currentGoal) return true;
  return replaced.some((old: ReplacedGoal): boolean => old.totalOnReplacedDay >= old.goal);
}

/** 没设长期目标时沙堆的大小（0 到 1），只看记录过的天数，与每天记多少无关。 */
export function heapSize(recordedDays: number): number {
  assertCount(recordedDays, 'recordedDays');
  if (recordedDays <= DAYS_PER_YEAR) {
    return FIRST_YEAR_SHARE * Math.log(1 + recordedDays) / Math.log(1 + DAYS_PER_YEAR);
  }
  const fullYears = HEAP_FULL_DAYS / DAYS_PER_YEAR - 1;
  const later = Math.min(1, (recordedDays / DAYS_PER_YEAR - 1) / fullYears);
  return FIRST_YEAR_SHARE + (1 - FIRST_YEAR_SHARE) * (1 - Math.pow(1 - later, LATER_YEARS_CURVE));
}

/**
 * 塔里按年分层，从下往上：使用前的累计一层（有才出），再按年份先后各一层；数为 0 的年份不出层。
 * scale 是塔满时对应的量：未圆满时为长期目标；圆满后由调用方传入用来铺满整座塔的量。超过 scale 的部分截掉。
 */
export function yearLayers(baseline: number, years: YearAmount[], scale: number): YearLayer[] {
  assertCount(baseline, 'baseline');
  assertGoal(scale);
  const layers: YearLayer[] = [];
  let reached: number = 0;
  const add = (year: number | null, amount: number): void => {
    assertCount(amount, 'amount');
    if (amount === 0 || reached >= scale) return;
    const next: number = Math.min(scale, reached + amount);
    const layer: YearLayer = { year: year, from: reached / scale, to: next / scale };
    layers.push(layer);
    reached = next;
  };
  add(null, baseline);
  for (const item of years) add(item.year, item.amount);
  return layers;
}

/** 年初时塔的高度：去掉今年攒的量再算；今年没记过时与现在相同（进页动画不动）。 */
export function startOfYearFill(total: number, thisYear: number, goal: number): number {
  assertCount(thisYear, 'thisYear');
  if (thisYear > total) throw new Error('thisYear cannot exceed total');
  return pagodaFill(total - thisYear, goal);
}
