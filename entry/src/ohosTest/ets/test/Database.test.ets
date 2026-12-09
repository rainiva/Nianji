import { describe, it, expect, beforeEach, afterEach } from '@ohos/hypium';
import { relationalStore } from '@kit.ArkData';
import type { common } from '@kit.AbilityKit';
import { RdbDatabase } from '../../../main/ets/infrastructure/RdbDatabase';
import { UuidGenerator } from '../../../main/ets/infrastructure/UuidGenerator';
import { prepareDatabase } from '../../../main/ets/application/DatabaseSetup';
import { SqlConstraintError } from '../../../main/ets/application/SqlPort';
import type { SqlExecutor } from '../../../main/ets/application/SqlPort';
import { SCHEMA_VERSION } from '../../../main/ets/domain/Schema';
import { practiceToday } from '../../../main/ets/application/SettingsService';
import { ReadOnlyRdbDatabase } from '../../../main/ets/infrastructure/ReadOnlyRdbDatabase';
import { systemLunarPort } from '../../../main/ets/infrastructure/LunarCalendar';
import { clockReading, SystemClock } from '../../../main/ets/infrastructure/SystemClock';
import { loadWidget, type WidgetSnapshot } from '../../../main/ets/presentation/WidgetView';

const TEST_DB: string = 'nianji-test.db';
const INSERT_RECORD: string =
  "INSERT INTO daily_record(id,task_id,local_date,mode,actual_quantity,created_at_ms,updated_at_ms) VALUES (?,'T',?,'DIRECT',?,1,1)";

async function rejectsWithConstraint(action: () => Promise<void>): Promise<boolean> {
  try {
    await action();
    return false;
  } catch (error) {
    return error instanceof SqlConstraintError;
  }
}

async function seed(db: RdbDatabase): Promise<void> {
  await db.run("INSERT INTO scripture(id,title,chapter_count,created_at_ms) VALUES ('S1','测试经',8,1)");
  await db.run("INSERT INTO scripture(id,title,chapter_count,created_at_ms) VALUES ('S2','另一经',2,1)");
  await db.run("INSERT INTO scripture_chapter VALUES ('C3','S1',3,'第3品')");
  await db.run("INSERT INTO scripture_chapter VALUES ('X1','S2',1,'第1品')");
  await db.run("INSERT INTO task(id,kind,name,unit,active_from,created_at_ms,updated_at_ms) VALUES ('T','COUNT','念佛','声','2026-11-01',1,1)");
}

async function recordCount(db: RdbDatabase): Promise<number> {
  const rows = await db.query('SELECT COUNT(*) AS n FROM daily_record');
  return Number(rows[0]['n']);
}

export default function databaseTests(context: common.UIAbilityContext): void {
  describe('ArkDataVerification', (): void => {
    let db: RdbDatabase | undefined;

    // ArkTS 不支持嵌套函数声明，用箭头函数。
    const open = async (): Promise<RdbDatabase> => {
      const opened = await RdbDatabase.open(context, TEST_DB);
      db = opened;
      await prepareDatabase(opened, new UuidGenerator());
      return opened;
    };

    beforeEach(async (): Promise<void> => {
      await relationalStore.deleteRdbStore(context, TEST_DB);
    });

    afterEach(async (): Promise<void> => {
      if (db !== undefined) await db.close();
      db = undefined;
      await relationalStore.deleteRdbStore(context, TEST_DB);
    });

    // 桌面卡片的只读连接（ADR-032）：与应用连接同时开着时读到刚写入的记录；两张卡同时刷新不互相冲突；版本不符或没有库时不读。
    it('readOnlyConnectionReadsTheCardAndRefusesAnotherSchema', 0, async (): Promise<void> => {
      const writer = await open();
      await seed(writer);
      await writer.run("INSERT INTO task_goal_version VALUES ('G1','T','2026-11-01',10,'[]',1)");
      const today = await practiceToday(writer, new SystemClock());
      await writer.run(INSERT_RECORD, ['R1', today, 5]);
      const reader = await ReadOnlyRdbDatabase.open(context, TEST_DB);
      expect(reader === null).assertFalse();
      const cards: WidgetSnapshot[] = await Promise.all([
        loadWidget(reader as ReadOnlyRdbDatabase, clockReading(), systemLunarPort),
        loadWidget(reader as ReadOnlyRdbDatabase, clockReading(), systemLunarPort)]);
      for (const snapshot of cards) {
        expect(snapshot.card.countText).assertEqual('1/1');
        expect(snapshot.card.rows[0].name).assertEqual('念佛');
        expect(snapshot.card.rows[0].valueText).assertEqual('5');
      }
      await writer.run(INSERT_RECORD, ['R2', '2026-11-02', 6]);
      expect((await loadWidget(reader as ReadOnlyRdbDatabase, clockReading(), systemLunarPort)).card.countText).assertEqual('1/1');
      await (reader as ReadOnlyRdbDatabase).close();
      await writer.run("UPDATE app_meta SET value = '999' WHERE key = 'schema_version'");
      expect(await ReadOnlyRdbDatabase.open(context, TEST_DB) === null).assertTrue();
      const missing = 'nianji-test-missing.db';
      await relationalStore.deleteRdbStore(context, missing);
      expect(await ReadOnlyRdbDatabase.open(context, missing) === null).assertTrue();
      await relationalStore.deleteRdbStore(context, missing);
    });

    it('prepareCreatesSchemaAndEnablesForeignKeys', 0, async (): Promise<void> => {
      const opened = await open();
      const version = await opened.query("SELECT value FROM app_meta WHERE key = 'schema_version'");
      expect(String(version[0]['value'])).assertEqual(String(SCHEMA_VERSION));
      const dataset = await opened.query("SELECT value FROM app_meta WHERE key = 'dataset_id'");
      expect(dataset.length).assertEqual(1);
      const rejected = await rejectsWithConstraint((): Promise<void> => opened.run(
        "INSERT INTO task_goal_version VALUES ('G','missing-task','2026-11-05',500,'[]',1)"));
      expect(rejected).assertTrue();
    });

    it('prepareIsRepeatableAndKeepsDatasetId', 0, async (): Promise<void> => {
      const opened = await open();
      const before = await opened.query("SELECT value FROM app_meta WHERE key = 'dataset_id'");
      await prepareDatabase(opened, new UuidGenerator());
      const after = await opened.query("SELECT value FROM app_meta WHERE key = 'dataset_id'");
      expect(String(after[0]['value'])).assertEqual(String(before[0]['value']));
    });

    it('dateCheckRejectsImpossibleDates', 0, async (): Promise<void> => {
      const opened = await open();
      await seed(opened);
      const rejected = await rejectsWithConstraint((): Promise<void> => opened.run(INSERT_RECORD, ['R1', '2026-02-30', 5]));
      expect(rejected).assertTrue();
      await opened.run(INSERT_RECORD, ['R2', '2024-02-29', 5]);
      expect(await recordCount(opened)).assertEqual(1);
    });

    it('compositeForeignKeyRejectsChapterOfAnotherScripture', 0, async (): Promise<void> => {
      const opened = await open();
      await seed(opened);
      const rejected = await rejectsWithConstraint((): Promise<void> => opened.run(
        "INSERT INTO task(id,kind,name,unit,scripture_id,fixed_chapter_id,active_from,created_at_ms,updated_at_ms) VALUES ('BAD','COUNT','错','次','S2','C3','2026-11-01',1,1)"));
      expect(rejected).assertTrue();
    });

    it('uniqueTaskDayIsEnforced', 0, async (): Promise<void> => {
      const opened = await open();
      await seed(opened);
      await opened.run(INSERT_RECORD, ['R1', '2026-11-05', 320]);
      const rejected = await rejectsWithConstraint((): Promise<void> => opened.run(INSERT_RECORD, ['R2', '2026-11-05', 500]));
      expect(rejected).assertTrue();
    });

    // 连续插入后核对 UPDATE/DELETE 计数：若实现误把 INSERT 的行号当计数，这里会暴露。
    it('updateReportsAffectedRowsAfterConsecutiveInserts', 0, async (): Promise<void> => {
      const opened = await open();
      await seed(opened);
      await opened.run(INSERT_RECORD, ['R1', '2026-11-04', 300]);
      await opened.run(INSERT_RECORD, ['R2', '2026-11-05', 320]);
      const first = await opened.update(
        "UPDATE daily_record SET actual_quantity = 500, row_revision = row_revision + 1 WHERE id = 'R2' AND row_revision = ?", [1]);
      const stale = await opened.update("UPDATE daily_record SET actual_quantity = 999 WHERE id = 'R2' AND row_revision = ?", [1]);
      const deleted = await opened.update('DELETE FROM daily_record');
      const none = await opened.update('DELETE FROM daily_record');
      expect(first).assertEqual(1);
      expect(stale).assertEqual(0);
      expect(deleted).assertEqual(2);
      expect(none).assertEqual(0);
    });

    it('foreignKeysAreEnforcedInsideTransactions', 0, async (): Promise<void> => {
      const opened = await open();
      let caught: Object | undefined = undefined;
      try {
        await opened.transaction(async (tx: SqlExecutor): Promise<void> => {
          await tx.run("INSERT INTO task_goal_version VALUES ('G','missing-task','2026-11-05',500,'[]',1)");
        });
      } catch (error) {
        caught = error as Object;
      }
      expect(caught instanceof SqlConstraintError).assertTrue();
      const rows = await opened.query("SELECT COUNT(*) AS n FROM task_goal_version WHERE id = 'G'");
      expect(Number(rows[0]['n'])).assertEqual(0);
    });

    it('failedTransactionRollsBackAndRethrowsOriginalError', 0, async (): Promise<void> => {
      const opened = await open();
      await seed(opened);
      const failure = new Error('STOP');
      let caught: Object | undefined = undefined;
      try {
        await opened.transaction(async (tx: SqlExecutor): Promise<void> => {
          await tx.run(INSERT_RECORD, ['R1', '2026-11-05', 320]);
          throw failure;
        });
      } catch (error) {
        caught = error as Object;
      }
      expect(caught === failure).assertTrue();
      expect(await recordCount(opened)).assertEqual(0);
    });

    it('deletingParentWithChildrenIsRestricted', 0, async (): Promise<void> => {
      const opened = await open();
      await seed(opened);
      await opened.run("INSERT INTO daily_record(id,task_id,local_date,mode,created_at_ms,updated_at_ms) VALUES ('RS','T','2026-11-06','SUBTASK',1,1)");
      await opened.run("INSERT INTO daily_subtask_detail VALUES ('RS','morning','早课',200)");
      const direct = await rejectsWithConstraint((): Promise<void> => opened.run("DELETE FROM daily_record WHERE id = 'RS'"));
      let caught: Object | undefined = undefined;
      try {
        await opened.transaction(async (tx: SqlExecutor): Promise<void> => {
          await tx.run("DELETE FROM daily_record WHERE id = 'RS'");
        });
      } catch (error) {
        caught = error as Object;
      }
      expect(direct).assertTrue();
      expect(caught instanceof SqlConstraintError).assertTrue();
      expect(await recordCount(opened)).assertEqual(1);
    });

    it('readOnlyTransactionSkipsTheForeignKeyCheckButWritesStillDo', 0, async (): Promise<void> => {
      const opened = await open();
      await seed(opened);
      await opened.run(INSERT_RECORD, ['R1', '2026-11-05', 320]);
      const readCount = await opened.read(async (q): Promise<number> => {
        const rows = await q.query('SELECT COUNT(*) AS n FROM daily_record');
        return Number(rows[0]['n']);
      });
      expect(readCount).assertEqual(1);
      const txReadCount = await opened.transaction(async (tx: SqlExecutor): Promise<number> => {
        const rows = await tx.query('SELECT COUNT(*) AS n FROM daily_record');
        return Number(rows[0]['n']);
      });
      expect(txReadCount).assertEqual(1);
      let caught: Object | undefined = undefined;
      try {
        await opened.transaction(async (tx: SqlExecutor): Promise<void> => {
          await tx.run(INSERT_RECORD, ['R2', '2026-11-06', 500]);
          await tx.run("INSERT INTO task_goal_version VALUES ('G','missing-task','2026-11-05',500,'[]',1)");
        });
      } catch (error) {
        caught = error as Object;
      }
      expect(caught instanceof SqlConstraintError).assertTrue();
      expect(await recordCount(opened)).assertEqual(1);
    });
  });
}
