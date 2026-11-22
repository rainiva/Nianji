import { relationalStore } from '@kit.ArkData';
import type { common } from '@kit.AbilityKit';
import type { SqlQuery, SqlReadDatabase, SqlRow, SqlValue } from '../application/SqlPort';
import { DATABASE_NAME } from '../application/DatabaseSetup';
import { SCHEMA_VERSION } from '../domain/Schema';
import { readRows } from './RdbDatabase';
import type { BusinessError } from '@kit.BasicServicesKit';

const CAPABILITY_NOT_SUPPORTED: number = 801;

type QueryFn = (sql: string, args: Array<relationalStore.ValueType>) => Promise<relationalStore.ResultSet>;

class ReadExecutor implements SqlQuery {
  private readonly queryFn: QueryFn;

  constructor(queryFn: QueryFn) {
    this.queryFn = queryFn;
  }

  async query(sql: string, args: SqlValue[] = []): Promise<SqlRow[]> {
    return readRows(await this.queryFn(sql, args));
  }
}

/**
 * 桌面卡片进程里的只读连接（ADR-032）：不建库、不迁移、不写。一致读取用 DEFERRED 读事务，
 * 读到同一时刻的数据且不挡应用写入（2026-11-22 上机验证）。同一连接同一时刻只开一个事务，调用方经 SerialDatabase 同样的排队。
 */
export class ReadOnlyRdbDatabase implements SqlReadDatabase {
  private readonly store: relationalStore.RdbStore;
  private readonly direct: ReadExecutor;
  private tail: Promise<void> = Promise.resolve();
  private transactions: boolean = true;

  private constructor(store: relationalStore.RdbStore) {
    this.store = store;
    this.direct = new ReadExecutor(
      (sql: string, args: Array<relationalStore.ValueType>): Promise<relationalStore.ResultSet> => store.querySql(sql, args));
  }

  /** 应用还没建过库，或库的版本与本程序不一致（应用尚未迁移）时返回 null：卡片只显示“打开念迹”。 */
  static async open(context: common.Context, name: string = DATABASE_NAME): Promise<ReadOnlyRdbDatabase | null> {
    let store: relationalStore.RdbStore;
    try {
      store = await relationalStore.getRdbStore(context,
        { name: name, securityLevel: relationalStore.SecurityLevel.S1, isReadOnly: true });
    } catch (error) {
      return null;
    }
    const db = new ReadOnlyRdbDatabase(store);
    let version: SqlRow[] = [];
    try {
      version = await db.query("SELECT value FROM app_meta WHERE key = 'schema_version'");
    } catch (error) {
      await store.close();
      return null;
    }
    if (version.length === 0 || Number(version[0]['value']) !== SCHEMA_VERSION) {
      await store.close();
      return null;
    }
    return db;
  }

  query(sql: string, args: SqlValue[] = []): Promise<SqlRow[]> {
    return this.enqueue((): Promise<SqlRow[]> => this.direct.query(sql, args));
  }

  read<T>(work: (q: SqlQuery) => Promise<T>): Promise<T> {
    return this.enqueue(async (): Promise<T> => {
      if (!this.transactions) return work(this.direct);
      let tx: relationalStore.Transaction;
      try {
        tx = await this.store.createTransaction({ transactionType: relationalStore.TransactionType.DEFERRED });
      } catch (error) {
        // 卡片进程里开事务报 801“Capability not support”（2026-11-22 MIA-AL00 实测；应用进程里可以）：
        // 退为不开事务直接读，最坏在应用正写入的一瞬间差一笔，下次推送纠正（ADR-032）。
        if ((error as BusinessError).code !== CAPABILITY_NOT_SUPPORTED) throw error as Error;
        this.transactions = false;
        return work(this.direct);
      }
      const executor = new ReadExecutor(
        (sql: string, args: Array<relationalStore.ValueType>): Promise<relationalStore.ResultSet> => tx.querySql(sql, args));
      try {
        const result = await work(executor);
        await tx.commit();
        return result;
      } catch (error) {
        await tx.rollback();
        throw error as Error;
      }
    });
  }

  close(): Promise<void> {
    return this.store.close();
  }

  private enqueue<T>(call: () => Promise<T>): Promise<T> {
    const result = this.tail.then(call);
    this.tail = result.then((): void => {}, (): void => {});
    return result;
  }
}
