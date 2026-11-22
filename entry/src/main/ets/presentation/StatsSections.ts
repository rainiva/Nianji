/** 统计页的只读显示模型：文字、目标图形与各经次数表的归属；不保存派生值。 */
import type { ChapterSources, FixedChapterStats, ScriptureStats, SequenceStats, StatsView, TaskStats } from '../application/StatsService';
import { sequentialCircles, ROW_GOAL_LIMIT, type SequenceCircles } from '../domain/CountCircles';
import { everReached, heapSize, pagodaFill, yearLayers, type YearAmount, type YearLayer } from '../domain/Pagoda';
import { amount, chapterLabel, grouped, monthDay } from './Format';
import type { TextPart } from './TodayView';

/** 长期目标的进度写法：SHARE 为“已完成 x%”，COUNT（目标不超过 30）为“已完成 N / M 单位”，NONE 为没设目标。 */
export type GoalProgress = 'SHARE' | 'COUNT' | 'NONE';

export interface GoalPart {
  progress: GoalProgress;
  reached: boolean;
  facts: string[];
  periodText: string; // 详情页“本年 … · 本月 …”；列表不显示
  accessibility: string;
}

/**
 * 统计页莲座塔（产品规划“莲座塔”）：设了长期目标的画塔，没设的画沙堆。只表示大概，准确数字另写在文字里。
 * fill、startFill 为 0 到 1：塔为填沙高度，沙堆为大小；startFill 是年初时的样子，进页动画从它涨到 fill。
 * gold 为圆满过（定格为金色）；startGold 为年初时已经圆满，动画不再转金。layers 只给塔，自下而上按年。
 */
export type PagodaKind = 'PAGODA' | 'HEAP';

export interface ExplanationItem {
  term: string;
  text: string;
}

export interface PagodaFigure {
  kind: PagodaKind;
  fill: number;
  startFill: number;
  gold: boolean;
  startGold: boolean;
  layers: YearLayer[];
}

export interface CompletionLine {
  book: string;
  date: string;
}

export interface SequencePart {
  detailHeading: string;
  detailProgressText: string;
  listProgressText: string;
  split: string;
  goalText: string;
  reached: boolean;
  firstOrdinal: number;
  circles: number;
  filled: number;
  windowText: string;
  accessibility: string;
  completions: CompletionLine[]; // 详情页完整展示，从新到旧。
}

export interface ChapterRow {
  ordinal: string;
  title: string;
  sequential: number;
  fixed: number;
  free: number;
  total: number;
  sourceSegments: string[]; // 大字号下“一条一块”的分段文字，分隔点留在前段末尾
}

/** 各品次数表 ForEach 键：包含序号、品名与四列数字，避免默认品名重复键及次数变化不重画。 */
export function chapterRowKey(row: ChapterRow, index: number): string {
  return `${index}|${row.ordinal}|${row.title}|${row.sequential}|${row.fixed}|${row.free}|${row.total}`;
}

export interface ChapterTable {
  scriptureId: string;
  title: string;
  unit: string;
  note: string;
  rows: ChapterRow[];
}

export interface TaskSection {
  scriptureId: string | null;
  longGoalText: string;
  fixedChapter: FixedChapterStats | null;
  taskId: string;
  name: string;
  headNote: string;
  value: string;
  unit: string;
  reachedText: string;
  newGoalAction: boolean;
  goal: GoalPart | null;
  sequence: SequencePart | null;
  chapters: ChapterTable | null;
  pagoda: PagodaFigure;
  heapNote: string | null;   // 详情页沙堆下面一行小字；塔为 null
}

export interface ArchivedLine {
  taskId: string;
  name: string;
  value: string;
  note: string;
}

export interface StatsPageModel {
  empty: boolean;
  daysText: TextPart[];
  daysSegments: TextPart[][];
  explanation: ExplanationItem[];
  explanationNote: string;
  sections: TaskSection[];
  tables: ChapterTable[];
  archived: ArchivedLine[];
}

const REACHED_TEXT: string = '已达长期目标，继续累计';
// ⓘ 气泡分条：名称加一句解释，末尾一句提醒（2026-11-22 用户选定精简版，原为四段连排太密）。
const EXPLANATION: ExplanationItem[] = [
  { term: '记录天', text: '记了任一项日课或自由选品的一天。' },
  { term: '达标天', text: '设了目标的日课全部达标的一天。不计连续天数。' },
  { term: '塔', text: '设了长期目标的日课。按完成比例填沙，填满转金。' },
  { term: '沙堆', text: '没设长期目标的日课。按记过的天数长高，三年到顶，各项不比大小。' },
];
const EXPLANATION_NOTE: string = '图只表示大概，准确数字看文字。';
const HEAP_NOTE: string = '沙堆按记过的天数长，与每天记多少无关。设了长期目标后改画塔。';
const CHAPTER_NOTE: string = '三种来源分开统计，仅作参考，不能折算成完整部数；不含使用前的部数。';

/** 完成比例的文字：取整到百分之一，往下取；不足 1% 但已有进展的写“已完成不到 1%”。 */
function doneShareText(total: number, goal: number): string {
  const percent: number = total * 100 / goal;
  if (percent > 0 && percent < 1) return '已完成不到 1%';
  return `已完成 ${Math.floor(Math.min(percent, 100))}%`;
}

/** 长期目标的进度文字：不超过 30 写“已完成 N / M 单位”，否则写百分比。 */
function goalProgressText(task: TaskStats, goal: number): string {
  return goal <= ROW_GOAL_LIMIT
    ? `已完成 ${grouped(task.total)} / ${amount(goal, task.unit)}`
    : doneShareText(task.total, goal);
}

function sumOf(years: YearAmount[]): number {
  return years.reduce((sum: number, item: YearAmount): number => sum + item.amount, 0);
}

function amountIn(years: YearAmount[], year: number): number {
  const found: YearAmount | undefined = years.find((item: YearAmount): boolean => item.year === year);
  return found === undefined ? 0 : found.amount;
}

/**
 * 塔按“量 ÷ 塔满时的量”算：数量日课用累计与长期目标；顺序通读按段数，目标部数 × 每部段数。
 * 圆满过的塔定格为满，各年层按总量铺满整座塔；年初已圆满（年初累计已达到当前目标，或旧目标早已达到）时动画不再转金。
 */
function pagodaFigure(task: TaskStats, year: number): PagodaFigure {
  const goal: number | null = task.longGoal;
  if (goal === null) {
    const heap: PagodaFigure = {
      kind: 'HEAP', fill: heapSize(task.recordedDays), startFill: heapSize(task.recordedDays - task.recordedDaysThisYear),
      gold: false, startGold: false, layers: [],
    };
    return heap;
  }
  const segments: number = task.sequence === null ? 1 : task.sequence.chapterCount;
  const full: number = goal * segments;
  const current: number = task.startAmount + sumOf(task.yearAmounts);
  const atYearStart: number = current - amountIn(task.yearAmounts, year);
  const replacedReached: boolean = everReached(null, task.total, task.replacedGoals);
  const gold: boolean = everReached(goal, task.total, task.replacedGoals);
  const startGold: boolean = gold && (replacedReached || atYearStart >= full);
  const scale: number = gold ? Math.max(current, 1) : full;
  const figure: PagodaFigure = {
    kind: 'PAGODA', fill: gold ? 1 : pagodaFill(current, full), startFill: startGold ? 1 : pagodaFill(atYearStart, full),
    gold: gold, startGold: startGold, layers: yearLayers(task.startAmount, task.yearAmounts, scale),
  };
  return figure;
}

function goalPart(task: TaskStats, year: number): GoalPart {
  const facts: string[] = [];
  let progress: GoalProgress = 'NONE';
  let reached: boolean = false;
  let accessibility: string = '';
  if (task.longGoal !== null) {
    reached = task.total >= task.longGoal;
    progress = task.longGoal <= ROW_GOAL_LIMIT ? 'COUNT' : 'SHARE';
    const progressText: string = goalProgressText(task, task.longGoal);
    facts.push(progressText);
    accessibility = `${progressText}，累计 ${amount(task.total, task.unit)}，长期目标 ${amount(task.longGoal, task.unit)}`;
  }
  if (task.baseline > 0) facts.push(`含使用前 ${amount(task.baseline, task.unit)}`);
  const goal: GoalPart = {
    progress: progress, reached: reached, facts: facts,
    periodText: `本年 ${amount(amountIn(task.yearAmounts, year), task.unit)} · 本月 ${amount(task.monthAmount, task.unit)}`,
    accessibility: accessibility,
  };
  return goal;
}

function sequencePart(task: TaskStats, sequence: SequenceStats): SequencePart {
  const counts: SequenceCircles = sequentialCircles(sequence.chapterCount, sequence.progressChapters);
  const split: string = task.baseline > 0
    ? `使用前 ${amount(task.baseline, '部')} + 本应用 ${amount(sequence.newBooks, '部')}`
    : `本应用 ${amount(sequence.newBooks, '部')}`;
  const round: string = `第 ${grouped(task.total + 1)} 部读到 ${sequence.progressChapters} / ${sequence.chapterCount} ${task.unit}`;
  const next: string = `下次${chapterLabel(sequence.nextChapter, sequence.nextChapterTitle, task.unit)}`;
  // 服务已按部序排列，倒序生成显示行；不更改原记录，部序继续沿用含使用前的编号。
  const completions: CompletionLine[] = [];
  for (let index: number = sequence.completions.length - 1; index >= 0; index--) {
    const line: CompletionLine = {
      book: `第 ${grouped(sequence.completions[index].book)} 部`, date: `${monthDay(sequence.completions[index].date)} 完成`,
    };
    completions.push(line);
  }
  const part: SequencePart = {
    detailHeading: `第 ${grouped(task.total + 1)} 部 · 本轮进度`,
    detailProgressText: `${grouped(sequence.progressChapters)} / ${grouped(sequence.chapterCount)} ${task.unit} · ${next}`,
    listProgressText: `第 ${grouped(task.total + 1)} 部 · ${grouped(sequence.progressChapters)} / ${grouped(sequence.chapterCount)} ${task.unit}`,
    split: split,
    goalText: task.longGoal === null ? '' : `已完成 ${grouped(task.total)} / ${amount(task.longGoal, '部')}`,
    reached: task.longGoal !== null && task.total >= task.longGoal,
    firstOrdinal: counts.firstOrdinal, circles: counts.circles, filled: counts.filled,
    windowText: counts.circles < sequence.chapterCount
      ? `这一段：第${counts.firstOrdinal}～${counts.firstOrdinal + counts.circles - 1}${task.unit}` : '',
    accessibility: `${round}，${next}`,
    completions: completions,
  };
  return part;
}

function taskSection(task: TaskStats, year: number): TaskSection {
  let goal: GoalPart | null = null;
  let sequence: SequencePart | null = null;
  let headNote: string = '';
  let reached: boolean = false;
  let unit: string = task.unit;
  if (task.kind === 'SEQUENTIAL') {
    const stats: SequenceStats = task.sequence as SequenceStats;
    sequence = sequencePart(task, stats);
    reached = sequence.reached;
    unit = '部';
    headNote = `顺序通读 · ${stats.chapterCount} ${task.unit}`;
    if (task.longGoal !== null) headNote += ` · 长期目标 ${amount(task.longGoal, unit)}`;
  } else {
    goal = goalPart(task, year);
    reached = goal.reached;
    if (task.longGoal !== null) headNote = `长期目标 ${amount(task.longGoal, unit)}`;
  }
  const pagoda: PagodaFigure = pagodaFigure(task, year);
  const section: TaskSection = {
    scriptureId: task.scriptureId,
    longGoalText: task.longGoal === null ? '' : amount(task.longGoal, unit), fixedChapter: task.fixedChapter ?? null,
    taskId: task.taskId, name: task.name, headNote: headNote, value: grouped(task.total), unit: unit,
    reachedText: reached ? REACHED_TEXT : '', newGoalAction: reached, goal: goal, sequence: sequence, chapters: null,
    pagoda: pagoda, heapNote: pagoda.kind === 'HEAP' ? HEAP_NOTE : null,
  };
  return section;
}

function chapterTable(scripture: ScriptureStats): ChapterTable {
  const rows: ChapterRow[] = scripture.chapters.map((chapter: ChapterSources): ChapterRow => {
    const row: ChapterRow = {
      // 默认段名本身就是“第N品”时不再叠一行同样的序号。
      ordinal: chapter.title === `第${chapter.ordinal}${scripture.segmentUnit}` ? '' : `第${chapter.ordinal}${scripture.segmentUnit}`,
      title: chapter.title,
      sequential: chapter.sequential, fixed: chapter.fixed, free: chapter.free, total: chapter.total,
      sourceSegments: [
        `顺序 ${grouped(chapter.sequential)} ·`,
        `固定 ${grouped(chapter.fixed)} ·`,
        `自由 ${grouped(chapter.free)} ·`,
        `合计 ${grouped(chapter.total)}`,
      ],
    };
    return row;
  });
  const table: ChapterTable = {
    scriptureId: scripture.scriptureId, title: `${scripture.title}各${scripture.segmentUnit}次数`,
    unit: scripture.segmentUnit, note: CHAPTER_NOTE, rows: rows,
  };
  return table;
}

function archivedLine(task: TaskStats): ArchivedLine {
  const unit: string = task.kind === 'SEQUENTIAL' ? '部' : task.unit;
  const goal: string = task.longGoal === null ? '未设长期目标' : `长期目标 ${amount(task.longGoal, unit)}`;
  // archived 为真时，服务保证归档日非空；未来归档日仍属于正常日课节。
  const line: ArchivedLine = {
    taskId: task.taskId, name: task.name, value: amount(task.total, unit),
    note: `${monthDay(task.archivedFrom as string)}起归档 · ${goal}`,
  };
  return line;
}

/** 顺序与经典列表均沿用服务顺序；每部经的表只归第一项未归档顺序通读所有。 */
export function statsPage(view: StatsView): StatsPageModel {
  const sections: TaskSection[] = [];
  const tables: ChapterTable[] = [];
  const archived: ArchivedLine[] = [];
  const owners: Map<string, TaskSection> = new Map<string, TaskSection>();
  for (const task of view.tasks) {
    if (task.archived) {
      archived.push(archivedLine(task));
    } else {
      const section: TaskSection = taskSection(task, view.year);
      sections.push(section);
      if (task.kind === 'SEQUENTIAL' && task.scriptureId !== null && !owners.has(task.scriptureId)) {
        owners.set(task.scriptureId, section);
      }
    }
  }
  for (const scripture of view.scriptures) {
    const table: ChapterTable = chapterTable(scripture);
    const owner: TaskSection | undefined = owners.get(scripture.scriptureId);
    if (owner === undefined) tables.push(table);
    else owner.chapters = table;
  }
  const daysSegments: TextPart[][] = [
    [{ text: '记录 ', strong: false }, { text: grouped(view.recordedDays), strong: true }, { text: ' 天 ·', strong: false }],
    [{ text: '达标 ', strong: false }, { text: grouped(view.reachedDays), strong: true }, { text: ' 天', strong: false }],
  ];
  // 连续文本与换行分段来自同一投影，保留默认字号的行内样式与整句读屏。
  const daysText: TextPart[] = daysSegments[0].concat([{ text: ' ', strong: false }], daysSegments[1]);
  const page: StatsPageModel = {
    empty: view.tasks.length === 0 && view.scriptures.length === 0,
    daysText: daysText,
    daysSegments: daysSegments,
    explanation: EXPLANATION, explanationNote: EXPLANATION_NOTE, sections: sections, tables: tables, archived: archived,
  };
  return page;
}
