/**
 * 统计页莲池与莲花的纯领域规则（产品规划“莲池与莲花”，2026-12-01 定稿；2026-12-03 增补零抽卡档内连续微生长）：
 * 一项日课终身一朵莲，分 6 档开合（1 花苞 → 2 初绽 → 3 半开 → 4 渐盛 → 5 盛放 → 6 圆满染淡金），
 * 并在各档内部输出连续细分进度（subProgress）与总体生长度（totalGrowth），用于花茎抽高、花冠微饱满与配叶渐茂。
 * 全部由记录与日课设置现算，不存储、不反写；图只表示大概，准确数字一律看文字。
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

/** 莲花开合 6 档：1 花苞、2 初绽、3 半开露蕊、4 渐盛、5 盛放、6 圆满（玉瓣染淡金）。 */
export type LotusStage = 1 | 2 | 3 | 4 | 5 | 6;

/** 单朵莲花的连续生长状态：大开合档位 + 档内细比例（0..1） + 总体生长度（0..1）。 */
export interface LotusGrowth {
  stage: LotusStage;
  subProgress: number;
  totalGrowth: number;
}

/** 无长期目标时约一年记满进入盛放（按对数先快后慢开合，永不转淡金）。 */
export const NO_GOAL_FULL_DAYS: number = 365;
/** 统计主页顶部莲池最多展示的前排活跃日课朵数。 */
export const POND_HOME_LIMIT: number = 6;
/** 莲池远景归档小莲最多展示朵数（1 项 1 朵、2 项 2 朵、3 项及以上 3 朵）。 */
export const POND_ARCHIVED_MAX: number = 3;

function assertCount(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(`${name} must be a nonnegative integer`);
}

function assertGoal(goal: number): void {
  if (!Number.isSafeInteger(goal) || goal < 1) throw new Error('goal must be a positive integer');
}

function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/** 累计占长期目标的比例（0 到 1）。 */
export function goalProgress(total: number, goal: number): number {
  assertCount(total, 'total');
  assertGoal(goal);
  return Math.min(1, total / goal);
}

/** 顺序通读占长期部数目标的比例（已读完部数加上本轮按品数折算）。 */
export function sequenceGoalProgress(books: number, progressChapters: number, chapterCount: number, goalBooks: number): number {
  assertCount(books, 'books');
  assertGoal(goalBooks);
  assertGoal(chapterCount);
  if (!Number.isSafeInteger(progressChapters) || progressChapters < 0 || progressChapters >= chapterCount) {
    throw new Error('Invalid progress');
  }
  return Math.min(1, (books + progressChapters / chapterCount) / goalBooks);
}

/** 当前长期目标已达到，或某个旧长期目标在被替换当天的累计已达到，即圆满过；圆满后定格第 6 档染淡金。 */
export function everReached(currentGoal: number | null, total: number, replaced: ReplacedGoal[]): boolean {
  assertCount(total, 'total');
  if (currentGoal !== null && total >= currentGoal) return true;
  return replaced.some((old: ReplacedGoal): boolean => old.totalOnReplacedDay >= old.goal);
}

/** 有长期目标时的连续生长状态：达标或曾圆满定格第 6 档，未圆满按比例分 1～5 档并附档内细分比例。 */
export function lotusGrowthForGoal(progress: number, reached: boolean): LotusGrowth {
  if (reached) return { stage: 6, subProgress: 1, totalGrowth: 1 };
  if (!Number.isFinite(progress) || progress < 0) throw new Error('progress must be nonnegative');
  if (progress === 0) return { stage: 1, subProgress: 0, totalGrowth: 0 };
  if (progress >= 1) return { stage: 6, subProgress: 1, totalGrowth: 1 };
  const g: number = clamp01(progress);
  if (progress < 0.25) return { stage: 2, subProgress: clamp01(progress / 0.25), totalGrowth: g };
  if (progress < 0.55) return { stage: 3, subProgress: clamp01((progress - 0.25) / 0.30), totalGrowth: g };
  if (progress < 0.85) return { stage: 4, subProgress: clamp01((progress - 0.55) / 0.30), totalGrowth: g };
  return { stage: 5, subProgress: clamp01((progress - 0.85) / 0.15), totalGrowth: g };
}

/** 有长期目标时的开合档位：达标或曾圆满定格第 6 档，未圆满按比例分 1～5 档，0 进度为花苞。 */
export function lotusStageForGoal(progress: number, reached: boolean): LotusStage {
  return lotusGrowthForGoal(progress, reached).stage;
}

/** 没设长期目标时按记录天数先快后慢打开的比例（0 到 1），约一年趋近盛放。 */
export function noGoalProgress(recordedDays: number): number {
  assertCount(recordedDays, 'recordedDays');
  if (recordedDays === 0) return 0;
  return Math.min(1, Math.log(1 + recordedDays) / Math.log(1 + NO_GOAL_FULL_DAYS));
}

/** 没设长期目标时的连续生长状态：只用 1～5 档，约一年盛放并保持，永不转淡金。 */
export function lotusGrowthForDays(recordedDays: number): LotusGrowth {
  const ratio: number = noGoalProgress(recordedDays);
  if (ratio === 0) return { stage: 1, subProgress: 0, totalGrowth: 0 };
  if (ratio >= 1) return { stage: 5, subProgress: 1, totalGrowth: 1 };
  if (ratio < 0.32) return { stage: 2, subProgress: clamp01(ratio / 0.32), totalGrowth: ratio };
  if (ratio < 0.62) return { stage: 3, subProgress: clamp01((ratio - 0.32) / 0.30), totalGrowth: ratio };
  if (ratio < 0.93) return { stage: 4, subProgress: clamp01((ratio - 0.62) / 0.31), totalGrowth: ratio };
  return { stage: 5, subProgress: clamp01((ratio - 0.93) / 0.07), totalGrowth: ratio };
}

/** 没设长期目标时的开合档位：只用 1～5 档，约一年盛放并保持，永不转淡金。 */
export function lotusStageForDays(recordedDays: number): LotusStage {
  return lotusGrowthForDays(recordedDays).stage;
}

/** 远景归档小莲朵数：0 项不画，1 项 1 朵，2 项 2 朵，3 项及以上最多 3 朵。 */
export function archivedPondCount(archivedTotal: number): number {
  assertCount(archivedTotal, 'archivedTotal');
  return Math.min(POND_ARCHIVED_MAX, archivedTotal);
}
