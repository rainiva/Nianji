import { describe, it, expect, beforeEach, afterEach } from '@ohos/hypium';
import { relationalStore } from '@kit.ArkData';
import { fileIo } from '@kit.CoreFileKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { AppServices } from '../../../main/ets/infrastructure/AppServices';
import { SystemBackupDir } from '../../../main/ets/infrastructure/SystemBackupDir';
import { SystemBackup } from '../../../main/ets/application/SystemBackup';
import { systemRestoreNoticeText } from '../../../main/ets/presentation/BackupView';
import { canonicalJson } from '../../../main/ets/application/BackupFormat';
import type { BackupSummary } from '../../../main/ets/application/BackupFormat';
import type { common } from '@kit.AbilityKit';
import { RdbDatabase } from '../../../main/ets/infrastructure/RdbDatabase';
import { UuidGenerator } from '../../../main/ets/infrastructure/UuidGenerator';
import { prepareDatabase } from '../../../main/ets/application/DatabaseSetup';
import type { Clock } from '../../../main/ets/application/Clock';
import { SettingsService } from '../../../main/ets/application/SettingsService';
import { SerialDatabase } from '../../../main/ets/application/SerialDatabase';
import { ScriptureService } from '../../../main/ets/application/ScriptureService';
import { TaskService } from '../../../main/ets/application/TaskService';
import type { NewTask, SubtaskInput, TaskView } from '../../../main/ets/application/TaskService';
import { DailyRecordService } from '../../../main/ets/application/DailyRecordService';
import type { RecordTarget, SubtaskValue } from '../../../main/ets/application/DailyRecordService';
import { FreeChapterService } from '../../../main/ets/application/FreeChapterService';
import type { FreeDayTarget, FreeItemInput } from '../../../main/ets/application/FreeChapterService';
import type { RowVersion } from '../../../main/ets/application/RowVersion';
import { SequenceService } from '../../../main/ets/application/SequenceService';
import { DayQueryService } from '../../../main/ets/application/DayQueryService';
import { DailyNoteService } from '../../../main/ets/application/DailyNoteService';
import { ReviewService } from '../../../main/ets/application/ReviewService';
import { StatsService } from '../../../main/ets/application/StatsService';
import { systemLunarPort } from '../../../main/ets/infrastructure/LunarCalendar';
import { RuleViolation } from '../../../main/ets/domain/DailyRecord';
import type { TaskKind } from '../../../main/ets/domain/DailyRecord';
import { SCHEMA_V1_STATEMENTS } from './SchemaV1';
import { SCHEMA_V2_STATEMENTS } from './SchemaV2';
import type { LocalClock } from '../../../main/ets/domain/LocalDate';
import { defaultChapterTitles } from '../../../main/ets/domain/Scripture';
import type { ScriptureSpec } from '../../../main/ets/domain/Scripture';
import type { TaskDefinition } from '../../../main/ets/domain/TaskRules';

const TEST_DB: string = 'nianji-services-test.db';
const RESTORE_DB: string = 'nianji-backup-restore-test.db';

// 固定在 2026-11-05 10:00，使“今天”与断言中的日期一致。
class FixedClock implements Clock {
  localNow(): LocalClock {
    const now: LocalClock = { year: 2026, month: 11, day: 5, hour: 10 };
    return now;
  }

  epochMs(): number {
    return 1000;
  }
}

async function violationCode<T>(action: () => Promise<T>): Promise<string> {
  try {
    await action();
    return 'NONE';
  } catch (error) {
    if (error instanceof RuleViolation) return (error as RuleViolation).code;
    return `OTHER: ${(error as Error).message}`;
  }
}

function scriptureSpec(chapterCount: number): ScriptureSpec {
  const spec: ScriptureSpec = { title: '法华经', segmentUnit: '品', chapterTitles: defaultChapterTitles(chapterCount, '品') };
  return spec;
}

function definition(kind: TaskKind, baselineProgress: number): TaskDefinition {
  const value: TaskDefinition = {
    kind: kind,
    name: kind === 'COUNT' ? '念佛' : '法华经',
    unit: kind === 'COUNT' ? '声' : null,
    scriptureId: null,
    fixedChapterId: null,
    baselineQuantity: 0,
    baselineBooks: 0,
    baselineProgress: baselineProgress,
    longGoal: null,
  };
  return value;
}

function newTask(value: TaskDefinition, activeFrom: string, dailyTarget: number | null, newScripture: ScriptureSpec | null): NewTask {
  const task: NewTask = {
    definition: value,
    activeFrom: activeFrom,
    goal: { dailyTarget: dailyTarget, subtasks: [] },
    newScripture: newScripture,
  };
  return task;
}

function recordTarget(taskId: string, expected: RowVersion | null): RecordTarget {
  const target: RecordTarget = { taskId: taskId, date: '2026-11-05', expected: expected };
  return target;
}

function freeTarget(scriptureId: string, expected: RowVersion | null): FreeDayTarget {
  const target: FreeDayTarget = { scriptureId: scriptureId, date: '2026-11-05', expected: expected };
  return target;
}

// 把查询结果的各行按给定列名依次压成一行文本，便于一次断言整表内容。ArkData 返回的列顺序不保证与 SQL 一致。
async function rowsText(db: RdbDatabase, sql: string, columns: string[]): Promise<string> {
  const rows = await db.query(sql);
  return rows.map((row): string => columns.map((column: string): string => String(row[column])).join('/')).join(';');
}

export default function servicesTests(context: common.UIAbilityContext): void {
  describe('ServicesOnArkData', (): void => {
    let db: RdbDatabase | undefined;
    let restoreDb: RdbDatabase | undefined;
    const clock: FixedClock = new FixedClock();
    const backupFilesDir: string = `${context.filesDir}/services-backup-test`;

    // ArkTS 不支持嵌套函数声明，用箭头函数。
    const open = async (): Promise<RdbDatabase> => {
      const opened = await RdbDatabase.open(context, TEST_DB);
      db = opened;
      await prepareDatabase(opened, new UuidGenerator());
      return opened;
    };

    const clearBackupFiles = (): void => {
      // 测试快照使用独立目录，不能覆盖应用自己的“恢复前备份”。
      const backupFiles: string[] = ['roundtrip.json', 'backups/before-restore.json',
        'backups/before-restore.pending.json', 'backups/before-restore.pending.json.tmp'];
      for (const name of backupFiles) {
        const path = `${backupFilesDir}/${name}`;
        if (fileIo.accessSync(path)) fileIo.unlinkSync(path);
      }
    };

    beforeEach(async (): Promise<void> => {
      await relationalStore.deleteRdbStore(context, TEST_DB);
      await relationalStore.deleteRdbStore(context, RESTORE_DB);
      clearBackupFiles();
    });

    afterEach(async (): Promise<void> => {
      if (db !== undefined) await db.close();
      db = undefined;
      if (restoreDb !== undefined) await restoreDb.close();
      restoreDb = undefined;
      await relationalStore.deleteRdbStore(context, TEST_DB);
      await relationalStore.deleteRdbStore(context, RESTORE_DB);
      clearBackupFiles();
    });

    it('settingsPersistAcrossReopen', 0, async (): Promise<void> => {
      const first = await open();
      const settings = new SettingsService(first, clock);
      await settings.setDayStartHour(5);
      await settings.setOneHandMode('FOLLOW_GRIP');
      await first.close();
      db = undefined;
      const reopened = await open();
      const stored = await new SettingsService(reopened, clock).getSettings();
      expect(stored.dayStartHour).assertEqual(5);
      expect(stored.oneHandMode).assertEqual('FOLLOW_GRIP');
    });

    // 第一次结构迁移（版本 1 → 3）在 ArkData 上执行：手机上已有记录的旧库升级后原有的行不变，新表可写。
    it('versionOneDatabaseMigratesOnArkData', 0, async (): Promise<void> => {
      const opened = await RdbDatabase.open(context, TEST_DB);
      db = opened;
      await opened.run('PRAGMA foreign_keys = ON');
      for (const statement of SCHEMA_V1_STATEMENTS) await opened.run(statement);
      await opened.run("INSERT INTO app_meta(key, value) VALUES ('dataset_id', 'old-dataset')");
      await opened.run("INSERT INTO task(id, kind, name, unit, active_from, long_goal, created_at_ms, updated_at_ms) " +
        "VALUES ('T1', 'COUNT', '念佛', '声', '2026-01-01', 10000, 1, 2)");
      await opened.run("INSERT INTO task_goal_version VALUES ('G1', 'T1', '2026-01-01', 1000, '[]', 1)");
      await opened.run("INSERT INTO daily_record(id, task_id, local_date, mode, actual_quantity, created_at_ms, updated_at_ms) " +
        "VALUES ('R1', 'T1', '2026-03-01', 'DIRECT', 1200, 1, 1)");
      const taskSql: string = 'SELECT id, name, long_goal, active_from FROM task ORDER BY id';
      const taskColumns: string[] = ['id', 'name', 'long_goal', 'active_from'];
      const recordSql: string = 'SELECT id, task_id, local_date, actual_quantity FROM daily_record ORDER BY id';
      const recordColumns: string[] = ['id', 'task_id', 'local_date', 'actual_quantity'];
      const tasksBefore: string = await rowsText(opened, taskSql, taskColumns);
      const recordsBefore: string = await rowsText(opened, recordSql, recordColumns);
      await prepareDatabase(opened, new UuidGenerator());
      expect(await rowsText(opened, "SELECT value FROM app_meta WHERE key = 'schema_version'", ['value'])).assertEqual('3');
      expect(await rowsText(opened, "SELECT value FROM app_meta WHERE key = 'dataset_id'", ['value'])).assertEqual('old-dataset');
      expect(await rowsText(opened, taskSql, taskColumns)).assertEqual(tasksBefore);
      expect(await rowsText(opened, recordSql, recordColumns)).assertEqual(recordsBefore);
      const services = new AppServices(new SerialDatabase(opened), backupFilesDir);
      await services.tasks.updateDetails('T1', { name: '念佛', unit: '声', longGoal: 20000, baselineQuantity: 0 });
      expect(await rowsText(opened, 'SELECT long_goal FROM task_long_goal_history', ['long_goal'])).assertEqual('10000');
      await services.notes.setNote('2026-03-01', '愿诸众生安乐');
      expect(await rowsText(opened, 'SELECT content FROM daily_note', ['content'])).assertEqual('愿诸众生安乐');
    });

    // 版本 2 → 3 迁移在 ArkData 上执行：保留原有任务、长期目标历史与记录，同时开启周期/暂停/备注三张新表。
    it('versionTwoDatabaseMigratesToV3OnArkData', 0, async (): Promise<void> => {
      const opened = await RdbDatabase.open(context, TEST_DB);
      db = opened;
      await opened.run('PRAGMA foreign_keys = ON');
      for (const statement of SCHEMA_V2_STATEMENTS) await opened.run(statement);
      await opened.run("INSERT INTO app_meta(key, value) VALUES ('dataset_id', 'v2-dataset')");
      await opened.run("INSERT INTO task(id, kind, name, unit, active_from, long_goal, created_at_ms, updated_at_ms) " +
        "VALUES ('T1', 'COUNT', '念佛', '声', '2026-01-01', 20000, 1, 2)");
      await opened.run("INSERT INTO task_goal_version VALUES ('G1', 'T1', '2026-01-01', 1000, '[]', 1)");
      await opened.run("INSERT INTO task_long_goal_history VALUES ('H1', 'T1', 10000, '2026-02-01', 2)");
      await opened.run("INSERT INTO daily_record(id, task_id, local_date, mode, actual_quantity, created_at_ms, updated_at_ms) " +
        "VALUES ('R1', 'T1', '2026-03-01', 'DIRECT', 1200, 1, 1)");
      await prepareDatabase(opened, new UuidGenerator());
      expect(await rowsText(opened, "SELECT value FROM app_meta WHERE key = 'schema_version'", ['value'])).assertEqual('3');
      expect(await rowsText(opened, "SELECT value FROM app_meta WHERE key = 'dataset_id'", ['value'])).assertEqual('v2-dataset');
      expect(await rowsText(opened, 'SELECT long_goal FROM task_long_goal_history', ['long_goal'])).assertEqual('10000');
      const services = new AppServices(new SerialDatabase(opened), backupFilesDir);
      await services.tasks.changeSchedule('T1', { kind: 'WEEKLY', weekdays: [1, 3, 5] }, 'TODAY');
      expect(await rowsText(opened, 'SELECT schedule_json FROM task_schedule_version', ['schedule_json']))
        .assertEqual('{"kind":"WEEKLY","weekdays":[1,3,5]}');
    });

    it('taskWithNewScriptureIsAtomicAndLocksTheScripture', 0, async (): Promise<void> => {
      const opened = await open();
      const ids = new UuidGenerator();
      const settings = new SettingsService(opened, clock);
      const scriptures = new ScriptureService(opened, ids, clock);
      const tasks = new TaskService(opened, ids, clock, settings);
      const failed = await violationCode((): Promise<string> =>
        tasks.createTask(newTask(definition('SEQUENTIAL', 8), '2026-11-05', null, scriptureSpec(8))));
      expect(failed).assertEqual('BASELINE_PROGRESS_OUT_OF_RANGE');
      expect((await scriptures.listScriptures()).length).assertEqual(0);
      const taskId = await tasks.createTask(newTask(definition('SEQUENTIAL', 3), '2026-11-05', 2, scriptureSpec(8)));
      const listed = await scriptures.listScriptures();
      expect(listed.length).assertEqual(1);
      expect(listed[0].locked).assertTrue();
      const view: TaskView = await tasks.getTask(taskId);
      expect(view.task.definition.scriptureId).assertEqual(listed[0].scripture.id);
      const locked = await violationCode((): Promise<void> => scriptures.updateScripture(listed[0].scripture.id, scriptureSpec(7)));
      expect(locked).assertEqual('SCRIPTURE_LOCKED');
    });

    it('goalAndLifecycleChangesApply', 0, async (): Promise<void> => {
      const opened = await open();
      const settings = new SettingsService(opened, clock);
      const tasks = new TaskService(opened, new UuidGenerator(), clock, settings);
      const id = await tasks.createTask(newTask(definition('COUNT', 0), '2026-10-01', 300, null));
      await tasks.changeGoal(id, { dailyTarget: 500, subtasks: [] }, 'TOMORROW');
      await tasks.changeActiveFrom(id, '2026-09-20');
      await tasks.archiveTask(id, '2026-11-05');
      const view: TaskView = await tasks.getTask(id);
      expect(view.task.activeFrom).assertEqual('2026-09-20');
      expect(view.task.archivedFrom).assertEqual('2026-11-05');
      expect(view.goals.length).assertEqual(2);
      expect(view.goals[0].effectiveFrom).assertEqual('2026-09-20');
      expect(view.goals[1].effectiveFrom).assertEqual('2026-11-06');
      await tasks.unarchiveTask(id);
      await tasks.deleteTask(id);
      expect(await violationCode((): Promise<TaskView> => tasks.getTask(id))).assertEqual('TASK_NOT_FOUND');
    });

    it('dailyRecordReplacesModesAndRefusesStaleVersions', 0, async (): Promise<void> => {
      const opened = await open();
      const ids = new UuidGenerator();
      const settings = new SettingsService(opened, clock);
      const tasks = new TaskService(opened, ids, clock, settings);
      const records = new DailyRecordService(opened, ids, clock, settings);
      const plan: SubtaskInput[] = [{ key: null, name: '早课', target: 200 }, { key: null, name: '晚课', target: 300 }];
      const create: NewTask = {
        definition: definition('COUNT', 0),
        activeFrom: '2026-11-01',
        goal: { dailyTarget: 500, subtasks: plan },
        newScripture: null,
      };
      const id = await tasks.createTask(create);
      const keys = (await tasks.getTask(id)).goals[0].subtasks;
      const recordSql = 'SELECT mode, actual_quantity, row_revision FROM daily_record';
      const detailSql = 'SELECT title_snapshot, actual_quantity FROM daily_subtask_detail ORDER BY actual_quantity';

      await records.setDailyQuantity(recordTarget(id, null), 450);
      await records.setDailyQuantity(recordTarget(id, null), 450);
      expect(await rowsText(opened, recordSql, ['mode', 'actual_quantity', 'row_revision'])).assertEqual('DIRECT/450/1');

      const first = await records.getDailyRecord(id, '2026-11-05');
      const firstVersion: RowVersion | null = first === null ? null : first.version;
      const split: SubtaskValue[] = [{ key: keys[0].key, quantity: 200 }, { key: keys[1].key, quantity: 120 }];
      await records.replaceDailySubtasks(recordTarget(id, firstVersion), split);
      expect(await rowsText(opened, recordSql, ['mode', 'actual_quantity', 'row_revision'])).assertEqual('SUBTASK/null/2');
      expect(await rowsText(opened, detailSql, ['title_snapshot', 'actual_quantity'])).assertEqual('晚课/120;早课/200');

      const stale = await violationCode(async (): Promise<void> => {
        await records.setDailyQuantity(recordTarget(id, firstVersion), 600);
      });
      expect(stale).assertEqual('STALE_RECORD');

      const second = await records.getDailyRecord(id, '2026-11-05');
      await records.setDailyQuantity(recordTarget(id, second === null ? null : second.version), 450);
      expect(await rowsText(opened, recordSql, ['mode', 'actual_quantity', 'row_revision'])).assertEqual('DIRECT/450/3');
      expect(await rowsText(opened, detailSql, ['title_snapshot', 'actual_quantity'])).assertEqual('');

      const third = await records.getDailyRecord(id, '2026-11-05');
      await records.deleteDailyRecord(recordTarget(id, third === null ? null : third.version));
      expect(await rowsText(opened, recordSql, ['mode', 'actual_quantity', 'row_revision'])).assertEqual('');
    });

    it('freeChapterDayIsReplacedAndRefusesStaleVersions', 0, async (): Promise<void> => {
      const opened = await open();
      const ids = new UuidGenerator();
      const settings = new SettingsService(opened, clock);
      const scriptures = new ScriptureService(opened, ids, clock);
      const freeDays = new FreeChapterService(opened, ids, clock, settings);
      const scriptureId = await scriptures.createScripture(scriptureSpec(8));
      const itemSql = 'SELECT c.ordinal, i.repeat_count FROM free_chapter_item i JOIN scripture_chapter c ON c.id = i.chapter_id ORDER BY c.ordinal';
      const chapters = (await scriptures.getScripture(scriptureId)).scripture.chapters;

      const first: FreeItemInput[] = [{ chapterId: chapters[2].id, repeatCount: 2 }, { chapterId: chapters[0].id, repeatCount: 1 }];
      await freeDays.replaceFreeChapterDay(freeTarget(scriptureId, null), first);
      expect(await rowsText(opened, itemSql, ['ordinal', 'repeat_count'])).assertEqual('1/1;3/2');

      const view = await freeDays.getFreeChapterDay(scriptureId, '2026-11-05');
      const firstVersion: RowVersion | null = view === null ? null : view.version;
      const second: FreeItemInput[] = [{ chapterId: chapters[1].id, repeatCount: 3 }];
      await freeDays.replaceFreeChapterDay(freeTarget(scriptureId, firstVersion), second);
      expect(await rowsText(opened, itemSql, ['ordinal', 'repeat_count'])).assertEqual('2/3');

      const conflicting: FreeItemInput[] = [{ chapterId: chapters[1].id, repeatCount: 4 }];
      const stale = await violationCode((): Promise<void> => freeDays.replaceFreeChapterDay(freeTarget(scriptureId, firstVersion), conflicting));
      expect(stale).assertEqual('STALE_RECORD');
      expect(await rowsText(opened, itemSql, ['ordinal', 'repeat_count'])).assertEqual('2/3');

      const latest = await freeDays.getFreeChapterDay(scriptureId, '2026-11-05');
      const cleared: FreeItemInput[] = [];
      await freeDays.replaceFreeChapterDay(freeTarget(scriptureId, latest === null ? null : latest.version), cleared);
      expect(await rowsText(opened, itemSql, ['ordinal', 'repeat_count'])).assertEqual('');
      expect(await rowsText(opened, 'SELECT id FROM free_chapter_day', ['id'])).assertEqual('');
    });

    it('sequenceEditsArePreviewedThenConfirmed', 0, async (): Promise<void> => {
      const opened = await open();
      const ids = new UuidGenerator();
      const settings = new SettingsService(opened, clock);
      const tasks = new TaskService(opened, ids, clock, settings);
      const sequences = new SequenceService(opened, ids, clock, settings);
      const id = await tasks.createTask(newTask(definition('SEQUENTIAL', 0), '2026-11-01', null, scriptureSpec(8)));
      const sql = 'SELECT local_date, actual_quantity, seq_confirmed_start_ordinal, row_revision FROM daily_record ORDER BY local_date';
      const columns: string[] = ['local_date', 'actual_quantity', 'seq_confirmed_start_ordinal', 'row_revision'];

      await sequences.confirmEdit(await sequences.previewDay(id, '2026-11-02', 3), false);
      const second = await sequences.previewDay(id, '2026-11-03', 6);
      await sequences.confirmEdit(second, false);
      expect(second.impact.after.totalBooks).assertEqual(1);
      expect(second.impact.after.nextChapter).assertEqual(2);
      expect(await rowsText(opened, sql, columns)).assertEqual('2026-11-02/3/1/1;2026-11-03/6/4/1');

      const backfill = await sequences.previewDay(id, '2026-11-01', 2);
      const competing = await sequences.previewDay(id, '2026-11-01', 5);
      expect(backfill.impact.requiresReaffirmation).assertTrue();
      const refused = await violationCode((): Promise<void> => sequences.confirmEdit(backfill, false));
      expect(refused).assertEqual('REAFFIRMATION_REQUIRED');
      await sequences.confirmEdit(backfill, true);
      expect(await rowsText(opened, sql, columns)).assertEqual('2026-11-01/2/1/1;2026-11-02/3/3/2;2026-11-03/6/6/2');

      const stale = await violationCode((): Promise<void> => sequences.confirmEdit(competing, true));
      expect(stale).assertEqual('STALE_PREVIEW');
      expect(await rowsText(opened, sql, columns)).assertEqual('2026-11-01/2/1/1;2026-11-02/3/3/2;2026-11-03/6/6/2');
    });

    it('dayViewCombinesTasksRecordsAndFreeDays', 0, async (): Promise<void> => {
      const opened = await open();
      const ids = new UuidGenerator();
      const settings = new SettingsService(opened, clock);
      const tasks = new TaskService(opened, ids, clock, settings);
      const scriptures = new ScriptureService(opened, ids, clock);
      const records = new DailyRecordService(opened, ids, clock, settings);
      const freeDays = new FreeChapterService(opened, ids, clock, settings);
      const sequences = new SequenceService(opened, ids, clock, settings);
      const days = new DayQueryService(opened, settings, systemLunarPort);
      const chant = await tasks.createTask(newTask(definition('COUNT', 0), '2026-11-01', 500, null));
      const reading = await tasks.createTask(newTask(definition('SEQUENTIAL', 0), '2026-11-01', null, scriptureSpec(8)));
      const scriptureId = (await tasks.getTask(reading)).task.definition.scriptureId as string;
      const chapters = (await scriptures.getScripture(scriptureId)).scripture.chapters;

      await records.setDailyQuantity(recordTarget(chant, null), 700);
      await sequences.confirmEdit(await sequences.previewDay(reading, '2026-11-05', 3), false);
      const items: FreeItemInput[] = [{ chapterId: chapters[5].id, repeatCount: 2 }];
      await freeDays.replaceFreeChapterDay(freeTarget(scriptureId, null), items);
      const earlier: FreeDayTarget = { scriptureId: scriptureId, date: '2026-11-04', expected: null };
      await freeDays.replaceFreeChapterDay(earlier, items);

      const view = await days.dayView('2026-11-05');
      expect(view.tasks.map((task): string => `${task.name}/${task.status}/${task.actual}`).join(';'))
        .assertEqual('念佛/REACHED/700;法华经/RECORDED/3');
      const sequence = view.tasks[1].sequence;
      expect(sequence === null ? '' : `${sequence.nextChapter}/${sequence.nextChapterTitle}/${sequence.conflicts.length}`)
        .assertEqual('4/第4品/0');
      expect(view.freeDays.map((day): string => `${day.instances}/${day.items[0].title}`).join(';')).assertEqual('2/第6品');
      expect(`${view.summary.recorded}/${view.summary.total}/${view.summary.reached}/${view.summary.targeted}`).assertEqual('2/2/1/1');
      expect((await days.recordedDates('2026-11-01', '2026-11-05')).join(',')).assertEqual('2026-11-04,2026-11-05');
    });

    it('statsOverviewCountsDaysTotalsAndChapterSources', 0, async (): Promise<void> => {
      const opened = await open();
      const ids = new UuidGenerator();
      const settings = new SettingsService(opened, clock);
      const tasks = new TaskService(opened, ids, clock, settings);
      const scriptures = new ScriptureService(opened, ids, clock);
      const records = new DailyRecordService(opened, ids, clock, settings);
      const freeDays = new FreeChapterService(opened, ids, clock, settings);
      const sequences = new SequenceService(opened, ids, clock, settings);
      const stats = new StatsService(opened, settings, systemLunarPort);
      const chant = await tasks.createTask(newTask(definition('COUNT', 0), '2026-11-01', 500, null));
      const reading = await tasks.createTask(newTask(definition('SEQUENTIAL', 0), '2026-11-01', null, scriptureSpec(8)));
      const scriptureId = (await tasks.getTask(reading)).task.definition.scriptureId as string;
      const chapters = (await scriptures.getScripture(scriptureId)).scripture.chapters;

      await records.setDailyQuantity(recordTarget(chant, null), 700);
      await sequences.confirmEdit(await sequences.previewDay(reading, '2026-11-05', 8), false);
      const items: FreeItemInput[] = [{ chapterId: chapters[0].id, repeatCount: 2 }];
      await freeDays.replaceFreeChapterDay(freeTarget(scriptureId, null), items);

      const view = await stats.overview();
      expect(`${view.recordedDays}/${view.reachedDays}`).assertEqual('1/1');
      expect(view.tasks.map((task): string => `${task.name}/${task.total}`).join(';')).assertEqual('念佛/700;法华经/1');
      const sequence = view.tasks[1].sequence;
      expect(sequence === null ? '' : sequence.completions.map((done): string => `${done.book}@${done.date}`).join(','))
        .assertEqual('1@2026-11-05');
      const first = view.scriptures[0].chapters[0];
      expect(`${first.sequential}/${first.fixed}/${first.free}/${first.total}/${view.scriptures[0].freeInstances}`).assertEqual('1/0/2/3/2');
    });

    it('backupFileRoundTripRestoresOverviewIntoFreshDatabase', 0, async (): Promise<void> => {
      if (!fileIo.accessSync(backupFilesDir)) fileIo.mkdirSync(backupFilesDir, true);
      const source = new AppServices(new SerialDatabase(await open()), backupFilesDir);
      const today = await source.settings.today();
      const chant = await source.tasks.createTask(newTask(definition('COUNT', 0), today, 500, null));
      const reading = await source.tasks.createTask(newTask(definition('SEQUENTIAL', 0), today, null, scriptureSpec(8)));
      const scriptureId = (await source.tasks.getTask(reading)).task.definition.scriptureId as string;
      const chapters = (await source.scriptures.getScripture(scriptureId)).scripture.chapters;
      const record: RecordTarget = { taskId: chant, date: today, expected: null };
      await source.records.setDailyQuantity(record, 700);
      await source.sequences.confirmEdit(await source.sequences.previewDay(reading, today, 8), false);
      const items: FreeItemInput[] = [{ chapterId: chapters[0].id, repeatCount: 2 }];
      const free: FreeDayTarget = { scriptureId: scriptureId, date: today, expected: null };
      await source.freeDays.replaceFreeChapterDay(free, items);
      await source.settings.setColorMode('DARK');
      const expected = canonicalJson(await source.stats.overview());
      const exportedAt = '2026-11-08T10:20:00+08:00';
      const text = await source.backups.exportBackup(exportedAt);
      const path = `${backupFilesDir}/roundtrip.json`;
      try {
        // 使用真实文件端口，避免只验证内存文本往返而漏掉设备读写与摘要实现。
        await source.backupStore.writeUserFile(path, text);
        const stored = await source.backupStore.readUserFile(path);
        expect(stored).assertEqual(text);
        expect((await source.backups.inspect(stored)).recordCount).assertEqual(3);
        const opened = await RdbDatabase.open(context, RESTORE_DB);
        restoreDb = opened;
        await prepareDatabase(opened, new UuidGenerator());
        const target = new AppServices(new SerialDatabase(opened), backupFilesDir);
        expect((await target.stats.overview()).tasks.length).assertEqual(0);
        await target.backups.restore(stored);
        expect(canonicalJson(await target.stats.overview())).assertEqual(expected);
        expect(await target.backups.exportBackup(exportedAt)).assertEqual(text);
      } finally {
        if (fileIo.accessSync(path)) fileIo.unlinkSync(path);
      }
    });

    it('systemBackupPublishesAndRestoresIntoFreshDatabase', 0, async (): Promise<void> => {
      const filesDir = context.getApplicationContext().filesDir;
      hilog.info(0x0000, 'NianjiTest', 'system backup application filesDir: %{public}s', filesDir);
      expect(filesDir.startsWith('/data/storage/el2/base/files')).assertTrue();
      // 所有导出、恢复输入及恢复前快照均限制在测试根目录，绝不使用正式系统备份目录。
      const testRoot = `${filesDir}/uitest-system-backup-${Date.now()}`;
      expect(fileIo.accessSync(testRoot)).assertFalse();
      try {
        fileIo.mkdirSync(testRoot, true);
        const source = new AppServices(new SerialDatabase(await open()), `${testRoot}/source`);
        const today = await source.settings.today();
        const chant = await source.tasks.createTask(newTask(definition('COUNT', 0), today, 500, null));
        const reading = await source.tasks.createTask(newTask(definition('SEQUENTIAL', 0), today, null, scriptureSpec(8)));
        const record: RecordTarget = { taskId: chant, date: today, expected: null };
        await source.records.setDailyQuantity(record, 700);
        await source.sequences.confirmEdit(await source.sequences.previewDay(reading, today, 8), false);
        const expected = canonicalJson(await source.stats.overview());
        // 清理失败也必须使测试失败，不能让编排内部的日志回调掩盖错误。
        const failOnError = (error: Error): void => { throw error as Error; };
        const sourceBackup = new SystemBackup(source.backups, new SystemBackupDir(testRoot),
          clock, systemRestoreNoticeText, failOnError);
        await sourceBackup.refreshExport();
        const published = `${testRoot}/system-backup/nianji-backup.json`;
        expect(fileIo.accessSync(published)).assertTrue();
        expect(fileIo.listFileSync(`${testRoot}/system-backup`).join(',')).assertEqual('nianji-backup.json');
        expect(fileIo.listFileSync(`${testRoot}/system-staging`).length).assertEqual(0);

        // 模拟扩展只搬文件；第二个数据库仍由应用服务完成校验和恢复。
        fileIo.mkdirSync(`${testRoot}/system-restore`, true);
        const incoming = `${testRoot}/system-restore/incoming.json`;
        fileIo.copyFileSync(published, incoming);
        expect(fileIo.accessSync(incoming)).assertTrue();
        const opened = await RdbDatabase.open(context, RESTORE_DB);
        restoreDb = opened;
        await prepareDatabase(opened, new UuidGenerator());
        const target = new AppServices(new SerialDatabase(opened), `${testRoot}/target`);
        expect((await target.stats.overview()).tasks.length).assertEqual(0);
        expect(await target.backups.readSystemRestoreNotice()).assertNull();
        const targetBackup = new SystemBackup(target.backups, new SystemBackupDir(testRoot),
          clock, systemRestoreNoticeText, failOnError);
        await targetBackup.importIncoming();
        expect(canonicalJson(await target.stats.overview())).assertEqual(expected);
        expect(fileIo.accessSync(incoming)).assertFalse();
        // 当前持久化协议用 SUCCESS 表示“已恢复”，经服务从第二个库读取确认。
        const notice = await target.backups.readSystemRestoreNotice();
        expect(notice === null ? '' : notice.kind).assertEqual('SUCCESS');
        expect(notice === null ? '' : notice.text).assertEqual(systemRestoreNoticeText('SUCCESS', null));
      } finally {
        if (fileIo.accessSync(testRoot)) fileIo.rmdirSync(testRoot);
      }
    });

    it('backupInspectRejectsOneChangedByteWithoutChangingAnyDatabaseRow', 0, async (): Promise<void> => {
      const services = new AppServices(new SerialDatabase(await open()), backupFilesDir);
      const today = await services.settings.today();
      const taskId = await services.tasks.createTask(newTask(definition('COUNT', 0), today, 500, null));
      const record: RecordTarget = { taskId: taskId, date: today, expected: null };
      await services.records.setDailyQuantity(record, 700);
      await services.settings.setColorMode('DARK');
      await services.backups.markExported('2026-11-08T10:00:00+08:00');
      const exportedAt = '2026-11-08T10:20:00+08:00';
      const before = await services.backups.exportBackup(exportedAt);
      const metaBefore = await rowsText(db as RdbDatabase, 'SELECT key, value FROM app_meta ORDER BY key', ['key', 'value']);
      const marker = '"actual_quantity":700';
      const index = before.indexOf(marker);
      expect(index >= 0).assertTrue();
      const offset = index + marker.length - 1;
      // 只替换一个 ASCII 字节，JSON 与字段类型仍合法，必须由摘要核对拒绝。
      const damaged = before.slice(0, offset) + '1' + before.slice(offset + 1);
      expect(await violationCode((): Promise<BackupSummary> => services.backups.inspect(damaged))).assertEqual('BACKUP_DAMAGED');
      expect(await services.backups.exportBackup(exportedAt)).assertEqual(before);
      expect(await rowsText(db as RdbDatabase, 'SELECT key, value FROM app_meta ORDER BY key', ['key', 'value'])).assertEqual(metaBefore);
    });

    // 服务在事务前先读设置，同时发出时谁先进事务不确定：并发阶段只断言都成功，保存后的结果之后依次读出。
    it('callsMadeTogetherAllSucceedThroughTheQueue', 0, async (): Promise<void> => {
      const serial = new SerialDatabase(await open());
      const ids = new UuidGenerator();
      const settings = new SettingsService(serial, clock);
      const tasks = new TaskService(serial, ids, clock, settings);
      const records = new DailyRecordService(serial, ids, clock, settings);
      const days = new DayQueryService(serial, settings, systemLunarPort);
      const stats = new StatsService(serial, settings, systemLunarPort);
      const taskId = await tasks.createTask(newTask(definition('COUNT', 0), '2026-11-05', 500, null));
      const results = await Promise.all([
        days.dayView('2026-11-05').then((): string => 'view'),
        records.setDailyQuantity(recordTarget(taskId, null), 500).then((): string => 'saved'),
        stats.overview().then((): string => 'stats'),
        stats.savedTotal(taskId).then((): string => 'total'),
      ]);
      expect(results.join(',')).assertEqual('view,saved,stats,total');
      expect(await stats.savedTotal(taskId)).assertEqual(500);
      expect((await days.dayView('2026-11-05')).tasks[0].actual).assertEqual(500);
    });

    it('schedulePauseNoteAndReviewWorkOnArkData', 0, async (): Promise<void> => {
      const opened = await open();
      const ids = new UuidGenerator();
      const settings = new SettingsService(opened, clock);
      const tasks = new TaskService(opened, ids, clock, settings);
      const records = new DailyRecordService(opened, ids, clock, settings);
      const notes = new DailyNoteService(opened, clock, settings);
      const days = new DayQueryService(opened, settings, systemLunarPort);
      const reviews = new ReviewService(opened, settings, systemLunarPort);

      // 2026-11-05 为周四（weekday=4）；设为每周一三五，当天不在计划内。
      const spec: NewTask = {
        definition: definition('COUNT', 0),
        activeFrom: '2026-11-01',
        goal: { dailyTarget: 500, subtasks: [] },
        newScripture: null,
        schedule: { kind: 'WEEKLY', weekdays: [1, 3, 5] },
      };
      const id = await tasks.createTask(spec);
      const before = await days.dayView('2026-11-05');
      expect(before.tasks[0].planned).assertFalse();
      expect(before.tasks[0].offPlanReason).assertEqual('SCHEDULE');
      expect(before.summary.total).assertEqual(0);

      // 暂停后恢复，写当天备注并记一笔（11-04 为周三计划日）
      await tasks.pauseTask(id, '2026-11-05', '2026-11-10');
      expect((await days.dayView('2026-11-05')).tasks[0].offPlanReason).assertEqual('PAUSED');
      await tasks.resumeTask(id);
      const wed: RecordTarget = { taskId: id, date: '2026-11-04', expected: null };
      await records.setDailyQuantity(wed, 600);
      await notes.setNote('2026-11-04', '愿以此功德普及于一切');

      const review = await reviews.rangeReview('2026-11-01', '2026-11-05');
      expect(review.recordedDays).assertEqual(1);
      expect(review.reachedDays).assertEqual(1);
      expect(review.tasks.length).assertEqual(1);
      expect(review.tasks[0].total).assertEqual(600);
      expect(review.notes.length).assertEqual(1);
      expect(review.notes[0].content).assertEqual('愿以此功德普及于一切');
    });
  });
}
