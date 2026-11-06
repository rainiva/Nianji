# 计划 C1：骨架与今日 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 做出第一版能每天用的界面：启动装配、三个标签、深浅色与霞鹜文楷子集、新建普通日课、今日页记数台账与记数圈（整除优先）、数量与子任务记录面板，并在电脑与测试机上验证。

**Architecture:** 页面只摆放与绑定，外观按 `docs/design/` 的设计稿（色值、字号、组件以 `design.css` 为准）；要显示的文字与界面判断写在新的 `presentation/` 层（纯 `.ts`，电脑上测试，ADR-023）。数据库调用经 `SerialDatabase` 统一排队（ADR-024）。启动时建一次服务，页面从 `appServices()` 取用；保存成功后重读当天视图。字体按 ADR-025 子集化后打包。界面只按右手摆放（ADR-021 修订）。

**Tech Stack:** HarmonyOS SDK 26、ArkUI 状态管理 V2（`@ComponentV2`、`@Local`、`@Param`、`@Event`、`@ObservedV2`、`@Trace`、`@Monitor`）、`@ohos/hypium` 1.0.25 与 `@kit.TestKit` 的 `Driver`、DevEco 自带 Node 24（`node:test`、`node:sqlite`）、Python 3 + fontTools（只用于生成字体子集）、hvigor、hdc。

**范围：** 产品规划的[整体结构](../../product.md#整体结构)、[今日页](../../product.md#今日页)、[记录面板](../../product.md#记录面板)中数量与子任务两种面板、[新建与编辑日课](../../product.md#新建与编辑日课)中的新建普通日课、[视觉方向](../../product.md#视觉方向念佛记数图)的记数圈整除优先换算。不包含：顺序通读与固定品（C2；今日页的顺序通读届时用 `dailyCircles(今日目标品数, 当天品数)` 画圈，`sequentialCircles` 只留给统计页）、历史页与自由选品（C3，历史与统计两个标签先只放一句说明）、统计页（C4）、编辑日课、长按菜单、设置页（C5）、智感握姿、左手摆放、字号放大排版与读屏验收（C6）、“从备份恢复”入口（B4）。

**取舍：**
- **界面测试用独立的测试库**（2026-11-06 用户确认）：设备界面测试启动应用时带参数 `nianji.uitestDatabase`，应用只接受 `nianji-uitest` 开头的库名，其余一律用正式库 `nianji.db`。测试前删除测试库，启动后先确认测试库文件已由应用建出，否则中止、不做任何操作。正式记录不受测试影响。
- “按目标记录”在行上直接保存，不打开面板；有子任务时把各子项填为各自目标（产品 P-03“全部按目标记录”）。
- 删除数量记录不另加确认：产品规划只为顺序记录规定了确认，数量记录的删除按钮放在面板左上、远离拇指。
- 记数圈整除优先的两处细节（2026-11-06 用户确认，已写进产品规划“视觉方向”）：
  - 子任务与单一目标用同一条“不少于 5 圈”的下限：能同时整除各子项、总圈数在 5～上限之间（或每圈为 1）时用整除；否则按 1、2、3、5 乘以 10 的整数次方换算。例如早课 7＋晚课 7 不画 2 个大圈，改为每圈 2 遍、4＋4 圈。只有一个子项时与没有子任务的换算结果一致。
  - “末圈 N”只在不分段时写；子任务按后一种换算时，各段末圈的数量不另写，以行上的分项数值为准。
- 读屏把一组记数圈读成一句：部分填充的圈读作“N 圈半”，不足一圈读作“不到 1 圈”；未达标读目标，恰好达标读“已达标”，超额读目标与超出量（与设计稿的读屏文字一致）。台账行整行是一个读屏焦点，句首是日课名。
- 记录面板打开时固定日课与日期（2026-11-06 用户确认，已写进产品规划“记录面板”）。回到前台已跨过日界时面板不关闭、仍写原来那天，按钮随之改为“将11月6日设为 …”（C1 还没有历史页，关掉面板就无处补记昨天）；今日页照常换到新的一天。
- 设计稿与本计划的范围不一致处按范围取舍：页头只有“＋”，设置齿轮随设置页在 C5 加入；“＋”菜单只有“新建日课”（说明写“普通日课”），C2 改为“普通日课、顺序通读或固定品”，C3 加“自由选品”；空状态不放“从备份恢复”（B4）；新建页不放“普通日课｜顺序通读｜固定品”切换（C2）；字号约 2 倍的上下排版在 C6。
- 历史页、统计页、长按菜单在 C1 不出现。
- 台账行只处理数量任务；遇到顺序任务抛错（C1 的界面建不出顺序任务，C2 实现）。

**执行约定：**
- 代码由 Codex（`codex:codex-rescue`）按步骤编写，主会话审查 diff 并运行验证。页面代码（`.ets`）以编译通过为准：计划中的页面代码若编译报 ArkTS 语法错误，做最小修改让它编译，并在汇报中列出与计划不同的地方；不改业务含义。
- 页面外观以 `docs/design/` 为准（浏览器打开 `docs/design/index.html`，`?theme=dark` 看深色）：尺寸、色值、字号取自 `design.css`，已写进 `pages/Theme.ets` 与 `color.json`。`Shape` 里的 `viewPort`、`Path` 命令与线宽一律写 px 字符串（`Path` 命令的单位是 px，`viewPort` 默认是 vp，混用会按屏幕密度缩放错位）。
- Windows PowerShell 5.1 按系统编码读取无 BOM 的 UTF-8，`.ps1` 只写 ASCII 且保持 CRLF 换行。单独运行加载生产 `.ts` 的测试须带 `--import ./tests/register-ets.mjs`；受限沙箱里报 `spawn EPERM` 时追加 `--test-isolation=none`，不改脚本。下文 `node` 指 `D:\Apps\DevEco Studio\tools\node\node.exe`。
- `domain/`、`application/`、`presentation/` 的 `.ts` 写法贴近 ArkTS：不用对象展开与解构、对象字面量有声明类型（不用属性简写）、不用 `any`、箭头函数标注返回类型。测试文件（`.mjs`）不受此限。
- 设备测试在已连接的测试机上运行（签名已配置）；`hdc list targets` 为空时先 `hdc tconn <上次的地址>` 重连。每次改代码后重新签名两个目标。
- 提交钩子拒绝存在未暂存修改或未跟踪文件的提交。开始执行前本计划文件已单独提交；每个 Task 提交前用 `git status --short` 确认工作区只剩该 Task 列出的文件。

---

## 文件结构

| 文件 | 职责 |
|---|---|
| `entry/src/main/ets/application/SerialDatabase.ts`（新）、`SqlPort.ts`（改注释） | 让全部数据库调用依次执行 |
| `entry/src/main/ets/domain/Stats.ts`（改） | 新增 `totalAfterSave` |
| `entry/src/main/ets/domain/CountCircles.ts`（改） | 记数圈改为整除优先，每段给出末圈代表的数量 |
| `entry/src/main/ets/application/StatsService.ts`（改） | 新增 `savedTotal` |
| `entry/src/main/ets/application/DatabaseSetup.ts`（改） | 正式库名与测试库名的选择 `databaseNameFor` |
| `entry/src/main/ets/presentation/Format.ts`（新） | 日期、数字、数量的显示格式 |
| `entry/src/main/ets/presentation/TodayView.ts`（新） | 今日页页头与台账行的显示模型、“按目标记录”的写入内容、记数圈说明 |
| `entry/src/main/ets/presentation/RecordPanel.ts`（新） | 记录面板的文案、输入解析、预填与切换提示 |
| `entry/src/main/ets/presentation/Errors.ts`（新） | 错误对应的提示文字、能否重试 |
| `entry/src/main/ets/presentation/TaskForm.ts`（新） | 新建日课表单的解析、实时提示（圈数、子项合计、同名）与错误归属字段 |
| `entry/src/main/ets/infrastructure/SystemClock.ets`（新） | 系统时钟 |
| `entry/src/main/ets/infrastructure/Feedback.ets`（新） | 保存成功的震动、是否减少动效 |
| `entry/src/main/ets/infrastructure/AppServices.ets`（新） | 启动装配、取用服务、回到前台的信号 |
| `entry/src/main/ets/entryability/EntryAbility.ets`（改） | 启动服务、回到前台发信号 |
| `entry/src/main/ets/pages/Index.ets`（改） | 启动等待与失败页、字体注册、导航与带图标的三个标签 |
| `entry/src/main/ets/pages/Theme.ets`（新） | 字体名、字号、尺寸、圆角常量（取自 `design.css`） |
| `entry/src/main/ets/pages/Icon.ets`（新） | 设计稿的线条图标 |
| `entry/src/main/ets/pages/today/*.ets`（新） | 今日页、台账行、记数圈、莲花、记录面板 |
| `entry/src/main/ets/pages/task/TaskCreatePage.ets`（新） | 新建普通日课 |
| `entry/src/main/resources/base/element/color.json`（改）、`dark/element/color.json`（新） | 浅色与深色色值，与 `design.css` 一一对应 |
| `entry/src/main/resources/rawfile/fonts/`（新） | 字体子集与 OFL 许可证 |
| `entry/src/main/module.json5`（改） | 声明震动权限 |
| `品牌/subset_font.py`（新）、`品牌/字体子集.txt`（新，生成） | 生成字体子集与所收字符清单 |
| `tests/serial-database.test.mjs`、`tests/presentation-*.test.mjs`、`tests/font-coverage.test.mjs`、`tests/design-colors.test.mjs`、`tests/page-builders.test.mjs`（新） | 电脑端测试；最后一个守护页面里带参数的 `@Builder` |
| `tests/count-circles.test.mjs`、`tests/layering.test.mjs`、`scripts/check.ps1`（改） | 记数圈新规则；`presentation/` 的分层守护与类型检查 |
| `tests/daily-rules.test.mjs`、`tests/stats-service.test.mjs`、`tests/database-setup.test.mjs`（改） | 保存后累计与测试库名的用例 |
| `README.md`（改） | 字体子集的生成命令 |
| `entry/src/ohosTest/ets/test/TodayUi.test.ets`（新）、`Services.test.ets`、`TestAbility.ets`、`scripts/device-test.ps1`（改） | 设备用例 17 → 20 |

---

### Task 1: 数据层与规则补充：排队、保存后累计、测试库、记数圈整除优先

四部分各自先写失败的测试再实现；全部通过后一起检查、提交。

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

// 服务在事务前先读设置（today），同时发出时谁先进事务取决于微任务次序；并发阶段只断言都成功，结果在之后依次读出。
test('page calls made at the same time all succeed through SerialDatabase', async () => {
  const serial = servicesOn(new SerialDatabase(await openPreparedDatabase()));
  const id = await serial.tasks.createTask(chant);
  const results = await Promise.allSettled([
    serial.days.dayView('2026-11-05'),
    serial.records.setDailyQuantity({ taskId: id, date: '2026-11-05', expected: null }, 500),
    serial.stats.overview(),
  ]);
  assert.deepEqual(results.map(result => result.status), ['fulfilled', 'fulfilled', 'fulfilled']);
  assert.equal((await serial.days.dayView('2026-11-05')).tasks[0].actual, 500);
  assert.equal((await serial.stats.overview()).tasks[0].total, 500);
});
```

不排队时同时发出的事务会失败，由第 1 项在裸数据库上证明，这里不再重复（它依赖微任务次序，可能时过时不过）。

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

#### 1.4 记数圈整除优先

规则见[视觉方向](../../product.md#视觉方向念佛记数图)与本计划“取舍”。单一目标：目标有 5～10 的约数时，圈数取其中最大的一个；否则每圈取 1、2、3、5 乘以 10 的整数次方中够用的最小值，最后一圈只代表余数。子任务：能同时整除各子项、总圈数在 5～上限之间（或每圈为 1）时取最小的这样的每圈数；否则沿用原来逐级放大的换算。单一目标与“只有一个子项”走同一个函数，结果一致。

**Files:**
- Modify: `entry/src/main/ets/domain/CountCircles.ts`
- Test: `tests/count-circles.test.mjs`

- [ ] **Step 1: 写失败的测试**

In `tests/count-circles.test.mjs` replace the five tests from `'the unit is the smallest 1/2/3/5 x 10^k that keeps at most ten circles'` through `'many small subtasks coarsen the unit until the circles fit'`（顺序圈与长期目标两项保留不动）with:

```js
const seg = (circles, filled, lastCircle = null) => ({ circles, filled, lastCircle });

test('the unit divides the target evenly into five to ten circles when it can', () => {
  const even = [[7, 1], [10, 1], [20, 2], [49, 7], [108, 12], [320, 32], [500, 50], [3000, 300], [30000, 3000], [100000, 10000]];
  for (const [target, unit] of even) assert.equal(circleUnit(target), unit, `target ${target}`);
});

test('otherwise the unit is the smallest 1/2/3/5 x 10^k that keeps at most ten circles', () => {
  const nice = [[1, 1], [3, 1], [11, 2], [13, 2], [22, 3], [31, 5], [33, 5], [47, 5]];
  for (const [target, unit] of nice) assert.equal(circleUnit(target), unit, `target ${target}`);
  assert.throws(() => circleUnit(0));
  assert.throws(() => circleUnit(2.5));
});

test('daily circles fill by actual quantity and never exceed the target', () => {
  assert.deepEqual(dailyCircles(500, 320), { unit: 50, segments: [seg(10, 6.4)], overflow: 0 });
  assert.deepEqual(dailyCircles(500, null), { unit: 50, segments: [seg(10, 0)], overflow: 0 });
  assert.deepEqual(dailyCircles(3000, 3400), { unit: 300, segments: [seg(10, 10)], overflow: 400 });
  assert.deepEqual(dailyCircles(49, 21), { unit: 7, segments: [seg(7, 3)], overflow: 0 });
  assert.deepEqual(dailyCircles(108, 108), { unit: 12, segments: [seg(9, 9)], overflow: 0 });
  assert.deepEqual(dailyCircles(1, 1), { unit: 1, segments: [seg(1, 1)], overflow: 0 });
  const large = dailyCircles(30000, 19600);
  assert.deepEqual([large.unit, large.segments[0].circles, large.segments[0].lastCircle], [3000, 10, null]);
  assert.ok(Math.abs(large.segments[0].filled - 19600 / 3000) < 1e-9);
});

test('when the target does not divide evenly the last circle stands for the remainder', () => {
  assert.deepEqual(dailyCircles(13, 7), { unit: 2, segments: [seg(7, 3.5, 1)], overflow: 0 });
  assert.deepEqual(dailyCircles(13, 12).segments, [seg(7, 6, 1)]);
  assert.deepEqual(dailyCircles(13, 13).segments, [seg(7, 7, 1)]);
  assert.deepEqual(dailyCircles(22, 22).segments, [seg(8, 8, 1)]);
  assert.deepEqual(dailyCircles(47, null).segments, [seg(10, 0, 2)]);
});

test('subtask circles share a unit that divides every part', () => {
  assert.deepEqual(subtaskCircles([21, 28], [21, null]), { unit: 7, segments: [seg(3, 3), seg(4, 0)], overflow: 0 });
  assert.deepEqual(subtaskCircles([200, 300], [200, null]), { unit: 50, segments: [seg(4, 4), seg(6, 0)], overflow: 0 });
  assert.deepEqual(subtaskCircles([200, 300], [200, 120]).segments, [seg(4, 4), seg(6, 2.4)]);
  assert.deepEqual(subtaskCircles([150, 300], [150, null]).segments, [seg(3, 3), seg(6, 0)]);
  assert.equal(subtaskCircles([200, 300], [400, 300]).overflow, 200);
  assert.equal(subtaskCircles([200, 300], [null, null]).overflow, 0);
});

test('subtasks keep the five-circle floor and otherwise coarsen a 1/2/3/5 unit until the circles fit', () => {
  assert.deepEqual(subtaskCircles([7, 7], [7, null]), { unit: 2, segments: [seg(4, 4, 1), seg(4, 0, 1)], overflow: 0 });
  const many = subtaskCircles([14, 14, 14, 14, 14, 15, 15], [null, null, null, null, null, null, null]);
  assert.equal(many.unit, 20);
  assert.deepEqual(many.segments.map(s => [s.circles, s.lastCircle]), [[1, 14], [1, 14], [1, 14], [1, 14], [1, 14], [1, 15], [1, 15]]);
  assert.deepEqual(subtaskCircles([13], [7]), dailyCircles(13, 7));
  assert.throws(() => subtaskCircles([200], [null, null]));
});

test('the largest goals are converted at once', () => {
  const started = Date.now();
  const largest = dailyCircles(Number.MAX_SAFE_INTEGER, null);
  assert.equal(largest.unit, 1e15);
  assert.equal(largest.segments[0].circles, 10);
  assert.equal(subtaskCircles([Number.MAX_SAFE_INTEGER - 1, 1], [null, null]).segments.length, 2);
  assert.ok(Date.now() - started < 50, 'converting must not scan divisors');
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `node --import ./tests/register-ets.mjs --test tests/count-circles.test.mjs`
Expected: FAIL：整除的用例（49、108、320、21＋28 等）圈数不对，各段缺 `lastCircle`。

- [ ] **Step 3: 实现**

In `entry/src/main/ets/domain/CountCircles.ts`:

1. Replace the file header comment

```ts
/**
 * 记数圈换算：每圈代表多少、画几个圈、填到哪里。页面只按结果绘制，不自行换算。
 */
```

with

```ts
/**
 * 记数圈换算：每圈代表多少、画几个圈、填到哪里。页面只按结果绘制，不自行换算。
 * 今日的圈整除优先：能把目标（或各子项目标）平均分成 5～10 圈时每圈一样多；
 * 不能时每圈取 1、2、3、5 乘以 10 的整数次方，每段最后一圈只代表余数。
 */
```

2. After `const NICE_STEPS: number[] = [1, 2, 3, 5];` insert

```ts
const MIN_EVEN_CIRCLES: number = 5;
```

3. Replace

```ts
export interface CircleSegment {
  circles: number;  // 本段圈数
  filled: number;   // 已填圈数，可为小数，0..circles
}
```

with

```ts
export interface CircleSegment {
  circles: number;           // 本段圈数
  filled: number;            // 已填圈数，可为小数，0..circles
  lastCircle: number | null; // 本段最后一圈代表的数量；与每圈相同（整除）为 null
}
```

4. Replace everything from `/** 1、2、3、5 乘以 10 的整数次方中，使圈数不超过 10 的最小值。 */` through the end of `subtaskCircles`（即 `circleUnit`、`segment`、`dailyCircles`、`subtaskCircles` 四个函数）with:

```ts
// 1、2、3、5 乘以 10 的整数次方中，使圈数不超过 10 的最小值。
function niceUnit(target: number): number {
  let unit = 1;
  while (Math.ceil(target / unit) > MAX_DAILY_CIRCLES) unit = nextUnit(unit);
  return unit;
}

function circleCount(targets: number[], unit: number): number {
  return targets.reduce((sum: number, target: number): number => sum + Math.ceil(target / unit), 0);
}

// 同时整除各目标、总圈数不超过 limit 的最小每圈数，即能做到的最多圈数；总圈数不足 5 且每圈不是 1 时不用整除，返回 null。
// 从 limit 圈往下试，每次只做几次取余，目标再大也不慢（不按约数枚举，那样大目标要算上亿次）。
function evenUnit(targets: number[], limit: number): number | null {
  const total = targets.reduce((sum: number, target: number): number => sum + target, 0);
  for (let circles = Math.min(limit, total); circles >= 1; circles--) {
    if (total % circles !== 0) continue;
    const unit = total / circles;
    if (targets.every((target: number): boolean => target % unit === 0)) {
      return circles >= MIN_EVEN_CIRCLES || unit === 1 ? unit : null;
    }
  }
  return null;
}

/** 每圈代表的数量：能平均分成 5～10 圈时取圈数最多的分法，否则为 1、2、3、5 乘以 10 的整数次方中够用的最小值。 */
export function circleUnit(target: number): number {
  assertPositiveInteger(target, 'target');
  return evenUnit([target], MAX_DAILY_CIRCLES) ?? niceUnit(target);
}

function segment(target: number, actual: number | null, unit: number): CircleSegment {
  const circles = Math.ceil(target / unit);
  const lastStart = (circles - 1) * unit;
  const lastCircle = target - lastStart === unit ? null : target - lastStart;
  const done = actual === null ? 0 : Math.min(actual, target);
  let filled = circles;
  if (done < target) filled = done <= lastStart ? done / unit : circles - 1 + (done - lastStart) / (target - lastStart);
  return { circles, filled, lastCircle };
}

export function dailyCircles(target: number, actual: number | null): DailyCircles {
  const unit = circleUnit(target);
  const overflow = actual === null ? 0 : Math.max(0, actual - target);
  return { unit, segments: [segment(target, actual, unit)], overflow };
}

/** 子任务按各自目标分段：优先用同时整除各子项的每圈数；做不到时放大每圈数量直到放得下，每个子项至少一圈。 */
export function subtaskCircles(targets: number[], actuals: (number | null)[]): DailyCircles {
  if (targets.length === 0 || targets.length !== actuals.length) {
    throw new Error('Subtask targets and actuals must align');
  }
  targets.forEach((target: number): void => assertPositiveInteger(target, 'subtask target'));
  const total = targets.reduce((sum: number, target: number): number => sum + target, 0);
  const limit = Math.max(MAX_DAILY_CIRCLES, targets.length);
  let unit = evenUnit(targets, limit);
  if (unit === null) {
    unit = niceUnit(total);
    while (circleCount(targets, unit) > limit) unit = nextUnit(unit);
  }
  const shared = unit;
  const segments = targets.map((target: number, index: number): CircleSegment => segment(target, actuals[index], shared));
  const recorded = actuals.some((actual: number | null): boolean => actual !== null);
  const done = actuals.reduce((sum: number, actual: number | null): number => sum + (actual ?? 0), 0);
  return { unit: shared, segments, overflow: recorded ? Math.max(0, done - total) : 0 };
}
```

（`DailyCircles` 接口里 `unit` 的注释改为 `// 每圈代表的数量；不整除时每段最后一圈见 lastCircle`。`sequentialCircles`、`longGoalCircles` 不动。）

- [ ] **Step 4: 运行，确认通过**

Run: `node --import ./tests/register-ets.mjs --test tests/count-circles.test.mjs`
Expected: PASS，9 项。

- [ ] **收尾 1：快速检查**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick`
Expected: `check.ps1 passed`。

- [ ] **收尾 2：提交**

```bash
git add entry/src/main/ets/application/SerialDatabase.ts entry/src/main/ets/application/SqlPort.ts tests/serial-database.test.mjs entry/src/main/ets/domain/Stats.ts entry/src/main/ets/application/StatsService.ts tests/daily-rules.test.mjs tests/stats-service.test.mjs entry/src/main/ets/application/DatabaseSetup.ts entry/src/main/ets/infrastructure/RdbDatabase.ets tests/database-setup.test.mjs entry/src/main/ets/domain/CountCircles.ts tests/count-circles.test.mjs
git commit -m "数据层与规则补充：数据库调用统一排队、保存后累计、界面测试用独立的测试库、记数圈整除优先"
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

分层规则（`ALLOWED`、`PURE`）与检查器在同一个测试文件里：这一步只加 `presentation/` 的违规样例与预期，规则留到 Step 3 再改，先看到检查器漏报。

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

In `tests/layering.test.mjs` replace the layer rules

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

#### 2.2 今日页的页头与台账行

**Files:**
- Create: `entry/src/main/ets/presentation/TodayView.ts`
- Test: `tests/presentation-today.test.mjs`

示例数据与设计稿 `today.html`、`today-cases.html` 一致。

- [ ] **Step 1: 写失败的测试**

Create `tests/presentation-today.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { circleParts, taskRow, targetRecord, todayHeader } from '../entry/src/main/ets/presentation/TodayView.ts';
import { dailyCircles } from '../entry/src/main/ets/domain/CountCircles.ts';

const task = (changes = {}) => ({
  taskId: 't1', name: '念佛', kind: 'COUNT', unit: '声', archived: false, target: 3000, subtasks: [],
  mode: null, actual: null, status: 'NOT_RECORDED', version: null, sequence: null, ...changes,
});
const parts = (morning, evening, targets = [21, 28]) => [
  { key: 'a', name: '早课', target: targets[0], actual: morning },
  { key: 'b', name: '晚课', target: targets[1], actual: evening },
];
const dabei = (changes = {}) => task({ name: '大悲咒', unit: '遍', target: 49, subtasks: parts(null, null), ...changes });
const view = (summary, tasks = [task()]) => ({ date: '2026-11-06', tasks, freeDays: [], summary });
const at = (day, hour, minute) => ({ year: 2026, month: 11, day, hour, minute });
const fills = (count, filled) => Array.from({ length: count }, (_, i) => Math.max(0, Math.min(1, Math.round((filled - i) * 100) / 100)));
const bold = text => ({ text, strong: true });
const plain = text => ({ text, strong: false });

test('the header shows the date, the overview line and the lotus state', () => {
  assert.deepEqual(todayHeader(view({ recorded: 4, total: 6, reached: 1, targeted: 5 }), at(6, 21, 36)), {
    title: '今日日课', dateText: '11月6日 周五', hint: null,
    summaryLine: '已记录 4/6 · 达标 1/5',
    summaryParts: [plain('已记录 '), bold('4/6'), plain(' · 达标 '), bold('1/5')],
    lotus: 'PARTIAL', lotusLabel: '今天已有记录',
  });
  assert.equal(todayHeader(view({ recorded: 0, total: 2, reached: 0, targeted: 1 }), at(6, 10, 5)).lotus, 'EMPTY');
  const full = todayHeader(view({ recorded: 2, total: 3, reached: 2, targeted: 2 }), at(6, 10, 5));
  assert.deepEqual([full.lotus, full.lotusLabel], ['FULL', '今天有目标的日课全部达标']);
  const untargeted = todayHeader(view({ recorded: 1, total: 1, reached: 0, targeted: 0 }), at(6, 10, 5));
  assert.deepEqual([untargeted.summaryLine, untargeted.summaryParts, untargeted.lotus], ['已记录 1/1', [plain('已记录 '), bold('1/1')], 'PARTIAL']);
  const empty = todayHeader(view({ recorded: 0, total: 0, reached: 0, targeted: 0 }, []), at(6, 10, 5));
  assert.deepEqual([empty.summaryLine, empty.summaryParts, empty.lotus, empty.lotusLabel], [null, [], null, null]);
});

test('before the day start the header says the time still counts for the previous day', () => {
  assert.equal(todayHeader(view({ recorded: 0, total: 1, reached: 0, targeted: 1 }), at(7, 1, 20)).hint, '凌晨 1:20 · 仍记为 11月6日');
  assert.equal(todayHeader(view({ recorded: 0, total: 1, reached: 0, targeted: 1 }), at(7, 0, 5)).hint, '凌晨 0:05 · 仍记为 11月6日');
});

test('an unrecorded row with a goal offers recording the goal', () => {
  assert.deepEqual(taskRow(task()), {
    taskId: 't1', name: '念佛', valueText: '未记录', valueSuffix: null, valueTone: 'MUTED',
    circles: { segments: [{ startIndex: 0, fills: fills(10, 0) }], overflowText: null, gold: false },
    note: '每圈 300 声', primaryLabel: '按目标记录 3,000 声', primaryAction: 'RECORD_TARGET',
    accessibilityText: '念佛，进度 0 圈，共 10 圈，未记录，目标 3,000 声',
  });
});

test('a recorded row has no button and reads its progress as one sentence', () => {
  const row = taskRow(task({ mode: 'DIRECT', actual: 1800, status: 'RECORDED', version: { id: 'r', revision: 1 } }));
  assert.deepEqual(row.circles.segments, [{ startIndex: 0, fills: fills(10, 6) }]);
  assert.deepEqual([row.valueText, row.valueSuffix, row.valueTone], ['1,800', '/ 3,000 声', 'NORMAL']);
  assert.deepEqual([row.primaryLabel, row.primaryAction], [null, null]);
  assert.equal(row.accessibilityText, '念佛，进度 6 圈，共 10 圈，1,800 声，目标 3,000 声');
  const half = taskRow(task({ target: 500, mode: 'DIRECT', actual: 320, status: 'RECORDED' }));
  assert.equal(half.accessibilityText, '念佛，进度 6 圈半，共 10 圈，320 声，目标 500 声');
  const small = taskRow(task({ target: 500, mode: 'DIRECT', actual: 10, status: 'RECORDED' }));
  assert.equal(small.accessibilityText, '念佛，进度不到 1 圈，共 10 圈，10 声，目标 500 声');
});

test('reaching the goal turns the value and the circles gold', () => {
  const row = taskRow(task({ name: '往生咒', unit: '遍', target: 108, mode: 'DIRECT', actual: 108, status: 'REACHED' }));
  assert.deepEqual(row.circles, { segments: [{ startIndex: 0, fills: fills(9, 9) }], overflowText: null, gold: true });
  assert.deepEqual([row.valueText, row.valueSuffix, row.valueTone, row.note], ['108 遍 · 已达标', null, 'GOLD', '每圈 12 遍']);
  assert.equal(row.accessibilityText, '往生咒，进度 9 圈，共 9 圈，108 遍，已达标');
});

test('going over the goal marks the excess without adding circles', () => {
  const row = taskRow(task({ mode: 'DIRECT', actual: 3400, status: 'REACHED' }));
  assert.deepEqual(row.circles, { segments: [{ startIndex: 0, fills: fills(10, 10) }], overflowText: '超 400', gold: true });
  assert.deepEqual([row.valueText, row.note], ['3,400 声 · 已达标', '每圈 300 声 · 记了超过目标']);
  assert.equal(row.accessibilityText, '念佛，进度 10 圈，共 10 圈，3,400 声，目标 3,000 声，超 400 声');
});

test('a goal that does not divide evenly names the last circle', () => {
  const row = taskRow(task({ name: '准提咒', unit: '遍', target: 13, mode: 'DIRECT', actual: 7, status: 'RECORDED' }));
  assert.deepEqual(row.circles.segments, [{ startIndex: 0, fills: [1, 1, 1, 0.5, 0, 0, 0] }]);
  assert.equal(row.note, '每圈 2 遍 · 末圈 1 遍');
  assert.equal(row.accessibilityText, '准提咒，进度 3 圈半，共 7 圈，7 遍，目标 13 遍');
  assert.deepEqual(circleParts(dailyCircles(13, null), '遍'), ['每圈 2 遍', '末圈 1 遍']);
  assert.deepEqual(circleParts(dailyCircles(49, null), '遍'), ['每圈 7 遍']);
});

test('a row without a goal draws no circles', () => {
  const recorded = taskRow(task({ name: '拜佛', unit: '拜', target: null, mode: 'DIRECT', actual: 108, status: 'RECORDED' }));
  assert.deepEqual([recorded.valueText, recorded.valueSuffix, recorded.circles, recorded.note, recorded.primaryLabel],
    ['108', '拜', null, '未设目标', null]);
  assert.equal(recorded.accessibilityText, '拜佛，108 拜，未设目标');
  const fresh = taskRow(task({ name: '拜佛', unit: '拜', target: null }));
  assert.deepEqual([fresh.valueTone, fresh.primaryLabel, fresh.primaryAction, fresh.accessibilityText],
    ['MUTED', '记录', 'OPEN_PANEL', '拜佛，未记录，未设目标']);
});

test('subtask circles are split by each part\'s goal and the note lists the parts', () => {
  const row = taskRow(dabei({ subtasks: parts(21, null), mode: 'SUBTASK', actual: 21, status: 'RECORDED' }));
  assert.deepEqual(row.circles.segments, [{ startIndex: 0, fills: [1, 1, 1] }, { startIndex: 3, fills: [0, 0, 0, 0] }]);
  assert.deepEqual([row.valueText, row.valueSuffix], ['21', '/ 49 遍']);
  assert.equal(row.note, '早课 21 · 晚课 未填 · 每圈 7 遍');
  assert.equal(row.accessibilityText, '大悲咒，进度 3 圈，共 7 圈，21 遍，目标 49 遍');
  const direct = taskRow(dabei({ mode: 'DIRECT', actual: 35, status: 'RECORDED' }));
  assert.deepEqual([direct.circles.segments.length, direct.note], [1, '直接填总量 · 每圈 7 遍']);
  const fresh = taskRow(dabei());
  assert.deepEqual([fresh.note, fresh.primaryLabel], ['每圈 7 遍', '按目标记录 49 遍']);
});

test('recording only the morning part fills the morning segment and leaves the evening one empty (AC-37)', () => {
  const row = taskRow(task({ target: 500, subtasks: parts(200, null, [200, 300]), mode: 'SUBTASK', actual: 200, status: 'RECORDED' }));
  assert.deepEqual(row.circles.segments, [{ startIndex: 0, fills: [1, 1, 1, 1] }, { startIndex: 4, fills: [0, 0, 0, 0, 0, 0] }]);
  assert.equal(row.note, '早课 200 · 晚课 未填 · 每圈 50 声');
  const saved = taskRow(task({ target: 500, subtasks: parts(200, 0, [200, 300]), mode: 'SUBTASK', actual: 200, status: 'RECORDED' }));
  assert.equal(saved.note, '早课 200 · 晚课 未填 · 每圈 50 声', 'a part saved as zero reads as not filled');
});

test('split circles that cannot divide evenly do not name a last circle', () => {
  const row = taskRow(task({ unit: '遍', target: 14, subtasks: parts(7, null, [7, 7]), mode: 'SUBTASK', actual: 7, status: 'RECORDED' }));
  assert.deepEqual(row.circles.segments, [{ startIndex: 0, fills: [1, 1, 1, 1] }, { startIndex: 4, fills: [0, 0, 0, 0] }]);
  assert.equal(row.note, '早课 7 · 晚课 未填 · 每圈 2 遍');
});

test('large goals group the numbers', () => {
  const row = taskRow(task({ target: 30000 }));
  assert.deepEqual([row.note, row.primaryLabel], ['每圈 3,000 声', '按目标记录 30,000 声']);
});

test('sequential rows are not part of this plan', () => {
  assert.throws(() => taskRow(task({ kind: 'SEQUENTIAL' })), /Sequential/);
});

test('recording the goal sets the total, or every part to its own goal', () => {
  assert.deepEqual(targetRecord(task()), { mode: 'DIRECT', quantity: 3000, values: [] });
  assert.deepEqual(targetRecord(dabei()), {
    mode: 'SUBTASK', quantity: 49, values: [{ key: 'a', quantity: 21 }, { key: 'b', quantity: 28 }],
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
 * 今日页的显示模型：页头（日期、日界提示、概览、三档莲花）与记数台账的每一行
 * （名称、当日数值、记数圈、小字说明、主按钮、读屏整句）。记数圈换算用 domain/CountCircles，页面只按这里的结果绘制。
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

/** 一段文字；strong 为真时加粗（概览里的数字）。 */
export interface TextPart {
  text: string;
  strong: boolean;
}

export interface TodayHeader {
  title: string;
  dateText: string;
  hint: string | null;          // 尚未到日界时间时提示仍记为前一天
  summaryLine: string | null;   // 概览整句，读屏用；没有日课时为 null
  summaryParts: TextPart[];     // 同一句拆成段，数字加粗
  lotus: LotusState | null;
  lotusLabel: string | null;    // 莲花的读屏文字
}

export interface CircleRow {
  startIndex: number; // 本段第一个圈在整组里的序号，填充动画按它错开
  fills: number[];    // 每圈填充比例 0..1，保留两位小数
}

export interface RowCircles {
  segments: CircleRow[];
  overflowText: string | null; // “超 400”
  gold: boolean;               // 已达标时已填的圈用金色
}

export type RowAction = 'RECORD_TARGET' | 'OPEN_PANEL';
export type ValueTone = 'NORMAL' | 'MUTED' | 'GOLD';

export interface TaskRowModel {
  taskId: string;
  name: string;
  valueText: string;           // “1,800”“108 遍 · 已达标”“未记录”
  valueSuffix: string | null;  // 小字：“/ 3,000 声”；没有目标时为单位
  valueTone: ValueTone;        // 未记录为次要灰，已达标为金色
  circles: RowCircles | null;  // 没有目标不画圈
  note: string;                // 行下方小字：分项、每圈多少、末圈、超过目标，或“未设目标”
  primaryLabel: string | null; // 只在未记录的行；已记录的行尾是箭头，点整行修改
  primaryAction: RowAction | null;
  accessibilityText: string;   // 整行的读屏文字：日课名加一句完整进度
}

/** 行上“按目标记录”要写入的内容：数量写 quantity，有子任务时写 values。 */
export interface TargetRecord {
  mode: 'DIRECT' | 'SUBTASK';
  quantity: number;
  values: SubtaskValue[];
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function textPart(text: string, strong: boolean): TextPart {
  const part: TextPart = { text: text, strong: strong };
  return part;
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
  let summaryParts: TextPart[] = [];
  let lotus: LotusState | null = null;
  if (view.tasks.length > 0) {
    summaryParts = [textPart('已记录 ', false), textPart(`${summary.recorded}/${summary.total}`, true)];
    if (summary.targeted > 0) {
      summaryParts.push(textPart(' · 达标 ', false), textPart(`${summary.reached}/${summary.targeted}`, true));
    }
    lotus = lotusOf(summary.recorded, summary.reached, summary.targeted);
  }
  const header: TodayHeader = {
    title: '今日日课', dateText: `${monthDay(view.date)} ${weekday(view.date)}`, hint: hint,
    summaryLine: summaryParts.length === 0 ? null : summaryParts.map((part: TextPart): string => part.text).join(''),
    summaryParts: summaryParts,
    lotus: lotus, lotusLabel: lotus === null ? null : LOTUS_LABELS.get(lotus) as string,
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

/** 记数圈的说明：“每圈 7 遍”；不分段且不整除时再加“末圈 1 遍”。新建日课的目标提示也用它。 */
export function circleParts(circles: DailyCircles, unit: string): string[] {
  const parts: string[] = [`每圈 ${amount(circles.unit, unit)}`.trim()];
  const last = circles.segments.length === 1 ? circles.segments[0].lastCircle : null;
  if (last !== null) parts.push(`末圈 ${amount(last, unit)}`.trim());
  return parts;
}

// 带前导空格，拼成“进度 6 圈半”“进度不到 1 圈”。
function circleWords(filled: number): string {
  if (filled === Math.floor(filled)) return ` ${filled} 圈`;
  if (filled < 1) return '不到 1 圈';
  return ` ${Math.floor(filled)} 圈半`;
}

function spoken(task: DayTask, circles: DailyCircles | null): string {
  const value = task.actual === null ? '未记录' : amount(task.actual, task.unit);
  if (task.target === null || circles === null) return `${task.name}，${value}，未设目标`;
  let total = 0;
  let filled = 0;
  circles.segments.forEach((segment: CircleSegment): void => {
    total += segment.circles;
    filled += segment.filled;
  });
  let ending = `目标 ${amount(task.target, task.unit)}`;
  if (circles.overflow > 0) ending = `${ending}，超 ${amount(circles.overflow, task.unit)}`;
  else if (task.status === 'REACHED') ending = '已达标';
  return `${task.name}，进度${circleWords(Math.round(filled * 100) / 100)}，共 ${total} 圈，${value}，${ending}`;
}

function noteOf(task: DayTask, circles: DailyCircles | null): string {
  if (circles === null) return '未设目标';
  const parts: string[] = [];
  if (task.subtasks.length > 0 && task.mode === 'DIRECT') parts.push('直接填总量');
  if (task.subtasks.length > 0 && task.mode === 'SUBTASK') {
    task.subtasks.forEach((line: SubtaskLine): void => {
      // 留空的子项按 0 保存；0 与没填一样读作“未填”。
      parts.push(`${line.name} ${line.actual === null || line.actual === 0 ? '未填' : grouped(line.actual)}`);
    });
  }
  circleParts(circles, task.unit).forEach((part: string): void => {
    parts.push(part);
  });
  if (circles.overflow > 0) parts.push('记了超过目标');
  return parts.join(' · ');
}

export function taskRow(task: DayTask): TaskRowModel {
  if (task.kind === 'SEQUENTIAL') throw new Error('Sequential task rows arrive in plan C2');
  const target = task.target;
  const circles = target === null ? null : circlesOf(task, target);
  const reached = task.status === 'REACHED';
  let valueText = '未记录';
  let valueSuffix: string | null = null;
  let valueTone: ValueTone = 'MUTED';
  let primaryLabel: string | null = null;
  let primaryAction: RowAction | null = null;
  if (task.actual === null) {
    primaryLabel = target === null ? '记录' : `按目标记录 ${amount(target, task.unit)}`;
    primaryAction = target === null ? 'OPEN_PANEL' : 'RECORD_TARGET';
  } else if (reached) {
    valueText = `${amount(task.actual, task.unit)} · 已达标`;
    valueTone = 'GOLD';
  } else {
    valueText = grouped(task.actual);
    valueSuffix = target === null ? task.unit : `/ ${amount(target, task.unit)}`;
    valueTone = 'NORMAL';
  }
  let rowCircles: RowCircles | null = null;
  if (circles !== null) {
    const built: RowCircles = {
      segments: rowsOf(circles), overflowText: circles.overflow > 0 ? `超 ${grouped(circles.overflow)}` : null, gold: reached,
    };
    rowCircles = built;
  }
  const row: TaskRowModel = {
    taskId: task.taskId,
    name: task.name,
    valueText: valueText,
    valueSuffix: valueSuffix,
    valueTone: valueTone,
    circles: rowCircles,
    note: noteOf(task, circles),
    primaryLabel: primaryLabel,
    primaryAction: primaryAction,
    accessibilityText: spoken(task, circles),
  };
  return row;
}

/** 行上的“按目标记录”：没有子任务写目标总量，有子任务把各子项填为各自目标。 */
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
Expected: PASS，14 项。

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
  afterSaveText, clearLabel, panelPrefill, panelTitle, parseQuantity, previousText, quantitySaveAction, subtaskSaveAction,
  subtaskSum, subtaskValues, SWITCH_PENDING_HINT, switchWarning, targetShortcut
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
  assert.equal(targetShortcut(3000), '按目标 3,000');
  assert.equal(previousText(task({ mode: 'DIRECT', actual: 1800 })), '原为 1,800 声');
  assert.equal(previousText(task()), null);
});

test('a panel opened before the day turned keeps its day and says so once today has moved on', () => {
  const opened = '2026-11-06';
  const now = '2026-11-07';
  assert.equal(panelTitle(opened), '11月6日 · 当天累计总量');
  assert.deepEqual(quantitySaveAction(opened, now, parseQuantity('700'), '声'), { label: '将11月6日设为 700 声', enabled: true });
  assert.equal(clearLabel(opened, now), '删除11月6日的记录');
  assert.equal(switchWarning('SUBTASK', 'DIRECT', opened, now), '切换会替换这天已填的分项');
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
  assert.equal(SWITCH_PENDING_HINT, '先选“取消”或“切换”');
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
  assert.deepEqual(panelPrefill(task({ subtasks: lines(200, 0), mode: 'SUBTASK', actual: 200 })).subtaskTexts, ['200', '']);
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
/** 切换提示条出现期间，保存按钮下方的说明。 */
export const SWITCH_PENDING_HINT: string = '先选“取消”或“切换”';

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

/** “按目标”旁的小字：这天已有记录时写原来的量。 */
export function previousText(task: DayTask): string | null {
  return task.actual === null ? null : `原为 ${amount(task.actual, task.unit)}`;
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
    subtaskTexts: task.subtasks.map((line: SubtaskLine): string => line.actual === null || line.actual === 0 ? '' : String(line.actual)),
  };
  return prefill;
}
```

- [ ] **Step 4: 运行，确认通过**

Run: `node --import ./tests/register-ets.mjs --test tests/presentation-record-panel.test.mjs`
Expected: PASS，8 项。

#### 2.4 错误提示

**Files:**
- Create: `entry/src/main/ets/presentation/Errors.ts`
- Test: `tests/presentation-errors.test.mjs`

- [ ] **Step 1: 写失败的测试**

Create `tests/presentation-errors.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { errorMessage, retryable } from '../entry/src/main/ets/presentation/Errors.ts';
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

test('only failures that are not a rule refusal offer a retry', () => {
  assert.equal(retryable(new Error('disk I/O error')), true);
  assert.equal(retryable(rule('STALE_RECORD')), false);
});

test('unexpected failures fall back to a safe general message', () => {
  assert.equal(errorMessage(rule('SOMETHING_NEW'), 'RECORD'), '没有保存成功，原记录未改动');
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
 * 记录面板的通用失败旁边有“重试”按钮（设计稿 sheet-error），所以 RECORD 的通用提示不再写“请重试”。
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
  ['RECORD', '没有保存成功，原记录未改动'],
  ['TASK', '没有保存成功，日课没有建立。请重试'],
  ['LOAD', '没有读取成功，记录没有改动。请重试'],
]);

export function errorMessage(error: Error, context: ErrorContext): string {
  const fallback = FALLBACKS.get(context) as string;
  if (!(error instanceof RuleViolation) || context === 'LOAD') return fallback;
  const messages = context === 'RECORD' ? RECORD_MESSAGES : TASK_MESSAGES;
  return messages.get((error as RuleViolation).code) ?? fallback;
}

/** 规则拒绝（如记录刚在别处更新过）重试也一样，不提供“重试”；其余失败（如读写出错）可以原样再试一次。 */
export function retryable(error: Error): boolean {
  return !(error instanceof RuleViolation);
}
```

- [ ] **Step 4: 运行，确认通过**

Run: `node --import ./tests/register-ets.mjs --test tests/presentation-errors.test.mjs`
Expected: PASS，4 项。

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
  UNIT_CHOICES, buildNewTask, duplicateNameHint, startDateText, subtaskSumHint, targetHint, taskErrorField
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

test('the daily goal line shows how the goal turns into circles', () => {
  assert.equal(targetHint('49', '遍', []), '7 圈，每圈 7 遍');
  assert.equal(targetHint('13', '遍', []), '7 圈，每圈 2 遍，末圈 1 遍');
  assert.equal(targetHint('30000', '声', []), '10 圈，每圈 3,000 声');
  assert.equal(targetHint('49', '遍', rows(['早课', '21'], ['晚课', '28'])), '7 圈，每圈 7 遍');
  assert.equal(targetHint('14', '遍', rows(['早课', '7'], ['晚课', '7'])), '8 圈，每圈 2 遍');
  assert.equal(targetHint('49', '遍', rows(['早课', '21'], ['晚课', '21'])), '7 圈，每圈 7 遍', 'parts that do not add up yet use the daily goal');
  assert.equal(targetHint('49', '', []), '7 圈，每圈 7');
  for (const empty of ['', '0', 'abc']) assert.equal(targetHint(empty, '遍', []), null, empty);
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
import { dailyCircles, subtaskCircles, type CircleSegment, type DailyCircles } from '../domain/CountCircles';
import { RuleViolation } from '../domain/DailyRecord';
import type { LocalDate } from '../domain/LocalDate';
import type { TaskDefinition } from '../domain/TaskRules';
import { grouped, monthDay } from './Format';
import { circleParts } from './TodayView';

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

/** 每日目标下方的实时提示：“7 圈，每圈 7 遍”。子项已填齐且合计等于目标时按分段换算；目标空或不是正整数为 null。 */
export function targetHint(dailyTarget: string, unit: string, rows: SubtaskRow[]): string | null {
  const target = parseOptional(dailyTarget);
  if (target === null || target === undefined || target === 0) return null;
  const parts: number[] = [];
  let partsValid = true;
  for (const row of filledRows(rows)) {
    const value = parseOptional(row.target);
    if (value === null || value === undefined || value === 0) partsValid = false;
    else parts.push(value);
  }
  const sum = parts.reduce((total: number, value: number): number => total + value, 0);
  const circles: DailyCircles = partsValid && parts.length > 0 && sum === target
    ? subtaskCircles(parts, parts.map((): number | null => null))
    : dailyCircles(target, null);
  const count = circles.segments.reduce((total: number, segment: CircleSegment): number => total + segment.circles, 0);
  return [`${count} 圈`].concat(circleParts(circles, unit.trim())).join('，');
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
Expected: PASS，8 项。

- [ ] **收尾 1：快速检查**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick`
Expected: `check.ps1 passed`。

- [ ] **收尾 2：提交**

```bash
git add tests/layering.test.mjs scripts/check.ps1 entry/src/main/ets/presentation/Format.ts tests/presentation-format.test.mjs entry/src/main/ets/presentation/TodayView.ts tests/presentation-today.test.mjs entry/src/main/ets/presentation/RecordPanel.ts tests/presentation-record-panel.test.mjs entry/src/main/ets/presentation/Errors.ts tests/presentation-errors.test.mjs entry/src/main/ets/presentation/TaskForm.ts tests/presentation-task-form.test.mjs
git commit -m "新增 presentation 层：分层守护、显示格式、今日台账行、记录面板、错误提示与新建日课表单"
```

---

### Task 3: 色值与字体子集

**Files:**
- Modify: `entry/src/main/resources/base/element/color.json`、`entry/src/main/module.json5`、`entry/src/main/ets/pages/Index.ets`、`README.md`
- Create: `entry/src/main/resources/dark/element/color.json`、`品牌/subset_font.py`、`品牌/字体子集.txt`（生成）、`entry/src/main/resources/rawfile/fonts/LXGWWenKai-Subset.ttf`（生成）、`entry/src/main/resources/rawfile/fonts/OFL.txt`（复制）
- Test: `tests/font-coverage.test.mjs`、`tests/design-colors.test.mjs`

色值的唯一来源是 `docs/design/design.css`；应用的 `color.json` 是它的副本，名称把 `-` 换成 `_`，由测试保证两者一致。

- [ ] **Step 1: 写失败的测试**

Create `tests/font-coverage.test.mjs`:

```js
// 界面文案用到的每个字都必须在字体子集里，且子集字体真有这个字的字形；改了文案后运行 python 品牌/subset_font.py 重新生成。
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const SOURCES = ['entry/src/main/ets/presentation', 'entry/src/main/ets/pages'];
const FONT = join(root, 'entry/src/main/resources/rawfile/fonts/LXGWWenKai-Subset.ttf');
const MANIFEST = join(root, '品牌/字体子集.txt');

function files(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...files(full));
    else if (name.endsWith('.ts') || name.endsWith('.ets')) out.push(full);
  }
  return out;
}

// 读 TrueType 字体的 cmap，返回有字形的码位（只认 Windows Unicode 的格式 4 与格式 12）。表缺失或不是 TrueType 时断言失败。
function mappedCodePoints(buffer) {
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const version = view.getUint32(0);
  assert.ok(version === 0x00010000 || version === 0x4f54544f, 'not a TrueType/OpenType font');
  const tables = new Map();
  for (let i = 0; i < view.getUint16(4); i++) {
    const at = 12 + i * 16;
    tables.set(String.fromCharCode(...buffer.subarray(at, at + 4)), view.getUint32(at + 8));
  }
  for (const tag of ['cmap', 'maxp', 'glyf', 'loca']) assert.ok(tables.has(tag), `font has no ${tag} table`);
  const numGlyphs = view.getUint16(tables.get('maxp') + 4);
  const cmap = tables.get('cmap');
  const points = new Set();
  const add = (codePoint, glyph) => { if (glyph !== 0 && glyph < numGlyphs) points.add(codePoint); };
  for (let i = 0; i < view.getUint16(cmap + 2); i++) {
    const platform = view.getUint16(cmap + 4 + i * 8);
    const encoding = view.getUint16(cmap + 6 + i * 8);
    const sub = cmap + view.getUint32(cmap + 8 + i * 8);
    if (platform !== 3 || (encoding !== 1 && encoding !== 10)) continue;
    const format = view.getUint16(sub);
    if (format === 4) {
      const segX2 = view.getUint16(sub + 6);
      const ends = sub + 14;
      const starts = ends + segX2 + 2;
      const deltas = starts + segX2;
      const offsets = deltas + segX2;
      for (let s = 0; s < segX2; s += 2) {
        const start = view.getUint16(starts + s);
        const end = view.getUint16(ends + s);
        const delta = view.getInt16(deltas + s);
        const rangeOffset = view.getUint16(offsets + s);
        for (let codePoint = start; codePoint <= end && codePoint !== 0xffff; codePoint++) {
          if (rangeOffset === 0) {
            add(codePoint, (codePoint + delta) & 0xffff);
          } else {
            const glyph = view.getUint16(offsets + s + rangeOffset + (codePoint - start) * 2);
            add(codePoint, glyph === 0 ? 0 : (glyph + delta) & 0xffff);
          }
        }
      }
    } else if (format === 12) {
      for (let g = 0; g < view.getUint32(sub + 12); g++) {
        const at = sub + 16 + g * 12;
        const start = view.getUint32(at);
        const end = view.getUint32(at + 4);
        const first = view.getUint32(at + 8);
        for (let codePoint = start; codePoint <= end; codePoint++) add(codePoint, first + codePoint - start);
      }
    }
  }
  return points;
}

test('every character the interface shows is in the bundled font subset', () => {
  const manifest = new Set(readFileSync(MANIFEST, 'utf8').replace(/\r?\n/g, ''));
  const missing = new Set();
  for (const dir of SOURCES) {
    for (const file of files(join(root, dir))) {
      for (const ch of readFileSync(file, 'utf8')) if (ch.codePointAt(0) > 0x7e && !/\s/.test(ch) && !manifest.has(ch)) missing.add(ch);
    }
  }
  assert.deepEqual([...missing], [], 'run: python 品牌/subset_font.py');
  assert.ok(existsSync(join(root, 'entry/src/main/resources/rawfile/fonts/OFL.txt')));
});

test('the subset font has a glyph for every listed character', () => {
  const mapped = mappedCodePoints(readFileSync(FONT));
  const listed = [...readFileSync(MANIFEST, 'utf8').replace(/\r?\n/g, '')];
  assert.ok(listed.length > 7000, 'the list should hold GB2312 and the interface text');
  assert.deepEqual(listed.filter(ch => !mapped.has(ch.codePointAt(0))), [], 'run: python 品牌/subset_font.py');
});
```

（解析函数已对照 fontTools 核对：对字体原件 `LXGWWenKai-Regular.ttf` 两者都得出 46,926 个有字形的码位。）

Create `tests/design-colors.test.mjs`:

```js
// 色值只在 docs/design/design.css 定义；应用资源 color.json 是它的副本，浅色与深色须逐项一致（名称里的 - 换成 _）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = path => readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)), 'utf8');
const css = read('docs/design/design.css');

// 设计稿的颜色写作 #RRGGBB 或 rgba()；ArkUI 资源写作 #RRGGBB 或 #AARRGGBB。
function arkColor(value) {
  if (value.startsWith('#')) return value.toUpperCase();
  const [r, g, b, a] = value.slice(5, -1).split(',').map(part => Number(part.trim()));
  const hex = n => n.toString(16).padStart(2, '0').toUpperCase();
  return `#${hex(Math.round(a * 255))}${hex(r)}${hex(g)}${hex(b)}`;
}

function designTokens(selector) {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, selector);
  const block = css.slice(start, css.indexOf('}', start));
  const tokens = {};
  for (const [, name, value] of block.matchAll(/--([a-z-]+):\s*(#[0-9A-Fa-f]{6}|rgba\([^)]*\))/g)) tokens[name.replace(/-/g, '_')] = arkColor(value);
  return tokens;
}

function appColors(path) {
  const colors = {};
  for (const { name, value } of JSON.parse(read(path)).color) colors[name] = value.toUpperCase();
  return colors;
}

test('the app colors are the design tokens, in light and in dark', () => {
  assert.equal(arkColor('rgba(43, 42, 39, .38)'), '#612B2A27');
  assert.deepEqual(appColors('entry/src/main/resources/base/element/color.json'), designTokens(':root'));
  assert.deepEqual(appColors('entry/src/main/resources/dark/element/color.json'), designTokens(':root[data-theme="dark"]'));
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `node --test tests/font-coverage.test.mjs tests/design-colors.test.mjs`
Expected: FAIL：`品牌/字体子集.txt` 不存在；`color.json` 只有 `page_background`，深色文件不存在。

- [ ] **Step 3: 写生成脚本并生成**

Create `品牌/subset_font.py`:

```python
"""生成应用内置的霞鹜文楷子集（ADR-025）。

用法：python 品牌/subset_font.py
收字：GB2312 全部字符（含 6763 个汉字与符号）+ ASCII 可打印字符 + presentation/ 与 pages/ 源码里出现的全部非 ASCII 字符。
输出：entry/src/main/resources/rawfile/fonts/LXGWWenKai-Subset.ttf、同目录的 OFL.txt，以及收字清单 品牌/字体子集.txt。
字体原件缺任何一个要收的字时报错退出、不写文件（fontTools 会静默跳过缺字）。
界面文案改动后重新运行；tests/font-coverage.test.mjs 检查清单覆盖了界面用字、子集字体里每个字都有字形。
"""
import os
import shutil
import sys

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
    missing = [ch for ch in text if ord(ch) not in font.getBestCmap()]
    if missing:
        print("字体原件缺这些字，请改用其他写法：" + "".join(missing), file=sys.stderr)
        sys.exit(1)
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
Expected: 打印字符数（约 7500）与体积（几 MB），生成三个文件。字体原件不在库里时按 README“品牌资源”先下载。（2026-11-06 核对：字体原件覆盖 GB2312 的全部 7,445 个字符。）

- [ ] **Step 4: 色值**

Replace `entry/src/main/resources/base/element/color.json` with:

```json
{
  "color": [
    { "name": "paper", "value": "#F3EEE2" },
    { "name": "surface", "value": "#FBF8F1" },
    { "name": "ink", "value": "#2E5A4C" },
    { "name": "on_ink", "value": "#F5F1E8" },
    { "name": "ink_soft", "value": "#DCE6DF" },
    { "name": "sage", "value": "#8BA597" },
    { "name": "gold_fill", "value": "#A07C30" },
    { "name": "gold_text", "value": "#7E5F1E" },
    { "name": "text", "value": "#2B2A27" },
    { "name": "muted", "value": "#6F6A60" },
    { "name": "rule", "value": "#E2DCCD" },
    { "name": "control", "value": "#8F8774" },
    { "name": "danger", "value": "#A2412F" },
    { "name": "notice", "value": "#EFE6CF" },
    { "name": "knob", "value": "#FFFFFF" },
    { "name": "scrim", "value": "#612B2A27" }
  ]
}
```

Create `entry/src/main/resources/dark/element/color.json`:

```json
{
  "color": [
    { "name": "paper", "value": "#131716" },
    { "name": "surface", "value": "#1C2220" },
    { "name": "ink", "value": "#7FB39E" },
    { "name": "on_ink", "value": "#10221B" },
    { "name": "ink_soft", "value": "#24352E" },
    { "name": "sage", "value": "#6E8A7D" },
    { "name": "gold_fill", "value": "#D2AE5E" },
    { "name": "gold_text", "value": "#D2AE5E" },
    { "name": "text", "value": "#E9E4D8" },
    { "name": "muted", "value": "#A7A196" },
    { "name": "rule", "value": "#2C3431" },
    { "name": "control", "value": "#66736D" },
    { "name": "danger", "value": "#E08A76" },
    { "name": "notice", "value": "#2B2A20" },
    { "name": "knob", "value": "#D9D4C8" },
    { "name": "scrim", "value": "#8C000000" }
  ]
}
```

原来的 `page_background` 改名为 `paper`，引用处一并改：

In `entry/src/main/module.json5` replace

```json5
      "startWindowBackground": "$color:page_background",
```

with

```json5
      "startWindowBackground": "$color:paper",
```

In `entry/src/main/ets/pages/Index.ets` replace `$r('app.color.page_background')` with `$r('app.color.paper')`（Task 4 会整体替换这个文件，这里只保证本 Task 提交时能编译）。

- [ ] **Step 5: README**

In `README.md` section `## 品牌资源`, after the paragraph that ends with `PNG 图标需另行用浏览器或绘图工具从 SVG 导出。` append:

````markdown

应用内置的霞鹜文楷子集与 OFL 许可证放在 `entry/src/main/resources/rawfile/fonts/`，由脚本从字体原件生成（收字范围见脚本说明）。界面文案新增了字表外的字时，`tests/font-coverage.test.mjs` 会失败，重新生成：

```powershell
python 品牌/subset_font.py
```
````

- [ ] **Step 6: 运行，确认通过**

Run: `node --test tests/font-coverage.test.mjs tests/design-colors.test.mjs`
Expected: PASS，3 项。

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`
Expected: `check.ps1 passed`（含编译：资源改名后 `Index.ets` 与 `module.json5` 仍能解析）。

- [ ] **Step 7: 提交**

```bash
git add 品牌/subset_font.py 品牌/字体子集.txt entry/src/main/resources/rawfile/fonts entry/src/main/resources/base/element/color.json entry/src/main/resources/dark/element/color.json entry/src/main/module.json5 entry/src/main/ets/pages/Index.ets tests/font-coverage.test.mjs tests/design-colors.test.mjs README.md
git commit -m "新增与设计稿一致的浅色与深色色值、霞鹜文楷子集与生成脚本，测试守护界面用字与色值"
```

---

### Task 4: 应用外壳与今日页

除 4.3 Step 2 的两处文案外都是平台代码，电脑上不可测；以编译通过为准，界面在 Task 6 的设备测试与真机检查中验证。三部分写完后一起编译、提交。新建日课页在 Task 5 加入，在那之前点“新建日课”只会打开空白页。

#### 4.1 启动装配与应用外壳

**Files:**
- Create: `entry/src/main/ets/infrastructure/SystemClock.ets`、`Feedback.ets`、`AppServices.ets`，`entry/src/main/ets/pages/Theme.ets`、`Icon.ets`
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

- [ ] **Step 3: 尺寸常量、图标与首页外壳**

Create `entry/src/main/ets/pages/Theme.ets`:

```ts
/**
 * 界面尺寸、字号与圆角，取自 docs/design/design.css（色值在 resources 的 color.json，由 tests/design-colors 核对）。
 * 字号九级里 C1 用到八级；文楷只给标题与名称三级（FS_NAME、FS_SECTION、FS_TITLE）。
 */
export const FONT_KAI: string = 'NianjiWenKai'; // 霞鹜文楷子集（ADR-025），由首页注册

export const FS_META: number = 12;
export const FS_NOTE: number = 13;
export const FS_BODY: number = 15;
export const FS_VALUE: number = 17;
export const FS_NAME: number = 18;
export const FS_SECTION: number = 22;
export const FS_TITLE: number = 30;
export const FS_INPUT: number = 36;

export const RADIUS_FIELD: number = 12;
export const RADIUS_SHEET: number = 24;
export const RADIUS_PILL: number = 999;

export const GUTTER: number = 20;          // 页面左右留白
export const MIN_TOUCH: number = 48;       // 可点区域的最小边长
export const BUTTON_HEIGHT: number = 36;   // 按钮看上去的高度，可点区域用 TOUCH_REGION 外扩到 48
export const WIDE_BUTTON_HEIGHT: number = 52;
export const FIELD_HEIGHT: number = 48;
export const CIRCLE: number = 16;          // 今日与面板的记数圈直径
export const CIRCLE_GAP: number = 6;
export const TABBAR_HEIGHT: number = 80;

/** 36 高的按钮把可点区域上下各外扩 6，达到 48。 */
export const TOUCH_REGION: Rectangle = { x: 0, y: -6, width: '100%', height: MIN_TOUCH };
```

Create `entry/src/main/ets/pages/Icon.ets`:

```ts
/**
 * 设计稿的线条图标：24 的视口、1.7 线宽、圆头圆角。只用绝对坐标命令（M、L、A、Z）。
 * Path 命令的单位是 px，视口与线宽也写 px，整体再缩放到 iconSize（vp），各密度下比例一致。
 */
export const ICON_PLUS: string = 'M12 5 L12 19 M5 12 L19 12';
export const ICON_CHEVRON: string = 'M9 6 L15 12 L9 18';
export const ICON_CLOSE: string = 'M6 6 L18 18 M18 6 L6 18';
export const ICON_BACK: string = 'M15 5 L8 12 L15 19';
export const ICON_EXPAND: string = 'M6 9 L12 15 L18 9';
export const ICON_COLLAPSE: string = 'M6 15 L12 9 L18 15';
export const ICON_ALERT: string = 'M3 12 A9 9 0 1 0 21 12 A9 9 0 1 0 3 12 M12 7 L12 13 M12 16.5 L12 17';
export const ICON_TODAY: string = 'M5.4 8 A2.6 2.6 0 1 0 10.6 8 A2.6 2.6 0 1 0 5.4 8 '
  + 'M13.4 8 A2.6 2.6 0 1 0 18.6 8 A2.6 2.6 0 1 0 13.4 8 '
  + 'M5.4 16 A2.6 2.6 0 1 0 10.6 16 A2.6 2.6 0 1 0 5.4 16 '
  + 'M13.4 16 A2.6 2.6 0 1 0 18.6 16 A2.6 2.6 0 1 0 13.4 16';
export const ICON_HISTORY: string = 'M7 5 L17 5 A3 3 0 0 1 20 8 L20 17 A3 3 0 0 1 17 20 L7 20 A3 3 0 0 1 4 17 L4 8 A3 3 0 0 1 7 5 Z '
  + 'M4 10 L20 10 M9 3 L9 7 M15 3 L15 7';
export const ICON_STATS: string = 'M5 19 L5 11 M12 19 L12 5 M19 19 L19 13';

/** 装饰性图标，读屏不读；可点的图标由外层按钮给出读屏文字。 */
@ComponentV2
export struct Icon {
  @Require @Param path: string;
  @Param iconSize: number = 24; // 不能叫 size：与组件内置的 size 属性方法撞名，编译报错
  @Param color: ResourceColor = $r('app.color.ink');

  build() {
    Shape() {
      Path()
        .commands(this.path)
        .fill(Color.Transparent)
        .stroke(this.color)
        .strokeWidth('1.7px')
        .strokeLineCap(LineCapStyle.Round)
        .strokeLineJoin(LineJoinStyle.Round)
    }
    .viewPort({ x: '0px', y: '0px', width: '24px', height: '24px' })
    .width(this.iconSize)
    .height(this.iconSize)
    .accessibilityLevel('no')
  }
}
```

Replace `entry/src/main/ets/pages/Index.ets` with:

```ts
import { appServices } from '../infrastructure/AppServices';
import { Icon, ICON_HISTORY, ICON_STATS, ICON_TODAY } from './Icon';
import { FONT_KAI, FS_BODY, FS_META, FS_SECTION, GUTTER, TABBAR_HEIGHT } from './Theme';
import { TodayPage } from './today/TodayPage';

const TASK_CREATE: string = 'task-create';

@Entry
@ComponentV2
struct Index {
  @Local ready: boolean = false;
  @Local failed: boolean = false;
  @Local tab: number = 0;
  private stack: NavPathStack = new NavPathStack();

  aboutToAppear(): void {
    this.getUIContext().getFont().registerFont({ familyName: FONT_KAI, familySrc: $rawfile('fonts/LXGWWenKai-Subset.ttf') });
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

  // 标签栏：三个标签平均分布，选中为墨绿。
  @Builder
  tabItem(label: string, icon: string, index: number): void {
    Column({ space: 3 }) {
      Icon({ path: icon, color: this.tab === index ? $r('app.color.ink') : $r('app.color.muted') })
      Text(label)
        .fontSize(FS_META)
        .fontColor(this.tab === index ? $r('app.color.ink') : $r('app.color.muted'))
        .fontWeight(this.tab === index ? FontWeight.Medium : FontWeight.Normal)
    }
    .width('100%')
    .height(TABBAR_HEIGHT)
    .padding({ top: 9 })
    .backgroundColor($r('app.color.surface'))
    .border({ width: { top: 1 }, color: $r('app.color.rule') })
  }

  @Builder
  placeholder(text: string): void {
    Column() {
      Text(text).fontSize(FS_BODY).fontColor($r('app.color.muted'))
    }
    .width('100%').height('100%').justifyContent(FlexAlign.Center).backgroundColor($r('app.color.paper'))
  }

  build() {
    if (this.failed) {
      Column({ space: 12 }) {
        Text('念迹没有打开数据').fontFamily(FONT_KAI).fontSize(FS_SECTION).fontColor($r('app.color.text'))
        Text('已有记录没有改动。请关闭念迹后重新打开；仍打不开时请勿清除应用数据，先联系开发者。')
          .fontSize(FS_BODY).fontColor($r('app.color.muted'))
      }
      .alignItems(HorizontalAlign.Start)
      .padding(GUTTER).width('100%').height('100%').justifyContent(FlexAlign.Center)
      .backgroundColor($r('app.color.paper'))
    } else if (!this.ready) {
      Column().width('100%').height('100%').backgroundColor($r('app.color.paper'))
    } else {
      Navigation(this.stack) {
        Tabs({ barPosition: BarPosition.End, index: this.tab }) {
          TabContent() {
            TodayPage({ stack: this.stack, createRoute: TASK_CREATE })
          }.tabBar(this.tabItem('今日', ICON_TODAY, 0))
          TabContent() {
            this.placeholder('历史页还在制作中')
          }.tabBar(this.tabItem('历史', ICON_HISTORY, 1))
          TabContent() {
            this.placeholder('统计页还在制作中')
          }.tabBar(this.tabItem('统计', ICON_STATS, 2))
        }
        .barHeight(TABBAR_HEIGHT)
        .barBackgroundColor($r('app.color.surface'))
        .onChange((index: number): void => {
          this.tab = index;
        })
      }
      .navDestination(this.destinations)
      .hideTitleBar(true)
      .mode(NavigationMode.Stack)
      .backgroundColor($r('app.color.paper'))
    }
  }
}
```

#### 4.2 今日页

**Files:**
- Create: `entry/src/main/ets/pages/today/LotusMark.ets`、`CountCirclesView.ets`、`TaskRow.ets`、`TodayPage.ets`

按设计稿 `today.html`（台账）、`today-cases.html`（各种圈）、`today-menu.html`（＋菜单）、`today-empty.html`（空状态）实现。

- [ ] **Step 1: 三档莲花**

Create `entry/src/main/ets/pages/today/LotusMark.ets`:

```ts
import type { LotusState } from '../../presentation/TodayView';

// 标志的三片莲瓣（品牌/念迹-logo.svg，坐标系 1024，单位 px），两侧花瓣已按 ±40° 绕 (512, 600) 旋转，整体平移 (-290, -170) 使视口从 0 开始（视口起点不为 0 时设备上不显示，2026-11-06 实测）。
const PETALS: string[] = [
  'M16.3 184.9 C107.9 212.4 276.8 250.3 222 430 C35.5 452.8 27.5 279.9 16.3 184.9 Z',
  'M427.7 184.9 C416.5 279.9 408.5 452.8 222 430 C167.2 250.3 336.1 212.4 427.7 184.9 Z',
  'M222 10 C274.5 115 379.5 295.6 222 430 C64.5 295.6 169.5 115 222 10 Z',
];

/** 三档莲花：未记录为空心描边（控件灰），部分记录为墨绿，有目标的日课全部达标为金色。 */
@ComponentV2
export struct LotusMark {
  @Param state: LotusState = 'EMPTY';
  @Param label: string = '';
  @Param markSize: number = 26;

  build() {
    Shape() {
      ForEach(PETALS, (petal: string): void => {
        Path()
          .commands(petal)
          .fill(this.state === 'EMPTY' ? Color.Transparent
            : (this.state === 'FULL' ? $r('app.color.gold_fill') : $r('app.color.ink')))
          .stroke(this.state === 'EMPTY' ? $r('app.color.control') : Color.Transparent)
          .strokeWidth('22px')
      }, (petal: string, index: number): string => `${index}`)
    }
    .viewPort({ x: '0px', y: '0px', width: '444px', height: '460px' })
    .width(this.markSize)
    .height(this.markSize * 460 / 444)
    .accessibilityText(this.label)
  }
}
```

- [ ] **Step 2: 记数圈**

Create `entry/src/main/ets/pages/today/CountCirclesView.ets`:

```ts
import { LengthMetrics } from '@kit.ArkUI';
import type { CircleRow, RowCircles } from '../../presentation/TodayView';
import { CIRCLE, CIRCLE_GAP, FS_NOTE } from '../Theme';

const EMPTY: RowCircles = { segments: [], overflowText: null, gold: false };

/** 一个圈：fill 可变，高度随它带动画变化；分段与序号在建出时定下。 */
@ObservedV2
class Dot {
  readonly key: string;
  readonly order: number;      // 在整组里的序号，填充动画按它错开
  readonly gapBefore: boolean; // 子任务新一段的第一圈，前面多留一段空隙
  readonly target: number;     // 建出时应有的填充；从空开始的圈出现后再填到这里
  @Trace fill: number;

  constructor(key: string, order: number, gapBefore: boolean, target: number, startEmpty: boolean) {
    this.key = key;
    this.order = order;
    this.gapBefore = gapBefore;
    this.target = target;
    this.fill = startEmpty ? 0 : target;
  }
}

/**
 * 一组记数圈：每圈按填充比例自下而上填实（硬边，不是渐变）；段与段之间多留空隙；超出目标在末尾标“超 N”。
 * 圈的分段不变时保留节点、只改各圈的 fill，高度变化带动画（animate 为真时依次填实，约 0.3 秒）；
 * 分段变了（如子任务改为直接填总量）整组重建：animate 为真时新圈从空出现，出现后（onAppear）再填到应有的值，同样依次填实。
 * 读屏不逐圈朗读，整句由外层的台账行给出。
 */
@ComponentV2
export struct CountCirclesView {
  @Param circles: RowCircles = EMPTY;
  @Param animate: boolean = false;
  @Local dots: Dot[] = [];
  private layout: string = '';
  private generation: number = 0;

  aboutToAppear(): void {
    this.sync();
  }

  @Monitor('circles')
  onCircles(): void {
    this.sync();
  }

  private sync(): void {
    const layout = this.circles.segments.map((segment: CircleRow): string => `${segment.fills.length}`).join('+');
    if (layout === this.layout) {
      let i = 0;
      this.circles.segments.forEach((segment: CircleRow): void => {
        segment.fills.forEach((fill: number): void => {
          this.dots[i].fill = fill;
          i++;
        });
      });
      return;
    }
    this.layout = layout;
    this.generation++;
    const dots: Dot[] = [];
    this.circles.segments.forEach((segment: CircleRow, segmentIndex: number): void => {
      segment.fills.forEach((fill: number, index: number): void => {
        const order = segment.startIndex + index;
        dots.push(new Dot(`${this.generation}-${order}`, order, segmentIndex > 0 && index === 0, fill, this.animate));
      });
    });
    this.dots = dots;
  }

  build() {
    Flex({
      wrap: FlexWrap.Wrap, alignItems: ItemAlign.Center,
      space: { main: LengthMetrics.vp(CIRCLE_GAP), cross: LengthMetrics.vp(CIRCLE_GAP) },
    }) {
      ForEach(this.dots, (dot: Dot): void => {
        Stack({ alignContent: Alignment.Bottom }) {
          Column()
            .width('100%')
            .height(`${Math.round(dot.fill * 100)}%`)
            .backgroundColor(this.circles.gold ? $r('app.color.gold_fill') : $r('app.color.ink'))
            .animation({
              duration: this.animate ? 90 : 0,
              delay: this.animate ? dot.order * 25 : 0,
              curve: Curve.EaseOut,
            })
        }
        .width(CIRCLE)
        .height(CIRCLE)
        .borderRadius(CIRCLE / 2)
        .clip(true)
        .border({ width: 1.5, color: this.circles.gold ? $r('app.color.gold_fill') : $r('app.color.ink') })
        .margin({ left: dot.gapBefore ? CIRCLE_GAP * 2 : 0 })
        .onAppear((): void => {
          dot.fill = dot.target;
        })
      }, (dot: Dot): string => dot.key)
      if (this.circles.overflowText !== null) {
        Text(this.circles.overflowText).fontSize(FS_NOTE).fontColor($r('app.color.gold_text')).margin({ left: 4 })
      }
    }
    .accessibilityLevel('no-hide-descendants')
  }
}
```

ForEach 的子项读的是 `dot.fill`（`@Trace`），不是建出时传进来的值：同一 key 的圈保留时，fill 的变化仍会更新高度，记数圈因此能从旧值动画到新值。分段变了时节点是新建的，没有旧高度可插值，所以保存触发的重建让新圈从空出现、`onAppear` 后再填（`onAppear` 只在节点建出时触发一次，之后的 fill 由 `sync` 更新）。

- [ ] **Step 3: 台账行**

Create `entry/src/main/ets/pages/today/TaskRow.ets`:

```ts
import type { TaskRowModel } from '../../presentation/TodayView';
import { Icon, ICON_CHEVRON } from '../Icon';
import { BUTTON_HEIGHT, FONT_KAI, FS_BODY, FS_NAME, FS_NOTE, FS_VALUE, RADIUS_PILL, TOUCH_REGION } from '../Theme';
import { CountCirclesView } from './CountCirclesView';

/**
 * 记数台账的一行：左名称、右当日数值；中间记数圈；下方小字说明，行尾为主按钮（未记录）或灰色箭头（已记录）。
 * 除主按钮外整行是一个读屏焦点，读整句；点整行打开记录面板。主按钮叠在右下角，单独可点、单独可读。
 */
@ComponentV2
export struct TaskRow {
  @Require @Param row: TaskRowModel;
  @Param rowId: string = '';
  @Param animate: boolean = false;
  @Param busy: boolean = false;
  @Event onPrimary: () => void = (): void => {};
  @Event onOpen: () => void = (): void => {};
  @Local buttonWidth: number = 0;

  private valueColor(): ResourceColor {
    if (this.row.valueTone === 'GOLD') return $r('app.color.gold_text');
    if (this.row.valueTone === 'MUTED') return $r('app.color.muted');
    return $r('app.color.text');
  }

  build() {
    Stack({ alignContent: Alignment.BottomEnd }) {
      Column() {
        Row({ space: 12 }) {
          Text(this.row.name)
            .fontFamily(FONT_KAI).fontSize(FS_NAME).fontColor($r('app.color.text')).maxLines(2).layoutWeight(1)
          Row({ space: 4 }) {
            Text(this.row.valueText)
              .fontSize(FS_VALUE)
              .fontWeight(this.row.valueTone === 'MUTED' ? FontWeight.Normal : FontWeight.Medium)
              .fontColor(this.valueColor())
            if (this.row.valueSuffix !== null) {
              Text(this.row.valueSuffix).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
            }
          }
          .alignItems(VerticalAlign.Bottom)
        }
        .width('100%')
        .alignItems(VerticalAlign.Bottom)
        if (this.row.circles !== null) {
          CountCirclesView({ circles: this.row.circles, animate: this.animate }).margin({ top: 9 })
        }
        Row({ space: 12 }) {
          Text(this.row.note).fontSize(FS_NOTE).fontColor($r('app.color.muted')).layoutWeight(1)
          if (this.row.primaryLabel === null) {
            Icon({ path: ICON_CHEVRON, iconSize: 20, color: $r('app.color.muted') })
          }
        }
        .width('100%')
        .constraintSize({ minHeight: BUTTON_HEIGHT })
        .margin({ top: 8 })
        .padding({ right: this.row.primaryLabel === null ? 0 : this.buttonWidth + 12 })
      }
      .id(this.rowId)
      .width('100%')
      .padding({ top: 14, bottom: 12 })
      .accessibilityGroup(true)
      .accessibilityText(this.row.accessibilityText)
      .onClick((): void => this.onOpen())

      if (this.row.primaryLabel !== null) {
        Button(this.row.primaryLabel)
          .type(ButtonType.Capsule)
          .height(BUTTON_HEIGHT)
          .padding({ left: 14, right: 14 })
          .borderRadius(RADIUS_PILL)
          .fontSize(FS_BODY)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.on_ink'))
          .backgroundColor($r('app.color.ink'))
          .responseRegion(TOUCH_REGION)
          .margin({ bottom: 12 })
          .enabled(!this.busy)
          .onAreaChange((oldArea: Area, newArea: Area): void => {
            this.buttonWidth = Number(newArea.width);
          })
          .onClick((): void => this.onPrimary())
      }
    }
    .width('100%')
    .border({ width: { bottom: 1 }, color: $r('app.color.rule') })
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
import { targetRecord, taskRow, TaskRowModel, TextPart, todayHeader, TodayHeader } from '../../presentation/TodayView';
import { Icon, ICON_PLUS } from '../Icon';
import {
  FONT_KAI, FS_BODY, FS_NOTE, FS_TITLE, FS_VALUE, GUTTER, MIN_TOUCH, RADIUS_FIELD, RADIUS_PILL, WIDE_BUTTON_HEIGHT
} from '../Theme';
import { LotusMark } from './LotusMark';
import { RecordSheet } from './RecordSheet';
import { TaskRow } from './TaskRow';

/**
 * 今日页：页头（标题、日期、日界提示，右上角“＋”）、概览与莲花、记数台账。
 * 保存成功后重读当天视图，刚保存的那一行的记数圈依次填实并轻微震动。
 * 记录面板打开时固定日课与日期（sheetDate）；回到前台跨过日界时面板仍写原来那天，按钮随 today 写出日期。
 */
@ComponentV2
export struct TodayPage {
  @Param stack: NavPathStack = new NavPathStack();
  @Param createRoute: string = '';
  @Local signals: AppSignals = appSignals;
  @Local view: DayView | null = null;
  @Local header: TodayHeader | null = null;
  @Local rows: TaskRowModel[] = [];
  @Local loadError: string | null = null;
  @Local busy: boolean = false;
  @Local animateTaskId: string = '';
  @Local menuShown: boolean = false;
  @Local sheetShown: boolean = false;
  @Local sheetTask: DayTask | null = null;
  @Local sheetDate: string = '';
  @Local sheetTotal: number = 0;
  @Local sheetSession: number = 0; // 每打开一次面板加 1；迟到的保存结果据此认出不是当前面板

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
      this.rows = view.tasks.map((task: DayTask): TaskRowModel => taskRow(task));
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

  private async openSheet(task: DayTask, date: string): Promise<void> {
    this.busy = true;
    try {
      const services = await appServices();
      this.sheetTotal = await services.stats.savedTotal(task.taskId);
      this.sheetTask = task;
      this.sheetDate = date;
      this.sheetSession++;
      this.sheetShown = true;
    } catch (error) {
      this.toast(errorMessage(error as Error, 'LOAD'));
    } finally {
      this.busy = false;
    }
  }

  // 一直停在前台跨过日界时，页面上仍是前一天：发起新记录或打开面板前核对当前修习日，
  // 变了就换到新的一天并提示，不把新记录写进前一天。已打开的面板不受影响（它记的是打开时那天）。
  private async stillToday(view: DayView): Promise<boolean> {
    const services = await appServices();
    if (await services.settings.today() === view.date) return true;
    await this.reload();
    this.toast('已到新的一天，今日页已更新，请再点一次');
    return false;
  }

  private async primary(index: number): Promise<void> {
    const view = this.view;
    if (view === null || this.busy) return;
    const task = view.tasks[index];
    const action = this.rows[index].primaryAction;
    if (!(await this.stillToday(view))) return;
    if (action === 'RECORD_TARGET') await this.recordTarget(task, view.date);
    else await this.openSheet(task, view.date);
  }

  private async open(index: number): Promise<void> {
    const view = this.view;
    if (view === null || this.busy) return;
    const task = view.tasks[index];
    if (!(await this.stillToday(view))) return;
    await this.openSheet(task, view.date);
  }

  // 保存进行中用户可能关掉面板、又打开另一项；迟到的结果只重读页面，不关掉后来打开的面板。
  private sheetDone(saved: boolean, session: number, taskId: string): void {
    if (session === this.sheetSession) this.sheetShown = false;
    if (saved) this.saved(taskId);
  }

  private createTask(): void {
    this.menuShown = false;
    // 第二个参数是传给目的页的参数（类型 Object），新建页不需要，传空字符串。
    this.stack.pushPathByName(this.createRoute, '', (info: PopInfo): void => {
      this.reload();
    });
  }

  // “＋”菜单。C1 只有新建普通日课；C2 改说明为“普通日课、顺序通读或固定品”，C3 加“自由选品”。
  @Builder
  addMenu(): void {
    Column() {
      Column({ space: 2 }) {
        Text('新建日课').fontSize(FS_BODY).fontWeight(FontWeight.Medium).fontColor($r('app.color.text'))
        Text('普通日课').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
      }
      .width(220)
      .constraintSize({ minHeight: 56 })
      .padding({ left: 16, right: 16, top: 8, bottom: 8 })
      .alignItems(HorizontalAlign.Start)
      .justifyContent(FlexAlign.Center)
      .onClick((): void => this.createTask())
    }
    .padding({ top: 6, bottom: 6 })
    .backgroundColor($r('app.color.surface'))
    .borderRadius(RADIUS_FIELD)
  }

  @Builder
  sheetContent(): void {
    if (this.sheetTask !== null && this.view !== null) {
      RecordSheet({
        task: this.sheetTask,
        date: this.sheetDate,
        today: this.view.date,
        savedTotal: this.sheetTotal,
        session: this.sheetSession,
        onDone: (saved: boolean, session: number, taskId: string): void => this.sheetDone(saved, session, taskId),
      })
    }
  }

  @Builder
  pageHead(): void {
    Row() {
      Column({ space: 2 }) {
        Text(this.header === null ? '今日日课' : this.header.title)
          .fontFamily(FONT_KAI).fontSize(FS_TITLE).fontColor($r('app.color.text'))
        if (this.header !== null) {
          Text(this.header.dateText).fontSize(FS_BODY).fontColor($r('app.color.muted'))
          if (this.header.hint !== null) {
            Text(this.header.hint).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
          }
        }
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
      // 设置齿轮随设置页在 C5 加入，放在“＋”右侧。
      Button({ type: ButtonType.Circle }) {
        Icon({ path: ICON_PLUS })
      }
      .id('today-add')
      .width(MIN_TOUCH)
      .height(MIN_TOUCH)
      .margin({ top: -6, right: -12 })
      .backgroundColor(Color.Transparent)
      .accessibilityText('新建')
      .onClick((): void => {
        this.menuShown = true;
      })
      .bindMenu(this.menuShown, this.addMenu(), {
        onDisappear: (): void => {
          this.menuShown = false;
        },
      })
    }
    .width('100%')
    .alignItems(VerticalAlign.Top)
    .padding({ left: GUTTER, right: GUTTER, top: 12, bottom: 12 })
  }

  @Builder
  emptyToday(): void {
    Column() {
      LotusMark({ state: 'EMPTY', label: '今天还没有记录', markSize: 64 })
      Text('还没有日课。先建一项，每天做完功课后回来，记下实际完成的数量。')
        .fontSize(FS_VALUE).lineHeight(FS_VALUE * 1.7).fontColor($r('app.color.text'))
        .margin({ top: 20, bottom: 28 })
      Button('创建第一项日课')
        .width('100%')
        .height(WIDE_BUTTON_HEIGHT)
        .borderRadius(RADIUS_PILL)
        .fontSize(FS_VALUE)
        .fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.on_ink'))
        .backgroundColor($r('app.color.ink'))
        .onClick((): void => this.createTask())
    }
    .alignItems(HorizontalAlign.Start)
    .padding({ left: 28, right: 28, top: 72 })
  }

  build() {
    Scroll() {
      Column() {
        this.pageHead()
        if (this.header !== null && this.header.lotus !== null && this.header.summaryLine !== null) {
          Row({ space: 10 }) {
            LotusMark({ state: this.header.lotus, label: this.header.lotusLabel ?? '' })
            Row() {
              ForEach(this.header.summaryParts, (part: TextPart): void => {
                Text(part.text)
                  .fontSize(FS_BODY)
                  .fontColor($r('app.color.text'))
                  .fontWeight(part.strong ? FontWeight.Medium : FontWeight.Normal)
              }, (part: TextPart, index: number): string => `${index}-${part.text}`)
            }
            .accessibilityGroup(true)
            .accessibilityText(this.header.summaryLine)
          }
          .width('100%')
          .padding({ left: GUTTER, right: GUTTER, bottom: 14 })
        }
        if (this.loadError !== null) {
          Column({ space: 8 }) {
            Text(this.loadError).fontSize(FS_BODY).fontColor($r('app.color.danger'))
            Button('重试')
              .height(MIN_TOUCH)
              .fontColor($r('app.color.ink'))
              .backgroundColor(Color.Transparent)
              .onClick((): void => {
                this.reload();
              })
          }
          .alignItems(HorizontalAlign.Start)
          .padding({ left: GUTTER, right: GUTTER })
        } else if (this.view !== null && this.view.tasks.length === 0) {
          this.emptyToday()
        } else {
          Column() {
            ForEach(this.rows, (row: TaskRowModel, index: number): void => {
              TaskRow({
                row: this.rows[index],
                rowId: `today-row-${index}`,
                animate: this.rows[index].taskId === this.animateTaskId,
                busy: this.busy,
                onPrimary: (): void => {
                  this.primary(index);
                },
                onOpen: (): void => {
                  this.open(index);
                },
              })
            }, (row: TaskRowModel): string => row.taskId)
          }
          .margin({ left: GUTTER, right: GUTTER })
          .border({ width: { top: 1 }, color: $r('app.color.rule') })
        }
      }
      .padding({ bottom: 24 })
    }
    .width('100%')
    .height('100%')
    .align(Alignment.Top)
    .backgroundColor($r('app.color.paper'))
    .bindSheet(this.sheetShown, this.sheetContent(), {
      height: SheetSize.FIT_CONTENT,
      dragBar: true,
      showClose: false,
      // 系统避让只抬到输入框露出为止，保存按钮仍被挡；改由面板自己按键盘高度留白（RecordSheet）。
      keyboardAvoidMode: SheetKeyboardAvoidMode.NONE,
      backgroundColor: $r('app.color.surface'),
      maskColor: $r('app.color.scrim'),
      onDisappear: (): void => {
        this.sheetShown = false;
        this.sheetTask = null;
      },
    })
  }
}
```

ForEach 的子组件参数写 `this.rows[index]` 而不是回调里的 `row`：同一 key 的行保留时，参数仍随 `this.rows` 更新。行的顺序在 C1 只会在末尾追加（新建日课），不会删除或重排，`index` 不会错位；C5 加入归档与调整顺序时改为按 `taskId` 查找。

半屏面板用 ArkUI 自带的顶部圆角与拖动条，真机检查时与设计稿（圆角 `RADIUS_SHEET`）对照，不一致再在 `SheetOptions` 里调。

#### 4.3 记录面板

**Files:**
- Create: `entry/src/main/ets/pages/today/RecordSheet.ets`
- Modify: `entry/src/main/ets/presentation/RecordPanel.ts`、`tests/presentation-record-panel.test.mjs`（Step 2）
- 重新生成：`品牌/字体子集.txt`、`entry/src/main/resources/rawfile/fonts/LXGWWenKai-Subset.ttf`（收尾 1）

按设计稿 `sheet-quantity.html`、`sheet-subtask.html`、`sheet-error.html` 实现。

- [ ] **Step 1: 实现**

Create `entry/src/main/ets/pages/today/RecordSheet.ets`:

```ts
import { window } from '@kit.ArkUI';
import type { DayTask, SubtaskLine } from '../../application/DayQueryService';
import type { RecordTarget } from '../../application/DailyRecordService';
import { appServices } from '../../infrastructure/AppServices';
import { errorMessage, retryable } from '../../presentation/Errors';
import {
  afterSaveText, clearLabel, EntryMode, panelPrefill, panelTitle, parseQuantity, partTarget, previousText,
  quantitySaveAction, SaveAction, subtaskSaveAction, subtaskSum, subtaskTotalParts, subtaskValues,
  SWITCH_PENDING_HINT, switchWarning, targetShortcut
} from '../../presentation/RecordPanel';
import type { TextPart } from '../../presentation/TodayView';
import { Icon, ICON_ALERT, ICON_CLOSE } from '../Icon';
import {
  BUTTON_HEIGHT, FIELD_HEIGHT, FONT_KAI, FS_BODY, FS_INPUT, FS_NAME, FS_NOTE, FS_SECTION, FS_VALUE, GUTTER, MIN_TOUCH,
  RADIUS_FIELD, RADIUS_PILL, TOUCH_REGION, WIDE_BUTTON_HEIGHT
} from '../Theme';

type Write = 'SAVE' | 'DELETE';

/**
 * 数量与子任务的记录面板（底部半屏，只有一层）。写的是当天总量（SET），按钮直接写结果。
 * 删除在左上、远离拇指；保存为底部通栏。保存或删除成功后由今日页关闭面板并重读。
 * date 是打开面板时的那天，之后不变；today 是当前的修习日，跨过日界会变，按钮随之写出日期而不是“今日”。
 */
@ComponentV2
export struct RecordSheet {
  @Require @Param task: DayTask;
  @Require @Param date: string;
  @Require @Param today: string;
  @Require @Param savedTotal: number;
  @Require @Param session: number; // 今日页给这次打开的编号，随结果交回，迟到的结果不会关掉后来的面板
  @Event onDone: (saved: boolean, session: number, taskId: string) => void =
    (saved: boolean, session: number, taskId: string): void => {};
  @Local mode: EntryMode = 'DIRECT';
  @Local quantityText: string = '';
  @Local subtaskTexts: string[] = [];
  @Local pendingMode: EntryMode | null = null;
  @Local busy: boolean = false;
  @Local failure: string | null = null;
  @Local canRetry: boolean = false;
  private lastWrite: Write = 'SAVE';

  @Local keyboardHeight: number = 0; // vp；键盘弹出时面板底部留出这么高，整块面板露在键盘上方
  private appWindow: window.Window | null = null;
  private onKeyboard = (height: number): void => {
    this.keyboardHeight = this.getUIContext().px2vp(height);
  };

  aboutToDisappear(): void {
    if (this.appWindow !== null) this.appWindow.off('keyboardHeightChange', this.onKeyboard);
  }

  aboutToAppear(): void {
    window.getLastWindow(this.getUIContext().getHostContext() as Context).then((win: window.Window): void => {
      this.appWindow = win;
      win.on('keyboardHeightChange', this.onKeyboard);
    });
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

  private canSave(): boolean {
    return this.saveAction().enabled && !this.busy && this.pendingMode === null;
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

  private async run(kind: Write, write: () => Promise<void>): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.failure = null;
    this.lastWrite = kind;
    try {
      await write();
      this.onDone(true, this.session, this.task.taskId);
    } catch (error) {
      this.failure = errorMessage(error as Error, 'RECORD');
      this.canRetry = retryable(error as Error);
    } finally {
      this.busy = false;
    }
  }

  private save(): void {
    this.run('SAVE', async (): Promise<void> => {
      const services = await appServices();
      if (this.mode === 'SUBTASK') {
        await services.records.replaceDailySubtasks(this.target(), subtaskValues(this.task.subtasks, this.subtaskTexts));
      } else {
        await services.records.setDailyQuantity(this.target(), parseQuantity(this.quantityText).value as number);
      }
    });
  }

  private remove(): void {
    this.run('DELETE', async (): Promise<void> => {
      const services = await appServices();
      await services.records.deleteDailyRecord(this.target());
    });
  }

  private retry(): void {
    if (this.lastWrite === 'DELETE') this.remove();
    else this.save();
  }

  @Builder
  modeItem(label: string, mode: EntryMode, id: string): void {
    Text(label)
      .id(id)
      .layoutWeight(1)
      .height(42)
      .textAlign(TextAlign.Center)
      .borderRadius(RADIUS_PILL)
      .fontSize(FS_BODY)
      .fontWeight(this.mode === mode ? FontWeight.Medium : FontWeight.Normal)
      .fontColor(this.mode === mode ? $r('app.color.on_ink') : $r('app.color.muted'))
      .backgroundColor(this.mode === mode ? $r('app.color.ink') : Color.Transparent)
      .accessibilityText(this.mode === mode ? `${label}，已选中` : label)
      .onClick((): void => this.requestMode(mode))
  }

  @Builder
  chip(label: string, id: string, action: () => void): void {
    Button(label)
      .id(id)
      .type(ButtonType.Capsule)
      .height(BUTTON_HEIGHT)
      .padding({ left: 14, right: 14 })
      .fontSize(FS_BODY)
      .fontColor($r('app.color.text'))
      .backgroundColor($r('app.color.surface'))
      .border({ width: 1, color: $r('app.color.control'), radius: RADIUS_PILL })
      .responseRegion(TOUCH_REGION)
      .onClick(action)
  }

  @Builder
  directInput(): void {
    Row() {
      TextInput({ text: this.quantityText, placeholder: '当天累计总量' })
        .id('record-input')
        .type(InputType.Number)
        .defaultFocus(true)
        .fontSize(FS_INPUT)
        .fontWeight(FontWeight.Medium)
        .placeholderFont({ size: FS_VALUE })
        .backgroundColor(Color.Transparent)
        .padding(0)
        .layoutWeight(1)
        .height('100%')
        .onChange((value: string): void => {
          this.quantityText = value;
        })
      Text(this.task.unit).fontSize(FS_VALUE).fontColor($r('app.color.muted')).margin({ left: 8 })
    }
    .height(72)
    .padding({ left: 18, right: 18 })
    .borderRadius(RADIUS_FIELD)
    .backgroundColor($r('app.color.paper'))
    .border({ width: 1.5, color: $r('app.color.ink'), radius: RADIUS_FIELD })
    if (parseQuantity(this.quantityText).error !== null) {
      Text(parseQuantity(this.quantityText).error ?? '').fontSize(FS_NOTE).fontColor($r('app.color.danger')).margin({ top: 6 })
    }
    Row({ space: 12 }) {
      if (this.task.target !== null) {
        this.chip(targetShortcut(this.task.target), 'record-target', (): void => {
          this.quantityText = String(this.task.target);
        })
      }
      if (previousText(this.task) !== null) {
        Text(previousText(this.task) ?? '').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
      }
    }
    .margin({ top: 12 })
  }

  @Builder
  subtaskInputs(): void {
    ForEach(this.task.subtasks, (line: SubtaskLine, index: number): void => {
      Row({ space: 12 }) {
        Text(line.name).fontFamily(FONT_KAI).fontSize(FS_NAME).fontColor($r('app.color.text')).layoutWeight(1)
        Text(partTarget(line.target)).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        TextInput({ text: this.subtaskTexts[index], placeholder: '未填' })
          .id(`record-subtask-${index}`)
          .type(InputType.Number)
          .width(104)
          .height(FIELD_HEIGHT)
          .textAlign(TextAlign.End)
          .fontSize(FS_VALUE)
          .fontWeight(FontWeight.Medium)
          .borderRadius(RADIUS_FIELD)
          .backgroundColor($r('app.color.paper'))
          .border({ width: 1, color: $r('app.color.control'), radius: RADIUS_FIELD })
          .onChange((value: string): void => {
            const texts = this.subtaskTexts.slice();
            texts[index] = value;
            this.subtaskTexts = texts;
          })
      }
      .width('100%')
      .padding({ top: 10, bottom: 10 })
      .border({ width: { bottom: 1 }, color: $r('app.color.rule') })
    }, (line: SubtaskLine): string => line.key)
    Row() {
      Row() {
        ForEach(subtaskTotalParts(subtaskSum(this.subtaskTexts), this.task.unit), (part: TextPart): void => {
          Text(part.text)
            .fontSize(FS_BODY)
            .fontColor($r('app.color.text'))
            .fontWeight(part.strong ? FontWeight.Medium : FontWeight.Normal)
        }, (part: TextPart, index: number): string => `${index}-${part.text}`)
      }
      .layoutWeight(1)
      this.chip('全部按目标', 'record-all-target', (): void => {
        this.subtaskTexts = this.task.subtasks.map((line: SubtaskLine): string => String(line.target));
      })
    }
    .width('100%')
    .margin({ top: 12 })
    if (subtaskSum(this.subtaskTexts).error !== null) {
      Text(subtaskSum(this.subtaskTexts).error ?? '').fontSize(FS_NOTE).fontColor($r('app.color.danger')).margin({ top: 6 })
    }
  }

  build() {
    Column() {
      Row() {
        if (this.task.actual !== null) {
          Button(clearLabel(this.date, this.today))
            .id('record-delete')
            .height(BUTTON_HEIGHT)
            .padding({ left: 6, right: 6 })
            .fontSize(FS_BODY)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.danger'))
            .backgroundColor(Color.Transparent)
            .responseRegion(TOUCH_REGION)
            .enabled(!this.busy && this.pendingMode === null)
            .onClick((): void => this.remove())
        }
        Blank()
        Button({ type: ButtonType.Circle }) {
          Icon({ path: ICON_CLOSE, color: $r('app.color.text') })
        }
        .id('record-close')
        .width(MIN_TOUCH)
        .height(MIN_TOUCH)
        .margin({ right: -12 })
        .backgroundColor(Color.Transparent)
        .accessibilityText('关闭')
        .onClick((): void => this.onDone(false, this.session, this.task.taskId))
      }
      .width('100%')
      .constraintSize({ minHeight: MIN_TOUCH })

      Text(panelTitle(this.date)).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
      Text(this.task.name)
        .fontFamily(FONT_KAI).fontSize(FS_SECTION).fontColor($r('app.color.text')).margin({ top: 2, bottom: 14 })

      if (this.task.subtasks.length > 0) {
        Row() {
          this.modeItem('分项填写', 'SUBTASK', 'record-mode-subtask')
          this.modeItem('直接填总量', 'DIRECT', 'record-mode-direct')
        }
        .width('100%')
        .padding(3)
        .borderRadius(RADIUS_PILL)
        .backgroundColor($r('app.color.paper'))
        .border({ width: 1, color: $r('app.color.control'), radius: RADIUS_PILL })
        if (this.pendingMode !== null) {
          Row({ space: 10 }) {
            Text(switchWarning(this.task.mode, this.pendingMode, this.date, this.today) ?? '')
              .fontSize(FS_BODY).fontColor($r('app.color.text')).layoutWeight(1)
            Button('取消')
              .height(BUTTON_HEIGHT)
              .padding({ left: 8, right: 8 })
              .fontSize(FS_BODY)
              .fontColor($r('app.color.ink'))
              .backgroundColor(Color.Transparent)
              .responseRegion(TOUCH_REGION)
              .onClick((): void => {
                this.pendingMode = null;
              })
            Button('切换')
              .id('record-mode-confirm')
              .type(ButtonType.Capsule)
              .height(BUTTON_HEIGHT)
              .padding({ left: 14, right: 14 })
              .fontSize(FS_BODY)
              .fontColor($r('app.color.text'))
              .backgroundColor(Color.Transparent)
              .border({ width: 1, color: $r('app.color.control'), radius: RADIUS_PILL })
              .responseRegion(TOUCH_REGION)
              .onClick((): void => {
                this.mode = this.pendingMode as EntryMode;
                this.pendingMode = null;
              })
          }
          .width('100%')
          .padding({ left: 14, right: 14, top: 12, bottom: 12 })
          .margin({ top: 12, bottom: 4 })
          .borderRadius(RADIUS_FIELD)
          .backgroundColor($r('app.color.notice'))
        }
      }

      // 切换提示出现期间，输入区压暗且不可操作，先选“取消”或“切换”。
      Column() {
        if (this.mode === 'DIRECT') {
          this.directInput()
        } else {
          this.subtaskInputs()
        }
      }
      .width('100%')
      .alignItems(HorizontalAlign.Start)
      .margin({ top: this.task.subtasks.length > 0 ? 12 : 0 })
      .opacity(this.pendingMode === null ? 1 : 0.6)
      .enabled(this.pendingMode === null)

      if (this.failure !== null) {
        Row({ space: 10 }) {
          Icon({ path: ICON_ALERT, iconSize: 20, color: $r('app.color.text') })
          Text(this.failure).fontSize(FS_BODY).fontColor($r('app.color.text')).layoutWeight(1)
          if (this.canRetry) {
            Button('重试')
              .id('record-retry')
              .height(BUTTON_HEIGHT)
              .padding({ left: 8, right: 8 })
              .fontSize(FS_BODY)
              .fontColor($r('app.color.ink'))
              .backgroundColor(Color.Transparent)
              .responseRegion(TOUCH_REGION)
              .onClick((): void => this.retry())
          }
        }
        .width('100%')
        .padding({ left: 14, right: 14, top: 12, bottom: 12 })
        .margin({ top: 14 })
        .borderRadius(RADIUS_FIELD)
        .backgroundColor($r('app.color.notice'))
      }

      Button(this.saveAction().label)
        .id('record-save')
        .width('100%')
        .height(WIDE_BUTTON_HEIGHT)
        .margin({ top: 16 })
        .borderRadius(RADIUS_PILL)
        .fontSize(FS_VALUE)
        .fontWeight(FontWeight.Medium)
        .fontColor(this.canSave() ? $r('app.color.on_ink') : $r('app.color.muted'))
        .backgroundColor(this.canSave() ? $r('app.color.ink') : $r('app.color.rule'))
        .enabled(this.canSave())
        .onClick((): void => this.save())
      Text(this.pendingMode === null
        ? afterSaveText(this.savedTotal, this.task.actual, this.newDayTotal(), this.task.unit)
        : SWITCH_PENDING_HINT)
        .width('100%')
        .textAlign(TextAlign.Center)
        .fontSize(FS_NOTE)
        .fontColor($r('app.color.muted'))
        .margin({ top: 10 })
    }
    .alignItems(HorizontalAlign.Start)
    .padding({ left: GUTTER, right: GUTTER, bottom: this.keyboardHeight > 0 ? this.keyboardHeight + 16 : 28 })
  }
}
```

（`subtaskTotalParts`、`partTarget` 在本 Task 的 Step 2 加进 presentation 层。）

- [ ] **Step 2: 面板用到的两处文案进 presentation 层**

子项行的“目标 21”与合计行的“合计 **21** 遍”（数字加粗）由 presentation 给出，页面不拼字。先写失败的测试：

In `tests/presentation-record-panel.test.mjs`, add `partTarget, subtaskTotalParts` to the import from `RecordPanel.ts`, and append:

```js
test('subtask lines show each part\'s goal and the running total with the number in bold', () => {
  assert.equal(partTarget(1200), '目标 1,200');
  assert.deepEqual(subtaskTotalParts(subtaskSum(['21', '']), '遍'), [
    { text: '合计 ', strong: false }, { text: '21', strong: true }, { text: ' 遍', strong: false },
  ]);
});
```

Run: `node --import ./tests/register-ets.mjs --test tests/presentation-record-panel.test.mjs`
Expected: FAIL，`partTarget` 未导出。

In `entry/src/main/ets/presentation/RecordPanel.ts` add `import type { TextPart } from './TodayView';` after the `./Format` import, and append:

```ts
/** 子项行右侧的“目标 21”。 */
export function partTarget(target: number): string {
  return `目标 ${grouped(target)}`;
}

/** 子项下方的合计行“合计 21 遍”，数字加粗。 */
export function subtaskTotalParts(sum: SubtaskSum, unit: string): TextPart[] {
  const parts: TextPart[] = [
    { text: '合计 ', strong: false }, { text: grouped(sum.total), strong: true }, { text: ` ${unit}`, strong: false },
  ];
  return parts;
}
```

Run: `node --import ./tests/register-ets.mjs --test tests/presentation-record-panel.test.mjs`
Expected: PASS，9 项。

- [ ] **收尾 1：编译**

先运行 `python 品牌/subset_font.py`（新增了界面文字），再运行：

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`
Expected: `check.ps1 passed`。ArkTS 报错时按“执行约定”做最小修改并记录。

- [ ] **收尾 2：提交**

```bash
git add entry/src/main/ets/infrastructure entry/src/main/ets/entryability/EntryAbility.ets entry/src/main/ets/pages entry/src/main/ets/presentation/RecordPanel.ts tests/presentation-record-panel.test.mjs entry/src/main/module.json5 品牌/字体子集.txt entry/src/main/resources/rawfile/fonts
git commit -m "新增应用外壳与今日页：启动装配、带图标的三个标签、字体注册、记数台账与记数圈、数量与子任务记录面板"
```

---

### Task 5: 新建普通日课

按设计稿 `task-new.html` 实现（不含顶部的类型切换，见“取舍”）。

**Files:**
- Create: `entry/src/main/ets/pages/task/TaskCreatePage.ets`
- Modify: `entry/src/main/ets/pages/Index.ets`
- 重新生成：`品牌/字体子集.txt`、`entry/src/main/resources/rawfile/fonts/LXGWWenKai-Subset.ttf`（Step 3）

- [ ] **Step 1: 实现**

Create `entry/src/main/ets/pages/task/TaskCreatePage.ets`:

```ts
import { LengthMetrics } from '@kit.ArkUI';
import type { TaskRecord } from '../../application/TaskRepository';
import { appServices } from '../../infrastructure/AppServices';
import { errorMessage } from '../../presentation/Errors';
import { localDate } from '../../presentation/Format';
import {
  buildNewTask, duplicateNameHint, FieldError, startDateText, SubtaskRow, subtaskSumHint, targetHint, TaskField, TaskForm,
  taskErrorField, UNIT_CHOICES
} from '../../presentation/TaskForm';
import { Icon, ICON_BACK, ICON_CLOSE, ICON_COLLAPSE, ICON_EXPAND } from '../Icon';
import {
  BUTTON_HEIGHT, FIELD_HEIGHT, FONT_KAI, FS_BODY, FS_NOTE, FS_SECTION, FS_VALUE, GUTTER, MIN_TOUCH, RADIUS_FIELD,
  RADIUS_PILL, TOUCH_REGION, WIDE_BUTTON_HEIGHT
} from '../Theme';

type NoteTone = 'HELP' | 'INK' | 'ERROR';

/** 字段下方的一行小字；text 为 null 时不显示。用子组件而不是带参数的 @Builder：按值传给 @Builder 的参数变了不会刷新界面（2026-11-06 设备实测）。 */
@ComponentV2
struct FieldNote {
  @Param text: string | null = null;
  @Param tone: NoteTone = 'HELP';

  build() {
    Column() {
      if (this.text !== null) {
        Text(this.text)
          .fontSize(FS_NOTE)
          .fontColor(this.tone === 'ERROR' ? $r('app.color.danger') : (this.tone === 'INK' ? $r('app.color.ink') : $r('app.color.muted')))
          .margin({ top: 6 })
      }
    }
    .alignItems(HorizontalAlign.Start)
  }
}

@ComponentV2
struct UnitChip {
  @Require @Param label: string;
  @Require @Param chipId: string;
  @Param selected: boolean = false;
  @Event onSelect: () => void = (): void => {};

  build() {
    Button(this.label)
      .id(this.chipId)
      .type(ButtonType.Capsule)
      .height(BUTTON_HEIGHT)
      .padding({ left: 14, right: 14 })
      .fontSize(FS_BODY)
      .fontWeight(this.selected ? FontWeight.Medium : FontWeight.Normal)
      .fontColor(this.selected ? $r('app.color.ink') : $r('app.color.text'))
      .backgroundColor(this.selected ? $r('app.color.ink_soft') : $r('app.color.surface'))
      .border({ width: 1, color: this.selected ? $r('app.color.ink') : $r('app.color.control'), radius: RADIUS_PILL })
      .responseRegion(TOUCH_REGION)
      .accessibilityText(this.selected ? `${this.label}，已选中` : this.label)
      .onClick((): void => this.onSelect())
  }
}

// 输入框外观：面板底色、控件灰边框、12 圆角；suffix 为框内右侧的单位。
@ComponentV2
struct FormField {
  @Require @Param fieldId: string;
  @Param text: string = '';
  @Param placeholder: string = '';
  @Param numeric: boolean = false;
  @Param suffix: string = '';
  @Event onInput: (value: string) => void = (value: string): void => {};

  build() {
    Row() {
      TextInput({ text: this.text, placeholder: this.placeholder })
        .id(this.fieldId)
        .type(this.numeric ? InputType.Number : InputType.Normal)
        .fontSize(FS_VALUE)
        .backgroundColor(Color.Transparent)
        .padding(0)
        .layoutWeight(1)
        .height('100%')
        .onChange((value: string): void => this.onInput(value))
      if (this.suffix !== '') {
        Text(this.suffix).fontSize(FS_BODY).fontColor($r('app.color.muted')).margin({ left: 8 })
      }
    }
    .height(FIELD_HEIGHT)
    .padding({ left: 14, right: 14 })
    .backgroundColor($r('app.color.surface'))
    .border({ width: 1, color: $r('app.color.control'), radius: RADIUS_FIELD })
  }
}

/** 页面上的一行子项；id 只用作列表的 key，删除中间一行时其余行的输入不串位。 */
@ObservedV2
class FormRow implements SubtaskRow {
  readonly id: number;
  @Trace name: string = '';
  @Trace target: string = '';

  constructor(id: number) {
    this.id = id;
  }
}

/**
 * 新建普通日课（整页，保存为底部通栏）。名称、单位、每日目标在上；长期目标、子任务、使用前累计与开始日期收在“更多设置”。
 * 每日目标下方实时显示圈数，子项逐行核对合计；字段错误就地提示。
 */
@ComponentV2
export struct TaskCreatePage {
  @Param stack: NavPathStack = new NavPathStack();
  @Local today: string = '';
  @Local names: string[] = [];
  @Local name: string = '';
  @Local unit: string = '';
  @Local customUnit: boolean = false;
  @Local dailyTarget: string = '';
  @Local longGoal: string = '';
  @Local baseline: string = '';
  @Local activeFrom: string = '';
  @Local rows: FormRow[] = [];
  @Local more: boolean = false;
  @Local errors: FieldError[] = [];
  @Local failure: string | null = null;
  @Local busy: boolean = false;
  private nextRowId: number = 0;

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
      activeFrom: this.activeFrom, subtasks: this.rows,
    };
    return form;
  }

  private errorFor(field: TaskField): string | null {
    const found = this.errors.find((error: FieldError): boolean => error.field === field);
    return found === undefined ? null : found.message;
  }

  private addRow(): void {
    this.rows = this.rows.concat([new FormRow(this.nextRowId++)]);
  }

  private removeRow(row: FormRow): void {
    this.rows = this.rows.filter((other: FormRow): boolean => other.id !== row.id);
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
    const result = buildNewTask(this.form());
    this.errors = result.errors;
    this.failure = null;
    if (result.task === null) {
      if (result.errors.some((error: FieldError): boolean => error.field !== 'dailyTarget')) this.more = true;
      return;
    }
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
    Text(text).fontSize(FS_NOTE).fontColor($r('app.color.muted')).margin({ bottom: 6 })
  }

  @Builder
  moreSettings(): void {
    Column() {
      this.label('子任务（各子项目标之和须等于每日目标）')
      ForEach(this.rows, (row: FormRow, index: number): void => {
        Row({ space: 8 }) {
          Column() {
            FormField({ fieldId: `subtask-name-${index}`, text: row.name, placeholder: '子项名称', numeric: false, suffix: '', onInput: (value: string): void => {
              row.name = value;
            } })
          }
          .layoutWeight(1)
          Column() {
            FormField({ fieldId: `subtask-target-${index}`, text: row.target, placeholder: '目标', numeric: true, suffix: '', onInput: (value: string): void => {
              row.target = value;
            } })
          }
          .width(96)
          Button({ type: ButtonType.Circle }) {
            Icon({ path: ICON_CLOSE, color: $r('app.color.muted') })
          }
          .width(MIN_TOUCH)
          .height(MIN_TOUCH)
          .backgroundColor(Color.Transparent)
          .accessibilityText('删除这项')
          .onClick((): void => this.removeRow(row))
        }
        .width('100%')
        .margin({ bottom: 8 })
      }, (row: FormRow): string => `${row.id}`)
      FieldNote({ text: subtaskSumHint(this.dailyTarget, this.rows), tone: 'HELP' })
      FieldNote({ text: this.errorFor('subtasks'), tone: 'ERROR' })
      Button('＋ 添加子项')
        .id('subtask-add')
        .height(BUTTON_HEIGHT)
        .padding({ left: 0, right: 8 })
        .fontSize(FS_BODY)
        .fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.ink'))
        .backgroundColor(Color.Transparent)
        .responseRegion(TOUCH_REGION)
        .onClick((): void => this.addRow())
    }
    .alignItems(HorizontalAlign.Start)
    .margin({ bottom: 16 })

    Row({ space: 12 }) {
      Column() {
        this.label('长期目标（选填）')
        FormField({ fieldId: 'task-long-goal', text: this.longGoal, placeholder: '如 10,000', numeric: true, suffix: this.unit, onInput: (value: string): void => {
          this.longGoal = value;
        } })
        FieldNote({ text: this.errorFor('longGoal'), tone: 'ERROR' })
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
      Column() {
        this.label('使用前累计')
        FormField({ fieldId: 'task-baseline', text: this.baseline, placeholder: '0', numeric: true, suffix: this.unit, onInput: (value: string): void => {
          this.baseline = value;
        } })
        FieldNote({ text: this.errorFor('baseline'), tone: 'ERROR' })
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
    }
    .alignItems(VerticalAlign.Top)
    .margin({ bottom: 16 })

    Column() {
      this.label('开始日期')
      Row() {
        Text(this.activeFrom === '' ? '' : startDateText(this.activeFrom, this.today))
          .fontSize(FS_VALUE).fontColor($r('app.color.text'))
      }
      .id('task-start')
      .width('100%')
      .height(FIELD_HEIGHT)
      .padding({ left: 14, right: 14 })
      .backgroundColor($r('app.color.surface'))
      .border({ width: 1, color: $r('app.color.control'), radius: RADIUS_FIELD })
      .onClick((): void => this.pickStartDate())
      FieldNote({ text: '可以提前，用于补记建日课之前的日子', tone: 'HELP' })
      FieldNote({ text: this.errorFor('activeFrom'), tone: 'ERROR' })
    }
    .alignItems(HorizontalAlign.Start)
    .margin({ bottom: 16 })
  }

  build() {
    NavDestination() {
      Column() {
        Row({ space: 4 }) {
          Button({ type: ButtonType.Circle }) {
            Icon({ path: ICON_BACK, color: $r('app.color.ink') })
          }
          .width(MIN_TOUCH)
          .height(MIN_TOUCH)
          .backgroundColor(Color.Transparent)
          .accessibilityText('返回')
          .onClick((): void => {
            this.stack.pop();
          })
          Text('新建日课').fontFamily(FONT_KAI).fontSize(FS_SECTION).fontColor($r('app.color.text')).layoutWeight(1)
        }
        .width('100%')
        .padding({ left: 12, right: 12, top: 4, bottom: 8 })

        Scroll() {
          Column() {
            Column() {
              this.label('名称')
              FormField({ fieldId: 'task-name', text: this.name, placeholder: '如：念佛', numeric: false, suffix: '', onInput: (value: string): void => {
                this.name = value;
              } })
              FieldNote({ text: this.errorFor('name'), tone: 'ERROR' })
              FieldNote({ text: duplicateNameHint(this.name, this.names), tone: 'HELP' })
            }
            .alignItems(HorizontalAlign.Start)
            .margin({ bottom: 16 })

            Column() {
              this.label('单位')
              Flex({ wrap: FlexWrap.Wrap, space: { main: LengthMetrics.vp(8), cross: LengthMetrics.vp(8) } }) {
                ForEach(UNIT_CHOICES, (choice: string, index: number): void => {
                  UnitChip({ label: choice, chipId: `task-unit-${index}`, selected: !this.customUnit && this.unit === choice, onSelect: (): void => {
                    this.customUnit = false;
                    this.unit = choice;
                  } })
                }, (choice: string): string => choice)
                UnitChip({ label: '自填', chipId: 'task-unit-custom', selected: this.customUnit, onSelect: (): void => {
                  this.customUnit = true;
                  this.unit = '';
                } })
              }
              .margin({ bottom: 8 })
              if (this.customUnit) {
                FormField({ fieldId: 'task-unit', text: this.unit, placeholder: '填写单位', numeric: false, suffix: '', onInput: (value: string): void => {
                  this.unit = value;
                } })
              }
              FieldNote({ text: this.errorFor('unit'), tone: 'ERROR' })
            }
            .alignItems(HorizontalAlign.Start)
            .margin({ bottom: 16 })

            Column() {
              this.label('每日目标（选填）')
              FormField({ fieldId: 'task-target', text: this.dailyTarget, placeholder: '不填则不设目标', numeric: true, suffix: this.unit, onInput: (value: string): void => {
                this.dailyTarget = value;
              } })
              FieldNote({ text: targetHint(this.dailyTarget, this.unit, this.rows), tone: 'INK' })
              FieldNote({ text: this.errorFor('dailyTarget'), tone: 'ERROR' })
            }
            .alignItems(HorizontalAlign.Start)
            .margin({ bottom: 16 })

            Row() {
              Column({ space: 2 }) {
                Text('更多设置').fontSize(FS_BODY).fontColor($r('app.color.text'))
                Text('长期目标、子任务、使用前累计、开始日期').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
              }
              .alignItems(HorizontalAlign.Start)
              .layoutWeight(1)
              Icon({ path: this.more ? ICON_COLLAPSE : ICON_EXPAND, iconSize: 18, color: $r('app.color.text') })
            }
            .id('task-more')
            .width('100%')
            .constraintSize({ minHeight: 56 })
            .margin({ top: 4, bottom: 14 })
            .border({ width: { top: 1, bottom: 1 }, color: $r('app.color.rule') })
            .accessibilityGroup(true)
            .accessibilityText(this.more ? '更多设置，已展开' : '更多设置，已收起')
            .onClick((): void => {
              this.more = !this.more;
            })

            if (this.more) {
              this.moreSettings()
            }
          }
          .alignItems(HorizontalAlign.Start)
          .padding({ left: GUTTER, right: GUTTER, top: 4, bottom: 16 })
        }
        .id('task-form')
        .layoutWeight(1)
        .align(Alignment.Top)

        Column() {
          if (this.failure !== null) {
            Text(this.failure).fontSize(FS_BODY).fontColor($r('app.color.danger')).margin({ bottom: 8 })
          }
          Button('保存')
            .id('task-save')
            .width('100%')
            .height(WIDE_BUTTON_HEIGHT)
            .borderRadius(RADIUS_PILL)
            .fontSize(FS_VALUE)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.on_ink'))
            .backgroundColor($r('app.color.ink'))
            .enabled(!this.busy && this.today !== '')
            .onClick((): void => {
              this.save();
            })
        }
        .width('100%')
        .alignItems(HorizontalAlign.Start)
        .padding({ left: GUTTER, right: GUTTER, top: 12, bottom: 28 })
        .backgroundColor($r('app.color.paper'))
        .border({ width: { top: 1 }, color: $r('app.color.rule') })
      }
      .width('100%')
      .height('100%')
    }
    .hideTitleBar(true)
    .backgroundColor($r('app.color.paper'))
  }
}
```

`field` 的 `change` 参数是箭头函数，`@Builder` 按值传参；若 ArkTS 编译不接受函数类型的 `@Builder` 参数，把 `field` 拆成每个输入框各写一遍（只改结构，不改外观与行为），并在汇报中列出。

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
git commit -m "新增新建普通日课页：名称、单位、每日目标与圈数提示，更多设置里的子任务、长期目标、使用前累计与开始日期"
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
    // 服务在事务前先读设置，同时发出时谁先进事务不确定：并发阶段只断言都成功，保存后的结果之后依次读出。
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
        stats.savedTotal(taskId).then((): string => 'total'),
      ]);
      expect(results.join(',')).assertEqual('view,saved,stats,total');
      expect(await stats.savedTotal(taskId)).assertEqual(500);
      expect((await days.dayView('2026-11-05')).tasks[0].actual).assertEqual(500);
    });
```

- [ ] **Step 2: 界面冒烟测试**

两个用例走用户的真实操作。行内文字用 `ON.text` 找；台账行与新建页的控件用 `id` 找，表单里的控件先 `scrollSearch` 滚到可见再点。

Create `entry/src/ohosTest/ets/test/TodayUi.test.ets`:

```ts
import { beforeAll, describe, expect, it } from '@ohos/hypium';
import { abilityDelegatorRegistry, Component, Driver, ON } from '@kit.TestKit';
import { application, common, Want } from '@kit.AbilityKit';
import { fileIo } from '@kit.CoreFileKit';
import { KeyCode } from '@kit.InputKit';
import { UITEST_DATABASE_PARAM } from '../../../main/ets/application/DatabaseSetup';

// 启动正式应用，但用独立的测试库（只接受 nianji-uitest 开头的名字），正式记录不受影响。
// 测试库只在应用冷启动（EntryAbility.onCreate）时选定；scripts/device-test.ps1 先 install -r，应用进程是新起的。
// 每次运行用新的测试库名，旧的测试库按名字前缀清理；新文件出现才证明应用用的是测试库。
const WAIT_MS: number = 5000;
let usingTestDatabase: boolean = false;
let checkedFile: string = '';

function requireTestDatabase(): void {
  if (!usingTestDatabase) throw new Error(`The app is not on the UI test database (checked ${checkedFile}); stopping before any write`);
}

async function byId(driver: Driver, id: string): Promise<Component> {
  const found = await driver.waitForComponent(ON.id(id), WAIT_MS);
  expect(found === null || found === undefined).assertFalse();
  return found;
}

// 新建页的表单在 Scroll 里，“更多设置”展开后的控件可能在屏幕外：先滚到可见。
async function formField(driver: Driver, id: string): Promise<Component> {
  const form = await byId(driver, 'task-form');
  const found = await form.scrollSearch(ON.id(id));
  expect(found === null || found === undefined).assertFalse();
  return found;
}

async function tapText(driver: Driver, text: string): Promise<void> {
  const found = await driver.waitForComponent(ON.text(text), WAIT_MS);
  expect(found === null || found === undefined).assertFalse();
  await found.click();
}

async function type(found: Component, text: string): Promise<void> {
  await found.clearText();
  await found.inputText(text);
}

async function shows(driver: Driver, text: string): Promise<boolean> {
  const found = await driver.waitForComponent(ON.text(text), WAIT_MS);
  return found !== null && found !== undefined;
}

// 输入后收起键盘，免得底部的保存按钮被挡住。用回车键：输入框按回车默认结束输入、收起键盘，
// 键盘没弹出时也不会离开当前页（返回键会退回上一页；输入法的 hideSoftKeyboard 只给系统应用用）。
// 按完确认 stayId 仍在，不在就让用例失败。
async function closeKeyboard(driver: Driver, stayId: string): Promise<void> {
  await driver.triggerKey(KeyCode.KEYCODE_ENTER);
  await byId(driver, stayId);
}

// 打开记录面板：点行后面板滑出、键盘弹出、面板再按键盘高度上移；等它停稳再找面板里的控件，否则点到旧位置。
async function openPanel(driver: Driver, rowId: string): Promise<void> {
  await (await byId(driver, rowId)).click();
  await driver.delayMs(1500);
}

export default function todayUiTests(context: common.UIAbilityContext): void {
  describe('TodayUi', (): void => {
    beforeAll(async (): Promise<void> => {
      const entryContext = await application.createModuleContext(context, 'entry');
      const name = `nianji-uitest-${Date.now()}.db`;
      // 2026-11-06 实测：测试进程里 createModuleContext(context, 'entry') 的 databaseDir 不带模块名（/data/storage/el2/database），
      // 应用的库在 entry 模块目录下（.../database/entry/rdb）。
      const base = entryContext.databaseDir;
      const directory = base.endsWith('/entry') ? `${base}/rdb` : `${base}/entry/rdb`;
      try {
        for (const oldName of fileIo.listFileSync(directory)) {
          if (!oldName.startsWith('nianji-uitest')) continue;
          try {
            fileIo.unlinkSync(`${directory}/${oldName}`);
          } catch {
            // 旧测试库清理失败不影响本轮使用新库，继续清理其余文件。
          }
        }
      } catch {
        // 首次运行目录可能尚未创建；清理失败不阻止应用新建测试库。
      }
      const file = `${directory}/${name}`;
      checkedFile = file;
      if (fileIo.accessSync(file)) return;
      const parameters: Record<string, Object> = {};
      parameters[UITEST_DATABASE_PARAM] = name;
      const want: Want = { bundleName: 'com.app.nianji', moduleName: 'entry', abilityName: 'EntryAbility', parameters: parameters };
      await abilityDelegatorRegistry.getAbilityDelegator().startAbility(want);
      // 页头出现说明服务已启动、数据库已打开。
      await Driver.create().waitForComponent(ON.text('今日日课'), WAIT_MS);
      let fileExists = fileIo.accessSync(file);
      for (let attempt = 0; !fileExists && attempt < 30; attempt++) {
        await new Promise<void>((resolve: () => void): void => { setTimeout(resolve, 500); });
        fileExists = fileIo.accessSync(file);
      }
      usingTestDatabase = fileExists;
    });

    it('quantityTaskIsCreatedRecordedChangedAndCleared', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      await tapText(driver, '创建第一项日课');
      await type(await formField(driver, 'task-name'), '界面测试念佛');
      await closeKeyboard(driver, 'task-save');
      await (await formField(driver, 'task-unit-0')).click();
      await type(await formField(driver, 'task-target'), '500');
      await closeKeyboard(driver, 'task-save');
      expect(await shows(driver, '10 圈，每圈 50 声')).assertTrue();
      await (await byId(driver, 'task-save')).click();
      await tapText(driver, '按目标记录 500 声');
      expect(await shows(driver, '500 声 · 已达标')).assertTrue();
      await openPanel(driver, 'today-row-0');
      await type(await byId(driver, 'record-input'), '700');
      await tapText(driver, '将今日设为 700 声');
      expect(await shows(driver, '超 200')).assertTrue();
      expect(await shows(driver, '每圈 50 声 · 记了超过目标')).assertTrue();
      await openPanel(driver, 'today-row-0');
      await (await byId(driver, 'record-delete')).click();
      expect(await shows(driver, '按目标记录 500 声')).assertTrue();
    });

    // AC-37 的界面路径：只记早课时晚课为“未填”；再用“全部按目标”记满。圈的分段由 presentation-today 守护。
    it('subtaskTaskRecordsOnePartThenEveryPartByItsGoal', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      await (await byId(driver, 'today-add')).click();
      await tapText(driver, '新建日课');
      await type(await formField(driver, 'task-name'), '界面测试分项');
      await closeKeyboard(driver, 'task-save');
      await (await formField(driver, 'task-unit-0')).click();
      await type(await formField(driver, 'task-target'), '450');
      await closeKeyboard(driver, 'task-save');
      await (await formField(driver, 'task-more')).click();
      await (await formField(driver, 'subtask-add')).click();
      await (await formField(driver, 'subtask-add')).click();
      await type(await formField(driver, 'subtask-name-0'), '早课');
      await type(await formField(driver, 'subtask-target-0'), '150');
      await type(await formField(driver, 'subtask-name-1'), '晚课');
      await type(await formField(driver, 'subtask-target-1'), '300');
      await closeKeyboard(driver, 'task-save');
      expect(await shows(driver, '子项合计 450，与每日目标一致')).assertTrue();
      await (await byId(driver, 'task-save')).click();
      await openPanel(driver, 'today-row-1');
      await type(await byId(driver, 'record-subtask-0'), '150');
      await tapText(driver, '将今日设为 150 声');
      expect(await shows(driver, '早课 150 · 晚课 未填 · 每圈 50 声')).assertTrue();
      await openPanel(driver, 'today-row-1');
      await (await byId(driver, 'record-all-target')).click();
      await tapText(driver, '将今日设为 450 声');
      expect(await shows(driver, '450 声 · 已达标')).assertTrue();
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

Expected: `device tests passed`，20 项全过。界面测试失败时先看 `entry/build/device-test-output.txt` 与设备截图（`hdc -t <设备标识> shell snapshot_display -f /data/local/tmp/s.jpeg` 后 `hdc file recv`），定位是找控件的方式还是页面行为的问题；不放宽断言。已知可能需要调整的找法（只改找法，不改断言内容）：

- 台账行设了读屏分组（`accessibilityGroup`）。若 UiTest 因此找不到行内的文字（如“500 声 · 已达标”），改为找 `today-row-<序号>`，断言它可读到的文字包含同一个值（如包含“500 声 · 已达标”）。UiTest 读不到分组的文字时停下来报告用户，不自行换别的断言。
- `TaskRow` 的 `id` 设在可点的内层 `Column` 上；点它就打开面板。
- 2026-11-06 首次在测试机上运行时发现并已修正（上面的代码已同步）：
  - 新建页的带参数 `@Builder`（字段提示、单位快捷项、输入框）按值传参，不随状态刷新 → 改为子组件 `@Param`；新增 `tests/page-builders.test.mjs`，带参数的 `@Builder` 须列入允许名单并写明参数不变的理由。
  - 记录面板弹出键盘后，系统避让只抬到输入框露出，保存按钮被挡 → 面板关闭自带避让，按键盘高度在底部留白，整块面板在键盘上方（用户选定按设计稿实现）。
  - 子项留空按 0 保存，行上显示成“晚课 0” → 0 与空一样读作“未填”，面板预填为空。
  - 测试一侧：`createModuleContext(context, 'entry')` 的 `databaseDir` 不带模块名，测试库查错目录、旧库删不掉 → 每轮新库名、按前缀清理、路径补上 `entry`；打开面板后等面板随键盘上移停稳再点。
- 测试库确认：`databaseDir/rdb/<库名>` 的路径已于 2026-11-06 在测试机上核对。测试进程里 `deleteRdbStore(entry 模块的 context, 名字)` 删不掉 entry 目录下的旧库（实测），所以每次运行用新的库名、按前缀清理旧测试库。

- [ ] **Step 4: 真机检查（主会话执行，结果写进汇报，不入库）**

装好正式包（`hdc -t <设备标识> install -r entry/build/default/outputs/default/entry-default-signed.hap`）后在测试机上逐项看，并记录通过或失败。对照 `docs/design/` 的设计稿（浅色、深色各看一遍）：

1. **字体**：页面标题与日课名是霞鹜文楷。日课名里放一个 GB2312 以外的字（如“𬱖”）时，该字改用系统字体显示，不是方框。
2. **深色模式**（系统设置切换）：底色、台账分隔线、记数圈、金色与按钮文字都看得清。
3. **图标与莲花**：“＋”、箭头、关闭、标签栏三个图标和莲花的大小、线宽与设计稿一致（检查 px 视口在本机密度下没有缩放错位）。
4. **记数圈动画**：保存后记数圈依次填实，约 0.3 秒，手机轻微震动。依次走一遍“空 → 记一部分 → 记满 → 删除”，每一步圈的填充都正确，没有停在旧值。子任务在“分项填写”和“直接填总量”之间切换保存（圈的分段变了），新圈同样依次填实。打开系统“减少动效”后直接显示结果，仍然震动。
5. **台账**：已记录的行没有按钮，行尾是灰色箭头；点整行打开面板。未记录的行点按钮直接记录，点按钮以外的地方打开面板。主按钮不压住左侧的小字。
6. **三档莲花**：形状与颜色正确；达标时数值和圈是金色。
7. **记录面板**：半屏、只有一层；打开数量面板后键盘直接弹出，面板在键盘上方，保存按钮不被遮挡。删除在左上，关闭在右上，保存是底部通栏。不能保存时按钮是灰底。子任务切换前出现提示条，输入区压暗、保存不可点；选“取消”后保持原样。
8. **保存失败**：临时让保存抛错，面板出现提示与“重试”，原记录没有改动。
9. **跨日**：打开面板但不保存，把系统时间调到日界之后，再回到前台。预期：面板仍在，标题仍是原来那天，按钮改为“将11月6日设为 …”；保存后今日页显示新的一天。再试一次不切后台：停在今日页把时间调过日界，直接点“按目标记录”。预期提示“已到新的一天”，今日页换到新的一天，前一天的记录没有改动。看完把时间调回。
10. **保存中关闭**：临时让保存延迟约 3 秒，保存 A 后立刻关闭面板并打开 B。A 保存完成后，B 的面板仍开着，已填的内容还在；A 的行已更新。看完去掉延迟。
11. **读屏**（打开系统读屏）：台账行整行读一句，句首是日课名，圈不逐个读；未记录行的主按钮可以单独聚焦；“＋”读作“新建”，关闭按钮读作“关闭”。
12. **安装包体积**：记录 `entry-default-signed.hap` 的大小。
13. **临时诊断（不提交）**：去掉 `SerialDatabase`，在设备上同时发出两个 `dayView`，记录 ArkData 是等待还是报错，然后恢复。

- [ ] **Step 5: 提交**

```bash
git add entry/src/ohosTest scripts/device-test.ps1
git commit -m "新增设备用例：排队的数据库在 ArkData 上并发调用都成功；今日页数量与子任务的界面冒烟，先确认用的是测试库"
```

---

### Task 7: 文档同步

**Files:**
- Modify: `docs/technical-design.md`、`docs/quality.md`、`docs/work.md`

- [ ] **Step 1: 技术设计**

1. “当前代码形态”的首句 `HarmonyOS 工程已建立（`entry/` 单模块），尚无业务页面。` 改为 `HarmonyOS 工程已建立（`entry/` 单模块），已有今日页与新建日课页（计划 C1）。`；表格在 `application/` 行之后加一行：

```markdown
| `entry/src/main/ets/presentation/` | 显示文案与界面判断：今日页页头与台账行、记录面板、新建日课表单、错误提示、显示格式 |
```

`infrastructure/` 行改为 `ArkData 实现 `RdbDatabase`、系统 UUID 与时钟、震动与减少动效、启动装配 `AppServices``；“`domain/` 与 `application/` 写成不依赖平台模块的 `.ts`”一句里的“`domain/` 与 `application/`”改为“`domain/`、`application/` 与 `presentation/`”，后文“这两层”改为“这三层”。

2. 规范入口表“统计查询”一行的入口改为 `StatsService.overview`、`savedTotal`，说明末尾加 `；`savedTotal` 为一项数量日课已保存的累计，记录面板用 `totalAfterSave` 换算保存后累计`。

3. “事务与幂等”中 `数据库同一时刻只允许一个事务（含上述只读的短事务），调用方须串行：` 改为 `数据库同一时刻只允许一个事务（含上述只读的短事务），应用经 `SerialDatabase` 统一排队（ADR-024）：`；并在 ADR-024 理由后补上 Task 6 Step 4 第 13 项实测的设备行为（“设备上同时发出时第二个 ……”）。

4. 模块地图：“数据库端口与初始化”一行加 `application/SerialDatabase.ts`；“统计查询”一行加 `domain/Stats.ts` `totalAfterSave`、`savedTotal`；把“页面、备份 | — | 未实现”改为两行：

```markdown
| 显示模型 | `presentation/TodayView.ts`、`RecordPanel.ts`、`TaskForm.ts`、`Errors.ts`、`Format.ts` | 已实现（C1） |
| 页面 | `pages/Index.ets`、`pages/today/`、`pages/task/TaskCreatePage.ets`；启动装配 `infrastructure/AppServices.ets` | 今日页与新建日课已实现（C1）；历史、统计、编辑、设置未实现 |
| 备份 | — | 未实现 |
```

5. 平台待核验第 7 项按 Task 6 Step 4 第 1、12 项的结果改写：已验证的写明设备与系统版本，未验证的保留为待核验。

6. “界面展示规则”的“记数圈换算”一条，括号里的“每圈代表多少”改为“每圈代表多少（整除优先，不整除时末圈只代表余数）”。并在该节末尾追加一条：

```markdown
- **外观**：色值、字号、尺寸与组件以 `docs/design/design.css` 为准。应用资源 `color.json` 是它的副本（名称 `-` 换成 `_`），由 `tests/design-colors.test.mjs` 核对一致；字号与尺寸在 `pages/Theme.ets`。改色先改设计稿再同步资源。
```

- [ ] **Step 2: 质量与验收**

1. “测试复用生产代码”段末追加：`界面的显示文案与判断由 `presentation/` 的电脑端测试守护；设备界面冒烟测试 `entry/src/ohosTest/ets/test/TodayUi.test.ets` 启动正式应用、经启动参数改用独立的测试库，走用户的真实操作（新建日课、按目标记录、点整行修改、删除、子任务只记一项、全部按目标）；启动后先确认应用建出了测试库，否则在任何操作前中止。`
2. AC-04 守护的“切换前提示：待实现（界面）”改为“切换前提示：`presentation-record-panel`；界面：真机检查”。AC-23 守护的“界面：待实现”改为“界面执行中禁用按钮：真机检查”。AC-36 守护的“`count-circles`（仍是旧规则，C1 改为整除优先）”（AC-36 的用例与预期已随计划修订更新，只改守护列）改为“换算：`count-circles`；“每圈 N · 末圈 N”与“超 N”的显示：`presentation-today`”。AC-37“显示：待实现”改为“显示：`presentation-today`；界面路径（只记早课后晚课为“未填”）：设备 `TodayUi.test.ets`；圈的填充：真机检查”。AC-42 守护改为“读屏整句：`presentation-today`；朗读：真机检查（C1），字号放大与全面验收待实现（C6）”。

- [ ] **Step 3: 工作清单**

1. “现状”段末句 `界面与交互设计已定稿，尚无页面与备份。` 改为 `今日页、数量与子任务记录面板、新建普通日课已实现并在电脑与设备上测试（C1）；尚无历史、统计、编辑、设置页与备份。`
2. 删除 C1 那一条（含其中“记数圈仍是旧规则”“保存后累计”“数据库并发”三项，均已在 C1 解决）；C2～C6 保持，C2 一条补上“今日页顺序通读用 `dailyCircles(今日目标品数, 当天品数)` 画圈”。把 Task 6 Step 4 中失败或待调的项（如莲花或金色的观感、字体回落、面板圆角）各写成一条未关闭事项。

- [ ] **Step 4: 文档检查**

Run: `node --test tests/docs-maintenance.test.mjs`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add docs/technical-design.md docs/quality.md docs/work.md
git commit -m "文档同步计划 C1：presentation 层、数据库排队、记数圈整除优先、今日页与新建日课"
```
