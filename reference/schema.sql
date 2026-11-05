-- 念迹 | 数据库模式 / schemaVersion=1（v0.5）
-- SQLite 参考 DDL；迁移至 HarmonyOS ArkData 时需在目标 SDK 真机验证 SQL/PRAGMA 与 date() 支持。
-- 所有 UUID 由应用层生成；日期列为修习日 YYYY-MM-DD，CHECK 用 date(x) IS x 拒绝格式错误和不存在的日期。
-- 跨表规则（记录模式与任务类型、日期区间、子任务键等）由业务服务按 reference/src 校验。
PRAGMA foreign_keys = ON;

-- key/value 设置与元数据：schema_version、dataset_id、day_start_hour（日界时间）。
-- day_start_hour 缺行时取代码默认值 DEFAULT_DAY_START_HOUR，不在此重复默认值。
CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scripture (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  segment_unit TEXT NOT NULL DEFAULT '品' CHECK (length(trim(segment_unit)) > 0),
  chapter_count INTEGER NOT NULL CHECK (chapter_count BETWEEN 1 AND 1000),
  structure_version INTEGER NOT NULL DEFAULT 1 CHECK (structure_version >= 1),
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  created_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS scripture_chapter (
  id TEXT PRIMARY KEY,
  scripture_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL CHECK (ordinal >= 1),
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  UNIQUE (scripture_id, ordinal),
  UNIQUE (id, scripture_id),
  FOREIGN KEY (scripture_id) REFERENCES scripture(id) ON DELETE RESTRICT
);

-- 顺序任务的单位来自 scripture.segment_unit，本表 unit 为 NULL，避免两处维护同一事实。
CREATE TABLE IF NOT EXISTS task (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('COUNT', 'SEQUENTIAL')),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  unit TEXT,
  scripture_id TEXT,
  fixed_chapter_id TEXT,
  active_from TEXT NOT NULL CHECK (date(active_from) IS active_from),
  archived_from TEXT CHECK (archived_from IS NULL OR date(archived_from) IS archived_from),
  baseline_quantity INTEGER NOT NULL DEFAULT 0 CHECK (baseline_quantity >= 0),
  baseline_books INTEGER NOT NULL DEFAULT 0 CHECK (baseline_books >= 0),
  baseline_progress INTEGER NOT NULL DEFAULT 0 CHECK (baseline_progress >= 0),
  long_goal INTEGER CHECK (long_goal IS NULL OR long_goal > 0),
  record_revision INTEGER NOT NULL DEFAULT 0 CHECK (record_revision >= 0),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  FOREIGN KEY (scripture_id) REFERENCES scripture(id) ON DELETE RESTRICT,
  FOREIGN KEY (fixed_chapter_id, scripture_id) REFERENCES scripture_chapter(id, scripture_id) ON DELETE RESTRICT,
  CHECK (archived_from IS NULL OR archived_from >= active_from),
  CHECK (
    (kind = 'SEQUENTIAL' AND scripture_id IS NOT NULL AND fixed_chapter_id IS NULL
       AND unit IS NULL AND baseline_quantity = 0)
    OR
    (kind = 'COUNT' AND unit IS NOT NULL AND length(trim(unit)) > 0
       AND baseline_books = 0 AND baseline_progress = 0
       AND ((scripture_id IS NULL AND fixed_chapter_id IS NULL)
         OR (scripture_id IS NOT NULL AND fixed_chapter_id IS NOT NULL)))
  )
);

-- 每个 task 在每个生效日只有一份目标配置。
-- subtask_plan_json: [{"key":"uuid","name":"早课","target":200}, ...]，顺序即显示顺序；
-- 内容由 reference/src/goals.ts validateGoalVersion 校验，历史版本不可追溯修改。
CREATE TABLE IF NOT EXISTS task_goal_version (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  effective_from TEXT NOT NULL CHECK (date(effective_from) IS effective_from),
  daily_target INTEGER CHECK (daily_target IS NULL OR daily_target > 0),
  subtask_plan_json TEXT NOT NULL DEFAULT '[]',
  created_at_ms INTEGER NOT NULL,
  UNIQUE (task_id, effective_from),
  FOREIGN KEY (task_id) REFERENCES task(id) ON DELETE RESTRICT
);

-- DIRECT 和 SEQUENTIAL 的实际量存于 actual_quantity；SUBTASK 仅以子项明细为真源。
-- seq_confirmed_start_ordinal 是历史核对锚点，不是统计计数真源。
CREATE TABLE IF NOT EXISTS daily_record (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  local_date TEXT NOT NULL CHECK (date(local_date) IS local_date),
  mode TEXT NOT NULL CHECK (mode IN ('DIRECT', 'SUBTASK', 'SEQUENTIAL')),
  actual_quantity INTEGER,
  seq_confirmed_start_ordinal INTEGER,
  row_revision INTEGER NOT NULL DEFAULT 1 CHECK (row_revision >= 1),
  note TEXT,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  UNIQUE (task_id, local_date),
  FOREIGN KEY (task_id) REFERENCES task(id) ON DELETE RESTRICT,
  CHECK (
    (mode = 'DIRECT' AND actual_quantity IS NOT NULL AND actual_quantity BETWEEN 1 AND 1000000
     AND seq_confirmed_start_ordinal IS NULL)
    OR
    (mode = 'SEQUENTIAL' AND actual_quantity IS NOT NULL AND actual_quantity BETWEEN 1 AND 1000000
     AND seq_confirmed_start_ordinal IS NOT NULL AND seq_confirmed_start_ordinal BETWEEN 1 AND 1000)
    OR
    (mode = 'SUBTASK' AND actual_quantity IS NULL AND seq_confirmed_start_ordinal IS NULL)
  )
);

CREATE TABLE IF NOT EXISTS daily_subtask_detail (
  record_id TEXT NOT NULL,
  subtask_key TEXT NOT NULL CHECK (length(trim(subtask_key)) > 0),
  title_snapshot TEXT NOT NULL CHECK (length(trim(title_snapshot)) > 0),
  actual_quantity INTEGER NOT NULL CHECK (actual_quantity BETWEEN 0 AND 1000000),
  PRIMARY KEY (record_id, subtask_key),
  FOREIGN KEY (record_id) REFERENCES daily_record(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS free_chapter_day (
  id TEXT PRIMARY KEY,
  scripture_id TEXT NOT NULL,
  local_date TEXT NOT NULL CHECK (date(local_date) IS local_date),
  note TEXT,
  row_revision INTEGER NOT NULL DEFAULT 1 CHECK (row_revision >= 1),
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  UNIQUE (scripture_id, local_date),
  UNIQUE (id, scripture_id),
  FOREIGN KEY (scripture_id) REFERENCES scripture(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS free_chapter_item (
  free_day_id TEXT NOT NULL,
  scripture_id TEXT NOT NULL,
  chapter_id TEXT NOT NULL,
  repeat_count INTEGER NOT NULL CHECK (repeat_count BETWEEN 1 AND 1000000),
  PRIMARY KEY (free_day_id, chapter_id),
  FOREIGN KEY (free_day_id, scripture_id) REFERENCES free_chapter_day(id, scripture_id) ON DELETE CASCADE,
  FOREIGN KEY (chapter_id, scripture_id) REFERENCES scripture_chapter(id, scripture_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_daily_local_date ON daily_record(local_date);
CREATE INDEX IF NOT EXISTS idx_free_local_date ON free_chapter_day(local_date);
CREATE INDEX IF NOT EXISTS idx_goal_effective ON task_goal_version(task_id, effective_from DESC);
CREATE INDEX IF NOT EXISTS idx_task_active_sort ON task(active_from, archived_from, sort_order);

INSERT OR IGNORE INTO app_meta(key, value) VALUES('schema_version', '1');
-- app_meta.dataset_id 由应用首次启动生成；备份恢复时连同其他数据一并恢复。
