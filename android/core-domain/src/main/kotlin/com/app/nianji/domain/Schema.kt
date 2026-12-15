package com.app.nianji.domain

/** SQLite 数据库结构版本，与鸿蒙 entry/src/main/ets/domain/Schema.ts 严格字节语义一致。 */
const val SCHEMA_VERSION: Int = 3

private val LONG_GOAL_HISTORY_STATEMENTS: List<String> = listOf(
    """CREATE TABLE IF NOT EXISTS task_long_goal_history (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL,
    long_goal INTEGER NOT NULL CHECK (long_goal > 0),
    replaced_on TEXT NOT NULL CHECK (date(replaced_on, '+0 days') IS replaced_on),
    created_at_ms INTEGER NOT NULL,
    FOREIGN KEY (task_id) REFERENCES task(id) ON DELETE RESTRICT
  )""",
    "CREATE INDEX IF NOT EXISTS idx_long_goal_history_task ON task_long_goal_history(task_id, replaced_on)",
)

private val V3_STATEMENTS: List<String> = listOf(
    """CREATE TABLE IF NOT EXISTS task_schedule_version (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL,
    effective_from TEXT NOT NULL CHECK (date(effective_from, '+0 days') IS effective_from),
    schedule_json TEXT NOT NULL CHECK (length(trim(schedule_json)) > 0),
    created_at_ms INTEGER NOT NULL,
    UNIQUE (task_id, effective_from),
    FOREIGN KEY (task_id) REFERENCES task(id) ON DELETE RESTRICT
  )""",
    "CREATE INDEX IF NOT EXISTS idx_schedule_effective ON task_schedule_version(task_id, effective_from DESC)",
    """CREATE TABLE IF NOT EXISTS task_pause (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL,
    start_date TEXT NOT NULL CHECK (date(start_date, '+0 days') IS start_date),
    resume_date TEXT CHECK (resume_date IS NULL OR (date(resume_date, '+0 days') IS resume_date AND resume_date > start_date)),
    created_at_ms INTEGER NOT NULL,
    updated_at_ms INTEGER NOT NULL,
    FOREIGN KEY (task_id) REFERENCES task(id) ON DELETE RESTRICT
  )""",
    "CREATE INDEX IF NOT EXISTS idx_task_pause_task ON task_pause(task_id, start_date)",
    """CREATE TABLE IF NOT EXISTS daily_note (
    local_date TEXT PRIMARY KEY CHECK (date(local_date, '+0 days') IS local_date),
    content TEXT NOT NULL CHECK (content = trim(content) AND length(content) BETWEEN 1 AND 100),
    created_at_ms INTEGER NOT NULL,
    updated_at_ms INTEGER NOT NULL
  )""",
)

val SCHEMA_MIGRATIONS: Map<Int, List<String>> = mapOf(
    1 to LONG_GOAL_HISTORY_STATEMENTS,
    2 to V3_STATEMENTS,
)

val SCHEMA_STATEMENTS: List<String> = listOf(
    """CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )""",
    """CREATE TABLE IF NOT EXISTS scripture (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL CHECK (length(trim(title)) > 0),
    segment_unit TEXT NOT NULL DEFAULT '品' CHECK (length(trim(segment_unit)) > 0),
    chapter_count INTEGER NOT NULL CHECK (chapter_count BETWEEN 1 AND 1000),
    structure_version INTEGER NOT NULL DEFAULT 1 CHECK (structure_version >= 1),
    archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
    created_at_ms INTEGER NOT NULL
  )""",
    """CREATE TABLE IF NOT EXISTS scripture_chapter (
    id TEXT PRIMARY KEY,
    scripture_id TEXT NOT NULL,
    ordinal INTEGER NOT NULL CHECK (ordinal >= 1),
    title TEXT NOT NULL CHECK (length(trim(title)) > 0),
    UNIQUE (scripture_id, ordinal),
    UNIQUE (id, scripture_id),
    FOREIGN KEY (scripture_id) REFERENCES scripture(id) ON DELETE RESTRICT
  )""",
    """CREATE TABLE IF NOT EXISTS task (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('COUNT', 'SEQUENTIAL')),
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),
    unit TEXT,
    scripture_id TEXT,
    fixed_chapter_id TEXT,
    active_from TEXT NOT NULL CHECK (date(active_from, '+0 days') IS active_from),
    archived_from TEXT CHECK (archived_from IS NULL OR date(archived_from, '+0 days') IS archived_from),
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
  )""",
    """CREATE TABLE IF NOT EXISTS task_goal_version (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL,
    effective_from TEXT NOT NULL CHECK (date(effective_from, '+0 days') IS effective_from),
    daily_target INTEGER CHECK (daily_target IS NULL OR daily_target > 0),
    subtask_plan_json TEXT NOT NULL DEFAULT '[]',
    created_at_ms INTEGER NOT NULL,
    UNIQUE (task_id, effective_from),
    FOREIGN KEY (task_id) REFERENCES task(id) ON DELETE RESTRICT
  )""",
    """CREATE TABLE IF NOT EXISTS daily_record (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL,
    local_date TEXT NOT NULL CHECK (date(local_date, '+0 days') IS local_date),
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
  )""",
    """CREATE TABLE IF NOT EXISTS daily_subtask_detail (
    record_id TEXT NOT NULL,
    subtask_key TEXT NOT NULL CHECK (length(trim(subtask_key)) > 0),
    title_snapshot TEXT NOT NULL CHECK (length(trim(title_snapshot)) > 0),
    actual_quantity INTEGER NOT NULL CHECK (actual_quantity BETWEEN 0 AND 1000000),
    PRIMARY KEY (record_id, subtask_key),
    FOREIGN KEY (record_id) REFERENCES daily_record(id) ON DELETE RESTRICT
  )""",
    """CREATE TABLE IF NOT EXISTS free_chapter_day (
    id TEXT PRIMARY KEY,
    scripture_id TEXT NOT NULL,
    local_date TEXT NOT NULL CHECK (date(local_date, '+0 days') IS local_date),
    note TEXT,
    row_revision INTEGER NOT NULL DEFAULT 1 CHECK (row_revision >= 1),
    created_at_ms INTEGER NOT NULL,
    updated_at_ms INTEGER NOT NULL,
    UNIQUE (scripture_id, local_date),
    UNIQUE (id, scripture_id),
    FOREIGN KEY (scripture_id) REFERENCES scripture(id) ON DELETE RESTRICT
  )""",
    """CREATE TABLE IF NOT EXISTS free_chapter_item (
    free_day_id TEXT NOT NULL,
    scripture_id TEXT NOT NULL,
    chapter_id TEXT NOT NULL,
    repeat_count INTEGER NOT NULL CHECK (repeat_count BETWEEN 1 AND 1000000),
    PRIMARY KEY (free_day_id, chapter_id),
    FOREIGN KEY (free_day_id, scripture_id) REFERENCES free_chapter_day(id, scripture_id) ON DELETE RESTRICT,
    FOREIGN KEY (chapter_id, scripture_id) REFERENCES scripture_chapter(id, scripture_id) ON DELETE RESTRICT
  )""",
    "CREATE INDEX IF NOT EXISTS idx_daily_local_date ON daily_record(local_date)",
    "CREATE INDEX IF NOT EXISTS idx_free_local_date ON free_chapter_day(local_date)",
    "CREATE INDEX IF NOT EXISTS idx_goal_effective ON task_goal_version(task_id, effective_from DESC)",
    "CREATE INDEX IF NOT EXISTS idx_task_active_sort ON task(active_from, archived_from, sort_order)",
) + LONG_GOAL_HISTORY_STATEMENTS + V3_STATEMENTS + listOf(
    "INSERT OR IGNORE INTO app_meta(key, value) VALUES('schema_version', '$SCHEMA_VERSION')",
)
