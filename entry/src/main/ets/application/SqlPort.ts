/**
 * 数据库端口。应用层只通过它读写；设备上由 ArkData 实现，电脑测试由 node:sqlite 实现。
 */
export type SqlValue = string | number | null;
export type SqlRow = Record<string, SqlValue>;

/** 只读：查询函数只依赖它，卡片的只读连接也能用。 */
export interface SqlQuery {
  query(sql: string, args?: SqlValue[]): Promise<SqlRow[]>;
}

export interface SqlExecutor extends SqlQuery {
  /** 执行 DDL、INSERT、PRAGMA 等语句，不返回计数（ArkData 对 INSERT 返回行号而非行数）。 */
  run(sql: string, args?: SqlValue[]): Promise<void>;
  /** 只接受 UPDATE 或 DELETE，返回受影响行数，用于乐观并发判断。 */
  update(sql: string, args?: SqlValue[]): Promise<number>;
}

/** 只读的数据库：应用的排队连接与桌面卡片的只读连接都实现它（ADR-032）。 */
export interface SqlReadDatabase extends SqlQuery {
  /** work 内的多次查询看到同一时刻的数据；不写。 */
  read<T>(work: (q: SqlQuery) => Promise<T>): Promise<T>;
}

export interface SqlDatabase extends SqlExecutor, SqlReadDatabase {
  /**
   * 在一个写事务内执行 work；work 或提交失败时回滚并原样抛出原错误。不支持嵌套。
   * 外键违规在提交时才报告为 SqlConstraintError（ArkData 事务连接不执行外键，见 ADR-022）。
   * 同一时刻只能有一个事务，只读的视图与顺序预览也在事务里读；应用经 SerialDatabase 统一排队（ADR-024）。
   */
  transaction<T>(work: (tx: SqlExecutor) => Promise<T>): Promise<T>;
}

/** update() 只接受以 UPDATE 或 DELETE 开头的语句。 */
export function assertUpdateStatement(sql: string): void {
  if (!/^\s*(UPDATE|DELETE)\b/i.test(sql)) throw new Error('update() accepts only UPDATE or DELETE statements');
}

/** 违反数据库约束（唯一、外键、CHECK、非空）；各实现把底层错误转换为它。 */
export class SqlConstraintError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SqlConstraintError';
  }
}

/** 事务失败后回滚也失败；保留两个错误，调用方不得把它当作已回滚。 */
export class SqlRollbackError extends Error {
  readonly failure: Error;
  readonly rollbackFailure: Error;
  constructor(failure: Error, rollbackFailure: Error) {
    super(`Rollback failed (${rollbackFailure.message}) after: ${failure.message}`);
    this.name = 'SqlRollbackError';
    this.failure = failure;
    this.rollbackFailure = rollbackFailure;
  }
}
