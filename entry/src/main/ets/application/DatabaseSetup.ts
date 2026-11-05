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
