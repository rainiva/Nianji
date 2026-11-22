// SqlDatabase 的 node:sqlite 实现，只供测试使用；它是唯一的平台替身。
import { DatabaseSync } from 'node:sqlite';
import {
  SqlConstraintError, SqlRollbackError, assertUpdateStatement
} from '../../entry/src/main/ets/application/SqlPort.ts';

function guarded(action) {
  try {
    return action();
  } catch (error) {
    if (/constraint failed/i.test(String(error?.message))) throw new SqlConstraintError(error.message);
    throw error;
  }
}

export function openNodeDatabase(path = ':memory:') {
  const db = new DatabaseSync(path);
  let inTransaction = false;
  const executor = {
    async run(sql, args = []) {
      guarded(() => db.prepare(sql).run(...args));
    },
    async update(sql, args = []) {
      assertUpdateStatement(sql);
      return guarded(() => Number(db.prepare(sql).run(...args).changes));
    },
    async query(sql, args = []) {
      return guarded(() => db.prepare(sql).all(...args).map(row => ({ ...row })));
    },
  };
  const port = {
    ...executor,
    async transaction(work) {
      if (inTransaction) throw new Error('Nested transactions are not supported');
      inTransaction = true;
      db.exec('BEGIN IMMEDIATE');
      // 与设备一致：外键违规在提交时才报告。
      db.exec('PRAGMA defer_foreign_keys = ON');
      try {
        const result = await work(executor);
        guarded(() => db.exec('COMMIT'));
        return result;
      } catch (error) {
        try {
          db.exec('ROLLBACK');
        } catch (rollbackError) {
          throw new SqlRollbackError(error, rollbackError);
        }
        throw error;
      } finally {
        inTransaction = false;
      }
    },
    // 与设备上的应用连接一致：读也走一个短事务；不依赖 this，被测试替身展开复制后仍可用。
    read(work) {
      return port.transaction(work);
    },
    close() {
      db.close();
    },
  };
  return port;
}
