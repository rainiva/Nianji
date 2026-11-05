// 服务测试的公共装配：预备好的真实 SQLite 数据库、按序编号的 ID、固定的本地时钟。
import { prepareDatabase } from '../../entry/src/main/ets/application/DatabaseSetup.ts';
import { ScriptureService } from '../../entry/src/main/ets/application/ScriptureService.ts';
import { SettingsService } from '../../entry/src/main/ets/application/SettingsService.ts';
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

export async function openServices(local) {
  const db = await openPreparedDatabase();
  const ids = sequenceIds();
  const clock = fixedClock(local);
  const settings = new SettingsService(db, clock);
  return { db, ids, clock, settings, scriptures: new ScriptureService(db, ids, clock) };
}
