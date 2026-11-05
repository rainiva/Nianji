/**
 * 经典结构规则：名称、分段单位与各段名称的校验，默认段名，以及被引用后的结构锁定（ADR-008）。
 */
import { RuleViolation } from './DailyRecord';
import { MAX_CHAPTERS } from './Sequential';

/** 经典的可编辑内容；chapterTitles 依次为第1～N段的名称，长度即段数。 */
export interface ScriptureSpec {
  title: string;
  segmentUnit: string;
  chapterTitles: string[];
}

function checkChapterCount(count: number): void {
  if (!Number.isSafeInteger(count) || count < 1 || count > MAX_CHAPTERS) {
    throw new RuleViolation('INVALID_CHAPTER_COUNT', `Chapter count must be an integer in 1..${MAX_CHAPTERS}`);
  }
}

/** 新建经典时自动生成的段名：第1品、第2品……，单位取该经典的分段单位。 */
export function defaultChapterTitles(chapterCount: number, segmentUnit: string): string[] {
  checkChapterCount(chapterCount);
  const titles: string[] = [];
  for (let ordinal = 1; ordinal <= chapterCount; ordinal++) titles.push(`第${ordinal}${segmentUnit.trim()}`);
  return titles;
}

/** 校验并返回去掉首尾空白后的副本。 */
export function validateScriptureSpec(spec: ScriptureSpec): ScriptureSpec {
  const title = spec.title.trim();
  if (title === '') throw new RuleViolation('EMPTY_TITLE', 'Scripture title is required');
  const segmentUnit = spec.segmentUnit.trim();
  if (segmentUnit === '') throw new RuleViolation('EMPTY_UNIT', 'Segment unit is required');
  checkChapterCount(spec.chapterTitles.length);
  const chapterTitles = spec.chapterTitles.map((chapter: string): string => chapter.trim());
  if (chapterTitles.some((chapter: string): boolean => chapter === '')) {
    throw new RuleViolation('EMPTY_CHAPTER_TITLE', 'Every chapter needs a title');
  }
  const valid: ScriptureSpec = { title: title, segmentUnit: segmentUnit, chapterTitles: chapterTitles };
  return valid;
}

/** 段数或分段单位是否改变；只改名称不算。段的顺序由序号决定，编辑不提供重排。 */
export function structureChanged(current: ScriptureSpec, next: ScriptureSpec): boolean {
  return current.segmentUnit !== next.segmentUnit || current.chapterTitles.length !== next.chapterTitles.length;
}

/** 已被任务或自由选品引用的经典只能改名称；需要不同结构就另建经典。 */
export function checkStructureChange(current: ScriptureSpec, next: ScriptureSpec, referenced: boolean): void {
  if (referenced && structureChanged(current, next)) {
    throw new RuleViolation('SCRIPTURE_LOCKED', 'A referenced scripture can only be renamed');
  }
}
