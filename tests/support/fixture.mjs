// 服务测试的公共装配：预备好的真实 SQLite 数据库、按序编号的 ID、固定的本地时钟。
import { prepareDatabase } from '../../entry/src/main/ets/application/DatabaseSetup.ts';
import { ScriptureService } from '../../entry/src/main/ets/application/ScriptureService.ts';
import { SettingsService } from '../../entry/src/main/ets/application/SettingsService.ts';
import { DailyRecordService } from '../../entry/src/main/ets/application/DailyRecordService.ts';
import { FreeChapterService } from '../../entry/src/main/ets/application/FreeChapterService.ts';
import { SequenceService } from '../../entry/src/main/ets/application/SequenceService.ts';
import { DayQueryService } from '../../entry/src/main/ets/application/DayQueryService.ts';
import { StatsService } from '../../entry/src/main/ets/application/StatsService.ts';
import { TaskService } from '../../entry/src/main/ets/application/TaskService.ts';
import { openNodeDatabase } from './node-sql.mjs';

export function sequenceIds(prefix = 'id') {
  let count = 0;
  return { next: () => `${prefix}-${++count}` };
}

// 默认 2026-11-05 10:00；测试可改 clock.local 模拟换日。
export function fixedClock(local = { year: 2026, month: 11, day: 5, hour: 10 }) {
  return {
    local,
    localNow() {
      return this.local;
    },
    epochMs() {
      return 1000;
    },
  };
}

export async function openPreparedDatabase(path = ':memory:') {
  const db = openNodeDatabase(path);
  await prepareDatabase(db, sequenceIds('dataset'));
  return db;
}

// 包一层数据库：事务内第 n 次执行含 fragment 的语句时失败，用来验证服务的写入整笔回滚。
export function failingAt(db, fragment, n) {
  return {
    ...db,
    async transaction(work) {
      let seen = 0;
      return db.transaction(tx => work({
        ...tx,
        async run(sql, args) {
          if (sql.includes(fragment) && ++seen === n) throw new Error('INJECTED');
          return tx.run(sql, args);
        },
      }));
    },
  };
}

export async function openServices(local) {
  const db = await openPreparedDatabase();
  const ids = sequenceIds();
  const clock = fixedClock(local);
  const settings = new SettingsService(db, clock);
  return {
    db, ids, clock, settings,
    scriptures: new ScriptureService(db, ids, clock),
    tasks: new TaskService(db, ids, clock, settings),
    records: new DailyRecordService(db, ids, clock, settings),
    freeDays: new FreeChapterService(db, ids, clock, settings),
    sequences: new SequenceService(db, ids, clock, settings),
    days: new DayQueryService(db, settings),
    stats: new StatsService(db, settings),
  };
}
