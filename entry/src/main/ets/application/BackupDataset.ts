/** 把恢复事务里的仓储读模型送入纯领域校验；不通过外层服务重新排队。 */
import { checkDataset, type Dataset, type DatasetDailyNote, type DatasetScripture, type DatasetScheduleRow,
  type DatasetTask, type DatasetDetailParent, type DatasetFreeDay, type DatasetFreeItem } from '../domain/DatasetCheck';
import { RuleViolation, type TaskWindow } from '../domain/DailyRecord';
import type { PauseSpan } from '../domain/Schedule';
import type { SequentialDay } from '../domain/Sequential';
import { goalVersions } from './TaskGoalRepository';
import { allTasks } from './TaskRepository';
import { findScripture } from './ScriptureRepository';
import { entriesFrom, sequentialDays } from './DailyRecordRepository';
import type { SqlExecutor, SqlRow } from './SqlPort';

export async function checkBackupDataset(tx: SqlExecutor): Promise<void> {
  const scriptures: DatasetScripture[] = [];
  const rows = await tx.query('SELECT id, chapter_count FROM scripture ORDER BY id');
  for (const row of rows) {
    const scripture = await findScripture(tx, String(row['id']));
    if (scripture === null) throw new RuleViolation('BACKUP_INCONSISTENT', '经典不存在');
    const checked: DatasetScripture = { id: scripture.id, chapterCount: Number(row['chapter_count']), chapters: scripture.chapters };
    scriptures.push(checked);
  }
  const tasks: DatasetTask[] = [];
  for (const task of await allTasks(tx)) {
    // 与 SequenceService.readSequence 相同的仓储读取与历史字段；领域层负责推定与锚点核对。
    const stored = task.definition.kind === 'SEQUENTIAL' ? await sequentialDays(tx, task.id) : [];
    const sequence: SequentialDay[] = [];
    for (const day of stored) {
      const item: SequentialDay = { date: day.date, quantity: day.quantity, confirmedStart: day.confirmedStart };
      sequence.push(item);
    }
    const window: TaskWindow = { kind: task.definition.kind, activeFrom: task.activeFrom, archivedFrom: task.archivedFrom };
    const scheduleRows = await tx.query(
      'SELECT effective_from, schedule_json FROM task_schedule_version WHERE task_id = ? ORDER BY effective_from', [task.id]);
    const schedules: DatasetScheduleRow[] = scheduleRows.map((row: SqlRow): DatasetScheduleRow => ({
      effectiveFrom: String(row['effective_from']), scheduleJson: String(row['schedule_json']),
    }));
    const pauseRows = await tx.query(
      'SELECT start_date, resume_date FROM task_pause WHERE task_id = ? ORDER BY start_date', [task.id]);
    const pauses: PauseSpan[] = pauseRows.map((row: SqlRow): PauseSpan => ({
      startDate: String(row['start_date']),
      resumeDate: row['resume_date'] === null ? null : String(row['resume_date']),
    }));
    const checked: DatasetTask = {
      id: task.id, definition: task.definition, window: window, goals: await goalVersions(tx, task.id),
      schedules: schedules, pauses: pauses,
      // 必须读到开始日前的行才能拒绝越界记录，不能用 activeFrom 过滤。
      entries: await entriesFrom(tx, task.id, ''), sequence: sequence
    };
    tasks.push(checked);
  }
  // 通常仓储在 DIRECT/SEQUENTIAL 模式不读取明细；恢复需要额外检查这些不应存在的子行。
  const detailRows = await tx.query('SELECT d.record_id, r.mode FROM daily_subtask_detail d LEFT JOIN daily_record r ON r.id = d.record_id');
  const parents = detailRows.map((row: SqlRow): DatasetDetailParent => {
    const parent: DatasetDetailParent = { recordId: String(row['record_id']), mode: String(row['mode']) };
    return parent;
  });
  const freeDays: DatasetFreeDay[] = [];
  const freeRows = await tx.query('SELECT id, scripture_id, local_date FROM free_chapter_day ORDER BY id');
  for (const row of freeRows) {
    // 不使用 INNER JOIN：外键不一致的品也必须交给校验，不能在读取时被过滤掉。
    const itemRows = await tx.query('SELECT scripture_id, chapter_id, repeat_count FROM free_chapter_item WHERE free_day_id = ?', [row['id']]);
    const items = itemRows.map((item: SqlRow): DatasetFreeItem => {
      const free: DatasetFreeItem = { scriptureId: String(item['scripture_id']), chapterId: String(item['chapter_id']), repeatCount: Number(item['repeat_count']) };
      return free;
    });
    const day: DatasetFreeDay = { id: String(row['id']), scriptureId: String(row['scripture_id']), date: String(row['local_date']), items: items };
    freeDays.push(day);
  }
  // 设备上事务连接不执行外键（ADR-022），子表指向不存在的日课须在这里拒绝。
  const orphans = await tx.query(
    'SELECT COUNT(*) AS n FROM task_long_goal_history h LEFT JOIN task t ON t.id = h.task_id WHERE t.id IS NULL');
  if (Number(orphans[0]['n']) > 0) throw new RuleViolation('BACKUP_INCONSISTENT', '长期目标历史指向不存在的日课');
  const scheduleOrphans = await tx.query(
    'SELECT COUNT(*) AS n FROM task_schedule_version s LEFT JOIN task t ON t.id = s.task_id WHERE t.id IS NULL');
  if (Number(scheduleOrphans[0]['n']) > 0) throw new RuleViolation('BACKUP_INCONSISTENT', '重复周期指向不存在的日课');
  const pauseOrphans = await tx.query(
    'SELECT COUNT(*) AS n FROM task_pause p LEFT JOIN task t ON t.id = p.task_id WHERE t.id IS NULL');
  if (Number(pauseOrphans[0]['n']) > 0) throw new RuleViolation('BACKUP_INCONSISTENT', '暂停记录指向不存在的日课');
  const noteRows = await tx.query('SELECT local_date, content FROM daily_note ORDER BY local_date');
  const dailyNotes: DatasetDailyNote[] = noteRows.map((row: SqlRow): DatasetDailyNote => ({
    date: String(row['local_date']), content: String(row['content']),
  }));
  const dataset: Dataset = { scriptures: scriptures, tasks: tasks, detailParents: parents, freeDays: freeDays, dailyNotes: dailyNotes };
  checkDataset(dataset);
}
