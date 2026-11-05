# 计划 A：工程骨架与业务规则迁移 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 建立可编译的 HarmonyOS 工程，把 `reference/` 的业务规则迁入 `entry/src/main/ets/domain/` 成为唯一真源，并补上界面要用的记数圈换算与今日概览规则。

**Architecture:** 沿用卷舒的做法：`domain/` 与 `application/` 写成普通 `.ts`，不依赖任何 `@kit`/`@ohos` 模块，用 DevEco 自带的 Node 在电脑上直接测试（Node 原生去类型 + 一个解析钩子补全无扩展名导入）；页面与平台适配写 `.ets`，由 hvigor 编译。建表语句改为 TypeScript 常量，测试改用 Node 内置 `node:sqlite`，去掉 Python 依赖。分层方向由解析导入语句的测试守护。

**Tech Stack:** HarmonyOS SDK 26.0.0（DevEco Studio，`D:\Apps\DevEco Studio`，可用 `DEVECO_HOME` 覆盖）、ArkTS/ArkUI、hvigor、Node 24（DevEco 自带）`node:test` 与 `node:sqlite`、DevEco 自带 TypeScript 4.9.5（只用于解析导入）。

**整体路线：** 本计划是三份中的第一份。计划 B：数据层与应用服务（ArkData 约束核验、仓储与事务、各服务、备份恢复，含模拟器测试）。计划 C：界面（记数圈组件、今日页与记录面板、历史与影响预览、统计、新建编辑、经典、设置、握姿适配、深色与大字号、真机验收、整理设计规范）。B、C 依赖本计划落地后的真实接口，届时再写。

**开工前需用户确认的两个值**（写入后难改）：
- 应用包名：本计划用 `com.app.nianji`。
- 目标 SDK：本计划用 `26.0.0`（本机 SDK 与卷舒相同；智感握姿只要求 API 20 以上）。

---

## 文件结构

| 文件 | 职责 |
|---|---|
| `entry/src/main/ets/domain/LocalDate.ts` | 修习日、日期合法性、日界换算（自 `reference/src/localDate.ts` 迁入） |
| `entry/src/main/ets/domain/Sequential.ts` | 顺序投影、历史影响、锚点核对（自 `sequential.ts`） |
| `entry/src/main/ets/domain/Goals.ts` | 目标版本与当日状态（自 `goals.ts`） |
| `entry/src/main/ets/domain/DailyRecord.ts` | 日记录与自由选品校验（自 `dailyRecord.ts`） |
| `entry/src/main/ets/domain/TaskRules.ts` | 任务生命周期规则（自 `taskRules.ts`） |
| `entry/src/main/ets/domain/Stats.ts` | 累计、天数口径、今日概览（自 `stats.ts`，新增 `todaySummary`） |
| `entry/src/main/ets/domain/CountCircles.ts` | 记数圈换算（新增） |
| `entry/src/main/ets/domain/Schema.ts` | 建表语句与结构版本（取代 `reference/schema.sql`） |
| `tests/register-ets.mjs` | 测试解析钩子：为 `entry/src/main/ets` 内的无扩展名相对导入补 `.ts` |
| `tests/schema.test.mjs` | 建表约束测试（取代 `tests/test_schema.py`） |
| `tests/count-circles.test.mjs` | 记数圈换算测试 |
| `tests/layering.test.mjs` | 分层方向检查 |
| `AppScope/…`、`entry/…`、`build-profile.template.json5`、`hvigorfile.ts`、`hvigor/hvigor-config.json5`、`oh-package.json5` | HarmonyOS 工程骨架 |
| `entry/src/main/ets/entryability/EntryAbility.ets`、`entry/src/main/ets/pages/Index.ets` | 最小可启动入口（页面由计划 C 替换） |
| `scripts/hvigor.ps1` | hvigor 构建入口 |
| `scripts/check.ps1` | 完整检查（编译 + 测试）；`-Quick` 只跑测试 |

---

### Task 1: 规则迁入 `domain/`，测试改为运行迁入后的代码

**Files:**
- Create: `tests/register-ets.mjs`
- Move: `reference/src/*.ts` → `entry/src/main/ets/domain/*.ts`（改名见下）
- Modify: `tests/sequential.test.mjs`、`tests/daily-rules.test.mjs`、`tests/local-date.test.mjs`（导入路径）
- Modify: `scripts/check.ps1`（加载钩子）

- [ ] **Step 1: 记录迁移前基线**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`
Expected: `ℹ pass 37`、`Ran 10 tests`、`==> check.ps1 passed`

- [ ] **Step 2: 写解析钩子**

Create `tests/register-ets.mjs`:

```js
// ArkTS 工程内的相对导入不写扩展名；测试时为 entry/src/main/ets 下的这类导入补上 .ts，
// 不改写源码本身。通过 node --import 预加载。
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

registerHooks({
  resolve(specifier, context, next) {
    const parent = context.parentURL ?? '';
    if (/^\.\.?\//.test(specifier) && !/\.[a-z]+$/i.test(specifier) && parent.includes('/entry/src/main/ets/')) {
      const candidate = new URL(`${specifier}.ts`, parent);
      if (existsSync(fileURLToPath(candidate))) return next(candidate.href, context);
    }
    return next(specifier, context);
  },
});
```

- [ ] **Step 3: 移动并改名源文件**

```bash
mkdir -p entry/src/main/ets/domain
git mv reference/src/localDate.ts entry/src/main/ets/domain/LocalDate.ts
git mv reference/src/sequential.ts entry/src/main/ets/domain/Sequential.ts
git mv reference/src/goals.ts entry/src/main/ets/domain/Goals.ts
git mv reference/src/dailyRecord.ts entry/src/main/ets/domain/DailyRecord.ts
git mv reference/src/taskRules.ts entry/src/main/ets/domain/TaskRules.ts
git mv reference/src/stats.ts entry/src/main/ets/domain/Stats.ts
```

- [ ] **Step 4: 源文件内的导入改为无扩展名并对应新文件名**

```bash
cd entry/src/main/ets/domain
sed -i "s#'./localDate.ts'#'./LocalDate'#; s#'./goals.ts'#'./Goals'#; s#'./sequential.ts'#'./Sequential'#; s#'./dailyRecord.ts'#'./DailyRecord'#" *.ts
grep -n "from '" *.ts
```

Expected: 所有相对导入形如 `from './LocalDate'`、`from './Goals'`、`from './Sequential'`、`from './DailyRecord'`，不再出现 `.ts'`。

- [ ] **Step 5: 测试文件改为导入迁入后的模块**

```bash
cd tests
sed -i "s#'../reference/src/sequential.ts'#'../entry/src/main/ets/domain/Sequential.ts'#; s#'../reference/src/dailyRecord.ts'#'../entry/src/main/ets/domain/DailyRecord.ts'#; s#'../reference/src/goals.ts'#'../entry/src/main/ets/domain/Goals.ts'#; s#'../reference/src/stats.ts'#'../entry/src/main/ets/domain/Stats.ts'#; s#'../reference/src/taskRules.ts'#'../entry/src/main/ets/domain/TaskRules.ts'#; s#'../reference/src/localDate.ts'#'../entry/src/main/ets/domain/LocalDate.ts'#" *.test.mjs
grep -n "reference/" *.test.mjs || echo "无旧路径"
```

Expected: `无旧路径`

- [ ] **Step 6: 检查脚本预加载钩子**

In `scripts/check.ps1` replace:

```powershell
  & node --no-warnings --test (Get-ChildItem -Path (Join-Path $root 'tests') -Filter '*.test.mjs' -Name | ForEach-Object { "tests/$_" })
```

with:

```powershell
  & node --no-warnings --import ./tests/register-ets.mjs --test (Get-ChildItem -Path (Join-Path $root 'tests') -Filter '*.test.mjs' -Name | ForEach-Object { "tests/$_" })
```

- [ ] **Step 7: 运行检查，结果与基线一致**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`
Expected: `ℹ pass 37`、`Ran 10 tests`、`==> check.ps1 passed`

- [ ] **Step 8: 确认钩子是必需的（防止测试意外绕过迁入代码）**

Run: `node --no-warnings --test tests/sequential.test.mjs`
Expected: FAIL，报错包含 `Cannot find module` 且指向 `entry/src/main/ets/domain/LocalDate`（证明测试确实加载了迁入后的代码，且依赖钩子解析无扩展名导入）。

- [ ] **Step 9: Commit**

```bash
git add -A
git commit -m "将业务规则迁入 entry/src/main/ets/domain，测试运行迁入后的代码"
```

---

### Task 2: 建表语句改为 TypeScript 常量，约束测试改用 `node:sqlite`

**Files:**
- Create: `entry/src/main/ets/domain/Schema.ts`
- Create: `tests/schema.test.mjs`
- Delete: `reference/schema.sql`、`tests/test_schema.py`、`reference/`
- Modify: `scripts/check.ps1`（去掉 Python 步骤）

- [ ] **Step 1: 先写新的约束测试**

Create `tests/schema.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA_STATEMENTS, SCHEMA_VERSION } from '../entry/src/main/ets/domain/Schema.ts';

// SQLite 参考约束；不代表 HarmonyOS ArkData 已验证（见技术设计“平台待核验”）。
function open() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  for (const statement of SCHEMA_STATEMENTS) db.exec(statement);
  const run = (sql, ...params) => db.prepare(sql).run(...params);
  run("INSERT INTO scripture(id,title,chapter_count,created_at_ms) VALUES ('S1','测试经',8,1)");
  run("INSERT INTO scripture(id,title,chapter_count,created_at_ms) VALUES ('S2','另一经',2,1)");
  for (let i = 1; i <= 8; i++) run('INSERT INTO scripture_chapter VALUES (?,?,?,?)', `C${i}`, 'S1', i, `第${i}品`);
  run("INSERT INTO scripture_chapter VALUES ('X1','S2',1,'第1品')");
  run("INSERT INTO task(id,kind,name,unit,active_from,created_at_ms,updated_at_ms) VALUES ('TCOUNT','COUNT','念佛','声','2026-11-01',1,1)");
  return { db, run };
}

const rejects = fn => assert.throws(fn, /constraint failed/);
const insertTask = (run, id, kind, unit, scripture = null, chapter = null) => run(
  "INSERT INTO task(id,kind,name,unit,scripture_id,fixed_chapter_id,active_from,created_at_ms,updated_at_ms) VALUES (?,?,'任务',?,?,?,'2026-11-01',1,1)",
  id, kind, unit, scripture, chapter);
const insertRecord = (run, id, date, mode = 'DIRECT', quantity = 5) => run(
  "INSERT INTO daily_record(id,task_id,local_date,mode,actual_quantity,created_at_ms,updated_at_ms) VALUES (?,'TCOUNT',?,?,?,1,1)",
  id, date, mode, quantity);

test('schema records its version and enables foreign keys', () => {
  const { db } = open();
  assert.equal(db.prepare("SELECT value FROM app_meta WHERE key='schema_version'").get().value, String(SCHEMA_VERSION));
  assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
});

test('chapter ordinals are unique within a scripture', () => {
  const { run } = open();
  rejects(() => run("INSERT INTO scripture_chapter VALUES ('CX','S1',1,'重复第1品')"));
});

test('sequential tasks take their unit from the scripture', () => {
  const { run } = open();
  run("UPDATE scripture SET segment_unit='卷' WHERE id='S2'");
  insertTask(run, 'TSEQ', 'SEQUENTIAL', null, 'S1');
  rejects(() => insertTask(run, 'TSEQ2', 'SEQUENTIAL', '卷', 'S2'));
  rejects(() => insertTask(run, 'TC2', 'COUNT', null));
});

test('a fixed chapter must belong to its scripture', () => {
  const { run } = open();
  insertTask(run, 'TFIX', 'COUNT', '次', 'S1', 'C3');
  rejects(() => insertTask(run, 'BAD', 'COUNT', '次', 'S2', 'C3'));
});

test('dates must be real calendar dates', () => {
  const { run } = open();
  for (const bad of ['2026-02-30', '2026/11/4', '2026-11-5']) rejects(() => insertRecord(run, `R-${bad}`, bad));
  rejects(() => run("INSERT INTO task(id,kind,name,unit,active_from,created_at_ms,updated_at_ms) VALUES ('TB','COUNT','x','声','2026-02-30',1,1)"));
  rejects(() => run("INSERT INTO task_goal_version VALUES ('G','TCOUNT','2026/11/01',500,'[]',1)"));
});

test('one record per task and day; zero is not a record', () => {
  const { run } = open();
  insertRecord(run, 'R1', '2026-11-05', 'DIRECT', 320);
  rejects(() => insertRecord(run, 'R2', '2026-11-05', 'DIRECT', 500));
  rejects(() => insertRecord(run, 'RZ', '2026-11-06', 'DIRECT', 0));
});

test('row revision supports optimistic updates', () => {
  const { db, run } = open();
  insertRecord(run, 'R1', '2026-11-05', 'DIRECT', 320);
  run("UPDATE daily_record SET actual_quantity=500,row_revision=row_revision+1 WHERE id='R1' AND row_revision=1");
  assert.deepEqual({ ...db.prepare("SELECT actual_quantity,row_revision FROM daily_record WHERE id='R1'").get() },
    { actual_quantity: 500, row_revision: 2 });
  assert.equal(run("UPDATE daily_record SET actual_quantity=999 WHERE id='R1' AND row_revision=1").changes, 0);
});

test('subtask details hold per-item quantities and reject negatives', () => {
  const { db, run } = open();
  insertRecord(run, 'RS', '2026-11-06', 'SUBTASK', null);
  run("INSERT INTO daily_subtask_detail VALUES ('RS','morning','早课',200)");
  run("INSERT INTO daily_subtask_detail VALUES ('RS','evening','晚课',120)");
  assert.equal(db.prepare("SELECT SUM(actual_quantity) AS total FROM daily_subtask_detail WHERE record_id='RS'").get().total, 320);
  rejects(() => run("INSERT INTO daily_subtask_detail VALUES ('RS','bad','坏值',-1)"));
});

test('free chapter items belong to their scripture and are unique per day', () => {
  const { run } = open();
  run("INSERT INTO free_chapter_day(id,scripture_id,local_date,created_at_ms,updated_at_ms) VALUES ('F1','S1','2026-11-05',1,1)");
  run("INSERT INTO free_chapter_item VALUES ('F1','S1','C3',2)");
  rejects(() => run("INSERT INTO free_chapter_item VALUES ('F1','S1','X1',2)"));
  rejects(() => run("INSERT INTO free_chapter_item VALUES ('F1','S1','C3',2)"));
});
```

- [ ] **Step 2: 运行，确认因模块不存在而失败**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/schema.test.mjs`
Expected: FAIL，`Cannot find module` 指向 `domain/Schema.ts`

- [ ] **Step 3: 写 `Schema.ts`（内容与 `reference/schema.sql` 一致，去掉 PRAGMA，版本号只定义一处）**

Create `entry/src/main/ets/domain/Schema.ts`:

```ts
/**
 * 数据库结构（SQLite 方言）。仓储按顺序逐条执行；外键开关由仓储打开连接时设置。
 * 日期列为修习日 YYYY-MM-DD，CHECK 用 date(x) IS x 拒绝格式错误与不存在的日期。
 * 跨表规则（记录模式与任务类型、日期区间、子任务键等）由业务服务按 domain 规则函数校验。
 */
export const SCHEMA_VERSION: number = 1;

export const SCHEMA_STATEMENTS: string[] = [
  // key/value 设置与元数据：schema_version、dataset_id、day_start_hour、one_hand_mode。
  `CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS scripture (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL CHECK (length(trim(title)) > 0),
    segment_unit TEXT NOT NULL DEFAULT '品' CHECK (length(trim(segment_unit)) > 0),
    chapter_count INTEGER NOT NULL CHECK (chapter_count BETWEEN 1 AND 1000),
    structure_version INTEGER NOT NULL DEFAULT 1 CHECK (structure_version >= 1),
    archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
    created_at_ms INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS scripture_chapter (
    id TEXT PRIMARY KEY,
    scripture_id TEXT NOT NULL,
    ordinal INTEGER NOT NULL CHECK (ordinal >= 1),
    title TEXT NOT NULL CHECK (length(trim(title)) > 0),
    UNIQUE (scripture_id, ordinal),
    UNIQUE (id, scripture_id),
    FOREIGN KEY (scripture_id) REFERENCES scripture(id) ON DELETE RESTRICT
  )`,
  // 顺序任务的单位来自 scripture.segment_unit，本表 unit 为 NULL。
  `CREATE TABLE IF NOT EXISTS task (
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
  )`,
  // subtask_plan_json: [{"key":"uuid","name":"早课","target":200}, ...]，内容由 Goals.validateGoalVersion 校验。
  `CREATE TABLE IF NOT EXISTS task_goal_version (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL,
    effective_from TEXT NOT NULL CHECK (date(effective_from) IS effective_from),
    daily_target INTEGER CHECK (daily_target IS NULL OR daily_target > 0),
    subtask_plan_json TEXT NOT NULL DEFAULT '[]',
    created_at_ms INTEGER NOT NULL,
    UNIQUE (task_id, effective_from),
    FOREIGN KEY (task_id) REFERENCES task(id) ON DELETE RESTRICT
  )`,
  // SUBTASK 模式只以子项明细为真源；seq_confirmed_start_ordinal 是核对锚点，不是计数真源。
  `CREATE TABLE IF NOT EXISTS daily_record (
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
  )`,
  `CREATE TABLE IF NOT EXISTS daily_subtask_detail (
    record_id TEXT NOT NULL,
    subtask_key TEXT NOT NULL CHECK (length(trim(subtask_key)) > 0),
    title_snapshot TEXT NOT NULL CHECK (length(trim(title_snapshot)) > 0),
    actual_quantity INTEGER NOT NULL CHECK (actual_quantity BETWEEN 0 AND 1000000),
    PRIMARY KEY (record_id, subtask_key),
    FOREIGN KEY (record_id) REFERENCES daily_record(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS free_chapter_day (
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
  )`,
  `CREATE TABLE IF NOT EXISTS free_chapter_item (
    free_day_id TEXT NOT NULL,
    scripture_id TEXT NOT NULL,
    chapter_id TEXT NOT NULL,
    repeat_count INTEGER NOT NULL CHECK (repeat_count BETWEEN 1 AND 1000000),
    PRIMARY KEY (free_day_id, chapter_id),
    FOREIGN KEY (free_day_id, scripture_id) REFERENCES free_chapter_day(id, scripture_id) ON DELETE CASCADE,
    FOREIGN KEY (chapter_id, scripture_id) REFERENCES scripture_chapter(id, scripture_id) ON DELETE RESTRICT
  )`,
  'CREATE INDEX IF NOT EXISTS idx_daily_local_date ON daily_record(local_date)',
  'CREATE INDEX IF NOT EXISTS idx_free_local_date ON free_chapter_day(local_date)',
  'CREATE INDEX IF NOT EXISTS idx_goal_effective ON task_goal_version(task_id, effective_from DESC)',
  'CREATE INDEX IF NOT EXISTS idx_task_active_sort ON task(active_from, archived_from, sort_order)',
  `INSERT OR IGNORE INTO app_meta(key, value) VALUES('schema_version', '${SCHEMA_VERSION}')`
];
```

- [ ] **Step 4: 运行新测试，确认通过**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/schema.test.mjs`
Expected: `ℹ pass 9`、`ℹ fail 0`

- [ ] **Step 5: 删除旧的 SQL 文件、Python 测试与 `reference/`**

```bash
git rm reference/schema.sql tests/test_schema.py
rmdir reference/src reference 2>/dev/null; ls reference 2>/dev/null || echo "reference 已删除"
```

Expected: `reference 已删除`

- [ ] **Step 6: 检查脚本去掉 Python 步骤**

In `scripts/check.ps1` delete these three lines:

```powershell
  Write-Host '==> python -m unittest'
  & python -B -m unittest discover -s tests -p 'test_*.py'
  if ($LASTEXITCODE -ne 0) { throw 'python unittest failed' }
```

- [ ] **Step 7: 运行完整检查**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`
Expected: `ℹ pass 46`（37 + 9）、`==> check.ps1 passed`，输出中不再有 `python`。

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "建表语句改为 domain/Schema.ts，约束测试改用 node:sqlite"
```

---

### Task 3: 记数圈换算 `CountCircles.ts`

规则见产品规划“视觉方向：念佛记数图”与验收 AC-36～AC-38。

**Files:**
- Create: `tests/count-circles.test.mjs`
- Create: `entry/src/main/ets/domain/CountCircles.ts`

- [ ] **Step 1: 写失败的测试**

Create `tests/count-circles.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  circleUnit, dailyCircles, subtaskCircles, sequentialCircles, longGoalCircles
} from '../entry/src/main/ets/domain/CountCircles.ts';

test('the unit is the smallest 1/2/3/5 x 10^k that keeps at most ten circles', () => {
  const cases = [[1, 1], [7, 1], [10, 1], [11, 2], [20, 2], [31, 5], [320, 50], [500, 50], [30000, 3000], [100000, 10000]];
  for (const [target, unit] of cases) assert.equal(circleUnit(target), unit, `target ${target}`);
  assert.throws(() => circleUnit(0));
  assert.throws(() => circleUnit(2.5));
});

test('daily circles fill by actual quantity and never exceed the target', () => {
  assert.deepEqual(dailyCircles(500, 320), { unit: 50, segments: [{ circles: 10, filled: 6.4 }], overflow: 0 });
  assert.deepEqual(dailyCircles(500, null), { unit: 50, segments: [{ circles: 10, filled: 0 }], overflow: 0 });
  assert.deepEqual(dailyCircles(500, 700), { unit: 50, segments: [{ circles: 10, filled: 10 }], overflow: 200 });
  assert.deepEqual(dailyCircles(1, 1), { unit: 1, segments: [{ circles: 1, filled: 1 }], overflow: 0 });
});

test('a short last circle fills completely when the target is reached', () => {
  assert.deepEqual(dailyCircles(320, 310).segments, [{ circles: 7, filled: 6.5 }]);
  assert.deepEqual(dailyCircles(320, 320).segments, [{ circles: 7, filled: 7 }]);
  const large = dailyCircles(30000, 19600);
  assert.equal(large.unit, 3000);
  assert.equal(large.segments[0].circles, 10);
  assert.ok(Math.abs(large.segments[0].filled - 19600 / 3000) < 1e-9);
});

test('subtasks split the circles into segments by their own targets', () => {
  assert.deepEqual(subtaskCircles([200, 300], [200, null]),
    { unit: 50, segments: [{ circles: 4, filled: 4 }, { circles: 6, filled: 0 }], overflow: 0 });
  assert.deepEqual(subtaskCircles([200, 300], [200, 120]).segments,
    [{ circles: 4, filled: 4 }, { circles: 6, filled: 2.4 }]);
  assert.equal(subtaskCircles([200, 300], [400, 300]).overflow, 200);
  assert.equal(subtaskCircles([200, 300], [null, null]).overflow, 0);
});

test('many small subtasks coarsen the unit until the circles fit', () => {
  const result = subtaskCircles([14, 14, 14, 14, 14, 15, 15], [null, null, null, null, null, null, null]);
  assert.equal(result.unit, 20);
  assert.deepEqual(result.segments.map(s => s.circles), [1, 1, 1, 1, 1, 1, 1]);
  assert.throws(() => subtaskCircles([200], [null, null]));
});

test('sequential circles show every chapter up to thirty, otherwise the current ten', () => {
  assert.deepEqual(sequentialCircles(28, 7), { firstOrdinal: 1, circles: 28, filled: 7 });
  assert.deepEqual(sequentialCircles(30, 29), { firstOrdinal: 1, circles: 30, filled: 29 });
  assert.deepEqual(sequentialCircles(80, 37), { firstOrdinal: 31, circles: 10, filled: 7 });
  assert.deepEqual(sequentialCircles(85, 84), { firstOrdinal: 81, circles: 5, filled: 4 });
  assert.throws(() => sequentialCircles(8, 8));
});

test('long goals use a row up to thirty units, otherwise the 108-circle lotus', () => {
  assert.deepEqual(longGoalCircles(186400, 1000000), { circles: 108, filled: 20, reached: false });
  assert.deepEqual(longGoalCircles(1000000, 1000000), { circles: 108, filled: 108, reached: true });
  assert.deepEqual(longGoalCircles(0, 31), { circles: 108, filled: 0, reached: false });
  assert.deepEqual(longGoalCircles(3, 10), { circles: 10, filled: 3, reached: false });
  assert.deepEqual(longGoalCircles(12, 10), { circles: 10, filled: 10, reached: true });
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/count-circles.test.mjs`
Expected: FAIL，`Cannot find module` 指向 `domain/CountCircles.ts`

- [ ] **Step 3: 实现**

Create `entry/src/main/ets/domain/CountCircles.ts`:

```ts
/**
 * 记数圈换算：每圈代表多少、画几个圈、填到哪里。页面只按结果绘制，不自行换算。
 */
export const MAX_DAILY_CIRCLES: number = 10;
export const LOTUS_CIRCLES: number = 108;
export const ROW_GOAL_LIMIT: number = 30;
export const FULL_SEQUENCE_LIMIT: number = 30;
export const SEQUENCE_WINDOW: number = 10;

const NICE_STEPS: number[] = [1, 2, 3, 5];

export interface CircleSegment {
  circles: number;  // 本段圈数
  filled: number;   // 已填圈数，可为小数，0..circles
}

export interface DailyCircles {
  unit: number;     // 每圈代表的数量；每段最后一圈可能不足一整圈
  segments: CircleSegment[];
  overflow: number; // 超出目标的数量，未超出为 0
}

export interface SequenceCircles {
  firstOrdinal: number; // 第一个圈对应的段号
  circles: number;
  filled: number;
}

export interface GoalCircles {
  circles: number;
  filled: number;   // 整数
  reached: boolean;
}

function assertPositiveInteger(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 1) throw new Error(`${name} must be a positive integer`);
}

function nextUnit(unit: number): number {
  let magnitude = 1;
  while (magnitude * 10 <= unit) magnitude *= 10;
  const index = NICE_STEPS.indexOf(unit / magnitude);
  return index < NICE_STEPS.length - 1 ? NICE_STEPS[index + 1] * magnitude : magnitude * 10;
}

/** 1、2、3、5 乘以 10 的整数次方中，使圈数不超过 10 的最小值。 */
export function circleUnit(target: number): number {
  assertPositiveInteger(target, 'target');
  let unit = 1;
  while (Math.ceil(target / unit) > MAX_DAILY_CIRCLES) unit = nextUnit(unit);
  return unit;
}

function segment(target: number, actual: number | null, unit: number): CircleSegment {
  const circles = Math.ceil(target / unit);
  const done = actual === null ? 0 : Math.min(actual, target);
  if (done >= target) return { circles, filled: circles };
  const lastStart = (circles - 1) * unit;
  if (done <= lastStart) return { circles, filled: done / unit };
  return { circles, filled: circles - 1 + (done - lastStart) / (target - lastStart) };
}

export function dailyCircles(target: number, actual: number | null): DailyCircles {
  const unit = circleUnit(target);
  const overflow = actual === null ? 0 : Math.max(0, actual - target);
  return { unit, segments: [segment(target, actual, unit)], overflow };
}

/** 子任务按各自目标分段；圈数超过上限时放大每圈数量，每个子项至少一圈。 */
export function subtaskCircles(targets: number[], actuals: (number | null)[]): DailyCircles {
  if (targets.length === 0 || targets.length !== actuals.length) {
    throw new Error('Subtask targets and actuals must align');
  }
  targets.forEach((target: number): void => assertPositiveInteger(target, 'subtask target'));
  const total = targets.reduce((sum: number, target: number): number => sum + target, 0);
  const limit = Math.max(MAX_DAILY_CIRCLES, targets.length);
  let unit = circleUnit(total);
  while (targets.reduce((sum: number, target: number): number => sum + Math.ceil(target / unit), 0) > limit) {
    unit = nextUnit(unit);
  }
  const segments = targets.map((target: number, index: number): CircleSegment => segment(target, actuals[index], unit));
  const recorded = actuals.some((actual: number | null): boolean => actual !== null);
  const done = actuals.reduce((sum: number, actual: number | null): number => sum + (actual ?? 0), 0);
  return { unit, segments, overflow: recorded ? Math.max(0, done - total) : 0 };
}

/** 段数不超过 30 时一段一圈；更长的经只显示当前这十段。 */
export function sequentialCircles(chapterCount: number, progressChapters: number): SequenceCircles {
  assertPositiveInteger(chapterCount, 'chapterCount');
  if (!Number.isSafeInteger(progressChapters) || progressChapters < 0 || progressChapters >= chapterCount) {
    throw new Error('Invalid progress');
  }
  if (chapterCount <= FULL_SEQUENCE_LIMIT) return { firstOrdinal: 1, circles: chapterCount, filled: progressChapters };
  const start = Math.floor(progressChapters / SEQUENCE_WINDOW) * SEQUENCE_WINDOW;
  return { firstOrdinal: start + 1, circles: Math.min(SEQUENCE_WINDOW, chapterCount - start), filled: progressChapters - start };
}

/** 长期目标不超过 30 时一单位一圈；否则为 108 圈莲花，每圈为目标的 1/108。 */
export function longGoalCircles(total: number, goal: number): GoalCircles {
  assertPositiveInteger(goal, 'goal');
  if (!Number.isSafeInteger(total) || total < 0) throw new Error('total must be a nonnegative integer');
  const reached = total >= goal;
  if (goal <= ROW_GOAL_LIMIT) return { circles: goal, filled: Math.min(total, goal), reached };
  return { circles: LOTUS_CIRCLES, filled: reached ? LOTUS_CIRCLES : Math.floor((total / goal) * LOTUS_CIRCLES), reached };
}
```

- [ ] **Step 4: 运行，确认通过**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/count-circles.test.mjs`
Expected: `ℹ pass 7`、`ℹ fail 0`

- [ ] **Step 5: 故意改坏一条规则，确认测试能抓到**

在 `CountCircles.ts` 中把 `if (done >= target) return { circles, filled: circles };` 临时改为 `if (done >= target) return { circles, filled: circles - 1 };`，再运行 Step 4 的命令。（注意：改成 `done > target` 不是有效的改坏方式，刚好达标时会落入最后一圈的公式，结果相同。）
Expected: FAIL（至少 `daily circles fill by actual quantity…` 与 `a short last circle fills completely…` 失败）。然后改回原样，再次运行 Step 4，Expected: PASS。

- [ ] **Step 6: Commit**

```bash
git add tests/count-circles.test.mjs entry/src/main/ets/domain/CountCircles.ts
git commit -m "新增记数圈换算规则与测试"
```

---

### Task 4: 今日概览 `todaySummary`

规则见产品规划 P-09“今日概览”：已记录项数／今日任务数，已达标项数／有目标的任务数；自由选品不计入（调用方只传入当天生效的日课）。

**Files:**
- Modify: `entry/src/main/ets/domain/Stats.ts`
- Modify: `tests/daily-rules.test.mjs`

- [ ] **Step 1: 写失败的测试**

In `tests/daily-rules.test.mjs` change the stats import line:

```js
import { countTotal, practiceDayStats } from '../entry/src/main/ets/domain/Stats.ts';
```

to:

```js
import { countTotal, practiceDayStats, todaySummary } from '../entry/src/main/ets/domain/Stats.ts';
```

and append:

```js
test('today summary counts recorded and reached tasks separately', () => {
  assert.deepEqual(
    todaySummary([{ target: 500, actual: 320 }, { target: 1, actual: 1 }, { target: null, actual: 10 }, { target: 1, actual: null }]),
    { recorded: 3, total: 4, reached: 1, targeted: 3 }
  );
  assert.deepEqual(todaySummary([]), { recorded: 0, total: 0, reached: 0, targeted: 0 });
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/daily-rules.test.mjs`
Expected: FAIL，`todaySummary is not a function`

- [ ] **Step 3: 实现**

Append to `entry/src/main/ets/domain/Stats.ts`:

```ts
export interface TodaySummary {
  recorded: number;  // 有记录的日课数
  total: number;     // 今天生效的日课数
  reached: number;   // 已达标的日课数
  targeted: number;  // 设了目标的日课数
}

/** 今日概览；只传入今天生效的日课，自由选品不在其中。 */
export function todaySummary(tasks: TaskDay[]): TodaySummary {
  let recorded = 0;
  let reached = 0;
  let targeted = 0;
  for (const task of tasks) {
    if (task.actual !== null) recorded++;
    if (task.target !== null) {
      targeted++;
      if (task.actual !== null && task.actual >= task.target) reached++;
    }
  }
  return { recorded, total: tasks.length, reached, targeted };
}
```

- [ ] **Step 4: 运行，确认通过**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/daily-rules.test.mjs`
Expected: 全部 PASS

- [ ] **Step 5: Commit**

```bash
git add tests/daily-rules.test.mjs entry/src/main/ets/domain/Stats.ts
git commit -m "新增今日概览规则 todaySummary"
```

---

### Task 5: HarmonyOS 工程骨架与构建入口

**Files:**
- Create: `AppScope/app.json5`、`AppScope/resources/base/element/string.json`、`AppScope/resources/base/media/app_layered_icon.json`、`AppScope/resources/base/media/app_icon_foreground.png`、`AppScope/resources/base/media/app_icon_background.png`
- Create: `build-profile.template.json5`、`hvigorfile.ts`、`hvigor/hvigor-config.json5`、`oh-package.json5`
- Create: `entry/build-profile.json5`、`entry/hvigorfile.ts`、`entry/oh-package.json5`、`entry/src/main/module.json5`
- Create: `entry/src/main/resources/base/element/string.json`、`entry/src/main/resources/base/element/color.json`、`entry/src/main/resources/base/profile/main_pages.json`、`entry/src/main/resources/base/media/start_icon.png`
- Create: `entry/src/main/ets/entryability/EntryAbility.ets`、`entry/src/main/ets/pages/Index.ets`
- Create: `scripts/hvigor.ps1`
- Modify: `scripts/check.ps1`、`.githooks/pre-commit`、`.gitignore`

- [ ] **Step 1: 应用级配置与图标**

Create `AppScope/app.json5`:

```json5
{
  "app": {
    "bundleName": "com.app.nianji",
    "vendor": "rainiva",
    "versionCode": 100,
    "versionName": "0.1.0",
    "icon": "$media:app_layered_icon",
    "label": "$string:app_name"
  }
}
```

Create `AppScope/resources/base/element/string.json`:

```json
{ "string": [{ "name": "app_name", "value": "念迹" }] }
```

Create `AppScope/resources/base/media/app_layered_icon.json`:

```json
{
  "layered-image": {
    "background": "$media:app_icon_background",
    "foreground": "$media:app_icon_foreground"
  }
}
```

Copy the brand icon layers:

```bash
mkdir -p AppScope/resources/base/media entry/src/main/resources/base/media
cp 品牌/念迹-icon-foreground-1024.png AppScope/resources/base/media/app_icon_foreground.png
cp 品牌/念迹-icon-background-1024.png AppScope/resources/base/media/app_icon_background.png
cp 品牌/念迹-icon-foreground-1024.png entry/src/main/resources/base/media/start_icon.png
```

- [ ] **Step 2: 工程级构建配置**

Create `build-profile.template.json5`（签名配置由 DevEco 写入被忽略的 `build-profile.json5`，模板不含凭据）:

```json5
{
  "app": {
    "signingConfigs": [],
    "products": [{
      "name": "default",
      "targetSdkVersion": "26.0.0",
      "compatibleSdkVersion": "26.0.0",
      "runtimeOS": "HarmonyOS",
      "buildOption": { "strictMode": { "caseSensitiveCheck": true, "useNormalizedOHMUrl": true } }
    }],
    "buildModeSet": [{ "name": "debug" }, { "name": "release" }]
  },
  "modules": [{ "name": "entry", "srcPath": "./entry", "targets": [{ "name": "default", "applyToProducts": ["default"] }] }]
}
```

Create `hvigorfile.ts`:

```ts
import { appTasks } from '@ohos/hvigor-ohos-plugin';

export default { system: appTasks, plugins: [] };
```

Create `hvigor/hvigor-config.json5`:

```json5
{
  "modelVersion": "6.0.0",
  "dependencies": {},
  "execution": { "daemon": false, "parallel": false },
  "logging": { "level": "info" }
}
```

Create `oh-package.json5`:

```json5
{
  "modelVersion": "6.0.0",
  "name": "nianji",
  "version": "0.1.0",
  "description": "念迹",
  "dependencies": {},
  "devDependencies": {}
}
```

- [ ] **Step 3: entry 模块配置与资源**

Create `entry/build-profile.json5`:

```json5
{
  "apiType": "stageMode",
  "targets": [{ "name": "default" }]
}
```

Create `entry/hvigorfile.ts`:

```ts
import { hapTasks } from '@ohos/hvigor-ohos-plugin';

export default { system: hapTasks, plugins: [] };
```

Create `entry/oh-package.json5`:

```json5
{
  "name": "entry",
  "version": "0.1.0",
  "description": "念迹",
  "dependencies": {}
}
```

Create `entry/src/main/module.json5`:

```json5
{
  "module": {
    "name": "entry",
    "type": "entry",
    "description": "$string:module_desc",
    "mainElement": "EntryAbility",
    "deviceTypes": ["phone"],
    "deliveryWithInstall": true,
    "installationFree": false,
    "pages": "$profile:main_pages",
    "abilities": [{
      "name": "EntryAbility",
      "srcEntry": "./ets/entryability/EntryAbility.ets",
      "description": "$string:module_desc",
      "icon": "$media:app_layered_icon",
      "label": "$string:app_name",
      "startWindowIcon": "$media:start_icon",
      "startWindowBackground": "$color:page_background",
      "exported": true,
      "skills": [{ "entities": ["entity.system.home"], "actions": ["ohos.want.action.home"] }]
    }]
  }
}
```

Create `entry/src/main/resources/base/element/string.json`:

```json
{ "string": [{ "name": "module_desc", "value": "念迹，日课登记" }] }
```

Create `entry/src/main/resources/base/element/color.json`（宣纸底色；完整色板由计划 C 整理）:

```json
{ "color": [{ "name": "page_background", "value": "#F3EEE2" }] }
```

Create `entry/src/main/resources/base/profile/main_pages.json`:

```json
{ "src": ["pages/Index"] }
```

- [ ] **Step 4: 最小入口与页面**

Create `entry/src/main/ets/entryability/EntryAbility.ets`:

```ts
import { UIAbility } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { hilog } from '@kit.PerformanceAnalysisKit';

export default class EntryAbility extends UIAbility {
  onWindowStageCreate(windowStage: window.WindowStage): void {
    windowStage.loadContent('pages/Index', (err): void => {
      if (err.code) hilog.error(0x0000, 'Nianji', 'loadContent failed: %{public}d', err.code);
    });
  }
}
```

Create `entry/src/main/ets/pages/Index.ets`（计划 C 以今日页替换）:

```ts
@Entry
@Component
struct Index {
  build() {
    Column() {
      Text($r('app.string.app_name')).fontSize(30)
    }
    .width('100%')
    .height('100%')
    .justifyContent(FlexAlign.Center)
    .backgroundColor($r('app.color.page_background'))
  }
}
```

- [ ] **Step 5: 构建入口脚本**

Create `scripts/hvigor.ps1`:

```powershell
param(
  [string]$Task = 'default@PackageHap',
  [ValidateSet('debug', 'release')][string]$BuildMode = 'debug',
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
  & $node $runner $Task --mode module -p product=default -p 'module=entry@default' -p "buildMode=$BuildMode" --no-daemon @extra
  $code = $LASTEXITCODE
} finally {
  Pop-Location
}
exit $code
```

- [ ] **Step 6: 忽略构建产物与本地签名**

Append to `.gitignore`:

```gitignore
# HarmonyOS 构建产物、本地签名与 IDE 文件
/build-profile.json5
build/
.hvigor/
oh_modules/
.idea/
local.properties
*.p12
*.p7b
*.cer
*.csr
/entry/BuildProfile.ets
```

- [ ] **Step 7: 构建，确认通过**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/hvigor.ps1 -NoIncremental`
Expected: 输出含 `BUILD SUCCESSFUL`，且存在 `entry/build/default/outputs/default/entry-default-unsigned.hap`。
若报 `Hvigor needs child-process access` 或权限类错误：在不受限的终端重新运行，不要删除缓存。若 domain 下 `.ts` 被 ArkTS 编译拒绝，记录报错原文，按报错修改该文件后重跑 Step 7 与 Task 1–4 的测试。

- [ ] **Step 8: 检查脚本加入编译；提交钩子改用快速模式**

Replace the whole of `scripts/check.ps1` with:

```powershell
param(
  # Run tests only, without compiling; used by the pre-commit hook.
  [switch]$Quick
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$studio = if ($env:DEVECO_HOME) { $env:DEVECO_HOME } else { 'D:\Apps\DevEco Studio' }
$node = Join-Path $studio 'tools\node\node.exe'
Push-Location $root
try {
  if (-not (Test-Path -LiteralPath $node)) { throw "DevEco node.exe not found at $node (set DEVECO_HOME)" }

  if (-not $Quick) {
    Write-Host '==> PackageHap (unsigned)'
    & (Join-Path $PSScriptRoot 'hvigor.ps1') -Task 'default@PackageHap' -NoIncremental
    if ($LASTEXITCODE -ne 0) { throw 'PackageHap failed' }
  }

  Write-Host '==> node --test'
  & $node --no-warnings --import ./tests/register-ets.mjs --test (Get-ChildItem -Path (Join-Path $root 'tests') -Filter '*.test.mjs' -Name | ForEach-Object { "tests/$_" })
  if ($LASTEXITCODE -ne 0) { throw 'node --test failed' }
} finally {
  Pop-Location
}
Write-Host '==> check.ps1 passed'
```

In `.githooks/pre-commit` replace the last line:

```sh
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1
```

with:

```sh
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick
```

- [ ] **Step 9: 运行完整检查**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`
Expected: `==> PackageHap (unsigned)` 之后 `BUILD SUCCESSFUL`，测试 `ℹ fail 0`，最后 `==> check.ps1 passed`。

- [ ] **Step 10: Commit**

```bash
git add -A
git status --short   # 确认没有 build/、.hvigor/、oh_modules/、build-profile.json5
git commit -m "建立 HarmonyOS 工程骨架与构建入口，检查脚本加入编译"
```

---

### Task 6: 分层方向检查

规则：`domain/` 只能导入 `domain/`；`application/` 只能导入 `domain/` 与 `application/`；这两层不得导入任何平台模块（非相对路径）；除 `pages/` 与 `entryability/` 外，任何层不得导入 `pages/`。

**Files:**
- Create: `tests/layering.test.mjs`

- [ ] **Step 1: 写检查与自测**

Create `tests/layering.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const studio = process.env.DEVECO_HOME ?? 'D:/Apps/DevEco Studio';
const ts = require(join(studio, 'sdk/default/openharmony/ets/build-tools/ets-loader/node_modules/typescript'));
const ETS = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'entry', 'src', 'main', 'ets');

const ALLOWED = { domain: ['domain'], application: ['domain', 'application'] };
const PURE = new Set(['domain', 'application']);
const MAY_IMPORT_PAGES = new Set(['pages', 'entryability']);

function sourceFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...sourceFiles(full));
    else if (name.endsWith('.ts') || name.endsWith('.ets')) out.push(full);
  }
  return out;
}

function specifiers(file) {
  const parsed = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const found = [];
  const visit = node => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) found.push(node.moduleSpecifier.text);
    else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0]) {
      found.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  };
  visit(parsed);
  return found;
}

export function layerViolations(root) {
  const problems = [];
  for (const file of sourceFiles(root)) {
    const name = relative(root, file).split(sep).join('/');
    const layer = name.split('/')[0];
    for (const spec of specifiers(file)) {
      if (!spec.startsWith('.')) {
        if (PURE.has(layer)) problems.push(`${name}: ${layer} imports platform module ${spec}`);
        continue;
      }
      const target = relative(root, resolve(dirname(file), spec)).split(sep)[0];
      if (ALLOWED[layer] && !ALLOWED[layer].includes(target)) problems.push(`${name}: ${layer} imports ${target}`);
      if (target === 'pages' && !MAY_IMPORT_PAGES.has(layer)) problems.push(`${name}: ${layer} imports pages`);
    }
  }
  return problems;
}

test('layers import only inward and pure layers stay platform-free', () => {
  assert.deepEqual(layerViolations(ETS), []);
});

test('the checker reports each kind of violation', () => {
  const root = mkdtempSync(join(tmpdir(), 'layering-'));
  try {
    for (const dir of ['domain', 'application', 'infrastructure', 'pages']) mkdirSync(join(root, dir));
    writeFileSync(join(root, 'domain', 'A.ts'), "import { b } from '../application/B';\nimport { x } from '@kit.ArkUI';\n");
    writeFileSync(join(root, 'application', 'B.ts'), "import { c } from '../infrastructure/C';\nexport const b = 1;\n");
    writeFileSync(join(root, 'infrastructure', 'C.ets'), "import { P } from '../pages/P';\nexport const c = 1;\n");
    writeFileSync(join(root, 'pages', 'P.ets'), "import { a } from '../domain/A';\n");
    assert.deepEqual(layerViolations(root).sort(), [
      'application/B.ts: application imports infrastructure',
      'domain/A.ts: domain imports application',
      'domain/A.ts: domain imports platform module @kit.ArkUI',
      'infrastructure/C.ets: infrastructure imports pages',
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
```

- [ ] **Step 2: 运行，确认通过**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick`
Expected: `layers import only inward…` 与 `the checker reports each kind of violation` 均 PASS，`==> check.ps1 passed`

- [ ] **Step 3: 故意违规一次，确认检查生效**

临时在 `entry/src/main/ets/domain/Stats.ts` 顶部加入 `import { hilog } from '@kit.PerformanceAnalysisKit';`，运行 Step 2 的命令。
Expected: FAIL，差异中出现 `domain/Stats.ts: domain imports platform module @kit.PerformanceAnalysisKit`。删除该行后再次运行，Expected: PASS。

- [ ] **Step 4: Commit**

```bash
git add tests/layering.test.mjs
git commit -m "新增分层方向检查"
```

---

### Task 7: 文档同步

按 AGENTS 的同步规则，入口、真源位置、命令与环境都变了。

**Files:**
- Modify: `docs/technical-design.md`、`docs/quality.md`、`docs/work.md`、`README.md`、`AGENTS.md`

- [ ] **Step 1: 技术设计**

1. 将“## 当前代码形态”整节替换为：

```markdown
## 当前代码形态

HarmonyOS 工程已建立（`entry/` 单模块），尚无业务页面。业务规则的唯一可执行版本在 `entry/src/main/ets/domain/`：

| 位置 | 内容 |
|---|---|
| `entry/src/main/ets/domain/` | 纯函数：日期与日界、顺序通读、目标与状态、日记录校验、任务生命周期、统计口径、记数圈换算、建表语句 |
| `tests/` | 在电脑上直接运行 `domain/` 的测试；`tests/fixtures/engine-vectors.json` 是黄金样例 |

`domain/` 与 `application/` 写成不依赖平台模块的 `.ts`，由 `tests/register-ets.mjs` 补全无扩展名导入后在 Node 上测试；页面与平台适配写 `.ets`，由 hvigor 编译。ArkTS 编译只覆盖页面可达的文件，因此 `domain/` 与 `application/` 另由检查脚本用 SDK 自带 TypeScript 做严格类型检查。分层方向由 `tests/layering.test.mjs` 守护。
```

2. “## 数据模型”中 `表结构以 \`reference/schema.sql\` 为准` 改为 `表结构以 \`entry/src/main/ets/domain/Schema.ts\` 为准`；同节最后一条中 `\`reference/src/dailyRecord.ts\`` 改为 `\`domain/DailyRecord.ts\``。
3. “## 分层与规范入口”中 `规则函数现阶段即 \`reference/src/\` 中的同名函数` 改为 `规则函数在 \`domain/\`，见[模块地图](#模块地图)`。
4. ADR-018 一行替换为：

```markdown
| ADR-018 | Accepted 2026-11-05，计划 A 落实 | 业务规则唯一可执行版本在 `entry/src/main/ets/domain/`，原 `reference/` 已删除；domain 与 application 用不依赖平台的 `.ts`，在 Node 上直接测试；ArkTS 编译只覆盖页面可达的文件，所以这两层由检查脚本用 SDK 自带 TypeScript 做严格类型检查；黄金样例保留在 `tests/fixtures/` |
```

5. “## 模块地图”表中的前七行（修习日…数据库模式）与“记数圈换算”一行替换为：

```markdown
| 修习日与日界 | `domain/LocalDate.ts` `practiceDate`、`isValidLocalDate` | 已实现 |
| 顺序投影与历史影响 | `domain/Sequential.ts` `projectSequential`、`compareHistory`、`findAnchorConflicts`、`chapterVisitCounts` | 已实现 |
| 目标版本与当日状态 | `domain/Goals.ts` `validateGoalVersion`、`goalOn`、`dayStatus` | 已实现 |
| 日记录与自由选品校验 | `domain/DailyRecord.ts` `checkRecordDate`、`normalizeEntry`、`dayActual`、`normalizeFreeDay` | 已实现 |
| 任务生命周期规则 | `domain/TaskRules.ts` `checkArchiveDate`、`checkActiveFromChange`、`checkTaskDeletable` | 已实现 |
| 累计、天数口径与今日概览 | `domain/Stats.ts` `countTotal`、`practiceDayStats`、`todaySummary` | 已实现 |
| 记数圈换算 | `domain/CountCircles.ts` `circleUnit`、`dailyCircles`、`subtaskCircles`、`sequentialCircles`、`longGoalCircles` | 已实现 |
| 数据库结构 | `domain/Schema.ts` `SCHEMA_STATEMENTS`、`SCHEMA_VERSION` | 已实现（ArkData 未核验） |
```

6. “## 关键不变量”中所有 `` `tests/test_schema.py` `` 改为 `` `tests/schema.test.mjs` ``（I01、I02、I03、I14、I16、I18）。
7. “## 平台待核验”第 6 项替换为：

```markdown
6. 智感握姿：API 20 起可用 `@kit.MultimodalAwarenessKit` 的 `motion.on('holdingHandChanged')`。本机 SDK 26 声明确认：`HoldingHandStatus` 为 `NOT_HELD`=0、`LEFT_HAND_HELD`=1、`RIGHT_HAND_HELD`=2、`BOTH_HANDS_HELD`=3、`UNKNOWN_STATUS`=16；所需权限为 `ohos.permission.ACTIVITY_MOTION` 或 `ohos.permission.DETECT_GESTURE`。仅部分机型支持（否则 801），识别受握持姿势、壳厚、横竖屏与是否接触其他物体影响。待核验：权限是否需用户动态授权、关怀模式下的行为、HDS 组件是否自带握姿适配。资料：[获取用户动作开发指导](https://developer.huawei.com/consumer/cn/doc/doccenter-capabilities/motion-guidelines.md)。
```

- [ ] **Step 2: 质量与验收**

1. 证据层级表 L1 行中 `` `reference/` 纯函数与 SQLite 参考约束 `` 改为 `` `domain/` 纯函数与 SQLite 参考约束（`node:sqlite`） ``。
2. “## 测试复用生产代码”整节正文替换为：

```markdown
测试直接运行生产代码，替身只用在平台边界。`domain/` 与 `application/` 的测试在 Node 上直接加载工程里的 `.ts` 源文件；`tests/fixtures/engine-vectors.json` 是唯一一份黄金样例。
```

3. 验收表中 `` `test_schema` `` 全部改为 `` `schema` ``（AC-23、AC-24、AC-28）。
4. AC-36 的“守护”列 `待实现` 改为 `` `count-circles` ``；AC-37 改为 `` 分段：`count-circles`；显示：待实现 ``；AC-38 改为 `` 圈数：`count-circles`；显示：待实现 ``。
5. 最小充分回归表“规则函数、建表语句、黄金样例”一行的“至少运行”列改为 `完整检查脚本（含编译）`。

- [ ] **Step 3: 工作清单**

1. “## 现状”正文替换为：`HarmonyOS 工程骨架已建立，业务规则在 \`domain/\` 并有测试；界面与交互设计已定稿，尚无业务页面与数据层。`
2. “## 下一步”替换为：

```markdown
## 下一步

1. **计划 B：数据层与应用服务**。第一步是 ArkData 核验（[平台待核验](technical-design.md#平台待核验)第1、2项，尤其 `date()` 与复合外键），再实现仓储、事务与[规范入口](technical-design.md#分层与规范入口)中的各服务及备份恢复，并补齐下列守护缺口。卡在：模拟器或测试机的安装运行授权。
2. **计划 C：界面**。按[界面与交互](product.md#界面与交互)实现页面与握姿适配，完成后从成品整理设计规范，并在 AGENTS 文档分工表登记其位置。依赖计划 B 的服务接口。
3. **平台核验补充**：[平台待核验](technical-design.md#平台待核验)第6、7项。
```

3. 删除“## 工程缺口”整节（类型检查已改由检查脚本用 SDK 自带 TypeScript 完成）。

- [ ] **Step 4: README**

1. “## 环境”替换为：

```markdown
## 环境

- DevEco Studio（含 HarmonyOS SDK 26），默认路径 `D:\Apps\DevEco Studio`，其他路径设环境变量 `DEVECO_HOME`。检查脚本使用其自带的 Node（24.x）与 hvigor。
- Python 3：仅用于生成品牌资源。
- 首次克隆后启用提交钩子：`git config core.hooksPath .githooks`。
```

2. “## 常用命令”代码块替换为：

```powershell
# 完整检查：编译 HAP（无签名）+ 全部测试 + domain/application 类型检查
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1

# 只跑测试与类型检查，不编译（提交钩子使用）
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick

# 只编译
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/hvigor.ps1
```

并把其下一句改为：`提交钩子 \`.githooks/pre-commit\` 在工作区存在未暂存修改或未跟踪文件时拒绝提交，然后运行快速检查。`
3. “## 目录”代码块替换为：

```text
docs/                 四份正式文档；docs/superpowers/plans/ 为实施计划
entry/src/main/ets/   ArkTS 源码；domain/ 为业务规则
AppScope/             应用级配置与图标
tests/                测试与黄金样例 fixtures/
scripts/              构建与检查脚本
品牌/                 标志与图标
_archive/             历史原稿
```

- [ ] **Step 5: AGENTS**

1. 第一段替换为：`HarmonyOS 原生、离线优先的个人日课登记应用。工程在 \`entry/\`，业务规则在 \`entry/src/main/ets/domain/\`；分层见[技术设计](docs/technical-design.md#分层与规范入口)，由 \`tests/layering.test.mjs\` 守护。`
2. “完成标准”第一条替换为：`- 行为、规则、建表语句、工程配置或测试有变更，运行完整检查 \`scripts/check.ps1\`（含编译），命令见 [README](README.md#常用命令)。只改测试或纯规则时可先用 \`-Quick\`，交付前仍跑完整检查。“验证受阻”不算通过。`
3. 文档写法表末尾加一行：`| 实施计划（过程记录，不是需求或契约的来源） | \`docs/superpowers/plans/\` |`

- [ ] **Step 6: 运行完整检查（含文档链接与锚点）**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`
Expected: `BUILD SUCCESSFUL`、`ℹ fail 0`、`==> check.ps1 passed`
Then: `grep -rn "reference/\|test_schema\|-TypeCheck" AGENTS.md README.md docs/*.md || echo "无旧引用"` → Expected: `无旧引用`

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "文档同步计划 A：规则位置、构建命令、分层检查与路线"
```
