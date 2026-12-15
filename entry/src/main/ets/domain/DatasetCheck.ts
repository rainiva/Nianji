/** 恢复时整库的跨行不变量。只验证，不归一化回写、不依赖今天或数据库。 */
import { normalizeDailyNote } from './DailyNote';
import { isEffectiveOn, normalizeEntry, normalizeFreeDay, RuleViolation, type DailyEntry, type FreeItem, type TaskWindow } from './DailyRecord';
import { goalOn, validateGoalVersion, type GoalVersion } from './Goals';
import { isValidLocalDate } from './LocalDate';
import { parseScheduleSpec, validatePauseSpans, type PauseSpan } from './Schedule';
import { checkSequentialBaseline, validateTaskDefinition, type TaskDefinition } from './TaskRules';
import { projectSequential, findAnchorConflicts, type Baseline, type SequentialDay } from './Sequential';

export interface DatasetChapter {
  id: string;
  ordinal: number;
}

export interface DatasetScripture {
  id: string;
  chapterCount: number;
  chapters: DatasetChapter[];
}

export interface DatasetEntry {
  date: string;
  entry: DailyEntry;
}

export interface DatasetScheduleRow {
  effectiveFrom: string;
  scheduleJson: string;
}

export interface DatasetDailyNote {
  date: string;
  content: string;
}

export interface DatasetTask {
  id: string;
  definition: TaskDefinition;
  window: TaskWindow;
  goals: GoalVersion[];
  schedules?: DatasetScheduleRow[];
  pauses?: PauseSpan[];
  entries: DatasetEntry[];
  sequence: SequentialDay[];
}

export interface DatasetDetailParent {
  recordId: string;
  mode: string;
}

export interface DatasetFreeItem {
  scriptureId: string;
  chapterId: string;
  repeatCount: number;
}

export interface DatasetFreeDay {
  id: string;
  scriptureId: string;
  date: string;
  items: DatasetFreeItem[];
}

export interface Dataset {
  scriptures: DatasetScripture[];
  tasks: DatasetTask[];
  detailParents: DatasetDetailParent[];
  freeDays: DatasetFreeDay[];
  dailyNotes?: DatasetDailyNote[];
}

function inconsistent(message: string): never {
  throw new RuleViolation('BACKUP_INCONSISTENT', message);
}

function checkTask(task: DatasetTask, scriptures: Map<string, DatasetScripture>): void {
  const definition = task.definition;
  const scripture = definition.scriptureId === null ? undefined : scriptures.get(definition.scriptureId);
  validateTaskDefinition(definition, scripture === undefined ? null : scripture.chapterCount);
  if (definition.scriptureId !== null && scripture === undefined) inconsistent(`日课 ${task.id} 引用的经典不存在`);
  if (definition.fixedChapterId !== null && (scripture === undefined ||
    !scripture.chapters.some((chapter: DatasetChapter): boolean => chapter.id === definition.fixedChapterId))) {
    inconsistent(`日课 ${task.id} 的固定品不属于该经`);
  }
  if (!isValidLocalDate(task.window.activeFrom) || (task.window.archivedFrom !== null &&
    (!isValidLocalDate(task.window.archivedFrom) || task.window.archivedFrom < task.window.activeFrom))) {
    inconsistent(`日课 ${task.id} 的生效区间无效`);
  }
  if (task.goals.length === 0) inconsistent(`日课 ${task.id} 缺少目标版本`);
  // 日界改晚后 TODAY 可早于开始日；首版与开始日不要求相等。
  for (const goal of task.goals) validateGoalVersion(goal, definition.kind);
  for (const schedule of (task.schedules ?? [])) {
    if (!isValidLocalDate(schedule.effectiveFrom)) inconsistent(`日课 ${task.id} 的重复周期生效日无效`);
    parseScheduleSpec(schedule.scheduleJson);
  }
  validatePauseSpans(task.pauses ?? []);
  for (const dated of task.entries) {
    // 日界改晚可以留下“明天”的记录；这里只验证真实日期与任务窗口。
    if (!isValidLocalDate(dated.date) || !isEffectiveOn(task.window, dated.date)) {
      inconsistent(`日课 ${task.id} 在 ${dated.date} 的记录不在生效区间内`);
    }
    if (normalizeEntry(task.window, goalOn(task.goals, dated.date), dated.entry) === null) {
      inconsistent(`日课 ${task.id} 在 ${dated.date} 的记录为空`);
    }
  }
  if (definition.kind === 'SEQUENTIAL') {
    const count = (scripture as DatasetScripture).chapterCount;
    const baseline: Baseline = { completedBooks: definition.baselineBooks, progressChapters: definition.baselineProgress };
    checkSequentialBaseline(baseline, count);
    const projection = projectSequential(count, baseline, task.sequence);
    if (findAnchorConflicts(projection, task.sequence).length !== 0) inconsistent(`日课 ${task.id} 的顺序锚点冲突`);
  }
}

/** 输入由事务内读回；数据库约束仍在提交时核对外键、CHECK 与唯一性。 */
export function checkDataset(dataset: Dataset): void {
  const scriptures = new Map<string, DatasetScripture>();
  for (const scripture of dataset.scriptures) {
    scriptures.set(scripture.id, scripture);
    if (scripture.chapters.length !== scripture.chapterCount ||
      scripture.chapters.some((chapter: DatasetChapter, index: number): boolean => chapter.ordinal !== index + 1)) {
      inconsistent(`经典 ${scripture.id} 的品目数量或连续序号不符`);
    }
  }
  for (const task of dataset.tasks) {
    try {
      checkTask(task, scriptures);
    } catch (error) {
      // 将现有规则的第一处失败附上任务身份，保留拒绝原因，不修补导入数据。
      inconsistent(`日课 ${task.id}：${error instanceof Error ? error.message : String(error)}`);
    }
  }
  for (const parent of dataset.detailParents) {
    if (parent.mode !== 'SUBTASK') inconsistent(`记录 ${parent.recordId} 不是分项模式却含分项明细`);
  }
  for (const day of dataset.freeDays) {
    const scripture = scriptures.get(day.scriptureId);
    if (scripture === undefined) inconsistent(`自由选品 ${day.id} 引用的经典不存在`);
    if (!isValidLocalDate(day.date)) inconsistent(`自由选品 ${day.id} 的日期无效`);
    const items: FreeItem[] = [];
    for (const item of day.items) {
      const chapter = scripture.chapters.find((candidate: DatasetChapter): boolean => candidate.id === item.chapterId);
      if (item.scriptureId !== scripture.id || chapter === undefined) inconsistent(`自由选品 ${day.id} 的品不属于该经`);
      const free: FreeItem = { chapterOrdinal: chapter.ordinal, repeatCount: item.repeatCount };
      items.push(free);
    }
    try {
      if (normalizeFreeDay(scripture.chapterCount, items) === null) inconsistent(`自由选品 ${day.id} 没有明细`);
    } catch (error) {
      inconsistent(`自由选品 ${day.id}：${error instanceof Error ? error.message : String(error)}`);
    }
  }
  for (const note of (dataset.dailyNotes ?? [])) {
    if (!isValidLocalDate(note.date)) inconsistent(`每日备注 ${note.date} 的日期无效`);
    try {
      const normalized = normalizeDailyNote(note.content);
      if (normalized === null || normalized !== note.content) inconsistent(`每日备注 ${note.date} 内容不规范`);
    } catch (error) {
      inconsistent(`每日备注 ${note.date}：${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
