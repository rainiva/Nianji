// 服务测试的公共装配：预备好的真实 SQLite 数据库、按序编号的 ID、固定的本地时钟。
import { prepareDatabase } from '../../entry/src/main/ets/application/DatabaseSetup.ts';
import { ScriptureService } from '../../entry/src/main/ets/application/ScriptureService.ts';
import { SettingsService } from '../../entry/src/main/ets/application/SettingsService.ts';
import { DailyNoteService } from '../../entry/src/main/ets/application/DailyNoteService.ts';
import { DailyRecordService } from '../../entry/src/main/ets/application/DailyRecordService.ts';
import { FreeChapterService } from '../../entry/src/main/ets/application/FreeChapterService.ts';
import { SequenceService } from '../../entry/src/main/ets/application/SequenceService.ts';
import { DayQueryService } from '../../entry/src/main/ets/application/DayQueryService.ts';
import { ReviewService } from '../../entry/src/main/ets/application/ReviewService.ts';
import { StatsService } from '../../entry/src/main/ets/application/StatsService.ts';
import { TaskService } from '../../entry/src/main/ets/application/TaskService.ts';
import { openNodeDatabase } from './node-sql.mjs';
import { SerialDatabase } from '../../entry/src/main/ets/application/SerialDatabase.ts';
import { BackupService } from '../../entry/src/main/ets/application/BackupService.ts';
import { MemoryBackupStore } from './memory-backup-store.mjs';
import { createHash } from 'node:crypto';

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

export async function openPreparedDatabase(path = ':memory:', datasetPrefix = 'dataset') {
  const db = openNodeDatabase(path);
  await prepareDatabase(db, sequenceIds(datasetPrefix));
  return db;
}

// 包一层数据库：事务内第 n 次执行含 fragment 的语句时失败，用来验证服务的写入整笔回滚。
export function failingAt(db, fragment, n, options = {}) {
  return {
    ...db,
    async transaction(work) {
      let seen = 0;
      return db.transaction(tx => work({
        ...tx,
        async run(sql, args) {
          if (sql.includes(fragment) && ++seen === n) {
            // Emulate a lost transaction: the adapter's actual subsequent ROLLBACK fails.
            if (options.rollbackFailure) await tx.run('ROLLBACK');
            throw new Error('INJECTED');
          }
          return tx.run(sql, args);
        },
      }));
    },
  };
}

// 默认测试农历端口：支持按日期自定义映射，缺省时返回稳定非斋日非初一十五的常规日。
export function fakeLunarPort(overrides = {}) {
  return {
    overrides,
    lunarOf(date) {
      if (typeof overrides === 'function') return overrides(date);
      if (overrides[date]) return overrides[date];
      const day = Number(date.slice(8, 10));
      return { month: Number(date.slice(5, 7)), day: ((day - 1) % 29) + 1, leap: false, smallMonth: false };
    },
  };
}

export async function openServices(local, datasetPrefix = 'dataset', lunar = fakeLunarPort()) {
  const raw = await openPreparedDatabase(':memory:', datasetPrefix);
  const serial = new SerialDatabase(raw);
  // Keep own methods so existing fault wrappers can copy this test port safely.
  const db = { query: serial.query.bind(serial), run: serial.run.bind(serial), update: serial.update.bind(serial),
    transaction: serial.transaction.bind(serial), read: serial.read.bind(serial), close: () => raw.close() };
  const ids = sequenceIds();
  const clock = fixedClock(local);
  const settings = new SettingsService(db, clock);
  const digest = { async sha256Hex(text) { return createHash('sha256').update(text).digest('hex'); } };
  const backupStore = new MemoryBackupStore();
  return {
    db, ids, clock, settings, digest, backupStore, lunar,
    backups: new BackupService(db, digest, backupStore),
    scriptures: new ScriptureService(db, ids, clock),
    tasks: new TaskService(db, ids, clock, settings),
    records: new DailyRecordService(db, ids, clock, settings),
    notes: new DailyNoteService(db, clock, settings),
    freeDays: new FreeChapterService(db, ids, clock, settings),
    sequences: new SequenceService(db, ids, clock, settings),
    days: new DayQueryService(db, settings, lunar),
    stats: new StatsService(db, settings, lunar),
    reviews: new ReviewService(db, settings, lunar),
  };
}
