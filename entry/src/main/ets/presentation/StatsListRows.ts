/** 统计列表的纯显示投影；详情继续使用同一 StatsPageModel，不保存第二份统计状态。 */
import type { ChapterRow, ChapterTable, PagodaFigure, StatsPageModel, TaskSection } from './StatsSections';
import { grouped } from './Format';

export type StatsListRowKind = 'TASK' | 'TABLE' | 'ARCHIVED';

export interface StatsListRow {
  kind: StatsListRowKind;
  key: string;
  taskId: string;
  scriptureId: string;
  title: string;
  value: string;
  note: string;
  noteGold: boolean;
  muted: boolean;                 // 无累计进展的 0 进度日课行，名称与数值降为次要色
  pagoda: PagodaFigure | null;    // 行尾的小莲座塔或沙堆；无目标 0 进度、各品次数与归档行不画
}

function taskRow(section: TaskSection): StatsListRow {
  const goal = section.goal;
  const sequence = section.sequence;
  let note: string;
  if (sequence !== null) note = sequence.goalText === '' ? sequence.listProgressText : sequence.goalText;
  else if (section.reachedText !== '') note = section.reachedText;
  else if (goal !== null && goal.progress === 'SHARE') {
    note = `长期目标 ${section.longGoalText} · ${goal.facts[0]}`;
  } else if (goal !== null && goal.progress === 'COUNT') {
    note = goal.facts[0];
  } else note = '未设长期目标';
  if (section.fixedChapter !== null) {
    const chapter = section.fixedChapter;
    const context: string = `${chapter.scriptureTitle} 第${grouped(chapter.ordinal)}${chapter.unit}`;
    note = section.longGoalText === '' ? context : `${context} · ${note}`;
  }
  const zeroProgress: boolean = section.value === '0' && (sequence === null || sequence.filled === 0);
  // 设了长期目标哪怕 0 进度仍画空塔；未设长期目标且尚未记过时不画空莲座，避免列表出现成排空花瓣。
  const pagoda: PagodaFigure | null = section.pagoda.kind === 'HEAP' && section.pagoda.fill === 0
    ? null : section.pagoda;
  return {
    kind: 'TASK', key: `task:${section.taskId}`, taskId: section.taskId, scriptureId: '',
    title: section.name, value: `${section.value} ${section.unit}`, note: note,
    noteGold: section.newGoalAction, muted: zeroProgress, pagoda: pagoda,
  };
}

/** 独立各品表没有顺序通读，说明按实际记过的来源写，不说两者都有。 */
export function tableSourceNote(table: ChapterTable): string {
  const fixed = table.rows.some((row: ChapterRow): boolean => row.fixed > 0);
  const free = table.rows.some((row: ChapterRow): boolean => row.free > 0);
  if (fixed && free) return '固定品与自由选品';
  if (fixed) return '只有固定品';
  return free ? '只有自由选品' : '固定品或自由选品';
}

/** 保留服务的日课顺序；独立各品表随后，非空归档入口始终在最后。 */
export function statsListRows(model: StatsPageModel): StatsListRow[] {
  const rows: StatsListRow[] = model.sections.map(taskRow);
  for (const table of model.tables) {
    rows.push({ kind: 'TABLE', key: `table:${table.scriptureId}`, taskId: '', scriptureId: table.scriptureId,
      title: table.title, value: '', note: tableSourceNote(table), noteGold: false, muted: false, pagoda: null });
  }
  if (model.archived.length > 0) {
    rows.push({ kind: 'ARCHIVED', key: 'archived', taskId: '', scriptureId: '', title: '已归档',
      value: `${grouped(model.archived.length)} 项`, note: '', noteGold: false, muted: true, pagoda: null });
  }
  return rows;
}
