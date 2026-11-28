/** 经典表单：段名随段数与单位生成、粘贴品名、从内置经典填入、校验并转成 ScriptureSpec；结构规则仍由 ScriptureService 判定。 */
import { type BuiltinScripture } from '../domain/BuiltinScriptures';
import { defaultChapterTitles, validateScriptureSpec, type ScriptureSpec } from '../domain/Scripture';
import type { TaskUse } from '../application/ScriptureRepository';
import { isArchivedBy, RuleViolation } from '../domain/DailyRecord';
import type { LocalDate } from '../domain/LocalDate';
import { MAX_CHAPTERS } from '../domain/Sequential';
import { grouped } from './Format';

export const SEGMENT_UNITS: string[] = ['品', '卷', '分', '章'];

export interface ChapterDraft {
  titles: string[];
  edited: boolean[]; // 用户改过的段名，换段数或单位时保留
  rememberedTitles?: Map<number, string>; // 暂时缩掉的手填段名，只在本次编辑中保留
}

export type ScriptureField = 'title' | 'unit' | 'count' | 'chapters';

export interface ScriptureFieldError {
  field: ScriptureField;
  message: string;
}

export interface ScriptureFormResult {
  spec: ScriptureSpec | null;
  error: ScriptureFieldError | null;
}

export function resizeTitles(draft: ChapterDraft, count: number, unit: string): ChapterDraft {
  let generated: string[];
  try {
    generated = defaultChapterTitles(count, unit);
  } catch (error) {
    if (error instanceof RuleViolation && error.code === 'INVALID_CHAPTER_COUNT') return draft;
    throw error;
  }
  const next: ChapterDraft = { titles: [], edited: [] };
  const remembered = new Map<number, string>(draft.rememberedTitles);
  draft.titles.forEach((title: string, index: number): void => {
    if (draft.edited[index]) remembered.set(index, title);
  });
  generated.forEach((title: string, index: number): void => {
    const keep = remembered.has(index);
    next.titles.push(remembered.get(index) ?? title);
    next.edited.push(keep);
  });
  // 只需记住当前列表之外的名字；可见名字仍以草稿为真源。
  generated.forEach((_: string, index: number): void => { remembered.delete(index); });
  if (remembered.size > 0) next.rememberedTitles = remembered;
  return next;
}

/** 选中一项内置经典后整张表单的内容；表单原有内容全部被替换。 */
export interface ScriptureFormFill {
  title: string;
  unit: string;
  countText: string;
  customUnit: boolean;
  draft: ChapterDraft;
}

/** 段名按用户填写的算（edited 为 true），之后改段数或单位不会被冲回“第N品”。 */
export function builtinForm(item: BuiltinScripture): ScriptureFormFill {
  const draft: ChapterDraft = {
    titles: item.chapterTitles.slice(),
    edited: item.chapterTitles.map((): boolean => true),
  };
  const fill: ScriptureFormFill = {
    title: item.title,
    unit: item.segmentUnit,
    countText: `${item.chapterTitles.length}`,
    customUnit: !SEGMENT_UNITS.includes(item.segmentUnit),
    draft: draft,
  };
  return fill;
}

/** 内置项的段数与单位，如“7 卷”；与经典列表的写法一致。 */
export function builtinSize(item: BuiltinScripture): string {
  return `${item.chapterTitles.length} ${item.segmentUnit}`;
}

/** 读屏把一行读作“妙法莲华经，7 卷”。 */
export function builtinRowLabel(item: BuiltinScripture): string {
  return `${item.title}，${builtinSize(item)}`;
}

export function builtinFilledHint(item: BuiltinScripture): string {
  return `已填入${item.title} ${builtinSize(item)}，可再修改`;
}

export function pastedTitles(text: string): string[] {
  return text.split(/\r?\n/).map((line: string): string => line.trim()).filter((line: string): boolean => line !== '');
}

/** 被引用的经典粘贴时须保持原段数，避免变更已锁定的结构。 */
export function pasteMismatch(count: number): string {
  return `粘贴的行数须等于 ${count}`;
}

function failed(field: ScriptureField, message: string): ScriptureFormResult {
  const result: ScriptureFormResult = { spec: null, error: { field: field, message: message } };
  return result;
}

export function buildScriptureSpec(title: string, unit: string, countText: string, titles: string[]): ScriptureFormResult {
  let spec: ScriptureSpec | null = null;
  let violation: RuleViolation | null = null;
  try {
    spec = validateScriptureSpec({ title: title, segmentUnit: unit, chapterTitles: titles });
  } catch (error) {
    if (!(error instanceof RuleViolation)) throw error;
    violation = error;
  }
  if (violation?.code === 'EMPTY_TITLE') return failed('title', '请填写名称');
  if (violation?.code === 'EMPTY_UNIT') return failed('unit', '请填写分段单位');
  const trimmed = countText.trim();
  if (trimmed === '') return failed('count', '请填写段数');
  const count = Number(trimmed);
  // 表单只核对文本与草稿是否一致；段数范围由 validateScriptureSpec 判定。
  if (!/^\d+$/.test(trimmed) || count !== titles.length || violation?.code === 'INVALID_CHAPTER_COUNT') {
    return failed('count', `段数须是 1 到 ${grouped(MAX_CHAPTERS)} 之间的整数`);
  }
  if (violation?.code === 'EMPTY_CHAPTER_TITLE') {
    const blank = titles.findIndex((chapter: string): boolean => chapter.trim() === '');
    return failed('chapters', `第${blank + 1}段的名称不能为空`);
  }
  if (violation !== null) throw violation;
  const result: ScriptureFormResult = { spec: spec, error: null };
  return result;
}

export function lockHint(locked: boolean): string | null {
  return locked ? '已有日课或记录引用：分段单位与段数已锁定，只能改名称' : null;
}

export function scriptureDeleteTitle(title: string): string {
  return `删除「${title}」？`;
}

export function scriptureDeleteConfirm(freeDays: number): string {
  if (freeDays === 0) return '尚无日课或记录引用，删除后无法恢复';
  return `${grouped(freeDays)} 天的自由选品记录将一并删除，无法恢复`;
}

/** 删除行说明直接写这次删除带走什么，与日课的删除行一致。 */
export function scriptureDeleteNote(freeDays: number): string {
  return freeDays === 0 ? '没有日课或记录引用' : `连同 ${grouped(freeDays)} 天的自由选品记录一起删除`;
}

/** 自填单位清空的片刻，序号与说明按“段”显示，不出现“第1”“各名称”。 */
export function shownUnit(unit: string): string {
  return unit.trim() === '' ? '段' : unit.trim();
}

/** 被日课引用时不能删除，说明是哪几项；没有日课引用时为 null。“已归档”按 isArchivedBy。 */
export function scriptureDeleteBlocked(tasks: TaskUse[], today: LocalDate): string | null {
  if (tasks.length === 0) return null;
  const archived = (use: TaskUse): boolean => isArchivedBy(use.window, today);
  const names = tasks.map((use: TaskUse): string => `「${use.name}」${archived(use) ? '（已归档）' : ''}`).join('、');
  const which = tasks.length === 1 ? '那项' : '这些';
  const verb = tasks.every(archived) ? '删除' : '归档并删除';
  return `被${names}引用，${verb}${which}日课后才能删除这部经典`;
}
