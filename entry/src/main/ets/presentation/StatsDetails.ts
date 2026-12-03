import type { ChapterTable, StatsPageModel, TaskSection } from './StatsSections';

/** 导航只传业务 id；每次重读后重新定位，删除或归档后不借用相邻项目。 */
export function statsTaskDetail(model: StatsPageModel, taskId: string): TaskSection | null {
  const section: TaskSection | undefined = model.sections.find((item: TaskSection): boolean => item.taskId === taskId);
  if (section === undefined) return null;
  if (section.sequence === null || section.chapters !== null || section.scriptureId === null) return section;
  // 概览只在第一项通读下显示次数表；每项详情都能查看同一经的表，且不改概览归属。
  const detail: TaskSection = {
    scriptureId: section.scriptureId, longGoalText: section.longGoalText, fixedChapter: section.fixedChapter,
    taskId: section.taskId, name: section.name, headNote: section.headNote, value: section.value, unit: section.unit,
    recordedDays: section.recordedDays,
    reachedText: section.reachedText, newGoalAction: section.newGoalAction,
    goal: section.goal, sequence: section.sequence, chapters: statsTableDetail(model, section.scriptureId),
    lotus: section.lotus,
  };
  return detail;
}

export function statsTableDetail(model: StatsPageModel, scriptureId: string): ChapterTable | null {
  const standalone: ChapterTable | undefined = model.tables.find((table: ChapterTable): boolean => table.scriptureId === scriptureId);
  if (standalone !== undefined) return standalone;
  // 编辑后次数表可能改归某项顺序通读；经仍存在时，已打开的详情继续显示同一张表。
  const owner: TaskSection | undefined = model.sections.find((section: TaskSection): boolean =>
    section.chapters !== null && section.chapters.scriptureId === scriptureId);
  return owner?.chapters ?? null;
}
