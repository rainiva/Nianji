# 计划 B1：数据访问基础与 ArkData 核验 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 建立应用层唯一的数据库端口及其两个实现（电脑测试用 `node:sqlite`、设备用 ArkData），实现数据库初始化，并在模拟器或测试机上核实 ArkData 对外键、`date()` 检查、复合外键、唯一约束、事务回滚和 UPDATE/DELETE 受影响行数的实际行为。

**Architecture:** `application/SqlPort.ts` 定义 `SqlExecutor` / `SqlDatabase` 端口与两种错误：`SqlConstraintError`（违反约束）和 `SqlRollbackError`（失败后回滚也失败，两者都保留）。端口只对 UPDATE/DELETE 承诺受影响行数（`update`），其余语句用 `run`，不返回计数，因为 ArkData 对 INSERT 返回的是行号而非行数。应用层（含今后的仓储与服务）只依赖这个端口，因而能在 Node 上用真实 SQLite 测试；端口的测试实现 `tests/support/node-sql.mjs` 是唯一的平台替身。设备实现 `infrastructure/RdbDatabase.ets` 只做转发与错误转换，由 `ohosTest` 在设备上核验平台相关场景。`application/DatabaseSetup.ts` 负责开外键、在一个事务内建表、校验结构版本与数据集身份，可重复调用。

**Tech Stack:** HarmonyOS SDK 26（`@kit.ArkData` `relationalStore`、`@kit.ArkTS` `util`、`@kit.TestKit`）、`@ohos/hypium` 1.0.25、DevEco 自带 Node 24 `node:sqlite`、hvigor、hdc。

**计划 B 的拆分：** B1（本计划）数据访问基础与核验；B2 任务、经典与设置服务（`TaskService`、`ScriptureService`、`SettingsService` 及其仓储）；B3 记录服务与查询（`DailyRecordService`、`SequenceService`、`FreeChapterService`、今日与历史查询）；B4 备份与恢复（`BackupService`、`BackupStore` 与文件选择器适配）。B2–B4 依赖 B1 落地后的端口与 ArkData 核验结论，届时再写。

**需要用户亲自完成或授权的步骤：**
- Task 4 Step 2：`ohpm install` 需要联网下载 `@ohos/hypium`。
- Task 5 Step 1：在 DevEco Studio 中为 `com.app.nianji` 配置自动签名（需登录华为账号），签名凭据写入被忽略的 `build-profile.json5`。
- Task 5 Step 3：向模拟器或测试机安装并运行测试包。

**执行环境约定：** Windows PowerShell 5.1 按系统编码读取无 BOM 的 UTF-8，`.ps1` 只写 ASCII。受限沙箱里 Node 测试若报 `spawn EPERM`，验证时可追加 `--test-isolation=none`，不改脚本。

**审查记录：** 2026-11-05 经 Codex 只读审查一轮，已按意见修订：设备测试判定须精确匹配用例数；端口不再承诺 INSERT 计数；回滚测试核对原异常；建表原子性与非法版本号有测试；回滚失败保留原异常；文档同步含工作清单。同日首次设备运行发现 ArkData 事务不执行外键，经用户同意补充 Task 4A。Task 4A 后第二次设备运行发现设备 SQLite 3.44.4 的 `date(x)` 放过不存在的日期，日期约束改为 `date(x, '+0 days') IS x`，`tests/schema.test.mjs` 检查修饰符不被省略。

---

## 文件结构

| 文件 | 职责 |
|---|---|
| `entry/src/main/ets/application/SqlPort.ts` | 数据库端口类型、`SqlConstraintError`、`SqlRollbackError` |
| `entry/src/main/ets/application/Ids.ts` | `IdGenerator` 端口 |
| `entry/src/main/ets/application/DatabaseSetup.ts` | `prepareDatabase`：开外键、建表、版本检查、数据集身份 |
| `entry/src/main/ets/infrastructure/RdbDatabase.ets` | ArkData 实现 `SqlDatabase` |
| `entry/src/main/ets/infrastructure/UuidGenerator.ets` | 系统 UUID 实现 `IdGenerator` |
| `tests/support/node-sql.mjs` | 端口的 Node 实现（测试替身，平台边界） |
| `tests/sql-port.test.mjs` | 端口约定：UPDATE/DELETE 计数、约束错误转换、事务提交与回滚 |
| `tests/database-setup.test.mjs` | 初始化行为，含建表原子性与非法版本号 |
| `entry/src/ohosTest/**` | 设备测试：运行器、测试 Ability、宿主页、ArkData 核验用例 |
| `scripts/device-summary.mjs` | 判定 `aa test` 输出的汇总行 |
| `tests/device-summary.test.mjs` | 汇总判定的正反用例 |
| `scripts/hvigor.ps1` | 增加 `-Target` 参数 |
| `scripts/check.ps1` | 完整模式同时编译设备测试包 |
| `scripts/device-test.ps1` | 安装并运行设备测试，交给汇总判定 |

---

### Task 1: 数据库端口与 Node 实现

**Files:**
- Create: `entry/src/main/ets/application/SqlPort.ts`
- Create: `entry/src/main/ets/application/Ids.ts`
- Create: `tests/support/node-sql.mjs`
- Create: `tests/sql-port.test.mjs`

- [ ] **Step 1: 写端口约定测试**

Create `tests/sql-port.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { SqlConstraintError } from '../entry/src/main/ets/application/SqlPort.ts';
import { openNodeDatabase } from './support/node-sql.mjs';

async function withTable() {
  const db = openNodeDatabase();
  await db.run('CREATE TABLE item (id TEXT PRIMARY KEY, revision INTEGER NOT NULL CHECK (revision >= 1))');
  return db;
}

test('update reports affected rows for UPDATE and DELETE only', async () => {
  const db = await withTable();
  await db.run("INSERT INTO item VALUES ('a', 1)");
  await db.run("INSERT INTO item VALUES ('b', 1)");
  assert.equal(await db.update("UPDATE item SET revision = revision + 1 WHERE id = 'a' AND revision = ?", [1]), 1);
  assert.equal(await db.update("UPDATE item SET revision = revision + 1 WHERE id = 'a' AND revision = ?", [1]), 0);
  assert.equal(await db.update('DELETE FROM item'), 2);
  assert.equal(await db.update('DELETE FROM item'), 0);
  await assert.rejects(db.update("INSERT INTO item VALUES ('c', 1)"), /only UPDATE or DELETE/);
});

test('constraint violations surface as SqlConstraintError', async () => {
  const db = await withTable();
  await db.run("INSERT INTO item VALUES ('a', 1)");
  await assert.rejects(db.run("INSERT INTO item VALUES ('a', 1)"), SqlConstraintError);
  await assert.rejects(db.run("INSERT INTO item VALUES ('b', 0)"), SqlConstraintError);
});

test('a transaction commits all writes together', async () => {
  const db = await withTable();
  const result = await db.transaction(async tx => {
    await tx.run("INSERT INTO item VALUES ('a', 1)");
    await tx.run("INSERT INTO item VALUES ('b', 1)");
    return 'done';
  });
  assert.equal(result, 'done');
  assert.deepEqual(await db.query('SELECT id FROM item ORDER BY id'), [{ id: 'a' }, { id: 'b' }]);
});

test('a failing transaction rolls back and rethrows the original error', async () => {
  const db = await withTable();
  const failure = new Error('stop');
  let caught;
  try {
    await db.transaction(async tx => {
      await tx.run("INSERT INTO item VALUES ('a', 1)");
      throw failure;
    });
  } catch (error) {
    caught = error;
  }
  assert.equal(caught, failure);
  await assert.rejects(db.transaction(async tx => {
    await tx.run("INSERT INTO item VALUES ('b', 1)");
    await tx.run("INSERT INTO item VALUES ('b', 1)");
  }), SqlConstraintError);
  assert.deepEqual(await db.query('SELECT COUNT(*) AS n FROM item'), [{ n: 0 }]);
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/sql-port.test.mjs`
Expected: FAIL，`Cannot find module` 指向 `application/SqlPort.ts` 或 `support/node-sql.mjs`

- [ ] **Step 3: 写端口**

Create `entry/src/main/ets/application/SqlPort.ts`:

```ts
/**
 * 数据库端口。应用层只通过它读写；设备上由 ArkData 实现，电脑测试由 node:sqlite 实现。
 */
export type SqlValue = string | number | null;
export type SqlRow = Record<string, SqlValue>;

export interface SqlExecutor {
  /** 执行 DDL、INSERT、PRAGMA 等语句，不返回计数（ArkData 对 INSERT 返回行号而非行数）。 */
  run(sql: string, args?: SqlValue[]): Promise<void>;
  /** 只接受 UPDATE 或 DELETE，返回受影响行数，用于乐观并发判断。 */
  update(sql: string, args?: SqlValue[]): Promise<number>;
  query(sql: string, args?: SqlValue[]): Promise<SqlRow[]>;
}

export interface SqlDatabase extends SqlExecutor {
  /** 在一个写事务内执行 work；work 或提交失败时回滚并原样抛出原错误。不支持嵌套。 */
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
```

Create `entry/src/main/ets/application/Ids.ts`:

```ts
/** 生成稳定主键与数据集身份。 */
export interface IdGenerator {
  next(): string;
}
```

- [ ] **Step 4: 写 Node 实现**

Create `tests/support/node-sql.mjs`:

```js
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
  return {
    ...executor,
    async transaction(work) {
      if (inTransaction) throw new Error('Nested transactions are not supported');
      inTransaction = true;
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = await work(executor);
        db.exec('COMMIT');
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
    close() {
      db.close();
    },
  };
}
```

- [ ] **Step 5: 运行，确认通过**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/sql-port.test.mjs`
Expected: `ℹ pass 4`、`ℹ fail 0`

- [ ] **Step 6: 完整快速检查**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick`
Expected: `ℹ fail 0`，`==> tsc --noEmit (domain, application)` 无报错，`==> check.ps1 passed`

- [ ] **Step 7: Commit**

```bash
git add entry/src/main/ets/application/SqlPort.ts entry/src/main/ets/application/Ids.ts tests/support/node-sql.mjs tests/sql-port.test.mjs
git commit -m "新增数据库端口与 node:sqlite 测试实现"
```

---

### Task 2: 数据库初始化 `prepareDatabase`

行为：开启外键并确认生效；`app_meta` 不存在时在**一个事务内**执行全部建表语句，中途失败不留任何表；存储的结构版本必须是非负整数（否则 `SCHEMA_VERSION_INVALID`），高于代码版本时拒绝（`SCHEMA_TOO_NEW`），低于时拒绝（`NO_MIGRATION`，首个迁移出现时再实现），版本行缺失时拒绝（`SCHEMA_VERSION_MISSING`）；`dataset_id` 缺失时生成一次。可重复调用。

**Files:**
- Create: `tests/database-setup.test.mjs`
- Create: `entry/src/main/ets/application/DatabaseSetup.ts`

- [ ] **Step 1: 写失败的测试**

Create `tests/database-setup.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareDatabase, DatabaseSetupError } from '../entry/src/main/ets/application/DatabaseSetup.ts';
import { SqlConstraintError } from '../entry/src/main/ets/application/SqlPort.ts';
import { SCHEMA_VERSION } from '../entry/src/main/ets/domain/Schema.ts';
import { openNodeDatabase } from './support/node-sql.mjs';

function sequenceIds() {
  let count = 0;
  return { next: () => `id-${++count}`, get count() { return count; } };
}

// 在事务里执行到包含 fragment 的语句时失败，用来验证建表的原子性。
function failingDuring(db, fragment) {
  return {
    ...db,
    async transaction(work) {
      return db.transaction(tx => work({
        ...tx,
        async run(sql, args) {
          if (sql.includes(fragment)) throw new Error('INJECTED');
          return tx.run(sql, args);
        },
      }));
    },
  };
}

const meta = async (db, key) => (await db.query('SELECT value FROM app_meta WHERE key = ?', [key]))[0]?.value;
const tableCount = async db => (await db.query("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table'"))[0].n;
const rejectsWith = code => error => error instanceof DatabaseSetupError && error.code === code;

test('a fresh database gets the schema, version, dataset id and foreign keys', async () => {
  const db = openNodeDatabase();
  await prepareDatabase(db, sequenceIds());
  assert.equal(await meta(db, 'schema_version'), String(SCHEMA_VERSION));
  assert.equal(await meta(db, 'dataset_id'), 'id-1');
  assert.equal((await db.query("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'daily_record'"))[0].n, 1);
  await assert.rejects(
    db.run("INSERT INTO task_goal_version VALUES ('G', 'missing-task', '2026-11-05', 500, '[]', 1)"),
    SqlConstraintError
  );
});

test('preparing again keeps the existing dataset id', async () => {
  const db = openNodeDatabase();
  const ids = sequenceIds();
  await prepareDatabase(db, ids);
  await prepareDatabase(db, ids);
  assert.equal(ids.count, 1);
  assert.equal(await meta(db, 'dataset_id'), 'id-1');
});

test('schema creation is atomic: a failure midway leaves no tables', async () => {
  const db = openNodeDatabase();
  await assert.rejects(prepareDatabase(failingDuring(db, 'CREATE TABLE IF NOT EXISTS daily_record'), sequenceIds()), /INJECTED/);
  assert.equal(await tableCount(db), 0);
  await prepareDatabase(db, sequenceIds());
  assert.equal(await meta(db, 'schema_version'), String(SCHEMA_VERSION));
});

test('a newer stored schema is refused', async () => {
  const db = openNodeDatabase();
  await prepareDatabase(db, sequenceIds());
  await db.run("UPDATE app_meta SET value = ? WHERE key = 'schema_version'", [String(SCHEMA_VERSION + 1)]);
  await assert.rejects(prepareDatabase(db, sequenceIds()), rejectsWith('SCHEMA_TOO_NEW'));
});

test('an older stored schema without a migration is refused', async () => {
  const db = openNodeDatabase();
  await prepareDatabase(db, sequenceIds());
  await db.run("UPDATE app_meta SET value = ? WHERE key = 'schema_version'", [String(SCHEMA_VERSION - 1)]);
  await assert.rejects(prepareDatabase(db, sequenceIds()), rejectsWith('NO_MIGRATION'));
});

test('a stored version that is not a non-negative integer is refused', async () => {
  const db = openNodeDatabase();
  await prepareDatabase(db, sequenceIds());
  for (const bad of ['garbage', '1.5', '-1', '']) {
    await db.run("UPDATE app_meta SET value = ? WHERE key = 'schema_version'", [bad]);
    await assert.rejects(prepareDatabase(db, sequenceIds()), rejectsWith('SCHEMA_VERSION_INVALID'), bad);
  }
});

test('a missing version row is refused rather than rebuilt', async () => {
  const db = openNodeDatabase();
  await prepareDatabase(db, sequenceIds());
  await db.run("DELETE FROM app_meta WHERE key = 'schema_version'");
  await assert.rejects(prepareDatabase(db, sequenceIds()), rejectsWith('SCHEMA_VERSION_MISSING'));
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/database-setup.test.mjs`
Expected: FAIL，`Cannot find module` 指向 `application/DatabaseSetup.ts`

- [ ] **Step 3: 实现**

Create `entry/src/main/ets/application/DatabaseSetup.ts`:

```ts
/**
 * 打开数据库后调用一次：开启外键、按需建表、确认结构版本、确保数据集身份。可重复调用。
 */
import { SCHEMA_STATEMENTS, SCHEMA_VERSION } from '../domain/Schema';
import type { IdGenerator } from './Ids';
import type { SqlDatabase } from './SqlPort';

export class DatabaseSetupError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'DatabaseSetupError';
    this.code = code;
  }
}

async function storedSchemaVersion(db: SqlDatabase): Promise<number | null> {
  const tables = await db.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'app_meta'");
  if (tables.length === 0) return null;
  const rows = await db.query("SELECT value FROM app_meta WHERE key = 'schema_version'");
  if (rows.length === 0) throw new DatabaseSetupError('SCHEMA_VERSION_MISSING', 'app_meta has no schema_version');
  const raw = String(rows[0]['value']);
  if (!/^\d+$/.test(raw)) throw new DatabaseSetupError('SCHEMA_VERSION_INVALID', `Invalid schema_version: ${raw}`);
  return Number(raw);
}

export async function prepareDatabase(db: SqlDatabase, ids: IdGenerator): Promise<void> {
  await db.run('PRAGMA foreign_keys = ON');
  const foreignKeys = await db.query('PRAGMA foreign_keys');
  if (foreignKeys.length !== 1 || Number(foreignKeys[0]['foreign_keys']) !== 1) {
    throw new DatabaseSetupError('FOREIGN_KEYS_OFF', 'Foreign keys could not be enabled');
  }

  const version = await storedSchemaVersion(db);
  if (version === null) {
    await db.transaction(async (tx): Promise<void> => {
      for (const statement of SCHEMA_STATEMENTS) await tx.run(statement);
    });
  } else if (version > SCHEMA_VERSION) {
    throw new DatabaseSetupError('SCHEMA_TOO_NEW', `Stored schema ${version} is newer than ${SCHEMA_VERSION}`);
  } else if (version < SCHEMA_VERSION) {
    throw new DatabaseSetupError('NO_MIGRATION', `No migration from schema ${version} to ${SCHEMA_VERSION}`);
  }

  await db.transaction(async (tx): Promise<void> => {
    const existing = await tx.query("SELECT value FROM app_meta WHERE key = 'dataset_id'");
    if (existing.length === 0) await tx.run("INSERT INTO app_meta(key, value) VALUES('dataset_id', ?)", [ids.next()]);
  });
}
```

- [ ] **Step 4: 运行，确认通过**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/database-setup.test.mjs`
Expected: `ℹ pass 7`、`ℹ fail 0`

- [ ] **Step 5: 故意改坏两次，确认测试能抓到**

1. 把建表分支改为不用事务：将

```ts
    await db.transaction(async (tx): Promise<void> => {
      for (const statement of SCHEMA_STATEMENTS) await tx.run(statement);
    });
```

临时改为 `for (const statement of SCHEMA_STATEMENTS) await db.run(statement);`，运行 Step 4 的命令。Expected: FAIL（`schema creation is atomic…`）。改回。

2. 删除 `if (!/^\d+$/.test(raw)) throw …` 这一行，运行 Step 4 的命令。Expected: FAIL（`a stored version that is not a non-negative integer…`）。改回。

再次运行 Step 4，Expected: `ℹ pass 7`。

- [ ] **Step 6: Commit**

```bash
git add tests/database-setup.test.mjs entry/src/main/ets/application/DatabaseSetup.ts
git commit -m "新增数据库初始化 prepareDatabase"
```

---

### Task 3: ArkData 实现与系统 UUID

这两个文件只在设备上运行；它们不被页面引用，主包编译不会覆盖，由 Task 4 的设备测试包编译与运行验证。

**Files:**
- Create: `entry/src/main/ets/infrastructure/RdbDatabase.ets`
- Create: `entry/src/main/ets/infrastructure/UuidGenerator.ets`

- [ ] **Step 1: ArkData 实现**

Create `entry/src/main/ets/infrastructure/RdbDatabase.ets`:

```ts
import { relationalStore } from '@kit.ArkData';
import type { common } from '@kit.AbilityKit';
import type { BusinessError } from '@kit.BasicServicesKit';
import { SqlConstraintError, SqlRollbackError, assertUpdateStatement } from '../application/SqlPort';
import type { SqlDatabase, SqlExecutor, SqlRow, SqlValue } from '../application/SqlPort';

export const DATABASE_NAME: string = 'nianji.db';
// relationalStore: "SQLite: Abort due to constraint violation."
const CONSTRAINT_VIOLATION: number = 14800032;

type ExecuteFn = (sql: string, args: Array<relationalStore.ValueType>) => Promise<relationalStore.ValueType>;
type QueryFn = (sql: string, args: Array<relationalStore.ValueType>) => Promise<relationalStore.ResultSet>;

function translate(error: Object): Error {
  const failure = error as BusinessError;
  if (failure.code === CONSTRAINT_VIOLATION) return new SqlConstraintError(failure.message);
  return error as Error;
}

function readRows(resultSet: relationalStore.ResultSet): SqlRow[] {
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
    const executor = new RdbExecutor(
      (sql: string, args: Array<relationalStore.ValueType>): Promise<relationalStore.ValueType> => tx.execute(sql, args),
      (sql: string, args: Array<relationalStore.ValueType>): Promise<relationalStore.ResultSet> => tx.querySql(sql, args));
    try {
      const result = await work(executor);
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

  close(): Promise<void> {
    return this.store.close();
  }
}
```

- [ ] **Step 2: 系统 UUID**

Create `entry/src/main/ets/infrastructure/UuidGenerator.ets`:

```ts
import { util } from '@kit.ArkTS';
import type { IdGenerator } from '../application/Ids';

export class UuidGenerator implements IdGenerator {
  next(): string {
    return util.generateRandomUUID(false);
  }
}
```

- [ ] **Step 3: 快速检查（分层检查覆盖新文件）**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick`
Expected: `==> check.ps1 passed`

- [ ] **Step 4: Commit**

```bash
git add entry/src/main/ets/infrastructure/RdbDatabase.ets entry/src/main/ets/infrastructure/UuidGenerator.ets
git commit -m "新增 ArkData 数据库实现与系统 UUID"
```

---

### Task 4: 设备测试包与结果判定

**Files:**
- Modify: `oh-package.json5`、`entry/build-profile.json5`、`scripts/hvigor.ps1`、`scripts/check.ps1`
- Create: `entry/src/ohosTest/module.json5`
- Create: `entry/src/ohosTest/resources/base/profile/test_pages.json`、`entry/src/ohosTest/resources/base/element/color.json`
- Create: `entry/src/ohosTest/ets/testrunner/NianjiTestRunner.ets`
- Create: `entry/src/ohosTest/ets/testability/TestAbility.ets`
- Create: `entry/src/ohosTest/ets/pages/TestHost.ets`
- Create: `entry/src/ohosTest/ets/test/Database.test.ets`
- Create: `scripts/device-summary.mjs`、`tests/device-summary.test.mjs`、`scripts/device-test.ps1`

- [ ] **Step 1: 声明测试框架依赖与测试目标**

In `oh-package.json5` replace `"devDependencies": {}` with:

```json5
  "devDependencies": { "@ohos/hypium": "1.0.25" }
```

Replace the whole of `entry/build-profile.json5` with:

```json5
{
  "apiType": "stageMode",
  "targets": [{ "name": "default" }, { "name": "ohosTest" }]
}
```

- [ ] **Step 2: 安装依赖（需联网，用户授权）**

Run（PowerShell）: `& 'D:\Apps\DevEco Studio\tools\ohpm\bin\ohpm.bat' install`
Expected: 生成 `oh_modules/@ohos/hypium` 与 `oh-package-lock.json5`。`oh_modules/` 已被忽略；`oh-package-lock.json5` 入库。

- [ ] **Step 3: 构建脚本支持测试目标**

Replace the whole of `scripts/hvigor.ps1` with:

```powershell
param(
  [string]$Task = 'default@PackageHap',
  [ValidateSet('debug', 'release')][string]$BuildMode = 'debug',
  [ValidateSet('default', 'ohosTest')][string]$Target = 'default',
  [switch]$NoIncremental
)
$ErrorActionPreference = 'Stop'
$studio = if ($env:DEVECO_HOME) { $env:DEVECO_HOME } else { 'D:\Apps\DevEco Studio' }
$node = Join-Path $studio 'tools\node\node.exe'
$runner = Join-Path $studio 'tools\hvigor\bin\hvigorw.js'
if (-not (Test-Path -LiteralPath $node) -or -not (Test-Path -LiteralPath $runner)) {
  throw "DevEco toolchain not found under $studio (set DEVECO_HOME)"
}
# These variables apply only to this child process tree, never the global environment.
$env:DEVECO_SDK_HOME = Join-Path $studio 'sdk'
$env:JAVA_HOME = Join-Path $studio 'jbr'
$env:NODE_HOME = Join-Path $studio 'tools\node'
$env:PATH = "$studio\tools\node;$studio\tools\ohpm\bin;$env:PATH"
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
  # DevEco writes signing credentials into the ignored build-profile.json5; copy the template only when absent.
  if (-not (Test-Path -LiteralPath 'build-profile.json5')) {
    Copy-Item -LiteralPath 'build-profile.template.json5' -Destination 'build-profile.json5'
  }
  $extra = @()
  if ($NoIncremental) { $extra += '--no-incremental' }
  & $node $runner $Task --mode module -p product=default -p "module=entry@$Target" -p "buildMode=$BuildMode" --no-daemon @extra
  $code = $LASTEXITCODE
} finally {
  Pop-Location
}
exit $code
```

- [ ] **Step 4: 测试模块配置与资源**

Create `entry/src/ohosTest/module.json5`:

```json5
{
  "module": {
    "name": "entry_test",
    "type": "feature",
    "mainElement": "TestAbility",
    "pages": "$profile:test_pages",
    "deviceTypes": ["phone"],
    "deliveryWithInstall": true,
    "installationFree": false,
    "abilities": [{
      "name": "TestAbility",
      "srcEntry": "./ets/testability/TestAbility.ets",
      "startWindowIcon": "$media:app_icon_foreground",
      "startWindowBackground": "$color:test_background",
      "exported": false
    }]
  }
}
```

Create `entry/src/ohosTest/resources/base/profile/test_pages.json`:

```json
{ "src": ["pages/TestHost"] }
```

Create `entry/src/ohosTest/resources/base/element/color.json`:

```json
{ "color": [{ "name": "test_background", "value": "#FFFFFF" }] }
```

- [ ] **Step 5: 测试运行器、测试 Ability 与宿主页**

Create `entry/src/ohosTest/ets/testrunner/NianjiTestRunner.ets`:

```ts
import { abilityDelegatorRegistry, TestRunner } from '@kit.TestKit';

/** TestKit 的 instrument runner 只启动测试模块的 Ability，测试在 Ability 内由 Hypium 执行。 */
export default class NianjiTestRunner implements TestRunner {
  onPrepare(): void {}

  async onRun(): Promise<void> {
    const delegator = abilityDelegatorRegistry.getAbilityDelegator();
    try {
      await delegator.startAbility({
        bundleName: abilityDelegatorRegistry.getArguments().bundleName,
        moduleName: 'entry_test',
        abilityName: 'TestAbility'
      });
    } catch {
      delegator.finishTest('TEST_ABILITY_START_FAILED', -1, (): void => {});
    }
  }
}
```

Create `entry/src/ohosTest/ets/testability/TestAbility.ets`:

```ts
import { UIAbility } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { abilityDelegatorRegistry } from '@kit.TestKit';
import { Hypium } from '@ohos/hypium';
import databaseTests from '../test/Database.test';

export default class TestAbility extends UIAbility {
  onWindowStageCreate(stage: window.WindowStage): void {
    const delegator = abilityDelegatorRegistry.getAbilityDelegator();
    stage.loadContent('pages/TestHost', (error): void => {
      if (error.code) {
        delegator.finishTest('TEST_PAGE_LOAD_FAILED', -1, (): void => {});
        return;
      }
      Hypium.hypiumTest(delegator, abilityDelegatorRegistry.getArguments(), (): void => {
        databaseTests(this.context);
      });
    });
  }
}
```

Create `entry/src/ohosTest/ets/pages/TestHost.ets`:

```ts
@Entry
@Component
struct TestHost {
  build() {
    Column() {
      Text('念迹设备测试').fontSize(16).fontColor('#333333')
    }.width('100%').height('100%').justifyContent(FlexAlign.Center).backgroundColor('#FFFFFF')
  }
}
```

- [ ] **Step 6: ArkData 核验用例（共 8 个）**

每个用例用独立的测试库 `nianji-test.db`，前后删除，不触碰正式库 `nianji.db`。设备只核验与平台相关的行为；版本号分支等纯逻辑由电脑端 `tests/database-setup.test.mjs` 覆盖。

Create `entry/src/ohosTest/ets/test/Database.test.ets`:

```ts
import { describe, it, expect, beforeEach, afterEach } from '@ohos/hypium';
import { relationalStore } from '@kit.ArkData';
import type { common } from '@kit.AbilityKit';
import { RdbDatabase } from '../../../main/ets/infrastructure/RdbDatabase';
import { UuidGenerator } from '../../../main/ets/infrastructure/UuidGenerator';
import { prepareDatabase } from '../../../main/ets/application/DatabaseSetup';
import { SqlConstraintError } from '../../../main/ets/application/SqlPort';
import type { SqlExecutor } from '../../../main/ets/application/SqlPort';
import { SCHEMA_VERSION } from '../../../main/ets/domain/Schema';

const TEST_DB: string = 'nianji-test.db';
const INSERT_RECORD: string =
  "INSERT INTO daily_record(id,task_id,local_date,mode,actual_quantity,created_at_ms,updated_at_ms) VALUES (?,'T',?,'DIRECT',?,1,1)";

async function rejectsWithConstraint(action: () => Promise<void>): Promise<boolean> {
  try {
    await action();
    return false;
  } catch (error) {
    return error instanceof SqlConstraintError;
  }
}

async function seed(db: RdbDatabase): Promise<void> {
  await db.run("INSERT INTO scripture(id,title,chapter_count,created_at_ms) VALUES ('S1','测试经',8,1)");
  await db.run("INSERT INTO scripture(id,title,chapter_count,created_at_ms) VALUES ('S2','另一经',2,1)");
  await db.run("INSERT INTO scripture_chapter VALUES ('C3','S1',3,'第3品')");
  await db.run("INSERT INTO scripture_chapter VALUES ('X1','S2',1,'第1品')");
  await db.run("INSERT INTO task(id,kind,name,unit,active_from,created_at_ms,updated_at_ms) VALUES ('T','COUNT','念佛','声','2026-11-01',1,1)");
}

async function recordCount(db: RdbDatabase): Promise<number> {
  const rows = await db.query('SELECT COUNT(*) AS n FROM daily_record');
  return Number(rows[0]['n']);
}

export default function databaseTests(context: common.UIAbilityContext): void {
  describe('ArkDataVerification', (): void => {
    let db: RdbDatabase | undefined;

    // ArkTS 不支持嵌套函数声明，用箭头函数。
    const open = async (): Promise<RdbDatabase> => {
      const opened = await RdbDatabase.open(context, TEST_DB);
      db = opened;
      await prepareDatabase(opened, new UuidGenerator());
      return opened;
    };

    beforeEach(async (): Promise<void> => {
      await relationalStore.deleteRdbStore(context, TEST_DB);
    });

    afterEach(async (): Promise<void> => {
      if (db !== undefined) await db.close();
      db = undefined;
      await relationalStore.deleteRdbStore(context, TEST_DB);
    });

    it('prepareCreatesSchemaAndEnablesForeignKeys', 0, async (): Promise<void> => {
      const opened = await open();
      const version = await opened.query("SELECT value FROM app_meta WHERE key = 'schema_version'");
      expect(String(version[0]['value'])).assertEqual(String(SCHEMA_VERSION));
      const dataset = await opened.query("SELECT value FROM app_meta WHERE key = 'dataset_id'");
      expect(dataset.length).assertEqual(1);
      const fk = await opened.query('PRAGMA foreign_keys');
      expect(Number(fk[0]['foreign_keys'])).assertEqual(1);
    });

    it('prepareIsRepeatableAndKeepsDatasetId', 0, async (): Promise<void> => {
      const opened = await open();
      const before = await opened.query("SELECT value FROM app_meta WHERE key = 'dataset_id'");
      await prepareDatabase(opened, new UuidGenerator());
      const after = await opened.query("SELECT value FROM app_meta WHERE key = 'dataset_id'");
      expect(String(after[0]['value'])).assertEqual(String(before[0]['value']));
    });

    it('dateCheckRejectsImpossibleDates', 0, async (): Promise<void> => {
      const opened = await open();
      await seed(opened);
      const rejected = await rejectsWithConstraint((): Promise<void> => opened.run(INSERT_RECORD, ['R1', '2026-02-30', 5]));
      expect(rejected).assertTrue();
      await opened.run(INSERT_RECORD, ['R2', '2024-02-29', 5]);
      expect(await recordCount(opened)).assertEqual(1);
    });

    it('compositeForeignKeyRejectsChapterOfAnotherScripture', 0, async (): Promise<void> => {
      const opened = await open();
      await seed(opened);
      const rejected = await rejectsWithConstraint((): Promise<void> => opened.run(
        "INSERT INTO task(id,kind,name,unit,scripture_id,fixed_chapter_id,active_from,created_at_ms,updated_at_ms) VALUES ('BAD','COUNT','错','次','S2','C3','2026-11-01',1,1)"));
      expect(rejected).assertTrue();
    });

    it('uniqueTaskDayIsEnforced', 0, async (): Promise<void> => {
      const opened = await open();
      await seed(opened);
      await opened.run(INSERT_RECORD, ['R1', '2026-11-05', 320]);
      const rejected = await rejectsWithConstraint((): Promise<void> => opened.run(INSERT_RECORD, ['R2', '2026-11-05', 500]));
      expect(rejected).assertTrue();
    });

    // 连续插入后核对 UPDATE/DELETE 计数：若实现误把 INSERT 的行号当计数，这里会暴露。
    it('updateReportsAffectedRowsAfterConsecutiveInserts', 0, async (): Promise<void> => {
      const opened = await open();
      await seed(opened);
      await opened.run(INSERT_RECORD, ['R1', '2026-11-04', 300]);
      await opened.run(INSERT_RECORD, ['R2', '2026-11-05', 320]);
      const first = await opened.update(
        "UPDATE daily_record SET actual_quantity = 500, row_revision = row_revision + 1 WHERE id = 'R2' AND row_revision = ?", [1]);
      const stale = await opened.update("UPDATE daily_record SET actual_quantity = 999 WHERE id = 'R2' AND row_revision = ?", [1]);
      const deleted = await opened.update('DELETE FROM daily_record');
      const none = await opened.update('DELETE FROM daily_record');
      expect(first).assertEqual(1);
      expect(stale).assertEqual(0);
      expect(deleted).assertEqual(2);
      expect(none).assertEqual(0);
    });

    it('foreignKeysAreEnforcedInsideTransactions', 0, async (): Promise<void> => {
      const opened = await open();
      let caught: Object | undefined = undefined;
      try {
        await opened.transaction(async (tx: SqlExecutor): Promise<void> => {
          await tx.run("INSERT INTO task_goal_version VALUES ('G','missing-task','2026-11-05',500,'[]',1)");
        });
      } catch (error) {
        caught = error as Object;
      }
      expect(caught instanceof SqlConstraintError).assertTrue();
    });

    it('failedTransactionRollsBackAndRethrowsOriginalError', 0, async (): Promise<void> => {
      const opened = await open();
      await seed(opened);
      const failure = new Error('STOP');
      let caught: Object | undefined = undefined;
      try {
        await opened.transaction(async (tx: SqlExecutor): Promise<void> => {
          await tx.run(INSERT_RECORD, ['R1', '2026-11-05', 320]);
          throw failure;
        });
      } catch (error) {
        caught = error as Object;
      }
      expect(caught === failure).assertTrue();
      expect(await recordCount(opened)).assertEqual(0);
    });
  });
}
```

- [ ] **Step 7: 汇总判定的测试**

`aa test` 可能在用例失败时仍返回 0，所以只按最后一行汇总判定，并要求运行数、通过数都等于预期，失败、错误、忽略都为 0。

Create `tests/device-summary.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { judgeSummary } from '../scripts/device-summary.mjs';

const line = (run, failure, error, pass, ignore) =>
  `OHOS_REPORT_RESULT: stream=Tests run: ${run}, Failure: ${failure}, Error: ${error}, Pass: ${pass}, Ignore: ${ignore}`;

test('all expected cases passing is accepted', () => {
  assert.equal(judgeSummary(`noise\n${line(8, 0, 0, 8, 0)}\nTestFinished`, 8).ok, true);
});

test('ignored, missing, failed or erroring cases are refused', () => {
  assert.equal(judgeSummary(line(8, 0, 0, 0, 8), 8).ok, false);
  assert.equal(judgeSummary(line(1, 0, 0, 1, 0), 8).ok, false);
  assert.equal(judgeSummary(line(8, 1, 0, 7, 0), 8).ok, false);
  assert.equal(judgeSummary(line(8, 0, 1, 7, 0), 8).ok, false);
  assert.equal(judgeSummary('TestFinished-ResultCode: 0', 8).ok, false);
});

test('the last summary line decides', () => {
  assert.equal(judgeSummary(`${line(8, 0, 0, 8, 0)}\n${line(8, 1, 0, 7, 0)}`, 8).ok, false);
  assert.equal(judgeSummary(`${line(8, 1, 0, 7, 0)}\n${line(8, 0, 0, 8, 0)}`, 8).ok, true);
});
```

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/device-summary.test.mjs`
Expected: FAIL，`Cannot find module` 指向 `scripts/device-summary.mjs`

- [ ] **Step 8: 汇总判定实现**

Create `scripts/device-summary.mjs`:

```js
// 判定 `aa test` 输出的 Hypium 汇总；用法：node scripts/device-summary.mjs <预期用例数> <输出文件>
import { readFileSync } from 'node:fs';

const PATTERN = /OHOS_REPORT_RESULT: stream=Tests run: (\d+), Failure: (\d+), Error: (\d+), Pass: (\d+), Ignore: (\d+)/g;

export function judgeSummary(output, expected) {
  const summaries = [...output.matchAll(PATTERN)];
  if (summaries.length === 0) return { ok: false, reason: 'No test summary in the output' };
  const last = summaries[summaries.length - 1];
  const [run, failure, error, pass, ignore] = last.slice(1).map(Number);
  const ok = run === expected && pass === expected && failure === 0 && error === 0 && ignore === 0;
  return { ok, reason: ok ? last[0] : `Expected ${expected} passing cases, got: ${last[0]}` };
}

if (process.argv[1]?.endsWith('device-summary.mjs')) {
  const [expected, file] = process.argv.slice(2);
  const verdict = judgeSummary(readFileSync(file, 'utf8'), Number(expected));
  console.log(verdict.reason);
  process.exit(verdict.ok ? 0 : 1);
}
```

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/device-summary.test.mjs`
Expected: `ℹ pass 3`、`ℹ fail 0`

- [ ] **Step 9: 设备测试脚本**

Create `scripts/device-test.ps1`:

```powershell
param(
  [Parameter(Mandatory = $true)][string]$Target,
  [int]$Expected = 8,
  [int]$TimeoutMs = 60000
)
$ErrorActionPreference = 'Stop'
$studio = if ($env:DEVECO_HOME) { $env:DEVECO_HOME } else { 'D:\Apps\DevEco Studio' }
$hdc = Join-Path $studio 'sdk\default\openharmony\toolchains\hdc.exe'
$node = Join-Path $studio 'tools\node\node.exe'
$root = Split-Path -Parent $PSScriptRoot
$main = Join-Path $root 'entry\build\default\outputs\default\entry-default-signed.hap'
$test = Join-Path $root 'entry\build\default\outputs\ohosTest\entry-ohosTest-signed.hap'
$log = Join-Path $root 'entry\build\device-test-output.txt'
foreach ($hap in @($main, $test)) {
  if (-not (Test-Path -LiteralPath $hap)) { throw "Missing $hap; build and sign both targets first" }
}
& $hdc -t $Target install -r $main
if ($LASTEXITCODE -ne 0) { throw 'Installing the main HAP failed' }
& $hdc -t $Target install -r $test
if ($LASTEXITCODE -ne 0) { throw 'Installing the test HAP failed' }
$output = & $hdc -t $Target shell aa test -b com.app.nianji -m entry_test -s unittest NianjiTestRunner -s timeout $TimeoutMs | Out-String
$hdcCode = $LASTEXITCODE
Write-Host $output
Set-Content -LiteralPath $log -Value $output -Encoding UTF8
if ($hdcCode -ne 0) { throw "hdc exited with $hdcCode" }
# aa test can exit 0 even when cases fail; the summary judge decides.
& $node (Join-Path $PSScriptRoot 'device-summary.mjs') $Expected $log
if ($LASTEXITCODE -ne 0) { throw 'Device tests did not all pass' }
Write-Host '==> device tests passed'
```

- [ ] **Step 10: 完整检查同时编译设备测试包**

In `scripts/check.ps1` replace:

```powershell
    if ($LASTEXITCODE -ne 0) { throw 'PackageHap failed' }
  }
```

with:

```powershell
    if ($LASTEXITCODE -ne 0) { throw 'PackageHap failed' }
    Write-Host '==> PackageHap ohosTest (unsigned)'
    & (Join-Path $PSScriptRoot 'hvigor.ps1') -Task 'ohosTest@PackageHap' -Target ohosTest -NoIncremental
    if ($LASTEXITCODE -ne 0) { throw 'ohosTest PackageHap failed' }
  }
```

- [ ] **Step 11: 编译两个目标并跑全部测试**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`
Expected: 两次 `BUILD SUCCESSFUL`，存在 `entry/build/default/outputs/ohosTest/entry-ohosTest-unsigned.hap`，测试 `ℹ fail 0`，`==> check.ps1 passed`。
若 ArkTS 编译拒绝 `RdbDatabase.ets` 或测试文件，记录报错原文，按报错最小修改后重跑本步。

- [ ] **Step 12: Commit**

```bash
git add -A
git status --short   # 确认没有 oh_modules/、build/、build-profile.json5
git commit -m "新增 ArkData 核验设备测试包与结果判定"
```

---

### Task 4A: ArkData 外键差异的修正（设备核验后补充）

**背景（2026-11-05 测试机诊断）：** ArkData 的普通查询走读连接，`createTransaction` 的事务跑在单独连接上，`PRAGMA foreign_keys=ON` 只作用于执行它的写连接；SQLite 规定事务内不能再开启外键。实测：直接写入孤儿记录被拒绝（14800032），但事务内写入孤儿记录成功；事务内 `PRAGMA foreign_key_check` 能准确查出违规。旧式 `beginTransaction` 虽执行外键，但事务内查询读不到自己刚写的数据，不采用。

**修正：** 事务提交前执行 `PRAGMA foreign_key_check`，有违规则回滚并抛 `SqlConstraintError`；电脑端事务用 `PRAGMA defer_foreign_keys = ON`，使外键错误同样在提交时报告；结构不再使用 `ON DELETE CASCADE`（设备事务内级联不会触发），改为 `ON DELETE RESTRICT`，子记录由服务显式删除；初始化改为试写孤儿记录确认外键生效，不再回读开关。

**Files:**
- Modify: `entry/src/main/ets/application/SqlPort.ts`（注释）、`entry/src/main/ets/application/DatabaseSetup.ts`、`entry/src/main/ets/domain/Schema.ts`、`entry/src/main/ets/infrastructure/RdbDatabase.ets`、`tests/support/node-sql.mjs`
- Modify: `tests/sql-port.test.mjs`、`tests/database-setup.test.mjs`、`tests/schema.test.mjs`、`entry/src/ohosTest/ets/test/Database.test.ets`、`scripts/device-test.ps1`

- [ ] **Step 1: 电脑端先写失败的测试**

Append to `tests/sql-port.test.mjs`:

```js
test('foreign key violations inside a transaction are reported at commit and roll back', async () => {
  const db = openNodeDatabase();
  await db.run('PRAGMA foreign_keys = ON');
  await db.run('CREATE TABLE parent (id TEXT PRIMARY KEY)');
  await db.run('CREATE TABLE child (id TEXT PRIMARY KEY, parent_id TEXT NOT NULL REFERENCES parent(id))');
  let insertedWithoutError = false;
  await assert.rejects(db.transaction(async tx => {
    await tx.run("INSERT INTO child VALUES ('c1', 'missing')");
    insertedWithoutError = true;
  }), SqlConstraintError);
  assert.equal(insertedWithoutError, true);
  assert.deepEqual(await db.query('SELECT COUNT(*) AS n FROM child'), [{ n: 0 }]);
});
```

Append to `tests/database-setup.test.mjs`:

```js
test('foreign keys that are not enforced are detected by a probe write', async () => {
  const db = openNodeDatabase();
  // node:sqlite 默认开启外键；先关掉，再拦截开启语句，模拟外键开不起来的平台。
  await db.run('PRAGMA foreign_keys = OFF');
  const ignoringPragma = {
    ...db,
    async run(sql, args) {
      if (/^PRAGMA foreign_keys/i.test(sql)) return;
      return db.run(sql, args);
    },
  };
  await assert.rejects(prepareDatabase(ignoringPragma, sequenceIds()), rejectsWith('FOREIGN_KEYS_OFF'));
  assert.deepEqual(await db.query("SELECT COUNT(*) AS n FROM task_goal_version WHERE id = '__fk_probe__'"), [{ n: 0 }]);
});
```

Append to `tests/schema.test.mjs`:

```js
test('deleting a parent with children is restricted rather than cascaded', () => {
  const { run } = open();
  insertRecord(run, 'RS', '2026-11-06', 'SUBTASK', null);
  run("INSERT INTO daily_subtask_detail VALUES ('RS','morning','早课',200)");
  rejects(() => run("DELETE FROM daily_record WHERE id = 'RS'"));
  run("INSERT INTO free_chapter_day(id,scripture_id,local_date,created_at_ms,updated_at_ms) VALUES ('F1','S1','2026-11-05',1,1)");
  run("INSERT INTO free_chapter_item VALUES ('F1','S1','C3',2)");
  rejects(() => run("DELETE FROM free_chapter_day WHERE id = 'F1'"));
});
```

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/sql-port.test.mjs tests/database-setup.test.mjs tests/schema.test.mjs`
Expected: 3 项 FAIL（事务内孤儿记录在写入时就被拒绝，`insertedWithoutError` 为 false；外键探测不存在；删除父记录被级联而非拒绝）

- [ ] **Step 2: 结构改为 RESTRICT**

In `entry/src/main/ets/domain/Schema.ts` replace:

```ts
    FOREIGN KEY (record_id) REFERENCES daily_record(id) ON DELETE CASCADE
```

with:

```ts
    FOREIGN KEY (record_id) REFERENCES daily_record(id) ON DELETE RESTRICT
```

and replace:

```ts
    FOREIGN KEY (free_day_id, scripture_id) REFERENCES free_chapter_day(id, scripture_id) ON DELETE CASCADE,
```

with:

```ts
    FOREIGN KEY (free_day_id, scripture_id) REFERENCES free_chapter_day(id, scripture_id) ON DELETE RESTRICT,
```

In the file header comment, after the line ` * 跨表规则（记录模式与任务类型、日期区间、子任务键等）由业务服务按 domain 规则函数校验。` add:

```ts
 * 不使用 ON DELETE CASCADE：设备上事务连接不执行外键，级联不会触发；子记录由服务显式删除（ADR-022）。
```

- [ ] **Step 3: 端口注释**

In `entry/src/main/ets/application/SqlPort.ts` replace:

```ts
  /** 在一个写事务内执行 work；work 或提交失败时回滚并原样抛出原错误。不支持嵌套。 */
```

with:

```ts
  /**
   * 在一个写事务内执行 work；work 或提交失败时回滚并原样抛出原错误。不支持嵌套。
   * 外键违规在提交时才报告为 SqlConstraintError（ArkData 事务连接不执行外键，见 ADR-022）。
   */
```

- [ ] **Step 4: Node 实现对齐提交时检查**

In `tests/support/node-sql.mjs` replace:

```js
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = await work(executor);
        db.exec('COMMIT');
        return result;
```

with:

```js
      db.exec('BEGIN IMMEDIATE');
      // 与设备一致：外键违规在提交时才报告。
      db.exec('PRAGMA defer_foreign_keys = ON');
      try {
        const result = await work(executor);
        guarded(() => db.exec('COMMIT'));
        return result;
```

- [ ] **Step 5: 初始化改为试写确认外键**

Replace the whole of `entry/src/main/ets/application/DatabaseSetup.ts` with:

```ts
/**
 * 打开数据库后调用一次：开启外键、按需建表、确认结构版本、确认外键生效、确保数据集身份。可重复调用。
 */
import { SCHEMA_STATEMENTS, SCHEMA_VERSION } from '../domain/Schema';
import type { IdGenerator } from './Ids';
import { SqlConstraintError } from './SqlPort';
import type { SqlDatabase } from './SqlPort';

export class DatabaseSetupError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'DatabaseSetupError';
    this.code = code;
  }
}

async function storedSchemaVersion(db: SqlDatabase): Promise<number | null> {
  const tables = await db.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'app_meta'");
  if (tables.length === 0) return null;
  const rows = await db.query("SELECT value FROM app_meta WHERE key = 'schema_version'");
  if (rows.length === 0) throw new DatabaseSetupError('SCHEMA_VERSION_MISSING', 'app_meta has no schema_version');
  const raw = String(rows[0]['value']);
  if (!/^\d+$/.test(raw)) throw new DatabaseSetupError('SCHEMA_VERSION_INVALID', `Invalid schema_version: ${raw}`);
  return Number(raw);
}

// 回读 PRAGMA 不可靠（ArkData 的查询走读连接），所以试写一条孤儿记录，确认写入路径会拒绝。
async function assertForeignKeysEnforced(db: SqlDatabase): Promise<void> {
  try {
    await db.run(
      "INSERT INTO task_goal_version(id, task_id, effective_from, daily_target, subtask_plan_json, created_at_ms) " +
      "VALUES ('__fk_probe__', '__missing__', '2000-01-01', NULL, '[]', 0)");
  } catch (error) {
    if (error instanceof SqlConstraintError) return;
    throw error as Error;
  }
  await db.run("DELETE FROM task_goal_version WHERE id = '__fk_probe__'");
  throw new DatabaseSetupError('FOREIGN_KEYS_OFF', 'Foreign keys are not enforced');
}

export async function prepareDatabase(db: SqlDatabase, ids: IdGenerator): Promise<void> {
  await db.run('PRAGMA foreign_keys = ON');

  const version = await storedSchemaVersion(db);
  if (version === null) {
    await db.transaction(async (tx): Promise<void> => {
      for (const statement of SCHEMA_STATEMENTS) await tx.run(statement);
    });
  } else if (version > SCHEMA_VERSION) {
    throw new DatabaseSetupError('SCHEMA_TOO_NEW', `Stored schema ${version} is newer than ${SCHEMA_VERSION}`);
  } else if (version < SCHEMA_VERSION) {
    throw new DatabaseSetupError('NO_MIGRATION', `No migration from schema ${version} to ${SCHEMA_VERSION}`);
  }

  await assertForeignKeysEnforced(db);

  await db.transaction(async (tx): Promise<void> => {
    const existing = await tx.query("SELECT value FROM app_meta WHERE key = 'dataset_id'");
    if (existing.length === 0) await tx.run("INSERT INTO app_meta(key, value) VALUES('dataset_id', ?)", [ids.next()]);
  });
}
```

- [ ] **Step 6: 运行电脑端测试，确认通过**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/*.test.mjs`
Expected: `ℹ pass 73`、`ℹ fail 0`

- [ ] **Step 7: ArkData 实现在提交前检查外键**

In `entry/src/main/ets/infrastructure/RdbDatabase.ets` add after the `readRows` function:

```ts
// ArkData 的事务连接不执行外键（ADR-022），提交前检查全部外键；有违规即视为约束错误。
async function assertNoForeignKeyViolations(executor: SqlExecutor): Promise<void> {
  const violations = await executor.query('PRAGMA foreign_key_check');
  if (violations.length > 0) {
    const first = violations[0];
    throw new SqlConstraintError(`FOREIGN KEY constraint failed: ${String(first['table'])} -> ${String(first['parent'])}`);
  }
}
```

and in `RdbDatabase.transaction` replace:

```ts
      const result = await work(executor);
      await tx.commit();
```

with:

```ts
      const result = await work(executor);
      await assertNoForeignKeyViolations(executor);
      await tx.commit();
```

- [ ] **Step 8: 设备用例同步（共 9 个）**

In `entry/src/ohosTest/ets/test/Database.test.ets`:

1. 在 `prepareCreatesSchemaAndEnablesForeignKeys` 中，把

```ts
      const fk = await opened.query('PRAGMA foreign_keys');
      expect(Number(fk[0]['foreign_keys'])).assertEqual(1);
```

替换为（查询走读连接，回读不可靠，改为验证写入路径的行为）：

```ts
      const rejected = await rejectsWithConstraint((): Promise<void> => opened.run(
        "INSERT INTO task_goal_version VALUES ('G','missing-task','2026-11-05',500,'[]',1)"));
      expect(rejected).assertTrue();
```

2. 在 `foreignKeysAreEnforcedInsideTransactions` 的最后一行 `expect(caught instanceof SqlConstraintError).assertTrue();` 之后加：

```ts
      const rows = await opened.query("SELECT COUNT(*) AS n FROM task_goal_version WHERE id = 'G'");
      expect(Number(rows[0]['n'])).assertEqual(0);
```

3. 在 `failedTransactionRollsBackAndRethrowsOriginalError` 用例之后（`describe` 结束之前）加入第 9 个用例：

```ts
    it('deletingParentWithChildrenIsRestricted', 0, async (): Promise<void> => {
      const opened = await open();
      await seed(opened);
      await opened.run("INSERT INTO daily_record(id,task_id,local_date,mode,created_at_ms,updated_at_ms) VALUES ('RS','T','2026-11-06','SUBTASK',1,1)");
      await opened.run("INSERT INTO daily_subtask_detail VALUES ('RS','morning','早课',200)");
      const direct = await rejectsWithConstraint((): Promise<void> => opened.run("DELETE FROM daily_record WHERE id = 'RS'"));
      let caught: Object | undefined = undefined;
      try {
        await opened.transaction(async (tx: SqlExecutor): Promise<void> => {
          await tx.run("DELETE FROM daily_record WHERE id = 'RS'");
        });
      } catch (error) {
        caught = error as Object;
      }
      expect(direct).assertTrue();
      expect(caught instanceof SqlConstraintError).assertTrue();
      expect(await recordCount(opened)).assertEqual(1);
    });
```

In `scripts/device-test.ps1` replace `[int]$Expected = 8,` with `[int]$Expected = 9,`.

- [ ] **Step 9: 完整检查（编译两个目标）**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`
Expected: 两次 `BUILD SUCCESSFUL`、`ℹ pass 73`、`ℹ fail 0`、`==> check.ps1 passed`

- [ ] **Step 10: Commit**

```bash
git add -A
git commit -m "修正 ArkData 事务不执行外键：提交前检查、电脑端延迟外键、结构改用 RESTRICT"
```

---

### Task 5: 在模拟器或测试机上运行核验（需用户授权）

**Files:**
- Modify: `docs/technical-design.md`、`docs/work.md`

- [ ] **Step 1: 用户配置签名**

在 DevEco Studio 打开 `D:\Project\Demo`，File → Project Structure → Signing Configs，勾选 Automatically generate signature（需登录华为账号）。DevEco 会把凭据写入被忽略的 `build-profile.json5`；不得提交该文件。

- [ ] **Step 2: 签名两个目标**

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/hvigor.ps1 -Task 'default@SignHap' -NoIncremental
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/hvigor.ps1 -Task 'ohosTest@SignHap' -Target ohosTest -NoIncremental
```

Expected: 存在 `entry/build/default/outputs/default/entry-default-signed.hap` 与 `entry/build/default/outputs/ohosTest/entry-ohosTest-signed.hap`。

- [ ] **Step 3: 安装并运行（用户指定设备）**

先列出设备：`& 'D:\Apps\DevEco Studio\sdk\default\openharmony\toolchains\hdc.exe' list targets`，由用户确认使用哪一台。

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/device-test.ps1 -Target <设备标识>`
Expected: 输出 `OHOS_REPORT_RESULT: stream=Tests run: 9, Failure: 0, Error: 0, Pass: 9, Ignore: 0` 与 `==> device tests passed`

- [ ] **Step 4: 任一用例失败时**

不要放宽断言。逐条记录失败用例名与报错原文；属于平台差异的（例如 `date()` 不可用、事务连接未继承外键、UPDATE/DELETE 不返回行数），在 `docs/work.md` 的“## 下一步”前新增一节“## 平台核验未通过项”，每项写现象与下一步（调整 `Schema.ts` 的约束写法或 `RdbDatabase` 的实现方式），回到对应 Task 修改后重跑。

- [ ] **Step 5: 记录核验结论**

全部通过后，在 `docs/technical-design.md` 的“## 平台待核验”中，把第1、2项替换为下面两行（日期、设备与系统版本按实际运行填写，例如 `2026-11-06`、`nova 14 Pro，HarmonyOS 6.0.0.130`）：

```markdown
1. ArkData 事务与连接：`createTransaction`（IMMEDIATE）的提交与回滚、提交前外键检查（ADR-022）、UPDATE/DELETE 返回受影响行数，已于 2026-11-06 在 nova 14 Pro（HarmonyOS 6.0.0.130）上由 `entry/src/ohosTest/ets/test/Database.test.ets` 验证通过。
2. 约束行为：直接写入路径的外键（`PRAGMA foreign_keys=ON` 只作用于写连接）、复合外键、`RESTRICT`、`CHECK (date(x, '+0 days') IS x)`（设备 SQLite 3.44.4 上不带修饰符的 `date(x)` 放过不存在的日期）、`UNIQUE(task_id, local_date)` 在 ArkData 上与 SQLite 参考一致，同上验证。提交或回滚本身失败的路径难以在设备上人为制造，暂无自动化覆盖。
```

并把“## 模块地图”中“数据库结构”一行的状态 `已实现（ArkData 未核验）` 改为 `已实现（ArkData 已核验）`。

- [ ] **Step 6: Commit**

```bash
git add docs/technical-design.md docs/work.md
git commit -m "记录 ArkData 核验结论"
```

---

### Task 6: 文档同步

按 Task 5 的实际结果写：全部通过时用下文；有未通过项时，“现状”与“下一步”如实写明卡在哪一项，模块地图状态保持“未核验”。

**Files:**
- Modify: `docs/technical-design.md`、`docs/quality.md`、`docs/work.md`、`README.md`

- [ ] **Step 1: 技术设计**

1. “## 当前代码形态”表格末尾加两行：

```markdown
| `entry/src/main/ets/application/` | 数据库端口 `SqlPort`（`run`／`update`／`query`／`transaction`）、`IdGenerator` 与数据库初始化 `prepareDatabase` |
| `entry/src/main/ets/infrastructure/` | ArkData 实现 `RdbDatabase`、系统 UUID |
```

2. “## 模块地图”表中“记数圈换算”一行之后加入：

```markdown
| 数据库端口与初始化 | `application/SqlPort.ts`、`application/DatabaseSetup.ts` `prepareDatabase` | 已实现 |
| ArkData 实现 | `infrastructure/RdbDatabase.ets` `RdbDatabase.open/run/update/query/transaction` | 已实现（设备核验见平台待核验） |
```

3. “## 事实目录与所有者”表中“数据集身份与结构版本”一行的“唯一写者”改为 `` `prepareDatabase`（启动初始化，迁移出现后含迁移） ``。
4. “## 重要决策”表末尾加一行：`| ADR-022 | Accepted 2026-11-05（设备核验发现） | ArkData 的查询走读连接、`createTransaction` 事务跑在单独连接上，`PRAGMA foreign_keys` 只作用于写连接，事务内不执行外键。处理：事务提交前执行 `PRAGMA foreign_key_check`，违规回滚并报约束错误；电脑端事务用 `defer_foreign_keys` 使报错时机一致；结构不用 `ON DELETE CASCADE`，子记录由服务显式删除；初始化以试写孤儿记录确认外键。代价：事务内外键错误在提交时才报告；旧式 `beginTransaction` 事务内读不到自己的写入，不采用 |`
5. “## 事务与幂等”一节末尾加一条：`- 数据库端口只对 UPDATE/DELETE 返回受影响行数（\`update\`），乐观并发一律用它判断；其余写语句用 \`run\`。事务失败后回滚也失败时抛 \`SqlRollbackError\`，保留两个错误，调用方不得当作已回滚。`

- [ ] **Step 2: 质量与验收**

“## 测试复用生产代码”正文末尾加：`数据库相关测试通过 \`tests/support/node-sql.mjs\` 用真实 SQLite 实现数据库端口，这是电脑端唯一的平台替身，其事务按 ADR-022 在提交时检查外键以与设备一致。ArkData 实现由设备测试 \`entry/src/ohosTest/ets/test/Database.test.ets\` 核验与平台相关的部分：建表与外键生效、重复初始化、日期检查、复合外键、唯一约束、UPDATE/DELETE 计数、事务提交前外键检查与回滚、删除父记录受限；版本号分支等纯逻辑只在电脑端覆盖。设备测试结果只按汇总行判定，要求用例数、通过数都等于预期。`

- [ ] **Step 3: 工作清单**

1. “## 现状”正文替换为：`HarmonyOS 工程骨架已建立；业务规则在 \`domain/\`，数据库端口、初始化与 ArkData 实现已完成并在设备上核验；尚无业务服务与页面。`
2. “## 下一步”第1项替换为：

```markdown
1. **计划 B2：任务、经典与设置服务**（`TaskService`、`ScriptureService`、`SettingsService` 及仓储），随后 B3 记录服务与查询、B4 备份与恢复，并补齐下列守护缺口。
```

3. “## 不变量守护缺口”末尾加：`- 事务提交或回滚本身失败时的错误传播（\`SqlRollbackError\`）：设备上难以人为制造，暂无自动化覆盖`

- [ ] **Step 4: README**

“## 常用命令”代码块末尾加：

```powershell
# 设备测试（需已签名两个目标，并获授权安装到指定设备）
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/device-test.ps1 -Target <设备标识>
```

并把代码块中“完整检查”一行注释改为：`# 完整检查：编译主包与设备测试包（无签名）+ 全部测试 + domain/application 类型检查`。“## 环境”列表中 DevEco 一条末尾加：`首次需运行 \`ohpm install\` 安装测试框架。`

- [ ] **Step 5: 运行完整检查**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`
Expected: 两次 `BUILD SUCCESSFUL`、`ℹ fail 0`、`==> check.ps1 passed`

- [ ] **Step 6: Commit**

```bash
git add docs/technical-design.md docs/quality.md docs/work.md README.md
git commit -m "文档同步计划 B1：数据库端口、初始化与设备测试"
```
