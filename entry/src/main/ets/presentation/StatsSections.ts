/** 统计页的只读显示模型：文字、莲花开合与各经次数表的归属；不保存派生值。 */
import type { ChapterSources, FixedChapterStats, ScriptureStats, SequenceStats, StatsView, TaskStats } from '../application/StatsService';
import { sequentialCircles, ROW_GOAL_LIMIT, type SequenceCircles } from '../domain/CountCircles';
import {
  archivedPondCount, everReached, goalProgress, lotusGrowthForDays, lotusGrowthForGoal, sequenceGoalProgress,
  type LotusGrowth, type LotusStage, type YearAmount
} from '../domain/LotusPond';
import { amount, chapterLabel, grouped, monthDay } from './Format';
import { CHROME_MAX_FONT_SCALE, stackedAt } from './TextScale';
import type { TextPart } from './TodayView';

/** 长期目标的进度写法：SHARE 为“已完成 x%”，COUNT（目标不超过 30）为“已完成 N / M 单位”，NONE 为没设目标。 */
export type GoalProgress = 'SHARE' | 'COUNT' | 'NONE';

/** 数量详情页“年度累计”条列项（年份倒序，从新到旧）。 */
export interface YearRow {
  year: number;
  label: string;
  value: string;
}

export interface GoalPart {
  progress: GoalProgress;
  reached: boolean;
  facts: string[];
  heroSubText: string;        // 顶部中轴第 2 行极简副注（严格 1 行：目标进度 / 已达成 / 含使用前 / 尚未记录）
  baselineFooterText: string; // 既有长期目标又有使用前基数时，放在年度累计底部的轻口径注脚
  periodText: string;         // 兼容读屏与摘要：“本年 … · 本月 …”
  thisYearValue: string;      // 润玉卡左列值
  thisMonthValue: string;     // 润玉卡右列值
  recordedDaysText: string;   // 年度累计标题行右侧“已记录 N 天”或“尚未记录”
  yearRows: YearRow[];        // 详情页“年度累计”简洁条列（从新到旧）
  accessibility: string;
}

/**
 * 统计页单朵莲花的状态模型（产品规划“莲池与莲花”）：
 * 全部活跃与归档日课统一一课一莲，按 1～6 档开合显示，图只表示大概，准确数字一律看文字。
 */
export interface LotusFigure {
  stage: LotusStage;
  subProgress: number;
  totalGrowth: number;
  gold: boolean;
  hasGoal: boolean;
}

export interface ExplanationItem {
  term: string;
  text: string;
}

export interface CompletionLine {
  book: string;
  date: string;
}

export interface SequencePart {
  detailHeading: string;
  detailProgressText: string;
  roundCountText: string; // 润玉卡右上角“5 / 13 品”
  roundRatio: number;     // 0..1 极细墨青经卷推进线比例
  nextText: string;       // 推进线下方“续读 第6品 如来赞叹品”
  listProgressText: string;
  compactProgressText: string; // 与长期目标同行展示的紧凑进度：“第 3 部 3 / 13”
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
  sectionHeading: string; // 详情页内简洁四字小节标题，如“各品次数”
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
  recordedDays: number;
  reachedText: string;
  newGoalAction: boolean;
  goal: GoalPart | null;
  sequence: SequencePart | null;
  chapters: ChapterTable | null;
  lotus: LotusFigure;
}

export interface ArchivedLine {
  taskId: string;
  name: string;
  value: string;
  note: string;
  stage: LotusStage;
  gold: boolean;
}

/** 主页莲池与整屏「莲池画卷」共用的单朵活跃莲花卡片项。 */
export interface PondLotusItem {
  taskId: string;
  name: string;
  value: string;
  note: string;
  noteGold: boolean;
  noteGoldTag: string; // 曾达旧长期目标且当前已换更高目标时为“曾圆满”，与顶栏“已圆满 N 项”平账
  stage: LotusStage;
  subProgress: number;
  totalGrowth: number;
  gold: boolean;
}

export interface StatsPageModel {
  empty: boolean;
  daysText: TextPart[];
  daysSegments: TextPart[][];
  goldCount: number;
  goldSummaryText: string;
  pondSummaryText: string;
  explanation: ExplanationItem[];
  explanationNote: string;
  sections: TaskSection[];
  pondLotuses: PondLotusItem[];
  archivedStages: LotusStage[];
  tables: ChapterTable[];
  archived: ArchivedLine[];
}

const REACHED_TEXT: string = '已达长期目标，继续累计';
const EXPLANATION: ExplanationItem[] = [
  { term: '记录天', text: '记了任一项日课或自由选品的一天。' },
  { term: '全达标天', text: '设了目标的日课全部达标的一天。不计连续天数。' },
  { term: '有长期目标的莲花', text: '按累计进度分六档开合，达标后玉瓣染淡金并定格。' },
  { term: '没设长期目标的莲花', text: '按记过的天数由花苞渐开至盛放，不转淡金。' },
];
const EXPLANATION_NOTE: string = '图只表示大概，准确数字看文字。';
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

function amountIn(years: YearAmount[], year: number): number {
  const found: YearAmount | undefined = years.find((item: YearAmount): boolean => item.year === year);
  return found === undefined ? 0 : found.amount;
}

/** 统一一课一莲：有长期目标按比例分 6 档、曾圆满定格染淡金；无长期目标且未曾圆满按记录天数分前 5 档、永不转金。 */
export function lotusFigureOf(task: TaskStats): LotusFigure {
  const goal: number | null = task.longGoal;
  const reached: boolean = everReached(goal, task.total, task.replacedGoals);
  if (reached) {
    return { stage: 6, subProgress: 1, totalGrowth: 1, gold: true, hasGoal: goal !== null };
  }
  if (goal !== null) {
    const progress: number = task.sequence !== null
      ? sequenceGoalProgress(task.total, task.sequence.progressChapters, task.sequence.chapterCount, goal)
      : goalProgress(task.total, goal);
    const growth: LotusGrowth = lotusGrowthForGoal(progress, false);
    return { stage: growth.stage, subProgress: growth.subProgress, totalGrowth: growth.totalGrowth, gold: false, hasGoal: true };
  }
  const growth: LotusGrowth = lotusGrowthForDays(task.recordedDays);
  return { stage: growth.stage, subProgress: growth.subProgress, totalGrowth: growth.totalGrowth, gold: false, hasGoal: false };
}

function goalShortShare(total: number, goal: number): string {
  const percent: number = total * 100 / goal;
  if (percent > 0 && percent < 1) return '不到 1%';
  return `${Math.floor(Math.min(percent, 100))}%`;
}

function goalPart(task: TaskStats, year: number): GoalPart {
  const facts: string[] = [];
  let progress: GoalProgress = 'NONE';
  let reached: boolean = false;
  let accessibility: string = '';
  let heroSubText: string = '';
  let baselineFooterText: string = '';
  if (task.longGoal !== null) {
    reached = task.total >= task.longGoal;
    progress = task.longGoal <= ROW_GOAL_LIMIT ? 'COUNT' : 'SHARE';
    const progressText: string = goalProgressText(task, task.longGoal);
    facts.push(progressText);
    accessibility = `${progressText}，累计 ${amount(task.total, task.unit)}，长期目标 ${amount(task.longGoal, task.unit)}`;
    if (reached) {
      heroSubText = `目标 ${amount(task.longGoal, task.unit)} · 已达成`;
    } else if (task.longGoal <= ROW_GOAL_LIMIT) {
      heroSubText = `目标 ${amount(task.longGoal, task.unit)} · ${grouped(task.total)} / ${grouped(task.longGoal)}`;
    } else {
      heroSubText = `目标 ${amount(task.longGoal, task.unit)} · ${goalShortShare(task.total, task.longGoal)}`;
    }
    if (task.baseline > 0) {
      baselineFooterText = `总累计含使用前 ${amount(task.baseline, task.unit)}`;
    }
  } else if (task.baseline > 0) {
    heroSubText = `含使用前 ${amount(task.baseline, task.unit)}`;
  } else if (task.recordedDays === 0) {
    heroSubText = '尚未记录';
  }
  if (task.baseline > 0) facts.push(`含使用前 ${amount(task.baseline, task.unit)}`);
  const thisYear: number = amountIn(task.yearAmounts, year);
  const yearRows: YearRow[] = [];
  for (let i: number = task.yearAmounts.length - 1; i >= 0; i--) {
    const item: YearAmount = task.yearAmounts[i];
    if (item.amount > 0) {
      yearRows.push({ year: item.year, label: `${item.year} 年`, value: amount(item.amount, task.unit) });
    }
  }
  const goal: GoalPart = {
    progress: progress,
    reached: reached,
    facts: facts,
    heroSubText: heroSubText,
    baselineFooterText: baselineFooterText,
    periodText: `本年 ${amount(thisYear, task.unit)} · 本月 ${amount(task.monthAmount, task.unit)}`,
    thisYearValue: amount(thisYear, task.unit),
    thisMonthValue: amount(task.monthAmount, task.unit),
    recordedDaysText: task.recordedDays > 0 ? `已记录 ${grouped(task.recordedDays)} 天` : '尚未记录',
    yearRows: yearRows,
    accessibility: accessibility,
  };
  return goal;
}

function sequencePart(task: TaskStats, sequence: SequenceStats): SequencePart {
  const counts: SequenceCircles = sequentialCircles(sequence.chapterCount, sequence.progressChapters);
  const split: string = task.baseline > 0
    ? `使用前 ${amount(task.baseline, '部')} + 本应用 ${amount(sequence.newBooks, '部')}`
    : `本应用 ${amount(sequence.newBooks, '部')}`;
  const roundCountText: string = `${grouped(sequence.progressChapters)} / ${grouped(sequence.chapterCount)} ${task.unit}`;
  const roundRatio: number = sequence.chapterCount > 0
    ? Math.max(0, Math.min(1, sequence.progressChapters / sequence.chapterCount)) : 0;
  const round: string = `第 ${grouped(task.total + 1)} 部读到 ${roundCountText}`;
  const next: string = `续读 ${chapterLabel(sequence.nextChapter, sequence.nextChapterTitle, task.unit)}`;
  const completions: CompletionLine[] = [];
  for (let index: number = sequence.completions.length - 1; index >= 0; index--) {
    const line: CompletionLine = {
      book: `第 ${grouped(sequence.completions[index].book)} 部`, date: `${monthDay(sequence.completions[index].date)} 完成`,
    };
    completions.push(line);
  }
  const part: SequencePart = {
    detailHeading: `第 ${grouped(task.total + 1)} 部 · 本轮进度`,
    detailProgressText: `${roundCountText} · ${next}`,
    roundCountText: roundCountText,
    roundRatio: roundRatio,
    nextText: next,
    listProgressText: `第 ${grouped(task.total + 1)} 部 · ${roundCountText}`,
    compactProgressText: `第 ${grouped(task.total + 1)} 部 ${grouped(sequence.progressChapters)} / ${grouped(sequence.chapterCount)}`,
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

/** 生成列表与画卷小笺共用的进度说明（单一真源）：大目标与详情同写作“目标 N 单位 · X%”，顺序通读带长期目标时展示本轮进度去重。 */
export function sectionNoteText(section: TaskSection): string {
  const goal = section.goal;
  const sequence = section.sequence;
  let note: string;
  if (sequence !== null) {
    if (section.reachedText !== '') note = section.reachedText;
    else if (section.longGoalText !== '') note = `目标 ${section.longGoalText} · ${sequence.compactProgressText}`;
    else note = sequence.listProgressText;
  } else if (section.reachedText !== '') {
    note = section.reachedText;
  } else if (goal !== null && goal.progress === 'SHARE') {
    note = goal.heroSubText;
  } else if (goal !== null && goal.progress === 'COUNT') {
    note = goal.facts[0];
  } else {
    note = `记过 ${grouped(section.recordedDays)} 天`;
  }
  if (section.fixedChapter !== null) {
    const chapter = section.fixedChapter;
    const context: string = `${chapter.scriptureTitle} 第${grouped(chapter.ordinal)}${chapter.unit}`;
    note = `${context} · ${note}`;
  }
  return note;
}

/** 曾达成旧长期目标但当前新目标尚未达成时给出淡金尾注“曾圆满”，使列表与顶栏“已圆满 N 项”完全平账。 */
export function sectionGoldTag(section: TaskSection): string {
  return section.lotus.gold && !section.newGoalAction ? '曾圆满' : '';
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
  } else {
    goal = goalPart(task, year);
    reached = goal.reached;
  }
  const lotus: LotusFigure = lotusFigureOf(task);
  const section: TaskSection = {
    scriptureId: task.scriptureId,
    longGoalText: task.longGoal === null ? '' : amount(task.longGoal, unit),
    fixedChapter: task.fixedChapter ?? null,
    taskId: task.taskId,
    name: task.name,
    headNote: headNote,
    value: grouped(task.total),
    unit: unit,
    recordedDays: task.recordedDays,
    reachedText: reached ? REACHED_TEXT : '',
    newGoalAction: reached,
    goal: goal,
    sequence: sequence,
    chapters: null,
    lotus: lotus,
  };
  return section;
}

function chapterTable(scripture: ScriptureStats): ChapterTable {
  const rows: ChapterRow[] = scripture.chapters.map((chapter: ChapterSources): ChapterRow => {
    const row: ChapterRow = {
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
    scriptureId: scripture.scriptureId,
    title: `${scripture.title}各${scripture.segmentUnit}次数`,
    sectionHeading: `各${scripture.segmentUnit}次数`,
    unit: scripture.segmentUnit,
    note: CHAPTER_NOTE,
    rows: rows,
  };
  return table;
}

function archivedLine(task: TaskStats): ArchivedLine {
  const unit: string = task.kind === 'SEQUENTIAL' ? '部' : task.unit;
  const goal: string = task.longGoal === null ? '未设长期目标' : `长期目标 ${amount(task.longGoal, unit)}`;
  const lotus: LotusFigure = lotusFigureOf(task);
  const line: ArchivedLine = {
    taskId: task.taskId, name: task.name, value: amount(task.total, unit),
    note: `${monthDay(task.archivedFrom as string)}起归档 · ${goal}`,
    stage: lotus.stage, gold: lotus.gold,
  };
  return line;
}

function pondSummary(activeCount: number, archivedCount: number): string {
  const parts: string[] = [];
  if (activeCount > 0) parts.push(`${grouped(activeCount)} 项在修`);
  if (archivedCount > 0) parts.push(`${grouped(archivedCount)} 项已归档`);
  return parts.join(' · ');
}

/** 首帧 onAreaChange 回调前估算统计页双行页头高度（含状态栏安全区与统计天数副行），避免首帧下方莲池与大卡错位跳动。 */
export function statsHeaderEstimate(safeAreaTop: number, fontScale: number): number {
  const scale: number = Math.min(CHROME_MAX_FONT_SCALE, Math.max(1, fontScale));
  const titleRow: number = Math.max(48, Math.ceil(26 * scale * 1.35));
  const line: number = Math.max(24, Math.ceil(13 * Math.max(1, fontScale) * 1.35));
  const daysRow: number = stackedAt(fontScale) ? line * 2 : line;
  return safeAreaTop + 12 + titleRow + 4 + daysRow + 8;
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
  const pondLotuses: PondLotusItem[] = sections.map((section: TaskSection): PondLotusItem => ({
    taskId: section.taskId,
    name: section.name,
    value: `${section.value} ${section.unit}`,
    note: sectionNoteText(section),
    noteGold: section.newGoalAction,
    noteGoldTag: sectionGoldTag(section),
    stage: section.lotus.stage,
    subProgress: section.lotus.subProgress,
    totalGrowth: section.lotus.totalGrowth,
    gold: section.lotus.gold,
  }));
  const goldCount: number = sections.filter((section: TaskSection): boolean => section.lotus.gold).length;
  const archivedStages: LotusStage[] = archived
    .slice(0, archivedPondCount(archived.length))
    .map((line: ArchivedLine): LotusStage => line.stage);
  const daysSegments: TextPart[][] = [
    [{ text: '记录 ', strong: false }, { text: grouped(view.recordedDays), strong: true }, { text: ' 天 ·', strong: false }],
    [{ text: '全达标 ', strong: false }, { text: grouped(view.reachedDays), strong: true }, { text: ' 天', strong: false }],
  ];
  const daysText: TextPart[] = daysSegments[0].concat([{ text: ' ', strong: false }], daysSegments[1]);
  const page: StatsPageModel = {
    empty: view.tasks.length === 0 && view.scriptures.length === 0,
    daysText: daysText,
    daysSegments: daysSegments,
    goldCount: goldCount,
    goldSummaryText: goldCount > 0 ? `已圆满 ${grouped(goldCount)} 项` : '',
    pondSummaryText: pondSummary(sections.length, archived.length),
    explanation: EXPLANATION,
    explanationNote: EXPLANATION_NOTE,
    sections: sections,
    pondLotuses: pondLotuses,
    archivedStages: archivedStages,
    tables: tables,
    archived: archived,
  };
  return page;
}
