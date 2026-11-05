# 计划 B3a：数量日记录与自由选品 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 实现 `DailyRecordService`（数量任务与固定品的当天总量、分项、删除）与 `FreeChapterService`（自由选品的整体替换与删除），按 SET 语义与乐观并发写入，并在电脑与测试机上验证。

**Architecture:** 规则函数沿用并补充 `domain/DailyRecord.ts`（`normalizeEntry`、`normalizeFreeDay`，新增 `checkNotFutureDate`、`sameEntry`、`sameFreeItems`）；服务在一个事务内完成“校验 → 读取已有 → 相同则视为成功 → 比对读取时的行身份与版本后写入”；仓储只经 `SqlExecutor` 执行 SQL。读取接口返回 `RowVersion`（行 id 与 `row_revision`），修改或删除已有记录时调用方原样带回，两者都对上才写，否则返回 `RuleViolation('STALE_RECORD')`。只比版本不够：删除后同一天重建的新行版本也从 1 开始，旧画面的修改会落到新行上。内容与已存相同的重复保存、删除已不存在的记录直接视为成功。子项明细连同当天目标里的名称快照一起写入。

**Tech Stack:** HarmonyOS SDK 26、`@ohos/hypium` 1.0.25、DevEco 自带 Node 24（`node:test`、`node:sqlite`）、hvigor、hdc。

**计划 B3 的拆分：** B3a（本计划）数量日记录与自由选品；B3b 顺序记录（`SequenceService.previewEdit` / `confirmEdit`，含顺序基线修改，守护 I06、I09）；B3c 今日、历史与统计查询（今日卡片与概览、历史某日、统计页）。每份单独可测、可验收；B3b、B3c 在前一份落地后再写。

**范围：** 包含 `DailyRecordService.setDailyQuantity`、`replaceDailySubtasks`、`deleteDailyRecord`、`getDailyRecord`，`FreeChapterService.replaceFreeChapterDay`、`deleteFreeChapterDay`、`getFreeChapterDay`；把 B2 测试里直接写表造数的 `insertRecordRow` 与 `referenceByFreeDay` 改为经服务写入。不包含：顺序任务的记录（服务拒绝并返回 `SEQUENTIAL_NEEDS_PREVIEW`，归 B3b）、页面所需的聚合查询（B3c）、切换记录方式前的确认提示（界面，计划 C）。

**审查记录：** 2026-11-06 经 Codex 只读审查一轮，已按意见修订：写入目标从只带版本改为带读取时的行身份与版本（`RowVersion`），堵住“删除后同日重建、新行版本也是 1，旧画面的修改或删除落到新行”的静默覆盖；补齐被删后再保存、删除后重建、版本过时的清空保留明细、写明细中途失败整笔回滚的测试；设备测试改为断言具体数量、分项名称与品次；补“提前开始日期后补记旧日”的用例并同步 AC-21。

**执行约定：**
- 代码由 Codex（`codex:codex-rescue`）按步骤编写，主会话审查 diff 并运行验证。
- Windows PowerShell 5.1 按系统编码读取无 BOM 的 UTF-8，`.ps1` 只写 ASCII。受限沙箱里 Node 测试若报 `spawn EPERM`，验证时追加 `--test-isolation=none`，不改脚本。
- `domain/`、`application/` 的 `.ts` 写法贴近 ArkTS：不用对象展开与解构、对象字面量有声明类型、不用 `any`。证据边界：类型正确性由检查脚本的 TypeScript 严格检查保证；hvigor 对 `.ts` 只做互操作检查；设备测试证明能随测试包编译并在设备上按预期运行。测试文件（`.mjs`）不受此限。
- 设备测试在已连接的测试机上运行（签名已配置）；`hdc list targets` 为空时先 `hdc tconn <上次的地址>` 重连。每次改代码后重新签名两个目标。
- 提交钩子拒绝存在未暂存修改或未跟踪文件的提交。开始执行前本计划文件已单独提交；每个 Task 提交前用 `git status --short` 确认工作区只剩该 Task 列出的文件。

---

## 文件结构

| 文件 | 职责 |
|---|---|
| `entry/src/main/ets/domain/DailyRecord.ts`（改） | 新增 `checkNotFutureDate`、`sameEntry`、`sameFreeItems`；`checkRecordDate` 复用前者 |
| `entry/src/main/ets/domain/TaskRules.ts`（改） | `checkStartDate` 复用 `checkNotFutureDate` |
| `entry/src/main/ets/application/RowVersion.ts`（新） | 读取时的行身份与版本 |
| `entry/src/main/ets/application/DailyRecordRepository.ts`（改） | 新增计数类记录的读写 |
| `entry/src/main/ets/application/DailyRecordService.ts`（新） | 数量任务与固定品日记录的唯一写者 |
| `entry/src/main/ets/application/TaskService.ts`（改） | 导出 `requireTask`、`windowOf` 供日记录服务复用 |
| `entry/src/main/ets/application/FreeChapterRepository.ts`（新） | `free_chapter_day`、`free_chapter_item` 的读写 |
| `entry/src/main/ets/application/FreeChapterService.ts`（新） | 自由选品的唯一写者 |
| `tests/support/fixture.mjs`（改） | 装配加入两个服务与故障注入 `failingAt`；删除 `insertRecordRow` |
| `tests/daily-rules.test.mjs`（改）、`tests/daily-record-service.test.mjs`（新）、`tests/free-chapter-service.test.mjs`（新） | 规则与服务测试 |
| `tests/task-service.test.mjs`、`tests/scripture-service.test.mjs`（改） | 造数改走服务 |
| `entry/src/ohosTest/ets/test/Services.test.ets`（改）、`scripts/device-test.ps1`（改） | 设备用例 12 → 14 |

---

### Task 1: 日期与内容比较规则

**Files:**
- Modify: `entry/src/main/ets/domain/DailyRecord.ts`、`entry/src/main/ets/domain/TaskRules.ts`
- Test: `tests/daily-rules.test.mjs`

- [ ] **Step 1: 写失败的测试**

In `tests/daily-rules.test.mjs` replace

```js
import { checkRecordDate, normalizeEntry, dayActual, normalizeFreeDay } from '../entry/src/main/ets/domain/DailyRecord.ts';
```

with

```js
import {
  checkRecordDate, normalizeEntry, dayActual, normalizeFreeDay, checkNotFutureDate, sameEntry, sameFreeItems
} from '../entry/src/main/ets/domain/DailyRecord.ts';
```

Append to `tests/daily-rules.test.mjs`:

```js
test('dates must be real and not in the future', () => {
  checkNotFutureDate('2026-11-05', '2026-11-05');
  assert.throws(() => checkNotFutureDate('2026-02-30', '2026-11-05'), violation('INVALID_DATE'));
  assert.throws(() => checkNotFutureDate('2026-11-06', '2026-11-05'), violation('FUTURE_DATE'));
});

test('saved contents compare by value, with subtasks matched by key', () => {
  const split = pairs => ({ mode: 'SUBTASK', values: pairs.map(([key, quantity]) => ({ key, quantity })) });
  assert.equal(sameEntry({ mode: 'DIRECT', quantity: 500 }, { mode: 'DIRECT', quantity: 500 }), true);
  assert.equal(sameEntry({ mode: 'DIRECT', quantity: 500 }, { mode: 'DIRECT', quantity: 320 }), false);
  assert.equal(sameEntry({ mode: 'DIRECT', quantity: 3 }, { mode: 'SEQUENTIAL', quantity: 3 }), false);
  assert.equal(sameEntry({ mode: 'DIRECT', quantity: 500 }, split([['k0', 500]])), false);
  assert.equal(sameEntry(split([['k0', 200], ['k1', 300]]), split([['k1', 300], ['k0', 200]])), true);
  assert.equal(sameEntry(split([['k0', 200], ['k1', 300]]), split([['k0', 200], ['k1', 0]])), false);
  assert.equal(sameEntry(split([['k0', 200], ['k1', 0]]), split([['k0', 200]])), false);
  assert.equal(sameFreeItems([{ chapterOrdinal: 1, repeatCount: 2 }], [{ chapterOrdinal: 1, repeatCount: 2 }]), true);
  assert.equal(sameFreeItems([{ chapterOrdinal: 1, repeatCount: 2 }], [{ chapterOrdinal: 1, repeatCount: 3 }]), false);
  assert.equal(sameFreeItems([{ chapterOrdinal: 1, repeatCount: 2 }], []), false);
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/daily-rules.test.mjs`
Expected: FAIL（`checkNotFutureDate` 等不是导出）。

- [ ] **Step 3: 实现**

In `entry/src/main/ets/domain/DailyRecord.ts` replace

```ts
/** 记录日期须是真实日期，且在 [activeFrom, archivedFrom) 内、不晚于今天（修习日）。 */
export function checkRecordDate(task: TaskWindow, date: LocalDate, today: LocalDate): void {
  if (!isValidLocalDate(date)) throw new RuleViolation('INVALID_DATE', `Invalid date: ${date}`);
  if (date > today) throw new RuleViolation('FUTURE_DATE', 'Records cannot be in the future');
```

with

```ts
/** 须是真实日期且不晚于今天（修习日）；记录、开始日期与自由选品共用。 */
export function checkNotFutureDate(date: LocalDate, today: LocalDate): void {
  if (!isValidLocalDate(date)) throw new RuleViolation('INVALID_DATE', `Invalid date: ${date}`);
  if (date > today) throw new RuleViolation('FUTURE_DATE', 'Date cannot be in the future');
}

/** 记录日期须是真实日期，且在 [activeFrom, archivedFrom) 内、不晚于今天（修习日）。 */
export function checkRecordDate(task: TaskWindow, date: LocalDate, today: LocalDate): void {
  checkNotFutureDate(date, today);
```

Append to `entry/src/main/ets/domain/DailyRecord.ts`:

```ts

/** 两份记录内容是否相同；分项按键比较，与顺序无关。用于把重复提交视为成功。 */
export function sameEntry(a: DailyEntry, b: DailyEntry): boolean {
  if (a.mode === 'SUBTASK' || b.mode === 'SUBTASK') {
    if (a.mode !== 'SUBTASK' || b.mode !== 'SUBTASK' || a.values.length !== b.values.length) return false;
    const quantities = new Map<string, number>();
    for (const value of a.values) quantities.set(value.key, value.quantity);
    return b.values.every((value): boolean => quantities.get(value.key) === value.quantity);
  }
  return a.mode === b.mode && a.quantity === b.quantity;
}

/** 两份按段序排好的自由选品明细是否相同。 */
export function sameFreeItems(a: FreeItem[], b: FreeItem[]): boolean {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index++) {
    if (a[index].chapterOrdinal !== b[index].chapterOrdinal || a[index].repeatCount !== b[index].repeatCount) return false;
  }
  return true;
}
```

In `entry/src/main/ets/domain/TaskRules.ts` replace

```ts
import { RuleViolation, type TaskKind, type TaskWindow } from './DailyRecord';
```

with

```ts
import { checkNotFutureDate, RuleViolation, type TaskKind, type TaskWindow } from './DailyRecord';
```

and replace

```ts
export function checkStartDate(date: LocalDate, today: LocalDate): void {
  if (!isValidLocalDate(date)) throw new RuleViolation('INVALID_DATE', `Invalid date: ${date}`);
  if (date > today) throw new RuleViolation('FUTURE_DATE', 'Start date cannot be in the future');
}
```

with

```ts
export function checkStartDate(date: LocalDate, today: LocalDate): void {
  checkNotFutureDate(date, today);
}
```

- [ ] **Step 4: 运行，确认通过**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/daily-rules.test.mjs`
Expected: 全部 PASS。

- [ ] **Step 5: 快速检查**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick`
Expected: `ℹ pass 117`、`ℹ fail 0`、`==> check.ps1 passed`

- [ ] **Step 6: Commit**

```bash
git add entry/src/main/ets/domain/DailyRecord.ts entry/src/main/ets/domain/TaskRules.ts tests/daily-rules.test.mjs
git commit -m "新增日期检查与记录内容比较规则"
```

---

### Task 2: 数量日记录服务

**Files:**
- Create: `entry/src/main/ets/application/RowVersion.ts`、`entry/src/main/ets/application/DailyRecordService.ts`
- Modify: `entry/src/main/ets/application/DailyRecordRepository.ts`、`entry/src/main/ets/application/TaskService.ts`、`tests/support/fixture.mjs`
- Test: `tests/daily-record-service.test.mjs`

- [ ] **Step 1: 装配加入日记录服务与故障注入**

In `tests/support/fixture.mjs` replace

```js
import { TaskService } from '../../entry/src/main/ets/application/TaskService.ts';
```

with

```js
import { DailyRecordService } from '../../entry/src/main/ets/application/DailyRecordService.ts';
import { TaskService } from '../../entry/src/main/ets/application/TaskService.ts';
```

replace

```js
    tasks: new TaskService(db, ids, clock, settings),
  };
```

with

```js
    tasks: new TaskService(db, ids, clock, settings),
    records: new DailyRecordService(db, ids, clock, settings),
  };
```

and after the `openPreparedDatabase` function add:

```js

// 包一层数据库：事务内第 n 次执行含 fragment 的语句时失败，用来验证服务的写入整笔回滚。
export function failingAt(db, fragment, n) {
  return {
    ...db,
    async transaction(work) {
      let seen = 0;
      return db.transaction(tx => work({
        ...tx,
        async run(sql, args) {
          if (sql.includes(fragment) && ++seen === n) throw new Error('INJECTED');
          return tx.run(sql, args);
        },
      }));
    },
  };
}
```

- [ ] **Step 2: 写失败的测试**

Create `tests/daily-record-service.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { DailyRecordService } from '../entry/src/main/ets/application/DailyRecordService.ts';
import { defaultChapterTitles } from '../entry/src/main/ets/domain/Scripture.ts';
import { failingAt, openServices } from './support/fixture.mjs';

const D = '2026-11-05';
const violation = code => error => error.code === code;
const stale = violation('STALE_RECORD');
const countDef = (changes = {}) => ({
  kind: 'COUNT', name: '念佛', unit: '声', scriptureId: null, fixedChapterId: null,
  baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null, ...changes,
});
const goal = (dailyTarget, subtasks = []) => ({ dailyTarget, subtasks });
const morningEvening = goal(500, [{ key: null, name: '早课', target: 200 }, { key: null, name: '晚课', target: 300 }]);
const at = (taskId, date, expected = null) => ({ taskId, date, expected });
const recordRows = db => db.query('SELECT local_date, mode, actual_quantity, row_revision FROM daily_record ORDER BY local_date');
const detailRows = db => db.query(
  'SELECT subtask_key, title_snapshot, actual_quantity FROM daily_subtask_detail ORDER BY actual_quantity, subtask_key');

function countTask(services, changes = {}) {
  return services.tasks.createTask({ definition: countDef(), activeFrom: '2026-11-01', goal: goal(500), newScripture: null, ...changes });
}

async function subtaskTask(services) {
  const id = await countTask(services, { goal: morningEvening });
  const [morning, evening] = (await services.tasks.getTask(id)).goals[0].subtasks;
  return { id, morning: morning.key, evening: evening.key };
}

// 当天记录的版本号与内容；行身份由数据库生成，不在断言里比较。
async function saved(records, taskId, date) {
  const view = await records.getDailyRecord(taskId, date);
  return view === null ? null : { revision: view.version.revision, entry: view.entry };
}

const versionOf = async (records, taskId, date) => (await records.getDailyRecord(taskId, date)).version;

test('saving a quantity sets the day total instead of adding to it', async () => {
  const services = await openServices();
  const { records } = services;
  const id = await countTask(services);
  await records.setDailyQuantity(at(id, D), 320);
  assert.deepEqual(await saved(records, id, D), { revision: 1, entry: { mode: 'DIRECT', quantity: 320 } });
  await records.setDailyQuantity(at(id, D, await versionOf(records, id, D)), 500);
  assert.deepEqual(await saved(records, id, D), { revision: 2, entry: { mode: 'DIRECT', quantity: 500 } });
  assert.equal((await recordRows(services.db)).length, 1);
});

test('repeating the same save succeeds and changes nothing', async () => {
  const services = await openServices();
  const id = await countTask(services);
  await services.records.setDailyQuantity(at(id, D), 500);
  await services.records.setDailyQuantity(at(id, D), 500);
  assert.deepEqual(await recordRows(services.db), [{ local_date: D, mode: 'DIRECT', actual_quantity: 500, row_revision: 1 }]);
});

test('a save based on an outdated read is refused and leaves the record unchanged', async () => {
  const services = await openServices();
  const { records } = services;
  const id = await countTask(services);
  await records.setDailyQuantity(at(id, D), 320);
  const first = await versionOf(records, id, D);
  await records.setDailyQuantity(at(id, D, first), 500);
  await assert.rejects(records.setDailyQuantity(at(id, D, first), 600), stale);
  await assert.rejects(records.setDailyQuantity(at(id, D), 700), stale);
  await assert.rejects(records.deleteDailyRecord(at(id, D, first)), stale);
  assert.deepEqual(await saved(records, id, D), { revision: 2, entry: { mode: 'DIRECT', quantity: 500 } });
});

test('an old screen cannot change a record that was deleted and created again', async () => {
  const services = await openServices();
  const { records } = services;
  const { id, morning, evening } = await subtaskTask(services);
  await records.setDailyQuantity(at(id, D), 320);
  const old = await versionOf(records, id, D);
  await records.deleteDailyRecord(at(id, D, old));
  await records.setDailyQuantity(at(id, D), 700);
  assert.equal((await versionOf(records, id, D)).revision, old.revision);
  await assert.rejects(records.setDailyQuantity(at(id, D, old), 500), stale);
  await assert.rejects(records.replaceDailySubtasks(at(id, D, old), [{ key: morning, quantity: 0 }, { key: evening, quantity: 0 }]), stale);
  await assert.rejects(records.deleteDailyRecord(at(id, D, old)), stale);
  assert.deepEqual(await saved(records, id, D), { revision: 1, entry: { mode: 'DIRECT', quantity: 700 } });
});

test('saving over a record deleted elsewhere is refused', async () => {
  const services = await openServices();
  const { records } = services;
  const id = await countTask(services);
  await records.setDailyQuantity(at(id, D), 320);
  const old = await versionOf(records, id, D);
  await records.deleteDailyRecord(at(id, D, old));
  await assert.rejects(records.setDailyQuantity(at(id, D, old), 500), stale);
  assert.equal(await saved(records, id, D), null);
});

test('subtasks and a direct total replace each other', async () => {
  const services = await openServices();
  const { db, records } = services;
  const { id, morning, evening } = await subtaskTask(services);
  await records.setDailyQuantity(at(id, D), 450);
  await records.replaceDailySubtasks(at(id, D, await versionOf(records, id, D)), [{ key: morning, quantity: 200 }, { key: evening, quantity: 120 }]);
  assert.deepEqual(await recordRows(db), [{ local_date: D, mode: 'SUBTASK', actual_quantity: null, row_revision: 2 }]);
  assert.deepEqual(await detailRows(db), [
    { subtask_key: evening, title_snapshot: '晚课', actual_quantity: 120 },
    { subtask_key: morning, title_snapshot: '早课', actual_quantity: 200 },
  ]);
  await records.setDailyQuantity(at(id, D, await versionOf(records, id, D)), 450);
  assert.deepEqual(await saved(records, id, D), { revision: 3, entry: { mode: 'DIRECT', quantity: 450 } });
  assert.deepEqual(await detailRows(db), []);
});

test('subtasks that are all zero mean no record for the day', async () => {
  const services = await openServices();
  const { db, records } = services;
  const { id, morning, evening } = await subtaskTask(services);
  const zeros = [{ key: morning, quantity: 0 }, { key: evening, quantity: 0 }];
  await records.replaceDailySubtasks(at(id, D), zeros);
  assert.equal(await saved(records, id, D), null);
  await records.replaceDailySubtasks(at(id, D), [{ key: morning, quantity: 200 }, { key: evening, quantity: 0 }]);
  await records.replaceDailySubtasks(at(id, D, await versionOf(records, id, D)), zeros);
  assert.equal(await saved(records, id, D), null);
  assert.deepEqual(await detailRows(db), []);
});

test('a stale clear or delete keeps the subtask details', async () => {
  const services = await openServices();
  const { db, records } = services;
  const { id, morning, evening } = await subtaskTask(services);
  await records.replaceDailySubtasks(at(id, D), [{ key: morning, quantity: 200 }, { key: evening, quantity: 120 }]);
  const first = await versionOf(records, id, D);
  await records.replaceDailySubtasks(at(id, D, first), [{ key: morning, quantity: 250 }, { key: evening, quantity: 120 }]);
  await assert.rejects(records.replaceDailySubtasks(at(id, D, first), [{ key: morning, quantity: 0 }, { key: evening, quantity: 0 }]), stale);
  await assert.rejects(records.deleteDailyRecord(at(id, D, first)), stale);
  assert.deepEqual(await detailRows(db), [
    { subtask_key: evening, title_snapshot: '晚课', actual_quantity: 120 },
    { subtask_key: morning, title_snapshot: '早课', actual_quantity: 250 },
  ]);
});

test('a failure while writing details rolls back the whole save', async () => {
  const services = await openServices();
  const { db, ids, clock, settings, records } = services;
  const { id, morning, evening } = await subtaskTask(services);
  await records.replaceDailySubtasks(at(id, D), [{ key: morning, quantity: 200 }, { key: evening, quantity: 120 }]);
  const version = await versionOf(records, id, D);
  const broken = new DailyRecordService(failingAt(db, 'INSERT INTO daily_subtask_detail', 2), ids, clock, settings);
  await assert.rejects(
    broken.replaceDailySubtasks(at(id, D, version), [{ key: morning, quantity: 250 }, { key: evening, quantity: 130 }]), /INJECTED/);
  assert.deepEqual(await recordRows(db), [{ local_date: D, mode: 'SUBTASK', actual_quantity: null, row_revision: 1 }]);
  assert.deepEqual(await detailRows(db), [
    { subtask_key: evening, title_snapshot: '晚课', actual_quantity: 120 },
    { subtask_key: morning, title_snapshot: '早课', actual_quantity: 200 },
  ]);
});

test('records outside the task window, in the future or off the plan are refused', async () => {
  const services = await openServices();
  const { records, tasks } = services;
  const { id, morning } = await subtaskTask(services);
  await assert.rejects(records.setDailyQuantity(at(id, '2026-11-06'), 500), violation('FUTURE_DATE'));
  await assert.rejects(records.setDailyQuantity(at(id, '2026-10-31'), 500), violation('BEFORE_ACTIVE'));
  await assert.rejects(records.setDailyQuantity(at(id, D), 0), violation('INVALID_QUANTITY'));
  await assert.rejects(records.replaceDailySubtasks(at(id, D), [{ key: 'other', quantity: 10 }]), violation('UNKNOWN_SUBTASK'));
  await tasks.archiveTask(id, '2026-11-04');
  await assert.rejects(records.replaceDailySubtasks(at(id, '2026-11-04'), [{ key: morning, quantity: 10 }]), violation('AFTER_ARCHIVED'));
  assert.equal((await recordRows(services.db)).length, 0);
});

test('moving the start date earlier lets earlier days be back-filled', async () => {
  const services = await openServices();
  const { records, tasks } = services;
  const id = await countTask(services, { activeFrom: D });
  await assert.rejects(records.setDailyQuantity(at(id, '2026-11-03'), 500), violation('BEFORE_ACTIVE'));
  await tasks.changeActiveFrom(id, '2026-11-01');
  await records.setDailyQuantity(at(id, '2026-11-03'), 500);
  assert.deepEqual(await saved(records, id, '2026-11-03'), { revision: 1, entry: { mode: 'DIRECT', quantity: 500 } });
});

test('deleting a record removes its details, and deleting again is harmless', async () => {
  const services = await openServices();
  const { db, records } = services;
  const { id, morning } = await subtaskTask(services);
  await records.replaceDailySubtasks(at(id, D), [{ key: morning, quantity: 200 }]);
  const version = await versionOf(records, id, D);
  await records.deleteDailyRecord(at(id, D, version));
  await records.deleteDailyRecord(at(id, D, version));
  assert.equal(await saved(records, id, D), null);
  assert.deepEqual(await detailRows(db), []);
});

test('sequential tasks are written only through the sequence preview', async () => {
  const services = await openServices();
  const { records, scriptures, tasks } = services;
  const lotus = await scriptures.createScripture({ title: '法华经', segmentUnit: '品', chapterTitles: defaultChapterTitles(8, '品') });
  const id = await tasks.createTask({
    definition: countDef({ kind: 'SEQUENTIAL', name: '法华经', unit: null, scriptureId: lotus }),
    activeFrom: '2026-11-01', goal: goal(2), newScripture: null,
  });
  await assert.rejects(records.setDailyQuantity(at(id, D), 2), violation('SEQUENTIAL_NEEDS_PREVIEW'));
  await assert.rejects(records.deleteDailyRecord(at(id, D)), violation('SEQUENTIAL_NEEDS_PREVIEW'));
});

test('subtask titles are kept as they were on the day of the record', async () => {
  const services = await openServices();
  const { db, records, tasks } = services;
  const { id, morning, evening } = await subtaskTask(services);
  await records.replaceDailySubtasks(at(id, '2026-11-03'), [{ key: morning, quantity: 200 }]);
  await tasks.changeGoal(id, goal(500, [{ key: morning, name: '晨课', target: 200 }, { key: evening, name: '晚课', target: 300 }]), 'TODAY');
  await records.replaceDailySubtasks(at(id, D), [{ key: morning, quantity: 150 }]);
  assert.deepEqual(
    await db.query('SELECT r.local_date, d.title_snapshot FROM daily_subtask_detail d JOIN daily_record r ON r.id = d.record_id ORDER BY r.local_date'),
    [{ local_date: '2026-11-03', title_snapshot: '早课' }, { local_date: D, title_snapshot: '晨课' }]);
});
```

- [ ] **Step 3: 运行，确认失败**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/daily-record-service.test.mjs`
Expected: FAIL（`DailyRecordService.ts` 不存在）。

- [ ] **Step 4: 行身份与版本**

Create `entry/src/main/ets/application/RowVersion.ts`:

```ts
/**
 * 读取时的行身份与版本。修改或删除已有记录时两者都要对上：删除后同一天重建的新行版本也从 1 开始，
 * 只比版本会把旧画面上的修改写到新行上。
 */
export interface RowVersion {
  id: string;
  revision: number;
}
```

- [ ] **Step 5: 导出任务读取函数**

In `entry/src/main/ets/application/TaskService.ts` replace

```ts
async function requireTask(sql: SqlExecutor, id: string): Promise<TaskRecord> {
```

with

```ts
export async function requireTask(sql: SqlExecutor, id: string): Promise<TaskRecord> {
```

and replace

```ts
function windowOf(task: TaskRecord): TaskWindow {
```

with

```ts
export function windowOf(task: TaskRecord): TaskWindow {
```

- [ ] **Step 6: 日记录仓储的写入**

In `entry/src/main/ets/application/DailyRecordRepository.ts` replace

```ts
/**
 * daily_record 与 daily_subtask_detail 的只读查询。写入归 DailyRecordService 与 SequenceService（计划 B3）。
 */
```

with

```ts
/**
 * daily_record 与 daily_subtask_detail 的读写。计数类记录（DIRECT/SUBTASK）只由 DailyRecordService 写；
 * 顺序记录由 SequenceService 写（计划 B3b）。
 */
```

Append to `entry/src/main/ets/application/DailyRecordRepository.ts`:

```ts

export interface StoredRecord {
  id: string;
  revision: number;
  entry: DailyEntry;
}

export async function findRecord(sql: SqlExecutor, taskId: string, date: LocalDate): Promise<StoredRecord | null> {
  const rows = await sql.query(
    'SELECT id, mode, actual_quantity, row_revision FROM daily_record WHERE task_id = ? AND local_date = ?', [taskId, date]);
  if (rows.length === 0) return null;
  const record: StoredRecord = {
    id: String(rows[0]['id']),
    revision: Number(rows[0]['row_revision']),
    entry: await entryOf(sql, rows[0]),
  };
  return record;
}

/** 子项明细：键、写入当日的子项名称快照、数量。 */
export interface SubtaskDetail {
  key: string;
  title: string;
  quantity: number;
}

// DIRECT 存当天总量；SUBTASK 不存父级总量，当天实际量只来自明细。
function countQuantity(entry: DailyEntry): number | null {
  return entry.mode === 'SUBTASK' ? null : entry.quantity;
}

export async function insertCountRecord(
  sql: SqlExecutor, id: string, taskId: string, date: LocalDate, entry: DailyEntry, nowMs: number
): Promise<void> {
  await sql.run(
    'INSERT INTO daily_record(id, task_id, local_date, mode, actual_quantity, created_at_ms, updated_at_ms) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [id, taskId, date, entry.mode, countQuantity(entry), nowMs, nowMs]);
}

/** 比对 row_revision 后改写并递增版本，返回受影响行数；0 表示读取后已被别处修改。 */
export async function updateCountRecord(
  sql: SqlExecutor, id: string, entry: DailyEntry, expectedRevision: number, nowMs: number
): Promise<number> {
  return sql.update(
    'UPDATE daily_record SET mode = ?, actual_quantity = ?, row_revision = row_revision + 1, updated_at_ms = ? ' +
    'WHERE id = ? AND row_revision = ?',
    [entry.mode, countQuantity(entry), nowMs, id, expectedRevision]);
}

export async function insertSubtaskDetails(sql: SqlExecutor, recordId: string, details: SubtaskDetail[]): Promise<void> {
  for (const detail of details) {
    await sql.run(
      'INSERT INTO daily_subtask_detail(record_id, subtask_key, title_snapshot, actual_quantity) VALUES (?, ?, ?, ?)',
      [recordId, detail.key, detail.title, detail.quantity]);
  }
}

export async function deleteSubtaskDetails(sql: SqlExecutor, recordId: string): Promise<void> {
  await sql.run('DELETE FROM daily_subtask_detail WHERE record_id = ?', [recordId]);
}

/** 比对 row_revision 后删除记录行（明细须先删），返回受影响行数。 */
export async function deleteRecordRow(sql: SqlExecutor, id: string, expectedRevision: number): Promise<number> {
  return sql.update('DELETE FROM daily_record WHERE id = ? AND row_revision = ?', [id, expectedRevision]);
}
```

- [ ] **Step 7: 日记录服务**

Create `entry/src/main/ets/application/DailyRecordService.ts`:

```ts
/**
 * 数量任务（含固定品）日记录的唯一写者：按 SET 语义写当天总量或分项、删除当天记录。
 * 顺序任务的记录会重新解释之后各天的推定段落，只能经 SequenceService 预览后写入（计划 B3b）。
 * 修改或删除已有记录须带回读取时的行身份与版本；内容与已存相同的重复提交、删除已不存在的记录都视为成功。
 */
import { checkRecordDate, normalizeEntry, RuleViolation, sameEntry, type DailyEntry } from '../domain/DailyRecord';
import { goalOn, type GoalVersion } from '../domain/Goals';
import type { LocalDate } from '../domain/LocalDate';
import type { Clock } from './Clock';
import {
  deleteRecordRow, deleteSubtaskDetails, findRecord, insertCountRecord, insertSubtaskDetails, updateCountRecord,
  type StoredRecord, type SubtaskDetail
} from './DailyRecordRepository';
import type { IdGenerator } from './Ids';
import type { RowVersion } from './RowVersion';
import type { SettingsService } from './SettingsService';
import type { SqlDatabase, SqlExecutor } from './SqlPort';
import { goalVersions, type TaskRecord } from './TaskRepository';
import { requireTask, windowOf } from './TaskService';

/** 要写的那一天；expected 为读取时的记录身份与版本，读取时当天还没有记录则为 null。 */
export interface RecordTarget {
  taskId: string;
  date: LocalDate;
  expected: RowVersion | null;
}

export interface SubtaskValue {
  key: string;
  quantity: number;
}

export interface DailyRecordView {
  version: RowVersion; // 修改或删除时原样带回
  entry: DailyEntry;
}

function staleRecord(): RuleViolation {
  return new RuleViolation('STALE_RECORD', 'The record was changed elsewhere; reload and check');
}

// 调用方读取的必须正是这一行；身份不同说明读取后原记录已删除、当天又建了新记录。
function readThisRow(expected: RowVersion | null, existing: StoredRecord): RowVersion {
  if (expected === null || expected.id !== existing.id) throw staleRecord();
  return expected;
}

async function requireCountTask(sql: SqlExecutor, taskId: string): Promise<TaskRecord> {
  const task = await requireTask(sql, taskId);
  if (task.definition.kind === 'SEQUENTIAL') {
    throw new RuleViolation('SEQUENTIAL_NEEDS_PREVIEW', 'Sequential records change later days and must go through the sequence preview');
  }
  return task;
}

// 分项明细连同当天目标里的名称一起写入，历史显示用这份快照。normalizeEntry 已确认每个键都在当天配置里。
function detailsOf(entry: DailyEntry, goal: GoalVersion | null): SubtaskDetail[] {
  if (entry.mode !== 'SUBTASK' || goal === null) return [];
  const names = new Map<string, string>();
  for (const subtask of goal.subtasks) names.set(subtask.key, subtask.name);
  return entry.values.map((value): SubtaskDetail => {
    const detail: SubtaskDetail = { key: value.key, title: names.get(value.key) as string, quantity: value.quantity };
    return detail;
  });
}

// 删除已有记录：先删明细，再比对版本删记录行；对不上时整笔回滚。
async function removeRecord(sql: SqlExecutor, existing: StoredRecord, expected: RowVersion | null): Promise<void> {
  const version = readThisRow(expected, existing);
  await deleteSubtaskDetails(sql, existing.id);
  if ((await deleteRecordRow(sql, existing.id, version.revision)) === 0) throw staleRecord();
}

export class DailyRecordService {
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

  /** 记录面板打开时读取当天内容与版本；当天没有记录时为 null。 */
  async getDailyRecord(taskId: string, date: LocalDate): Promise<DailyRecordView | null> {
    const record = await findRecord(this.db, taskId, date);
    if (record === null) return null;
    const view: DailyRecordView = { version: { id: record.id, revision: record.revision }, entry: record.entry };
    return view;
  }

  /** 写当天实际总量（SET 语义）；“按目标记录”也走这里。当天原为分项时，分项被替换。 */
  async setDailyQuantity(target: RecordTarget, quantity: number): Promise<void> {
    const entry: DailyEntry = { mode: 'DIRECT', quantity: quantity };
    await this.save(target, entry);
  }

  /** 整体替换当天分项；各项全为 0 等于当天没有记录，已有记录随之删除。 */
  async replaceDailySubtasks(target: RecordTarget, values: SubtaskValue[]): Promise<void> {
    const entry: DailyEntry = { mode: 'SUBTASK', values: values };
    await this.save(target, entry);
  }

  /** 删除当天记录；已不存在时视为成功。 */
  async deleteDailyRecord(target: RecordTarget): Promise<void> {
    await this.db.transaction(async (tx): Promise<void> => {
      await requireCountTask(tx, target.taskId);
      const existing = await findRecord(tx, target.taskId, target.date);
      if (existing !== null) await removeRecord(tx, existing, target.expected);
    });
  }

  private async save(target: RecordTarget, requested: DailyEntry): Promise<void> {
    const today = await this.settings.today();
    const nowMs = this.clock.epochMs();
    await this.db.transaction(async (tx): Promise<void> => {
      const task = await requireCountTask(tx, target.taskId);
      checkRecordDate(windowOf(task), target.date, today);
      const goal = goalOn(await goalVersions(tx, task.id), target.date);
      const entry = normalizeEntry(windowOf(task), goal, requested);
      const existing = await findRecord(tx, task.id, target.date);
      if (entry === null) {
        if (existing !== null) await removeRecord(tx, existing, target.expected);
        return;
      }
      if (existing === null) {
        if (target.expected !== null) throw staleRecord();
        const id = this.ids.next();
        await insertCountRecord(tx, id, task.id, target.date, entry, nowMs);
        await insertSubtaskDetails(tx, id, detailsOf(entry, goal));
        return;
      }
      if (sameEntry(existing.entry, entry)) return;
      const version = readThisRow(target.expected, existing);
      if ((await updateCountRecord(tx, existing.id, entry, version.revision, nowMs)) === 0) throw staleRecord();
      await deleteSubtaskDetails(tx, existing.id);
      await insertSubtaskDetails(tx, existing.id, detailsOf(entry, goal));
    });
  }
}
```

- [ ] **Step 8: 运行，确认通过**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/daily-record-service.test.mjs`
Expected: 14 项 PASS。

- [ ] **Step 9: 故意改坏两次，确认测试能抓到**

1. 临时删掉 `save` 末尾的 `await deleteSubtaskDetails(tx, existing.id);`，重跑上一步命令，确认 “subtasks and a direct total replace each other” FAIL；改回。
2. 临时把 `readThisRow` 中的 `expected === null || expected.id !== existing.id` 改为 `expected === null`（只比版本），重跑，确认 “an old screen cannot change a record that was deleted and created again” FAIL；改回并确认 14 项 PASS。

- [ ] **Step 10: 快速检查**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick`
Expected: `ℹ pass 131`、`ℹ fail 0`、`==> check.ps1 passed`

- [ ] **Step 11: Commit**

```bash
git add entry/src/main/ets/application/RowVersion.ts entry/src/main/ets/application/DailyRecordRepository.ts entry/src/main/ets/application/DailyRecordService.ts entry/src/main/ets/application/TaskService.ts tests/support/fixture.mjs tests/daily-record-service.test.mjs
git commit -m "新增数量日记录服务：SET 语义、分项与总量互斥替换、按行身份与版本的乐观并发"
```

---

### Task 3: 自由选品服务

**Files:**
- Create: `entry/src/main/ets/application/FreeChapterRepository.ts`、`entry/src/main/ets/application/FreeChapterService.ts`
- Modify: `tests/support/fixture.mjs`
- Test: `tests/free-chapter-service.test.mjs`

- [ ] **Step 1: 装配加入自由选品服务**

In `tests/support/fixture.mjs` replace

```js
import { DailyRecordService } from '../../entry/src/main/ets/application/DailyRecordService.ts';
```

with

```js
import { DailyRecordService } from '../../entry/src/main/ets/application/DailyRecordService.ts';
import { FreeChapterService } from '../../entry/src/main/ets/application/FreeChapterService.ts';
```

and replace

```js
    records: new DailyRecordService(db, ids, clock, settings),
```

with

```js
    records: new DailyRecordService(db, ids, clock, settings),
    freeDays: new FreeChapterService(db, ids, clock, settings),
```

- [ ] **Step 2: 写失败的测试**

Create `tests/free-chapter-service.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { FreeChapterService } from '../entry/src/main/ets/application/FreeChapterService.ts';
import { defaultChapterTitles } from '../entry/src/main/ets/domain/Scripture.ts';
import { failingAt, openServices } from './support/fixture.mjs';

const D = '2026-11-05';
const violation = code => error => error.code === code;
const stale = violation('STALE_RECORD');
const on = (scriptureId, date, expected = null) => ({ scriptureId, date, expected });
const tableCount = async (db, table) => (await db.query(`SELECT COUNT(*) AS n FROM ${table}`))[0].n;

async function scripture(services, count = 8, title = '法华经') {
  const id = await services.scriptures.createScripture({ title, segmentUnit: '品', chapterTitles: defaultChapterTitles(count, '品') });
  return { id, chapters: (await services.scriptures.getScripture(id)).scripture.chapters.map(chapter => chapter.id) };
}

// 当天汇总的版本号与明细；行身份由数据库生成，不在断言里比较。
async function saved(freeDays, scriptureId, date) {
  const view = await freeDays.getFreeChapterDay(scriptureId, date);
  return view === null ? null : { revision: view.version.revision, items: view.items };
}

const versionOf = async (freeDays, scriptureId, date) => (await freeDays.getFreeChapterDay(scriptureId, date)).version;

test('a free-chapter day keeps a count per chapter in chapter order', async () => {
  const services = await openServices();
  const { id, chapters } = await scripture(services);
  await services.freeDays.replaceFreeChapterDay(on(id, D), [
    { chapterId: chapters[4], repeatCount: 1 }, { chapterId: chapters[0], repeatCount: 1 }, { chapterId: chapters[2], repeatCount: 2 },
  ]);
  assert.deepEqual(await saved(services.freeDays, id, D), {
    revision: 1,
    items: [{ chapterId: chapters[0], repeatCount: 1 }, { chapterId: chapters[2], repeatCount: 2 }, { chapterId: chapters[4], repeatCount: 1 }],
  });
  assert.equal((await services.scriptures.getScripture(id)).locked, true);
});

test('saving again replaces the day, and clearing it deletes the day', async () => {
  const services = await openServices();
  const { db, freeDays } = services;
  const { id, chapters } = await scripture(services);
  await freeDays.replaceFreeChapterDay(on(id, D), [{ chapterId: chapters[0], repeatCount: 1 }]);
  await freeDays.replaceFreeChapterDay(on(id, D, await versionOf(freeDays, id, D)), [{ chapterId: chapters[1], repeatCount: 3 }]);
  assert.deepEqual(await saved(freeDays, id, D), { revision: 2, items: [{ chapterId: chapters[1], repeatCount: 3 }] });
  assert.equal(await tableCount(db, 'free_chapter_day'), 1);
  await freeDays.replaceFreeChapterDay(on(id, D, await versionOf(freeDays, id, D)), []);
  assert.equal(await saved(freeDays, id, D), null);
  assert.equal(await tableCount(db, 'free_chapter_day'), 0);
  assert.equal(await tableCount(db, 'free_chapter_item'), 0);
});

test('foreign or repeated chapters, zero counts and future dates are refused', async () => {
  const services = await openServices();
  const lotus = await scripture(services);
  const diamond = await scripture(services, 2, '金刚经');
  const save = (items, date = D) => services.freeDays.replaceFreeChapterDay(on(lotus.id, date), items);
  await assert.rejects(save([{ chapterId: diamond.chapters[0], repeatCount: 1 }]), violation('UNKNOWN_CHAPTER'));
  await assert.rejects(
    save([{ chapterId: lotus.chapters[0], repeatCount: 1 }, { chapterId: lotus.chapters[0], repeatCount: 2 }]), violation('DUPLICATE_CHAPTER'));
  await assert.rejects(save([{ chapterId: lotus.chapters[0], repeatCount: 0 }]), violation('INVALID_QUANTITY'));
  await assert.rejects(save([{ chapterId: lotus.chapters[0], repeatCount: 1 }], '2026-11-06'), violation('FUTURE_DATE'));
  assert.equal(await tableCount(services.db, 'free_chapter_day'), 0);
});

test('the same content is accepted again; an outdated read is refused', async () => {
  const services = await openServices();
  const { freeDays } = services;
  const { id, chapters } = await scripture(services);
  const items = [{ chapterId: chapters[0], repeatCount: 1 }];
  await freeDays.replaceFreeChapterDay(on(id, D), items);
  await freeDays.replaceFreeChapterDay(on(id, D), items);
  const first = await versionOf(freeDays, id, D);
  await freeDays.replaceFreeChapterDay(on(id, D, first), [{ chapterId: chapters[0], repeatCount: 2 }]);
  await assert.rejects(freeDays.replaceFreeChapterDay(on(id, D, first), [{ chapterId: chapters[0], repeatCount: 5 }]), stale);
  await assert.rejects(freeDays.deleteFreeChapterDay(on(id, D, first)), stale);
  assert.deepEqual(await saved(freeDays, id, D), { revision: 2, items: [{ chapterId: chapters[0], repeatCount: 2 }] });
});

test('an old screen cannot change a free-chapter day that was deleted and created again', async () => {
  const services = await openServices();
  const { freeDays } = services;
  const { id, chapters } = await scripture(services);
  await freeDays.replaceFreeChapterDay(on(id, D), [{ chapterId: chapters[0], repeatCount: 1 }]);
  const old = await versionOf(freeDays, id, D);
  await freeDays.deleteFreeChapterDay(on(id, D, old));
  await freeDays.replaceFreeChapterDay(on(id, D), [{ chapterId: chapters[3], repeatCount: 4 }]);
  assert.equal((await versionOf(freeDays, id, D)).revision, old.revision);
  await assert.rejects(freeDays.replaceFreeChapterDay(on(id, D, old), [{ chapterId: chapters[1], repeatCount: 1 }]), stale);
  await assert.rejects(freeDays.replaceFreeChapterDay(on(id, D, old), []), stale);
  await assert.rejects(freeDays.deleteFreeChapterDay(on(id, D, old)), stale);
  assert.deepEqual(await saved(freeDays, id, D), { revision: 1, items: [{ chapterId: chapters[3], repeatCount: 4 }] });
});

test('saving over a free-chapter day deleted elsewhere is refused', async () => {
  const services = await openServices();
  const { freeDays } = services;
  const { id, chapters } = await scripture(services);
  await freeDays.replaceFreeChapterDay(on(id, D), [{ chapterId: chapters[0], repeatCount: 1 }]);
  const old = await versionOf(freeDays, id, D);
  await freeDays.deleteFreeChapterDay(on(id, D, old));
  await assert.rejects(freeDays.replaceFreeChapterDay(on(id, D, old), [{ chapterId: chapters[0], repeatCount: 2 }]), stale);
  assert.equal(await saved(freeDays, id, D), null);
});

test('a stale clear or delete keeps the chapter counts', async () => {
  const services = await openServices();
  const { freeDays } = services;
  const { id, chapters } = await scripture(services);
  await freeDays.replaceFreeChapterDay(on(id, D), [{ chapterId: chapters[0], repeatCount: 1 }, { chapterId: chapters[2], repeatCount: 2 }]);
  const first = await versionOf(freeDays, id, D);
  await freeDays.replaceFreeChapterDay(on(id, D, first), [{ chapterId: chapters[0], repeatCount: 1 }, { chapterId: chapters[2], repeatCount: 3 }]);
  await assert.rejects(freeDays.replaceFreeChapterDay(on(id, D, first), []), stale);
  await assert.rejects(freeDays.deleteFreeChapterDay(on(id, D, first)), stale);
  assert.deepEqual(await saved(freeDays, id, D), {
    revision: 2, items: [{ chapterId: chapters[0], repeatCount: 1 }, { chapterId: chapters[2], repeatCount: 3 }],
  });
});

test('a failure while writing chapter counts rolls back the whole save', async () => {
  const services = await openServices();
  const { db, ids, clock, settings, freeDays } = services;
  const { id, chapters } = await scripture(services);
  const original = [{ chapterId: chapters[0], repeatCount: 1 }, { chapterId: chapters[2], repeatCount: 2 }];
  await freeDays.replaceFreeChapterDay(on(id, D), original);
  const version = await versionOf(freeDays, id, D);
  const broken = new FreeChapterService(failingAt(db, 'INSERT INTO free_chapter_item', 2), ids, clock, settings);
  await assert.rejects(
    broken.replaceFreeChapterDay(on(id, D, version), [{ chapterId: chapters[1], repeatCount: 1 }, { chapterId: chapters[3], repeatCount: 1 }]),
    /INJECTED/);
  assert.deepEqual(await saved(freeDays, id, D), { revision: 1, items: original });
});

test('deleting a free-chapter day is harmless when it is already gone', async () => {
  const services = await openServices();
  const { db, freeDays } = services;
  const { id, chapters } = await scripture(services);
  await freeDays.replaceFreeChapterDay(on(id, D), [{ chapterId: chapters[0], repeatCount: 1 }]);
  const version = await versionOf(freeDays, id, D);
  await freeDays.deleteFreeChapterDay(on(id, D, version));
  await freeDays.deleteFreeChapterDay(on(id, D, version));
  assert.equal(await saved(freeDays, id, D), null);
  assert.equal(await tableCount(db, 'free_chapter_item'), 0);
});
```

- [ ] **Step 3: 运行，确认失败**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/free-chapter-service.test.mjs`
Expected: FAIL（`FreeChapterService.ts` 不存在）。

- [ ] **Step 4: 自由选品仓储**

Create `entry/src/main/ets/application/FreeChapterRepository.ts`:

```ts
/**
 * free_chapter_day 与 free_chapter_item 的读写。写函数只由 FreeChapterService 调用。
 */
import type { LocalDate } from '../domain/LocalDate';
import type { SqlExecutor, SqlRow } from './SqlPort';

export interface StoredFreeItem {
  chapterId: string;
  ordinal: number;
  repeatCount: number;
}

export interface StoredFreeDay {
  id: string;
  revision: number;
  items: StoredFreeItem[]; // 按段序
}

export async function findFreeDay(sql: SqlExecutor, scriptureId: string, date: LocalDate): Promise<StoredFreeDay | null> {
  const rows = await sql.query(
    'SELECT id, row_revision FROM free_chapter_day WHERE scripture_id = ? AND local_date = ?', [scriptureId, date]);
  if (rows.length === 0) return null;
  const id = String(rows[0]['id']);
  const items = await sql.query(
    'SELECT i.chapter_id, c.ordinal, i.repeat_count FROM free_chapter_item i JOIN scripture_chapter c ON c.id = i.chapter_id ' +
    'WHERE i.free_day_id = ? ORDER BY c.ordinal',
    [id]);
  const day: StoredFreeDay = {
    id: id,
    revision: Number(rows[0]['row_revision']),
    items: items.map((row: SqlRow): StoredFreeItem => {
      const item: StoredFreeItem = {
        chapterId: String(row['chapter_id']),
        ordinal: Number(row['ordinal']),
        repeatCount: Number(row['repeat_count']),
      };
      return item;
    }),
  };
  return day;
}

export async function insertFreeDay(sql: SqlExecutor, id: string, scriptureId: string, date: LocalDate, nowMs: number): Promise<void> {
  await sql.run(
    'INSERT INTO free_chapter_day(id, scripture_id, local_date, created_at_ms, updated_at_ms) VALUES (?, ?, ?, ?, ?)',
    [id, scriptureId, date, nowMs, nowMs]);
}

/** 比对 row_revision 后递增版本，返回受影响行数；0 表示读取后已被别处修改。 */
export async function touchFreeDay(sql: SqlExecutor, id: string, expectedRevision: number, nowMs: number): Promise<number> {
  return sql.update(
    'UPDATE free_chapter_day SET row_revision = row_revision + 1, updated_at_ms = ? WHERE id = ? AND row_revision = ?',
    [nowMs, id, expectedRevision]);
}

export async function insertFreeItems(sql: SqlExecutor, dayId: string, scriptureId: string, items: StoredFreeItem[]): Promise<void> {
  for (const item of items) {
    await sql.run(
      'INSERT INTO free_chapter_item(free_day_id, scripture_id, chapter_id, repeat_count) VALUES (?, ?, ?, ?)',
      [dayId, scriptureId, item.chapterId, item.repeatCount]);
  }
}

export async function deleteFreeItems(sql: SqlExecutor, dayId: string): Promise<void> {
  await sql.run('DELETE FROM free_chapter_item WHERE free_day_id = ?', [dayId]);
}

/** 比对 row_revision 后删除当天汇总（明细须先删），返回受影响行数。 */
export async function deleteFreeDayRow(sql: SqlExecutor, id: string, expectedRevision: number): Promise<number> {
  return sql.update('DELETE FROM free_chapter_day WHERE id = ? AND row_revision = ?', [id, expectedRevision]);
}
```

- [ ] **Step 5: 自由选品服务**

Create `entry/src/main/ets/application/FreeChapterService.ts`:

```ts
/**
 * 自由选品的唯一写者：同一经同一天只有一份汇总，整体替换；明细清空即删除当天汇总。
 * 只写自由选品表、不碰顺序记录，因而永不改变顺序通读进度（ADR-004、ADR-005）。
 * 修改或删除已有汇总须带回读取时的行身份与版本；内容与已存相同的重复提交、删除已不存在的汇总都视为成功。
 */
import { checkNotFutureDate, normalizeFreeDay, RuleViolation, sameFreeItems, type FreeItem } from '../domain/DailyRecord';
import type { LocalDate } from '../domain/LocalDate';
import type { Clock } from './Clock';
import {
  deleteFreeDayRow, deleteFreeItems, findFreeDay, insertFreeDay, insertFreeItems, touchFreeDay,
  type StoredFreeDay, type StoredFreeItem
} from './FreeChapterRepository';
import type { IdGenerator } from './Ids';
import type { RowVersion } from './RowVersion';
import type { ChapterRecord } from './ScriptureRepository';
import { requireScripture } from './ScriptureService';
import type { SettingsService } from './SettingsService';
import type { SqlDatabase, SqlExecutor } from './SqlPort';

/** 要写的那一经那一天；expected 为读取时的汇总身份与版本，读取时还没有记录则为 null。 */
export interface FreeDayTarget {
  scriptureId: string;
  date: LocalDate;
  expected: RowVersion | null;
}

export interface FreeItemInput {
  chapterId: string;
  repeatCount: number;
}

export interface FreeDayView {
  version: RowVersion;    // 修改或删除时原样带回
  items: FreeItemInput[]; // 按段序
}

function staleFreeDay(): RuleViolation {
  return new RuleViolation('STALE_RECORD', 'The free-chapter record was changed elsewhere; reload and check');
}

// 调用方读取的必须正是这一行；身份不同说明读取后原汇总已删除、当天又建了新汇总。
function readThisRow(expected: RowVersion | null, existing: StoredFreeDay): RowVersion {
  if (expected === null || expected.id !== existing.id) throw staleFreeDay();
  return expected;
}

function asFreeItems(items: StoredFreeItem[]): FreeItem[] {
  return items.map((item): FreeItem => {
    const free: FreeItem = { chapterOrdinal: item.ordinal, repeatCount: item.repeatCount };
    return free;
  });
}

// 删除已有汇总：先删明细，再比对版本删汇总；对不上时整笔回滚。
async function removeFreeDay(sql: SqlExecutor, existing: StoredFreeDay, expected: RowVersion | null): Promise<void> {
  const version = readThisRow(expected, existing);
  await deleteFreeItems(sql, existing.id);
  if ((await deleteFreeDayRow(sql, existing.id, version.revision)) === 0) throw staleFreeDay();
}

export class FreeChapterService {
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

  /** 同经同日再打开时预填已有内容；没有记录时为 null。 */
  async getFreeChapterDay(scriptureId: string, date: LocalDate): Promise<FreeDayView | null> {
    const day = await findFreeDay(this.db, scriptureId, date);
    if (day === null) return null;
    const view: FreeDayView = {
      version: { id: day.id, revision: day.revision },
      items: day.items.map((item): FreeItemInput => {
        const input: FreeItemInput = { chapterId: item.chapterId, repeatCount: item.repeatCount };
        return input;
      }),
    };
    return view;
  }

  /** 整体替换某经某天的自由选品；items 为空即删除当天汇总。 */
  async replaceFreeChapterDay(target: FreeDayTarget, items: FreeItemInput[]): Promise<void> {
    checkNotFutureDate(target.date, await this.settings.today());
    const nowMs = this.clock.epochMs();
    await this.db.transaction(async (tx): Promise<void> => {
      const scripture = await requireScripture(tx, target.scriptureId);
      const chapters = new Map<string, ChapterRecord>();
      for (const chapter of scripture.chapters) chapters.set(chapter.id, chapter);
      const requested = items.map((item): FreeItem => {
        const chapter = chapters.get(item.chapterId);
        if (chapter === undefined) {
          throw new RuleViolation('UNKNOWN_CHAPTER', `Chapter ${item.chapterId} does not belong to this scripture`);
        }
        const free: FreeItem = { chapterOrdinal: chapter.ordinal, repeatCount: item.repeatCount };
        return free;
      });
      const normalized = normalizeFreeDay(scripture.chapters.length, requested);
      const existing = await findFreeDay(tx, target.scriptureId, target.date);
      if (normalized === null) {
        if (existing !== null) await removeFreeDay(tx, existing, target.expected);
        return;
      }
      // 经典的段按序号 1～N 排列，序号减一即下标。
      const stored = normalized.map((item): StoredFreeItem => {
        const record: StoredFreeItem = {
          chapterId: scripture.chapters[item.chapterOrdinal - 1].id,
          ordinal: item.chapterOrdinal,
          repeatCount: item.repeatCount,
        };
        return record;
      });
      if (existing === null) {
        if (target.expected !== null) throw staleFreeDay();
        const id = this.ids.next();
        await insertFreeDay(tx, id, target.scriptureId, target.date, nowMs);
        await insertFreeItems(tx, id, target.scriptureId, stored);
        return;
      }
      if (sameFreeItems(asFreeItems(existing.items), normalized)) return;
      const version = readThisRow(target.expected, existing);
      if ((await touchFreeDay(tx, existing.id, version.revision, nowMs)) === 0) throw staleFreeDay();
      await deleteFreeItems(tx, existing.id);
      await insertFreeItems(tx, existing.id, target.scriptureId, stored);
    });
  }

  /** 删除某经某天的自由选品；已不存在时视为成功。 */
  async deleteFreeChapterDay(target: FreeDayTarget): Promise<void> {
    await this.db.transaction(async (tx): Promise<void> => {
      const existing = await findFreeDay(tx, target.scriptureId, target.date);
      if (existing !== null) await removeFreeDay(tx, existing, target.expected);
    });
  }
}
```

- [ ] **Step 6: 运行，确认通过**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/free-chapter-service.test.mjs`
Expected: 9 项 PASS。

- [ ] **Step 7: 故意改坏两次，确认测试能抓到**

1. 临时把 `touchFreeDay(tx, existing.id, version.revision, nowMs)` 改为 `touchFreeDay(tx, existing.id, existing.revision, nowMs)`（不再比对读取时的版本），重跑上一步命令，确认 “the same content is accepted again; an outdated read is refused” FAIL；改回。
2. 临时把 `readThisRow` 中的 `expected === null || expected.id !== existing.id` 改为 `expected === null`，重跑，确认 “an old screen cannot change a free-chapter day that was deleted and created again” FAIL；改回并确认 9 项 PASS。

- [ ] **Step 8: 快速检查**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick`
Expected: `ℹ pass 140`、`ℹ fail 0`、`==> check.ps1 passed`

- [ ] **Step 9: Commit**

```bash
git add entry/src/main/ets/application/FreeChapterRepository.ts entry/src/main/ets/application/FreeChapterService.ts tests/support/fixture.mjs tests/free-chapter-service.test.mjs
git commit -m "新增自由选品服务：同经同日整体替换、清空即删除、按行身份与版本的乐观并发"
```

---

### Task 4: 测试造数改走服务

B2 的测试在服务未实现时直接写表造数；现在改为经与用户相同的服务入口写入，并删除造数函数。

**Files:**
- Modify: `tests/task-service.test.mjs`、`tests/scripture-service.test.mjs`、`tests/support/fixture.mjs`

- [ ] **Step 1: 任务服务测试**

In `tests/task-service.test.mjs`:

1. Replace `import { insertRecordRow, openServices } from './support/fixture.mjs';` with `import { openServices } from './support/fixture.mjs';`
2. Replace every occurrence of `const { db, tasks } = await openServices();` with `const { db, records, tasks } = await openServices();`
3. Replace every occurrence of `const { db, clock, settings, tasks } = await openServices();` with `const { db, clock, records, settings, tasks } = await openServices();`
4. Replace the record-creating lines one by one:

| Replace | With |
|---|---|
| `await insertRecordRow(db, id, '2026-11-05', { subtasks: [{ key: morning.key, name: '早课', quantity: 200 }] });` | `await records.replaceDailySubtasks({ taskId: id, date: '2026-11-05', expected: null }, [{ key: morning.key, quantity: 200 }]);` |
| `await insertRecordRow(db, id, '2026-11-06', { subtasks: [{ key: morning.key, name: '早课', quantity: 200 }] });` | `await records.replaceDailySubtasks({ taskId: id, date: '2026-11-06', expected: null }, [{ key: morning.key, quantity: 200 }]);` |
| `await insertRecordRow(db, id, '2026-11-02');` | `await records.setDailyQuantity({ taskId: id, date: '2026-11-02', expected: null }, 1);` |
| `await insertRecordRow(db, id, '2026-11-04');` | `await records.setDailyQuantity({ taskId: id, date: '2026-11-04', expected: null }, 1);` |
| `await insertRecordRow(db, used, '2026-11-05');` | `await records.setDailyQuantity({ taskId: used, date: '2026-11-05', expected: null }, 1);` |
| `await insertRecordRow(db, id, '2026-11-06');` | `await records.setDailyQuantity({ taskId: id, date: '2026-11-06', expected: null }, 1);` |

- [ ] **Step 2: 经典服务测试**

In `tests/scripture-service.test.mjs`:

1. Replace

```js
// 自由选品服务在计划 B3 实现；在那之前用 SQL 造一条引用。
const referenceByFreeDay = (db, scriptureId) => db.run(
  "INSERT INTO free_chapter_day(id, scripture_id, local_date, created_at_ms, updated_at_ms) VALUES ('F1', ?, '2026-11-05', 1, 1)",
  [scriptureId]);
```

with

```js
// 经自由选品服务记一品，作为对经典的引用。
async function referenceByFreeDay(freeDays, scriptures, scriptureId) {
  const chapterId = (await scriptures.getScripture(scriptureId)).scripture.chapters[0].id;
  await freeDays.replaceFreeChapterDay({ scriptureId, date: '2026-11-05', expected: null }, [{ chapterId, repeatCount: 1 }]);
}
```

2. Replace every occurrence of `const { db, scriptures } = await openServices();` with `const { db, freeDays, scriptures } = await openServices();`
3. Replace `const { clock, db, scriptures } = await openServices();` with `const { clock, db, freeDays, scriptures } = await openServices();`
4. Replace every occurrence of `referenceByFreeDay(db, ` with `referenceByFreeDay(freeDays, scriptures, `

- [ ] **Step 3: 删除造数函数**

In `tests/support/fixture.mjs` delete the whole block from `// 日记录服务在计划 B3 实现；在那之前测试用 SQL 直接写入日记录，B3 起改走服务。` through the end of the `insertRecordRow` function.

- [ ] **Step 4: 运行，确认仍全部通过**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/task-service.test.mjs tests/scripture-service.test.mjs`
Expected: 28 项 PASS（task-service 22、scripture-service 6）。

Run: `git grep -n "insertRecordRow\|INSERT INTO free_chapter_day\|INSERT INTO daily_record" -- tests/task-service.test.mjs tests/scripture-service.test.mjs tests/support/fixture.mjs`
Expected: 无输出。

- [ ] **Step 5: 快速检查**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick`
Expected: `ℹ pass 140`、`ℹ fail 0`、`==> check.ps1 passed`

- [ ] **Step 6: Commit**

```bash
git add tests/task-service.test.mjs tests/scripture-service.test.mjs tests/support/fixture.mjs
git commit -m "服务测试改经日记录与自由选品服务造数，删除直接写表的造数函数"
```

---

### Task 5: 设备冒烟测试

**Files:**
- Modify: `entry/src/ohosTest/ets/test/Services.test.ets`、`scripts/device-test.ps1`

- [ ] **Step 1: 设备用例（新增 2 个，共 14 个）**

In `entry/src/ohosTest/ets/test/Services.test.ets` replace

```ts
import type { NewTask, TaskView } from '../../../main/ets/application/TaskService';
```

with

```ts
import type { NewTask, SubtaskInput, TaskView } from '../../../main/ets/application/TaskService';
import { DailyRecordService } from '../../../main/ets/application/DailyRecordService';
import type { RecordTarget, SubtaskValue } from '../../../main/ets/application/DailyRecordService';
import { FreeChapterService } from '../../../main/ets/application/FreeChapterService';
import type { FreeDayTarget, FreeItemInput } from '../../../main/ets/application/FreeChapterService';
import type { RowVersion } from '../../../main/ets/application/RowVersion';
```

Before `export default function servicesTests` add:

```ts
function recordTarget(taskId: string, expected: RowVersion | null): RecordTarget {
  const target: RecordTarget = { taskId: taskId, date: '2026-11-05', expected: expected };
  return target;
}

function freeTarget(scriptureId: string, expected: RowVersion | null): FreeDayTarget {
  const target: FreeDayTarget = { scriptureId: scriptureId, date: '2026-11-05', expected: expected };
  return target;
}

// 把查询结果的各行压成一行文本，便于一次断言整表内容。
async function rowsText(db: RdbDatabase, sql: string): Promise<string> {
  const rows = await db.query(sql);
  return rows.map((row): string => Object.keys(row).map((key: string): string => String(row[key])).join('/')).join(';');
}

```

After

```ts
      expect(await violationCode((): Promise<TaskView> => tasks.getTask(id))).assertEqual('TASK_NOT_FOUND');
    });
```

add

```ts

    it('dailyRecordReplacesModesAndRefusesStaleVersions', 0, async (): Promise<void> => {
      const opened = await open();
      const ids = new UuidGenerator();
      const settings = new SettingsService(opened, clock);
      const tasks = new TaskService(opened, ids, clock, settings);
      const records = new DailyRecordService(opened, ids, clock, settings);
      const plan: SubtaskInput[] = [{ key: null, name: '早课', target: 200 }, { key: null, name: '晚课', target: 300 }];
      const create: NewTask = {
        definition: definition('COUNT', 0),
        activeFrom: '2026-11-01',
        goal: { dailyTarget: 500, subtasks: plan },
        newScripture: null,
      };
      const id = await tasks.createTask(create);
      const keys = (await tasks.getTask(id)).goals[0].subtasks;
      const recordSql = 'SELECT mode, actual_quantity, row_revision FROM daily_record';
      const detailSql = 'SELECT title_snapshot, actual_quantity FROM daily_subtask_detail ORDER BY actual_quantity';

      await records.setDailyQuantity(recordTarget(id, null), 450);
      await records.setDailyQuantity(recordTarget(id, null), 450);
      expect(await rowsText(opened, recordSql)).assertEqual('DIRECT/450/1');

      const first = await records.getDailyRecord(id, '2026-11-05');
      const firstVersion: RowVersion | null = first === null ? null : first.version;
      const split: SubtaskValue[] = [{ key: keys[0].key, quantity: 200 }, { key: keys[1].key, quantity: 120 }];
      await records.replaceDailySubtasks(recordTarget(id, firstVersion), split);
      expect(await rowsText(opened, recordSql)).assertEqual('SUBTASK/null/2');
      expect(await rowsText(opened, detailSql)).assertEqual('晚课/120;早课/200');

      const stale = await violationCode((): Promise<void> => records.setDailyQuantity(recordTarget(id, firstVersion), 600));
      expect(stale).assertEqual('STALE_RECORD');

      const second = await records.getDailyRecord(id, '2026-11-05');
      await records.setDailyQuantity(recordTarget(id, second === null ? null : second.version), 450);
      expect(await rowsText(opened, recordSql)).assertEqual('DIRECT/450/3');
      expect(await rowsText(opened, detailSql)).assertEqual('');

      const third = await records.getDailyRecord(id, '2026-11-05');
      await records.deleteDailyRecord(recordTarget(id, third === null ? null : third.version));
      expect(await rowsText(opened, recordSql)).assertEqual('');
    });

    it('freeChapterDayIsReplacedAndRefusesStaleVersions', 0, async (): Promise<void> => {
      const opened = await open();
      const ids = new UuidGenerator();
      const settings = new SettingsService(opened, clock);
      const scriptures = new ScriptureService(opened, ids, clock);
      const freeDays = new FreeChapterService(opened, ids, clock, settings);
      const scriptureId = await scriptures.createScripture(scriptureSpec(8));
      const itemSql = 'SELECT c.ordinal, i.repeat_count FROM free_chapter_item i JOIN scripture_chapter c ON c.id = i.chapter_id ORDER BY c.ordinal';
      const chapters = (await scriptures.getScripture(scriptureId)).scripture.chapters;

      const first: FreeItemInput[] = [{ chapterId: chapters[2].id, repeatCount: 2 }, { chapterId: chapters[0].id, repeatCount: 1 }];
      await freeDays.replaceFreeChapterDay(freeTarget(scriptureId, null), first);
      expect(await rowsText(opened, itemSql)).assertEqual('1/1;3/2');

      const view = await freeDays.getFreeChapterDay(scriptureId, '2026-11-05');
      const firstVersion: RowVersion | null = view === null ? null : view.version;
      const second: FreeItemInput[] = [{ chapterId: chapters[1].id, repeatCount: 3 }];
      await freeDays.replaceFreeChapterDay(freeTarget(scriptureId, firstVersion), second);
      expect(await rowsText(opened, itemSql)).assertEqual('2/3');

      const conflicting: FreeItemInput[] = [{ chapterId: chapters[1].id, repeatCount: 4 }];
      const stale = await violationCode((): Promise<void> => freeDays.replaceFreeChapterDay(freeTarget(scriptureId, firstVersion), conflicting));
      expect(stale).assertEqual('STALE_RECORD');
      expect(await rowsText(opened, itemSql)).assertEqual('2/3');

      const latest = await freeDays.getFreeChapterDay(scriptureId, '2026-11-05');
      const cleared: FreeItemInput[] = [];
      await freeDays.replaceFreeChapterDay(freeTarget(scriptureId, latest === null ? null : latest.version), cleared);
      expect(await rowsText(opened, itemSql)).assertEqual('');
      expect(await rowsText(opened, 'SELECT id FROM free_chapter_day')).assertEqual('');
    });
```

In `scripts/device-test.ps1` replace `[int]$Expected = 12,` with `[int]$Expected = 14,`.

- [ ] **Step 2: 完整检查（编译两个目标）**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`
Expected: 两次 `BUILD SUCCESSFUL`、`ℹ pass 140`、`ℹ fail 0`、`==> check.ps1 passed`。若编译报错，按报错修正，重跑电脑端测试确认行为不变。

- [ ] **Step 3: 签名并在测试机上运行**

```powershell
& 'D:\Apps\DevEco Studio\sdk\default\openharmony\toolchains\hdc.exe' list targets
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/hvigor.ps1 -Task 'default@SignHap' -NoIncremental
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/hvigor.ps1 -Task 'ohosTest@SignHap' -Target ohosTest -NoIncremental
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/device-test.ps1 -Target <设备标识>
```

Expected: `OHOS_REPORT_RESULT: stream=Tests run: 14, Failure: 0, Error: 0, Pass: 14, Ignore: 0` 与 `==> device tests passed`。

任一用例失败时不放宽断言：记录用例名与报错原文，判断是平台差异还是实现错误（必要时加临时诊断用例读出实际值，诊断后撤掉），修正后重跑电脑端与设备测试。

- [ ] **Step 4: Commit**

```bash
git add entry/src/ohosTest/ets/test/Services.test.ets scripts/device-test.ps1
git commit -m "新增日记录与自由选品服务在 ArkData 上的冒烟测试"
```

---

### Task 6: 文档同步

按 Task 5 的实际结果写；设备未全部通过时，验收表如实写明卡在哪一项。

**Files:**
- Modify: `docs/technical-design.md`、`docs/quality.md`、`docs/work.md`

- [ ] **Step 1: 技术设计**

1. “## 当前代码形态”表中 `entry/src/main/ets/application/` 一行里 `用例服务 \`SettingsService\`、\`ScriptureService\`、\`TaskService\` 及其仓储` 改为 `用例服务 \`SettingsService\`、\`ScriptureService\`、\`TaskService\`、\`DailyRecordService\`、\`FreeChapterService\` 及其仓储`。
2. “## 事务与幂等”中 `- 修改旧记录比对 \`row_revision\`，冲突时提示“记录已被其他操作更新，请刷新核对”，不显示保存成功。` 替换为 `- 修改或删除已有日记录、自由选品须带回读取时的行身份与版本（\`RowVersion\`：行 id 与 \`row_revision\`），两者都对上才写，否则返回 \`STALE_RECORD\`，提示“记录已被其他操作更新，请刷新核对”，不显示保存成功。只比版本不够：删除后同一天重建的新行版本也从 1 开始。内容与已存相同的重复保存、删除已不存在的记录直接视为成功（\`sameEntry\`、\`sameFreeItems\`），所以重复点击不会报冲突。`
3. “## 模块地图”：`| 日记录与自由选品校验 | \`domain/DailyRecord.ts\` \`checkRecordDate\`、\`normalizeEntry\`、\`dayActual\`、\`normalizeFreeDay\` | 已实现 |` 改为 `| 日记录与自由选品校验 | \`domain/DailyRecord.ts\` \`checkNotFutureDate\`、\`checkRecordDate\`、\`normalizeEntry\`、\`dayActual\`、\`normalizeFreeDay\`、\`sameEntry\`、\`sameFreeItems\` | 已实现 |`；`| 日记录、顺序、自由选品与统计服务、页面、备份 | — | 未实现 |` 替换为：

```markdown
| 数量日记录 | `application/DailyRecordService.ts` `setDailyQuantity`、`replaceDailySubtasks`、`deleteDailyRecord`、`getDailyRecord` | 已实现 |
| 自由选品 | `application/FreeChapterService.ts` `replaceFreeChapterDay`、`deleteFreeChapterDay`、`getFreeChapterDay` | 已实现 |
| 顺序记录、今日与历史查询、统计服务、页面、备份 | — | 未实现 |
```

4. “## 关键不变量”：I03 的守护加 `` `tests/daily-record-service.test.mjs` ``；I04 的守护 `` `tests/daily-rules.test.mjs`（求和）；互斥替换：无 `` 改为 `` `tests/daily-rules.test.mjs`（求和）；互斥替换：`tests/daily-record-service.test.mjs` ``；I16 的守护加 `` `tests/free-chapter-service.test.mjs` ``。

- [ ] **Step 2: 质量与验收**

1. “## 测试复用生产代码”正文中 `；B3 之前，服务测试用 \`tests/support/fixture.mjs\` 的 \`insertRecordRow\` 直接写日记录造数。` 改为 `。服务测试一律经服务写入记录，不直接写表造数；写入中途失败的回滚用 \`tests/support/fixture.mjs\` 的 \`failingAt\` 注入故障验证。`；同一段中 `在 ArkData 上跑设置、经典与任务的主要写路径` 改为 `在 ArkData 上跑设置、经典、任务、数量日记录与自由选品的主要写路径`。
2. 验收表：
   - AC-02：层级改 `L1/L2`，守护改 `` `daily-record-service`、设备 `Services.test.ets` ``
   - AC-04：层级改 `L1/L2`，守护改 `` 替换：`daily-record-service`、设备 `Services.test.ets`；切换前提示：待实现（界面） ``
   - AC-05：守护改 `` `daily-rules` COUNT-005、`daily-record-service` ``
   - AC-12：守护改 `` 计数：`daily-rules` FREE-001；服务：`free-chapter-service`、设备 `Services.test.ets` ``
   - AC-21：守护改 `` 规则：`daily-rules`；服务：`task-service`（提前开始日期、拒绝删除有记录的任务）、`daily-record-service`（提前开始日期后补记旧日）；设备：`Services.test.ets` 只覆盖提前开始日期与删除无记录任务；界面：待实现 ``
   - AC-23：守护改 `` 唯一约束：`schema`；重复保存视为成功：`daily-record-service`、`free-chapter-service`、设备 `Services.test.ets`；界面：待实现 ``

- [ ] **Step 3: 工作清单**

1. “## 现状”中 `设置、经典与任务服务已实现并在电脑与设备上测试；界面与交互设计已定稿，尚无日记录服务与页面。` 改为 `设置、经典、任务、数量日记录与自由选品服务已实现并在电脑与设备上测试；界面与交互设计已定稿，尚无顺序记录服务、查询与页面。`
2. “## 下一步”第1项替换为：

```markdown
1. **计划 B3b：顺序记录**（`SequenceService.previewEdit` / `confirmEdit`，含补记、删除与顺序基线修改），随后 B3c 今日、历史与统计查询，再 B4 备份与恢复，并补齐下列守护缺口。删除带子记录的数据时由服务先删子记录（结构不用级联，见 ADR-022）。B4 恢复时须保持经典的列表顺序：经典按插入先后（`rowid`）排列，而备份数组按主键排序，恢复的写入顺序需另行保证。
```

3. “## 不变量守护缺口”：删除 `- I04 直接与分项互斥替换（AC-04）` 与 `- SET 语义（AC-02）` 两行。

- [ ] **Step 4: 检查**

Run: `node --no-warnings --test tests/docs-maintenance.test.mjs`
Expected: `ℹ fail 0`

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`
Expected: 两次 `BUILD SUCCESSFUL`、`ℹ pass 140`、`ℹ fail 0`、`==> check.ps1 passed`

- [ ] **Step 5: Commit**

```bash
git add docs/technical-design.md docs/quality.md docs/work.md
git commit -m "文档同步计划 B3a：数量日记录与自由选品服务"
```
