/**
 * 让全部数据库调用依次执行：数据库同一时刻只允许一个事务（含只读的短事务），同时发出时第二个会失败（ADR-024）。
 * 包在数据库端口外面，页面因而不必自己安排先后。服务不得在事务回调里再经本对象调用数据库，否则互相等待；
 * 事务内一律用回调收到的 tx。
 */
import type { SqlDatabase, SqlExecutor, SqlRow, SqlValue } from './SqlPort';

export class SerialDatabase implements SqlDatabase {
  /** 提交后的轻量通知；订阅方只安排后续工作，不在此回调中执行数据库操作或抛错。 */
  onWriteCompleted: (() => void) | null = null;
  private readonly inner: SqlDatabase;
  private tail: Promise<void> = Promise.resolve();

  constructor(inner: SqlDatabase) {
    this.inner = inner;
  }

  run(sql: string, args: SqlValue[] = []): Promise<void> {
    return this.enqueue(async (): Promise<void> => {
      await this.inner.run(sql, args);
      this.onWriteCompleted?.();
    });
  }

  update(sql: string, args: SqlValue[] = []): Promise<number> {
    return this.enqueue(async (): Promise<number> => {
      const count = await this.inner.update(sql, args);
      this.onWriteCompleted?.();
      return count;
    });
  }

  query(sql: string, args: SqlValue[] = []): Promise<SqlRow[]> {
    return this.enqueue((): Promise<SqlRow[]> => this.inner.query(sql, args));
  }

  transaction<T>(work: (tx: SqlExecutor) => Promise<T>): Promise<T> {
    return this.enqueue(async (): Promise<T> => {
      // 导出与页面读取也使用事务；仅真正走过写端口且提交成功才安排发布。
      let written: boolean = false;
      const result = await this.inner.transaction(async (tx): Promise<T> => {
        const observed: SqlExecutor = {
          run: async (sql: string, args: SqlValue[] = []): Promise<void> => {
            await tx.run(sql, args);
            written = true;
          },
          update: async (sql: string, args: SqlValue[] = []): Promise<number> => {
            const count = await tx.update(sql, args);
            written = true;
            return count;
          },
          query: (sql: string, args: SqlValue[] = []): Promise<SqlRow[]> => tx.query(sql, args),
        };
        return work(observed);
      });
      if (written) this.onWriteCompleted?.();
      return result;
    });
  }

  // 前一个调用结束（成功或失败）后才开始下一个；失败只交给发起它的调用方。
  private enqueue<T>(call: () => Promise<T>): Promise<T> {
    const result = this.tail.then(call);
    this.tail = result.then((): void => {}, (): void => {});
    return result;
  }
}
