/** 自由选品面板：经典快捷项排序、品目选择与次数、合计、保存或删除按钮、预填；当天的自由选品小结。 */
import type { FreeDayLine, FreeItemLine } from '../application/DayQueryService';
import type { FreeDayView, FreeItemInput } from '../application/FreeChapterService';
import type { LocalDate } from '../domain/LocalDate';
import type { SaveAction } from './RecordPanel';
import { chapterLabel, grouped, monthDay } from './Format';

export const FREE_EMPTY_LIBRARY: string = '还没有经典。先新建一部，再回来选品目。';

/** 自由选品抬头只给精确日期坐标（底部按钮已写明“今日”或具体日期），避免与按钮重复及凌晨日界前歧义。 */
export function freeDateSegments(date: LocalDate): string[] {
  return [monthDay(date)];
}

export function freeCaptionSegments(totalText: string): string[] {
  return [`${totalText} ·`, '不计入顺序通读'];
}

/** 仅在自由面板自动补读成功后显示；其他记录面板仍使用各自的恢复方式。 */
export const FREE_STALE_RECORD: string = '这一天的自由选品刚在别处改过，已重新读取，请核对后再保存';
export const FREE_FUTURE_MISSING: string = '这一天的已有记录已不存在，未来日期只能修改已有记录';

export interface ScriptureChoice {
  id: string;
  title: string;
}

export interface ChapterChoice {
  id: string;
  ordinal: number;
  title: string;
}

const LONG_CHAPTER_TITLE_LENGTH: number = 10;

/** 自由选品品目区自适应形态：无自定义品名用 5 列数字格；有品名用 2 列润玉牌；超长卷名或大字号用 1 列宽牌。 */
export type FreePickerLayout = 'COMPACT_GRID' | 'TWO_COLUMN_CARDS' | 'ONE_COLUMN_CARDS';

export const FREE_CARD_HEIGHT: number = 58;
export const FREE_CARD_GAP: number = 8;
export const FREE_CARD_PITCH: number = FREE_CARD_HEIGHT + FREE_CARD_GAP;
export const FREE_CARD_GRID_MAX_HEIGHT: number = 216;

/** 整部经只要存在超长段名（如按卷列举多品），已选列表统一采用「上行第N卷 + 下行12vp轻注」两层排版，保持同表节奏一致。 */
export function isLongChapterLibrary(chapters: ChapterChoice[]): boolean {
  return chapters.some((chapter: ChapterChoice): boolean => chapter.title.trim().length > LONG_CHAPTER_TITLE_LENGTH);
}

/** 只要至少有一品填写了不同于默认“第N品”的名称，即视为有自定义品名。 */
export function hasCustomChapterTitles(chapters: ChapterChoice[], unit: string): boolean {
  return chapters.some((chapter: ChapterChoice): boolean => {
    const title = chapter.title.trim();
    return title !== '' && title !== chapterHeadLabel(chapter.ordinal, unit);
  });
}

export function freePickerLayout(chapters: ChapterChoice[], unit: string, stacked: boolean): FreePickerLayout {
  if (!hasCustomChapterTitles(chapters, unit)) return 'COMPACT_GRID';
  if (stacked || isLongChapterLibrary(chapters)) return 'ONE_COLUMN_CARDS';
  return 'TWO_COLUMN_CARDS';
}

export function freePickerColumns(layout: FreePickerLayout): number {
  if (layout === 'COMPACT_GRID') return 5;
  return layout === 'TWO_COLUMN_CARDS' ? 2 : 1;
}

/** 品目牌下行品名：未自定义或与默认“第N品”相同时返回空串，避免上下两行重复。 */
export function freeCardSubtitle(chapter: ChapterChoice, unit: string): string {
  const title = chapter.title.trim();
  if (title === '' || title === chapterHeadLabel(chapter.ordinal, unit)) return '';
  return title;
}

/** 自由选品常规字号按库中最多段数锁定 5 列网格行数（1～3行），避免在长经与短卷间切换时面板高度上下跳动。 */
export function chapterRowCount(maxChapters: number): number {
  return Math.min(3, Math.max(1, Math.ceil(maxChapters / 5)));
}

/** 两列/一列品目牌可视高度：≤ 3 行按实际行数收紧，> 3 行封顶 216vp 微露第 4 行顶部暗示可滚。 */
export function freeCardGridHeight(chapterCount: number, layout: FreePickerLayout): number {
  const columns = freePickerColumns(layout);
  const rows = Math.max(1, Math.ceil(Math.max(1, chapterCount) / columns));
  if (rows <= 3) return rows * FREE_CARD_PITCH - FREE_CARD_GAP;
  return FREE_CARD_GRID_MAX_HEIGHT;
}

export function chapterHeadLabel(ordinal: number, unit: string): string {
  return `第${ordinal}${unit}`;
}

/** 当天已有自由选品的经在最前，其次按最近使用，其余保持原顺序（创建先后）。 */
export function orderScriptures(all: ScriptureChoice[], recentIds: string[], dayIds: string[]): ScriptureChoice[] {
  const rank = (id: string): number => {
    const day = dayIds.indexOf(id);
    if (day >= 0) return day;
    const recent = recentIds.indexOf(id);
    if (recent >= 0) return dayIds.length + recent;
    return dayIds.length + recentIds.length + all.findIndex((s: ScriptureChoice): boolean => s.id === id);
  };
  return all.slice().sort((a: ScriptureChoice, b: ScriptureChoice): number => rank(a.id) - rank(b.id));
}

export function toggleChapter(counts: Map<string, number>, chapterId: string): Map<string, number> {
  const next = new Map<string, number>(counts);
  if (next.has(chapterId)) next.delete(chapterId);
  else next.set(chapterId, 1);
  return next;
}

export function stepCount(counts: Map<string, number>, chapterId: string, delta: number): Map<string, number> {
  const next = new Map<string, number>(counts);
  const current = next.get(chapterId);
  if (current !== undefined) next.set(chapterId, Math.max(1, current + delta));
  return next;
}

export function freeItems(chapters: ChapterChoice[], counts: Map<string, number>): FreeItemInput[] {
  const items: FreeItemInput[] = [];
  chapters.forEach((chapter: ChapterChoice): void => {
    const count = counts.get(chapter.id);
    if (count !== undefined) {
      const item: FreeItemInput = { chapterId: chapter.id, repeatCount: count };
      items.push(item);
    }
  });
  return items;
}

export function freeTotalText(counts: Map<string, number>): string {
  let total = 0;
  counts.forEach((count: number): void => { total += count; });
  return `共 ${total} 品次`;
}

export function prefillCounts(day: FreeDayView | null): Map<string, number> {
  const counts = new Map<string, number>();
  if (day !== null) day.items.forEach((item: FreeItemInput): void => { counts.set(item.chapterId, item.repeatCount); });
  return counts;
}

function dayName(date: LocalDate, today: LocalDate): string {
  return date === today ? '今日' : monthDay(date);
}

export function freeSaveAction(date: LocalDate, today: LocalDate, selected: number, hasRecord: boolean): SaveAction {
  if (date > today && !hasRecord) return { label: '只能修改已有记录', enabled: false, danger: false };
  const day = dayName(date, today);
  if (selected > 0) return { label: `保存${day}自由选品`, enabled: true, danger: false };
  return { label: '选择品目后保存', enabled: false, danger: false };
}

export interface FreeSummaryRows {
  scriptureTitle: string;
  countText: string;
  title: string;
  detail: string;
}

const FREE_DETAIL_TITLE_MAX: number = 2;

function freeItemText(item: FreeItemLine, unit: string, showTitle: boolean): string {
  const title = item.title.trim();
  const label = showTitle && title !== '' ? chapterLabel(item.ordinal, title, unit) : chapterHeadLabel(item.ordinal, unit);
  return `${label} ×${item.repeatCount}`;
}

/** 两行展示与整句读屏共用同一份内容：1～2 品带品名，3 品及以上收简为品序；卡片首行左经名右品次，读屏仍拼整句。 */
export function freeSummaryRows(line: FreeDayLine): FreeSummaryRows {
  const showTitle = line.items.length <= FREE_DETAIL_TITLE_MAX;
  const items = line.items.map((item: FreeItemLine): string => freeItemText(item, line.segmentUnit, showTitle));
  const countText = `${line.instances} 品次`;
  return {
    scriptureTitle: line.title,
    countText: countText,
    title: `${line.title} · ${countText}`,
    detail: items.join(' · '),
  };
}

export function freeSummaryLine(line: FreeDayLine): string {
  const rows = freeSummaryRows(line);
  return rows.detail === '' ? rows.title : `${rows.title} · ${rows.detail}`;
}

export function freeDeleteTitle(date: LocalDate, today: LocalDate, instances: number): string {
  return `删除${dayName(date, today)} ${grouped(instances)} 品次记录？`;
}

export function freeDeleteNote(instances: number): string {
  return `统计将减少 ${grouped(instances)} 品次`;
}

export function freeDeleteWarning(date: LocalDate, today: LocalDate): string {
  return `删除${date === today ? '今日' : monthDay(date)}的自由选品？`;
}
