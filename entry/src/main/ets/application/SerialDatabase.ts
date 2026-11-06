/**
 * 让全部数据库调用依次执行：数据库同一时刻只允许一个事务（含只读的短事务），同时发出时第二个会失败（ADR-024）。
 * 包在数据库端口外面，页面因而不必自己安排先后。服务不得在事务回调里再经本对象调用数据库，否则互相等待；
 * 事务内一律用回调收到的 tx。
 */
import type { SqlDatabase, SqlExecutor, SqlRow, SqlValue } from './SqlPort';

export class SerialDatabase implements SqlDatabase {
  private readonly inner: SqlDatabase;
  private tail: Promise<void> = Promise.resolve();

  constructor(inner: SqlDatabase) {
    this.inner = inner;
  }

  run(sql: string, args: SqlValue[] = []): Promise<void> {
    return this.enqueue((): Promise<void> => this.inner.run(sql, args));
  }

  update(sql: string, args: SqlValue[] = []): Promise<number> {
    return this.enqueue((): Promise<number> => this.inner.update(sql, args));
  }

  query(sql: string, args: SqlValue[] = []): Promise<SqlRow[]> {
    return this.enqueue((): Promise<SqlRow[]> => this.inner.query(sql, args));
  }

  transaction<T>(work: (tx: SqlExecutor) => Promise<T>): Promise<T> {
    return this.enqueue((): Promise<T> => this.inner.transaction(work));
  }

  // 前一个调用结束（成功或失败）后才开始下一个；失败只交给发起它的调用方。
  private enqueue<T>(call: () => Promise<T>): Promise<T> {
    const result = this.tail.then(call);
    this.tail = result.then((): void => {}, (): void => {});
    return result;
  }
}
