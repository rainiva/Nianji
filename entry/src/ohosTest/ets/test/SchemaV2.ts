/**
 * 冻结的结构版本 2 建表语句（2026-12-09 从 domain/Schema.ts 原样导出，在 V1.1 升版本 3 之前）。
 * 迁移测试（电脑端与设备）按它建出真实的 v2 旧库；不要随 Schema.ts 修改。
 */
import { SCHEMA_V1_STATEMENTS } from './SchemaV1';

export const SCHEMA_V2_STATEMENTS: string[] = [
  ...SCHEMA_V1_STATEMENTS.slice(0, -1),
  `CREATE TABLE IF NOT EXISTS task_long_goal_history (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL,
    long_goal INTEGER NOT NULL CHECK (long_goal > 0),
    replaced_on TEXT NOT NULL CHECK (date(replaced_on, '+0 days') IS replaced_on),
    created_at_ms INTEGER NOT NULL,
    FOREIGN KEY (task_id) REFERENCES task(id) ON DELETE RESTRICT
  )`,
  'CREATE INDEX IF NOT EXISTS idx_long_goal_history_task ON task_long_goal_history(task_id, replaced_on)',
  "INSERT OR IGNORE INTO app_meta(key, value) VALUES('schema_version', '2')",
];
