/**
 * 记数圈换算：每圈代表多少、画几个圈、填到哪里。页面只按结果绘制，不自行换算。
 * 今日的圈整除优先：能把目标（或各子项目标）平均分成 5～10 圈时每圈一样多；
 * 不能时每圈取 1、2、3、5 乘以 10 的整数次方，每段最后一圈只代表余数。
 */
export const MAX_DAILY_CIRCLES: number = 10;
export const LOTUS_CIRCLES: number = 108;
export const ROW_GOAL_LIMIT: number = 30;
export const FULL_SEQUENCE_LIMIT: number = 30;
export const SEQUENCE_WINDOW: number = 10;

const NICE_STEPS: number[] = [1, 2, 3, 5];
const MIN_EVEN_CIRCLES: number = 5;

export interface CircleSegment {
  circles: number;           // 本段圈数
  filled: number;            // 已填圈数，可为小数，0..circles
  lastCircle: number | null; // 本段最后一圈代表的数量；与每圈相同（整除）为 null
}

export interface DailyCircles {
  unit: number;     // 每圈代表的数量；不整除时每段最后一圈见 lastCircle
  segments: CircleSegment[];
  overflow: number; // 超出目标的数量，未超出为 0
}

export interface SequenceCircles {
  firstOrdinal: number; // 第一个圈对应的段号
  circles: number;
  filled: number;
}

export interface GoalCircles {
  circles: number;
  filled: number;   // 整数
  reached: boolean;
}

function assertPositiveInteger(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 1) throw new Error(`${name} must be a positive integer`);
}

function nextUnit(unit: number): number {
  let magnitude = 1;
  while (magnitude * 10 <= unit) magnitude *= 10;
  const index = NICE_STEPS.indexOf(unit / magnitude);
  return index < NICE_STEPS.length - 1 ? NICE_STEPS[index + 1] * magnitude : magnitude * 10;
}

// 1、2、3、5 乘以 10 的整数次方中，使圈数不超过 10 的最小值。
function niceUnit(target: number): number {
  let unit = 1;
  while (Math.ceil(target / unit) > MAX_DAILY_CIRCLES) unit = nextUnit(unit);
  return unit;
}

function circleCount(targets: number[], unit: number): number {
  return targets.reduce((sum: number, target: number): number => sum + Math.ceil(target / unit), 0);
}

// 同时整除各目标、总圈数不超过 limit 的最小每圈数，即能做到的最多圈数；总圈数不足 5 且每圈不是 1 时不用整除，返回 null。
// 从 limit 圈往下试，每次只做几次取余，目标再大也不慢（不按约数枚举，那样大目标要算上亿次）。
function evenUnit(targets: number[], limit: number): number | null {
  const total = targets.reduce((sum: number, target: number): number => sum + target, 0);
  for (let circles = Math.min(limit, total); circles >= 1; circles--) {
    if (total % circles !== 0) continue;
    const unit = total / circles;
    if (targets.every((target: number): boolean => target % unit === 0)) {
      return circles >= MIN_EVEN_CIRCLES || unit === 1 ? unit : null;
    }
  }
  return null;
}

/** 每圈代表的数量：能平均分成 5～10 圈时取圈数最多的分法，否则为 1、2、3、5 乘以 10 的整数次方中够用的最小值。 */
export function circleUnit(target: number): number {
  assertPositiveInteger(target, 'target');
  return evenUnit([target], MAX_DAILY_CIRCLES) ?? niceUnit(target);
}

function segment(target: number, actual: number | null, unit: number): CircleSegment {
  const circles = Math.ceil(target / unit);
  const lastStart = (circles - 1) * unit;
  const lastCircle = target - lastStart === unit ? null : target - lastStart;
  const done = actual === null ? 0 : Math.min(actual, target);
  let filled = circles;
  if (done < target) filled = done <= lastStart ? done / unit : circles - 1 + (done - lastStart) / (target - lastStart);
  return { circles, filled, lastCircle };
}

export function dailyCircles(target: number, actual: number | null): DailyCircles {
  const unit = circleUnit(target);
  const overflow = actual === null ? 0 : Math.max(0, actual - target);
  return { unit, segments: [segment(target, actual, unit)], overflow };
}

/** 子任务按各自目标分段：优先用同时整除各子项的每圈数；做不到时放大每圈数量直到放得下，每个子项至少一圈。 */
export function subtaskCircles(targets: number[], actuals: (number | null)[]): DailyCircles {
  if (targets.length === 0 || targets.length !== actuals.length) {
    throw new Error('Subtask targets and actuals must align');
  }
  targets.forEach((target: number): void => assertPositiveInteger(target, 'subtask target'));
  const total = targets.reduce((sum: number, target: number): number => sum + target, 0);
  const limit = Math.max(MAX_DAILY_CIRCLES, targets.length);
  let unit = evenUnit(targets, limit);
  if (unit === null) {
    unit = niceUnit(total);
    while (circleCount(targets, unit) > limit) unit = nextUnit(unit);
  }
  const shared = unit;
  const segments = targets.map((target: number, index: number): CircleSegment => segment(target, actuals[index], shared));
  const recorded = actuals.some((actual: number | null): boolean => actual !== null);
  const done = actuals.reduce((sum: number, actual: number | null): number => sum + (actual ?? 0), 0);
  return { unit: shared, segments, overflow: recorded ? Math.max(0, done - total) : 0 };
}

/** 段数不超过 30 时一段一圈；更长的经只显示当前这十段。 */
export function sequentialCircles(chapterCount: number, progressChapters: number): SequenceCircles {
  assertPositiveInteger(chapterCount, 'chapterCount');
  if (!Number.isSafeInteger(progressChapters) || progressChapters < 0 || progressChapters >= chapterCount) {
    throw new Error('Invalid progress');
  }
  if (chapterCount <= FULL_SEQUENCE_LIMIT) return { firstOrdinal: 1, circles: chapterCount, filled: progressChapters };
  const start = Math.floor(progressChapters / SEQUENCE_WINDOW) * SEQUENCE_WINDOW;
  return { firstOrdinal: start + 1, circles: Math.min(SEQUENCE_WINDOW, chapterCount - start), filled: progressChapters - start };
}

/** 长期目标不超过 30 时一单位一圈；否则为 108 圈莲花，每圈为目标的 1/108。 */
export function longGoalCircles(total: number, goal: number): GoalCircles {
  assertPositiveInteger(goal, 'goal');
  if (!Number.isSafeInteger(total) || total < 0) throw new Error('total must be a nonnegative integer');
  const reached = total >= goal;
  if (goal <= ROW_GOAL_LIMIT) return { circles: goal, filled: Math.min(total, goal), reached };
  return { circles: LOTUS_CIRCLES, filled: reached ? LOTUS_CIRCLES : Math.floor((total / goal) * LOTUS_CIRCLES), reached };
}
