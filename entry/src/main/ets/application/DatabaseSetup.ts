/**
 * 打开数据库后调用一次：开启外键、按需建表或把旧结构逐步迁移到当前版本、确认外键生效、确保数据集身份。可重复调用。
 */
import { SCHEMA_MIGRATIONS, SCHEMA_STATEMENTS, SCHEMA_VERSION } from '../domain/Schema';
import type { IdGenerator } from './Ids';
import { SqlConstraintError } from './SqlPort';
import type { SqlDatabase } from './SqlPort';

/** 正式数据库文件名。 */
export const DATABASE_NAME: string = 'nianji.db';
/** 设备界面测试启动应用时用这个参数指定另一个数据库文件，正式记录不受测试影响。 */
export const UITEST_DATABASE_PARAM: string = 'nianji.uitestDatabase';
const UITEST_DATABASE_PATTERN: RegExp = /^nianji-uitest[a-z0-9-]*\.db$/;

/** 启动参数里的库名只在调试构建接受 nianji-uitest 开头的测试库；正式包或参数不合规时用正式数据库。 */
export function databaseNameFor(requested: Object | null | undefined, allowTestDatabase: boolean): string {
  if (!allowTestDatabase) return DATABASE_NAME;
  return typeof requested === 'string' && UITEST_DATABASE_PATTERN.test(requested) ? requested : DATABASE_NAME;
}

/** 只看解析后的库名，缺省或非法参数仍是正式会话。 */
export function participatesInSystemBackup(databaseName: string): boolean {
  return databaseName === DATABASE_NAME;
}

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

/**
 * 从 from 版本逐步升到当前版本。每一步的语句与 schema_version 的更新在同一事务里：
 * 中途失败整步回滚，库仍停在上一版本，下次启动重试；不改动已有的行。缺哪一步就拒绝，不猜测。
 */
async function migrate(db: SqlDatabase, from: number): Promise<void> {
  for (let version = from; version < SCHEMA_VERSION; version++) {
    const statements: string[] | undefined = SCHEMA_MIGRATIONS.get(version);
    if (statements === undefined) {
      throw new DatabaseSetupError('NO_MIGRATION', `No migration from schema ${version} to ${SCHEMA_VERSION}`);
    }
    await db.transaction(async (tx): Promise<void> => {
      for (const statement of statements) await tx.run(statement);
      await tx.run("UPDATE app_meta SET value = ? WHERE key = 'schema_version'", [String(version + 1)]);
    });
  }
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
    await migrate(db, version);
  }

  await assertForeignKeysEnforced(db);

  await db.transaction(async (tx): Promise<void> => {
    const existing = await tx.query("SELECT value FROM app_meta WHERE key = 'dataset_id'");
    if (existing.length === 0) await tx.run("INSERT INTO app_meta(key, value) VALUES('dataset_id', ?)", [ids.next()]);
  });
}
