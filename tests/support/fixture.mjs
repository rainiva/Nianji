// 服务测试的公共装配：预备好的真实 SQLite 数据库、按序编号的 ID、固定的本地时钟。
import { prepareDatabase } from '../../entry/src/main/ets/application/DatabaseSetup.ts';
import { ScriptureService } from '../../entry/src/main/ets/application/ScriptureService.ts';
import { SettingsService } from '../../entry/src/main/ets/application/SettingsService.ts';
import { DailyRecordService } from '../../entry/src/main/ets/application/DailyRecordService.ts';
import { FreeChapterService } from '../../entry/src/main/ets/application/FreeChapterService.ts';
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
  };
}

// 日记录服务在计划 B3 实现；在那之前测试用 SQL 直接写入日记录，B3 起改走服务。
let recordCount = 0;
export async function insertRecordRow(db, taskId, date, { quantity = 1, subtasks = null } = {}) {
  const id = `record-${++recordCount}`;
  if (subtasks === null) {
    await db.run(
      "INSERT INTO daily_record(id, task_id, local_date, mode, actual_quantity, created_at_ms, updated_at_ms) VALUES (?, ?, ?, 'DIRECT', ?, 1, 1)",
      [id, taskId, date, quantity]);
    return;
  }
  await db.run(
    "INSERT INTO daily_record(id, task_id, local_date, mode, created_at_ms, updated_at_ms) VALUES (?, ?, ?, 'SUBTASK', 1, 1)",
    [id, taskId, date]);
  for (const subtask of subtasks) {
    await db.run('INSERT INTO daily_subtask_detail VALUES (?, ?, ?, ?)', [id, subtask.key, subtask.name, subtask.quantity]);
  }
}
