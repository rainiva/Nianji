/** 经典表单：段名随段数与单位生成、粘贴品名、校验并转成 ScriptureSpec；结构规则仍由 ScriptureService 判定。 */
import { defaultChapterTitles, type ScriptureSpec } from '../domain/Scripture';
import { MAX_CHAPTERS } from '../domain/Sequential';
import { grouped } from './Format';

export const SEGMENT_UNITS: string[] = ['品', '卷', '分', '章'];

export interface ChapterDraft {
  titles: string[];
  edited: boolean[]; // 用户改过的段名，换段数或单位时保留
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
  const generated = count > 0 && count <= MAX_CHAPTERS ? defaultChapterTitles(count, unit) : [];
  const next: ChapterDraft = { titles: [], edited: [] };
  generated.forEach((title: string, index: number): void => {
    const keep = index < draft.titles.length && draft.edited[index];
    next.titles.push(keep ? draft.titles[index] : title);
    next.edited.push(keep);
  });
  return next;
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
  if (title.trim() === '') return failed('title', '请填写名称');
  if (unit.trim() === '') return failed('unit', '请填写分段单位');
  const trimmed = countText.trim();
  if (trimmed === '') return failed('count', '请填写段数');
  const count = Number(trimmed);
  if (!/^\d+$/.test(trimmed) || count < 1 || count > MAX_CHAPTERS) {
    return failed('count', `段数须是 1 到 ${grouped(MAX_CHAPTERS)} 之间的整数`);
  }
  const blank = titles.findIndex((chapter: string): boolean => chapter.trim() === '');
  if (blank >= 0) return failed('chapters', `第${blank + 1}段的名称不能为空`);
  const spec: ScriptureSpec = { title: title.trim(), segmentUnit: unit.trim(), chapterTitles: titles.map((t: string): string => t.trim()) };
  const result: ScriptureFormResult = { spec: spec, error: null };
  return result;
}

export function lockHint(locked: boolean): string | null {
  return locked ? '已有记录引用：段数与顺序已锁定，只能改名称' : null;
}
