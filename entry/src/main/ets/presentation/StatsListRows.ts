/** 统计列表的纯显示投影；详情继续使用同一 StatsPageModel，不保存第二份统计状态。 */
import type { StatsPageModel, TaskSection } from './StatsSections';
import { LOTUS_CIRCLES } from '../domain/CountCircles';
import { grouped } from './Format';

export type StatsListRowKind = 'TASK' | 'TABLE' | 'ARCHIVED';
export const STATS_NOTE_LOTUS_SIZE: number = 16;

export interface StatsListRow {
  kind: StatsListRowKind;
  key: string;
  taskId: string;
  scriptureId: string;
  title: string;
  value: string;
  note: string;
  valueGold: boolean;
  noteGold: boolean;
  // 仅供副文案前约 16vp 的莲花使用；null 不占位，不形成独立图标列。
  lotusFilled: number | null;
}

function taskRow(section: TaskSection): StatsListRow {
  const goal = section.goal;
  const sequence = section.sequence;
  let note: string;
  if (sequence !== null) note = sequence.goalText === '' ? sequence.listProgressText : sequence.goalText;
  else if (section.reachedText !== '') note = section.reachedText;
  else if (goal !== null && goal.figure === 'LOTUS') {
    note = `已填 ${goal.filled} / ${LOTUS_CIRCLES} 瓣 · 长期目标 ${section.longGoalText}`;
  } else if (goal !== null && goal.figure === 'ROW') {
    note = `已完成 ${section.value} / ${section.longGoalText}`;
  } else note = '未设长期目标';
  if (section.fixedChapter !== null) {
    const chapter = section.fixedChapter;
    const context: string = `${chapter.scriptureTitle} 第 ${grouped(chapter.ordinal)} ${chapter.unit}`;
    note = section.longGoalText === '' ? context : `${context} · ${note}`;
  }
  return {
    kind: 'TASK', key: `task:${section.taskId}`, taskId: section.taskId, scriptureId: '',
    title: section.name, value: `${section.value} ${section.unit}`, note: note,
    valueGold: section.newGoalAction, noteGold: section.newGoalAction,
    lotusFilled: goal !== null && goal.figure === 'LOTUS' ? goal.filled : null,
  };
}

/** 保留服务的日课顺序；独立各品表随后，非空归档入口始终在最后。 */
export function statsListRows(model: StatsPageModel): StatsListRow[] {
  const rows: StatsListRow[] = model.sections.map(taskRow);
  for (const table of model.tables) {
    rows.push({ kind: 'TABLE', key: `table:${table.scriptureId}`, taskId: '', scriptureId: table.scriptureId,
      title: table.title, value: '', note: '只有固定品与自由选品', valueGold: false, noteGold: false, lotusFilled: null });
  }
  if (model.archived.length > 0) {
    rows.push({ kind: 'ARCHIVED', key: 'archived', taskId: '', scriptureId: '', title: '已归档',
      value: `${grouped(model.archived.length)} 项`, note: '', valueGold: false, noteGold: false, lotusFilled: null });
  }
  return rows;
}
