# 删除已归档日课与只剩自由选品引用的经典 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 已归档的日课可以连同全部记录一起删除；没有日课引用、只剩自由选品记录的经典可以连同这部经的自由选品记录一起删除。

**Architecture:** 规则在 `domain/TaskRules.canDeleteTask`，一处定义，服务与编辑页都调用它。删除仍走原来的两个规范入口 `TaskService.deleteTask` 与 `ScriptureService.deleteScripture`，在一个事务里子先父后显式删除（结构不用级联，ADR-022）；SQL 放在各表所属的仓储文件里。经典页需要知道“哪几项日课在引用”和“有几天自由选品”，由新读取 `ScriptureService.getUsage` 提供；“（已归档）”要用今天判断，由界面层拿页面的 today 算。

**Tech Stack:** ArkTS / HarmonyOS（页面），TypeScript（domain、application、presentation，Node 上直接测试），`node --test`，设备 UiTest。

**规则来源：** [产品规划 · P-01 删除](../../product.md#p-01-任务管理)、[经典管理](../../product.md#经典管理)（2026-11-21 用户选定）。本计划只是过程记录，规则以产品规划为准。

**计划里替用户先定的两处（评审时请用户确认）：**
1. 一部经被多项日课引用时，说明里把这些日课的名称都列出来，用“、”连接：“被「A」（已归档）、「B」引用，……”。
2. 引用它的日课里有还在用的（没归档，或者只是安排了归档），说明改成“归档并删除那项日课后才能删除这部经典”；全部已归档时为“删除那项日课后才能删除这部经典”。多项时“那项”换成“这些”。

**不做：** 确认语显示的天数与真正删除时的天数之间不加核对。确认行停留期间用户不可能新增记录，加核对属于没有具体故障支撑的防护（AGENTS“推测性复杂度先确认”）。

---

## 文件结构

| 文件 | 改什么 |
|---|---|
| `entry/src/main/ets/domain/TaskRules.ts` | 新增 `canDeleteTask`；`checkTaskDeletable` 改为接收任务区间、记录数与今天 |
| `entry/src/main/ets/application/DailyRecordRepository.ts` | 新增 `deleteAllTaskRecords`：删某任务全部子项明细与日记录 |
| `entry/src/main/ets/application/TaskService.ts` | `deleteTask` 取今天，按新规则检查，先删记录 |
| `entry/src/main/ets/application/FreeChapterRepository.ts` | 新增 `countFreeDays`、`deleteScriptureFreeDays` |
| `entry/src/main/ets/application/ScriptureRepository.ts` | 新增 `scriptureTaskUses`（引用这部经的日课名称与归档日） |
| `entry/src/main/ets/application/ScriptureService.ts` | 新增 `ScriptureUsage` 与 `getUsage`；`deleteScripture` 只拦日课引用，并连同自由选品一起删 |
| `entry/src/main/ets/presentation/TaskEditForm.ts` | `editActions(view, today)`；`deleteConfirm(name, recordCount)`；新增 `deleteNote` |
| `entry/src/main/ets/presentation/ScriptureForm.ts` | `scriptureDeleteConfirm(title, freeDays)`；新增 `scriptureDeleteBlocked` |
| `entry/src/main/ets/presentation/Errors.ts` | `HAS_RECORDS`、`SCRIPTURE_REFERENCED` 文案 |
| `entry/src/main/ets/pages/task/TaskEditPage.ets` | 接上新的 `editActions`、确认语与入口说明 |
| `entry/src/main/ets/pages/scripture/ScriptureEditPage.ets` | 读 usage 与 today；删除入口与守卫改看日课引用；被日课引用时显示说明 |
| `entry/src/ohosTest/ets/test/Seed.ets` | 新增 `seedArchivedRecordedTask` |
| `entry/src/ohosTest/ets/test/EditUi.test.ets`、`SettingsUi.test.ets` | 两个删除用例改写并改名 |
| `scripts/impact-map.mjs` | 登记改名后的两个用例 |
| `docs/technical-design.md`、`docs/work.md` | 删除规则、写者表、ADR-017、规范入口表；删工作清单第 14 项 |

测试文件：`tests/daily-rules.test.mjs`、`tests/task-service.test.mjs`、`tests/scripture-service.test.mjs`、`tests/presentation-task-edit.test.mjs`、`tests/presentation-scripture-form.test.mjs`、`tests/presentation-errors.test.mjs`。

---

### Task 1: 删除规则 `canDeleteTask`

**Files:**
- Modify: `entry/src/main/ets/domain/TaskRules.ts:1-3`（import）、`:132-135`
- Test: `tests/daily-rules.test.mjs:11`（import）、`:160-161`

- [ ] **Step 1: 改测试**

`tests/daily-rules.test.mjs` 第 11 行的 import 列表加上 `canDeleteTask`。把第 160–161 行

```js
  checkTaskDeletable(0);
  assert.throws(() => checkTaskDeletable(1), violation('HAS_RECORDS'));
```

换成

```js
  const span = archivedFrom => ({ activeFrom: '2026-11-01', archivedFrom });
  assert.equal(canDeleteTask(span(null), 0, '2026-11-05'), true);
  assert.equal(canDeleteTask(span('2026-11-08'), 0, '2026-11-05'), true);
  assert.equal(canDeleteTask(span(null), 3, '2026-11-05'), false);
  // 只安排了以后归档，今天还出现，不算已归档。
  assert.equal(canDeleteTask(span('2026-11-06'), 3, '2026-11-05'), false);
  assert.equal(canDeleteTask(span('2026-11-05'), 3, '2026-11-05'), true);
  assert.equal(canDeleteTask(span('2026-11-04'), 3, '2026-11-05'), true);
  checkTaskDeletable(span('2026-11-04'), 3, '2026-11-05');
  assert.throws(() => checkTaskDeletable(span(null), 1, '2026-11-05'), violation('HAS_RECORDS'));
  assert.throws(() => checkTaskDeletable(span('2026-11-06'), 1, '2026-11-05'), violation('HAS_RECORDS'));
```

- [ ] **Step 2: 确认失败**

Run: `node --test tests/daily-rules.test.mjs`
Expected: FAIL，`canDeleteTask` 不是导出项。

- [ ] **Step 3: 实现**

`TaskRules.ts` 第 2 行的 import 改为

```ts
import { checkNotFutureDate, isArchivedBy, RuleViolation, type TaskKind, type TaskWindow } from './DailyRecord';
```

把第 132–135 行的 `checkTaskDeletable` 换成

```ts
/** 从未产生日记录的任务可以删除；有记录的须已归档（归档日不晚于今天），删除时连同全部记录。 */
export function canDeleteTask(task: TaskWindow, recordCount: number, today: LocalDate): boolean {
  return recordCount === 0 || isArchivedBy(task, today);
}

export function checkTaskDeletable(task: TaskWindow, recordCount: number, today: LocalDate): void {
  if (!canDeleteTask(task, recordCount, today)) {
    throw new RuleViolation('HAS_RECORDS', 'A task with records must be archived before it can be deleted');
  }
}
```

- [ ] **Step 4: 确认通过**

Run: `node --test tests/daily-rules.test.mjs`
Expected: PASS（此时 `TaskService` 仍按旧签名调用，Task 2 修正；类型检查到 Task 2 结束再跑）。

---

### Task 2: `TaskService.deleteTask` 连同记录一起删

**Files:**
- Modify: `entry/src/main/ets/application/DailyRecordRepository.ts`（在 `deleteSubtaskDetails` 之后加函数，约第 152 行）
- Modify: `entry/src/main/ets/application/TaskService.ts:14`（import）、`:273-282`
- Test: `tests/task-service.test.mjs:284-297`

- [ ] **Step 1: 改测试**

`tests/task-service.test.mjs` 顶部加 import：

```js
import { TaskService } from '../entry/src/main/ets/application/TaskService.ts';
import { failingAt } from './support/fixture.mjs';
```

（`openServices` 已从同一文件导入，合成一行 `import { failingAt, openServices } from './support/fixture.mjs';`。）

把第 284 行的测试名改为 `'tasks without records can be deleted, together with their goal versions'`，并删掉其中最后两行 `HAS_RECORDS` 的断言（挪到下面的新测试里）。在它后面加：

```js
const rowsOf = async (db, taskId) => ({
  records: (await db.query('SELECT COUNT(*) AS n FROM daily_record WHERE task_id = ?', [taskId]))[0].n,
  details: (await db.query(
    'SELECT COUNT(*) AS n FROM daily_subtask_detail WHERE record_id IN (SELECT id FROM daily_record WHERE task_id = ?)', [taskId]))[0].n,
  goals: (await db.query('SELECT COUNT(*) AS n FROM task_goal_version WHERE task_id = ?', [taskId]))[0].n,
  history: (await db.query('SELECT COUNT(*) AS n FROM task_long_goal_history WHERE task_id = ?', [taskId]))[0].n,
  task: (await db.query('SELECT COUNT(*) AS n FROM task WHERE id = ?', [taskId]))[0].n,
});

// 今天是 2026-11-05（fixture 默认）。记录在 11-03、11-04，归档日 11-05 当天生效。
async function archivedWithRecords(s) {
  const subtask = await s.tasks.createTask(newTask(countDef({ name: '早晚课', longGoal: 1000 }), { activeFrom: '2026-11-01', goal: morningEvening }));
  const [morning, evening] = (await s.tasks.getTask(subtask)).goals[0].subtasks;
  await s.records.replaceDailySubtasks({ taskId: subtask, date: '2026-11-03', expected: null },
    [{ key: morning.key, quantity: 200 }, { key: evening.key, quantity: 300 }]);
  await s.records.setDailyQuantity({ taskId: subtask, date: '2026-11-04', expected: null }, 500);
  await s.tasks.updateDetails(subtask, { name: '早晚课', unit: '声', longGoal: 2000, baselineQuantity: 0 });
  await s.tasks.archiveTask(subtask, '2026-11-05');
  const scriptureId = await s.scriptures.createScripture(scriptureSpec(5));
  const sequence = await s.tasks.createTask(newTask(sequentialDef({ scriptureId }), { activeFrom: '2026-11-01' }));
  await s.sequences.confirmEdit(await s.sequences.previewDay(sequence, '2026-11-03', 2), false);
  await s.tasks.archiveTask(sequence, '2026-11-04');
  return { subtask, sequence };
}

test('an archived task is deleted together with all its records, details, goals and goal history', async () => {
  const s = await openServices();
  const { subtask, sequence } = await archivedWithRecords(s);
  const other = await s.tasks.createTask(newTask(countDef({ name: '大悲咒' })));
  await s.records.setDailyQuantity({ taskId: other, date: '2026-11-05', expected: null }, 7);
  const otherBefore = await rowsOf(s.db, other);
  assert.deepEqual(await rowsOf(s.db, subtask), { records: 2, details: 2, goals: 1, history: 1, task: 1 });
  await s.tasks.deleteTask(subtask);
  await s.tasks.deleteTask(sequence);
  assert.deepEqual(await rowsOf(s.db, subtask), { records: 0, details: 0, goals: 0, history: 0, task: 0 });
  assert.deepEqual(await rowsOf(s.db, sequence), { records: 0, details: 0, goals: 0, history: 0, task: 0 });
  assert.deepEqual(await rowsOf(s.db, other), otherBefore);
});

test('a task with records cannot be deleted before its archive takes effect', async () => {
  const s = await openServices();
  const active = await s.tasks.createTask(newTask(countDef({ name: '大悲咒' })));
  await s.records.setDailyQuantity({ taskId: active, date: '2026-11-05', expected: null }, 1);
  await assert.rejects(s.tasks.deleteTask(active), violation('HAS_RECORDS'));
  // 今天有记录时归档日只能是明天：只是安排了归档，仍不能删。
  await s.tasks.archiveTask(active, '2026-11-06');
  await assert.rejects(s.tasks.deleteTask(active), violation('HAS_RECORDS'));
  assert.deepEqual(await rowsOf(s.db, active), { records: 1, details: 0, goals: 1, history: 0, task: 1 });
});

test('a failed deletion of an archived task leaves every row in place', async () => {
  const s = await openServices();
  const { subtask } = await archivedWithRecords(s);
  const before = await rowsOf(s.db, subtask);
  const broken = new TaskService(failingAt(s.db, 'DELETE FROM task WHERE', 1), s.ids, s.clock, s.settings);
  await assert.rejects(broken.deleteTask(subtask), /INJECTED/);
  assert.deepEqual(await rowsOf(s.db, subtask), before);
});
```

- [ ] **Step 2: 确认失败**

Run: `node --test tests/task-service.test.mjs`
Expected: FAIL，删除已归档日课时报 `HAS_RECORDS`，或 `checkTaskDeletable` 参数不对。

- [ ] **Step 3: 仓储函数**

`DailyRecordRepository.ts` 在 `deleteSubtaskDetails` 之后加：

```ts
/** 删除某任务的全部日记录（三种模式）及子项明细；只在 TaskService 删除已归档日课的事务里调用。 */
export async function deleteAllTaskRecords(sql: SqlExecutor, taskId: string): Promise<void> {
  // 外键为 RESTRICT，先删子项明细再删日记录（ADR-022）。
  await sql.run('DELETE FROM daily_subtask_detail WHERE record_id IN (SELECT id FROM daily_record WHERE task_id = ?)', [taskId]);
  await sql.run('DELETE FROM daily_record WHERE task_id = ?', [taskId]);
}
```

文件头注释第 2 行之后加一句：`删除已归档日课时，TaskService 经 deleteAllTaskRecords 一并删除它的全部记录。`

- [ ] **Step 4: 服务**

`TaskService.ts` 第 14 行改为

```ts
import { deleteAllTaskRecords, entriesFrom, recordSpan } from './DailyRecordRepository';
```

第 273–282 行换成

```ts
  /**
   * 从未记录过的，或已归档的任务可以删除。同一事务里依次删除日记录与子项明细、目标版本、
   * 长期目标历史，最后删任务（结构不用级联，ADR-022）。
   */
  async deleteTask(id: string): Promise<void> {
    const today = await this.settings.today();
    await this.db.transaction(async (tx): Promise<void> => {
      const task = await requireTask(tx, id);
      checkTaskDeletable(windowOf(task), (await recordSpan(tx, id)).count, today);
      await deleteAllTaskRecords(tx, id);
      await deleteGoalVersions(tx, id);
      await deleteLongGoalHistory(tx, id);
      await deleteTaskRow(tx, id);
    });
  }
```

- [ ] **Step 5: 确认通过并做类型检查**

Run: `node --test tests/task-service.test.mjs tests/daily-rules.test.mjs`
Expected: PASS。

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick`
Expected: 全部通过（presentation 不调用 `checkTaskDeletable`，签名变化不波及它）。

---

### Task 3: 经典的引用读取与连同自由选品一起删

**Files:**
- Modify: `entry/src/main/ets/application/FreeChapterRepository.ts`（在 `deleteFreeDayRow` 之后加函数，约第 72 行）
- Modify: `entry/src/main/ets/application/ScriptureRepository.ts`（在 `isScriptureReferenced` 之后加函数，约第 61 行）
- Modify: `entry/src/main/ets/application/ScriptureService.ts:1-15`、`:17-20`、`:84-93`、新增 `getUsage`
- Test: `tests/scripture-service.test.mjs:19-43`

- [ ] **Step 1: 改测试**

`tests/scripture-service.test.mjs` 顶部改为 `import { failingAt, openServices } from './support/fixture.mjs';`，再加
`import { ScriptureService } from '../entry/src/main/ets/application/ScriptureService.ts';`。

在 `'a scripture used by a task, even an archived one, cannot be deleted'` 里，创建任务之后加：

```js
  assert.deepEqual(await scriptures.getUsage(id), { tasks: [{ name: '通读', archivedFrom: null }], freeDays: 0 });
```

在归档之后加：

```js
  assert.deepEqual((await scriptures.getUsage(id)).tasks, [{ name: '通读', archivedFrom: '2026-11-05' }]);
```

把 `'a scripture used only by a free-chapter record cannot be deleted'` 整个测试换成：

```js
const freeRows = async (db, scriptureId) => ({
  days: (await db.query('SELECT COUNT(*) AS n FROM free_chapter_day WHERE scripture_id = ?', [scriptureId]))[0].n,
  items: (await db.query('SELECT COUNT(*) AS n FROM free_chapter_item WHERE scripture_id = ?', [scriptureId]))[0].n,
  chapters: (await db.query('SELECT COUNT(*) AS n FROM scripture_chapter WHERE scripture_id = ?', [scriptureId]))[0].n,
  scripture: (await db.query('SELECT COUNT(*) AS n FROM scripture WHERE id = ?', [scriptureId]))[0].n,
});

async function freeDaysOn(freeDays, scriptures, scriptureId, dates) {
  const [first, second] = (await scriptures.getScripture(scriptureId)).scripture.chapters;
  for (const date of dates) {
    await freeDays.replaceFreeChapterDay({ scriptureId, date, expected: null },
      [{ chapterId: first.id, repeatCount: 1 }, { chapterId: second.id, repeatCount: 2 }]);
  }
}

test('a scripture used only by free-chapter records is deleted together with them', async () => {
  const { db, scriptures, freeDays } = await openServices();
  const id = await scriptures.createScripture(spec(3, '品', '测试经'));
  const other = await scriptures.createScripture(spec(3, '品', '另一经'));
  await freeDaysOn(freeDays, scriptures, id, ['2026-11-03', '2026-11-04']);
  await freeDaysOn(freeDays, scriptures, other, ['2026-11-04']);
  const otherBefore = await freeRows(db, other);
  assert.deepEqual(await scriptures.getUsage(id), { tasks: [], freeDays: 2 });
  await scriptures.deleteScripture(id);
  assert.deepEqual(await freeRows(db, id), { days: 0, items: 0, chapters: 0, scripture: 0 });
  assert.deepEqual(await freeRows(db, other), otherBefore);
});

test('a failed scripture deletion keeps its free-chapter records', async () => {
  const s = await openServices();
  const id = await s.scriptures.createScripture(spec(3, '品', '测试经'));
  await freeDaysOn(s.freeDays, s.scriptures, id, ['2026-11-03']);
  const before = await freeRows(s.db, id);
  const broken = new ScriptureService(failingAt(s.db, 'DELETE FROM scripture WHERE', 1), s.ids, s.clock);
  await assert.rejects(broken.deleteScripture(id), /INJECTED/);
  assert.deepEqual(await freeRows(s.db, id), before);
});
```

- [ ] **Step 2: 确认失败**

Run: `node --test tests/scripture-service.test.mjs`
Expected: FAIL，`getUsage` 不存在，只剩自由选品时删除报 `SCRIPTURE_REFERENCED`。

- [ ] **Step 3: 仓储函数**

`FreeChapterRepository.ts` 在 `deleteFreeDayRow` 之后加：

```ts
/** 某部经有自由选品的天数（同一经同一天只有一行）。 */
export async function countFreeDays(sql: SqlExecutor, scriptureId: string): Promise<number> {
  const rows = await sql.query('SELECT COUNT(*) AS n FROM free_chapter_day WHERE scripture_id = ?', [scriptureId]);
  return Number(rows[0]['n']);
}

/** 删除某部经的全部自由选品；只在 ScriptureService 删除经典的事务里调用。 */
export async function deleteScriptureFreeDays(sql: SqlExecutor, scriptureId: string): Promise<void> {
  // 外键为 RESTRICT，先删明细再删汇总（ADR-022）。
  await sql.run('DELETE FROM free_chapter_item WHERE scripture_id = ?', [scriptureId]);
  await sql.run('DELETE FROM free_chapter_day WHERE scripture_id = ?', [scriptureId]);
}
```

文件头注释里写者说明之后加一句：`删除经典时，ScriptureService 经 deleteScriptureFreeDays 一并删除这部经的自由选品。`

`ScriptureRepository.ts` 在 `isScriptureReferenced` 之后加：

```ts
/** 引用这部经的日课（顺序通读或固定品，含已归档），按用户排定的顺序。 */
export interface TaskUse {
  name: string;
  archivedFrom: string | null;
}

export async function scriptureTaskUses(sql: SqlExecutor, scriptureId: string): Promise<TaskUse[]> {
  const rows = await sql.query('SELECT name, archived_from FROM task WHERE scripture_id = ? ORDER BY sort_order, rowid', [scriptureId]);
  return rows.map((row: SqlRow): TaskUse => {
    const use: TaskUse = { name: String(row['name']), archivedFrom: row['archived_from'] === null ? null : String(row['archived_from']) };
    return use;
  });
}
```

（确认 `SqlRow` 已从 `./SqlPort` 导入，没有就加上。）

- [ ] **Step 4: 服务**

`ScriptureService.ts`：

1. 文件头注释第 1 行改为：`经典与分段的唯一写者。被任务或自由选品引用后只能改名称（ADR-008）；没有日课引用时可删除，连同这部经的自由选品一起删。`
2. import 加上：

```ts
import { countFreeDays, deleteScriptureFreeDays } from './FreeChapterRepository';
```

并在 `./ScriptureRepository` 的 import 里加 `scriptureTaskUses, type TaskUse`。

3. `ScriptureView` 之后加：

```ts
/** 删除判断用：引用它的日课与有自由选品的天数。 */
export interface ScriptureUsage {
  tasks: TaskUse[];
  freeDays: number;
}
```

4. 第 84–93 行的 `deleteScripture` 换成：

```ts
  /**
   * 没有被任何日课（含已归档）引用的经典可以删除，连同这部经的全部自由选品；引用在同一事务里复查。
   * 子先父后：自由选品明细、汇总，品目，经典（ADR-022）。
   */
  async deleteScripture(id: string): Promise<void> {
    await this.db.transaction(async (tx): Promise<void> => {
      await requireScripture(tx, id);
      if ((await scriptureTaskUses(tx, id)).length > 0) {
        throw new RuleViolation('SCRIPTURE_REFERENCED', 'A scripture used by a task cannot be deleted');
      }
      await deleteScriptureFreeDays(tx, id);
      await deleteScriptureRows(tx, id);
    });
  }

  async getUsage(id: string): Promise<ScriptureUsage> {
    await requireScripture(this.db, id);
    const usage: ScriptureUsage = { tasks: await scriptureTaskUses(this.db, id), freeDays: await countFreeDays(this.db, id) };
    return usage;
  }
```

`locked` 与 `isScriptureReferenced` 不动：结构锁定仍是“任何引用”。

- [ ] **Step 5: 确认通过**

Run: `node --test tests/scripture-service.test.mjs tests/task-service.test.mjs`
Expected: PASS。

- [ ] **Step 6: 提交服务层**

```bash
git add entry/src/main/ets/domain/TaskRules.ts entry/src/main/ets/application/DailyRecordRepository.ts entry/src/main/ets/application/TaskService.ts entry/src/main/ets/application/FreeChapterRepository.ts entry/src/main/ets/application/ScriptureRepository.ts entry/src/main/ets/application/ScriptureService.ts tests/daily-rules.test.mjs tests/task-service.test.mjs tests/scripture-service.test.mjs
```

先不提交：Task 4 改完 `TaskEditForm` 后类型检查才过，提交钩子要求全部电脑端检查通过，所以服务层与界面文案合在 Task 4 末尾一起提交。

---

### Task 4: 界面文案与入口判断

**Files:**
- Modify: `entry/src/main/ets/presentation/TaskEditForm.ts:124-132`
- Modify: `entry/src/main/ets/presentation/ScriptureForm.ts:136-138`
- Modify: `entry/src/main/ets/presentation/Errors.ts:64`、`:74`
- Test: `tests/presentation-task-edit.test.mjs:128-142`、`tests/presentation-scripture-form.test.mjs:45-47`、`tests/presentation-errors.test.mjs:10`、`:40`

- [ ] **Step 1: 改测试**

`tests/presentation-task-edit.test.mjs` 的 import 加 `deleteNote`。第 133 行的断言改为两条：

```js
  assert.equal(deleteConfirm('拜佛', 0), '删除「拜佛」？这项日课没有记录，删除后不能恢复。');
  assert.equal(deleteConfirm('早课大悲咒', 1826), '删除「早课大悲咒」和它 1,826 天的记录？删除后不能恢复。');
```

第 136–142 行的测试换成（文件里 `view()` 的默认值有记录、未归档）：

```js
test('deletion is offered without records, or once the archive has taken effect', () => {
  const today = '2026-11-05';
  const v = view(); assert.deepEqual(editActions(v, today), { archive: true, unarchive: false, delete: false });
  v.task.archivedFrom = '2026-11-08';
  assert.deepEqual(editActions(v, today), { archive: false, unarchive: true, delete: false });
  v.task.archivedFrom = '2026-11-05';
  assert.deepEqual(editActions(v, today), { archive: false, unarchive: true, delete: true });
  v.task.archivedFrom = null; v.recordCount = 0; assert.equal(editActions(v, today).delete, true);
});

test('the delete row says what goes with the task', () => {
  assert.equal(deleteNote(0), '这项日课没有记录');
  assert.equal(deleteNote(326), '连同 326 天的记录一起删除');
});
```

`tests/presentation-scripture-form.test.mjs` 的 import 加 `scriptureDeleteBlocked`，第 45–47 行的测试换成：

```js
test('deleting a scripture is confirmed with its name and the free-chapter days that go with it', () => {
  assert.equal(scriptureDeleteConfirm('金刚经', 0), '删除「金刚经」？没有日课或记录引用它，删除后不能恢复。');
  assert.equal(scriptureDeleteConfirm('金刚经', 12), '删除「金刚经」和它 12 天的自由选品记录？删除后不能恢复。');
});

test('a scripture used by tasks names them instead of offering deletion', () => {
  const today = '2026-11-05';
  const use = (name, archivedFrom = null) => ({ name, archivedFrom });
  assert.equal(scriptureDeleteBlocked([], today), null);
  assert.equal(scriptureDeleteBlocked([use('早课金刚经', '2026-11-05')], today),
    '被「早课金刚经」（已归档）引用，删除那项日课后才能删除这部经典');
  assert.equal(scriptureDeleteBlocked([use('早课金刚经', '2026-11-06')], today),
    '被「早课金刚经」引用，归档并删除那项日课后才能删除这部经典');
  assert.equal(scriptureDeleteBlocked([use('甲', '2026-11-01'), use('乙')], today),
    '被「甲」（已归档）、「乙」引用，归档并删除这些日课后才能删除这部经典');
  assert.equal(scriptureDeleteBlocked([use('甲', '2026-11-01'), use('乙', '2026-11-02')], today),
    '被「甲」（已归档）、「乙」（已归档）引用，删除这些日课后才能删除这部经典');
});
```

`tests/presentation-errors.test.mjs` 第 10 行期望改为 `'这部经典已被日课引用，不能删除'`；第 40 行改为 `['HAS_RECORDS', '这项日课已有记录，归档后才能删除，原记录未改动']`。

- [ ] **Step 2: 确认失败**

Run: `node --test tests/presentation-task-edit.test.mjs tests/presentation-scripture-form.test.mjs tests/presentation-errors.test.mjs`
Expected: FAIL。

- [ ] **Step 3: 实现**

`TaskEditForm.ts`：确认已从 `./Format` 导入 `grouped`（没有就加），从 `../domain/TaskRules` 导入 `canDeleteTask`。第 124–132 行换成：

```ts
export function deleteConfirm(name: string, recordCount: number): string {
  if (recordCount === 0) return `删除「${name}」？这项日课没有记录，删除后不能恢复。`;
  return `删除「${name}」和它 ${grouped(recordCount)} 天的记录？删除后不能恢复。`;
}

export function deleteNote(recordCount: number): string {
  return recordCount === 0 ? '这项日课没有记录' : `连同 ${grouped(recordCount)} 天的记录一起删除`;
}

export function editActions(view: TaskView, today: LocalDate): EditActions {
  const scheduled = view.task.archivedFrom !== null;
  const actions: EditActions = {
    archive: !scheduled, unarchive: scheduled, delete: canDeleteTask(view.task, view.recordCount, today),
  };
  return actions;
}
```

`ScriptureForm.ts`：确认已导入 `grouped`、`isArchivedBy`（`../domain/DailyRecord`）、`type LocalDate`，并加 `import type { TaskUse } from '../application/ScriptureRepository';`（presentation 引 application 的类型已有先例，如 `FontPrefs.ts`）。第 136–138 行换成：

```ts
export function scriptureDeleteConfirm(title: string, freeDays: number): string {
  if (freeDays === 0) return `删除「${title}」？没有日课或记录引用它，删除后不能恢复。`;
  return `删除「${title}」和它 ${grouped(freeDays)} 天的自由选品记录？删除后不能恢复。`;
}

/** 被日课引用时不能删除，说明是哪几项；没有日课引用时为 null。 */
export function scriptureDeleteBlocked(tasks: TaskUse[], today: LocalDate): string | null {
  if (tasks.length === 0) return null;
  const archived = (use: TaskUse): boolean => isArchivedBy({ activeFrom: '0000-01-01', archivedFrom: use.archivedFrom }, today);
  const names = tasks.map((use: TaskUse): string => `「${use.name}」${archived(use) ? '（已归档）' : ''}`).join('、');
  const which = tasks.length === 1 ? '那项' : '这些';
  const verb = tasks.every(archived) ? '删除' : '归档并删除';
  return `被${names}引用，${verb}${which}日课后才能删除这部经典`;
}
```

（`isArchivedBy` 只看 `archivedFrom`，`activeFrom` 只为满足类型；若觉得别扭，改为直接写 `use.archivedFrom !== null && use.archivedFrom <= today` 并在注释里指向 `isArchivedBy`。推荐用 `isArchivedBy`，规则只定义一处。）

`Errors.ts` 第 64 行改为 `['SCRIPTURE_REFERENCED', '这部经典已被日课引用，不能删除'],`，第 74 行改为 `['HAS_RECORDS', '这项日课已有记录，归档后才能删除，原记录未改动'],`。

- [ ] **Step 4: 确认通过并全量电脑端检查**

Run: `node --test tests/presentation-task-edit.test.mjs tests/presentation-scripture-form.test.mjs tests/presentation-errors.test.mjs`
Expected: PASS。

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick`
Expected: 页面（`.ets`）尚未改，`-Quick` 不编译，全部通过。

- [ ] **Step 5: 提交服务层与文案**

```bash
git add entry/src/main/ets/presentation/TaskEditForm.ts entry/src/main/ets/presentation/ScriptureForm.ts entry/src/main/ets/presentation/Errors.ts tests/presentation-task-edit.test.mjs tests/presentation-scripture-form.test.mjs tests/presentation-errors.test.mjs
git commit -m "已归档日课可连同记录删除；只剩自由选品引用的经典连同自由选品删除（服务与文案）"
```

（若钩子因页面仍按旧签名调用 `editActions`/`deleteConfirm` 而编译失败，就不在这里提交，把页面改完的 Task 5 并入同一提交。）

---

### Task 5: 两个页面接上

**Files:**
- Modify: `entry/src/main/ets/pages/task/TaskEditPage.ets:316`、`:399-411`
- Modify: `entry/src/main/ets/pages/scripture/ScriptureEditPage.ets:43`、`:76-98`、`:182-185`、`:359-376`

- [ ] **Step 1: 编辑日课页**

第 316 行改为：

```ts
    } else if (action === 'DELETE') this.confirmLine = deleteConfirm(this.view.task.definition.name, this.view.recordCount);
```

第 399 行与第 407 行的 `editActions(this.view as TaskView)` 都改为 `editActions(this.view as TaskView, this.today)`。第 409 行 LinkRow 的 `note` 改为 `deleteNote((this.view as TaskView).recordCount)`，并在第 17–18 行的 import 里加 `deleteNote`。

- [ ] **Step 2: 经典编辑页的状态与读取**

第 43 行之后加：

```ts
  @Local deleteBlocked: string | null = null; // 被日课引用：说明是哪几项，不显示“删除”
  @Local freeDays: number = 0;
```

`load()` 里 `this.locked = view.locked;` 之后加：

```ts
      const usage = await services.scriptures.getUsage(this.scriptureId);
      this.deleteBlocked = scriptureDeleteBlocked(usage.tasks, await services.settings.today());
      this.freeDays = usage.freeDays;
```

import 加 `scriptureDeleteBlocked`。

- [ ] **Step 3: 删除守卫改看日课引用**

第 184 行 `if (id === null || this.locked || this.busy || !this.ready) return;` 改为：

```ts
    if (id === null || this.deleteBlocked !== null || this.busy || !this.ready) return;
```

（只剩自由选品引用时 `locked` 为真，沿用旧守卫会出现“按钮在、点了没反应”。）

- [ ] **Step 4: 删除入口与说明**

第 359 行的条件 `this.scriptureId !== null && !this.locked && this.ready` 改为 `this.scriptureId !== null && this.ready`。外层 `Column()` 里，把原来的 `LinkRow` 与确认行包进 `if (this.deleteBlocked === null) { … } else { … }`：

```ts
                if (this.deleteBlocked === null) {
                  LinkRow({ rowId: 'scripture-delete', danger: true, title: '删除这部经典',
                    note: '只有没有日课引用的经典可以删除',
                    onOpen: (): void => {
                      this.getUIContext().animateTo(expandAnimation(), (): void => { this.deleteShown = true; });
                    } })
                  if (this.deleteShown) {
                    Column() {
                      Text(scriptureDeleteConfirm(this.title, this.freeDays)).fontSize(FS_BODY).fontColor($r('app.color.text'))
                      ConfirmActions({ confirmLabel: '确认', confirmId: 'scripture-delete-confirm', danger: true, canAct: !this.busy,
                        onCancel: (): void => this.dismissDelete(), onConfirm: (): void => { this.deleteScripture(); } })
                    }.width('100%').alignItems(HorizontalAlign.Start).transition(expandEffect())
                  }
                } else {
                  Text(this.deleteBlocked as string).id('scripture-delete-blocked')
                    .fontSize(FS_NOTE).fontColor($r('app.color.muted')).margin({ top: SPACE_M, bottom: SPACE_M })
                }
```

`tests/motion.test.mjs:44` 用正则匹配 `this.deleteScripture(); } })` 之后的 `.transition(expandEffect())`，上面的写法保持这一段不变；跑测试确认。`FS_NOTE`、`SPACE_M` 若本文件未导入，从现有 import 的同一来源补上。

- [ ] **Step 5: 编译与电脑端检查**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`
Expected: 编译主包与测试包成功，全部测试通过（含 `motion.test.mjs`、`layering.test.mjs`）。

- [ ] **Step 6: 提交**

```bash
git add entry/src/main/ets/pages/task/TaskEditPage.ets entry/src/main/ets/pages/scripture/ScriptureEditPage.ets
git commit -m "编辑页与经典页接上新的删除规则"
```

---

### Task 6: 设备用例

**Files:**
- Modify: `entry/src/ohosTest/ets/test/Seed.ets`（在 `seedArchivedTask` 之后加）
- Modify: `entry/src/ohosTest/ets/test/EditUi.test.ets:387-410`
- Modify: `entry/src/ohosTest/ets/test/SettingsUi.test.ets:266-300`
- Modify: `scripts/impact-map.mjs:125`、`:131`

- [ ] **Step 1: 造数**

`Seed.ets` 加（`addDays` 从 `../../../main/ets/domain/LocalDate` 导入，路径照本文件已有的 domain 导入写）：

```ts
/** 昨天开始、昨天有一条记录、今天起归档的数量日课：归档已生效，可以连同记录删除。 */
export async function seedArchivedRecordedTask(name: string): Promise<string> {
  requireTestDatabase();
  const today = await seedToday();
  const yesterday = addDays(today, -1);
  const id: string = await seedCountTask(name, 500, null, 0, [], yesterday);
  await seedQuantity(id, yesterday, 3);
  await (await appServices()).tasks.archiveTask(id, today);
  return id;
}
```

只“今天记一条再归档”不行：归档日须晚于最后一条记录，只能安排到明天，还不算已归档。

- [ ] **Step 2: EditUi 用例**

把 `deleteOnlyForTasksWithoutRecords` 改名为 `deleteUnrecordedOrArchivedTasks`。保留前半段（无记录的删除，确认语不变）与“有记录、未归档没有删除”的断言，在末尾加：

```ts
      // 今天有记录时只能安排明天归档：仍不能删。
      await (await appServices()).tasks.archiveTask(recordedId, addDays(await seedToday(), 1));
      await (await byId(driver, 'task-edit-back')).click();
      const archivedName = '编辑-已归档可删除用例';
      await seedArchivedRecordedTask(archivedName);
      await openTaskManage(driver);
      await tapText(driver, recorded);
      await (await byId(driver, 'task-form')).scrollToBottom(FAST_SCROLL);
      expect(await driver.findComponent(ON.id('task-edit-delete')) === null).assertTrue();
      await (await byId(driver, 'task-edit-back')).click();
      await byId(driver, 'task-manage-list');
      await (await byId(driver, 'task-manage-list')).scrollSearch(ON.type('Text').text(archivedName));
      await tapText(driver, archivedName);
      await (await formField(driver, 'task-edit-delete')).click();
      expect(await shows(driver, `删除「${archivedName}」和它 1 天的记录？删除后不能恢复。`)).assertTrue();
      await (await formField(driver, 'task-edit-confirm')).click();
      await byId(driver, 'task-manage-list');
      const left = await driver.findComponent(ON.type('Text').text(archivedName));
      expect(left === null || left === undefined).assertTrue();
```

返回按钮的 id（上面写作 `task-edit-back`）、从管理页点名称进入编辑页的方式，照本文件现有用例与 `TaskManagePage.ets:42` 的 `onOpen` 核对后再定；`openTaskManage` 只能从今日页进入，若当前在编辑页，先 `backToToday(driver)`。

- [ ] **Step 3: SettingsUi 用例**

把 `onlyUnreferencedScripturesCanBeDeleted` 改名为 `scripturesWithoutTaskUseCanBeDeleted`。前半段（无引用的经典删除）不动。被日课引用的那段，在“没有 `scripture-delete`”的断言后加：

```ts
      expect(await (await byId(driver, 'scripture-delete-blocked')).getText())
        .assertEqual(`被「${referenced}」引用，归档并删除那项日课后才能删除这部经典`);
```

再加只剩自由选品的一段：

```ts
      const freeOnly = `设置自由选品经${suffix}`;
      await backToToday(driver);
      const freeId: string = await seedScripture(freeOnly);
      await seedFreeDay(freeId, await seedToday(), [{ ordinal: 1, repeatCount: 1 }]);
      await openScriptures(driver);
      await scriptureListBottom(driver);
      await tapText(driver, freeOnly);
      await bySelector(driver, ON.id('scripture-save').enabled(true));
      await (await formField(driver, 'scripture-delete', 'scripture-form')).click();
      expect(await shows(driver, `删除「${freeOnly}」和它 1 天的自由选品记录？删除后不能恢复。`)).assertTrue();
      await (await formField(driver, 'scripture-delete-confirm', 'scripture-form')).click();
      await gone(driver, ON.id('scripture-form'));
      await byId(driver, 'scripture-list');
      await scriptureListBottom(driver);
      const removed = await driver.findComponent(ON.type('Text').text(freeOnly));
      expect(removed === null || removed === undefined).assertTrue();
```

`shows`、`seedFreeDay` 若本文件未导入，从 `EditUi` 用的同一来源与 `./Seed` 补上。

- [ ] **Step 4: 登记**

`scripts/impact-map.mjs` 第 125 行的 id 改为 `'EditUi#deleteUnrecordedOrArchivedTasks'`，`screens` 加 `'settings'`、`'task-manage'`（经设置进入日课管理页）；第 131 行改为 `'SettingsUi#scripturesWithoutTaskUseCanBeDeleted'`。`docs/quality.md` 没有列这两个用例名（已核对），不改。

- [ ] **Step 5: 编译、选用例、设备运行**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Affected`
Expected: 电脑端选中的检查全部通过，打印的设备用例至少包含 `EditUi#deleteUnrecordedOrArchivedTasks` 与 `SettingsUi#scripturesWithoutTaskUseCanBeDeleted`。

签名两个目标后，只跑判定脚本给出的用例（安装到手机已获用户授权时执行，否则先请用户批准）：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/device-test.ps1 -Target <设备标识> -Cases "<判定脚本给出的列表>"
```

Expected: 全部通过。失败只重跑失败的那一条。

- [ ] **Step 6: 提交**

```bash
git add entry/src/ohosTest/ets/test/Seed.ets entry/src/ohosTest/ets/test/EditUi.test.ets entry/src/ohosTest/ets/test/SettingsUi.test.ets scripts/impact-map.mjs
git commit -m "设备用例：删除已归档日课、只剩自由选品引用的经典"
```

---

### Task 7: 文档收尾

**Files:**
- Modify: `docs/technical-design.md:40`、`:42`、`:54`、`:57`、`:111`、`:277`、`:310`
- Modify: `docs/work.md`（删第 14 项）
- 核对: `docs/design/README.md:81`、`docs/design/scripture-delete.html`

- [ ] **Step 1: 技术设计**

- 第 111 行“删除”改为：`- **删除**：无日记录的任务，或已归档（`isArchivedBy`）的任务可删（`canDeleteTask`／`checkTaskDeletable`）；同一事务里依次删除日记录与子项明细（`deleteAllTaskRecords`）、目标版本、长期目标历史，最后删任务。只安排了以后归档的不算已归档。`
- 事实目录第 54 行“每日实际量”的写者列补：`；删除已归档日课时由 `TaskService` 一并删除`。第 57 行“自由选品”的写者列补：`；删除经典时由 `ScriptureService` 一并删除这部经的自由选品`。
- 第 42 行规范入口“经典与分段”补：`；删除时只拦日课引用，连同自由选品一起删（`getUsage` 供经典页说明）`。
- 第 310 行实现对照里 `deleteScripture` 的说明改为：`在一个事务里复查日课引用（含已归档），被日课引用即拒绝，否则依次删自由选品明细与汇总、品目、经典`，入口列表补 `getUsage`。
- 第 277 行 ADR-017 末尾补：`；2026-11-21 修订（用户选定）：已归档的任务可连同全部记录删除`。

- [ ] **Step 2: 工作清单**

删除 `docs/work.md` 第 14 项整段。

- [ ] **Step 3: 设计稿核对**

`docs/design/README.md:81` 只写确认行位置，不涉及文案，不改。打开 `docs/design/scripture-delete.html` 看是否画了“被引用时不显示删除”的状态；若画了，按产品规划补一句被日课引用时的说明文字，否则不改。

- [ ] **Step 4: 文档检查与提交**

Run: `node --test tests/docs-maintenance.test.mjs`
Expected: PASS。

```bash
git add docs/technical-design.md docs/work.md
git commit -m "文档：删除已归档日课与只剩自由选品引用的经典已实现"
```

---

## 自查记录

- 产品规划每一条都有对应任务：已归档才可删（Task 1、2）、只安排了归档不算（Task 1、2、6）、确认写天数（Task 4、6）、经典被日课引用不显示删除并写明哪项（Task 3、4、5、6）、只剩自由选品连同删除（Task 3、6）、无引用确认语不变（Task 4）、不提示备份（文案里没有）。
- 删除记录有服务测试、整笔回滚测试和设备用例（AGENTS：修习记录不得丢失，涉及删除必须有测试）。
- 名称前后一致：`canDeleteTask`、`checkTaskDeletable(task, recordCount, today)`、`deleteAllTaskRecords`、`countFreeDays`、`deleteScriptureFreeDays`、`scriptureTaskUses`、`TaskUse`、`ScriptureUsage`、`getUsage`、`editActions(view, today)`、`deleteConfirm(name, recordCount)`、`deleteNote`、`scriptureDeleteConfirm(title, freeDays)`、`scriptureDeleteBlocked(tasks, today)`。
