/**
 * 记数圈换算：每圈代表多少、画几个圈、填到哪里。页面只按结果绘制，不自行换算。
 */
export const MAX_DAILY_CIRCLES: number = 10;
export const LOTUS_CIRCLES: number = 108;
export const ROW_GOAL_LIMIT: number = 30;
export const FULL_SEQUENCE_LIMIT: number = 30;
export const SEQUENCE_WINDOW: number = 10;

const NICE_STEPS: number[] = [1, 2, 3, 5];

export interface CircleSegment {
  circles: number;  // 本段圈数
  filled: number;   // 已填圈数，可为小数，0..circles
}

export interface DailyCircles {
  unit: number;     // 每圈代表的数量；每段最后一圈可能不足一整圈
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

/** 1、2、3、5 乘以 10 的整数次方中，使圈数不超过 10 的最小值。 */
export function circleUnit(target: number): number {
  assertPositiveInteger(target, 'target');
  let unit = 1;
  while (Math.ceil(target / unit) > MAX_DAILY_CIRCLES) unit = nextUnit(unit);
  return unit;
}

function segment(target: number, actual: number | null, unit: number): CircleSegment {
  const circles = Math.ceil(target / unit);
  const done = actual === null ? 0 : Math.min(actual, target);
  if (done >= target) return { circles, filled: circles };
  const lastStart = (circles - 1) * unit;
  if (done <= lastStart) return { circles, filled: done / unit };
  return { circles, filled: circles - 1 + (done - lastStart) / (target - lastStart) };
}

export function dailyCircles(target: number, actual: number | null): DailyCircles {
  const unit = circleUnit(target);
  const overflow = actual === null ? 0 : Math.max(0, actual - target);
  return { unit, segments: [segment(target, actual, unit)], overflow };
}

/** 子任务按各自目标分段；圈数超过上限时放大每圈数量，每个子项至少一圈。 */
export function subtaskCircles(targets: number[], actuals: (number | null)[]): DailyCircles {
  if (targets.length === 0 || targets.length !== actuals.length) {
    throw new Error('Subtask targets and actuals must align');
  }
  targets.forEach((target: number): void => assertPositiveInteger(target, 'subtask target'));
  const total = targets.reduce((sum: number, target: number): number => sum + target, 0);
  const limit = Math.max(MAX_DAILY_CIRCLES, targets.length);
  let unit = circleUnit(total);
  while (targets.reduce((sum: number, target: number): number => sum + Math.ceil(target / unit), 0) > limit) {
    unit = nextUnit(unit);
  }
  const segments = targets.map((target: number, index: number): CircleSegment => segment(target, actuals[index], unit));
  const recorded = actuals.some((actual: number | null): boolean => actual !== null);
  const done = actuals.reduce((sum: number, actual: number | null): number => sum + (actual ?? 0), 0);
  return { unit, segments, overflow: recorded ? Math.max(0, done - total) : 0 };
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
