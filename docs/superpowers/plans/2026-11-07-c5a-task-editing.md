# 计划 C5a：编辑日课 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在真机上能修改已有日课：编辑页（名称、单位、目标、长期目标、使用前累计、开始日期；顺序通读改使用前进度走影响预览）、归档与删除、今日页长按菜单（编辑、调整顺序、归档）、日课管理页（拖动排序、已归档分组与取消归档）、统计页达到长期目标后的“设定新目标”。

**Architecture:** 写入规则都已有：`TaskService` 的 `updateDetails`、`changeGoal`、`changeActiveFrom`、`archiveTask`、`unarchiveTask`、`deleteTask`、`reorderTasks`，`SequenceService.previewBaseline` → `confirmEdit`。新增一个规范入口 `TaskService.editTask`，把编辑页一次保存涉及的“详情 + 开始日期 + 目标”放进**一个事务**，复用上述方法的同一套校验与写入（抽成接收事务的内部函数，公开方法与 `editTask` 共用，不复制规则），任何一步被拒整笔回滚。顺序通读的使用前进度会改写之后日期的推定，单独走预览与确认，不并进“保存”。归档日的默认取法（今天没记录就今天起，否则最后一条记录的次日起）是规则，放进 `domain/TaskRules` 并测试。界面文字与判断放 `presentation/`（`TaskEditForm.ts`、`TaskManage.ts`），页面只绑定。

**Tech Stack:** HarmonyOS SDK 26、ArkUI 状态管理 V2、`@ohos/hypium` 与 `@kit.TestKit` 的 `Driver`、DevEco 自带 Node 24、hvigor、hdc。

**范围：** 产品规划的 [P-01 任务管理](../../product.md#p-01-任务管理) 的编辑、归档、删除与排序；[新建与编辑日课](../../product.md#新建与编辑日课) 的“编辑时”；[今日页](../../product.md#今日页) 的长按菜单；[设置](../../product.md#设置) 中的“日课管理”一页（本批只从长按“调整顺序”进入）；[统计页](../../product.md#统计页) 的“设定新目标”入口。不包含（C5b）：设置页本身与三页页头齿轮、经典列表与删除未被引用的经典、日界时间、关于与隐私。不包含：智感握姿（C6）、导出与恢复（B4）。

**取舍（2026-11-07 用户确认的四条标“已确认”）：**
- **长按“归档”的生效日**（已确认）：这项日课今天及以后没有记录时今天起归档，今日页立即不再显示；有记录时从最后一条记录的次日起（通常是明天）。归档日也不早于开始日期（日界改晚后“今天”可能早于开始日期）。确认行写明结果：“归档「拜佛」？今天起不再出现，历史与统计保留。”或“今天已有记录，明天起不再出现，历史与统计保留。”，其他情况写“11月8日起不再出现，历史与统计保留。”。编辑页的“归档”用同一规则与同一确认。
- 已安排但还没生效的归档（归档日在今天之后）也能取消：今日页照常显示该行；编辑页显示“取消归档”代替“归档”；日课管理页该行留在未归档组，小字“11月8日起归档”，并有“取消归档”。
- **“调整顺序”去日课管理页**（已确认）：日课管理页是唯一的排序入口：未归档的按顺序列出、拖动把手排序，下方“已归档”分组每项写“11月5日起”与“取消归档”。今日页不进入拖动模式。C5b 的设置页再加一个进入它的入口。
- **经典删除**（已确认）：没被任何日课或记录引用的经典可删除，随经典列表放在 C5b。
- **C5 分两批**（已确认）：本计划为 C5a。
- 编辑页沿用新建表单的字段组件，进入时带入当前值；顶部不显示类型切换（类型不能改）；顺序通读与固定品的经典、固定品的品不能改（服务也不允许）。
- 每日目标与子任务预填**最后一个目标版本**（若明天已有待生效的修改，预填它）；只有目标或子任务改动过，才在保存按钮上方出现“新目标从明天起 / 从今天起”二选一，默认明天，说明“以前的日子不变”。子任务行携带原键（`SubtaskRow.key`），改名、删掉别的行、中间留空行都不改变一行的键；新加的行键为 null。
- 已有记录时改单位：保存前在保存按钮上方出一行确认“已有 N 天记录，单位从「声」改为「遍」只改显示，不换算数量”，再点一次保存才生效。
- 改开始日期：开始日期一栏下说明“使用前累计将表示 11月1日 之前的累计”。
- 顺序通读的“使用前进度”在编辑页单独成一块，改了之后按钮为“预览影响”：在编辑页内显示影响预览（`previewBaseline`；标题行为“使用前进度 · 法华经 · 已完成 3 部、读到第 7 品 → 已完成 4 部、读到第 2 品”，各日行与记录面板的预览用同一绘制组件），确认后立即写入（`confirmEdit`），与“保存”互不依赖：确认后只更新这一块的已保存值，页面上其他未保存的修改保留。没有已记录的日子时预览为空，确认即写。过期（`STALE_PREVIEW`）时重新预览一次，冲突（`ANCHOR_CONFLICT`）按现有提示处理。
- 编辑页底部：保存为通栏；远离拇指一侧（左下）放文字按钮“归档”，从未记录过的再放“删除”（确认行“删除「拜佛」？这项日课没有记录，删除后不能恢复。”）。已归档或已安排归档的日课，编辑页显示“取消归档”代替“归档”。
- 统计页达到长期目标的数量日课与顺序通读，在“已达长期目标，继续累计”下放“设定新目标”文字按钮，进入该日课的编辑页并展开“更多设置”。
- 保存、归档、删除、取消归档、排序成功后返回上一页并重读；失败时就地显示提示，原数据不变。编辑相关的错误用独立的提示上下文（不会出现新建时的“日课没有建立”）。

**执行约定：**（同 C4）代码由 Codex 编写，主会话审查、编译、在真机测试库上核对（手动核对用 `--ps nianji.uitestDatabase nianji-uitest-manual*.db` 启动，不碰正式数据）；页面代码以编译通过为准；`Path` 坐标预换算成 px；滚动容器 `scrollBar(BarState.Off)`；带参数的 `@Builder` 只放不变参数；`.ts` 写法贴近 ArkTS；设备界面测试保存日课一律 `saveTask`、不用 `withinComponent`（`tests/device-test-guards` 守护）；提交前完整检查 `scripts/check.ps1`；设备测试只跑受影响的套件。

---

## 文件结构

| 文件 | 职责 |
|---|---|
| `entry/src/main/ets/domain/TaskRules.ts`（改） | `defaultArchiveDate(lastRecordDate, today)` |
| `entry/src/main/ets/application/TaskService.ts`（改） | `TaskView.lastRecordDate`；`editTask`（一个事务）；公开方法改为调用共用的事务内函数 |
| `entry/src/main/ets/presentation/TaskEditForm.ts`（新） | 从 `TaskView` 生成编辑表单初值；对比改动生成 `TaskEdit`；改单位确认、开始日期说明、目标生效日选择是否出现、归档/删除/取消归档的按钮与确认文字 |
| `entry/src/main/ets/presentation/TaskManage.ts`（新） | 日课管理页模型：未归档顺序、已归档分组文字；拖动后生成全部任务（含已归档）的排列 |
| `entry/src/main/ets/presentation/Errors.ts`（改） | 新规则代码的提示：`HAS_RECORDS`、`RECORDS_INCOMPATIBLE`、`RECORDS_AFTER_ARCHIVE`、`RECORDS_BEFORE_ACTIVE`、`TASK_LIST_CHANGED` |
| `entry/src/main/ets/pages/task/TaskEditPage.ets`（新） | 编辑页：带入当前值、保存、使用前进度预览、归档/删除/取消归档 |
| `entry/src/main/ets/pages/task/TaskManagePage.ets`（新） | 日课管理页 |
| `entry/src/main/ets/pages/today/TodayPage.ets`、`TaskRow.ets`（改） | 长按菜单与归档确认 |
| `entry/src/main/ets/pages/stats/StatsPage.ets`、`presentation/StatsSections.ts`（改） | “设定新目标” |
| `entry/src/main/ets/pages/Index.ets`（改） | 导航目的页 `task-edit`、`task-manage` |
| `tests/daily-rules.test.mjs`、`tests/task-service.test.mjs`、`tests/presentation-task-edit.test.mjs`、`tests/presentation-task-manage.test.mjs`、`tests/presentation-errors.test.mjs`、`tests/presentation-stats.test.mjs` | 对应用例 |
| `entry/src/ohosTest/ets/test/EditUi.test.ets`（新）、`TestAbility.ets`、`scripts/device-test.ps1`、`UiHelpers.ets`（`backToToday` 认出编辑页与管理页） | 设备用例 |

---

### Task 1: 归档默认生效日

**Files:**
- Modify: `entry/src/main/ets/domain/TaskRules.ts`
- Modify: `entry/src/main/ets/application/TaskService.ts`（`TaskView` 加 `lastRecordDate`）
- Test: `tests/daily-rules.test.mjs`（放在归档相关用例旁）、`tests/task-service.test.mjs`

- [ ] **Step 1: 写失败的测试**

```js
import { defaultArchiveDate } from '../entry/src/main/ets/domain/TaskRules.ts';

test('archiving defaults to today, or the day after the last record when one exists today or later', () => {
  // defaultArchiveDate(最后一条记录日, 今天, 开始日期)
  assert.equal(defaultArchiveDate(null, '2026-11-07', '2026-11-01'), '2026-11-07');
  assert.equal(defaultArchiveDate('2026-11-06', '2026-11-07', '2026-11-01'), '2026-11-07');
  assert.equal(defaultArchiveDate('2026-11-07', '2026-11-07', '2026-11-01'), '2026-11-08');
  assert.equal(defaultArchiveDate('2026-11-08', '2026-11-07', '2026-11-01'), '2026-11-09'); // 日界改晚，记录落在“明天”
  assert.equal(defaultArchiveDate(null, '2026-11-04', '2026-11-05'), '2026-11-05');       // 日界改晚，今天早于开始日期
  assert.equal(defaultArchiveDate('2026-11-05', '2026-11-04', '2026-11-05'), '2026-11-06');
});
```

`tests/task-service.test.mjs` 追加：

```js
test('a task view carries its last record date', async () => {
  const { tasks, records } = await openServices();
  const id = await tasks.createTask(newTask(countDef(), { activeFrom: '2026-11-01' }));
  assert.equal((await tasks.getTask(id)).lastRecordDate, null);
  await records.setDailyQuantity({ taskId: id, date: '2026-11-03', expected: null }, 100);
  assert.equal((await tasks.getTask(id)).lastRecordDate, '2026-11-03');
});
```

再在 `tests/task-service.test.mjs` 加一例：对每种情况把 `defaultArchiveDate(view.lastRecordDate, today, view.task.activeFrom)` 交给 `archiveTask`，都不被拒（无记录、今天有记录、日界改晚使今天早于开始日期——用 `openServices` 的时钟设凌晨 4 点建任务，再 `settings.setDayStartHour(6)`）。

- [ ] **Step 2: 运行，确认失败**：`node --import ./tests/register-ets.mjs --test tests/daily-rules.test.mjs tests/task-service.test.mjs`

- [ ] **Step 3: 实现**

`TaskRules.ts`（`addDays` 从 `LocalDate` 引入）：

```ts
/**
 * 默认归档日：今天与开始日期中较晚的一天；若那天及以后已有记录，则为最后一条记录的次日。
 * 结果总能通过 checkArchiveDate（不早于开始日期、晚于最后一条记录）。
 */
export function defaultArchiveDate(lastRecordDate: LocalDate | null, today: LocalDate, activeFrom: LocalDate): LocalDate {
  const earliest = activeFrom > today ? activeFrom : today;
  if (lastRecordDate === null || lastRecordDate < earliest) return earliest;
  return addDays(lastRecordDate, 1);
}
```

`TaskService.ts`：`TaskView` 加 `lastRecordDate: LocalDate | null; // 默认归档日由此推出`，`getTask` 用同一次 `recordSpan` 的 `last` 填入。

- [ ] **Step 4: 运行，确认通过**；同跑 `tests/layering.test.mjs`。
- [ ] **Step 5: 提交**：`git commit -m "归档默认生效日规则；任务视图带最后一条记录的日期"`

---

### Task 2: 一次保存的编辑入口 `editTask`

**Files:**
- Modify: `entry/src/main/ets/application/TaskService.ts`
- Test: `tests/task-service.test.mjs`

接口：

```ts
export interface GoalChange {
  goal: GoalInput;
  start: GoalStart;
}

/** 编辑页一次保存的内容；goal、activeFrom 为 null 表示不改。 */
export interface TaskEdit {
  details: TaskDetails;
  activeFrom: LocalDate | null;
  goal: GoalChange | null;
}
```

- [ ] **Step 1: 写失败的测试**（文件末尾；沿用 `countDef`、`newTask`、`goal`、`morningEvening`、`targets`、`violation`）

```js
test('an edit saves details, start date and goal together', async () => {
  const { tasks } = await openServices();
  const id = await tasks.createTask(newTask(countDef(), { activeFrom: '2026-11-03', goal: goal(500) }));
  await tasks.editTask(id, {
    details: { name: '念佛号', unit: '声', longGoal: 1000000, baselineQuantity: 3000 },
    activeFrom: '2026-11-01',
    goal: { goal: goal(800), start: 'TOMORROW' },
  });
  const view = await tasks.getTask(id);
  assert.deepEqual([view.task.definition.name, view.task.definition.longGoal, view.task.definition.baselineQuantity],
    ['念佛号', 1000000, 3000]);
  assert.equal(view.task.activeFrom, '2026-11-01');
  assert.deepEqual(targets(view), [['2026-11-01', 500], ['2026-11-06', 800]]);
});

test('a refused goal change leaves the whole edit unsaved', async () => {
  const { tasks, records } = await openServices();
  const id = await tasks.createTask(newTask(countDef(), { activeFrom: '2026-11-01', goal: morningEvening }));
  const [morning, evening] = (await tasks.getTask(id)).goals[0].subtasks;
  await records.replaceDailySubtasks({ taskId: id, date: '2026-11-05', expected: null },
    [{ key: morning.key, quantity: 200 }, { key: evening.key, quantity: 300 }]);
  const before = await tasks.getTask(id);
  await assert.rejects(tasks.editTask(id, {
    details: { name: '新名字', unit: '声', longGoal: null, baselineQuantity: 0 },
    activeFrom: '2026-10-25',
    goal: { goal: goal(300), start: 'TODAY' }, // 今天已有分项记录，去掉子任务会被拒
  }), violation('RECORDS_INCOMPATIBLE'));
  const after = await tasks.getTask(id);
  assert.deepEqual([after.task, after.goals], [before.task, before.goals]); // 名称、开始日期、目标版本都回滚
});

test('an edit without goal or start date changes only the details', async () => {
  const { tasks } = await openServices();
  const id = await tasks.createTask(newTask(countDef(), { activeFrom: '2026-11-02', goal: goal(500) }));
  await tasks.editTask(id, { details: { name: '念佛', unit: '遍', longGoal: null, baselineQuantity: 0 }, activeFrom: null, goal: null });
  const view = await tasks.getTask(id);
  assert.deepEqual([view.task.definition.unit, view.task.activeFrom, targets(view)], ['遍', '2026-11-02', [['2026-11-02', 500]]]);
});
```

- [ ] **Step 2: 运行，确认失败**（`editTask` 不存在）。

- [ ] **Step 3: 实现**：把 `updateDetails`、`changeActiveFrom`、`changeGoal` 的事务体各抽成一个接收 `tx` 的私有方法（`applyDetails(tx, task, details, nowMs)`、`applyActiveFrom(tx, task, newActiveFrom, today, nowMs)`、`applyGoal(tx, task, goal, effectiveFrom, nowMs)`），三个公开方法改为开事务后调用它们（行为不变，现有用例照过）。`editTask`：

```ts
  /**
   * 编辑页一次保存：详情、开始日期、新目标在同一事务内依次写入，任何一步被拒整笔回滚。
   * 先改开始日期再改目标，目标的生效日检查以新的开始日期为准。顺序通读的使用前进度不在此，走 SequenceService 的预览。
   */
  async editTask(id: string, edit: TaskEdit): Promise<void> {
    const today = await this.settings.today();
    const nowMs = this.clock.epochMs();
    await this.db.transaction(async (tx): Promise<void> => {
      await this.applyDetails(tx, await requireTask(tx, id), edit.details, nowMs);
      if (edit.activeFrom !== null) await this.applyActiveFrom(tx, await requireTask(tx, id), edit.activeFrom, today, nowMs);
      if (edit.goal !== null) {
        const effectiveFrom = edit.goal.start === 'TODAY' ? today : addDays(today, 1);
        await this.applyGoal(tx, await requireTask(tx, id), edit.goal.goal, effectiveFrom, nowMs);
      }
    });
  }
```

（每步前重读 `task`，因为前一步可能改了它；`applyActiveFrom` 在开始日期与原值相同时直接返回。）

- [ ] **Step 4: 运行，确认通过**：`node --import ./tests/register-ets.mjs --test tests/task-service.test.mjs tests/layering.test.mjs`
- [ ] **Step 5: 提交**：`git commit -m "新增编辑日课的一次保存入口 editTask：详情、开始日期与目标同一事务"`

---

### Task 3: 编辑表单模型与新提示

**Files:**
- Create: `entry/src/main/ets/presentation/TaskEditForm.ts`
- Modify: `entry/src/main/ets/presentation/Errors.ts`
- Test: `tests/presentation-task-edit.test.mjs`、`tests/presentation-errors.test.mjs`

模型（字段名实现时可微调，测试照改）：

```ts
export interface EditInitial {
  kind: TaskKind;
  count: TaskForm | null;        // 普通日课与固定品：沿用 TaskForm（presentation/TaskForm.ts）
  sequence: SequenceForm | null; // 顺序通读
  subtaskKeys: (string | null)[]; // 与 count.subtasks 逐行对应，新加的行为 null
  recordCount: number;
}

export function editInitial(view: TaskView, scripture: ScriptureView | null): EditInitial;

export interface EditDraft {          // 页面持有的当前输入
  initial: EditInitial;
  count: TaskForm | null;
  sequence: SequenceForm | null;
  subtaskKeys: (string | null)[];
  goalStart: GoalStart;               // 默认 'TOMORROW'
  unitConfirmed: boolean;
}

export interface EditResult {
  edit: TaskEdit | null;              // 有字段错误或待确认时为 null
  errors: FieldError[];
  unitConfirmLine: string | null;     // 需要确认改单位时的文字；确认后为 null
  showGoalStart: boolean;             // 目标或子任务改动过
}

export function buildTaskEdit(draft: EditDraft, today: LocalDate): EditResult;
export function startDateNote(activeFrom: LocalDate, initialActiveFrom: LocalDate): string | null; // 改了才有：“使用前累计将表示 11月1日 之前的累计”
export function baselineChanged(draft: EditDraft): boolean;        // 顺序通读使用前进度是否改动 → 显示“预览影响”
export function archiveConfirm(name: string, archivedFrom: LocalDate, today: LocalDate, lastRecordDate: LocalDate | null): string;
export function deleteConfirm(name: string): string;
export function editActions(view: TaskView): { archive: boolean; unarchive: boolean; delete: boolean }; // 有归档安排（archivedFrom 非空，不论是否已生效）→ unarchive
export function afterBaselineSaved(draft: EditDraft, baseline: Baseline): EditDraft; // 只更新已保存的使用前进度，其余输入保留
```

- [ ] **Step 1: 写失败的测试**（手写 `TaskView` 对象，不走数据库）。必须覆盖：
  - 普通日课带入：名称、单位、长期目标、使用前累计、开始日期、每日目标与子任务取**最后一个**目标版本、`subtaskKeys` 与行对应。
  - 只改名称：`edit.goal === null`、`edit.activeFrom === null`、`showGoalStart === false`。
  - 改每日目标：`showGoalStart === true`、`edit.goal.start` 跟随 `draft.goalStart`，子任务键原样带回，新加的行 key 为 null。
  - 有记录（`recordCount` 3）时改单位：`edit === null`、`unitConfirmLine === '已有 3 天记录，单位从「声」改为「遍」只改显示，不换算数量'`；`unitConfirmed` 为真后 `edit` 非空。没有记录时改单位不需确认。
  - 改开始日期：`edit.activeFrom` 为新日期；`startDateNote('2026-11-01', '2026-11-03') === '使用前累计将表示 11月1日 之前的累计'`；未改为 null。
  - 顺序通读：只能改名称、每日目标（品）、长期目标（部）、开始日期；`details.unit === null`、`baselineQuantity === 0`；改使用前部数或品时 `baselineChanged` 为真，且不进入 `edit`。
  - 数字解析错误沿用 `TaskForm` 的字段错误文字。
  - `archiveConfirm('拜佛', '2026-11-07', '2026-11-07', null) === '归档「拜佛」？今天起不再出现，历史与统计保留。'`；`('拜佛', '2026-11-08', '2026-11-07', '2026-11-07')` 为 `'今天已有记录，明天起不再出现，历史与统计保留。'`；`('拜佛', '2026-11-09', '2026-11-07', '2026-11-08')` 为 `'11月9日起不再出现，历史与统计保留。'`。
  - `deleteConfirm('拜佛') === '删除「拜佛」？这项日课没有记录，删除后不能恢复。'`
  - `editActions`：`archivedFrom` 为 null→`archive` 真；非 null（已生效或明天起）→`unarchive` 真、`archive` 假；`recordCount === 0`→`delete` 真。
  - 子任务键：带入 [早课(k1), 晚课(k2)]；删掉第一行后 `edit.goal.goal.subtasks` 为 [{key:k2,…}]；中间插一空行不影响键；新增一行同名“早课”键为 null；把“晚课”改名为“晚功课”键仍为 k2。
  - `afterBaselineSaved`：先改名称与目标，再确认基线 → 返回的草稿名称与目标仍是改后的，`baselineChanged` 为假。
  - `archiveConfirm(name, archivedFrom, today, lastRecordDate)`：归档日为今天→“今天起”；归档日为明天且是最后一条记录的次日→“今天已有记录，明天起…”；归档日为明天但没有记录（开始日期在明天）→“明天起不再出现，历史与统计保留。”；其余→“11月9日起不再出现，历史与统计保留。”
  - `Errors.ts`：新增提示上下文 `TASK_EDIT`（编辑、归档、删除、取消归档、排序共用），未识别的失败为“没有保存成功，日课未改动”并可重试，不再落到新建的“日课没有建立”；`HAS_RECORDS`→“这项日课已有记录，只能归档”；`RECORDS_INCOMPATIBLE`→“新目标生效那天已有的分项记录对不上新的子任务。请先改那天的记录，或换一个生效日”；`AFTER_ARCHIVED`（编辑上下文）→“开始日期不能晚于归档日”；`RECORDS_AFTER_ARCHIVE`→“归档日须晚于最后一条记录”；`RECORDS_BEFORE_ACTIVE`→“开始日期不能晚于第一条记录”；`TASK_LIST_CHANGED`→“日课列表刚在别处改过，已重新载入，请再调整一次”。每条都写明原记录未改动（照 `Errors.ts` 现有句式），断言放 `tests/presentation-errors.test.mjs`。

- [ ] **Step 2: 运行，确认失败**：`node --import ./tests/register-ets.mjs --test tests/presentation-task-edit.test.mjs tests/presentation-errors.test.mjs`
- [ ] **Step 3: 实现**：复用 `TaskForm.ts` 的解析（`buildNewTask` 等内部的数字解析与字段错误），不另写一套；把可复用的解析抽成 `TaskForm.ts` 里的导出函数供两边调用。`SubtaskRow` 加 `key: string | null`（新建表单的行为 null），解析时把行的键带进 `SubtaskInput`（新建时仍全为 null，现有用例照过），过滤空行发生在带键之后，不再用平行数组；字段组件的行身份（现有行 `id`）保持不变。日期文字用 `Format.monthDay`。

  另在 `presentation/SequencePanel.ts` 加 `baselineImpactView(preview, scriptureTitle, titles, unit, before: Baseline, after: Baseline): ImpactView`（标题行如取舍所述；`count` 行按受影响天数；各日行与 `impactView` 共用同一行生成函数），测试放 `tests/presentation-sequence-panel.test.mjs`：基线预览 `edit.date` 为 null 时不报错、标题行文字、无记录时 `rows` 为空。`impactView` 不改。
- [ ] **Step 4: 运行，确认通过**；同跑 `tests/presentation-task-form.test.mjs`、`tests/layering.test.mjs`、`tests/font-coverage.test.mjs`。
- [ ] **Step 5: 提交**：`git commit -m "新增编辑日课表单模型：带入当前值、改动对比、改单位确认、归档与删除确认；补齐编辑相关的错误提示"`

---

### Task 4: 日课管理模型

**Files:**
- Create: `entry/src/main/ets/presentation/TaskManage.ts`
- Test: `tests/presentation-task-manage.test.mjs`

```ts
export interface ManageRow { taskId: string; name: string; note: string; canUnarchive: boolean } // note：已归档“11月5日起”，已安排归档“11月8日起归档”，否则空串
export interface ManageModel { active: ManageRow[]; archived: ManageRow[] }
export function manageModel(tasks: TaskRecord[], today: LocalDate): ManageModel;
/** 拖动只改未归档部分的顺序；交给 reorderTasks 的须是全部任务的排列，已归档的按原相对顺序接在后面。 */
export function reorderedIds(tasks: TaskRecord[], activeOrder: string[], today: LocalDate): string[];
export function moveItem(ids: string[], from: number, to: number): string[];
```

- [ ] **Step 1: 写失败的测试**：`manageModel` 按 `sortOrder` 排、按 `isArchivedBy(windowOf(task), today)` 分组；已归档 note 为 `monthDay(archivedFrom) + '起'`、`canUnarchive` 真；归档日在今天之后的留在未归档组，note 为“11月8日起归档”、`canUnarchive` 真；未安排归档的 `canUnarchive` 假；`moveItem(['a','b','c'], 0, 2)` 为 `['b','c','a']`；`reorderedIds` 结果是全部 id 的排列，未归档部分等于 `activeOrder`，已归档按原 `sortOrder` 接在后面。
- [ ] **Step 2–4**：运行失败 → 实现 → 运行通过（同跑 `tests/layering.test.mjs`）。
- [ ] **Step 5: 提交**：`git commit -m "新增日课管理模型：未归档排序、已归档分组与排序结果"`

---

### Task 5: 编辑页

**Files:**
- Create: `entry/src/main/ets/pages/task/TaskEditPage.ets`
- Modify: `entry/src/main/ets/pages/Index.ets`（`task-edit` 目的页，参数为 `{ taskId: string; expandMore: boolean }`）、`entry/src/main/ets/pages/task/CountTaskFields.ets`、`SequenceTaskFields.ets`、`FixedTaskFields.ets`（若需加“编辑模式”参数：隐藏经典与品的选择、显示为只读文字）

- [ ] **Step 1: 页面**：`aboutToAppear` 读 `services.tasks.getTask(id)`（顺序通读与固定品再读 `services.scriptures.getScripture`）与 `services.settings.today()`，`editInitial` 生成初值。标题“编辑日课”，左上返回。字段区复用三种字段组件（带入值、经典与品只读）；`expandMore` 为真时“更多设置”默认展开。`buildTaskEdit` 的结果驱动：字段错误就地显示；`unitConfirmLine` 非空时显示在保存按钮上方，此时保存按钮文字为“仍然保存”；`showGoalStart` 为真时显示“新目标从明天起 / 从今天起”分段选择与“以前的日子不变”。保存调 `services.tasks.editTask`，成功 `stack.pop('edited')`，失败按 `taskErrorField` 归字段或页底显示 `errorMessage`。
  - 顺序通读的“使用前进度”块：`baselineChanged` 为真时块下出现“预览影响”按钮 → 调 `services.sequences.previewBaseline(taskId, baseline)`，模型用 `baselineImpactView`；绘制把 `SequenceSheet.ets` 里影响预览的那段（约第 209 行起）抽成共用组件 `pages/record/ImpactPreview.ets`，记录面板与编辑页都用它（抽出后记录面板的显示不变，`HistoryUi` 定向复测）。“确认调整记录”调 `confirmEdit(preview, reaffirmed)`，成功后用 `afterBaselineSaved` 只更新这一块，其他未保存输入保留；`STALE_PREVIEW` 时重新预览，`ANCHOR_CONFLICT` 与其他失败用 `errorMessage` 显示。不复用 `SequenceSheetFlow`（它绑定某一天的记录）。
  - 底部：保存通栏；其上一行左侧文字按钮“归档”或“取消归档”，从未记录过的右侧再有“删除”（`editActions`）。点后在按钮行上方出确认行（`archiveConfirm(name, date, today, view.lastRecordDate)`，`date = defaultArchiveDate(view.lastRecordDate, today, view.task.activeFrom)`；`deleteConfirm`）与“取消／确认”，确认后调 `archiveTask`、`unarchiveTask`、`deleteTask`，成功 `stack.pop('edited')`。
  - id：`task-form`（沿用，供 `saveTask` 等待）、`task-save`、`task-edit-archive`、`task-edit-unarchive`、`task-edit-delete`、`task-edit-confirm`、`task-goal-start-today`、`task-goal-start-tomorrow`、`task-baseline-preview`。
- [ ] **Step 2: 编译**：`pwsh -File scripts/check.ps1` 通过。

---

### Task 6: 今日页长按菜单

**Files:**
- Modify: `entry/src/main/ets/pages/today/TaskRow.ets`（`@Event onLongPress`）、`entry/src/main/ets/pages/today/TodayPage.ets`

- [ ] **Step 1**：菜单用 `bindContextMenu(构建器, ResponseType.LongPress)`，挂在 `TaskRow` 里可点的那个 `Column`（行主体）上，不挂在外层 `Stack`，叠在右下角的主按钮不触发菜单（样式按 `docs/design/today-longpress.html`）。菜单项：“编辑”“调整顺序”“归档（今后不再出现，历史保留）”。编辑 → `stack.pushPathByName('task-edit', { taskId, expandMore: false })`，返回时（`'edited'`）重读；调整顺序 → `task-manage`，返回时重读；归档 → 菜单内容换成确认行（先 `getTask` 取 `lastRecordDate` 与开始日期，`defaultArchiveDate` 算归档日，`archiveConfirm` 出文字）与“取消／归档”，确认后 `archiveTask` 并重读，失败显示 `errorMessage`。读屏：行的无障碍动作里提供“更多操作”（与长按同一菜单）。真机手动核对：长按松手不打开记录面板、主按钮不误记、滚动列表不弹菜单。id：`today-menu-edit`、`today-menu-order`、`today-menu-archive`、`today-menu-archive-confirm`。
- [ ] **Step 2: 编译**。

---

- **执行时改动（2026-11-07 真机核对）**：菜单内切换成确认行时，系统会把长按菜单直接关掉，归档无法确认。改为菜单内容固定，点“归档”先关菜单，再由今日页用 `showAlertDialog` 弹确认（文字仍由 `archiveConfirm` 生成，按钮“取消／归档”）。另外，导航的出栈回调只在带结果出栈时触发：日课管理页与编辑页的返回箭头和系统返回都改为 `pop('back')`，调用方无条件重读。

### Task 7: 日课管理页

**Files:**
- Create: `entry/src/main/ets/pages/task/TaskManagePage.ets`
- Modify: `entry/src/main/ets/pages/Index.ets`（`task-manage` 目的页）

- [ ] **Step 1**：标题“日课管理”，左上返回。读 `services.tasks.listTasks()` 与 `today`，`manageModel` 生成两组。未归档用 `List > ForEach(按 taskId 作键) > ListItem` 与 `ForEach.onMove`（拖动把手图标在行右侧，`Icon.ets` 新增把手图标只用 M/L 命令）：`onMove` 里先用 `moveItem` 更新页面持有的顺序（显示立即变），再 `reorderTasks(reorderedIds(...))`；保存进行中禁用拖动；失败（`TASK_LIST_CHANGED` 等）提示并重读。`canUnarchive` 的行右侧有“取消归档”文字按钮 → `unarchiveTask` 后重读；已归档分组名称灰色。真机手动核对：拖动后点行进入的是正确日课。行可点进入编辑页。没有已归档时不显示分组。`List` 加 `scrollBar(BarState.Off)`。id：`task-manage-list`、`task-manage-row-<i>`、`task-manage-unarchive-<taskId>`。
- [ ] **Step 2: 编译**。

---

### Task 8: 统计页“设定新目标”

**Files:**
- Modify: `entry/src/main/ets/presentation/StatsSections.ts`（`TaskSection` 加 `newGoalAction: boolean`：达到长期目标的未归档节为真）、`entry/src/main/ets/pages/stats/StatsPage.ets`
- Test: `tests/presentation-stats.test.mjs`

- [ ] **Step 1: 测试先行**：达到长期目标的数量日课与顺序通读 `newGoalAction` 为真，未达到或没有长期目标为假。
- [ ] **Step 2: 实现与绑定**：`reachedText` 下放文字按钮“设定新目标”（id `stats-new-goal-<taskId>`），点后 `task-edit` 并 `expandMore: true`；`StatsPage` 需拿到 `stack`（`Index.ets` 传入），返回后重读。
- [ ] **Step 3: 运行测试并编译**。

---

### Task 9: 设备用例

**Files:**
- Create: `entry/src/ohosTest/ets/test/EditUi.test.ets`
- Modify: `TestAbility.ets`（注册在 `statsUiTests` 之后）、`scripts/device-test.ps1`（`$Expected` 加本套件用例数）、`UiHelpers.ets`（`backToToday` 认出编辑页 `task-edit-*` 与管理页 `task-manage-list`：按返回键即可回到今日；如已能回到则不改）

`describe` 的 `beforeAll` 调 `initializeUiDatabase(context)`（单独跑本套件时由它建测试库），每例开头 `requireTestDatabase()`。每例自己新建所需日课（名称带用例专属后缀），不依赖上一例；按名称滚动定位行（照 `StatsUi.test.ets` 的 `scrollTo`），长按用找到的组件 `longClick()`；不用 `withinComponent`。`UiHelpers.saveTask` 加参数“保存后等待出现的 id”（默认 `today-add`；从统计页进入的编辑等 `stats-days`，从管理页进入的等 `task-manage-list`）。`backToToday` 认出编辑页（`task-form` 存在且有 `task-edit-*`）、管理页（`task-manage-list`）与打开的长按菜单（`today-menu-edit`），逐层按返回直到今日。
- [ ] **`editRenamesAndChangesGoalFromTomorrow`**：新建“编辑-改名用例”目标 500（不记录）；长按 → 编辑；改名为“编辑-改名后”，目标改 800，确认“从明天起”默认选中；保存；今日页该行名称已改，主按钮仍为“按目标记录 500 声”（新目标明天才生效）。
- [ ] **`archiveFromLongPressHidesTheTaskAndShowsItInStats`**：新建未记录的“编辑-归档用例”；长按 → 归档 → 确认行写“今天起不再出现”→ 归档；今日页不再有该行；统计页“已归档”一节有该名称与“起已归档”。
- [ ] **`unarchiveFromTaskManage`**：自建“编辑-取消归档用例”并长按归档：长按任一行 → 调整顺序 → 已归档分组点该项“取消归档”→ 返回今日，该行回来。
- [ ] **`deleteOnlyForTasksWithoutRecords`**：新建“编辑-删除用例”不记录 → 编辑页有“删除”→ 删除确认 → 今日页不再有；再新建一项并记录 → 编辑页没有“删除”。
- [ ] **`newGoalButtonOpensTheEditPage`**：新建长期目标 5 的数量日课、今日记 6 → 统计页该节点“设定新目标”→ 编辑页出现且长期目标一栏可见（值 5）。
- [ ] **`startDateEarlierAllowsBackfill`**（AC-21）：新建“编辑-开始日期用例”（开始日期今天）；编辑页把开始日期改为昨天（照 `HistoryUi.test.ets` 设开始日期的做法），保存；历史页昨天出现该行且按钮为“补记”。
- [ ] 拖动排序只由电脑端 `presentation-task-manage` 覆盖；设备上拖动手势不稳定，留到真机手动核对（Task 10）。
- [ ] **运行**：编译、签名两个目标后只跑本套件：`-s class EditUi`；`UiHelpers` 有改动时再连跑 `TodayUi,HistoryUi,StatsUi,EditUi`。

---

### Task 10: 真机核对与文档

- [ ] **真机测试库手动核对**（`nianji-uitest-manual.db`）：编辑页三种类型的带入值；改单位的确认行；顺序通读改使用前进度的影响预览与确认；日课管理页拖动排序后今日页顺序随之改变；长按菜单的位置与样式对照 `today-longpress.html`；深色模式看一次编辑页与管理页。
- [ ] **产品规划**：P-01 补“默认归档日：今天与开始日期中较晚的一天起；那天及以后已有记录时，从最后一条记录的次日起”与“已安排未生效的归档可取消”；今日页长按菜单写明“调整顺序进入日课管理页”；设置一节写明日课管理是唯一的排序入口；新建与编辑日课的“编辑时”补：目标预填最后一个版本、类型与经典（固定品的品）不能改、顺序通读的使用前进度单独预览并立即写入、改单位只改显示不换算。
- [ ] **技术设计**：[分层与规范入口](../../technical-design.md#分层与规范入口)登记 `TaskService.editTask` 为“编辑日课”的规范入口，写明事务边界：详情、开始日期、目标同一事务，任一步被拒整笔回滚；顺序通读使用前进度的写者仍是 `SequenceService.confirmEdit`，不在此事务内（与 `updateDetails` 等单项方法共用事务内函数）；界面展示规则加“编辑页与日课管理页”一条（模型归 `presentation/TaskEditForm`、`TaskManage`）。
- [ ] **质量与验收**：AC-20（归档界面）、AC-21（删除与提前开始日期后补记）的“界面：待实现”改为 `EditUi.test.ets` 对应用例；新增或更新编辑相关验收行时按现有表格格式。
- [ ] **工作清单**：C5 一条改为“C5a 已完成，C5b（下一个）：设置页与三页齿轮、经典列表与删除未被引用的经典（含正式库里的‘测试经’）、日界时间、关于与隐私、设置里进入日课管理的入口”；删除“有了归档入口后补统计页已归档设备用例”（已由 `archiveFromLongPressHidesTheTaskAndShowsItInStats` 覆盖）；现状改为 C1～C4 与 C5a 已完成。
- [ ] **设计稿**：新增 `docs/design/task-edit.html`、`task-manage.html`（按成品截图对齐，沿用 `design.css`），`index.html` 加链接；跑 `tests/design-colors.test.mjs`、`tests/docs-maintenance.test.mjs`。
- [ ] 完整检查 `scripts/check.ps1`，提交：`git commit -m "新增编辑日课、长按菜单、归档与删除、日课管理页与设定新目标；文档对齐"`（经用户授权后）。
