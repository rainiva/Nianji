# 计划 C1：骨架与今日 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 做出第一版能每天用的界面：启动装配、三个标签、深浅色与霞鹜文楷子集、新建普通日课、今日页卡片与记数圈、数量与子任务记录面板，并在电脑与测试机上验证。

**Architecture:** 页面只摆放与绑定；要显示的文字与界面判断写在新的 `presentation/` 层（纯 `.ts`，电脑上测试，ADR-023）。数据库调用经 `SerialDatabase` 统一排队（ADR-024）。启动时建一次服务，页面从 `appServices()` 取用；保存成功后重读当天视图。字体按 ADR-025 子集化后打包。界面只按右手摆放（ADR-021 修订）。

**Tech Stack:** HarmonyOS SDK 26、ArkUI 状态管理 V2（`@ComponentV2`、`@Local`、`@Param`、`@Event`、`@ObservedV2`、`@Trace`、`@Monitor`）、`@ohos/hypium` 1.0.25 与 `@kit.TestKit` 的 `Driver`、DevEco 自带 Node 24（`node:test`、`node:sqlite`）、Python 3 + fontTools（只用于生成字体子集）、hvigor、hdc。

**范围：** 产品规划的[整体结构](../../product.md#整体结构)、[今日页](../../product.md#今日页)、[记录面板](../../product.md#记录面板)中数量与子任务两种面板、[新建与编辑日课](../../product.md#新建与编辑日课)中的新建普通日课。不包含：顺序通读与固定品（C2）、历史页与自由选品（C3，历史与统计两个标签先只放一句说明）、统计页（C4）、编辑日课、长按菜单、设置页（C5）、智感握姿、左手摆放、字号放大排版与读屏验收（C6）、“从备份恢复”入口（B4）。

**取舍：**
- **界面测试用独立的测试库**（2026-11-06 用户确认）：设备界面测试启动应用时带参数 `nianji.uitestDatabase`，应用只接受 `nianji-uitest` 开头的库名，其余一律用正式库 `nianji.db`。测试前删除测试库。正式记录不受测试影响。
- “按目标记录”在卡片上直接保存，不打开面板；有子任务时把各子项填为各自目标（产品 P-03“全部按目标记录”）。
- 删除数量记录不另加确认：产品规划只为顺序记录规定了确认，数量记录的删除按钮放在远离拇指的一侧。
- 已达标时卡片上已填的记数圈改用金色（产品：金色只表示“已达标”与“超额”），真机上看过再定。
- 读屏把部分填充的圈一律读作“N 圈半”，不足一圈读作“不到 1 圈”（产品示例：320/500 读作“6 圈半”）。
- 历史页、统计页、长按菜单、设置入口在 C1 不出现；“＋”菜单只有“新建日课”，C3 加“自由选品”。
- 卡片的类型只处理数量任务；遇到顺序任务抛错（C1 的界面建不出顺序任务，C2 实现）。

**待修订（暂停执行）：** 2026-11-06 用户指出还没有逐屏界面设计图，决定先用 impeccable 画完全部页面（设计稿提交到 `docs/design/`），再按设计稿重写 Task 4、5 的页面代码。同日 Codex 只读审查一轮，下列意见随重写一并处理：
1. Task 6 设备并发用例：`savedTotal` 直接入队，排在保存之前，实得 `total 0`；并发阶段只断言都成功，保存完成后再单独断言累计。
2. Task 4.2 今日页 `pushPathByName(..., null, 回调)` 不匹配任何重载（第二个参数须为 `Object`）。
3. Task 4.2 记数圈：内外两层 `ForEach` 以位置为 key 复用节点，高度读的是回调里的旧值；改为读当前 `this.circles` 或拆成接收 `@Param fill` 的小组件，并在设备上验证空→满→清空的动画。
4. 界面测试库只在 `onCreate` 选定；应用已在运行时重启走 `onNewWant`，测试参数不生效，可能写进正式库。测试须先保证冷启动，并在任何写入前确认实际用的是测试库，否则中止。
5. 记录面板打开时固定任务与日期；回到前台跨日时关闭或按新日期重开面板，补跨日用例。
6. `accessibilityLevel('no-hide-descendants')` 会把节点本身一起隐藏；读屏整句挂到可聚焦的外层，只隐藏装饰性的圈。
7. 界面测试输入后未收起键盘、展开更多设置后未滚动；用 `pressBack()`、`scrollSearch()` 保证控件可见再点。
8. AC-37 的设备守护不成立（用例记的是全部按目标）；补“只记早课”并检查分段状态，否则不登记。
9. 字体覆盖测试只查清单不查字体；读取生成字体的 cmap 确认每个字都有字形且字体可解析。

同日用户确认的规则变更，重写时加入：
10. 记数圈整除优先（产品规划“视觉方向”）：`circleUnit`、`dailyCircles`、`subtaskCircles` 按新规则改写，`tests/count-circles.test.mjs` 先改成新规则的失败用例；卡片小字在不能整除时写“末圈 N 声”。
11. 今日页的顺序通读按今日目标品数画圈（与数量同一换算），本轮进度用文字；`sequentialCircles` 只留给统计页。
12. 今日页改为“记数台账”构图，“＋”与设置齿轮在页头右上角（不浮动）；页面按 `docs/design/` 的设计稿实现。
13. 已记录的行不放主按钮（行尾灰色箭头，点整行打开面板）：`taskCard` 的 `primaryLabel`、`primaryAction` 对已记录行为空，测试相应改写；“未记录”用次要灰色；金色拆为 `gold-text` 与 `gold-fill`，控件边框用 `control`（色值见 `docs/design/design.css`）。

**执行约定：**
- 代码由 Codex（`codex:codex-rescue`）按步骤编写，主会话审查 diff 并运行验证。页面代码（`.ets`）以编译通过为准：计划中的页面代码若编译报 ArkTS 语法错误，做最小修改让它编译，并在汇报中列出与计划不同的地方；不改业务含义。
- Windows PowerShell 5.1 按系统编码读取无 BOM 的 UTF-8，`.ps1` 只写 ASCII 且保持 CRLF 换行。单独运行加载生产 `.ts` 的测试须带 `--import ./tests/register-ets.mjs`；受限沙箱里报 `spawn EPERM` 时追加 `--test-isolation=none`，不改脚本。下文 `node` 指 `D:\Apps\DevEco Studio\tools\node\node.exe`。
- `domain/`、`application/`、`presentation/` 的 `.ts` 写法贴近 ArkTS：不用对象展开与解构、对象字面量有声明类型（不用属性简写）、不用 `any`、箭头函数标注返回类型。测试文件（`.mjs`）不受此限。
- 设备测试在已连接的测试机上运行（签名已配置）；`hdc list targets` 为空时先 `hdc tconn <上次的地址>` 重连。每次改代码后重新签名两个目标。
- 提交钩子拒绝存在未暂存修改或未跟踪文件的提交。开始执行前本计划文件已单独提交；每个 Task 提交前用 `git status --short` 确认工作区只剩该 Task 列出的文件。

---

## 文件结构

| 文件 | 职责 |
|---|---|
| `entry/src/main/ets/application/SerialDatabase.ts`（新） | 让全部数据库调用依次执行 |
| `entry/src/main/ets/domain/Stats.ts`（改） | 新增 `totalAfterSave` |
| `entry/src/main/ets/application/StatsService.ts`（改） | 新增 `savedTotal` |
| `entry/src/main/ets/application/DatabaseSetup.ts`（改） | 正式库名与测试库名的选择 `databaseNameFor` |
| `entry/src/main/ets/presentation/Format.ts`（新） | 日期、数字、数量的显示格式 |
| `entry/src/main/ets/presentation/TodayView.ts`（新） | 今日页页头与日课卡片的显示模型、“按目标记录”的写入内容 |
| `entry/src/main/ets/presentation/RecordPanel.ts`（新） | 记录面板的文案、输入解析、预填与切换提示 |
| `entry/src/main/ets/presentation/Errors.ts`（新） | 错误对应的提示文字 |
| `entry/src/main/ets/presentation/TaskForm.ts`（新） | 新建日课表单的解析、实时提示与错误归属字段 |
| `entry/src/main/ets/infrastructure/SystemClock.ets`（新） | 系统时钟 |
| `entry/src/main/ets/infrastructure/Feedback.ets`（新） | 保存成功的震动、是否减少动效 |
| `entry/src/main/ets/infrastructure/AppServices.ets`（新） | 启动装配、取用服务、回到前台的信号 |
| `entry/src/main/ets/entryability/EntryAbility.ets`（改） | 启动服务、回到前台发信号 |
| `entry/src/main/ets/pages/Index.ets`（改） | 启动等待与失败页、字体注册、导航与三个标签 |
| `entry/src/main/ets/pages/Theme.ets`（新） | 字体名与尺寸常量 |
| `entry/src/main/ets/pages/today/*.ets`（新） | 今日页、日课卡片、记数圈、莲花、记录面板 |
| `entry/src/main/ets/pages/task/TaskCreatePage.ets`（新） | 新建普通日课 |
| `entry/src/main/resources/base/element/color.json`（改）、`dark/element/color.json`（新） | 浅色与深色色值 |
| `entry/src/main/resources/rawfile/fonts/`（新） | 字体子集与 OFL 许可证 |
| `entry/src/main/module.json5`（改） | 声明震动权限 |
| `品牌/subset_font.py`（新）、`品牌/字体子集.txt`（新，生成） | 生成字体子集与所收字符清单 |
| `tests/serial-database.test.mjs`、`tests/presentation-*.test.mjs`、`tests/font-coverage.test.mjs`（新） | 电脑端测试 |
| `tests/layering.test.mjs`、`scripts/check.ps1`（改） | `presentation/` 的分层守护与类型检查 |
| `entry/src/ohosTest/ets/test/TodayUi.test.ets`（新）、`Services.test.ets`、`TestAbility.ets`、`scripts/device-test.ps1`（改） | 设备用例 17 → 20 |

---

### Task 1: 数据层补充：排队、保存后累计、测试库

三部分各自先写失败的测试再实现；全部通过后一起检查、提交。

#### 1.1 数据库调用统一排队

**Files:**
- Create: `entry/src/main/ets/application/SerialDatabase.ts`
- Modify: `entry/src/main/ets/application/SqlPort.ts`
- Test: `tests/serial-database.test.mjs`

- [ ] **Step 1: 写失败的测试**

Create `tests/serial-database.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { SerialDatabase } from '../entry/src/main/ets/application/SerialDatabase.ts';
import { DailyRecordService } from '../entry/src/main/ets/application/DailyRecordService.ts';
import { DayQueryService } from '../entry/src/main/ets/application/DayQueryService.ts';
import { SettingsService } from '../entry/src/main/ets/application/SettingsService.ts';
import { StatsService } from '../entry/src/main/ets/application/StatsService.ts';
import { TaskService } from '../entry/src/main/ets/application/TaskService.ts';
import { fixedClock, openPreparedDatabase, sequenceIds } from './support/fixture.mjs';

function gate() {
  let open;
  const opened = new Promise(resolve => { open = resolve; });
  return { opened, open };
}

function servicesOn(db) {
  const ids = sequenceIds();
  const clock = fixedClock();
  const settings = new SettingsService(db, clock);
  return {
    settings,
    tasks: new TaskService(db, ids, clock, settings),
    records: new DailyRecordService(db, ids, clock, settings),
    days: new DayQueryService(db, settings),
    stats: new StatsService(db, settings),
  };
}

const chant = {
  definition: {
    kind: 'COUNT', name: '念佛', unit: '声', scriptureId: null, fixedChapterId: null,
    baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null,
  },
  activeFrom: '2026-11-05', goal: { dailyTarget: 500, subtasks: [] }, newScripture: null,
};

test('the bare database refuses a transaction started while another is open', async () => {
  const db = await openPreparedDatabase();
  const first = gate();
  const running = db.transaction(async () => { await first.opened; return 1; });
  await assert.rejects(db.transaction(async () => 2), /Nested transactions/);
  first.open();
  assert.equal(await running, 1);
});

test('calls through SerialDatabase run one after another in the order they were made', async () => {
  const db = new SerialDatabase(await openPreparedDatabase());
  const order = [];
  const first = gate();
  const writing = db.transaction(async tx => {
    order.push('first starts');
    await first.opened;
    await tx.run("INSERT INTO app_meta(key, value) VALUES ('probe', '1')");
    order.push('first ends');
  });
  const reading = db.query("SELECT value FROM app_meta WHERE key = 'probe'").then(rows => { order.push('query'); return rows; });
  const last = db.transaction(async () => { order.push('last'); });
  first.open();
  assert.deepEqual(await reading, [{ value: '1' }]);
  await Promise.all([writing, last]);
  assert.deepEqual(order, ['first starts', 'first ends', 'query', 'last']);
});

test('a failed call does not hold up the calls after it', async () => {
  const db = new SerialDatabase(await openPreparedDatabase());
  const failing = db.transaction(async () => { throw new Error('INJECTED'); });
  const after = db.query("SELECT COUNT(*) AS n FROM task");
  await assert.rejects(failing, /INJECTED/);
  assert.deepEqual(await after, [{ n: 0 }]);
});

test('page calls made at the same time all succeed through SerialDatabase', async () => {
  const bare = servicesOn(await openPreparedDatabase());
  const taskId = await bare.tasks.createTask(chant);
  const target = { taskId, date: '2026-11-05', expected: null };
  const clash = await Promise.allSettled([bare.days.dayView('2026-11-05'), bare.records.setDailyQuantity(target, 500)]);
  assert.ok(clash.some(result => result.status === 'rejected'), 'without the queue one of the calls fails');

  const serial = servicesOn(new SerialDatabase(await openPreparedDatabase()));
  const id = await serial.tasks.createTask(chant);
  const [view, , stats] = await Promise.all([
    serial.days.dayView('2026-11-05'),
    serial.records.setDailyQuantity({ taskId: id, date: '2026-11-05', expected: null }, 500),
    serial.stats.overview(),
  ]);
  assert.equal(view.tasks[0].actual, null);
  assert.equal(stats.tasks[0].total, 500);
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `node --import ./tests/register-ets.mjs --test tests/serial-database.test.mjs`
Expected: FAIL，找不到 `SerialDatabase.ts`。

- [ ] **Step 3: 实现**

Create `entry/src/main/ets/application/SerialDatabase.ts`:

```ts
/**
 * 让全部数据库调用依次执行：数据库同一时刻只允许一个事务（含只读的短事务），同时发出时第二个会失败（ADR-024）。
 * 包在数据库端口外面，页面因而不必自己安排先后。服务不得在事务回调里再经本对象调用数据库，否则互相等待；
 * 事务内一律用回调收到的 tx。
 */
import type { SqlDatabase, SqlExecutor, SqlRow, SqlValue } from './SqlPort';

export class SerialDatabase implements SqlDatabase {
  private readonly inner: SqlDatabase;
  private tail: Promise<void> = Promise.resolve();

  constructor(inner: SqlDatabase) {
    this.inner = inner;
  }

  run(sql: string, args: SqlValue[] = []): Promise<void> {
    return this.enqueue((): Promise<void> => this.inner.run(sql, args));
  }

  update(sql: string, args: SqlValue[] = []): Promise<number> {
    return this.enqueue((): Promise<number> => this.inner.update(sql, args));
  }

  query(sql: string, args: SqlValue[] = []): Promise<SqlRow[]> {
    return this.enqueue((): Promise<SqlRow[]> => this.inner.query(sql, args));
  }

  transaction<T>(work: (tx: SqlExecutor) => Promise<T>): Promise<T> {
    return this.enqueue((): Promise<T> => this.inner.transaction(work));
  }

  // 前一个调用结束（成功或失败）后才开始下一个；失败只交给发起它的调用方。
  private enqueue<T>(call: () => Promise<T>): Promise<T> {
    const result = this.tail.then(call);
    this.tail = result.then((): void => {}, (): void => {});
    return result;
  }
}
```

In `entry/src/main/ets/application/SqlPort.ts` replace

```ts
   * 同一时刻只能有一个事务，只读的视图与顺序预览也在事务里读，调用方须串行。
```

with

```ts
   * 同一时刻只能有一个事务，只读的视图与顺序预览也在事务里读；应用经 SerialDatabase 统一排队（ADR-024）。
```

- [ ] **Step 4: 运行，确认通过**

Run: `node --import ./tests/register-ets.mjs --test tests/serial-database.test.mjs`
Expected: PASS，4 项。

#### 1.2 保存后累计

**Files:**
- Modify: `entry/src/main/ets/domain/Stats.ts`、`entry/src/main/ets/application/StatsService.ts`
- Test: `tests/daily-rules.test.mjs`、`tests/stats-service.test.mjs`

- [ ] **Step 1: 写失败的测试**

In `tests/daily-rules.test.mjs` replace

```js
import { countTotal, practiceDayStats, todaySummary } from '../entry/src/main/ets/domain/Stats.ts';
```

with

```js
import { countTotal, practiceDayStats, todaySummary, totalAfterSave } from '../entry/src/main/ets/domain/Stats.ts';
```

Append to `tests/daily-rules.test.mjs`:

```js
test('the total after saving swaps that day\'s saved amount for the new one', () => {
  assert.equal(totalAfterSave(12000, 320, 700), 12380);
  assert.equal(totalAfterSave(12000, null, 500), 12500);
  assert.equal(totalAfterSave(12000, 320, null), 11680);
  assert.equal(totalAfterSave(0, null, null), 0);
});
```

Append to `tests/stats-service.test.mjs`:

```js
test('a count task\'s saved total matches the statistics page', async () => {
  const services = await openServices();
  const { records, stats } = services;
  const chant = await create(services, countDef({ baselineQuantity: 1000 }), '2026-11-01', goal(500));
  await records.setDailyQuantity(at(chant, '2026-11-01'), 320);
  await records.setDailyQuantity(at(chant, '2026-11-02'), 500);
  assert.equal(await stats.savedTotal(chant), 1820);
  assert.equal((await stats.overview()).tasks[0].total, 1820);
  const lotus = await scripture(services, '法华经', '品', lotusTitles);
  const reading = await create(services, sequentialDef({ scriptureId: lotus.id }));
  await assert.rejects(stats.savedTotal(reading), /Sequential/);
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `node --import ./tests/register-ets.mjs --test tests/daily-rules.test.mjs tests/stats-service.test.mjs`
Expected: FAIL，`totalAfterSave` 未导出、`stats.savedTotal is not a function`。

- [ ] **Step 3: 实现**

Append to `entry/src/main/ets/domain/Stats.ts`:

```ts
/**
 * 记录面板保存前显示的累计：已保存累计里，把这一天已保存的量换成拟保存的量。
 * savedDay 为这天已保存的实际量，没有记录为 null；newDay 为保存后这天的实际量，保存后不再有记录（删除、全填 0）为 null。
 */
export function totalAfterSave(savedTotal: number, savedDay: number | null, newDay: number | null): number {
  return savedTotal - (savedDay ?? 0) + (newDay ?? 0);
}
```

In `entry/src/main/ets/application/StatsService.ts` replace

```ts
import { windowOf } from './TaskService';
```

with

```ts
import { requireTask, windowOf } from './TaskService';
```

and replace

```ts
  /** 统计页的全部数据（已保存的记录）。整份在一个短事务里读完。 */
```

with

```ts
  /**
   * 一项数量日课（含固定品）已保存的累计：使用前累计加各日实际量，与 overview 的 total 同一算法。
   * 记录面板据此用 totalAfterSave 换算“保存后累计”。顺序任务按部数统计，不适用。
   */
  async savedTotal(taskId: string): Promise<number> {
    return this.db.transaction(async (tx): Promise<number> => {
      const task = await requireTask(tx, taskId);
      if (task.definition.kind === 'SEQUENTIAL') throw new Error('Sequential tasks count books, not a quantity total');
      return countTotal(task.definition.baselineQuantity, actualsOf(await loadTask(tx, task)));
    });
  }

  /** 统计页的全部数据（已保存的记录）。整份在一个短事务里读完。 */
```

- [ ] **Step 4: 运行，确认通过**

Run: `node --import ./tests/register-ets.mjs --test tests/daily-rules.test.mjs tests/stats-service.test.mjs`
Expected: PASS。

#### 1.3 正式库与界面测试库

**Files:**
- Modify: `entry/src/main/ets/application/DatabaseSetup.ts`、`entry/src/main/ets/infrastructure/RdbDatabase.ets`
- Test: `tests/database-setup.test.mjs`

- [ ] **Step 1: 写失败的测试**

In `tests/database-setup.test.mjs`, add `databaseNameFor, DATABASE_NAME, UITEST_DATABASE_PARAM` to the existing import from `../entry/src/main/ets/application/DatabaseSetup.ts`（保留原有导入名）. Append:

```js
test('only nianji-uitest database names are accepted from a launch parameter', () => {
  assert.equal(UITEST_DATABASE_PARAM, 'nianji.uitestDatabase');
  assert.equal(databaseNameFor(null), DATABASE_NAME);
  assert.equal(DATABASE_NAME, 'nianji.db');
  assert.equal(databaseNameFor('nianji-uitest.db'), 'nianji-uitest.db');
  assert.equal(databaseNameFor('nianji-uitest-2.db'), 'nianji-uitest-2.db');
  for (const other of ['nianji.db', 'other.db', 'nianji-uitest.db.bak', '../nianji-uitest.db', 'nianji-uitest/x.db', '']) {
    assert.equal(databaseNameFor(other), DATABASE_NAME, other);
  }
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `node --import ./tests/register-ets.mjs --test tests/database-setup.test.mjs`
Expected: FAIL，`databaseNameFor` 未导出。

- [ ] **Step 3: 实现**

In `entry/src/main/ets/application/DatabaseSetup.ts`, after the line `import type { SqlDatabase } from './SqlPort';` insert:

```ts

/** 正式数据库文件名。 */
export const DATABASE_NAME: string = 'nianji.db';
/** 设备界面测试启动应用时用这个参数指定另一个数据库文件，正式记录不受测试影响。 */
export const UITEST_DATABASE_PARAM: string = 'nianji.uitestDatabase';
const UITEST_DATABASE_PATTERN: RegExp = /^nianji-uitest[a-z0-9-]*\.db$/;

/** 启动参数里的库名只接受 nianji-uitest 开头的测试库；没有或不合规时用正式数据库。 */
export function databaseNameFor(requested: string | null): string {
  return requested !== null && UITEST_DATABASE_PATTERN.test(requested) ? requested : DATABASE_NAME;
}
```

In `entry/src/main/ets/infrastructure/RdbDatabase.ets` replace

```ts
import type { SqlDatabase, SqlExecutor, SqlRow, SqlValue } from '../application/SqlPort';

export const DATABASE_NAME: string = 'nianji.db';
```

with

```ts
import type { SqlDatabase, SqlExecutor, SqlRow, SqlValue } from '../application/SqlPort';
import { DATABASE_NAME } from '../application/DatabaseSetup';
```

- [ ] **Step 4: 运行，确认通过**

Run: `node --import ./tests/register-ets.mjs --test tests/database-setup.test.mjs`
Expected: PASS。

- [ ] **收尾 1：快速检查**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick`
Expected: `check.ps1 passed`。

- [ ] **收尾 2：提交**

```bash
git add entry/src/main/ets/application/SerialDatabase.ts entry/src/main/ets/application/SqlPort.ts tests/serial-database.test.mjs entry/src/main/ets/domain/Stats.ts entry/src/main/ets/application/StatsService.ts tests/daily-rules.test.mjs tests/stats-service.test.mjs entry/src/main/ets/application/DatabaseSetup.ts entry/src/main/ets/infrastructure/RdbDatabase.ets tests/database-setup.test.mjs
git commit -m "数据层补充：数据库调用统一排队、保存后累计、界面测试用独立的测试库"
```

---

### Task 2: presentation 层

五部分各自先写失败的测试再实现；全部通过后一起检查、提交。

#### 2.1 presentation 层的守护与显示格式

**Files:**
- Modify: `tests/layering.test.mjs`、`scripts/check.ps1`
- Create: `entry/src/main/ets/presentation/Format.ts`
- Test: `tests/presentation-format.test.mjs`

- [ ] **Step 1: 写失败的测试**

In `tests/layering.test.mjs` replace

```js
const ALLOWED = { domain: ['domain'], application: ['domain', 'application'] };
const PURE = new Set(['domain', 'application']);
```

with

```js
const ALLOWED = {
  domain: ['domain'], application: ['domain', 'application'], presentation: ['domain', 'application', 'presentation'],
};
const PURE = new Set(['domain', 'application', 'presentation']);
```

In the test `'the checker reports each kind of violation'` replace

```js
    for (const dir of ['domain', 'application', 'infrastructure', 'pages']) mkdirSync(join(root, dir));
```

with

```js
    for (const dir of ['domain', 'application', 'presentation', 'infrastructure', 'pages']) mkdirSync(join(root, dir));
    writeFileSync(join(root, 'presentation', 'V.ts'), "import { c } from '../infrastructure/C';\nimport { y } from '@kit.ArkUI';\n");
```

and replace its expected list

```js
    assert.deepEqual(layerViolations(root).sort(), [
      'application/B.ts: application imports infrastructure',
      'domain/A.ts: domain imports application',
      'domain/A.ts: domain imports platform module @kit.ArkUI',
      'infrastructure/C.ets: infrastructure imports pages',
    ]);
```

with

```js
    assert.deepEqual(layerViolations(root).sort(), [
      'application/B.ts: application imports infrastructure',
      'domain/A.ts: domain imports application',
      'domain/A.ts: domain imports platform module @kit.ArkUI',
      'infrastructure/C.ets: infrastructure imports pages',
      'presentation/V.ts: presentation imports infrastructure',
      'presentation/V.ts: presentation imports platform module @kit.ArkUI',
    ]);
```

Create `tests/presentation-format.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { amount, grouped, localDate, monthDay, weekday } from '../entry/src/main/ets/presentation/Format.ts';

test('dates read as month and day with the weekday', () => {
  assert.equal(monthDay('2026-11-04'), '11月4日');
  assert.equal(monthDay('2026-01-31'), '1月31日');
  assert.equal(weekday('2026-11-06'), '周五');
  assert.equal(weekday('2026-11-08'), '周日');
  assert.equal(localDate(2026, 3, 9), '2026-03-09');
});

test('numbers are grouped by thousands and carry the unit', () => {
  assert.equal(grouped(7), '7');
  assert.equal(grouped(1000), '1,000');
  assert.equal(grouped(1234567), '1,234,567');
  assert.equal(amount(12380, '声'), '12,380 声');
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `node --import ./tests/register-ets.mjs --test tests/layering.test.mjs tests/presentation-format.test.mjs`
Expected: FAIL：分层检查少报 `presentation/V.ts` 两条；找不到 `Format.ts`。

- [ ] **Step 3: 实现**

Create `entry/src/main/ets/presentation/Format.ts`:

```ts
/**
 * 显示格式：日期读作“11月4日”“周三”，数字按千分位，数量带单位。只做格式，不含业务规则。
 */
import type { LocalDate } from '../domain/LocalDate';

const WEEKDAYS: string[] = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function parts(date: LocalDate): number[] {
  return date.split('-').map((part: string): number => Number(part));
}

export function monthDay(date: LocalDate): string {
  const values = parts(date);
  return `${values[1]}月${values[2]}日`;
}

export function weekday(date: LocalDate): string {
  const values = parts(date);
  return WEEKDAYS[new Date(Date.UTC(values[0], values[1] - 1, values[2])).getUTCDay()];
}

/** 年月日拼成修习日字符串；日期选择器的结果用。 */
export function localDate(year: number, month: number, day: number): LocalDate {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function grouped(value: number): string {
  const digits = String(Math.abs(value));
  let out = '';
  for (let i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 === 0) out += ',';
    out += digits[i];
  }
  return value < 0 ? `-${out}` : out;
}

export function amount(value: number, unit: string): string {
  return `${grouped(value)} ${unit}`;
}
```

In `scripts/check.ps1` replace

```powershell
  Write-Host '==> tsc --noEmit (domain, application)'
```

with

```powershell
  Write-Host '==> tsc --noEmit (domain, application, presentation)'
```

and replace

```powershell
  $pure = Get-ChildItem -Path 'entry/src/main/ets/domain', 'entry/src/main/ets/application' -Filter '*.ts' -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName }
```

with

```powershell
  $pure = Get-ChildItem -Path 'entry/src/main/ets/domain', 'entry/src/main/ets/application', 'entry/src/main/ets/presentation' -Filter '*.ts' -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName }
```

（`check.ps1` 保持 ASCII 与 CRLF。）

- [ ] **Step 4: 运行，确认通过**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick`
Expected: `check.ps1 passed`，类型检查一行写着 `(domain, application, presentation)`。

#### 2.2 今日页的页头与日课卡片

**Files:**
- Create: `entry/src/main/ets/presentation/TodayView.ts`
- Test: `tests/presentation-today.test.mjs`

- [ ] **Step 1: 写失败的测试**

Create `tests/presentation-today.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { taskCard, targetRecord, todayHeader } from '../entry/src/main/ets/presentation/TodayView.ts';

const task = (changes = {}) => ({
  taskId: 't1', name: '念佛', kind: 'COUNT', unit: '声', archived: false, target: 500, subtasks: [],
  mode: null, actual: null, status: 'NOT_RECORDED', version: null, sequence: null, ...changes,
});
const morningEvening = (morning, evening) => [
  { key: 'a', name: '早课', target: 200, actual: morning },
  { key: 'b', name: '晚课', target: 300, actual: evening },
];
const view = (summary, tasks = [task()]) => ({ date: '2026-11-06', tasks, freeDays: [], summary });
const at = (day, hour, minute) => ({ year: 2026, month: 11, day, hour, minute });
const ten = fill => Array.from({ length: 10 }, (_, i) => Math.max(0, Math.min(1, Math.round((fill - i) * 100) / 100)));

test('the header shows the date, the overview line and the lotus state', () => {
  const header = todayHeader(view({ recorded: 2, total: 4, reached: 1, targeted: 3 }), at(6, 10, 5));
  assert.deepEqual(header, {
    title: '今日日课', dateText: '11月6日 周五', hint: null,
    summaryLine: '已记录 2/4 · 达标 1/3', lotus: 'PARTIAL', lotusLabel: '今天已有记录',
  });
  assert.equal(todayHeader(view({ recorded: 0, total: 2, reached: 0, targeted: 1 }), at(6, 10, 5)).lotus, 'EMPTY');
  const full = todayHeader(view({ recorded: 2, total: 3, reached: 2, targeted: 2 }), at(6, 10, 5));
  assert.deepEqual([full.lotus, full.lotusLabel], ['FULL', '今天有目标的日课全部达标']);
  const untargeted = todayHeader(view({ recorded: 1, total: 1, reached: 0, targeted: 0 }), at(6, 10, 5));
  assert.deepEqual([untargeted.summaryLine, untargeted.lotus], ['已记录 1/1', 'PARTIAL']);
  const empty = todayHeader(view({ recorded: 0, total: 0, reached: 0, targeted: 0 }, []), at(6, 10, 5));
  assert.deepEqual([empty.summaryLine, empty.lotus, empty.lotusLabel], [null, null, null]);
});

test('before the day start the header says the time still counts for the previous day', () => {
  assert.equal(todayHeader(view({ recorded: 0, total: 1, reached: 0, targeted: 1 }), at(7, 1, 20)).hint, '凌晨 1:20 · 仍记为 11月6日');
  assert.equal(todayHeader(view({ recorded: 0, total: 1, reached: 0, targeted: 1 }), at(7, 0, 5)).hint, '凌晨 0:05 · 仍记为 11月6日');
});

test('an unrecorded task with a goal offers recording the goal', () => {
  assert.deepEqual(taskCard(task()), {
    taskId: 't1', name: '念佛', plate: '每圈 50 · 目标 500 声',
    circles: { segments: [{ startIndex: 0, fills: ten(0) }], overflowText: null, gold: false },
    valueText: '未记录', detailText: null, primaryLabel: '按目标记录 500 声', primaryAction: 'RECORD_TARGET',
    accessibilityText: '进度 0 圈，共 10 圈，未记录，目标 500 声',
  });
});

test('a recorded task reads its progress as one sentence', () => {
  const card = taskCard(task({ mode: 'DIRECT', actual: 320, status: 'RECORDED', version: { id: 'r', revision: 1 } }));
  assert.deepEqual(card.circles.segments, [{ startIndex: 0, fills: ten(6.4) }]);
  assert.deepEqual([card.valueText, card.primaryLabel, card.primaryAction], ['320 声', '修改', 'OPEN_PANEL']);
  assert.equal(card.accessibilityText, '进度 6 圈半，共 10 圈，320 声，目标 500 声');
  const small = taskCard(task({ mode: 'DIRECT', actual: 10, status: 'RECORDED' }));
  assert.equal(small.accessibilityText, '进度不到 1 圈，共 10 圈，10 声，目标 500 声');
});

test('going over the goal fills every circle in gold and marks the excess without adding circles', () => {
  const card = taskCard(task({ mode: 'DIRECT', actual: 700, status: 'REACHED' }));
  assert.deepEqual(card.circles, { segments: [{ startIndex: 0, fills: ten(10) }], overflowText: '超 200', gold: true });
  assert.equal(card.valueText, '700 声 · 已达标');
  assert.equal(card.accessibilityText, '进度 10 圈，共 10 圈，700 声，目标 500 声，超 200 声');
});

test('a task without a goal draws no circles', () => {
  const recorded = taskCard(task({ target: null, mode: 'DIRECT', actual: 320, status: 'RECORDED' }));
  assert.deepEqual([recorded.plate, recorded.circles, recorded.valueText, recorded.primaryLabel], [null, null, '320 声', '修改']);
  assert.equal(recorded.accessibilityText, '320 声，未设目标');
  const fresh = taskCard(task({ target: null }));
  assert.deepEqual([fresh.primaryLabel, fresh.primaryAction, fresh.accessibilityText], ['记录', 'OPEN_PANEL', '未记录，未设目标']);
});

test('subtask circles are split by each part\'s goal', () => {
  const card = taskCard(task({ subtasks: morningEvening(200, null), mode: 'SUBTASK', actual: 200, status: 'RECORDED' }));
  assert.deepEqual(card.circles.segments, [{ startIndex: 0, fills: [1, 1, 1, 1] }, { startIndex: 4, fills: [0, 0, 0, 0, 0, 0] }]);
  assert.equal(card.detailText, '早课 200 · 晚课 未填');
  assert.equal(card.accessibilityText, '进度 4 圈，共 10 圈，200 声，目标 500 声');
  const direct = taskCard(task({ subtasks: morningEvening(null, null), mode: 'DIRECT', actual: 450, status: 'RECORDED' }));
  assert.deepEqual([direct.circles.segments.length, direct.detailText], [1, '直接填总量']);
  assert.equal(taskCard(task({ subtasks: morningEvening(null, null) })).detailText, null);
});

test('large goals keep ten circles and group the numbers', () => {
  const card = taskCard(task({ target: 30000 }));
  assert.equal(card.plate, '每圈 3,000 · 目标 30,000 声');
  assert.equal(card.primaryLabel, '按目标记录 30,000 声');
});

test('sequential cards are not part of this plan', () => {
  assert.throws(() => taskCard(task({ kind: 'SEQUENTIAL' })), /Sequential/);
});

test('recording the goal sets the total, or every part to its own goal', () => {
  assert.deepEqual(targetRecord(task()), { mode: 'DIRECT', quantity: 500, values: [] });
  assert.deepEqual(targetRecord(task({ subtasks: morningEvening(null, null) })), {
    mode: 'SUBTASK', quantity: 500, values: [{ key: 'a', quantity: 200 }, { key: 'b', quantity: 300 }],
  });
  assert.throws(() => targetRecord(task({ target: null })), /goal/);
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `node --import ./tests/register-ets.mjs --test tests/presentation-today.test.mjs`
Expected: FAIL，找不到 `TodayView.ts`。

- [ ] **Step 3: 实现**

Create `entry/src/main/ets/presentation/TodayView.ts`:

```ts
/**
 * 今日页的显示模型：页头（日期、日界提示、概览、三档莲花）与每张日课卡片（名牌、记数圈、数值、主按钮、读屏整句）。
 * 记数圈换算用 domain/CountCircles，页面只按这里的结果绘制。
 */
import type { DayTask, DayView, SubtaskLine } from '../application/DayQueryService';
import type { SubtaskValue } from '../application/DailyRecordService';
import { dailyCircles, subtaskCircles, type CircleSegment, type DailyCircles } from '../domain/CountCircles';
import { practiceDate } from '../domain/LocalDate';
import { amount, grouped, monthDay, weekday } from './Format';

/** 本机时钟读数，含分钟；只用于显示日界提示。 */
export interface ClockReading {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

export type LotusState = 'EMPTY' | 'PARTIAL' | 'FULL';

export interface TodayHeader {
  title: string;
  dateText: string;
  hint: string | null;          // 尚未到日界时间时提示仍记为前一天
  summaryLine: string | null;   // 没有日课时为 null
  lotus: LotusState | null;
  lotusLabel: string | null;    // 莲花的读屏文字
}

export interface CircleRow {
  startIndex: number; // 本段第一个圈在整组里的序号，填充动画按它错开
  fills: number[];    // 每圈填充比例 0..1，保留两位小数
}

export interface CardCircles {
  segments: CircleRow[];
  overflowText: string | null; // “超 200”
  gold: boolean;               // 已达标时已填的圈用金色
}

export type CardAction = 'RECORD_TARGET' | 'OPEN_PANEL';

export interface CardModel {
  taskId: string;
  name: string;
  plate: string | null;        // “每圈 50 · 目标 500 声”；没有目标为 null
  circles: CardCircles | null; // 没有目标不画圈
  valueText: string;
  detailText: string | null;   // 子项分值或“直接填总量”
  primaryLabel: string;
  primaryAction: CardAction;
  accessibilityText: string;
}

/** 卡片上“按目标记录”要写入的内容：数量写 quantity，有子任务时写 values。 */
export interface TargetRecord {
  mode: 'DIRECT' | 'SUBTASK';
  quantity: number;
  values: SubtaskValue[];
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function lotusOf(recorded: number, reached: number, targeted: number): LotusState {
  if (recorded === 0) return 'EMPTY';
  return targeted > 0 && reached === targeted ? 'FULL' : 'PARTIAL';
}

const LOTUS_LABELS: Map<LotusState, string> = new Map<LotusState, string>([
  ['EMPTY', '今天还没有记录'],
  ['PARTIAL', '今天已有记录'],
  ['FULL', '今天有目标的日课全部达标'],
]);

export function todayHeader(view: DayView, now: ClockReading): TodayHeader {
  const calendar = practiceDate({ year: now.year, month: now.month, day: now.day, hour: now.hour }, 0);
  const hint = calendar === view.date ? null : `凌晨 ${now.hour}:${pad2(now.minute)} · 仍记为 ${monthDay(view.date)}`;
  const summary = view.summary;
  let summaryLine: string | null = null;
  let lotus: LotusState | null = null;
  if (view.tasks.length > 0) {
    summaryLine = summary.targeted > 0
      ? `已记录 ${summary.recorded}/${summary.total} · 达标 ${summary.reached}/${summary.targeted}`
      : `已记录 ${summary.recorded}/${summary.total}`;
    lotus = lotusOf(summary.recorded, summary.reached, summary.targeted);
  }
  const header: TodayHeader = {
    title: '今日日课', dateText: `${monthDay(view.date)} ${weekday(view.date)}`, hint: hint,
    summaryLine: summaryLine, lotus: lotus, lotusLabel: lotus === null ? null : LOTUS_LABELS.get(lotus) as string,
  };
  return header;
}

function circlesOf(task: DayTask, target: number): DailyCircles {
  if (task.subtasks.length > 0 && task.mode !== 'DIRECT') {
    return subtaskCircles(
      task.subtasks.map((line: SubtaskLine): number => line.target),
      task.subtasks.map((line: SubtaskLine): number | null => line.actual));
  }
  return dailyCircles(target, task.actual);
}

function rowsOf(circles: DailyCircles): CircleRow[] {
  const rows: CircleRow[] = [];
  let start = 0;
  circles.segments.forEach((segment: CircleSegment): void => {
    const fills: number[] = [];
    for (let i = 0; i < segment.circles; i++) fills.push(Math.round(Math.max(0, Math.min(1, segment.filled - i)) * 100) / 100);
    const row: CircleRow = { startIndex: start, fills: fills };
    rows.push(row);
    start += segment.circles;
  });
  return rows;
}

// 带前导空格，拼成“进度 6 圈半”“进度不到 1 圈”。
function circleWords(filled: number): string {
  if (filled === Math.floor(filled)) return ` ${filled} 圈`;
  if (filled < 1) return '不到 1 圈';
  return ` ${Math.floor(filled)} 圈半`;
}

function spoken(task: DayTask, circles: DailyCircles | null): string {
  const value = task.actual === null ? '未记录' : amount(task.actual, task.unit);
  if (task.target === null || circles === null) return `${value}，未设目标`;
  let total = 0;
  let filled = 0;
  circles.segments.forEach((segment: CircleSegment): void => {
    total += segment.circles;
    filled += segment.filled;
  });
  const excess = circles.overflow > 0 ? `，超 ${amount(circles.overflow, task.unit)}` : '';
  return `进度${circleWords(Math.round(filled * 100) / 100)}，共 ${total} 圈，${value}，目标 ${amount(task.target, task.unit)}${excess}`;
}

function detailOf(task: DayTask): string | null {
  if (task.subtasks.length === 0 || task.mode === null) return null;
  if (task.mode === 'DIRECT') return '直接填总量';
  return task.subtasks.map((line: SubtaskLine): string => `${line.name} ${line.actual === null ? '未填' : grouped(line.actual)}`).join(' · ');
}

export function taskCard(task: DayTask): CardModel {
  if (task.kind === 'SEQUENTIAL') throw new Error('Sequential task cards arrive in plan C2');
  const target = task.target;
  const circles = target === null ? null : circlesOf(task, target);
  const reached = task.status === 'REACHED';
  let valueText = '未记录';
  if (task.actual !== null) valueText = reached ? `${amount(task.actual, task.unit)} · 已达标` : amount(task.actual, task.unit);
  let primaryLabel = '记录';
  let primaryAction: CardAction = 'OPEN_PANEL';
  if (task.actual !== null) {
    primaryLabel = '修改';
  } else if (target !== null) {
    primaryLabel = `按目标记录 ${amount(target, task.unit)}`;
    primaryAction = 'RECORD_TARGET';
  }
  let cardCircles: CardCircles | null = null;
  if (circles !== null) {
    const built: CardCircles = {
      segments: rowsOf(circles), overflowText: circles.overflow > 0 ? `超 ${grouped(circles.overflow)}` : null, gold: reached,
    };
    cardCircles = built;
  }
  const card: CardModel = {
    taskId: task.taskId,
    name: task.name,
    plate: circles === null || target === null ? null : `每圈 ${grouped(circles.unit)} · 目标 ${amount(target, task.unit)}`,
    circles: cardCircles,
    valueText: valueText,
    detailText: detailOf(task),
    primaryLabel: primaryLabel,
    primaryAction: primaryAction,
    accessibilityText: spoken(task, circles),
  };
  return card;
}

/** 卡片主按钮“按目标记录”：没有子任务写目标总量，有子任务把各子项填为各自目标。 */
export function targetRecord(task: DayTask): TargetRecord {
  const target = task.target;
  if (target === null) throw new Error('Recording the goal needs a daily goal');
  const values = task.subtasks.map((line: SubtaskLine): SubtaskValue => {
    const value: SubtaskValue = { key: line.key, quantity: line.target };
    return value;
  });
  const record: TargetRecord = { mode: values.length > 0 ? 'SUBTASK' : 'DIRECT', quantity: target, values: values };
  return record;
}
```

- [ ] **Step 4: 运行，确认通过**

Run: `node --import ./tests/register-ets.mjs --test tests/presentation-today.test.mjs`
Expected: PASS，10 项。

#### 2.3 记录面板的文案与输入

**Files:**
- Create: `entry/src/main/ets/presentation/RecordPanel.ts`
- Test: `tests/presentation-record-panel.test.mjs`

- [ ] **Step 1: 写失败的测试**

Create `tests/presentation-record-panel.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  afterSaveText, clearLabel, panelPrefill, panelTitle, parseQuantity, quantitySaveAction, subtaskSaveAction, subtaskSum,
  subtaskValues, switchWarning, targetShortcut
} from '../entry/src/main/ets/presentation/RecordPanel.ts';

const today = '2026-11-06';
const task = (changes = {}) => ({
  taskId: 't1', name: '念佛', kind: 'COUNT', unit: '声', archived: false, target: 500, subtasks: [],
  mode: null, actual: null, status: 'NOT_RECORDED', version: null, sequence: null, ...changes,
});
const lines = (morning, evening) => [
  { key: 'a', name: '早课', target: 200, actual: morning },
  { key: 'b', name: '晚课', target: 300, actual: evening },
];

test('the panel title names the day and says it records the day\'s total', () => {
  assert.equal(panelTitle('2026-11-06'), '11月6日 · 当天累计总量');
});

test('quantities must be positive whole numbers; zero is not a record', () => {
  assert.deepEqual(parseQuantity(''), { value: null, error: null });
  assert.deepEqual(parseQuantity(' 700 '), { value: 700, error: null });
  assert.deepEqual(parseQuantity('7.5'), { value: null, error: '请填写整数' });
  assert.deepEqual(parseQuantity('-3'), { value: null, error: '请填写整数' });
  assert.deepEqual(parseQuantity('0'), { value: null, error: '0 不算记录；要清空请点删除' });
  assert.deepEqual(parseQuantity('99999999999999999999'), { value: null, error: '数字太大' });
});

test('the save button states the result, today or the chosen day', () => {
  assert.deepEqual(quantitySaveAction(today, today, parseQuantity('700'), '声'), { label: '将今日设为 700 声', enabled: true });
  assert.deepEqual(quantitySaveAction('2026-11-04', today, parseQuantity('700'), '声'), { label: '将11月4日设为 700 声', enabled: true });
  assert.deepEqual(quantitySaveAction(today, today, parseQuantity(''), '声'), { label: '填写数量后保存', enabled: false });
  assert.equal(clearLabel(today, today), '删除今日记录');
  assert.equal(clearLabel('2026-11-04', today), '删除11月4日的记录');
  assert.equal(targetShortcut(500), '按目标 500');
});

test('the total after saving replaces the day\'s saved amount', () => {
  assert.equal(afterSaveText(12000, 320, 700, '声'), '保存后累计 12,380 声');
  assert.equal(afterSaveText(12000, 320, null, '声'), '保存后累计 11,680 声');
});

test('subtask parts add up, empty parts count as zero, and all zeros clear the day', () => {
  assert.deepEqual(subtaskSum(['200', '', '120']), { total: 320, error: null });
  assert.deepEqual(subtaskSum(['2x', '1']), { total: 1, error: '请填写整数' });
  assert.deepEqual(subtaskSaveAction(today, today, subtaskSum(['200', '120']), '声', false), { label: '将今日设为 320 声', enabled: true });
  assert.deepEqual(subtaskSaveAction(today, today, subtaskSum(['0', '']), '声', true), { label: '删除今日记录', enabled: true });
  assert.deepEqual(subtaskSaveAction(today, today, subtaskSum(['', '']), '声', false), { label: '填写数量后保存', enabled: false });
  assert.deepEqual(subtaskSaveAction(today, today, subtaskSum(['2x']), '声', true), { label: '填写数量后保存', enabled: false });
  assert.deepEqual(subtaskValues(lines(null, null), ['200', '']), [{ key: 'a', quantity: 200 }, { key: 'b', quantity: 0 }]);
});

test('switching away from what the day already holds warns first', () => {
  assert.equal(switchWarning('SUBTASK', 'DIRECT', today, today), '切换会替换今天已填的分项');
  assert.equal(switchWarning('DIRECT', 'SUBTASK', today, today), '切换会替换今天已填的总量');
  assert.equal(switchWarning('SUBTASK', 'DIRECT', '2026-11-04', today), '切换会替换这天已填的分项');
  assert.equal(switchWarning(null, 'DIRECT', today, today), null);
  assert.equal(switchWarning('SUBTASK', 'SUBTASK', today, today), null);
});

test('the panel opens prefilled with what the day already holds', () => {
  assert.deepEqual(panelPrefill(task()), { mode: 'DIRECT', quantityText: '', subtaskTexts: [] });
  assert.deepEqual(panelPrefill(task({ mode: 'DIRECT', actual: 320 })), { mode: 'DIRECT', quantityText: '320', subtaskTexts: [] });
  assert.deepEqual(panelPrefill(task({ subtasks: lines(null, null) })), { mode: 'SUBTASK', quantityText: '', subtaskTexts: ['', ''] });
  assert.deepEqual(panelPrefill(task({ subtasks: lines(200, null), mode: 'SUBTASK', actual: 200 })), {
    mode: 'SUBTASK', quantityText: '', subtaskTexts: ['200', ''],
  });
  assert.deepEqual(panelPrefill(task({ subtasks: lines(null, null), mode: 'DIRECT', actual: 450 })), {
    mode: 'DIRECT', quantityText: '450', subtaskTexts: ['', ''],
  });
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `node --import ./tests/register-ets.mjs --test tests/presentation-record-panel.test.mjs`
Expected: FAIL，找不到 `RecordPanel.ts`。

- [ ] **Step 3: 实现**

Create `entry/src/main/ets/presentation/RecordPanel.ts`:

```ts
/**
 * 数量与子任务记录面板的文案与输入：按钮写结果（“将今日设为 700 声”），输入解析为正整数，
 * 保存后累计按拟保存的值换算，切换填写方式前提示会替换已有内容。写入一律经 DailyRecordService。
 */
import type { DayTask, RecordMode, SubtaskLine } from '../application/DayQueryService';
import type { SubtaskValue } from '../application/DailyRecordService';
import type { LocalDate } from '../domain/LocalDate';
import { totalAfterSave } from '../domain/Stats';
import { amount, grouped, monthDay } from './Format';

export type EntryMode = 'DIRECT' | 'SUBTASK';

export interface ParsedQuantity {
  value: number | null; // 可保存的正整数；空或有误为 null
  error: string | null;
}

export interface SubtaskSum {
  total: number;
  error: string | null;
}

export interface SaveAction {
  label: string;
  enabled: boolean;
}

export interface PanelPrefill {
  mode: EntryMode;
  quantityText: string;
  subtaskTexts: string[];
}

const WAITING_LABEL: string = '填写数量后保存';

function dayName(date: LocalDate, today: LocalDate): string {
  return date === today ? '今日' : monthDay(date);
}

export function panelTitle(date: LocalDate): string {
  return `${monthDay(date)} · 当天累计总量`;
}

export function parseQuantity(text: string): ParsedQuantity {
  const trimmed = text.trim();
  let parsed: ParsedQuantity = { value: null, error: null };
  if (trimmed === '') return parsed;
  if (!/^\d+$/.test(trimmed)) {
    parsed = { value: null, error: '请填写整数' };
  } else if (!Number.isSafeInteger(Number(trimmed))) {
    parsed = { value: null, error: '数字太大' };
  } else if (Number(trimmed) === 0) {
    parsed = { value: null, error: '0 不算记录；要清空请点删除' };
  } else {
    parsed = { value: Number(trimmed), error: null };
  }
  return parsed;
}

export function quantitySaveAction(date: LocalDate, today: LocalDate, parsed: ParsedQuantity, unit: string): SaveAction {
  const value = parsed.value;
  const action: SaveAction = value === null
    ? { label: WAITING_LABEL, enabled: false }
    : { label: `将${dayName(date, today)}设为 ${amount(value, unit)}`, enabled: true };
  return action;
}

export function clearLabel(date: LocalDate, today: LocalDate): string {
  return date === today ? '删除今日记录' : `删除${monthDay(date)}的记录`;
}

export function targetShortcut(target: number): string {
  return `按目标 ${grouped(target)}`;
}

/** savedDay 为这天已保存的量（没有记录为 null），newDay 为保存后这天的量（保存后不再有记录为 null）。 */
export function afterSaveText(savedTotal: number, savedDay: number | null, newDay: number | null, unit: string): string {
  return `保存后累计 ${amount(totalAfterSave(savedTotal, savedDay, newDay), unit)}`;
}

/** 子项的空格算 0；有一项不是整数就报错，合计只加能解析的项。 */
export function subtaskSum(texts: string[]): SubtaskSum {
  let total = 0;
  let error: string | null = null;
  for (const text of texts) {
    const trimmed = text.trim();
    if (trimmed === '') continue;
    if (!/^\d+$/.test(trimmed) || !Number.isSafeInteger(Number(trimmed))) {
      error = '请填写整数';
      continue;
    }
    total += Number(trimmed);
  }
  const sum: SubtaskSum = { total: total, error: error };
  return sum;
}

/** 各子项全为 0 时，已有记录的保存即删除这天的记录，没有记录则不可保存。 */
export function subtaskSaveAction(date: LocalDate, today: LocalDate, sum: SubtaskSum, unit: string, hasRecord: boolean): SaveAction {
  let action: SaveAction = { label: WAITING_LABEL, enabled: false };
  if (sum.error === null && sum.total > 0) action = { label: `将${dayName(date, today)}设为 ${amount(sum.total, unit)}`, enabled: true };
  else if (sum.error === null && hasRecord) action = { label: clearLabel(date, today), enabled: true };
  return action;
}

/** 按当日配置的子项顺序给出各项的量；调用前 subtaskSum 已确认没有错误。 */
export function subtaskValues(lines: SubtaskLine[], texts: string[]): SubtaskValue[] {
  return lines.map((line: SubtaskLine, index: number): SubtaskValue => {
    const trimmed = (texts[index] ?? '').trim();
    const value: SubtaskValue = { key: line.key, quantity: trimmed === '' ? 0 : Number(trimmed) };
    return value;
  });
}

/** 这天已有另一种方式的记录时，切换前提示保存会替换它；没有记录或方式相同为 null。 */
export function switchWarning(existing: RecordMode | null, to: EntryMode, date: LocalDate, today: LocalDate): string | null {
  const day = date === today ? '今天' : '这天';
  if (existing === 'SUBTASK' && to === 'DIRECT') return `切换会替换${day}已填的分项`;
  if (existing === 'DIRECT' && to === 'SUBTASK') return `切换会替换${day}已填的总量`;
  return null;
}

/** 打开面板时的预填：有子任务且这天不是直接填总量时用分项，其余用总量。 */
export function panelPrefill(task: DayTask): PanelPrefill {
  const subtaskMode = task.subtasks.length > 0 && task.mode !== 'DIRECT';
  const prefill: PanelPrefill = {
    mode: subtaskMode ? 'SUBTASK' : 'DIRECT',
    quantityText: task.mode === 'DIRECT' && task.actual !== null ? String(task.actual) : '',
    subtaskTexts: task.subtasks.map((line: SubtaskLine): string => line.actual === null ? '' : String(line.actual)),
  };
  return prefill;
}
```

- [ ] **Step 4: 运行，确认通过**

Run: `node --import ./tests/register-ets.mjs --test tests/presentation-record-panel.test.mjs`
Expected: PASS，7 项。

#### 2.4 错误提示

**Files:**
- Create: `entry/src/main/ets/presentation/Errors.ts`
- Test: `tests/presentation-errors.test.mjs`

- [ ] **Step 1: 写失败的测试**

Create `tests/presentation-errors.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { errorMessage } from '../entry/src/main/ets/presentation/Errors.ts';
import { RuleViolation } from '../entry/src/main/ets/domain/DailyRecord.ts';

const rule = code => new RuleViolation(code, 'internal message');

test('record errors say what went wrong, that the record is unchanged, and what to do', () => {
  assert.equal(errorMessage(rule('STALE_RECORD'), 'RECORD'), '这条记录刚在别处更新过，原记录未改动。请关闭面板重新打开核对');
  assert.equal(errorMessage(rule('FUTURE_DATE'), 'RECORD'), '不能记录未来的日期，原记录未改动');
  assert.equal(errorMessage(rule('UNKNOWN_SUBTASK'), 'RECORD'), '这天的子任务设置已经变了，原记录未改动。请关闭面板重新打开');
});

test('task errors name the field problem, including a start date in the future', () => {
  assert.equal(errorMessage(rule('EMPTY_NAME'), 'TASK'), '请填写名称');
  assert.equal(errorMessage(rule('FUTURE_DATE'), 'TASK'), '开始日期不能晚于今天');
});

test('unexpected failures fall back to a safe general message', () => {
  assert.equal(errorMessage(rule('SOMETHING_NEW'), 'RECORD'), '没有保存成功，原记录未改动。请重试');
  assert.equal(errorMessage(new Error('disk I/O error'), 'TASK'), '没有保存成功，日课没有建立。请重试');
  assert.equal(errorMessage(new Error('disk I/O error'), 'LOAD'), '没有读取成功，记录没有改动。请重试');
  assert.equal(errorMessage(rule('STALE_RECORD'), 'LOAD'), '没有读取成功，记录没有改动。请重试');
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `node --import ./tests/register-ets.mjs --test tests/presentation-errors.test.mjs`
Expected: FAIL，找不到 `Errors.ts`。

- [ ] **Step 3: 实现**

Create `entry/src/main/ets/presentation/Errors.ts`:

```ts
/**
 * 错误对应的提示：写明问题、原记录是否受影响和下一步（产品“状态与无障碍”）。
 * 只收录 C1 的界面能触发的错误码；其余错误一律给出不会误导的通用提示。
 */
import { RuleViolation } from '../domain/DailyRecord';

/** RECORD：保存或删除日记录；TASK：新建日课（返回字段级的问题）；LOAD：读取页面数据。 */
export type ErrorContext = 'RECORD' | 'TASK' | 'LOAD';

const RECORD_MESSAGES: Map<string, string> = new Map<string, string>([
  ['STALE_RECORD', '这条记录刚在别处更新过，原记录未改动。请关闭面板重新打开核对'],
  ['FUTURE_DATE', '不能记录未来的日期，原记录未改动'],
  ['INVALID_DATE', '日期无效，原记录未改动'],
  ['BEFORE_ACTIVE', '这一天早于日课的开始日期，原记录未改动。之前的数量请记在“使用前累计”'],
  ['AFTER_ARCHIVED', '这项日课在这一天已归档，原记录未改动'],
  ['INVALID_QUANTITY', '数量须是正整数，原记录未改动。要清空请点删除'],
  ['UNKNOWN_SUBTASK', '这天的子任务设置已经变了，原记录未改动。请关闭面板重新打开'],
  ['TASK_NOT_FOUND', '这项日课已不存在，原记录未改动。请回到今日页刷新'],
]);

const TASK_MESSAGES: Map<string, string> = new Map<string, string>([
  ['EMPTY_NAME', '请填写名称'],
  ['EMPTY_UNIT', '请填写单位'],
  ['INVALID_GOAL', '每日目标须是正整数；设了子任务时，各子项须有名称、目标是正整数，且合计等于每日目标'],
  ['INVALID_LONG_GOAL', '长期目标须是正整数，或留空'],
  ['INVALID_BASELINE', '使用前累计须是 0 或正整数'],
  ['FUTURE_DATE', '开始日期不能晚于今天'],
  ['INVALID_DATE', '开始日期无效'],
]);

const FALLBACKS: Map<ErrorContext, string> = new Map<ErrorContext, string>([
  ['RECORD', '没有保存成功，原记录未改动。请重试'],
  ['TASK', '没有保存成功，日课没有建立。请重试'],
  ['LOAD', '没有读取成功，记录没有改动。请重试'],
]);

export function errorMessage(error: Error, context: ErrorContext): string {
  const fallback = FALLBACKS.get(context) as string;
  if (!(error instanceof RuleViolation) || context === 'LOAD') return fallback;
  const messages = context === 'RECORD' ? RECORD_MESSAGES : TASK_MESSAGES;
  return messages.get((error as RuleViolation).code) ?? fallback;
}
```

- [ ] **Step 4: 运行，确认通过**

Run: `node --import ./tests/register-ets.mjs --test tests/presentation-errors.test.mjs`
Expected: PASS，3 项。

#### 2.5 新建日课表单

**Files:**
- Create: `entry/src/main/ets/presentation/TaskForm.ts`
- Test: `tests/presentation-task-form.test.mjs`

- [ ] **Step 1: 写失败的测试**

Create `tests/presentation-task-form.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  UNIT_CHOICES, buildNewTask, duplicateNameHint, startDateText, subtaskSumHint, taskErrorField
} from '../entry/src/main/ets/presentation/TaskForm.ts';
import { errorMessage } from '../entry/src/main/ets/presentation/Errors.ts';
import { openServices } from './support/fixture.mjs';

const form = (changes = {}) => ({
  name: '念佛', unit: '声', dailyTarget: '500', longGoal: '', baseline: '', activeFrom: '2026-11-05', subtasks: [], ...changes,
});
const rows = (...pairs) => pairs.map(([name, target]) => ({ name, target }));

test('the unit shortcuts are the four common units', () => {
  assert.deepEqual(UNIT_CHOICES, ['声', '遍', '部', '次']);
});

test('a filled form becomes the new task the service expects', () => {
  assert.deepEqual(buildNewTask(form()), {
    task: {
      definition: {
        kind: 'COUNT', name: '念佛', unit: '声', scriptureId: null, fixedChapterId: null,
        baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null,
      },
      activeFrom: '2026-11-05', goal: { dailyTarget: 500, subtasks: [] }, newScripture: null,
    },
    errors: [],
  });
  const full = buildNewTask(form({
    longGoal: '1000000', baseline: '12000', subtasks: rows(['早课', '200'], ['', ''], ['晚课', '300']),
  }));
  assert.equal(full.task.definition.longGoal, 1000000);
  assert.equal(full.task.definition.baselineQuantity, 12000);
  assert.deepEqual(full.task.goal, { dailyTarget: 500, subtasks: [{ key: null, name: '早课', target: 200 }, { key: null, name: '晚课', target: 300 }] });
  assert.equal(buildNewTask(form({ dailyTarget: '' })).task.goal.dailyTarget, null);
});

test('numbers that are not whole numbers are pointed out on their field', () => {
  assert.deepEqual(buildNewTask(form({ dailyTarget: 'abc' })), { task: null, errors: [{ field: 'dailyTarget', message: '请填写整数' }] });
  assert.deepEqual(buildNewTask(form({ baseline: '-1', longGoal: '1.5' })).errors, [
    { field: 'longGoal', message: '请填写整数' }, { field: 'baseline', message: '请填写整数' },
  ]);
  assert.deepEqual(buildNewTask(form({ subtasks: rows(['早课', '']) })).errors, [{ field: 'subtasks', message: '子项目标请填写整数' }]);
});

test('the subtask line checks the sum against the daily goal as the user types', () => {
  assert.equal(subtaskSumHint('500', rows(['早课', '200'], ['晚课', '250'])), '子项合计 450，还差 50');
  assert.equal(subtaskSumHint('500', rows(['早课', '300'], ['晚课', '300'])), '子项合计 600，多了 100');
  assert.equal(subtaskSumHint('500', rows(['早课', '200'], ['晚课', '300'])), '子项合计 500，与每日目标一致');
  assert.equal(subtaskSumHint('', rows(['早课', '200'])), '设子任务须先填每日目标');
  assert.equal(subtaskSumHint('500', rows(['', ''])), null);
});

test('a duplicate name is allowed but pointed out', () => {
  assert.equal(duplicateNameHint(' 念佛 ', ['念佛', '拜佛']), '已有同名日课「念佛」，仍可保存');
  assert.equal(duplicateNameHint('经行', ['念佛']), null);
  assert.equal(duplicateNameHint('  ', ['念佛']), null);
});

test('the start date reads as a day, marked when it is today', () => {
  assert.equal(startDateText('2026-11-06', '2026-11-06'), '11月6日（今天）');
  assert.equal(startDateText('2026-10-01', '2026-11-06'), '10月1日');
});

test('the service decides the business rules and its errors land on the right field', async () => {
  const { tasks } = await openServices();
  await tasks.createTask(buildNewTask(form({ subtasks: rows(['早课', '200'], ['晚课', '300']) })).task);
  assert.equal((await tasks.listTasks()).length, 1);
  const cases = [
    [form({ dailyTarget: '0' }), 'dailyTarget'],
    [form({ subtasks: rows(['早课', '200'], ['晚课', '250']) }), 'subtasks'],
    [form({ name: '  ' }), 'name'],
    [form({ unit: '' }), 'unit'],
    [form({ activeFrom: '2026-11-06' }), 'activeFrom'],
  ];
  for (const [input, field] of cases) {
    const error = await tasks.createTask(buildNewTask(input).task).then(() => null, failure => failure);
    assert.ok(error, field);
    assert.equal(taskErrorField(error, input.subtasks.length > 0), field);
    assert.notEqual(errorMessage(error, 'TASK'), '没有保存成功，日课没有建立。请重试', field);
  }
  assert.equal(taskErrorField(new Error('disk'), false), null);
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `node --import ./tests/register-ets.mjs --test tests/presentation-task-form.test.mjs`
Expected: FAIL，找不到 `TaskForm.ts`。

- [ ] **Step 3: 实现**

Create `entry/src/main/ets/presentation/TaskForm.ts`:

```ts
/**
 * 新建普通日课表单：把输入的文字解析成 TaskService.createTask 的参数，并给出实时提示（子项合计、同名）。
 * 这里只做文字到数字的解析；名称、单位、目标与子项合计、开始日期等业务规则由服务判定，
 * 服务报出的错误由 taskErrorField 归到对应字段就地显示。
 */
import type { NewTask, SubtaskInput } from '../application/TaskService';
import { RuleViolation } from '../domain/DailyRecord';
import type { LocalDate } from '../domain/LocalDate';
import type { TaskDefinition } from '../domain/TaskRules';
import { grouped, monthDay } from './Format';

export const UNIT_CHOICES: string[] = ['声', '遍', '部', '次'];

export interface SubtaskRow {
  name: string;
  target: string;
}

export interface TaskForm {
  name: string;
  unit: string;
  dailyTarget: string; // 空为不设
  longGoal: string;    // 空为不设
  baseline: string;    // 使用前累计，空为 0
  activeFrom: LocalDate;
  subtasks: SubtaskRow[];
}

export type TaskField = 'name' | 'unit' | 'dailyTarget' | 'longGoal' | 'baseline' | 'activeFrom' | 'subtasks';

export interface FieldError {
  field: TaskField;
  message: string;
}

export interface FormResult {
  task: NewTask | null; // 有解析错误时为 null
  errors: FieldError[];
}

const NOT_WHOLE: string = '请填写整数';

// 空为 null；不是非负整数为 undefined。
function parseOptional(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  if (!/^\d+$/.test(trimmed) || !Number.isSafeInteger(Number(trimmed))) return undefined;
  return Number(trimmed);
}

function filledRows(rows: SubtaskRow[]): SubtaskRow[] {
  return rows.filter((row: SubtaskRow): boolean => row.name.trim() !== '' || row.target.trim() !== '');
}

function fieldError(field: TaskField, message: string): FieldError {
  const error: FieldError = { field: field, message: message };
  return error;
}

export function buildNewTask(form: TaskForm): FormResult {
  const errors: FieldError[] = [];
  const dailyTarget = parseOptional(form.dailyTarget);
  if (dailyTarget === undefined) errors.push(fieldError('dailyTarget', NOT_WHOLE));
  const longGoal = parseOptional(form.longGoal);
  if (longGoal === undefined) errors.push(fieldError('longGoal', NOT_WHOLE));
  const baseline = parseOptional(form.baseline);
  if (baseline === undefined) errors.push(fieldError('baseline', NOT_WHOLE));
  const subtasks: SubtaskInput[] = [];
  let subtaskError = false;
  for (const row of filledRows(form.subtasks)) {
    const target = parseOptional(row.target);
    if (target === undefined || target === null) {
      subtaskError = true;
      continue;
    }
    const input: SubtaskInput = { key: null, name: row.name, target: target };
    subtasks.push(input);
  }
  if (subtaskError) errors.push(fieldError('subtasks', '子项目标请填写整数'));
  if (errors.length > 0) {
    const failed: FormResult = { task: null, errors: errors };
    return failed;
  }
  const definition: TaskDefinition = {
    kind: 'COUNT', name: form.name, unit: form.unit, scriptureId: null, fixedChapterId: null,
    baselineQuantity: baseline === null || baseline === undefined ? 0 : baseline, baselineBooks: 0, baselineProgress: 0,
    longGoal: longGoal === undefined ? null : longGoal,
  };
  const task: NewTask = {
    definition: definition,
    activeFrom: form.activeFrom,
    goal: { dailyTarget: dailyTarget === undefined ? null : dailyTarget, subtasks: subtasks },
    newScripture: null,
  };
  const result: FormResult = { task: task, errors: [] };
  return result;
}

/** 子项逐行实时核对：“子项合计 450，还差 50”。没有填子项为 null。 */
export function subtaskSumHint(dailyTarget: string, rows: SubtaskRow[]): string | null {
  const filled = filledRows(rows);
  if (filled.length === 0) return null;
  const target = parseOptional(dailyTarget);
  if (target === null || target === undefined) return '设子任务须先填每日目标';
  let sum = 0;
  filled.forEach((row: SubtaskRow): void => {
    const value = parseOptional(row.target);
    if (value !== null && value !== undefined) sum += value;
  });
  if (sum < target) return `子项合计 ${grouped(sum)}，还差 ${grouped(target - sum)}`;
  if (sum > target) return `子项合计 ${grouped(sum)}，多了 ${grouped(sum - target)}`;
  return `子项合计 ${grouped(sum)}，与每日目标一致`;
}

/** 同名允许但提示。 */
export function duplicateNameHint(name: string, existing: string[]): string | null {
  const trimmed = name.trim();
  if (trimmed === '') return null;
  return existing.some((other: string): boolean => other.trim() === trimmed) ? `已有同名日课「${trimmed}」，仍可保存` : null;
}

export function startDateText(activeFrom: LocalDate, today: LocalDate): string {
  return activeFrom === today ? `${monthDay(activeFrom)}（今天）` : monthDay(activeFrom);
}

/** 服务拒绝新建时，错误该显示在哪个字段；不属于任何字段为 null（显示在保存按钮上方）。 */
export function taskErrorField(error: Error, hasSubtasks: boolean): TaskField | null {
  if (!(error instanceof RuleViolation)) return null;
  const code = (error as RuleViolation).code;
  if (code === 'EMPTY_NAME') return 'name';
  if (code === 'EMPTY_UNIT') return 'unit';
  if (code === 'INVALID_GOAL') return hasSubtasks ? 'subtasks' : 'dailyTarget';
  if (code === 'INVALID_LONG_GOAL') return 'longGoal';
  if (code === 'INVALID_BASELINE') return 'baseline';
  if (code === 'FUTURE_DATE' || code === 'INVALID_DATE') return 'activeFrom';
  return null;
}
```

- [ ] **Step 4: 运行，确认通过**

Run: `node --import ./tests/register-ets.mjs --test tests/presentation-task-form.test.mjs`
Expected: PASS，7 项。

- [ ] **收尾 1：快速检查**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick`
Expected: `check.ps1 passed`。

- [ ] **收尾 2：提交**

```bash
git add tests/layering.test.mjs scripts/check.ps1 entry/src/main/ets/presentation/Format.ts tests/presentation-format.test.mjs entry/src/main/ets/presentation/TodayView.ts tests/presentation-today.test.mjs entry/src/main/ets/presentation/RecordPanel.ts tests/presentation-record-panel.test.mjs entry/src/main/ets/presentation/Errors.ts tests/presentation-errors.test.mjs entry/src/main/ets/presentation/TaskForm.ts tests/presentation-task-form.test.mjs
git commit -m "新增 presentation 层：分层守护、显示格式、今日卡片、记录面板、错误提示与新建日课表单"
```

---

### Task 3: 色值与字体子集

**Files:**
- Modify: `entry/src/main/resources/base/element/color.json`、`README.md`
- Create: `entry/src/main/resources/dark/element/color.json`、`品牌/subset_font.py`、`品牌/字体子集.txt`（生成）、`entry/src/main/resources/rawfile/fonts/LXGWWenKai-Subset.ttf`（生成）、`entry/src/main/resources/rawfile/fonts/OFL.txt`（复制）
- Test: `tests/font-coverage.test.mjs`

- [ ] **Step 1: 写失败的测试**

Create `tests/font-coverage.test.mjs`:

```js
// 界面文案用到的每个字都必须在字体子集里；改了文案后运行 python 品牌/subset_font.py 重新生成。
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const SOURCES = ['entry/src/main/ets/presentation', 'entry/src/main/ets/pages'];

function files(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...files(full));
    else if (name.endsWith('.ts') || name.endsWith('.ets')) out.push(full);
  }
  return out;
}

test('every character the interface shows is in the bundled font subset', () => {
  const manifest = new Set(readFileSync(join(root, '品牌/字体子集.txt'), 'utf8').replace(/\r?\n/g, ''));
  const missing = new Set();
  for (const dir of SOURCES) {
    for (const file of files(join(root, dir))) {
      for (const ch of readFileSync(file, 'utf8')) if (ch.codePointAt(0) > 0x7e && !/\s/.test(ch) && !manifest.has(ch)) missing.add(ch);
    }
  }
  assert.deepEqual([...missing], [], 'run: python 品牌/subset_font.py');
  assert.ok(existsSync(join(root, 'entry/src/main/resources/rawfile/fonts/LXGWWenKai-Subset.ttf')));
  assert.ok(existsSync(join(root, 'entry/src/main/resources/rawfile/fonts/OFL.txt')));
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `node --test tests/font-coverage.test.mjs`
Expected: FAIL，`品牌/字体子集.txt` 不存在。

- [ ] **Step 3: 写生成脚本并生成**

Create `品牌/subset_font.py`:

```python
"""生成应用内置的霞鹜文楷子集（ADR-025）。

用法：python 品牌/subset_font.py
收字：GB2312 全部字符（含 6763 个汉字与符号）+ ASCII 可打印字符 + presentation/ 与 pages/ 源码里出现的全部非 ASCII 字符。
输出：entry/src/main/resources/rawfile/fonts/LXGWWenKai-Subset.ttf、同目录的 OFL.txt，以及收字清单 品牌/字体子集.txt。
界面文案改动后重新运行；tests/font-coverage.test.mjs 检查清单覆盖了界面用字。
"""
import os
import shutil

from fontTools import subset

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SOURCE_FONT = os.path.join(HERE, "字体", "LXGWWenKai-Regular.ttf")
LICENSE = os.path.join(HERE, "字体", "OFL.txt")
OUT_DIR = os.path.join(ROOT, "entry", "src", "main", "resources", "rawfile", "fonts")
OUT_FONT = os.path.join(OUT_DIR, "LXGWWenKai-Subset.ttf")
MANIFEST = os.path.join(HERE, "字体子集.txt")
SOURCE_DIRS = [os.path.join(ROOT, "entry", "src", "main", "ets", d) for d in ("presentation", "pages")]


def gb2312_chars():
    chars = set()
    for high in range(0xA1, 0xF8):
        for low in range(0xA1, 0xFF):
            try:
                chars.add(bytes([high, low]).decode("gb2312"))
            except UnicodeDecodeError:
                pass
    return chars


def source_chars():
    chars = set()
    for base in SOURCE_DIRS:
        for folder, _, names in os.walk(base):
            for name in names:
                if name.endswith((".ts", ".ets")):
                    with open(os.path.join(folder, name), encoding="utf-8") as handle:
                        chars.update(ch for ch in handle.read() if ord(ch) > 0x7E and not ch.isspace())
    return chars


def main():
    chars = gb2312_chars() | source_chars() | {chr(c) for c in range(0x20, 0x7F)}
    text = "".join(sorted(chars))
    options = subset.Options()
    options.name_IDs = ["*"]
    options.notdef_outline = True
    font = subset.load_font(SOURCE_FONT, options)
    subsetter = subset.Subsetter(options)
    subsetter.populate(text=text)
    subsetter.subset(font)
    os.makedirs(OUT_DIR, exist_ok=True)
    subset.save_font(font, OUT_FONT, options)
    shutil.copyfile(LICENSE, os.path.join(OUT_DIR, "OFL.txt"))
    with open(MANIFEST, "w", encoding="utf-8", newline="\n") as handle:
        for i in range(0, len(text), 64):
            handle.write(text[i:i + 64] + "\n")
    print(f"{len(chars)} characters, {os.path.getsize(OUT_FONT) // 1024} KiB -> {OUT_FONT}")


if __name__ == "__main__":
    main()
```

Run: `python 品牌/subset_font.py`
Expected: 打印字符数（约 7500）与体积（几 MB），生成三个文件。字体原件不在库里时按 README“品牌资源”先下载。

- [ ] **Step 4: 色值**

Replace `entry/src/main/resources/base/element/color.json` with:

```json
{
  "color": [
    { "name": "page_background", "value": "#F3EEE2" },
    { "name": "card_background", "value": "#FBF8F1" },
    { "name": "ink", "value": "#2E5A4C" },
    { "name": "on_ink", "value": "#F5F1E8" },
    { "name": "sage", "value": "#8BA597" },
    { "name": "gold", "value": "#B08A3E" },
    { "name": "text_primary", "value": "#2B2A27" },
    { "name": "text_secondary", "value": "#6F6A60" },
    { "name": "divider", "value": "#E2DCCD" },
    { "name": "danger", "value": "#A2412F" },
    { "name": "notice_background", "value": "#EFE6CF" }
  ]
}
```

Create `entry/src/main/resources/dark/element/color.json`:

```json
{
  "color": [
    { "name": "page_background", "value": "#131716" },
    { "name": "card_background", "value": "#1C2220" },
    { "name": "ink", "value": "#7FB39E" },
    { "name": "on_ink", "value": "#10221B" },
    { "name": "sage", "value": "#6E8A7D" },
    { "name": "gold", "value": "#D2AE5E" },
    { "name": "text_primary", "value": "#E9E4D8" },
    { "name": "text_secondary", "value": "#A7A196" },
    { "name": "divider", "value": "#2C3431" },
    { "name": "danger", "value": "#E08A76" },
    { "name": "notice_background", "value": "#2B2A20" }
  ]
}
```

- [ ] **Step 5: README**

In `README.md` section `## 品牌资源`, after the paragraph that ends with `PNG 图标需另行用浏览器或绘图工具从 SVG 导出。` append:

````markdown

应用内置的霞鹜文楷子集与 OFL 许可证放在 `entry/src/main/resources/rawfile/fonts/`，由脚本从字体原件生成（收字范围见脚本说明）。界面文案新增了字表外的字时，`tests/font-coverage.test.mjs` 会失败，重新生成：

```powershell
python 品牌/subset_font.py
```
````

- [ ] **Step 6: 运行，确认通过**

Run: `node --test tests/font-coverage.test.mjs`
Expected: PASS。

- [ ] **Step 7: 提交**

```bash
git add 品牌/subset_font.py 品牌/字体子集.txt entry/src/main/resources/rawfile/fonts entry/src/main/resources/base/element/color.json entry/src/main/resources/dark/element/color.json tests/font-coverage.test.mjs README.md
git commit -m "新增浅色与深色色值、霞鹜文楷子集与生成脚本，测试守护界面用字都在子集里"
```

---

### Task 4: 应用外壳与今日页

只有平台代码，电脑上不可测；以编译通过为准，界面在 Task 6 的设备测试与真机检查中验证。三部分写完后一起编译、提交。新建日课页在 Task 5 加入，在那之前点“新建日课”只会打开空白页。

#### 4.1 启动装配与应用外壳

**Files:**
- Create: `entry/src/main/ets/infrastructure/SystemClock.ets`、`Feedback.ets`、`AppServices.ets`，`entry/src/main/ets/pages/Theme.ets`
- Modify: `entry/src/main/ets/entryability/EntryAbility.ets`、`entry/src/main/ets/pages/Index.ets`、`entry/src/main/module.json5`

- [ ] **Step 1: 平台适配**

Create `entry/src/main/ets/infrastructure/SystemClock.ets`:

```ts
import type { Clock } from '../application/Clock';
import type { LocalClock } from '../domain/LocalDate';
import type { ClockReading } from '../presentation/TodayView';

/** 设备本地时区的时钟。 */
export class SystemClock implements Clock {
  localNow(): LocalClock {
    const now = new Date();
    const clock: LocalClock = { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate(), hour: now.getHours() };
    return clock;
  }

  epochMs(): number {
    return Date.now();
  }
}

/** 含分钟的读数，只用于今日页的日界提示。 */
export function clockReading(): ClockReading {
  const now = new Date();
  const reading: ClockReading = {
    year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate(), hour: now.getHours(), minute: now.getMinutes(),
  };
  return reading;
}
```

Create `entry/src/main/ets/infrastructure/Feedback.ets`:

```ts
import { accessibility } from '@kit.AccessibilityKit';
import { vibrator } from '@kit.SensorServiceKit';
import type { BusinessError } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';

/** 系统开启“减少动效”时，记数圈直接显示结果。 */
export function motionReduced(): boolean {
  return accessibility.isAnimationReduceEnabledSync();
}

/** 保存成功的轻微震动。震动只是附加反馈，失败只记日志，不影响已保存的结果。 */
export function saveVibration(): void {
  const effect: string = vibrator.HapticFeedback.EFFECT_SOFT;
  try {
    if (!vibrator.isSupportEffectSync(effect)) return;
    vibrator.startVibration({ type: 'preset', effectId: effect, count: 1 }, { id: 0, usage: 'physicalFeedback' })
      .catch((error: BusinessError): void => {
        hilog.warn(0x0000, 'Nianji', 'vibration failed: %{public}d', error.code);
      });
  } catch (error) {
    hilog.warn(0x0000, 'Nianji', 'vibration failed: %{public}s', (error as Error).message);
  }
}
```

Create `entry/src/main/ets/infrastructure/AppServices.ets`:

```ts
import type { common } from '@kit.AbilityKit';
import { DailyRecordService } from '../application/DailyRecordService';
import { prepareDatabase } from '../application/DatabaseSetup';
import { DayQueryService } from '../application/DayQueryService';
import { SerialDatabase } from '../application/SerialDatabase';
import { SettingsService } from '../application/SettingsService';
import type { SqlDatabase } from '../application/SqlPort';
import { StatsService } from '../application/StatsService';
import { TaskService } from '../application/TaskService';
import { RdbDatabase } from './RdbDatabase';
import { SystemClock } from './SystemClock';
import { UuidGenerator } from './UuidGenerator';

/** 应用内唯一一套服务；全部经同一个排队的数据库（ADR-024）。 */
export class AppServices {
  readonly settings: SettingsService;
  readonly tasks: TaskService;
  readonly records: DailyRecordService;
  readonly days: DayQueryService;
  readonly stats: StatsService;

  constructor(db: SqlDatabase) {
    const ids = new UuidGenerator();
    const clock = new SystemClock();
    this.settings = new SettingsService(db, clock);
    this.tasks = new TaskService(db, ids, clock, this.settings);
    this.records = new DailyRecordService(db, ids, clock, this.settings);
    this.days = new DayQueryService(db, this.settings);
    this.stats = new StatsService(db, this.settings);
  }
}

let started: Promise<AppServices> | null = null;

async function open(context: common.Context, databaseName: string): Promise<AppServices> {
  const db = new SerialDatabase(await RdbDatabase.open(context, databaseName));
  await prepareDatabase(db, new UuidGenerator());
  return new AppServices(db);
}

/** 应用启动时调用一次。 */
export function startAppServices(context: common.Context, databaseName: string): void {
  started = open(context, databaseName);
}

/** 页面取用服务；启动失败时 reject，由首页显示失败页。 */
export function appServices(): Promise<AppServices> {
  if (started === null) return Promise.reject(new Error('App services were not started'));
  return started;
}

/** 应用回到前台的次数；今日页据此重读，跨过日界后显示新的一天。 */
@ObservedV2
export class AppSignals {
  @Trace foregrounds: number = 0;
}

export const appSignals: AppSignals = new AppSignals();
```

- [ ] **Step 2: 启动入口与权限**

Replace `entry/src/main/ets/entryability/EntryAbility.ets` with:

```ts
import { AbilityConstant, UIAbility, Want } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { databaseNameFor, UITEST_DATABASE_PARAM } from '../application/DatabaseSetup';
import { appSignals, startAppServices } from '../infrastructure/AppServices';

export default class EntryAbility extends UIAbility {
  onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    const requested: Object | undefined = want.parameters === undefined ? undefined : want.parameters[UITEST_DATABASE_PARAM];
    startAppServices(this.context, databaseNameFor(typeof requested === 'string' ? requested as string : null));
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    windowStage.loadContent('pages/Index', (err): void => {
      if (err.code) hilog.error(0x0000, 'Nianji', 'loadContent failed: %{public}d', err.code);
    });
  }

  onForeground(): void {
    appSignals.foregrounds++;
  }
}
```

In `entry/src/main/module.json5` replace

```json5
    "pages": "$profile:main_pages",
```

with

```json5
    "pages": "$profile:main_pages",
    "requestPermissions": [{ "name": "ohos.permission.VIBRATE" }],
```

- [ ] **Step 3: 主题常量与首页外壳**

Create `entry/src/main/ets/pages/Theme.ets`:

```ts
/** 页面标题与日课名用的字体（霞鹜文楷子集，ADR-025），由首页注册。 */
export const FONT_TITLE: string = 'NianjiWenKai';
/** 可点区域的最小边长（vp）。 */
export const MIN_TOUCH: number = 48;
/** 页面左右留白（vp）。 */
export const GUTTER: number = 16;
```

Replace `entry/src/main/ets/pages/Index.ets` with:

```ts
import { appServices } from '../infrastructure/AppServices';
import { FONT_TITLE, GUTTER } from './Theme';
import { TodayPage } from './today/TodayPage';

const TASK_CREATE: string = 'task-create';

@Entry
@ComponentV2
struct Index {
  @Local ready: boolean = false;
  @Local failed: boolean = false;
  private stack: NavPathStack = new NavPathStack();

  aboutToAppear(): void {
    this.getUIContext().getFont().registerFont({ familyName: FONT_TITLE, familySrc: $rawfile('fonts/LXGWWenKai-Subset.ttf') });
    appServices().then((): void => {
      this.ready = true;
    }).catch((): void => {
      this.failed = true;
    });
  }

  // 新建日课页在 Task 5 加入；在那之前这里没有目的页。
  @Builder
  destinations(name: string): void {
  }

  @Builder
  placeholder(text: string): void {
    Column() {
      Text(text).fontSize(15).fontColor($r('app.color.text_secondary'))
    }
    .width('100%').height('100%').justifyContent(FlexAlign.Center).backgroundColor($r('app.color.page_background'))
  }

  build() {
    if (this.failed) {
      Column({ space: 12 }) {
        Text('念迹没有打开数据').fontFamily(FONT_TITLE).fontSize(22).fontColor($r('app.color.text_primary'))
        Text('已有记录没有改动。请关闭念迹后重新打开；仍打不开时请勿清除应用数据，先联系开发者。')
          .fontSize(15).fontColor($r('app.color.text_secondary'))
      }
      .padding(GUTTER).width('100%').height('100%').justifyContent(FlexAlign.Center)
      .backgroundColor($r('app.color.page_background'))
    } else if (!this.ready) {
      Column().width('100%').height('100%').backgroundColor($r('app.color.page_background'))
    } else {
      Navigation(this.stack) {
        Tabs({ barPosition: BarPosition.End }) {
          TabContent() {
            TodayPage({ stack: this.stack, createRoute: TASK_CREATE })
          }.tabBar('今日')
          TabContent() {
            this.placeholder('历史页还在制作中')
          }.tabBar('历史')
          TabContent() {
            this.placeholder('统计页还在制作中')
          }.tabBar('统计')
        }
        .barBackgroundColor($r('app.color.card_background'))
      }
      .navDestination(this.destinations)
      .hideTitleBar(true)
      .mode(NavigationMode.Stack)
    }
  }
}
```

#### 4.2 今日页

**Files:**
- Create: `entry/src/main/ets/pages/today/LotusMark.ets`、`CountCirclesView.ets`、`TaskCard.ets`、`TodayPage.ets`

- [ ] **Step 1: 三档莲花**

Create `entry/src/main/ets/pages/today/LotusMark.ets`:

```ts
import type { LotusState } from '../../presentation/TodayView';

// 标志的三片莲瓣（品牌/念迹-logo.svg，坐标系 1024），两侧花瓣已按 ±40° 绕 (512, 600) 旋转。
const PETALS: string[] = [
  'M306.3 354.9 C397.9 382.4 566.8 420.3 512.0 600.0 C325.5 622.8 317.5 449.9 306.3 354.9 Z',
  'M717.7 354.9 C706.5 449.9 698.5 622.8 512.0 600.0 C457.2 420.3 626.1 382.4 717.7 354.9 Z',
  'M512 180 C564.5 285.0 669.5 465.6 512 600 C354.5 465.6 459.5 285.0 512 180 Z',
];

/** 今日概览的三档莲花：未记录为空心描边，部分记录为墨绿，有目标的日课全部达标为金色。 */
@ComponentV2
export struct LotusMark {
  @Param state: LotusState = 'EMPTY';
  @Param label: string = '';

  build() {
    Shape() {
      ForEach(PETALS, (petal: string): void => {
        Path()
          .commands(petal)
          .fill(this.state === 'EMPTY' ? Color.Transparent : (this.state === 'FULL' ? $r('app.color.gold') : $r('app.color.ink')))
          .stroke(this.state === 'EMPTY' ? $r('app.color.sage') : Color.Transparent)
          .strokeWidth(28)
      }, (petal: string, index: number): string => `${index}`)
    }
    .viewPort({ x: 290, y: 170, width: 444, height: 460 })
    .width(28)
    .height(29)
    .accessibilityText(this.label)
  }
}
```

- [ ] **Step 2: 记数圈**

Create `entry/src/main/ets/pages/today/CountCirclesView.ets`:

```ts
import type { CardCircles, CircleRow } from '../../presentation/TodayView';

const CIRCLE: number = 18;
const EMPTY: CardCircles = { segments: [], overflowText: null, gold: false };

/**
 * 一组记数圈：每圈按填充比例自下而上填实；段与段之间留空隙。animate 为真时依次填实（约 0.3 秒）。
 * 读屏文字由卡片整句给出，这里不逐圈朗读。
 */
@ComponentV2
export struct CountCirclesView {
  @Param circles: CardCircles = EMPTY;
  @Param animate: boolean = false;

  build() {
    Flex({ wrap: FlexWrap.Wrap, alignItems: ItemAlign.Center }) {
      ForEach(this.circles.segments, (segment: CircleRow, segmentIndex: number): void => {
        Row({ space: 4 }) {
          ForEach(segment.fills, (fill: number, index: number): void => {
            Stack({ alignContent: Alignment.Bottom }) {
              Column()
                .width('100%')
                .height(`${Math.round(fill * 100)}%`)
                .backgroundColor(this.circles.gold ? $r('app.color.gold') : $r('app.color.ink'))
                .animation({
                  duration: this.animate ? 90 : 0,
                  delay: this.animate ? (segment.startIndex + index) * 25 : 0,
                  curve: Curve.EaseOut,
                })
            }
            .width(CIRCLE)
            .height(CIRCLE)
            .borderRadius(CIRCLE / 2)
            .clip(true)
            .border({ width: 1.5, color: this.circles.gold ? $r('app.color.gold') : $r('app.color.ink') })
          }, (fill: number, index: number): string => `${segmentIndex}-${index}`)
        }
        .margin({ right: 10, bottom: 4 })
      }, (segment: CircleRow, segmentIndex: number): string => `${segmentIndex}`)
      if (this.circles.overflowText !== null) {
        Text(this.circles.overflowText).fontSize(14).fontColor($r('app.color.gold')).margin({ bottom: 4 })
      }
    }
    .accessibilityLevel('no-hide-descendants')
  }
}
```

- [ ] **Step 3: 日课卡片**

Create `entry/src/main/ets/pages/today/TaskCard.ets`:

```ts
import type { CardModel } from '../../presentation/TodayView';
import { FONT_TITLE, MIN_TOUCH } from '../Theme';
import { CountCirclesView } from './CountCirclesView';

/** 一项日课：左名称、右“每圈 N · 目标 M”，下方记数圈、当日数值、说明与主按钮（右手侧）。点卡片其他位置打开记录面板。 */
@ComponentV2
export struct TaskCard {
  @Require @Param card: CardModel;
  @Param animate: boolean = false;
  @Param busy: boolean = false;
  @Event onPrimary: () => void = (): void => {};
  @Event onOpen: () => void = (): void => {};

  build() {
    Column({ space: 10 }) {
      Row({ space: 8 }) {
        Text(this.card.name)
          .fontFamily(FONT_TITLE).fontSize(20).fontColor($r('app.color.text_primary')).maxLines(2).layoutWeight(1)
        if (this.card.plate !== null) {
          Text(this.card.plate).fontSize(13).fontColor($r('app.color.text_secondary'))
        }
      }
      .width('100%')
      if (this.card.circles !== null) {
        CountCirclesView({ circles: this.card.circles, animate: this.animate })
          .accessibilityText(this.card.accessibilityText)
      }
      Row({ space: 12 }) {
        Column({ space: 2 }) {
          Text(this.card.valueText).fontSize(17).fontColor($r('app.color.text_primary'))
          if (this.card.detailText !== null) {
            Text(this.card.detailText).fontSize(13).fontColor($r('app.color.text_secondary'))
          }
        }
        .alignItems(HorizontalAlign.Start)
        .layoutWeight(1)
        Button(this.card.primaryLabel)
          .height(MIN_TOUCH)
          .fontSize(15)
          .fontColor(this.card.primaryAction === 'RECORD_TARGET' ? $r('app.color.on_ink') : $r('app.color.ink'))
          .backgroundColor(this.card.primaryAction === 'RECORD_TARGET' ? $r('app.color.ink') : Color.Transparent)
          .border({ width: this.card.primaryAction === 'RECORD_TARGET' ? 0 : 1, color: $r('app.color.ink') })
          .enabled(!this.busy)
          .onClick((): void => this.onPrimary())
      }
      .width('100%')
    }
    .padding(16)
    .width('100%')
    .borderRadius(16)
    .backgroundColor($r('app.color.card_background'))
    .onClick((): void => this.onOpen())
  }
}
```

- [ ] **Step 4: 今日页**

Create `entry/src/main/ets/pages/today/TodayPage.ets`:

```ts
import type { DayTask, DayView } from '../../application/DayQueryService';
import type { RecordTarget } from '../../application/DailyRecordService';
import { appServices, appSignals, AppSignals } from '../../infrastructure/AppServices';
import { motionReduced, saveVibration } from '../../infrastructure/Feedback';
import { clockReading } from '../../infrastructure/SystemClock';
import { errorMessage } from '../../presentation/Errors';
import { CardModel, targetRecord, taskCard, todayHeader, TodayHeader } from '../../presentation/TodayView';
import { FONT_TITLE, GUTTER, MIN_TOUCH } from '../Theme';
import { LotusMark } from './LotusMark';
import { RecordSheet } from './RecordSheet';
import { TaskCard } from './TaskCard';

/** 今日页：页头、日课卡片、浮动“＋”。保存成功后重读当天视图，刚保存的那张卡片的记数圈依次填实并轻微震动。 */
@ComponentV2
export struct TodayPage {
  @Param stack: NavPathStack = new NavPathStack();
  @Param createRoute: string = '';
  @Local signals: AppSignals = appSignals;
  @Local view: DayView | null = null;
  @Local header: TodayHeader | null = null;
  @Local cards: CardModel[] = [];
  @Local loadError: string | null = null;
  @Local busy: boolean = false;
  @Local animateTaskId: string = '';
  @Local sheetShown: boolean = false;
  @Local sheetTask: DayTask | null = null;
  @Local sheetTotal: number = 0;

  aboutToAppear(): void {
    this.reload();
  }

  @Monitor('signals.foregrounds')
  onForeground(): void {
    this.reload();
  }

  private async reload(): Promise<void> {
    try {
      const services = await appServices();
      const view = await services.days.dayView(await services.settings.today());
      this.view = view;
      this.header = todayHeader(view, clockReading());
      this.cards = view.tasks.map((task: DayTask): CardModel => taskCard(task));
      this.loadError = null;
    } catch (error) {
      this.loadError = errorMessage(error as Error, 'LOAD');
    }
  }

  private toast(message: string): void {
    this.getUIContext().getPromptAction().showToast({ message: message });
  }

  private async saved(taskId: string): Promise<void> {
    this.animateTaskId = motionReduced() ? '' : taskId;
    saveVibration();
    await this.reload();
  }

  private async recordTarget(task: DayTask, date: string): Promise<void> {
    this.busy = true;
    try {
      const services = await appServices();
      const target: RecordTarget = { taskId: task.taskId, date: date, expected: task.version };
      const record = targetRecord(task);
      if (record.mode === 'SUBTASK') await services.records.replaceDailySubtasks(target, record.values);
      else await services.records.setDailyQuantity(target, record.quantity);
      await this.saved(task.taskId);
    } catch (error) {
      this.toast(errorMessage(error as Error, 'RECORD'));
    } finally {
      this.busy = false;
    }
  }

  private async openSheet(task: DayTask): Promise<void> {
    this.busy = true;
    try {
      const services = await appServices();
      this.sheetTotal = await services.stats.savedTotal(task.taskId);
      this.sheetTask = task;
      this.sheetShown = true;
    } catch (error) {
      this.toast(errorMessage(error as Error, 'LOAD'));
    } finally {
      this.busy = false;
    }
  }

  private primary(index: number): void {
    const view = this.view;
    if (view === null || this.busy) return;
    if (this.cards[index].primaryAction === 'RECORD_TARGET') this.recordTarget(view.tasks[index], view.date);
    else this.openSheet(view.tasks[index]);
  }

  private open(index: number): void {
    const view = this.view;
    if (view === null || this.busy) return;
    this.openSheet(view.tasks[index]);
  }

  private createTask(): void {
    this.stack.pushPathByName(this.createRoute, null, (info: PopInfo): void => {
      this.reload();
    });
  }

  @Builder
  sheetContent(): void {
    if (this.sheetTask !== null && this.view !== null) {
      RecordSheet({
        task: this.sheetTask,
        date: this.view.date,
        today: this.view.date,
        savedTotal: this.sheetTotal,
        onDone: (saved: boolean): void => {
          const taskId = this.sheetTask === null ? '' : this.sheetTask.taskId;
          this.sheetShown = false;
          if (saved) this.saved(taskId);
        },
      })
    }
  }

  @Builder
  emptyToday(): void {
    Column({ space: 16 }) {
      Text('还没有日课。先建一项，做完功课后回来记下实际完成量。')
        .fontSize(15).fontColor($r('app.color.text_secondary'))
      Button('创建第一项日课')
        .height(MIN_TOUCH).fontColor($r('app.color.on_ink')).backgroundColor($r('app.color.ink'))
        .onClick((): void => this.createTask())
    }
    .alignItems(HorizontalAlign.Start)
    .padding({ top: 24 })
  }

  build() {
    Stack({ alignContent: Alignment.BottomEnd }) {
      Scroll() {
        Column({ space: 12 }) {
          if (this.header !== null) {
            Column({ space: 4 }) {
              Text(this.header.title).fontFamily(FONT_TITLE).fontSize(28).fontColor($r('app.color.text_primary'))
              Text(this.header.dateText).fontSize(15).fontColor($r('app.color.text_secondary'))
              if (this.header.hint !== null) {
                Text(this.header.hint).fontSize(13).fontColor($r('app.color.text_secondary'))
              }
              if (this.header.summaryLine !== null && this.header.lotus !== null) {
                Row({ space: 8 }) {
                  LotusMark({ state: this.header.lotus, label: this.header.lotusLabel ?? '' })
                  Text(this.header.summaryLine).fontSize(15).fontColor($r('app.color.text_primary'))
                }
                .margin({ top: 4 })
              }
            }
            .alignItems(HorizontalAlign.Start)
            .width('100%')
          }
          if (this.loadError !== null) {
            Column({ space: 8 }) {
              Text(this.loadError).fontSize(15).fontColor($r('app.color.danger'))
              Button('重试').height(MIN_TOUCH).onClick((): void => {
                this.reload();
              })
            }
            .alignItems(HorizontalAlign.Start)
          } else if (this.view !== null && this.view.tasks.length === 0) {
            this.emptyToday()
          } else {
            ForEach(this.cards, (card: CardModel, index: number): void => {
              TaskCard({
                card: this.cards[index],
                animate: this.cards[index].taskId === this.animateTaskId,
                busy: this.busy,
                onPrimary: (): void => this.primary(index),
                onOpen: (): void => this.open(index),
              })
            }, (card: CardModel): string => card.taskId)
          }
        }
        .padding({ left: GUTTER, right: GUTTER, top: GUTTER, bottom: 96 })
      }
      .width('100%')
      .height('100%')
      .align(Alignment.Top)

      Button('＋')
        .id('today-add')
        .type(ButtonType.Circle)
        .width(56)
        .height(56)
        .fontSize(28)
        .fontColor($r('app.color.on_ink'))
        .backgroundColor($r('app.color.ink'))
        .margin(GUTTER)
        .bindMenu([{ value: '新建日课', action: (): void => this.createTask() }])
    }
    .width('100%')
    .height('100%')
    .backgroundColor($r('app.color.page_background'))
    .bindSheet(this.sheetShown, this.sheetContent(), {
      height: SheetSize.MEDIUM,
      dragBar: true,
      onDisappear: (): void => {
        this.sheetShown = false;
        this.sheetTask = null;
      },
    })
  }
}
```

ForEach 的子组件参数写 `this.cards[index]` 而不是回调里的 `card`：同一 key 的卡片保留时，参数仍随 `this.cards` 更新，记数圈因此能从旧值动画到新值。

#### 4.3 记录面板

**Files:**
- Create: `entry/src/main/ets/pages/today/RecordSheet.ets`

- [ ] **Step 1: 实现**

Create `entry/src/main/ets/pages/today/RecordSheet.ets`:

```ts
import type { DayTask, SubtaskLine } from '../../application/DayQueryService';
import type { RecordTarget } from '../../application/DailyRecordService';
import { appServices } from '../../infrastructure/AppServices';
import { errorMessage } from '../../presentation/Errors';
import {
  afterSaveText, clearLabel, EntryMode, panelPrefill, panelTitle, parseQuantity, quantitySaveAction, SaveAction,
  subtaskSaveAction, subtaskSum, subtaskValues, switchWarning, targetShortcut
} from '../../presentation/RecordPanel';
import { FONT_TITLE, MIN_TOUCH } from '../Theme';

/**
 * 数量与子任务的记录面板（底部半屏，只有一层）。写的是当天总量（SET），按钮直接写结果。
 * 删除放在远离拇指的左上；保存为底部通栏。保存或删除成功后由今日页关闭面板并重读。
 */
@ComponentV2
export struct RecordSheet {
  @Require @Param task: DayTask;
  @Require @Param date: string;
  @Require @Param today: string;
  @Require @Param savedTotal: number;
  @Event onDone: (saved: boolean) => void = (saved: boolean): void => {};
  @Local mode: EntryMode = 'DIRECT';
  @Local quantityText: string = '';
  @Local subtaskTexts: string[] = [];
  @Local pendingMode: EntryMode | null = null;
  @Local busy: boolean = false;
  @Local error: string | null = null;

  aboutToAppear(): void {
    const prefill = panelPrefill(this.task);
    this.mode = prefill.mode;
    this.quantityText = prefill.quantityText;
    this.subtaskTexts = prefill.subtaskTexts;
  }

  private target(): RecordTarget {
    const target: RecordTarget = { taskId: this.task.taskId, date: this.date, expected: this.task.version };
    return target;
  }

  private saveAction(): SaveAction {
    if (this.mode === 'SUBTASK') {
      return subtaskSaveAction(this.date, this.today, subtaskSum(this.subtaskTexts), this.task.unit, this.task.actual !== null);
    }
    return quantitySaveAction(this.date, this.today, parseQuantity(this.quantityText), this.task.unit);
  }

  private newDayTotal(): number | null {
    const total = this.mode === 'SUBTASK' ? subtaskSum(this.subtaskTexts).total : (parseQuantity(this.quantityText).value ?? 0);
    return total > 0 ? total : null;
  }

  private requestMode(mode: EntryMode): void {
    if (mode === this.mode) return;
    if (switchWarning(this.task.mode, mode, this.date, this.today) === null) this.mode = mode;
    else this.pendingMode = mode;
  }

  private async run(write: () => Promise<void>): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.error = null;
    try {
      await write();
      this.onDone(true);
    } catch (error) {
      this.error = errorMessage(error as Error, 'RECORD');
    } finally {
      this.busy = false;
    }
  }

  private save(): void {
    this.run(async (): Promise<void> => {
      const services = await appServices();
      if (this.mode === 'SUBTASK') {
        await services.records.replaceDailySubtasks(this.target(), subtaskValues(this.task.subtasks, this.subtaskTexts));
      } else {
        await services.records.setDailyQuantity(this.target(), parseQuantity(this.quantityText).value as number);
      }
    });
  }

  private remove(): void {
    this.run(async (): Promise<void> => {
      const services = await appServices();
      await services.records.deleteDailyRecord(this.target());
    });
  }

  @Builder
  modeButton(label: string, mode: EntryMode, id: string): void {
    Button(label)
      .id(id)
      .layoutWeight(1)
      .height(MIN_TOUCH)
      .fontColor(this.mode === mode ? $r('app.color.on_ink') : $r('app.color.ink'))
      .backgroundColor(this.mode === mode ? $r('app.color.ink') : Color.Transparent)
      .border({ width: 1, color: $r('app.color.ink') })
      .onClick((): void => this.requestMode(mode))
  }

  build() {
    Scroll() {
      Column({ space: 12 }) {
        Row() {
          if (this.task.actual !== null) {
            Button(clearLabel(this.date, this.today))
              .id('record-delete')
              .height(MIN_TOUCH)
              .fontColor($r('app.color.danger'))
              .backgroundColor(Color.Transparent)
              .enabled(!this.busy)
              .onClick((): void => this.remove())
          }
        }
        .width('100%')
        .justifyContent(FlexAlign.Start)
        Text(panelTitle(this.date)).fontSize(14).fontColor($r('app.color.text_secondary'))
        Text(this.task.name).fontFamily(FONT_TITLE).fontSize(22).fontColor($r('app.color.text_primary'))
        if (this.task.subtasks.length > 0) {
          Row({ space: 8 }) {
            this.modeButton('分项填写', 'SUBTASK', 'record-mode-subtask')
            this.modeButton('直接填总量', 'DIRECT', 'record-mode-direct')
          }
          .width('100%')
          if (this.pendingMode !== null) {
            Row({ space: 8 }) {
              Text(switchWarning(this.task.mode, this.pendingMode, this.date, this.today) ?? '')
                .fontSize(14).fontColor($r('app.color.text_primary')).layoutWeight(1)
              Button('取消').height(MIN_TOUCH).backgroundColor(Color.Transparent).fontColor($r('app.color.ink'))
                .onClick((): void => {
                  this.pendingMode = null;
                })
              Button('切换').id('record-mode-confirm').height(MIN_TOUCH).backgroundColor($r('app.color.ink'))
                .fontColor($r('app.color.on_ink'))
                .onClick((): void => {
                  this.mode = this.pendingMode as EntryMode;
                  this.pendingMode = null;
                })
            }
            .padding(12)
            .borderRadius(12)
            .backgroundColor($r('app.color.notice_background'))
            .width('100%')
          }
        }
        if (this.mode === 'DIRECT') {
          TextInput({ text: this.quantityText, placeholder: '当天累计总量' })
            .id('record-input')
            .type(InputType.Number)
            .fontSize(32)
            .height(64)
            .onChange((value: string): void => {
              this.quantityText = value;
            })
          if (parseQuantity(this.quantityText).error !== null) {
            Text(parseQuantity(this.quantityText).error ?? '').fontSize(13).fontColor($r('app.color.danger'))
          }
          if (this.task.target !== null) {
            Button(targetShortcut(this.task.target))
              .id('record-target')
              .height(MIN_TOUCH)
              .backgroundColor(Color.Transparent)
              .fontColor($r('app.color.ink'))
              .border({ width: 1, color: $r('app.color.ink') })
              .onClick((): void => {
                this.quantityText = String(this.task.target);
              })
          }
        } else {
          ForEach(this.task.subtasks, (line: SubtaskLine, index: number): void => {
            Row({ space: 8 }) {
              Text(line.name).fontFamily(FONT_TITLE).fontSize(17).fontColor($r('app.color.text_primary')).layoutWeight(1)
              Text(`目标 ${line.target}`).fontSize(13).fontColor($r('app.color.text_secondary'))
              TextInput({ text: this.subtaskTexts[index] })
                .id(`record-subtask-${index}`)
                .type(InputType.Number)
                .width(120)
                .height(MIN_TOUCH)
                .onChange((value: string): void => {
                  const texts = this.subtaskTexts.slice();
                  texts[index] = value;
                  this.subtaskTexts = texts;
                })
            }
            .width('100%')
          }, (line: SubtaskLine): string => line.key)
          Row({ space: 8 }) {
            Text(`合计 ${subtaskSum(this.subtaskTexts).total} ${this.task.unit}`)
              .fontSize(15).fontColor($r('app.color.text_primary')).layoutWeight(1)
            Button('全部按目标')
              .id('record-all-target')
              .height(MIN_TOUCH)
              .backgroundColor(Color.Transparent)
              .fontColor($r('app.color.ink'))
              .border({ width: 1, color: $r('app.color.ink') })
              .onClick((): void => {
                this.subtaskTexts = this.task.subtasks.map((line: SubtaskLine): string => String(line.target));
              })
          }
          .width('100%')
          if (subtaskSum(this.subtaskTexts).error !== null) {
            Text(subtaskSum(this.subtaskTexts).error ?? '').fontSize(13).fontColor($r('app.color.danger'))
          }
        }
        if (this.error !== null) {
          Text(this.error).fontSize(14).fontColor($r('app.color.danger'))
        }
        Text(afterSaveText(this.savedTotal, this.task.actual, this.newDayTotal(), this.task.unit))
          .fontSize(13).fontColor($r('app.color.text_secondary'))
        Button(this.saveAction().label)
          .id('record-save')
          .width('100%')
          .height(52)
          .fontColor($r('app.color.on_ink'))
          .backgroundColor($r('app.color.ink'))
          .enabled(this.saveAction().enabled && !this.busy)
          .onClick((): void => this.save())
      }
      .alignItems(HorizontalAlign.Start)
      .padding(16)
    }
  }
}
```

- [ ] **收尾 1：编译**

先运行 `python 品牌/subset_font.py`（新增了界面文字），再运行：

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`
Expected: `check.ps1 passed`。ArkTS 报错时按“执行约定”做最小修改并记录。

- [ ] **收尾 2：提交**

```bash
git add entry/src/main/ets/infrastructure entry/src/main/ets/entryability/EntryAbility.ets entry/src/main/ets/pages entry/src/main/module.json5 品牌/字体子集.txt entry/src/main/resources/rawfile/fonts
git commit -m "新增应用外壳与今日页：启动装配、三个标签、字体注册、日课卡片与记数圈、数量与子任务记录面板"
```

---

### Task 5: 新建普通日课

**Files:**
- Create: `entry/src/main/ets/pages/task/TaskCreatePage.ets`
- Modify: `entry/src/main/ets/pages/Index.ets`

- [ ] **Step 1: 实现**

Create `entry/src/main/ets/pages/task/TaskCreatePage.ets`:

```ts
import type { TaskRecord } from '../../application/TaskRepository';
import { appServices } from '../../infrastructure/AppServices';
import { errorMessage } from '../../presentation/Errors';
import { localDate } from '../../presentation/Format';
import {
  buildNewTask, duplicateNameHint, FieldError, startDateText, SubtaskRow, subtaskSumHint, TaskField, TaskForm,
  taskErrorField, UNIT_CHOICES
} from '../../presentation/TaskForm';
import { GUTTER, MIN_TOUCH } from '../Theme';

/** 新建普通日课（整页）。低频的长期目标、子任务、使用前累计与开始日期收在“更多设置”。字段错误就地提示。 */
@ComponentV2
export struct TaskCreatePage {
  @Param stack: NavPathStack = new NavPathStack();
  @Local today: string = '';
  @Local names: string[] = [];
  @Local name: string = '';
  @Local unit: string = '';
  @Local dailyTarget: string = '';
  @Local longGoal: string = '';
  @Local baseline: string = '';
  @Local activeFrom: string = '';
  @Local subtasks: SubtaskRow[] = [];
  @Local more: boolean = false;
  @Local errors: FieldError[] = [];
  @Local failure: string | null = null;
  @Local busy: boolean = false;

  aboutToAppear(): void {
    this.load();
  }

  private async load(): Promise<void> {
    try {
      const services = await appServices();
      this.today = await services.settings.today();
      this.activeFrom = this.today;
      this.names = (await services.tasks.listTasks()).map((task: TaskRecord): string => task.definition.name);
    } catch (error) {
      this.failure = errorMessage(error as Error, 'LOAD');
    }
  }

  private form(): TaskForm {
    const form: TaskForm = {
      name: this.name, unit: this.unit, dailyTarget: this.dailyTarget, longGoal: this.longGoal, baseline: this.baseline,
      activeFrom: this.activeFrom, subtasks: this.subtasks,
    };
    return form;
  }

  private errorFor(field: TaskField): string | null {
    const found = this.errors.find((error: FieldError): boolean => error.field === field);
    return found === undefined ? null : found.message;
  }

  private setRow(index: number, name: string | null, target: string | null): void {
    const rows = this.subtasks.slice();
    const row: SubtaskRow = { name: name ?? rows[index].name, target: target ?? rows[index].target };
    rows[index] = row;
    this.subtasks = rows;
  }

  private pickStartDate(): void {
    const parts = this.activeFrom.split('-').map((part: string): number => Number(part));
    const todayParts = this.today.split('-').map((part: string): number => Number(part));
    this.getUIContext().showDatePickerDialog({
      start: new Date(2000, 0, 1),
      end: new Date(todayParts[0], todayParts[1] - 1, todayParts[2]),
      selected: new Date(parts[0], parts[1] - 1, parts[2]),
      onDateAccept: (value: Date): void => {
        this.activeFrom = localDate(value.getFullYear(), value.getMonth() + 1, value.getDate());
      },
    });
  }

  private async save(): Promise<void> {
    if (this.busy) return;
    const form = this.form();
    const result = buildNewTask(form);
    this.errors = result.errors;
    this.failure = null;
    if (result.task === null) return;
    this.busy = true;
    try {
      const services = await appServices();
      await services.tasks.createTask(result.task);
      this.stack.pop('created');
    } catch (error) {
      const field = taskErrorField(error as Error, result.task.goal.subtasks.length > 0);
      const message = errorMessage(error as Error, 'TASK');
      if (field === null) {
        this.failure = message;
      } else {
        const fieldError: FieldError = { field: field, message: message };
        this.errors = [fieldError];
        if (field !== 'name' && field !== 'unit' && field !== 'dailyTarget') this.more = true;
      }
    } finally {
      this.busy = false;
    }
  }

  @Builder
  label(text: string): void {
    Text(text).fontSize(14).fontColor($r('app.color.text_secondary'))
  }

  @Builder
  fieldNote(text: string | null, warning: boolean): void {
    if (text !== null) {
      Text(text).fontSize(13).fontColor(warning ? $r('app.color.danger') : $r('app.color.text_secondary'))
    }
  }

  build() {
    NavDestination() {
      Column() {
        Scroll() {
          Column({ space: 12 }) {
            this.label('名称')
            TextInput({ text: this.name, placeholder: '如：念佛' })
              .id('task-name')
              .height(MIN_TOUCH)
              .onChange((value: string): void => {
                this.name = value;
              })
            this.fieldNote(this.errorFor('name'), true)
            this.fieldNote(duplicateNameHint(this.name, this.names), false)

            this.label('单位')
            Row({ space: 8 }) {
              ForEach(UNIT_CHOICES, (choice: string): void => {
                Button(choice)
                  .height(MIN_TOUCH)
                  .fontColor(this.unit === choice ? $r('app.color.on_ink') : $r('app.color.ink'))
                  .backgroundColor(this.unit === choice ? $r('app.color.ink') : Color.Transparent)
                  .border({ width: 1, color: $r('app.color.ink') })
                  .onClick((): void => {
                    this.unit = choice;
                  })
              }, (choice: string): string => choice)
            }
            TextInput({ text: this.unit, placeholder: '或自填单位' })
              .id('task-unit')
              .height(MIN_TOUCH)
              .onChange((value: string): void => {
                this.unit = value;
              })
            this.fieldNote(this.errorFor('unit'), true)

            this.label('每日目标（选填）')
            TextInput({ text: this.dailyTarget, placeholder: '不填则不设目标' })
              .id('task-target')
              .type(InputType.Number)
              .height(MIN_TOUCH)
              .onChange((value: string): void => {
                this.dailyTarget = value;
              })
            this.fieldNote(this.errorFor('dailyTarget'), true)

            Button(this.more ? '收起更多设置' : '更多设置')
              .id('task-more')
              .height(MIN_TOUCH)
              .backgroundColor(Color.Transparent)
              .fontColor($r('app.color.ink'))
              .onClick((): void => {
                this.more = !this.more;
              })

            if (this.more) {
              this.label('长期目标（选填）')
              TextInput({ text: this.longGoal })
                .id('task-long-goal')
                .type(InputType.Number)
                .height(MIN_TOUCH)
                .onChange((value: string): void => {
                  this.longGoal = value;
                })
              this.fieldNote(this.errorFor('longGoal'), true)

              this.label('子任务（选填，各子项目标之和须等于每日目标）')
              ForEach(this.subtasks, (row: SubtaskRow, index: number): void => {
                Row({ space: 8 }) {
                  TextInput({ text: row.name, placeholder: '子项名称' })
                    .id(`subtask-name-${index}`)
                    .layoutWeight(1)
                    .height(MIN_TOUCH)
                    .onChange((value: string): void => this.setRow(index, value, null))
                  TextInput({ text: row.target, placeholder: '目标' })
                    .id(`subtask-target-${index}`)
                    .type(InputType.Number)
                    .width(110)
                    .height(MIN_TOUCH)
                    .onChange((value: string): void => this.setRow(index, null, value))
                }
                .width('100%')
              }, (row: SubtaskRow, index: number): string => `${index}`)
              Button('添加子项')
                .id('subtask-add')
                .height(MIN_TOUCH)
                .backgroundColor(Color.Transparent)
                .fontColor($r('app.color.ink'))
                .onClick((): void => {
                  const row: SubtaskRow = { name: '', target: '' };
                  this.subtasks = this.subtasks.concat([row]);
                })
              this.fieldNote(subtaskSumHint(this.dailyTarget, this.subtasks), false)
              this.fieldNote(this.errorFor('subtasks'), true)

              this.label('使用前累计（开始日期之前已有的数量）')
              TextInput({ text: this.baseline, placeholder: '0' })
                .id('task-baseline')
                .type(InputType.Number)
                .height(MIN_TOUCH)
                .onChange((value: string): void => {
                  this.baseline = value;
                })
              this.fieldNote(this.errorFor('baseline'), true)

              this.label('开始日期')
              Button(this.activeFrom === '' ? '' : startDateText(this.activeFrom, this.today))
                .id('task-start')
                .height(MIN_TOUCH)
                .backgroundColor(Color.Transparent)
                .fontColor($r('app.color.ink'))
                .border({ width: 1, color: $r('app.color.ink') })
                .onClick((): void => this.pickStartDate())
              this.fieldNote('可以提前，用于补记建日课之前的日子', false)
              this.fieldNote(this.errorFor('activeFrom'), true)
            }
          }
          .alignItems(HorizontalAlign.Start)
          .padding(GUTTER)
        }
        .layoutWeight(1)
        .align(Alignment.Top)

        if (this.failure !== null) {
          Text(this.failure).fontSize(14).fontColor($r('app.color.danger')).padding({ left: GUTTER, right: GUTTER })
        }
        Button('保存')
          .id('task-save')
          .width('100%')
          .height(52)
          .margin(GUTTER)
          .fontColor($r('app.color.on_ink'))
          .backgroundColor($r('app.color.ink'))
          .enabled(!this.busy && this.today !== '')
          .onClick((): void => {
            this.save();
          })
      }
      .width('100%')
      .height('100%')
    }
    .title('新建日课')
    .backgroundColor($r('app.color.page_background'))
  }
}
```

- [ ] **Step 2: 首页加入新建日课页**

In `entry/src/main/ets/pages/Index.ets` replace

```ts
import { TodayPage } from './today/TodayPage';
```

with

```ts
import { TodayPage } from './today/TodayPage';
import { TaskCreatePage } from './task/TaskCreatePage';
```

and replace

```ts
  // 新建日课页在 Task 5 加入；在那之前这里没有目的页。
  @Builder
  destinations(name: string): void {
  }
```

with

```ts
  @Builder
  destinations(name: string): void {
    if (name === TASK_CREATE) {
      TaskCreatePage({ stack: this.stack })
    }
  }
```

- [ ] **Step 3: 编译**

先运行 `python 品牌/subset_font.py`（新增了界面文字），再运行：

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`
Expected: `check.ps1 passed`。ArkTS 报错时按“执行约定”做最小修改并记录。

- [ ] **Step 4: 提交**

```bash
git add entry/src/main/ets/pages/task/TaskCreatePage.ets entry/src/main/ets/pages/Index.ets 品牌/字体子集.txt entry/src/main/resources/rawfile/fonts
git commit -m "新增新建普通日课页：名称、单位、每日目标，更多设置里的长期目标、子任务、使用前累计与开始日期"
```

---

### Task 6: 设备测试与真机检查

**Files:**
- Create: `entry/src/ohosTest/ets/test/TodayUi.test.ets`
- Modify: `entry/src/ohosTest/ets/test/Services.test.ets`、`entry/src/ohosTest/ets/testability/TestAbility.ets`、`scripts/device-test.ps1`

- [ ] **Step 1: 排队的数据库在 ArkData 上**

In `entry/src/ohosTest/ets/test/Services.test.ets` add the import

```ts
import { SerialDatabase } from '../../../main/ets/application/SerialDatabase';
```

and append inside `describe('ServicesOnArkData', ...)`, after the last `it(...)`:

```ts
    it('callsMadeTogetherAllSucceedThroughTheQueue', 0, async (): Promise<void> => {
      const serial = new SerialDatabase(await open());
      const ids = new UuidGenerator();
      const settings = new SettingsService(serial, clock);
      const tasks = new TaskService(serial, ids, clock, settings);
      const records = new DailyRecordService(serial, ids, clock, settings);
      const days = new DayQueryService(serial, settings);
      const stats = new StatsService(serial, settings);
      const taskId = await tasks.createTask(newTask(definition('COUNT', 0), '2026-11-05', 500, null));
      const results = await Promise.all([
        days.dayView('2026-11-05').then((): string => 'view'),
        records.setDailyQuantity(recordTarget(taskId, null), 500).then((): string => 'saved'),
        stats.overview().then((): string => 'stats'),
        stats.savedTotal(taskId).then((total: number): string => `total ${total}`),
      ]);
      expect(results.join(',')).assertEqual('view,saved,stats,total 500');
    });
```

- [ ] **Step 2: 界面冒烟测试**

Create `entry/src/ohosTest/ets/test/TodayUi.test.ets`:

```ts
import { beforeAll, describe, expect, it } from '@ohos/hypium';
import { abilityDelegatorRegistry, Component, Driver, ON } from '@kit.TestKit';
import { application, common, Want } from '@kit.AbilityKit';
import { relationalStore } from '@kit.ArkData';
import { UITEST_DATABASE_PARAM } from '../../../main/ets/application/DatabaseSetup';

// 启动正式应用，但用独立的测试库（只接受 nianji-uitest 开头的名字），正式记录不受影响。
const UITEST_DB: string = 'nianji-uitest.db';
const WAIT_MS: number = 5000;

async function find(driver: Driver, text: string): Promise<Component> {
  const found = await driver.waitForComponent(ON.text(text), WAIT_MS);
  expect(found === null || found === undefined).assertFalse();
  return found;
}

async function tapText(driver: Driver, text: string): Promise<void> {
  await (await find(driver, text)).click();
}

async function tapId(driver: Driver, id: string): Promise<void> {
  const found = await driver.waitForComponent(ON.id(id), WAIT_MS);
  expect(found === null || found === undefined).assertFalse();
  await found.click();
}

async function typeInto(driver: Driver, id: string, text: string): Promise<void> {
  const found = await driver.waitForComponent(ON.id(id), WAIT_MS);
  expect(found === null || found === undefined).assertFalse();
  await found.clearText();
  await found.inputText(text);
}

async function shows(driver: Driver, text: string): Promise<boolean> {
  const found = await driver.waitForComponent(ON.text(text), WAIT_MS);
  return found !== null && found !== undefined;
}

export default function todayUiTests(context: common.UIAbilityContext): void {
  describe('TodayUi', (): void => {
    beforeAll(async (): Promise<void> => {
      const entryContext = await application.createModuleContext(context, 'entry');
      await relationalStore.deleteRdbStore(entryContext, UITEST_DB);
      const parameters: Record<string, Object> = {};
      parameters[UITEST_DATABASE_PARAM] = UITEST_DB;
      const want: Want = { bundleName: 'com.app.nianji', moduleName: 'entry', abilityName: 'EntryAbility', parameters: parameters };
      await abilityDelegatorRegistry.getAbilityDelegator().startAbility(want);
    });

    it('quantityTaskIsCreatedRecordedChangedAndCleared', 0, async (): Promise<void> => {
      const driver = Driver.create();
      await tapText(driver, '创建第一项日课');
      await typeInto(driver, 'task-name', '界面测试念佛');
      await typeInto(driver, 'task-unit', '声');
      await typeInto(driver, 'task-target', '500');
      await tapId(driver, 'task-save');
      await tapText(driver, '按目标记录 500 声');
      expect(await shows(driver, '500 声 · 已达标')).assertTrue();
      expect(await shows(driver, '已记录 1/1 · 达标 1/1')).assertTrue();
      await tapText(driver, '修改');
      await typeInto(driver, 'record-input', '700');
      await tapText(driver, '将今日设为 700 声');
      expect(await shows(driver, '超 200')).assertTrue();
      await tapText(driver, '修改');
      await tapId(driver, 'record-delete');
      expect(await shows(driver, '按目标记录 500 声')).assertTrue();
    });

    it('subtaskTaskRecordsEachPartByItsGoal', 0, async (): Promise<void> => {
      const driver = Driver.create();
      await tapId(driver, 'today-add');
      await tapText(driver, '新建日课');
      await typeInto(driver, 'task-name', '界面测试分项');
      await typeInto(driver, 'task-unit', '声');
      await typeInto(driver, 'task-target', '450');
      await tapId(driver, 'task-more');
      await tapId(driver, 'subtask-add');
      await tapId(driver, 'subtask-add');
      await typeInto(driver, 'subtask-name-0', '早课');
      await typeInto(driver, 'subtask-target-0', '150');
      await typeInto(driver, 'subtask-name-1', '晚课');
      await typeInto(driver, 'subtask-target-1', '300');
      expect(await shows(driver, '子项合计 450，与每日目标一致')).assertTrue();
      await tapId(driver, 'task-save');
      await tapText(driver, '按目标记录 450 声');
      expect(await shows(driver, '早课 150 · 晚课 300')).assertTrue();
      expect(await shows(driver, '已记录 1/2 · 达标 1/2')).assertTrue();
    });
  });
}
```

In `entry/src/ohosTest/ets/testability/TestAbility.ets` add `import todayUiTests from '../test/TodayUi.test';` after the `servicesTests` import, and replace

```ts
        servicesTests(this.context);
```

with

```ts
        servicesTests(this.context);
        todayUiTests(this.context);
```

In `scripts/device-test.ps1` replace `[int]$Expected = 17,` with `[int]$Expected = 20,`（保持 ASCII 与 CRLF）。

- [ ] **Step 3: 编译、签名、在设备上运行**

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/hvigor.ps1 -Task 'default@SignHap' -NoIncremental
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/hvigor.ps1 -Task 'ohosTest@SignHap' -Target ohosTest -NoIncremental
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/device-test.ps1 -Target <设备标识>
```

Expected: `device tests passed`，20 项全过。界面测试失败时先看 `entry/build/device-test-output.txt` 与设备截图（`hdc -t <设备标识> shell snapshot_display -f /data/local/tmp/s.jpeg` 后 `hdc file recv`），定位是定位控件的方式还是页面行为的问题；不放宽断言。

- [ ] **Step 4: 真机检查（主会话执行，结果写进汇报，不入库）**

装好正式包（`hdc -t <设备标识> install -r entry/build/default/outputs/default/entry-default-signed.hap`）后在测试机上逐项看并记录通过／失败：

1. 页面标题与日课名是霞鹜文楷；日课名里放一个 GB2312 以外的字（如“𬱖”）时，该字改用系统字体显示而不是方框。
2. 深色模式（系统设置切换）下底色、卡片、记数圈、金色与按钮文字都看得清。
3. 保存后记数圈依次填实约 0.3 秒、手机轻微震动；打开系统“减少动效”后直接显示结果，仍震动。
4. 三档莲花的形状与颜色；已达标时金色记数圈。
5. 记录面板是半屏、只有一层；删除在左上，保存是底部通栏；子任务切换前出现提示条，取消后保持原样。
6. 安装包体积（`entry-default-signed.hap` 的大小）。
7. 临时诊断（不提交）：去掉 `SerialDatabase`，在设备上同时发出两个 `dayView`，记录 ArkData 是等待还是报错，然后恢复。

- [ ] **Step 5: 提交**

```bash
git add entry/src/ohosTest scripts/device-test.ps1
git commit -m "新增设备用例：排队的数据库在 ArkData 上并发调用都成功，今日页数量与子任务的界面冒烟"
```

---

### Task 7: 文档同步

**Files:**
- Modify: `docs/technical-design.md`、`docs/quality.md`、`docs/work.md`

- [ ] **Step 1: 技术设计**

1. “当前代码形态”的首句 `HarmonyOS 工程已建立（`entry/` 单模块），尚无业务页面。` 改为 `HarmonyOS 工程已建立（`entry/` 单模块），已有今日页与新建日课页（计划 C1）。`；表格在 `application/` 行之后加一行：

```markdown
| `entry/src/main/ets/presentation/` | 显示文案与界面判断：今日页页头与卡片、记录面板、新建日课表单、错误提示、显示格式 |
```

`infrastructure/` 行改为 `ArkData 实现 `RdbDatabase`、系统 UUID 与时钟、震动与减少动效、启动装配 `AppServices``；“`domain/` 与 `application/` 写成不依赖平台模块的 `.ts`”一句里的“`domain/` 与 `application/`”改为“`domain/`、`application/` 与 `presentation/`”，后文“这两层”改为“这三层”。

2. 规范入口表“统计查询”一行的入口改为 `StatsService.overview`、`savedTotal`，说明末尾加 `；`savedTotal` 为一项数量日课已保存的累计，记录面板用 `totalAfterSave` 换算保存后累计`。

3. “事务与幂等”中 `数据库同一时刻只允许一个事务（含上述只读的短事务），调用方须串行：` 改为 `数据库同一时刻只允许一个事务（含上述只读的短事务），应用经 `SerialDatabase` 统一排队（ADR-024）：`；并在 ADR-024 理由后补上 Task 6 Step 4 第 7 项实测的设备行为（“设备上同时发出时第二个 ……”）。

4. 模块地图：“数据库端口与初始化”一行加 `application/SerialDatabase.ts`；“统计查询”一行加 `domain/Stats.ts` `totalAfterSave`、`savedTotal`；把“页面、备份 | — | 未实现”改为两行：

```markdown
| 显示模型 | `presentation/TodayView.ts`、`RecordPanel.ts`、`TaskForm.ts`、`Errors.ts`、`Format.ts` | 已实现（C1） |
| 页面 | `pages/Index.ets`、`pages/today/`、`pages/task/TaskCreatePage.ets`；启动装配 `infrastructure/AppServices.ets` | 今日页与新建日课已实现（C1）；历史、统计、编辑、设置未实现 |
| 备份 | — | 未实现 |
```

5. 平台待核验第 7 项按 Task 6 Step 4 第 1、6 项的结果改写：已验证的写明设备与系统版本，未验证的保留为待核验。

- [ ] **Step 2: 质量与验收**

1. “测试复用生产代码”段末追加：`界面的显示文案与判断由 `presentation/` 的电脑端测试守护；设备界面冒烟测试 `entry/src/ohosTest/ets/test/TodayUi.test.ets` 启动正式应用、经启动参数改用独立的测试库，走用户的真实操作（新建日课、按目标记录、修改、删除、子任务按目标）。`
2. AC-04 守护的“切换前提示：待实现（界面）”改为“切换前提示：`presentation-record-panel`；界面：真机检查”。AC-23 守护的“界面：待实现”改为“界面执行中禁用按钮：真机检查”。AC-37“显示：待实现”改为“显示：`presentation-today`、设备 `TodayUi.test.ets`”。AC-36 守护加 `presentation-today`。AC-42 守护改为“读屏整句：`presentation-today`；读屏朗读：待实现（C6）”。

- [ ] **Step 3: 工作清单**

1. “现状”段末句 `界面与交互设计已定稿，尚无页面与备份。` 改为 `今日页、数量与子任务记录面板、新建普通日课已实现并在电脑与设备上测试（C1）；尚无历史、统计、编辑、设置页与备份。`
2. 删除 C1 那一条；C2～C6 保持。把 Task 6 Step 4 中失败或待调的项（如莲花或金色的观感、字体回落）各写成一条未关闭事项。

- [ ] **Step 4: 文档检查**

Run: `node --test tests/docs-maintenance.test.mjs`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add docs/technical-design.md docs/quality.md docs/work.md
git commit -m "文档同步计划 C1：presentation 层、数据库排队、今日页与新建日课"
```
