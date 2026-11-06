# 计划 B3b：顺序记录 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 实现 `SequenceService`：顺序任务某日段数的记录、修改、删除与顺序基线修改，一律先预览影响、再确认提交，按 `task.record_revision` 乐观并发，并在电脑与测试机上验证（守护 I06、I09）。

**Architecture:** 预览生成一份修改意图（`SequenceEdit`），连同据以计算的 `record_revision` 与影响（`compareHistory`）一起返回，不写数据；确认只接受这份预览，在一个事务内按同一意图重算，比对并递增 `task.record_revision`、检查是否需要用户重新确认，再把拟议投影与已存行逐日比对：不再存在的删除、新出现的插入、段数或锚点变了的改写。写入只经仓储。内容与已存相同的确认直接视为成功、不写数据，与 B3a 的重复保存语义一致。

**Tech Stack:** HarmonyOS SDK 26、`@ohos/hypium` 1.0.25、DevEco 自带 Node 24（`node:test`、`node:sqlite`）、hvigor、hdc。

**范围：** 包含 `SequenceService.previewDay`（某日段数，0 即删除该日）、`previewBaseline`、`confirmEdit`；领域规则 `checkSequentialBaseline`（`validateTaskDefinition` 复用）；顺序日记录与任务顺序版本、顺序基线的仓储读写；服务层的 I06 隔离验证（AC-11、AC-13、AC-14）。不包含：今日、历史与统计的查询（B3c）、预览弹层与“影响 N 天”的展示（界面，计划 C）、锚点冲突后的核查引导界面（计划 C）。

**接口取舍：** 技术设计原写 `previewEdit` → `confirmEdit`。预览按修改种类分为 `previewDay`、`previewBaseline`，参数各自明确；确认只有一个 `confirmEdit(preview, reaffirmed)`，直接执行预览里的修改意图，调用方不再重复传任务、日期、段数或基线，确认写入的就是预览过的那一份。`reaffirmed` 是调用方对“用户已确认新推定”的声明：服务保证需要重新确认时没有这个声明就不写，但证明用户真的看过影响是界面的职责。段数填 0 即删除该日，与“子项全为 0 即无记录”同义；删除已不存在的日直接视为成功，不做日期检查，与 `deleteDailyRecord` 一致。预览也在事务内读取，只在读取和计算期间持有短事务，保证返回的版本号与据以计算的历史是同一时刻的。

**审查记录：** 2026-11-06 经 Codex 只读审查一轮，已按意见修订：确认从“重新传入参数＋版本号”改为直接执行预览里的修改意图，堵住“预览 2 品、确认写入 7 品”；删除已不存在的日不再先做日期检查，修复日界回退后重复删除报 `FUTURE_DATE`；隔离测试改为分别断言两个任务各自的记录与版本（原写法下按经取记录的变异仍能通过）；补“日记录与基线修改互相使预览过期”“基线写入后锚点更新失败整笔回滚”“预览后归档再确认被拒”；文档同步补齐“事务与幂等”中两处旧表述；AC-16 保持 L1（设备用例不含基线修改）。

**执行约定：**
- 代码由 Codex（`codex:codex-rescue`）按步骤编写，主会话审查 diff 并运行验证。
- Windows PowerShell 5.1 按系统编码读取无 BOM 的 UTF-8，`.ps1` 只写 ASCII。受限沙箱里 Node 测试若报 `spawn EPERM`，验证时追加 `--test-isolation=none --import ./tests/register-ets.mjs`，不改脚本。
- `domain/`、`application/` 的 `.ts` 写法贴近 ArkTS：不用对象展开与解构、对象字面量有声明类型、不用 `any`、箭头函数标注返回类型。证据边界：类型正确性由检查脚本的 TypeScript 严格检查保证；hvigor 对 `.ts` 只做互操作检查；设备测试证明能随测试包编译并在设备上按预期运行。测试文件（`.mjs`）不受此限。
- 设备测试在已连接的测试机上运行（签名已配置）；`hdc list targets` 为空时先 `hdc tconn <上次的地址>` 重连。每次改代码后重新签名两个目标。
- 提交钩子拒绝存在未暂存修改或未跟踪文件的提交。开始执行前本计划文件已单独提交；每个 Task 提交前用 `git status --short` 确认工作区只剩该 Task 列出的文件。

---

## 文件结构

| 文件 | 职责 |
|---|---|
| `entry/src/main/ets/domain/TaskRules.ts`（改） | 新增 `checkSequentialBaseline`；`validateTaskDefinition` 复用它 |
| `entry/src/main/ets/application/DailyRecordRepository.ts`（改） | 新增顺序日记录的读写 |
| `entry/src/main/ets/application/TaskRepository.ts`（改） | 新增 `record_revision` 的读取与比对递增、顺序基线写入 |
| `entry/src/main/ets/application/SequenceService.ts`（新） | 顺序记录与顺序基线的唯一写者 |
| `tests/support/fixture.mjs`（改） | 装配加入 `sequences` |
| `tests/daily-rules.test.mjs`（改）、`tests/sequence-service.test.mjs`（新） | 规则与服务测试 |
| `entry/src/ohosTest/ets/test/Services.test.ets`（改）、`scripts/device-test.ps1`（改） | 设备用例 14 → 15 |

---

### Task 1: 顺序基线规则

**Files:**
- Modify: `entry/src/main/ets/domain/TaskRules.ts`
- Test: `tests/daily-rules.test.mjs`

- [ ] **Step 1: 写失败的测试**

In `tests/daily-rules.test.mjs` replace

```js
  checkArchiveDate, checkActiveFromChange, checkTaskDeletable, checkStartDate, validateTaskDefinition
```

with

```js
  checkArchiveDate, checkActiveFromChange, checkTaskDeletable, checkStartDate, validateTaskDefinition, checkSequentialBaseline
```

Append to `tests/daily-rules.test.mjs`:

```js
test('a sequential baseline needs whole counts and progress below the chapter count', () => {
  checkSequentialBaseline({ completedBooks: 5, progressChapters: 7 }, 8);
  checkSequentialBaseline({ completedBooks: 0, progressChapters: 0 }, 1);
  assert.throws(() => checkSequentialBaseline({ completedBooks: 5, progressChapters: 8 }, 8), violation('BASELINE_PROGRESS_OUT_OF_RANGE'));
  assert.throws(() => checkSequentialBaseline({ completedBooks: -1, progressChapters: 0 }, 8), violation('INVALID_BASELINE'));
  assert.throws(() => checkSequentialBaseline({ completedBooks: 0, progressChapters: 1.5 }, 8), violation('INVALID_BASELINE'));
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `node --no-warnings --test tests/daily-rules.test.mjs`
Expected: 新用例失败，报 `checkSequentialBaseline` 不是函数（或导入失败）。

- [ ] **Step 3: 实现**

In `entry/src/main/ets/domain/TaskRules.ts` replace

```ts
import { checkNotFutureDate, RuleViolation, type TaskKind, type TaskWindow } from './DailyRecord';
```

with

```ts
import { checkNotFutureDate, RuleViolation, type TaskKind, type TaskWindow } from './DailyRecord';
import type { Baseline } from './Sequential';
```

After the `isCount` function add:

```ts
/** 顺序基线：已完成部数与当前一轮已读段数都是非负整数，且已读段数小于段数。创建任务与修改基线共用。 */
export function checkSequentialBaseline(baseline: Baseline, chapterCount: number): void {
  if (!isCount(baseline.completedBooks) || !isCount(baseline.progressChapters)) {
    throw new RuleViolation('INVALID_BASELINE', 'Baseline values must be non-negative integers');
  }
  if (baseline.progressChapters >= chapterCount) {
    throw new RuleViolation('BASELINE_PROGRESS_OUT_OF_RANGE', 'Progress in the current round must be less than the chapter count');
  }
}
```

In `validateTaskDefinition` replace

```ts
    if (definition.baselineProgress >= chapterCount) {
      throw new RuleViolation('BASELINE_PROGRESS_OUT_OF_RANGE', 'Progress in the current round must be less than the chapter count');
    }
    return trimmed(definition, name, null);
```

with

```ts
    const baseline: Baseline = { completedBooks: definition.baselineBooks, progressChapters: definition.baselineProgress };
    checkSequentialBaseline(baseline, chapterCount);
    return trimmed(definition, name, null);
```

- [ ] **Step 4: 运行，确认通过**

Run: `node --no-warnings --test tests/daily-rules.test.mjs tests/task-service.test.mjs`
Expected: `ℹ fail 0`（`task-service` 里 `BASELINE_PROGRESS_OUT_OF_RANGE` 的既有用例仍通过）。

- [ ] **Step 5: 快速检查**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick`
Expected: `ℹ pass 145`、`ℹ fail 0`、`==> check.ps1 passed`

- [ ] **Step 6: Commit**

```bash
git add entry/src/main/ets/domain/TaskRules.ts tests/daily-rules.test.mjs
git commit -m "新增顺序基线规则，创建任务与修改基线共用"
```

---

### Task 2: 顺序记录服务（某日段数）

**Files:**
- Modify: `entry/src/main/ets/application/DailyRecordRepository.ts`、`entry/src/main/ets/application/TaskRepository.ts`、`tests/support/fixture.mjs`
- Create: `entry/src/main/ets/application/SequenceService.ts`
- Test: `tests/sequence-service.test.mjs`

- [ ] **Step 1: 装配加入顺序记录服务**

In `tests/support/fixture.mjs` add next to the other service imports:

```js
import { SequenceService } from '../../entry/src/main/ets/application/SequenceService.ts';
```

and in `openServices` replace

```js
    freeDays: new FreeChapterService(db, ids, clock, settings),
```

with

```js
    freeDays: new FreeChapterService(db, ids, clock, settings),
    sequences: new SequenceService(db, ids, clock, settings),
```

- [ ] **Step 2: 写失败的测试**

Create `tests/sequence-service.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { SequenceService } from '../entry/src/main/ets/application/SequenceService.ts';
import { defaultChapterTitles } from '../entry/src/main/ets/domain/Scripture.ts';
import { failingAt, openServices } from './support/fixture.mjs';

const D = '2026-11-05';
const violation = code => error => error.code === code;
const sequentialDef = (changes = {}) => ({
  kind: 'SEQUENTIAL', name: '法华经', unit: null, scriptureId: null, fixedChapterId: null,
  baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null, ...changes,
});
const noGoal = { dailyTarget: null, subtasks: [] };
const row = (local_date, actual_quantity, seq_confirmed_start_ordinal, row_revision = 1) =>
  ({ local_date, actual_quantity, seq_confirmed_start_ordinal, row_revision });
const sequenceRows = (db, taskId) => db.query(
  'SELECT local_date, actual_quantity, seq_confirmed_start_ordinal, row_revision FROM daily_record WHERE task_id = ? ORDER BY local_date',
  [taskId]);
const revisionOf = async (db, taskId) => (await db.query('SELECT record_revision FROM task WHERE id = ?', [taskId]))[0].record_revision;

function lotus(services, count = 8) {
  return services.scriptures.createScripture({ title: '法华经', segmentUnit: '品', chapterTitles: defaultChapterTitles(count, '品') });
}

async function sequentialTask(services, changes = {}) {
  const scriptureId = changes.scriptureId ?? await lotus(services);
  return services.tasks.createTask({
    definition: sequentialDef({ ...changes, scriptureId }), activeFrom: '2026-11-01', goal: noGoal, newScripture: null,
  });
}

// 与界面相同的路径：先预览，再确认这份预览。
async function record(services, taskId, date, quantity, reaffirmed = false) {
  const preview = await services.sequences.previewDay(taskId, date, quantity);
  await services.sequences.confirmEdit(preview, reaffirmed);
  return preview;
}

test('reading 2, 3 and 3 chapters of an eight-chapter scripture completes one book', async () => {
  const services = await openServices();
  const id = await sequentialTask(services);
  await record(services, id, '2026-11-01', 2);
  await record(services, id, '2026-11-02', 3);
  const last = await record(services, id, '2026-11-03', 3);
  const after = last.impact.after;
  assert.deepEqual({ books: after.totalBooks, progress: after.progressChapters, next: after.nextChapter }, { books: 1, progress: 0, next: 1 });
  assert.deepEqual(last.impact.changedDays.map(day => day.date), ['2026-11-03']);
  assert.equal(last.impact.requiresReaffirmation, false);
  assert.deepEqual(await sequenceRows(services.db, id), [row('2026-11-01', 2, 1), row('2026-11-02', 3, 3), row('2026-11-03', 3, 6)]);
  assert.equal(await revisionOf(services.db, id), 3);
});

test('a preview writes nothing, so cancelling leaves everything as it was', async () => {
  const services = await openServices();
  const { db } = services;
  const id = await sequentialTask(services);
  await record(services, id, '2026-11-01', 2);
  await record(services, id, '2026-11-02', 3);
  const before = { rows: await sequenceRows(db, id), revision: await revisionOf(db, id) };
  const preview = await services.sequences.previewDay(id, '2026-11-01', 4);
  assert.equal(preview.impact.requiresReaffirmation, true);
  assert.deepEqual(preview.impact.changedDays.map(day => [day.date, day.oldStart, day.newStart]),
    [['2026-11-01', 1, 1], ['2026-11-02', 3, 5]]);
  assert.deepEqual({ rows: await sequenceRows(db, id), revision: await revisionOf(db, id) }, before);
});

test('an edit that moves later starts needs reaffirmation, then updates their anchors', async () => {
  const services = await openServices();
  const { db, sequences } = services;
  const id = await sequentialTask(services);
  await record(services, id, '2026-11-01', 2);
  await record(services, id, '2026-11-02', 3);
  await record(services, id, '2026-11-03', 3);
  const preview = await sequences.previewDay(id, '2026-11-01', 4);
  await assert.rejects(sequences.confirmEdit(preview, false), violation('REAFFIRMATION_REQUIRED'));
  assert.deepEqual(await sequenceRows(db, id), [row('2026-11-01', 2, 1), row('2026-11-02', 3, 3), row('2026-11-03', 3, 6)]);
  assert.equal(await revisionOf(db, id), 3);
  await sequences.confirmEdit(preview, true);
  assert.deepEqual(await sequenceRows(db, id), [row('2026-11-01', 4, 1, 2), row('2026-11-02', 3, 5, 2), row('2026-11-03', 3, 8, 2)]);
  assert.equal(await revisionOf(db, id), 4);
});

test('adding a whole round to an old day shows the book change without reaffirmation', async () => {
  const services = await openServices();
  const { db, sequences } = services;
  const id = await sequentialTask(services);
  await record(services, id, '2026-11-01', 2);
  await record(services, id, '2026-11-02', 3);
  await record(services, id, '2026-11-03', 3);
  const preview = await sequences.previewDay(id, '2026-11-01', 10);
  assert.equal(preview.impact.requiresReaffirmation, false);
  assert.deepEqual(preview.impact.changedDays.map(day => [day.date, day.oldBooksAfter, day.newBooksAfter]),
    [['2026-11-01', 0, 1], ['2026-11-02', 0, 1], ['2026-11-03', 1, 2]]);
  await sequences.confirmEdit(preview, false);
  assert.deepEqual(await sequenceRows(db, id), [row('2026-11-01', 10, 1, 2), row('2026-11-02', 3, 3), row('2026-11-03', 3, 6)]);
});

test('a confirmation saves the edit it previewed, and is refused after another change', async () => {
  const services = await openServices();
  const { db, sequences } = services;
  const id = await sequentialTask(services);
  await record(services, id, '2026-11-01', 2);
  const first = await sequences.previewDay(id, '2026-11-02', 3);
  const second = await sequences.previewDay(id, '2026-11-02', 5);
  await sequences.confirmEdit(second, false);
  assert.deepEqual(await sequenceRows(db, id), [row('2026-11-01', 2, 1), row('2026-11-02', 5, 3)]);
  await assert.rejects(sequences.confirmEdit(first, false), violation('STALE_PREVIEW'));
  assert.deepEqual(await sequenceRows(db, id), [row('2026-11-01', 2, 1), row('2026-11-02', 5, 3)]);
  assert.equal(await revisionOf(db, id), 2);
});

test('confirming the same content again succeeds and changes nothing', async () => {
  const services = await openServices();
  const { db, sequences } = services;
  const id = await sequentialTask(services);
  const preview = await record(services, id, D, 3);
  await sequences.confirmEdit(preview, false);
  assert.deepEqual(await sequenceRows(db, id), [row(D, 3, 1)]);
  assert.equal(await revisionOf(db, id), 1);
});

test('zero chapters deletes the day; deleting a day that is gone is harmless', async () => {
  const services = await openServices();
  const { db, sequences } = services;
  const id = await sequentialTask(services);
  await record(services, id, '2026-11-01', 2);
  await record(services, id, '2026-11-02', 3);
  await record(services, id, '2026-11-03', 3);
  const preview = await sequences.previewDay(id, '2026-11-02', 0);
  assert.equal(preview.impact.requiresReaffirmation, true);
  await sequences.confirmEdit(preview, true);
  assert.deepEqual(await sequenceRows(db, id), [row('2026-11-01', 2, 1), row('2026-11-03', 3, 3, 2)]);
  const again = await sequences.previewDay(id, '2026-11-02', 0);
  assert.deepEqual(again.impact.changedDays, []);
  await sequences.confirmEdit(preview, true);
  assert.equal(await revisionOf(db, id), 4);
});

test('new days must be real, inside the task window and not in the future', async () => {
  const services = await openServices();
  const { records, sequences, tasks } = services;
  const id = await sequentialTask(services);
  await assert.rejects(sequences.previewDay(id, '2026-11-06', 1), violation('FUTURE_DATE'));
  await assert.rejects(sequences.previewDay(id, '2026-10-31', 1), violation('BEFORE_ACTIVE'));
  await assert.rejects(sequences.previewDay(id, '2026-02-30', 1), violation('INVALID_DATE'));
  await assert.rejects(sequences.previewDay(id, D, 1.5), violation('INVALID_QUANTITY'));
  await assert.rejects(sequences.previewDay(id, D, -1), violation('INVALID_QUANTITY'));
  const pending = await sequences.previewDay(id, '2026-11-04', 1);
  await tasks.archiveTask(id, '2026-11-04');
  await assert.rejects(sequences.confirmEdit(pending, false), violation('AFTER_ARCHIVED'));
  await assert.rejects(sequences.previewDay(id, '2026-11-04', 1), violation('AFTER_ARCHIVED'));
  const counting = await tasks.createTask({
    definition: sequentialDef({ kind: 'COUNT', name: '念佛', unit: '声' }), activeFrom: '2026-11-01', goal: noGoal, newScripture: null,
  });
  await assert.rejects(sequences.previewDay(counting, D, 1), violation('NOT_SEQUENTIAL'));
  await assert.rejects(records.setDailyQuantity({ taskId: id, date: '2026-11-03', expected: null }, 1), violation('SEQUENTIAL_NEEDS_PREVIEW'));
});

test('a day left on "tomorrow" by a later day start can be changed and deleted, but not created', async () => {
  const services = await openServices({ year: 2026, month: 11, day: 6, hour: 4 });
  const { db, sequences, settings } = services;
  const id = await sequentialTask(services);
  const other = await sequentialTask(services);
  await record(services, id, '2026-11-06', 3);
  await settings.setDayStartHour(5);
  assert.equal(await settings.today(), D);
  await record(services, id, '2026-11-06', 4);
  assert.deepEqual(await sequenceRows(db, id), [row('2026-11-06', 4, 1, 2)]);
  const removal = await record(services, id, '2026-11-06', 0);
  assert.deepEqual(await sequenceRows(db, id), []);
  await sequences.confirmEdit(removal, false);
  assert.equal(await revisionOf(db, id), 3);
  await assert.rejects(sequences.previewDay(other, '2026-11-06', 1), violation('FUTURE_DATE'));
});

test('saved starts that no longer match the sequence block further edits', async () => {
  const services = await openServices();
  const { db, sequences } = services;
  const id = await sequentialTask(services);
  await record(services, id, '2026-11-01', 2);
  await record(services, id, '2026-11-02', 3);
  const pending = await sequences.previewDay(id, '2026-11-03', 1);
  // 模拟需要核查的数据（例如来自有问题的备份）：服务自身不会写出与推定不符的锚点。
  await db.run("UPDATE daily_record SET seq_confirmed_start_ordinal = 4 WHERE local_date = '2026-11-02'");
  await assert.rejects(sequences.previewDay(id, '2026-11-03', 1), violation('ANCHOR_CONFLICT'));
  await assert.rejects(sequences.confirmEdit(pending, false), violation('ANCHOR_CONFLICT'));
  assert.equal(await revisionOf(db, id), 2);
});

test('a failure while updating later anchors rolls back the whole confirmation', async () => {
  const services = await openServices();
  const { db, ids, clock, settings } = services;
  const id = await sequentialTask(services);
  await record(services, id, '2026-11-02', 3);
  await record(services, id, '2026-11-03', 3);
  const preview = await services.sequences.previewDay(id, '2026-11-01', 2);
  const failing = new SequenceService(failingAt(db, 'seq_confirmed_start_ordinal = ?', 2), ids, clock, settings);
  await assert.rejects(failing.confirmEdit(preview, true), /INJECTED/);
  assert.deepEqual(await sequenceRows(db, id), [row('2026-11-02', 3, 1), row('2026-11-03', 3, 4)]);
  assert.equal(await revisionOf(db, id), 2);
});
```

- [ ] **Step 3: 运行，确认失败**

Run: `node --no-warnings --test tests/sequence-service.test.mjs`
Expected: 全部失败，报找不到 `SequenceService.ts` 模块（装配文件导入失败会让其他服务测试也失败，这一步只看本文件）。

- [ ] **Step 4: 顺序日记录的仓储**

In `entry/src/main/ets/application/DailyRecordRepository.ts` replace the header comment

```ts
/**
 * daily_record 与 daily_subtask_detail 的读写。计数类记录（DIRECT/SUBTASK）只由 DailyRecordService 写；
 * 顺序记录由 SequenceService 写（计划 B3b）。
 */
```

with

```ts
/**
 * daily_record 与 daily_subtask_detail 的读写。计数类记录（DIRECT/SUBTASK）只由 DailyRecordService 写；
 * 顺序记录只由 SequenceService 写，并发由任务的 record_revision 把关，所以顺序记录的写入不再逐行比对版本。
 */
```

Append to the file:

```ts
/** 顺序日记录：该日段数与保存时确认的推定起始段（锚点）。 */
export interface StoredSequentialDay {
  id: string;
  date: LocalDate;
  quantity: number;
  confirmedStart: number;
}

/** 某顺序任务的全部日记录，按日期升序。 */
export async function sequentialDays(sql: SqlExecutor, taskId: string): Promise<StoredSequentialDay[]> {
  const rows = await sql.query(
    "SELECT id, local_date, actual_quantity, seq_confirmed_start_ordinal FROM daily_record WHERE task_id = ? AND mode = 'SEQUENTIAL' " +
    'ORDER BY local_date', [taskId]);
  return rows.map((row: SqlRow): StoredSequentialDay => {
    const day: StoredSequentialDay = {
      id: String(row['id']),
      date: String(row['local_date']),
      quantity: Number(row['actual_quantity']),
      confirmedStart: Number(row['seq_confirmed_start_ordinal']),
    };
    return day;
  });
}

export async function insertSequentialRecord(
  sql: SqlExecutor, id: string, taskId: string, date: LocalDate, quantity: number, confirmedStart: number, nowMs: number
): Promise<void> {
  await sql.run(
    'INSERT INTO daily_record(id, task_id, local_date, mode, actual_quantity, seq_confirmed_start_ordinal, created_at_ms, updated_at_ms) ' +
    "VALUES (?, ?, ?, 'SEQUENTIAL', ?, ?, ?, ?)",
    [id, taskId, date, quantity, confirmedStart, nowMs, nowMs]);
}

/** 改写段数与锚点并递增该行版本。 */
export async function updateSequentialRecord(
  sql: SqlExecutor, id: string, quantity: number, confirmedStart: number, nowMs: number
): Promise<void> {
  await sql.run(
    'UPDATE daily_record SET actual_quantity = ?, seq_confirmed_start_ordinal = ?, row_revision = row_revision + 1, updated_at_ms = ? ' +
    'WHERE id = ?',
    [quantity, confirmedStart, nowMs, id]);
}

/** 顺序记录没有明细，直接删除记录行。 */
export async function deleteSequentialRecord(sql: SqlExecutor, id: string): Promise<void> {
  await sql.run('DELETE FROM daily_record WHERE id = ?', [id]);
}
```

- [ ] **Step 5: 任务的顺序版本**

In `entry/src/main/ets/application/TaskRepository.ts` replace

```ts
/**
 * task 与 task_goal_version 的读写。写函数只由 TaskService 调用。
 */
```

with

```ts
/**
 * task 与 task_goal_version 的读写。写函数只由 TaskService 调用；
 * 例外是顺序历史版本 record_revision 与创建后的顺序基线，只由 SequenceService 写。
 */
```

and replace

```ts
import type { LocalDate } from '../domain/LocalDate';
```

with

```ts
import type { LocalDate } from '../domain/LocalDate';
import type { Baseline } from '../domain/Sequential';
```

Append to the file:

```ts
/** 顺序历史版本：预览时读取，确认时比对。 */
export async function recordRevision(sql: SqlExecutor, taskId: string): Promise<number> {
  const rows = await sql.query('SELECT record_revision FROM task WHERE id = ?', [taskId]);
  return Number(rows[0]['record_revision']);
}

/** 比对后递增顺序历史版本，返回受影响行数；0 表示预览后顺序历史已被别处修改。 */
export async function bumpRecordRevision(sql: SqlExecutor, taskId: string, expected: number): Promise<number> {
  return sql.update('UPDATE task SET record_revision = record_revision + 1 WHERE id = ? AND record_revision = ?', [taskId, expected]);
}

export async function setSequentialBaseline(sql: SqlExecutor, taskId: string, baseline: Baseline, nowMs: number): Promise<void> {
  await sql.run('UPDATE task SET baseline_books = ?, baseline_progress = ?, updated_at_ms = ? WHERE id = ?',
    [baseline.completedBooks, baseline.progressChapters, nowMs, taskId]);
}
```

- [ ] **Step 6: 顺序记录服务（某日）**

Create `entry/src/main/ets/application/SequenceService.ts`:

```ts
/**
 * 顺序通读记录的唯一写者：某日段数的记录、修改、删除，以及创建后顺序基线的修改。
 * 一律先预览再确认。预览生成修改意图，用 compareHistory 算出对各日推定起始段与部数的影响，不写数据；
 * 确认只执行预览里的修改意图：在一个事务内重算，比对并递增 task.record_revision，再把各日写成新投影（起始段即新锚点）。
 * 预览后顺序历史被别处改过返回 STALE_PREVIEW；其他已有日期的起始段变了，须带用户的重新确认。
 * 内容与已存相同的确认视为成功、不写数据，所以重复点击不会报冲突。
 */
import { checkRecordDate, normalizeEntry, RuleViolation, type DailyEntry } from '../domain/DailyRecord';
import type { LocalDate } from '../domain/LocalDate';
import {
  compareHistory, findAnchorConflicts, projectSequential,
  type Baseline, type HistoryImpact, type SequentialDay, type SequentialHistory
} from '../domain/Sequential';
import type { Clock } from './Clock';
import {
  deleteSequentialRecord, insertSequentialRecord, sequentialDays, updateSequentialRecord, type StoredSequentialDay
} from './DailyRecordRepository';
import type { IdGenerator } from './Ids';
import { requireScripture } from './ScriptureService';
import type { SettingsService } from './SettingsService';
import type { SqlDatabase, SqlExecutor } from './SqlPort';
import { requireTask, windowOf } from './TaskService';
import { bumpRecordRevision, recordRevision, setSequentialBaseline, type TaskRecord } from './TaskRepository';

/** 预览过的修改意图，只由预览生成：改某日段数（date、quantity，0 即删除该日），或改基线（baseline）。 */
export interface SequenceEdit {
  taskId: string;
  date: LocalDate | null;    // 改基线时为 null
  quantity: number;          // 改基线时为 0
  baseline: Baseline | null; // 改某日时为 null
}

/** 预览结果；确认时整份带回。 */
export interface SequencePreview {
  edit: SequenceEdit;
  recordRevision: number;
  impact: HistoryImpact;
}

// 当前顺序历史。
interface Current {
  task: TaskRecord;
  chapterCount: number;
  stored: StoredSequentialDay[];
  history: SequentialHistory;
}

// 一次拟议修改。
interface Draft {
  candidate: SequentialHistory;
  editedDate: LocalDate | null; // 改基线时为 null
  unchanged: boolean;           // 与已存内容相同，确认时不写
}

async function requireSequentialTask(sql: SqlExecutor, taskId: string): Promise<TaskRecord> {
  const task = await requireTask(sql, taskId);
  if (task.definition.kind !== 'SEQUENTIAL') {
    throw new RuleViolation('NOT_SEQUENTIAL', 'Only sequential tasks are recorded through the sequence preview');
  }
  return task;
}

// 读取当前顺序历史；已存锚点与当前推定不一致说明数据需要核查，禁止在其上继续做顺序修改。
async function loadCurrent(sql: SqlExecutor, taskId: string): Promise<Current> {
  const task = await requireSequentialTask(sql, taskId);
  const scripture = await requireScripture(sql, task.definition.scriptureId as string);
  const stored = await sequentialDays(sql, task.id);
  const baseline: Baseline = { completedBooks: task.definition.baselineBooks, progressChapters: task.definition.baselineProgress };
  const days = stored.map((day: StoredSequentialDay): SequentialDay => {
    const history: SequentialDay = { date: day.date, quantity: day.quantity, confirmedStart: day.confirmedStart };
    return history;
  });
  const history: SequentialHistory = { baseline: baseline, days: days };
  const chapterCount = scripture.chapters.length;
  if (findAnchorConflicts(projectSequential(chapterCount, baseline, days), days).length > 0) {
    throw new RuleViolation('ANCHOR_CONFLICT', 'Saved chapter starts no longer match the sequence; check the records or restore a backup');
  }
  const current: Current = { task: task, chapterCount: chapterCount, stored: stored, history: history };
  return current;
}

// 把 date 的段数改为 quantity，0 即删除该日。只有新建记录做日期检查：已有记录的日期当初已校验，
// 日界改晚后落在“明天”的那天仍可修改或删除；删除已不存在的日直接视为成功，与 deleteDailyRecord 一致。
function dayDraft(current: Current, date: LocalDate, quantity: number, today: LocalDate): Draft {
  const existing = current.stored.find((day: StoredSequentialDay): boolean => day.date === date);
  if (existing === undefined && quantity !== 0) checkRecordDate(windowOf(current.task), date, today);
  const days = current.history.days.filter((day: SequentialDay): boolean => day.date !== date);
  if (quantity !== 0) {
    const entry: DailyEntry = { mode: 'SEQUENTIAL', quantity: quantity };
    normalizeEntry(windowOf(current.task), null, entry);
    const edited: SequentialDay = { date: date, quantity: quantity };
    days.push(edited);
  }
  const candidate: SequentialHistory = { baseline: current.history.baseline, days: days };
  const unchanged = quantity === 0 ? existing === undefined : existing !== undefined && existing.quantity === quantity;
  const draft: Draft = { candidate: candidate, editedDate: date, unchanged: unchanged };
  return draft;
}

function draftOf(current: Current, edit: SequenceEdit, today: LocalDate): Draft {
  return dayDraft(current, edit.date as LocalDate, edit.quantity, today);
}

export class SequenceService {
  private readonly db: SqlDatabase;
  private readonly ids: IdGenerator;
  private readonly clock: Clock;
  private readonly settings: SettingsService;

  constructor(db: SqlDatabase, ids: IdGenerator, clock: Clock, settings: SettingsService) {
    this.db = db;
    this.ids = ids;
    this.clock = clock;
    this.settings = settings;
  }

  /** 预览把 date 的段数改为 quantity（0 即删除该日）的影响；不写数据。 */
  async previewDay(taskId: string, date: LocalDate, quantity: number): Promise<SequencePreview> {
    const edit: SequenceEdit = { taskId: taskId, date: date, quantity: quantity, baseline: null };
    return this.preview(edit);
  }

  /**
   * 执行预览里的修改。reaffirmed：预览要求重新确认时，用户已确认新推定符合实际所读。
   * 预览后顺序历史被改过返回 STALE_PREVIEW；要求重新确认而未确认返回 REAFFIRMATION_REQUIRED。两者都不写数据。
   */
  async confirmEdit(preview: SequencePreview, reaffirmed: boolean): Promise<void> {
    const today = await this.settings.today();
    const nowMs = this.clock.epochMs();
    const taskId = preview.edit.taskId;
    await this.db.transaction(async (tx): Promise<void> => {
      const current = await loadCurrent(tx, taskId);
      const draft = draftOf(current, preview.edit, today);
      if (draft.unchanged) return;
      if ((await bumpRecordRevision(tx, taskId, preview.recordRevision)) === 0) {
        throw new RuleViolation('STALE_PREVIEW', 'The sequence changed after the preview; preview again');
      }
      const impact = compareHistory(current.chapterCount, current.history, draft.candidate, draft.editedDate);
      if (impact.requiresReaffirmation && !reaffirmed) {
        throw new RuleViolation('REAFFIRMATION_REQUIRED', 'Later days would start from other chapters; the user must confirm first');
      }
      if (draft.editedDate === null) await setSequentialBaseline(tx, taskId, draft.candidate.baseline, nowMs);
      await this.writeDays(tx, current, impact, nowMs);
    });
  }

  // 预览也在事务内读取，保证返回的版本号与据以计算的历史是同一时刻的；事务只覆盖读取和计算。
  private async preview(edit: SequenceEdit): Promise<SequencePreview> {
    const today = await this.settings.today();
    return this.db.transaction(async (tx): Promise<SequencePreview> => {
      const current = await loadCurrent(tx, edit.taskId);
      const draft = draftOf(current, edit, today);
      const preview: SequencePreview = {
        edit: edit,
        recordRevision: await recordRevision(tx, edit.taskId),
        impact: compareHistory(current.chapterCount, current.history, draft.candidate, draft.editedDate),
      };
      return preview;
    });
  }

  // 把已存各日写成新投影：不再存在的删除，新出现的插入，段数或起始段变了的改写；起始段即新锚点。
  private async writeDays(tx: SqlExecutor, current: Current, impact: HistoryImpact, nowMs: number): Promise<void> {
    const kept = new Set<string>();
    for (const day of impact.after.days) kept.add(day.date);
    const stored = new Map<string, StoredSequentialDay>();
    for (const day of current.stored) {
      stored.set(day.date, day);
      if (!kept.has(day.date)) await deleteSequentialRecord(tx, day.id);
    }
    for (const day of impact.after.days) {
      const old = stored.get(day.date);
      if (old === undefined) {
        await insertSequentialRecord(tx, this.ids.next(), current.task.id, day.date, day.quantity, day.startChapter, nowMs);
      } else if (old.quantity !== day.quantity || old.confirmedStart !== day.startChapter) {
        await updateSequentialRecord(tx, old.id, day.quantity, day.startChapter, nowMs);
      }
    }
  }
}
```

- [ ] **Step 7: 运行，确认通过**

Run: `node --no-warnings --test tests/sequence-service.test.mjs`
Expected: `ℹ tests 11`、`ℹ fail 0`

- [ ] **Step 8: 故意改坏四次，确认测试能抓到**

每次改完运行 Step 7 的命令，确认至少一个用例失败，再精确恢复：
1. `confirmEdit` 里去掉 `if (draft.unchanged) return;` → `confirming the same content again…` 失败（报 `STALE_PREVIEW`）。
2. `confirmEdit` 里把 `!reaffirmed` 改为 `false` → `an edit that moves later starts…` 失败。
3. `writeDays` 里去掉 `|| old.confirmedStart !== day.startChapter` → `an edit that moves later starts…` 失败（后续各日锚点未更新）。
4. `dayDraft` 里把 `existing === undefined && quantity !== 0` 改为 `existing === undefined` → `a day left on "tomorrow"…` 失败（重复删除报 `FUTURE_DATE`）。

- [ ] **Step 9: 快速检查**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick`
Expected: `ℹ pass 156`、`ℹ fail 0`、`==> check.ps1 passed`（含分层检查与 TypeScript 严格检查）

- [ ] **Step 10: Commit**

```bash
git add entry/src/main/ets/application/DailyRecordRepository.ts entry/src/main/ets/application/TaskRepository.ts entry/src/main/ets/application/SequenceService.ts tests/support/fixture.mjs tests/sequence-service.test.mjs
git commit -m "新增顺序记录服务：某日段数先预览后确认，确认执行预览的修改，按任务顺序版本乐观并发"
```

---

### Task 3: 修改顺序基线

**Files:**
- Modify: `entry/src/main/ets/application/SequenceService.ts`
- Test: `tests/sequence-service.test.mjs`

- [ ] **Step 1: 写失败的测试**

Append to `tests/sequence-service.test.mjs`:

```js
const baselineOf = async (tasks, id) => {
  const { baselineBooks, baselineProgress } = (await tasks.getTask(id)).task.definition;
  return [baselineBooks, baselineProgress];
};

test('a new baseline previews every saved day and needs reaffirmation when starts move', async () => {
  const services = await openServices();
  const { db, sequences, tasks } = services;
  const id = await sequentialTask(services, { baselineBooks: 5, baselineProgress: 3 });
  const empty = await sequences.previewBaseline(id, { completedBooks: 6, progressChapters: 0 });
  assert.deepEqual(empty.impact.changedDays, []);
  await sequences.confirmEdit(empty, false);
  assert.deepEqual(await baselineOf(tasks, id), [6, 0]);

  await record(services, id, '2026-11-01', 2);
  await record(services, id, '2026-11-02', 3);
  const moved = await sequences.previewBaseline(id, { completedBooks: 6, progressChapters: 2 });
  assert.equal(moved.impact.requiresReaffirmation, true);
  assert.deepEqual(moved.impact.changedDays.map(day => [day.date, day.oldStart, day.newStart]),
    [['2026-11-01', 1, 3], ['2026-11-02', 3, 5]]);
  await assert.rejects(sequences.confirmEdit(moved, false), violation('REAFFIRMATION_REQUIRED'));
  assert.deepEqual(await baselineOf(tasks, id), [6, 0]);
  await sequences.confirmEdit(moved, true);
  assert.deepEqual(await baselineOf(tasks, id), [6, 2]);
  assert.deepEqual(await sequenceRows(db, id), [row('2026-11-01', 2, 3, 2), row('2026-11-02', 3, 5, 2)]);

  const booksOnly = await sequences.previewBaseline(id, { completedBooks: 7, progressChapters: 2 });
  assert.equal(booksOnly.impact.requiresReaffirmation, false);
  assert.deepEqual(booksOnly.impact.changedDays.map(day => [day.date, day.oldBooksAfter, day.newBooksAfter]),
    [['2026-11-01', 6, 7], ['2026-11-02', 6, 7]]);
  await sequences.confirmEdit(booksOnly, false);
  assert.deepEqual(await baselineOf(tasks, id), [7, 2]);
  assert.deepEqual(await sequenceRows(db, id), [row('2026-11-01', 2, 3, 2), row('2026-11-02', 3, 5, 2)]);

  await assert.rejects(sequences.previewBaseline(id, { completedBooks: 7, progressChapters: 8 }), violation('BASELINE_PROGRESS_OUT_OF_RANGE'));
  await assert.rejects(sequences.previewBaseline(id, { completedBooks: -1, progressChapters: 0 }), violation('INVALID_BASELINE'));
});

test('day and baseline edits outdate each other, and a failed baseline confirmation rolls back', async () => {
  const services = await openServices();
  const { db, ids, clock, settings, sequences, tasks } = services;
  const id = await sequentialTask(services);
  await record(services, id, '2026-11-01', 2);
  const day = await sequences.previewDay(id, '2026-11-02', 3);
  const books = await sequences.previewBaseline(id, { completedBooks: 1, progressChapters: 0 });
  await sequences.confirmEdit(books, false);
  await assert.rejects(sequences.confirmEdit(day, false), violation('STALE_PREVIEW'));
  const moved = await sequences.previewBaseline(id, { completedBooks: 1, progressChapters: 3 });
  const failing = new SequenceService(failingAt(db, 'seq_confirmed_start_ordinal = ?', 1), ids, clock, settings);
  await assert.rejects(failing.confirmEdit(moved, true), /INJECTED/);
  assert.deepEqual(await baselineOf(tasks, id), [1, 0]);
  assert.deepEqual(await sequenceRows(db, id), [row('2026-11-01', 2, 1)]);
  assert.equal(await revisionOf(db, id), 2);
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `node --no-warnings --test tests/sequence-service.test.mjs`
Expected: 两个新用例失败，报 `previewBaseline` 不是函数。

- [ ] **Step 3: 实现**

In `entry/src/main/ets/application/SequenceService.ts` add the import

```ts
import { checkSequentialBaseline } from '../domain/TaskRules';
```

after the `../domain/Sequential` import. Replace

```ts
function draftOf(current: Current, edit: SequenceEdit, today: LocalDate): Draft {
  return dayDraft(current, edit.date as LocalDate, edit.quantity, today);
}
```

with

```ts
// 改顺序基线：所有已有日期都视为“其他日期”参与预览（editedDate 为 null）。
function baselineDraft(current: Current, baseline: Baseline): Draft {
  checkSequentialBaseline(baseline, current.chapterCount);
  const old = current.history.baseline;
  const candidate: SequentialHistory = { baseline: baseline, days: current.history.days };
  const unchanged = old.completedBooks === baseline.completedBooks && old.progressChapters === baseline.progressChapters;
  const draft: Draft = { candidate: candidate, editedDate: null, unchanged: unchanged };
  return draft;
}

function draftOf(current: Current, edit: SequenceEdit, today: LocalDate): Draft {
  if (edit.baseline !== null) return baselineDraft(current, edit.baseline);
  return dayDraft(current, edit.date as LocalDate, edit.quantity, today);
}
```

In the class, after `previewDay` add:

```ts
  /** 预览把顺序基线改为 baseline 的影响；不写数据。 */
  async previewBaseline(taskId: string, baseline: Baseline): Promise<SequencePreview> {
    const copy: Baseline = { completedBooks: baseline.completedBooks, progressChapters: baseline.progressChapters };
    const edit: SequenceEdit = { taskId: taskId, date: null, quantity: 0, baseline: copy };
    return this.preview(edit);
  }
```

- [ ] **Step 4: 运行，确认通过**

Run: `node --no-warnings --test tests/sequence-service.test.mjs`
Expected: `ℹ tests 13`、`ℹ fail 0`

- [ ] **Step 5: 故意改坏一次，确认测试能抓到**

`confirmEdit` 里删掉 `if (draft.editedDate === null) await setSequentialBaseline(...)` 这一行 → `a new baseline previews every saved day…` 失败（基线仍为 5/3）。精确恢复后重跑通过。

- [ ] **Step 6: 快速检查**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick`
Expected: `ℹ pass 158`、`ℹ fail 0`、`==> check.ps1 passed`

- [ ] **Step 7: Commit**

```bash
git add entry/src/main/ets/application/SequenceService.ts tests/sequence-service.test.mjs
git commit -m "顺序记录服务支持修改顺序基线：所有已有日期参与预览，起始段变了须重新确认"
```

---

### Task 4: 顺序部数的隔离（I06）

**Files:**
- Test: `tests/sequence-service.test.mjs`

- [ ] **Step 1: 写测试**

Append to `tests/sequence-service.test.mjs`:

```js
test('fixed chapters, free chapters and other tasks never move a sequential task', async () => {
  const services = await openServices();
  const { db, freeDays, records, scriptures, sequences, tasks } = services;
  const scriptureId = await lotus(services);
  const chapters = (await scriptures.getScripture(scriptureId)).scripture.chapters.map(chapter => chapter.id);
  const first = await sequentialTask(services, { scriptureId });
  const second = await sequentialTask(services, { scriptureId });
  const fixed = await tasks.createTask({
    definition: sequentialDef({ kind: 'COUNT', name: '普门品', unit: '次', scriptureId, fixedChapterId: chapters[2] }),
    activeFrom: '2026-11-01', goal: { dailyTarget: 1, subtasks: [] }, newScripture: null,
  });
  await record(services, first, '2026-11-01', 4);
  await record(services, second, '2026-11-01', 4);
  await records.setDailyQuantity({ taskId: fixed, date: '2026-11-01', expected: null }, 30);
  await freeDays.replaceFreeChapterDay(
    { scriptureId, date: '2026-11-01', expected: null }, chapters.map(chapterId => ({ chapterId, repeatCount: 1 })));
  assert.deepEqual(await sequenceRows(db, first), [row('2026-11-01', 4, 1)]);
  assert.deepEqual(await sequenceRows(db, second), [row('2026-11-01', 4, 1)]);
  assert.deepEqual([await revisionOf(db, first), await revisionOf(db, second)], [1, 1]);

  await record(services, first, '2026-11-02', 4);
  const progress = async id => {
    const { before } = (await sequences.previewDay(id, '2026-11-03', 1)).impact;
    return { books: before.totalBooks, progress: before.progressChapters, next: before.nextChapter };
  };
  assert.deepEqual(await progress(first), { books: 1, progress: 0, next: 1 });
  assert.deepEqual(await progress(second), { books: 0, progress: 4, next: 5 });
  assert.deepEqual(await sequenceRows(db, second), [row('2026-11-01', 4, 1)]);
  assert.equal(await revisionOf(db, second), 1);
});
```

- [ ] **Step 2: 运行**

Run: `node --no-warnings --test tests/sequence-service.test.mjs`
Expected: `ℹ tests 14`、`ℹ fail 0`。这是结构保证的服务层验证，预期直接通过。

- [ ] **Step 3: 故意改坏一次，确认测试能抓到**

把 `DailyRecordRepository.sequentialDays` 的条件 `WHERE task_id = ?` 临时改为 `WHERE task_id IN (SELECT id FROM task WHERE scripture_id = (SELECT scripture_id FROM task WHERE id = ?))`（按经而非按任务取记录）→ 本用例失败（第二个任务读到第一个任务的 4 品，被当作内容未变而没有写入，`sequenceRows(db, second)` 为空）。精确恢复后重跑通过。

- [ ] **Step 4: 快速检查**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick`
Expected: `ℹ pass 159`、`ℹ fail 0`、`==> check.ps1 passed`

- [ ] **Step 5: Commit**

```bash
git add tests/sequence-service.test.mjs
git commit -m "服务层验证固定品、自由选品与同经其他顺序任务不改变顺序部数"
```

---

### Task 5: 设备冒烟测试

**Files:**
- Modify: `entry/src/ohosTest/ets/test/Services.test.ets`、`scripts/device-test.ps1`

- [ ] **Step 1: 设备用例（新增 1 个，共 15 个）**

In `entry/src/ohosTest/ets/test/Services.test.ets` after

```ts
import type { RowVersion } from '../../../main/ets/application/RowVersion';
```

add

```ts
import { SequenceService } from '../../../main/ets/application/SequenceService';
```

After the closing `});` of `it('freeChapterDayIsReplacedAndRefusesStaleVersions', …)` add:

```ts

    it('sequenceEditsArePreviewedThenConfirmed', 0, async (): Promise<void> => {
      const opened = await open();
      const ids = new UuidGenerator();
      const settings = new SettingsService(opened, clock);
      const tasks = new TaskService(opened, ids, clock, settings);
      const sequences = new SequenceService(opened, ids, clock, settings);
      const id = await tasks.createTask(newTask(definition('SEQUENTIAL', 0), '2026-11-01', null, scriptureSpec(8)));
      const sql = 'SELECT local_date, actual_quantity, seq_confirmed_start_ordinal, row_revision FROM daily_record ORDER BY local_date';
      const columns: string[] = ['local_date', 'actual_quantity', 'seq_confirmed_start_ordinal', 'row_revision'];

      await sequences.confirmEdit(await sequences.previewDay(id, '2026-11-02', 3), false);
      const second = await sequences.previewDay(id, '2026-11-03', 6);
      await sequences.confirmEdit(second, false);
      expect(second.impact.after.totalBooks).assertEqual(1);
      expect(second.impact.after.nextChapter).assertEqual(2);
      expect(await rowsText(opened, sql, columns)).assertEqual('2026-11-02/3/1/1;2026-11-03/6/4/1');

      const backfill = await sequences.previewDay(id, '2026-11-01', 2);
      const competing = await sequences.previewDay(id, '2026-11-01', 5);
      expect(backfill.impact.requiresReaffirmation).assertTrue();
      const refused = await violationCode((): Promise<void> => sequences.confirmEdit(backfill, false));
      expect(refused).assertEqual('REAFFIRMATION_REQUIRED');
      await sequences.confirmEdit(backfill, true);
      expect(await rowsText(opened, sql, columns)).assertEqual('2026-11-01/2/1/1;2026-11-02/3/3/2;2026-11-03/6/6/2');

      const stale = await violationCode((): Promise<void> => sequences.confirmEdit(competing, true));
      expect(stale).assertEqual('STALE_PREVIEW');
      expect(await rowsText(opened, sql, columns)).assertEqual('2026-11-01/2/1/1;2026-11-02/3/3/2;2026-11-03/6/6/2');
    });
```

In `scripts/device-test.ps1` replace `[int]$Expected = 14,` with `[int]$Expected = 15,`.

- [ ] **Step 2: 完整检查（编译两个目标）**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`
Expected: 两次 `BUILD SUCCESSFUL`、`ℹ pass 159`、`ℹ fail 0`、`==> check.ps1 passed`。若编译报错，按报错修正（ArkTS 对 `.ets` 的限制比 `.ts` 严），重跑电脑端测试确认行为不变。

- [ ] **Step 3: 签名并在测试机上运行**

```powershell
& 'D:\Apps\DevEco Studio\sdk\default\openharmony\toolchains\hdc.exe' list targets
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/hvigor.ps1 -Task 'default@SignHap' -NoIncremental
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/hvigor.ps1 -Task 'ohosTest@SignHap' -Target ohosTest -NoIncremental
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/device-test.ps1 -Target <设备标识>
```

Expected: `OHOS_REPORT_RESULT: stream=Tests run: 15, Failure: 0, Error: 0, Pass: 15, Ignore: 0` 与 `==> device tests passed`。

任一用例失败时不放宽断言：记录用例名与报错原文，判断是平台差异还是实现错误（必要时加临时诊断用例读出实际值，诊断后撤掉），修正后重跑电脑端与设备测试。

- [ ] **Step 4: Commit**

```bash
git add entry/src/ohosTest/ets/test/Services.test.ets scripts/device-test.ps1
git commit -m "新增顺序记录服务在 ArkData 上的冒烟测试"
```

---

### Task 6: 文档同步

按 Task 5 的实际结果写；设备未全部通过时，验收表如实写明卡在哪一项。

**Files:**
- Modify: `docs/technical-design.md`、`docs/quality.md`、`docs/work.md`

- [ ] **Step 1: 技术设计**

1. “## 当前代码形态”表中 `用例服务 \`SettingsService\`、\`ScriptureService\`、\`TaskService\`、\`DailyRecordService\`、\`FreeChapterService\` 及其仓储` 改为 `用例服务 \`SettingsService\`、\`ScriptureService\`、\`TaskService\`、\`DailyRecordService\`、\`FreeChapterService\`、\`SequenceService\` 及其仓储`。
2. 规范入口表 `| 顺序记录、补记、删除、改基线 | \`SequenceService.previewEdit\` → \`confirmEdit\` | 一律先预览；见[历史更正与影响预览](#历史更正与影响预览) |` 改为 `| 顺序记录、补记、删除、改基线 | \`SequenceService.previewDay\`（某日段数，0 即删除该日）、\`previewBaseline\` → \`confirmEdit\` | 一律先预览，确认执行的正是预览里的修改；见[历史更正与影响预览](#历史更正与影响预览) |`。
3. 事实目录 `| 任务定义、基线、开始与归档日期 | \`task\` | \`TaskService\`、基线改动经 \`SequenceService\` 预览 | — |` 改为 `| 任务定义、基线、开始与归档日期 | \`task\` | \`TaskService\`；创建后的顺序基线只由 \`SequenceService\` 写 | — |`，并在其后加一行 `| 顺序历史版本 | \`task.record_revision\` | \`SequenceService\` | 预览与确认之间的乐观并发；顺序日记录不再逐行比对版本 |`。
4. “## 历史更正与影响预览”：第2步末尾加 `服务返回 \`ANCHOR_CONFLICT\`。`；第6步替换为 `6. 用户确认后在一个事务内：按预览里的修改意图重算，比较并递增 \`task.record_revision\`（不符则返回 \`STALE_PREVIEW\`，重新预览）；\`requiresReaffirmation\` 为真而确认未带用户的重新确认时返回 \`REAFFIRMATION_REQUIRED\`；然后把各日写成新投影：不再存在的删除，新出现的插入，段数或起始段变了的改写并递增该行 \`row_revision\`，起始段即新锚点。`；列表首项 `- 用户取消、确认失败或冲突时，数据库不变。` 后加 `- 确认只接受预览结果并执行其中的修改意图，不另传参数，所以写入的正是预览过的那一份。内容与已存相同的确认（段数未变、删除已不存在的日、基线未变）直接视为成功，不比对版本、不写数据；删除已不存在的日不做日期检查。`
5. “## 事务与幂等”：开头 `预览和用户思考不在事务内，只在最终确认后开启短事务：` 改为 `用户思考期间不持有事务：顺序预览只在读取和计算期间开短事务（保证版本号与据以计算的历史是同一时刻的），写入只在最终确认后开启短事务：`；`- 修改或删除已有日记录、自由选品须带回读取时的行身份与版本` 改为 `- 修改或删除已有数量日记录、自由选品须带回读取时的行身份与版本`，并在该条之后加一条 `- 顺序日记录与顺序基线的并发由任务的 \`record_revision\` 把关（见[历史更正与影响预览](#历史更正与影响预览)），不逐行比对版本。`
6. “## 模块地图”：`| 顺序记录、今日与历史查询、统计服务、页面、备份 | — | 未实现 |` 替换为

```markdown
| 顺序记录与顺序基线 | `domain/TaskRules.ts` `checkSequentialBaseline`；`application/SequenceService.ts` `previewDay`、`previewBaseline`、`confirmEdit` | 已实现 |
| 今日与历史查询、统计服务、页面、备份 | — | 未实现 |
```

7. “## 关键不变量”：I06 的守护 `结构保证；服务层：无` 改为 `结构保证；服务层：\`tests/sequence-service.test.mjs\``；I09 的守护 `预览：\`tests/sequential.test.mjs\`；提交与冲突：无` 改为 `预览：\`tests/sequential.test.mjs\`；确认、取消不变与冲突：\`tests/sequence-service.test.mjs\`、设备 \`Services.test.ets\``。

- [ ] **Step 2: 质量与验收**

1. “## 测试复用生产代码”正文中 `在 ArkData 上跑设置、经典、任务、数量日记录与自由选品的主要写路径` 改为 `在 ArkData 上跑设置、经典、任务、数量日记录、自由选品与顺序记录的主要写路径`。
2. 验收表：
   - AC-07：守护改 `` `sequential` SEQ-001；服务：`sequence-service` ``
   - AC-11：守护改 `` 计数：`daily-rules`；隔离：结构保证、`sequence-service` ``
   - AC-13：守护改 `` 计数：`daily-rules` FREE-002；隔离：结构保证、`sequence-service` ``
   - AC-14：层级改 `L1`，守护改 `` `sequence-service` ``
   - AC-15：守护改 `` 预览：`sequential`；须确认、取消不变：`sequence-service`、设备 `Services.test.ets`；界面：待实现 ``
   - AC-16：守护改 `` `sequential`、`sequence-service` ``（层级保持 L1：设备用例不含基线修改）
   - AC-17：守护改 `` `sequential`、`sequence-service` ``
   - AC-18：层级改 `L1/L2`，守护改 `` `sequence-service`、设备 `Services.test.ets` ``

- [ ] **Step 3: 工作清单**

1. “## 现状”中 `设置、经典、任务、数量日记录与自由选品服务已实现并在电脑与设备上测试；界面与交互设计已定稿，尚无顺序记录服务、查询与页面。` 改为 `设置、经典、任务、数量日记录、自由选品与顺序记录服务已实现并在电脑与设备上测试；界面与交互设计已定稿，尚无今日、历史与统计查询和页面。`
2. “## 下一步”第1项开头 `**计划 B3b：顺序记录**（\`SequenceService.previewEdit\` / \`confirmEdit\`，含补记、删除与顺序基线修改），随后 B3c 今日、历史与统计查询（显示分项须按当日配置顺序排列，\`getDailyRecord\` 现按 \`subtask_key\` 返回），再 B4 备份与恢复` 改为 `**计划 B3c：今日、历史与统计查询**（显示分项须按当日配置顺序排列，\`getDailyRecord\` 现按 \`subtask_key\` 返回），再 B4 备份与恢复`，其余不变。
3. “## 不变量守护缺口”：删除 `- I06 固定品、自由选品不改变顺序部数的服务层验证（AC-11、AC-13、AC-14）` 与 `- I09 确认提交、取消不变与 \`STALE_PREVIEW\`（AC-15、AC-18）` 两行。

- [ ] **Step 4: 检查**

Run: `node --no-warnings --test tests/docs-maintenance.test.mjs`
Expected: `ℹ fail 0`

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`
Expected: 两次 `BUILD SUCCESSFUL`、`ℹ pass 159`、`ℹ fail 0`、`==> check.ps1 passed`

- [ ] **Step 5: Commit**

```bash
git add docs/technical-design.md docs/quality.md docs/work.md
git commit -m "文档同步计划 B3b：顺序记录服务"
```
