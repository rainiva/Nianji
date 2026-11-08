/** 统计页的只读显示模型：文字、目标图形与各经次数表的归属；不保存派生值。 */
import type { ChapterSources, FixedChapterStats, ScriptureStats, SequenceStats, StatsView, TaskStats } from '../application/StatsService';
import { longGoalCircles, sequentialCircles, ROW_GOAL_LIMIT, type GoalCircles, type SequenceCircles } from '../domain/CountCircles';
import { amount, chapterLabel, grouped, monthDay } from './Format';
import type { TextPart } from './TodayView';

export type GoalFigure = 'LOTUS' | 'ROW' | 'NONE';

export interface GoalPart {
  figure: GoalFigure;
  circles: number;
  filled: number;
  reached: boolean;
  facts: string[];
  accessibility: string;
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
  roundText: string;
  accessibility: string;
  completions: CompletionLine[]; // 全部完成记录，从新到旧；页面自行切换展开状态。
  foldedCount: number;
  expandText: string;
}

export interface ChapterRow {
  ordinal: string;
  title: string;
  sequential: number;
  fixed: number;
  free: number;
  total: number;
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
  explanation: string;
  sections: TaskSection[];
  tables: ChapterTable[];
  archived: ArchivedLine[];
}

const REACHED_TEXT: string = '已达长期目标，继续累计';
const DAY_EXPLANATION: string = '记录天：这一天记了任一项日课或自由选品。达标天：这一天设了目标的日课全部达标；没有设目标的日子不计入。不计连续天数。';
const CHAPTER_NOTE: string = '三种来源分开统计，仅作参考，不能折算成完整部数；不含使用前的部数。';

function goalPart(task: TaskStats): GoalPart {
  const facts: string[] = [];
  let figure: GoalFigure = 'NONE';
  let circles: number = 0;
  let filled: number = 0;
  let reached: boolean = false;
  let accessibility: string = '';
  if (task.longGoal !== null) {
    const counts: GoalCircles = longGoalCircles(task.total, task.longGoal);
    circles = counts.circles;
    filled = counts.filled;
    reached = counts.reached;
    figure = task.longGoal <= ROW_GOAL_LIMIT ? 'ROW' : 'LOTUS';
    const filledText: string = `已填 ${filled} / ${circles} ${figure === 'LOTUS' ? '瓣' : '圈'}`;
    if (figure === 'LOTUS') {
      facts.push(filledText);
      facts.push(`每瓣约 ${amount(Math.round(task.longGoal / circles), task.unit)}`);
    } else {
      facts.push(`${filledText} · 累计 ${amount(task.total, task.unit)}`);
    }
    accessibility = `${filledText}，累计 ${amount(task.total, task.unit)}，长期目标 ${amount(task.longGoal, task.unit)}`;
  }
  if (task.baseline > 0) facts.push(`含使用前 ${amount(task.baseline, task.unit)}`);
  const goal: GoalPart = {
    figure: figure, circles: circles, filled: filled, reached: reached, facts: facts, accessibility: accessibility,
  };
  return goal;
}

function sequencePart(task: TaskStats, sequence: SequenceStats): SequencePart {
  const counts: SequenceCircles = sequentialCircles(sequence.chapterCount, sequence.progressChapters);
  const split: string = task.baseline > 0
    ? `使用前 ${amount(task.baseline, '部')} + 本应用 ${amount(sequence.newBooks, '部')}`
    : `本应用 ${amount(sequence.newBooks, '部')}`;
  const round: string = `第 ${grouped(task.total + 1)} 部读到 ${sequence.progressChapters}/${sequence.chapterCount} ${task.unit}`;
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
    roundText: `${round} · ${next}`,
    accessibility: `${round}，${next}`,
    completions: completions,
    foldedCount: Math.min(2, completions.length),
    expandText: completions.length > 2 ? `展开全部 ${grouped(completions.length)} 条` : '',
  };
  return part;
}

function taskSection(task: TaskStats): TaskSection {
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
    goal = goalPart(task);
    reached = goal.reached;
    if (task.longGoal !== null) headNote = `长期目标 ${amount(task.longGoal, unit)}`;
  }
  const section: TaskSection = {
    scriptureId: task.scriptureId,
    longGoalText: task.longGoal === null ? '' : amount(task.longGoal, unit), fixedChapter: task.fixedChapter ?? null,
    taskId: task.taskId, name: task.name, headNote: headNote, value: grouped(task.total), unit: unit,
    reachedText: reached ? REACHED_TEXT : '', newGoalAction: reached, goal: goal, sequence: sequence, chapters: null,
  };
  return section;
}

function chapterTable(scripture: ScriptureStats): ChapterTable {
  const rows: ChapterRow[] = scripture.chapters.map((chapter: ChapterSources): ChapterRow => {
    const row: ChapterRow = {
      ordinal: `第${chapter.ordinal}${scripture.segmentUnit}`, title: chapter.title,
      sequential: chapter.sequential, fixed: chapter.fixed, free: chapter.free, total: chapter.total,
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
    note: `${monthDay(task.archivedFrom as string)}起已归档 · ${goal}`,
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
      const section: TaskSection = taskSection(task);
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
  const daysText: TextPart[] = [
    { text: '记录 ', strong: false }, { text: grouped(view.recordedDays), strong: true },
    { text: ' 天 · 达标 ', strong: false }, { text: grouped(view.reachedDays), strong: true }, { text: ' 天', strong: false },
  ];
  const page: StatsPageModel = {
    empty: view.tasks.length === 0 && view.scriptures.length === 0,
    daysText: daysText, explanation: DAY_EXPLANATION, sections: sections, tables: tables, archived: archived,
  };
  return page;
}
