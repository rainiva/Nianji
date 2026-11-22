import { relationalStore } from '@kit.ArkData';
import type { common } from '@kit.AbilityKit';
import type { BusinessError } from '@kit.BasicServicesKit';
import { SqlConstraintError, SqlRollbackError, assertUpdateStatement } from '../application/SqlPort';
import type { SqlDatabase, SqlExecutor, SqlQuery, SqlRow, SqlValue } from '../application/SqlPort';
import { DATABASE_NAME } from '../application/DatabaseSetup';
// relationalStore: "SQLite: Abort due to constraint violation."
const CONSTRAINT_VIOLATION: number = 14800032;

type ExecuteFn = (sql: string, args: Array<relationalStore.ValueType>) => Promise<relationalStore.ValueType>;
type QueryFn = (sql: string, args: Array<relationalStore.ValueType>) => Promise<relationalStore.ResultSet>;

function translate(error: Object): Error {
  const failure = error as BusinessError;
  if (failure.code === CONSTRAINT_VIOLATION) return new SqlConstraintError(failure.message);
  return error as Error;
}

/** 把 ArkData 结果集读成行；应用连接与卡片的只读连接共用。 */
export function readRows(resultSet: relationalStore.ResultSet): SqlRow[] {
  const rows: SqlRow[] = [];
  try {
    while (resultSet.goToNextRow()) {
      const bucket = resultSet.getRow();
      const row: SqlRow = {};
      for (const key of Object.keys(bucket)) {
        const value = bucket[key];
        row[key] = typeof value === 'bigint' ? Number(value) : value as SqlValue;
      }
      rows.push(row);
    }
  } finally {
    resultSet.close();
  }
  return rows;
}

// ArkData 的事务连接不执行外键（ADR-022），提交前检查全部外键；有违规即视为约束错误。
async function assertNoForeignKeyViolations(executor: SqlExecutor): Promise<void> {
  const violations = await executor.query('PRAGMA foreign_key_check');
  if (violations.length > 0) {
    const first = violations[0];
    throw new SqlConstraintError(`FOREIGN KEY constraint failed: ${String(first['table'])} -> ${String(first['parent'])}`);
  }
}

class RdbExecutor implements SqlExecutor {
  private readonly executeFn: ExecuteFn;
  private readonly queryFn: QueryFn;

  constructor(executeFn: ExecuteFn, queryFn: QueryFn) {
    this.executeFn = executeFn;
    this.queryFn = queryFn;
  }

  async run(sql: string, args: SqlValue[] = []): Promise<void> {
    try {
      await this.executeFn(sql, args);
    } catch (error) {
      throw translate(error as Object);
    }
  }

  // ArkData 对 UPDATE/DELETE 返回受影响行数（设备测试核验）；拿不到数字时不猜。
  async update(sql: string, args: SqlValue[] = []): Promise<number> {
    assertUpdateStatement(sql);
    let result: relationalStore.ValueType;
    try {
      result = await this.executeFn(sql, args);
    } catch (error) {
      throw translate(error as Object);
    }
    if (typeof result !== 'number') throw new Error('UPDATE/DELETE did not report a row count');
    return result;
  }

  async query(sql: string, args: SqlValue[] = []): Promise<SqlRow[]> {
    try {
      return readRows(await this.queryFn(sql, args));
    } catch (error) {
      throw translate(error as Object);
    }
  }
}

export class RdbDatabase implements SqlDatabase {
  private readonly store: relationalStore.RdbStore;
  private readonly direct: RdbExecutor;

  private constructor(store: relationalStore.RdbStore) {
    this.store = store;
    this.direct = new RdbExecutor(
      (sql: string, args: Array<relationalStore.ValueType>): Promise<relationalStore.ValueType> => store.execute(sql, args),
      (sql: string, args: Array<relationalStore.ValueType>): Promise<relationalStore.ResultSet> => store.querySql(sql, args));
  }

  static async open(context: common.Context, name: string = DATABASE_NAME): Promise<RdbDatabase> {
    const store = await relationalStore.getRdbStore(context, { name: name, securityLevel: relationalStore.SecurityLevel.S1 });
    return new RdbDatabase(store);
  }

  run(sql: string, args: SqlValue[] = []): Promise<void> {
    return this.direct.run(sql, args);
  }

  update(sql: string, args: SqlValue[] = []): Promise<number> {
    return this.direct.update(sql, args);
  }

  query(sql: string, args: SqlValue[] = []): Promise<SqlRow[]> {
    return this.direct.query(sql, args);
  }

  async transaction<T>(work: (tx: SqlExecutor) => Promise<T>): Promise<T> {
    const tx = await this.store.createTransaction({ transactionType: relationalStore.TransactionType.IMMEDIATE });
    let wrote: boolean = false;
    const executor = new RdbExecutor(
      (sql: string, args: Array<relationalStore.ValueType>): Promise<relationalStore.ValueType> => {
        wrote = true;
        return tx.execute(sql, args);
      },
      (sql: string, args: Array<relationalStore.ValueType>): Promise<relationalStore.ResultSet> => tx.querySql(sql, args));
    try {
      const result = await work(executor);
      // 没有写入的只读事务不可能产生新的外键违规，跳过全库外键检查。
      if (wrote) await assertNoForeignKeyViolations(executor);
      await tx.commit();
      return result;
    } catch (error) {
      try {
        await tx.rollback();
      } catch (rollbackError) {
        throw new SqlRollbackError(error as Error, rollbackError as Error);
      }
      throw error as Error;
    }
  }

  // 应用内与写入共用这一条排队的事务，行为不变；卡片的只读连接另有实现。
  read<T>(work: (q: SqlQuery) => Promise<T>): Promise<T> {
    return this.transaction(work);
  }

  close(): Promise<void> {
    return this.store.close();
  }
}
