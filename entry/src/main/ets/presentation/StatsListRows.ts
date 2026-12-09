/** 统计列表的纯显示投影；详情继续使用同一 StatsPageModel，不保存第二份统计状态。 */
import { sectionGoldTag, sectionNoteText, type ChapterRow, type ChapterTable, type StatsPageModel, type TaskSection } from './StatsSections';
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
  noteGoldTag: string; // 曾达旧长期目标且新目标进行中时为“曾圆满”，与顶栏“已圆满 N 项”平账
  muted: boolean; // 无累计进展的 0 进度日课行，名称与数值降为次要色
}

function taskRow(section: TaskSection): StatsListRow {
  const sequence = section.sequence;
  const zeroProgress: boolean = section.value === '0' && (sequence === null || sequence.filled === 0);
  return {
    kind: 'TASK',
    key: `task:${section.taskId}`,
    taskId: section.taskId,
    scriptureId: '',
    title: section.name,
    value: `${section.value} ${section.unit}`,
    note: sectionNoteText(section),
    noteGold: section.newGoalAction,
    noteGoldTag: sectionGoldTag(section),
    muted: zeroProgress,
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
    rows.push({
      kind: 'TABLE', key: `table:${table.scriptureId}`, taskId: '', scriptureId: table.scriptureId,
      title: table.title, value: '', note: tableSourceNote(table), noteGold: false, noteGoldTag: '', muted: false,
    });
  }
  if (model.archived.length > 0) {
    rows.push({
      kind: 'ARCHIVED', key: 'archived', taskId: '', scriptureId: '', title: '已归档',
      value: `${grouped(model.archived.length)} 项`, note: '', noteGold: false, noteGoldTag: '', muted: true,
    });
  }
  return rows;
}
