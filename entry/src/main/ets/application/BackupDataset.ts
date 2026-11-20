/** 把恢复事务里的仓储读模型送入纯领域校验；不通过外层服务重新排队。 */
import { checkDataset, type Dataset, type DatasetScripture, type DatasetTask, type DatasetDetailParent,
  type DatasetFreeDay, type DatasetFreeItem } from '../domain/DatasetCheck';
import { RuleViolation, type TaskWindow } from '../domain/DailyRecord';
import type { SequentialDay } from '../domain/Sequential';
import { allTasks, goalVersions } from './TaskRepository';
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
    const checked: DatasetTask = {
      id: task.id, definition: task.definition, window: window, goals: await goalVersions(tx, task.id),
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
  // 设备上事务连接不执行外键（ADR-022），历史指向不存在的日课须在这里拒绝。
  const orphans = await tx.query(
    'SELECT COUNT(*) AS n FROM task_long_goal_history h LEFT JOIN task t ON t.id = h.task_id WHERE t.id IS NULL');
  if (Number(orphans[0]['n']) > 0) throw new RuleViolation('BACKUP_INCONSISTENT', '长期目标历史指向不存在的日课');
  const dataset: Dataset = { scriptures: scriptures, tasks: tasks, detailParents: parents, freeDays: freeDays };
  checkDataset(dataset);
}
