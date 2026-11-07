# 计划 C2：经典与顺序通读 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在真机上能记诵经：新建经典（品名可逐个改或整段粘贴）、新建顺序通读与固定品、今日页的顺序通读行、顺序记录面板（加减品数、实时推定品目与进度、清空即删除）以及面板内的影响预览与两种异常。

**Architecture:** 规则与写入都已在 B3b（`SequenceService`：`previewDay` → `confirmEdit`）与 B2（`ScriptureService`、`TaskService.createTask` 同一事务新建经典）实现并测过，本计划主要是页面。沿用 C1 的分层：要显示的文字与界面判断写在 `presentation/`（纯 `.ts`，电脑上测试），页面只摆放与绑定，外观按 `docs/design/`。今日页与记录面板复用 C1 的组件与规则（清空即删除、五圈分组、`+N` 圈尾、滚动条隐藏）。顺序面板每次改品数都经 `previewDay` 取推定结果（只读事务，经 `SerialDatabase` 排队），保存时整份带回 `confirmEdit`，不在页面里推算品目。

**Tech Stack:** HarmonyOS SDK 26、ArkUI 状态管理 V2、`@ohos/hypium` 与 `@kit.TestKit` 的 `Driver`、DevEco 自带 Node 24（`node:test`、`node:sqlite`）、hvigor、hdc。

**范围：** 产品规划的 [P-04 经典管理](../../product.md#p-04-经典管理)、[P-05 顺序通读](../../product.md#p-05-顺序通读)、[P-06 固定品](../../product.md#p-06-固定品)、[新建与编辑日课](../../product.md#新建与编辑日课)中的新建顺序通读与固定品、[今日页](../../product.md#今日页)的顺序通读行、[记录面板](../../product.md#记录面板)的顺序通读面板，以及[历史页](../../product.md#历史页)一节里的“影响预览”与异常表中前三行。不包含：历史页、补记与更正、“改用自由选品记录”与自由选品（C3）；统计页（C4）；设置里的经典列表、编辑日课与改顺序基线、长按菜单（C5）；“从备份恢复”（B4）；内置经典结构（产品待决定事项）。

**取舍（2026-11-07 用户确认的三条标“已确认”）：**
- **经典只从新建页进入**（已确认）：新建顺序通读或固定品时点“经典”进入选择页，列表里可选、可新建、可点“编辑”改名；设置里的经典列表留到 C5。
- **影响预览在 C2 做完整**（已确认）：今日页只改今天，通常不影响之后的日子；日界改晚后“明天”已有记录时才需要预览。C2 就把预览、“记录刚在别处更新过”“记录前后对不上”三种状态都做进面板，C3 历史页直接复用。
- **固定品默认名用品名**（已确认）：选了品后名称预填该品的名称（如“观世音菩萨普门品”），可改；今日行下小字写“法华经 第25品”。
- 顺序面板按设计稿 `sheet-sequence.html`：加减按钮，点数字可直接输入；预填当天已有品数，没有记录时预填今日目标，没有目标预填 1。减到 0（或清空数字）时主按钮变为红色描边的“删除今日记录”，点后面板内一行确认，再按影响决定是否进入预览；与数量面板的“清空即删除”一致，不另设删除按钮。
- 今日页顺序通读行：名称旁小字“第 6 部 · 7/28 品”（正在读的部次与本轮进度）；有今日目标时按目标品数画圈（`dailyCircles(目标品数, 当天品数)`，五圈分组与 `+N 品` 圈尾同数量日课）；没设目标不画圈。未记录时小字“下次第8品 五百弟子受记品”，按钮“记录品数”打开面板（不在行上直接保存，产品规定）；已记录时小字“第8～10品 · 下次第11品 法师品”，当天读完一部时加“· 读完第 6 部”。
- 经典表单：名称、分段单位（品、卷、分、章或自填）、段数；段数改变时按 `defaultChapterTitles` 重新生成未改过名的段名；“粘贴品名”一行一个，空行忽略，行数决定段数；被引用后段数与单位锁定，顶部提示“已有记录引用：段数与顺序已锁定，只能改名称”。
- 新建页顶部加“普通日课｜顺序通读｜固定品”切换；三种表单拆成三个组件，`TaskCreatePage` 只负责切换、保存与错误归位，避免单文件继续膨胀。
- 固定品的单位沿用普通日课的单位快捷项，默认“遍”；每日目标默认 1。
- 记录前后对不上（`ANCHOR_CONFLICT`）时面板显示设计稿 `sheet-conflict.html` 的说明，并在说明下直接列出是哪几天（C2 没有历史页可跳）；“从备份恢复”按钮不放（B4）。
- “＋”菜单的说明改为“普通日课、顺序通读或固定品”。

**执行约定：**（同 C1，摘要）
- 代码由 Codex（`codex:codex-rescue`）按步骤编写，主会话审查 diff、编译并在真机上验证。页面代码以编译通过为准，必要时做最小修改并在汇报中列出与计划不同处，不改业务含义。
- 外观以 `docs/design/` 为准；新增的经典页、经典选择页、顺序通读与固定品表单没有逐屏设计稿，按 `design.css` 的现有组件（`.field`、`.input`、`.chip`、`.list`、`.stepper`）搭，完成后补设计稿。
- 设备上已知的绘制限制（技术设计“界面展示规则”）：`Path` 只用 M、L、A、Z；`Shape` 里不用 `if`；起初为空的 `Path` 写明尺寸。滚动容器一律 `scrollBar(BarState.Off)`。键盘：整页表单靠全局的压缩页面（`KeyboardAvoidMode.RESIZE`）；顺序面板沿用记录面板的做法（`bindSheet` 关闭自带避让、按键盘高度在底部留白），今日页保持不参与压缩。带参数的 `@Builder` 只放不随状态变化的参数（`tests/page-builders.test.mjs`）。
- `.ts` 写法贴近 ArkTS：不用对象展开与解构、对象字面量有声明类型、不用 `any`、箭头函数标注返回类型。单独运行测试带 `--import ./tests/register-ets.mjs`，沙箱里 `spawn EPERM` 时加 `--test-isolation=none`。
- 设备测试在已连接的测试机上运行；每次改代码后重新签名两个目标。提交钩子拒绝存在未暂存修改或未跟踪文件的提交；本计划文件先单独提交。

---

## 文件结构

| 文件 | 职责 |
|---|---|
| `entry/src/main/ets/application/DayQueryService.ts`（改） | `DayTask` 增加 `scriptureId` 与 `fixedChapter`（经名、品序、品名），顺序与固定品行和面板据此显示 |
| `entry/src/main/ets/presentation/TodayView.ts`（改） | 顺序通读行与固定品行的显示模型（名称旁进度、小字、按钮） |
| `entry/src/main/ets/presentation/SequencePanel.ts`（新） | 顺序面板：品数解析与加减、推定品目文字、读完后进度、保存与删除按钮、影响预览与异常的显示模型 |
| `entry/src/main/ets/presentation/ScriptureForm.ts`（新） | 经典表单：段数与段名生成、粘贴品名、锁定提示、转成 `ScriptureSpec` |
| `entry/src/main/ets/presentation/TaskForm.ts`（改） | 新建表单按类型解析：顺序通读（经典、品数目标、长期部数、使用前进度）、固定品（经典与品、默认名、默认目标） |
| `entry/src/main/ets/presentation/Errors.ts`（改） | 经典与顺序相关错误的提示（`INVALID_CHAPTER_COUNT`、`SCRIPTURE_LOCKED`、`STALE_PREVIEW`、`ANCHOR_CONFLICT` 等） |
| `entry/src/main/ets/pages/scripture/ScripturePickPage.ets`（新） | 选择经典（固定品还要选品）、新建与编辑入口 |
| `entry/src/main/ets/pages/scripture/ScriptureEditPage.ets`（新） | 新建与编辑经典 |
| `entry/src/main/ets/infrastructure/AppServices.ets`（改） | 应用服务入口加 `scriptures`（`ScriptureService`）与 `sequences`（`SequenceService`），与现有服务共用同一个排队的数据库、ids、clock、settings |
| `entry/src/main/ets/pages/form/FormParts.ets`（新） | 新建页与经典页共用的表单子组件（字段、字段下小字、快捷项），从 `TaskCreatePage.ets` 移出 |
| `entry/src/main/ets/pages/task/TaskCreatePage.ets`（改） | 类型切换、保存、错误归位；表单拆出 |
| `entry/src/main/ets/pages/task/CountTaskFields.ets`、`SequenceTaskFields.ets`、`FixedTaskFields.ets`（新） | 三种表单的字段 |
| `entry/src/main/ets/pages/today/SequenceSheet.ets`（新） | 顺序记录面板（含影响预览、过期、冲突三种视图） |
| `entry/src/main/ets/pages/today/TodayPage.ets`、`TaskRow.ets`（改） | 顺序行打开顺序面板；名称旁进度小字；“＋”菜单说明 |
| `entry/src/main/ets/pages/Index.ets`（改） | 注册经典两页的路由 |
| `tests/day-query-service.test.mjs`、`tests/presentation-today.test.mjs`、`tests/presentation-task-form.test.mjs`、`tests/presentation-errors.test.mjs`、`tests/page-builders.test.mjs`（改） | 对应改动的用例；带参数 `@Builder` 的登记随表单拆分更新 |
| `tests/presentation-sequence-panel.test.mjs`、`tests/presentation-scripture-form.test.mjs`（新） | 新模块的用例 |
| `entry/src/ohosTest/ets/test/TodayUi.test.ets`（改）、`scripts/device-test.ps1`（改） | 设备用例 20 → 22：顺序通读从新建经典到记录、读完一部；固定品新建与按目标记录 |
| `docs/design/scripture-pick.html`、`task-new-sequence.html`、`task-new-fixed.html`（新）、`index.html`（改） | 补齐没有设计稿的页面（按成品） |

---

### Task 1: 当天视图带出经典与固定品

顺序面板要显示品名、固定品行要写“法华经 第25品”，`DayTask` 目前都给不出来。

**Files:**
- Modify: `entry/src/main/ets/application/DayQueryService.ts`
- Test: `tests/day-query-service.test.mjs`；`tests/presentation-today.test.mjs`、`tests/presentation-record-panel.test.mjs`（`task()` 工厂补两个字段）

- [ ] **Step 1: 写失败的测试**（`tests/day-query-service.test.mjs` 末尾）

```js
test('a day names the scripture of sequential and fixed-chapter tasks', async () => {
  const services = await openServices();
  const { days } = services;
  const lotus = await scripture(services, '法华经', '品', lotusTitles);
  const reading = await create(services, countDef({ kind: 'SEQUENTIAL', name: '法华经', unit: null, scriptureId: lotus.id }));
  const fixed = await create(services, countDef({ name: '譬喻品', unit: '遍', scriptureId: lotus.id, fixedChapterId: lotus.chapters[2] }));
  const chant = await create(services, countDef());
  const byId = new Map((await days.dayView(D)).tasks.map(task => [task.taskId, task]));
  assert.deepEqual([byId.get(reading).scriptureId, byId.get(reading).fixedChapter], [lotus.id, null]);
  assert.deepEqual([byId.get(fixed).scriptureId, byId.get(fixed).fixedChapter],
    [lotus.id, { scriptureTitle: '法华经', segmentUnit: '品', ordinal: 3, title: '譬喻品' }]);
  assert.deepEqual([byId.get(chant).scriptureId, byId.get(chant).fixedChapter], [null, null]);
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `node --import ./tests/register-ets.mjs --test tests/day-query-service.test.mjs`
Expected: FAIL（`scriptureId` 为 `undefined`）

- [ ] **Step 3: 实现**

在 `DayQueryService.ts` 的 `SequenceStateView` 之后加：

```ts
/** 固定品绑定的经与品。 */
export interface FixedChapterView {
  scriptureTitle: string;
  segmentUnit: string;
  ordinal: number;
  title: string;
}
```

`DayTask` 在 `sequence` 之前加两个字段：

```ts
  scriptureId: string | null;            // 顺序任务与固定品所属的经典；普通数量任务为 null
  fixedChapter: FixedChapterView | null; // 仅固定品
```

`dayTask()` 里在 `if (sequential) { ... }` 之后加：

```ts
  let fixedChapter: FixedChapterView | null = null;
  const fixedId = task.definition.fixedChapterId;
  if (fixedId !== null) {
    const scripture = await requireScripture(sql, task.definition.scriptureId as string);
    // 固定品的品由外键保证属于这部经。
    const chapter = scripture.chapters.find((item: ChapterRecord): boolean => item.id === fixedId) as ChapterRecord;
    const view: FixedChapterView = {
      scriptureTitle: scripture.title, segmentUnit: scripture.segmentUnit, ordinal: chapter.ordinal, title: chapter.title,
    };
    fixedChapter = view;
  }
```

构造 `view: DayTask` 时写入 `scriptureId: task.definition.scriptureId, fixedChapter: fixedChapter,`。

- [ ] **Step 4: 应用服务入口**：`infrastructure/AppServices.ets` 加 `readonly scriptures: ScriptureService;`、`readonly sequences: SequenceService;`，在构造函数里按 `tests/support/fixture.mjs` 的同样参数用同一个 `db`、`ids`、`clock`、`this.settings` 构造（构造参数以两个类的构造函数为准）。电脑测试覆盖不到这个文件，Task 9 的完整检查与设备用例会经过它。

- [ ] **Step 4b: 补测试工厂**：`tests/presentation-today.test.mjs`、`tests/presentation-record-panel.test.mjs` 的 `task()` 默认值加 `scriptureId: null, fixedChapter: null`。

- [ ] **Step 5: 运行全部测试**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick`
Expected: PASS

- [ ] **Step 6: 提交**

```bash
git add entry/src/main/ets/application/DayQueryService.ts entry/src/main/ets/infrastructure/AppServices.ets tests/day-query-service.test.mjs tests/presentation-today.test.mjs tests/presentation-record-panel.test.mjs
git commit -m "当天视图带出顺序通读与固定品所属的经典与品，应用服务入口加经典与顺序服务"
```

### Task 2: 今日页的顺序通读行与固定品行

**Files:**
- Modify: `entry/src/main/ets/presentation/TodayView.ts`
- Test: `tests/presentation-today.test.mjs`

规则（产品规划“今日页”“视觉方向”）：
- 顺序通读：名称旁小字 `第 {已完成部数+1} 部 · {本轮进度}/{总段数} {单位}`；有今日目标时按目标品数画圈（与数量日课同一换算、分组与 `+N` 圈尾）；没有目标不画圈，小字也不写“未设目标”。
- 小字：未记录 `下次第8品 五百弟子受记品`；已记录 `第8～10品 · 下次第11品 法师品`（只读 1 段为 `第8品`；跨过末品如 `第27～2品`）；当天读完一部或多部时末尾加 ` · 读完一部` / ` · 读完 2 部`。
- 主按钮：未记录时 `记录{单位}数`（如“记录品数”），打开面板，不在行上直接保存。
- 固定品：与数量日课相同，小字最前面加 `法华经 第25品`。

- [ ] **Step 1: 写失败的测试**

```js
const sequenceState = (changes = {}) => ({
  chapterCount: 28, baselineBooks: 0, totalBooks: 5, progressChapters: 7, nextChapter: 8,
  nextChapterTitle: '五百弟子受记品', conflicts: [], day: null, ...changes,
});
const reading = (changes = {}) => task({
  name: '法华经', kind: 'SEQUENTIAL', unit: '品', target: 2, scriptureId: 's1', sequence: sequenceState(), ...changes,
});

test('a sequential row shows where the reading stands and opens the panel', () => {
  const row = taskRow(reading());
  assert.deepEqual([row.nameNote, row.valueText, row.note, row.primaryLabel, row.primaryAction],
    ['第 6 部 · 7/28 品', '未记录', '下次第8品 五百弟子受记品', '记录品数', 'OPEN_PANEL']);
  assert.equal(row.circles.segments[0].fills.length, 2);
});

test('a recorded sequential row names the chapters read and any finished book', () => {
  const day = { quantity: 3, startChapter: 8, chapterTitles: [], truncated: false, booksCompletedOnDay: 0 };
  const row = taskRow(reading({ actual: 3, status: 'REACHED', mode: 'SEQUENTIAL',
    sequence: sequenceState({ progressChapters: 10, nextChapter: 11, nextChapterTitle: '法师品', day }) }));
  assert.deepEqual([row.nameNote, row.valueText, row.note, row.primaryLabel],
    ['第 6 部 · 10/28 品', '3 品 · 已达标', '第8～10品 · 下次第11品 法师品', null]);
  const crossing = taskRow(reading({ actual: 4, status: 'REACHED', mode: 'SEQUENTIAL', sequence: sequenceState({
    totalBooks: 6, progressChapters: 2, nextChapter: 3, nextChapterTitle: '譬喻品',
    day: { quantity: 4, startChapter: 27, chapterTitles: [], truncated: false, booksCompletedOnDay: 1 } }) }));
  assert.equal(crossing.note, '第27～2品 · 下次第3品 譬喻品 · 读完一部');
});

test('a sequential row without a goal draws no circles', () => {
  const row = taskRow(reading({ target: null }));
  assert.deepEqual([row.circles, row.note], [null, '下次第8品 五百弟子受记品']);
});

test('a fixed-chapter row names its scripture and chapter first', () => {
  const row = taskRow(task({ name: '普门品', unit: '遍', target: 1, scriptureId: 's1',
    fixedChapter: { scriptureTitle: '法华经', segmentUnit: '品', ordinal: 25, title: '观世音菩萨普门品' } }));
  assert.equal(row.note.startsWith('法华经 第25品 · '), true);
  assert.equal(row.nameNote, null);
});
```

同时改现有用例：
- `an unrecorded row with a goal offers recording the goal` 等对整行模型做 `deepEqual` 的用例，预期对象加 `nameNote: null`。
- 删掉 `sequential rows are not part of this plan`（它断言顺序行抛错，已不成立；由上面的顺序行用例取代）。

- [ ] **Step 2: 运行，确认失败**

Run: `node --import ./tests/register-ets.mjs --test tests/presentation-today.test.mjs`
Expected: FAIL（顺序任务抛 “Sequential task rows arrive in plan C2”）

- [ ] **Step 3: 实现**

`TodayView.ts` 从 `../application/DayQueryService` 的类型导入里加上 `SequenceStateView`。`TaskRowModel` 加字段 `nameNote: string | null; // 名称旁小字：顺序通读的部次与本轮进度`。删掉 `taskRow` 开头的抛错；数量与固定品走原路径，顺序通读只换小字、名称旁小字与主按钮。加这几个函数：

```ts
function chapterRange(start: number, quantity: number, count: number, unit: string): string {
  if (quantity === 1) return `第${start}${unit}`;
  const end = ((start - 1 + quantity - 1) % count) + 1;
  return `第${start}～${end}${unit}`;
}

function sequenceNote(task: DayTask, sequence: SequenceStateView): string {
  const next = `下次第${sequence.nextChapter}${task.unit} ${sequence.nextChapterTitle}`;
  const day = sequence.day;
  if (day === null) return next;
  let note = `${chapterRange(day.startChapter, day.quantity, sequence.chapterCount, task.unit)} · ${next}`;
  if (day.booksCompletedOnDay === 1) note = `${note} · 读完一部`;
  if (day.booksCompletedOnDay > 1) note = `${note} · 读完 ${day.booksCompletedOnDay} 部`;
  return note;
}

function sequenceNameNote(task: DayTask, sequence: SequenceStateView): string {
  return `第 ${sequence.totalBooks + 1} 部 · ${sequence.progressChapters}/${sequence.chapterCount} ${task.unit}`;
}

function fixedPrefix(task: DayTask): string | null {
  const fixed = task.fixedChapter;
  return fixed === null ? null : `${fixed.scriptureTitle} 第${fixed.ordinal}${fixed.segmentUnit}`;
}
```

- `noteOf`：顺序任务返回 `sequenceNote(task, task.sequence as SequenceStateView)`；否则在原有各段之前插入 `fixedPrefix(task)`（非 null 时），没有目标时为 `${前缀} · 未设目标`。
- 主按钮：顺序任务未记录时 `primaryLabel` 为 `记录${task.unit}数`，`primaryAction` 为 `'OPEN_PANEL'`（有没有目标都一样）。
- `nameNote`：顺序任务为 `sequenceNameNote(...)`，其余为 `null`。
- 读屏 `spoken`：顺序任务在日课名后插入 `nameNote`。

- [ ] **Step 4: 运行测试，确认通过**

Run: `node --import ./tests/register-ets.mjs --test tests/presentation-today.test.mjs`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add entry/src/main/ets/presentation/TodayView.ts tests/presentation-today.test.mjs
git commit -m "今日页的顺序通读行与固定品行"
```

### Task 3: 顺序记录面板的文字与判断

面板每次改品数都向 `SequenceService.previewDay` 取推定结果；这里只把结果变成要显示的文字与按钮状态，不推算品目。品名由页面打开面板时用 `ScriptureService.getScripture(scriptureId)` 取一次，按序号传入（`titles[ordinal - 1]`）。

**Files:**
- Create: `entry/src/main/ets/presentation/SequencePanel.ts`
- Test: `tests/presentation-sequence-panel.test.mjs`

- [ ] **Step 1: 写失败的测试**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chapterCountText, conflictLines, impactView, parseChapters, previewFits, readingLines, sequencePrefill, sequenceSaveAction,
  showsBookChange, stepChapters
} from '../entry/src/main/ets/presentation/SequencePanel.ts';

const D = '2026-11-07';
const titles = ['序品', '方便品', '譬喻品', '信解品', '药草喻品', '授记品', '化城喻品', '五百弟子受记品'];
const day = (changes = {}) => ({
  date: D, quantity: 2, startChapter: 3, chapterPreview: [3, 4], previewTruncated: false,
  booksCompletedOnDay: 0, booksAfterDay: 5, progressAfterDay: 4, nextChapterAfterDay: 5, ...changes,
});
const projection = (days, changes = {}) => ({ totalBooks: 5, newBooksDuringApp: 5, progressChapters: 4, nextChapter: 5, days, ...changes });
const task = (changes = {}) => ({ actual: null, target: 2, unit: '品', ...changes });

test('the panel starts from what the day holds, else the goal, else one', () => {
  assert.equal(sequencePrefill(task({ actual: 3 })), '3');
  assert.equal(sequencePrefill(task()), '2');
  assert.equal(sequencePrefill(task({ target: null })), '1');
});

test('chapter counts are whole numbers; zero only clears an existing record', () => {
  assert.deepEqual(parseChapters('2', false), { value: 2, error: null });
  assert.deepEqual(parseChapters('', true), { value: 0, error: null });
  assert.deepEqual(parseChapters('0', false), { value: null, error: '0 不算记录' });
  assert.deepEqual(parseChapters('1.5', true), { value: null, error: '请填写整数' });
  assert.deepEqual(parseChapters('1000001', true), { value: null, error: '单日最多 1,000,000' });
});

test('the minus button stops at zero and plus counts up', () => {
  assert.deepEqual([stepChapters(2, -1), stepChapters(0, -1), stepChapters(2, 1)], [1, 0, 3]);
});

test('the save button sets the day, or deletes it when cleared', () => {
  assert.deepEqual(sequenceSaveAction(D, D, 2, '品', false), { label: '将今日设为 2 品', enabled: true, danger: false });
  assert.deepEqual(sequenceSaveAction(D, D, 0, '品', true), { label: '删除今日记录', enabled: true, danger: true });
  assert.deepEqual(sequenceSaveAction(D, D, 0, '品', false), { label: '填写品数后保存', enabled: false, danger: false });
  assert.deepEqual(sequenceSaveAction(D, D, null, '品', true), { label: '填写品数后保存', enabled: false, danger: false });
  assert.equal(sequenceSaveAction('2026-11-06', D, 2, '品', false).label, '将11月6日设为 2 品');
});

test('the reading lines name each chapter and where the reading will stand', () => {
  assert.deepEqual(readingLines(day(), titles, 8, '品'), {
    chapters: ['第3品 譬喻品', '第4品 信解品'], more: null,
    after: '读完后 第 6 部 · 4/8 品', next: '下次第5品 药草喻品', finished: null,
  });
  const long = readingLines(day({ quantity: 20, chapterPreview: [5, 6, 7, 8, 1, 2, 3, 4, 5, 6, 7, 8, 1, 2, 3, 4],
    previewTruncated: true, booksCompletedOnDay: 2, booksAfterDay: 7, progressAfterDay: 0, nextChapterAfterDay: 1 }), titles, 8, '品');
  assert.equal(long.more, '共 20 品，只列前 16 品');
  assert.equal(long.finished, '这天读完 2 部');
  assert.equal(readingLines(day({ booksCompletedOnDay: 1 }), titles, 8, '品').finished, '这天读完一部');
  assert.equal(long.after, '读完后 第 8 部 · 0/8 品');
});

test('the impact view lists later days whose start moves and the progress change', () => {
  const before = projection([day({ date: '2026-11-04', quantity: 4, startChapter: 1 }), day({ date: '2026-11-05', quantity: 3, startChapter: 5 })],
    { progressChapters: 7, nextChapter: 8 });
  const after = projection([day({ date: '2026-11-04', quantity: 3, startChapter: 1 }), day({ date: '2026-11-05', quantity: 3, startChapter: 4 })],
    { progressChapters: 6, nextChapter: 7 });
  const preview = { edit: { taskId: 't', date: '2026-11-04', quantity: 3, baseline: null }, recordRevision: 1, impact: {
    before, after, requiresReaffirmation: true, changedDays: [
      { date: '2026-11-04', oldStart: 1, newStart: 1, startChanged: false, oldBooksAfter: 5, newBooksAfter: 5, oldDailyBooks: 0, newDailyBooks: 0 },
      { date: '2026-11-05', oldStart: 5, newStart: 4, startChanged: true, oldBooksAfter: 5, newBooksAfter: 5, oldDailyBooks: 0, newDailyBooks: 0 },
    ] } };
  assert.deepEqual(impactView(preview, '法华经', titles, '品'), {
    heading: '11月4日 · 法华经 · 从 4 品改为 3 品',
    count: '之后 1 天推定读到的品目会变',
    rows: [
      { date: '11月4日', quantity: '3', start: '第1品 序品（不变）', books: '—', edited: true },
      { date: '11月5日', quantity: '3', start: '第5品 药草喻品 → 第4品 信解品', books: '—', edited: false },
    ],
    books: '完整部数不变，共 5 部',
    completions: [],
    progress: '当前进度 7/8 品 → 6/8 品，下次第7品 化城喻品',
    needsReaffirmation: true,
  });
});

test('adding a whole round to an old day moves book dates without asking to reaffirm', () => {
  // 11月2日 原本没读，补记整整一轮 8 品：之后各天起始品不变，但第 6 部提前到 11月2日完成，11月3日 改为完成第 7 部。
  const before = projection([
    day({ date: '2026-11-03', quantity: 8, startChapter: 1, booksCompletedOnDay: 1, booksAfterDay: 6, progressAfterDay: 0 }),
  ], { totalBooks: 6, progressChapters: 0, nextChapter: 1 });
  const after = projection([
    day({ date: '2026-11-02', quantity: 8, startChapter: 1, booksCompletedOnDay: 1, booksAfterDay: 6, progressAfterDay: 0 }),
    day({ date: '2026-11-03', quantity: 8, startChapter: 1, booksCompletedOnDay: 1, booksAfterDay: 7, progressAfterDay: 0 }),
  ], { totalBooks: 7, progressChapters: 0, nextChapter: 1 });
  const preview = { edit: { taskId: 't', date: '2026-11-02', quantity: 8, baseline: null }, recordRevision: 1, impact: {
    before, after, requiresReaffirmation: false, changedDays: [
      { date: '2026-11-02', oldStart: null, newStart: 1, startChanged: false, oldBooksAfter: null, newBooksAfter: 6, oldDailyBooks: null, newDailyBooks: 1 },
      { date: '2026-11-03', oldStart: 1, newStart: 1, startChanged: false, oldBooksAfter: 6, newBooksAfter: 7, oldDailyBooks: 1, newDailyBooks: 1 },
    ] } };
  const view = impactView(preview, '法华经', titles, '品');
  assert.deepEqual(view.completions, ['第 6 部完成日期 11月3日 → 11月2日', '第 7 部于 11月3日 完成（新增）']);
  assert.deepEqual(view.rows.map(row => row.books), ['— → 完成第 6 部', '完成第 6 部 → 完成第 7 部']);
  assert.equal(view.books, '完整部数 6 部 → 7 部');
  assert.equal(view.needsReaffirmation, false);
  assert.equal(showsBookChange(preview), true);
});

test('a preview is only good for the input it was computed for', () => {
  const preview = { edit: { taskId: 't', date: D, quantity: 2, baseline: null }, recordRevision: 1, impact: null };
  assert.deepEqual([previewFits(preview, 't', D, 2), previewFits(preview, 't', D, 3), previewFits(null, 't', D, 2)], [true, false, false]);
});

test('conflicts list the days whose saved start no longer matches', () => {
  assert.deepEqual(conflictLines([{ date: '2026-11-06', confirmedStart: 2, projectedStart: 5 }], titles, '品'),
    ['11月6日：保存时从第2品 方便品起，现在推出第5品 药草喻品']);
});

test('the count field reads the number with its unit', () => {
  assert.equal(chapterCountText(3, '品'), '3 品');
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `node --import ./tests/register-ets.mjs --test tests/presentation-sequence-panel.test.mjs`
Expected: FAIL（模块不存在）

- [ ] **Step 3: 实现** `entry/src/main/ets/presentation/SequencePanel.ts`

```ts
/**
 * 顺序记录面板：品数的解析与加减、推定品目与读完后的进度、保存或删除按钮、影响预览与记录对不上的说明。
 * 推定结果一律来自 SequenceService.previewDay，这里不推算品目。
 */
import type { SequencePreview } from '../application/SequenceService';
import type { LocalDate } from '../domain/LocalDate';
import {
  MAX_DAILY_QUANTITY, type AnchorConflict, type ChangedDay, type DayProjection, type SequentialProjection
} from '../domain/Sequential';
import { amount, grouped, monthDay } from './Format';
import { clearLabel, type ParsedQuantity, type SaveAction } from './RecordPanel';

export interface SequenceTaskBrief {
  actual: number | null;
  target: number | null;
  unit: string;
}

export interface ReadingLines {
  chapters: string[];      // “第3品 譬喻品”，至多 16 行
  more: string | null;     // 超过 16 品时“共 20 品，只列前 16 品”
  after: string;           // “读完后 第 6 部 · 4/8 品”
  next: string;            // “下次第5品 药草喻品”
  finished: string | null; // 这天读完一部或多部时“这天读完 2 部”
}

export interface ImpactRow {
  date: string;
  quantity: string;
  start: string;  // “第5品 药草喻品 → 第4品 信解品”，不变时“第1品 序品（不变）”
  books: string;  // 这天完成第几部：“完成第 6 部”“—”，有变化时“— → 完成第 6 部”
  edited: boolean; // 所改的那一天
}

export interface ImpactView {
  heading: string;
  count: string;
  rows: ImpactRow[];
  books: string;
  completions: string[]; // 各部完成日期的变化：“第 6 部完成日期 11月3日 → 11月2日”“第 7 部于 11月3日 完成（新增）”
  progress: string;
  needsReaffirmation: boolean; // 之后的起始品会变，须用户确认；为 false 时只展示部数变化，按普通保存处理
}

const WAITING_LABEL: string = '填写品数后保存';
const PREVIEW_LIMIT: number = 16;

function chapterText(ordinal: number, titles: string[], unit: string): string {
  return `第${ordinal}${unit} ${titles[ordinal - 1]}`;
}

function dayName(date: LocalDate, today: LocalDate): string {
  return date === today ? '今日' : monthDay(date);
}

export function sequencePrefill(task: SequenceTaskBrief): string {
  if (task.actual !== null) return String(task.actual);
  return String(task.target ?? 1);
}

/** 空与 0 在已有记录时表示删除（值为 0）；没有记录时 0 不算记录、空为待填。 */
export function parseChapters(text: string, hasRecord: boolean): ParsedQuantity {
  const trimmed = text.trim();
  let parsed: ParsedQuantity = { value: null, error: null };
  if (trimmed === '' || trimmed === '0') {
    if (hasRecord) parsed = { value: 0, error: null };
    else if (trimmed === '0') parsed = { value: null, error: '0 不算记录' };
  } else if (!/^\d+$/.test(trimmed)) {
    parsed = { value: null, error: '请填写整数' };
  } else if (Number(trimmed) > MAX_DAILY_QUANTITY) {
    parsed = { value: null, error: `单日最多 ${grouped(MAX_DAILY_QUANTITY)}` };
  } else {
    parsed = { value: Number(trimmed), error: null };
  }
  return parsed;
}

export function stepChapters(current: number, delta: number): number {
  return Math.max(0, current + delta);
}

export function sequenceSaveAction(date: LocalDate, today: LocalDate, value: number | null, unit: string, hasRecord: boolean): SaveAction {
  let action: SaveAction = { label: WAITING_LABEL, enabled: false, danger: false };
  if (value !== null && value > 0) {
    action = { label: `将${dayName(date, today)}设为 ${amount(value, unit)}`, enabled: true, danger: false };
  } else if (value === 0 && hasRecord) {
    action = { label: clearLabel(date, today), enabled: true, danger: true };
  }
  return action;
}

export function chapterCountText(value: number, unit: string): string {
  return amount(value, unit);
}

export function readingLines(day: DayProjection, titles: string[], chapterCount: number, unit: string): ReadingLines {
  const lines: ReadingLines = {
    chapters: day.chapterPreview.map((ordinal: number): string => chapterText(ordinal, titles, unit)),
    more: day.previewTruncated ? `共 ${day.quantity} ${unit}，只列前 ${PREVIEW_LIMIT} ${unit}` : null,
    after: `读完后 第 ${day.booksAfterDay + 1} 部 · ${day.progressAfterDay}/${chapterCount} ${unit}`,
    next: `下次${chapterText(day.nextChapterAfterDay, titles, unit)}`,
    finished: day.booksCompletedOnDay === 0 ? null
      : (day.booksCompletedOnDay === 1 ? '这天读完一部' : `这天读完 ${day.booksCompletedOnDay} 部`),
  };
  return lines;
}

function quantityOn(projection: SequentialProjection, date: LocalDate): number {
  const found = projection.days.find((day: DayProjection): boolean => day.date === date);
  return found === undefined ? 0 : found.quantity;
}

function dayBooks(daily: number | null, after: number | null): string {
  if (daily === null || after === null || daily === 0) return '—';
  return daily === 1 ? `完成第 ${after} 部` : `完成第 ${after - daily + 1}～${after} 部`;
}

function booksText(change: ChangedDay): string {
  const before = dayBooks(change.oldDailyBooks, change.oldBooksAfter);
  const after = dayBooks(change.newDailyBooks, change.newBooksAfter);
  return before === after ? after : `${before} → ${after}`;
}

/** 每一部（只含本应用记录期间完成的）完成于哪天。 */
function bookDates(projection: SequentialProjection): Map<number, LocalDate> {
  const dates = new Map<number, LocalDate>();
  projection.days.forEach((day: DayProjection): void => {
    for (let book = day.booksAfterDay - day.booksCompletedOnDay + 1; book <= day.booksAfterDay; book++) dates.set(book, day.date);
  });
  return dates;
}

function completionLines(before: SequentialProjection, after: SequentialProjection): string[] {
  const old = bookDates(before);
  const now = bookDates(after);
  const books: number[] = [];
  old.forEach((_: LocalDate, book: number): void => { books.push(book); });
  now.forEach((_: LocalDate, book: number): void => { if (!old.has(book)) books.push(book); });
  books.sort((a: number, b: number): number => a - b);
  const lines: string[] = [];
  books.forEach((book: number): void => {
    const was = old.get(book);
    const is = now.get(book);
    if (was !== undefined && is !== undefined && was !== is) lines.push(`第 ${book} 部完成日期 ${monthDay(was)} → ${monthDay(is)}`);
    if (was === undefined && is !== undefined) lines.push(`第 ${book} 部于 ${monthDay(is)} 完成（新增）`);
    if (was !== undefined && is === undefined) lines.push(`第 ${book} 部不再完成（原于 ${monthDay(was)}）`);
  });
  return lines;
}

/** 预览只对它所算的那份输入有效：任务、日期、品数都要与面板当前一致才能拿去确认。 */
export function previewFits(preview: SequencePreview | null, taskId: string, date: LocalDate, quantity: number): boolean {
  return preview !== null && preview.edit.taskId === taskId && preview.edit.date === date && preview.edit.quantity === quantity;
}

/** 不须重新确认、但完成部数或完成日期有变化：仍要展示给用户看，再按普通保存处理。 */
export function showsBookChange(preview: SequencePreview): boolean {
  const impact = preview.impact;
  return impact.before.totalBooks !== impact.after.totalBooks
    || completionLines(impact.before, impact.after).length > 0;
}

function startText(change: ChangedDay, titles: string[], unit: string): string {
  if (change.newStart === null) return '（删除）';
  if (!change.startChanged || change.oldStart === null) return `${chapterText(change.newStart, titles, unit)}（不变）`;
  return `${chapterText(change.oldStart, titles, unit)} → ${chapterText(change.newStart, titles, unit)}`;
}

export function impactView(preview: SequencePreview, scriptureTitle: string, titles: string[], unit: string): ImpactView {
  const impact = preview.impact;
  const date = preview.edit.date as LocalDate;
  const oldQuantity = quantityOn(impact.before, date);
  const newQuantity = preview.edit.quantity;
  const change = newQuantity === 0 ? '删除这天的记录'
    : (oldQuantity === 0 ? `新增 ${amount(newQuantity, unit)}` : `从 ${amount(oldQuantity, unit)}改为 ${amount(newQuantity, unit)}`);
  const moved = impact.changedDays.filter((day: ChangedDay): boolean => day.date !== date && day.startChanged).length;
  const count = titles.length;
  const books = impact.before.totalBooks === impact.after.totalBooks
    ? `完整部数不变，共 ${impact.after.totalBooks} 部`
    : `完整部数 ${impact.before.totalBooks} 部 → ${impact.after.totalBooks} 部`;
  const view: ImpactView = {
    heading: `${monthDay(date)} · ${scriptureTitle} · ${change}`,
    count: moved > 10 ? `共影响 ${moved} 天` : `之后 ${moved} 天推定读到的品目会变`,
    rows: impact.changedDays.map((day: ChangedDay): ImpactRow => {
      const row: ImpactRow = {
        date: monthDay(day.date), quantity: String(quantityOn(impact.after, day.date)),
        start: startText(day, titles, unit), books: booksText(day), edited: day.date === date,
      };
      return row;
    }),
    books: books,
    completions: completionLines(impact.before, impact.after),
    needsReaffirmation: impact.requiresReaffirmation,
    progress: `当前进度 ${impact.before.progressChapters}/${count} ${unit} → ${impact.after.progressChapters}/${count} ${unit}，`
      + `下次${chapterText(impact.after.nextChapter, titles, unit)}`,
  };
  return view;
}

export function conflictLines(conflicts: AnchorConflict[], titles: string[], unit: string): string[] {
  return conflicts.map((conflict: AnchorConflict): string =>
    `${monthDay(conflict.date)}：保存时从${chapterText(conflict.confirmedStart, titles, unit)}起，`
      + `现在推出${chapterText(conflict.projectedStart, titles, unit)}`);
}
```


- [ ] **Step 4: 运行测试，确认通过**

Run: `node --import ./tests/register-ets.mjs --test tests/presentation-sequence-panel.test.mjs`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add entry/src/main/ets/presentation/SequencePanel.ts tests/presentation-sequence-panel.test.mjs
git commit -m "顺序记录面板的文字与判断：品数、推定品目、保存或删除、影响预览与对不上的说明"
```

### Task 4: 经典表单

**Files:**
- Create: `entry/src/main/ets/presentation/ScriptureForm.ts`
- Test: `tests/presentation-scripture-form.test.mjs`

规则（产品 P-04、“经典管理”）：名称、分段单位（品、卷、分、章或自填）、段数必填；段数变化或换单位时，没改过名的段按 `defaultChapterTitles` 重新生成，改过名的保留；“粘贴品名”一行一个、空行忽略，行数即段数；被引用后段数与单位锁定。

- [ ] **Step 1: 写失败的测试**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SEGMENT_UNITS, buildScriptureSpec, lockHint, pastedTitles, resizeTitles
} from '../entry/src/main/ets/presentation/ScriptureForm.ts';

test('the segment shortcuts are the four common units', () => {
  assert.deepEqual(SEGMENT_UNITS, ['品', '卷', '分', '章']);
});

test('changing the count or the unit regenerates only the untouched titles', () => {
  assert.deepEqual(resizeTitles({ titles: [], edited: [] }, 3, '品'),
    { titles: ['第1品', '第2品', '第3品'], edited: [false, false, false] });
  const named = { titles: ['序品', '第2品', '第3品'], edited: [true, false, false] };
  assert.deepEqual(resizeTitles(named, 2, '卷'), { titles: ['序品', '第2卷'], edited: [true, false] });
  assert.deepEqual(resizeTitles(named, 0, '品'), { titles: [], edited: [] });
});

test('pasted names are one per line and blank lines are ignored', () => {
  assert.deepEqual(pastedTitles(' 序品\r\n\n方便品 \n  \n譬喻品'), ['序品', '方便品', '譬喻品']);
});

test('the form becomes a scripture spec or points at the field to fix', () => {
  assert.deepEqual(buildScriptureSpec('法华经', '品', '2', ['序品', '方便品']),
    { spec: { title: '法华经', segmentUnit: '品', chapterTitles: ['序品', '方便品'] }, error: null });
  assert.deepEqual(buildScriptureSpec('法华经', '品', '', []), { spec: null, error: { field: 'count', message: '请填写段数' } });
  assert.deepEqual(buildScriptureSpec('法华经', '品', '1001', []),
    { spec: null, error: { field: 'count', message: '段数须是 1 到 1,000 之间的整数' } });
  assert.deepEqual(buildScriptureSpec('', '品', '2', ['序品', '方便品']), { spec: null, error: { field: 'title', message: '请填写名称' } });
  assert.deepEqual(buildScriptureSpec('法华经', '品', '2', ['序品', ' ']), { spec: null, error: { field: 'chapters', message: '第2段的名称不能为空' } });
});

test('a referenced scripture explains what is locked', () => {
  assert.equal(lockHint(true), '已有记录引用：段数与顺序已锁定，只能改名称');
  assert.equal(lockHint(false), null);
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `node --import ./tests/register-ets.mjs --test tests/presentation-scripture-form.test.mjs`
Expected: FAIL

- [ ] **Step 3: 实现** `entry/src/main/ets/presentation/ScriptureForm.ts`

```ts
/** 经典表单：段名随段数与单位生成、粘贴品名、校验并转成 ScriptureSpec；结构规则仍由 ScriptureService 判定。 */
import { defaultChapterTitles, type ScriptureSpec } from '../domain/Scripture';
import { MAX_CHAPTERS } from '../domain/Sequential';
import { grouped } from './Format';

export const SEGMENT_UNITS: string[] = ['品', '卷', '分', '章'];

export interface ChapterDraft {
  titles: string[];
  edited: boolean[]; // 用户改过的段名，换段数或单位时保留
}

export type ScriptureField = 'title' | 'unit' | 'count' | 'chapters';

export interface ScriptureFieldError {
  field: ScriptureField;
  message: string;
}

export interface ScriptureFormResult {
  spec: ScriptureSpec | null;
  error: ScriptureFieldError | null;
}

export function resizeTitles(draft: ChapterDraft, count: number, unit: string): ChapterDraft {
  const generated = count > 0 && count <= MAX_CHAPTERS ? defaultChapterTitles(count, unit) : [];
  const next: ChapterDraft = { titles: [], edited: [] };
  generated.forEach((title: string, index: number): void => {
    const keep = index < draft.titles.length && draft.edited[index];
    next.titles.push(keep ? draft.titles[index] : title);
    next.edited.push(keep);
  });
  return next;
}

export function pastedTitles(text: string): string[] {
  return text.split(/\r?\n/).map((line: string): string => line.trim()).filter((line: string): boolean => line !== '');
}

function failed(field: ScriptureField, message: string): ScriptureFormResult {
  const result: ScriptureFormResult = { spec: null, error: { field: field, message: message } };
  return result;
}

export function buildScriptureSpec(title: string, unit: string, countText: string, titles: string[]): ScriptureFormResult {
  if (title.trim() === '') return failed('title', '请填写名称');
  if (unit.trim() === '') return failed('unit', '请填写分段单位');
  const trimmed = countText.trim();
  if (trimmed === '') return failed('count', '请填写段数');
  const count = Number(trimmed);
  if (!/^\d+$/.test(trimmed) || count < 1 || count > MAX_CHAPTERS) {
    return failed('count', `段数须是 1 到 ${grouped(MAX_CHAPTERS)} 之间的整数`);
  }
  const blank = titles.findIndex((chapter: string): boolean => chapter.trim() === '');
  if (blank >= 0) return failed('chapters', `第${blank + 1}段的名称不能为空`);
  const spec: ScriptureSpec = { title: title.trim(), segmentUnit: unit.trim(), chapterTitles: titles.map((t: string): string => t.trim()) };
  const result: ScriptureFormResult = { spec: spec, error: null };
  return result;
}

export function lockHint(locked: boolean): string | null {
  return locked ? '已有记录引用：段数与顺序已锁定，只能改名称' : null;
}
```

- [ ] **Step 4: 运行测试，确认通过**；**Step 5: 提交**

```bash
git add entry/src/main/ets/presentation/ScriptureForm.ts tests/presentation-scripture-form.test.mjs
git commit -m "经典表单：段名生成、粘贴品名与校验"
```

### Task 5: 新建顺序通读与固定品的表单，以及相关错误提示

**Files:**
- Modify: `entry/src/main/ets/presentation/TaskForm.ts`、`entry/src/main/ets/presentation/Errors.ts`
- Test: `tests/presentation-task-form.test.mjs`、`tests/presentation-errors.test.mjs`

规则：顺序通读必选经典；名称默认经典名（页面预填，可改）；每日目标（品）选填；长期目标按部；使用前进度“已完成几部、这一轮读到第几品”，这一轮须小于总段数。固定品必选经典与品；名称默认品名；单位沿用快捷项，默认“遍”；每日目标默认 1。

- [ ] **Step 1: 写失败的测试**（`tests/presentation-task-form.test.mjs` 末尾）

```js
import { FIXED_DEFAULTS, buildFixedTask, buildSequenceTask } from '../entry/src/main/ets/presentation/TaskForm.ts';

const sequenceForm = (changes = {}) => ({
  name: '法华经', scriptureId: 's1', chapterCount: 28, dailyTarget: '2', longGoal: '', baselineBooks: '', baselineProgress: '',
  segmentUnit: '品', activeFrom: '2026-11-07', ...changes,
});

test('a sequential form becomes a sequential task on its scripture', () => {
  assert.deepEqual(buildSequenceTask(sequenceForm({ longGoal: '10', baselineBooks: '5', baselineProgress: '7' })), {
    task: {
      definition: { kind: 'SEQUENTIAL', name: '法华经', unit: null, scriptureId: 's1', fixedChapterId: null,
        baselineQuantity: 0, baselineBooks: 5, baselineProgress: 7, longGoal: 10 },
      activeFrom: '2026-11-07', goal: { dailyTarget: 2, subtasks: [] }, newScripture: null,
    },
    errors: [],
  });
});

test('a sequential form needs a scripture and a progress inside the round', () => {
  assert.deepEqual(buildSequenceTask(sequenceForm({ scriptureId: null })).errors, [{ field: 'scripture', message: '请选择经典' }]);
  assert.deepEqual(buildSequenceTask(sequenceForm({ baselineProgress: '28' })).errors,
    [{ field: 'baseline', message: '这一轮已读的须少于 28 品' }]);
});

test('a fixed-chapter form defaults to one a day and keeps the chapter', () => {
  assert.deepEqual(FIXED_DEFAULTS, { unit: '遍', dailyTarget: '1' });
  const result = buildFixedTask(form({ name: '普门品', unit: '遍', dailyTarget: '1' }), 's1', 'c25');
  assert.deepEqual([result.task.definition.scriptureId, result.task.definition.fixedChapterId, result.task.goal.dailyTarget],
    ['s1', 'c25', 1]);
  assert.deepEqual(buildFixedTask(form(), null, null).errors, [{ field: 'scripture', message: '请选择经典与品' }]);
});
```


`tests/presentation-errors.test.mjs` 加：

```js
test('scripture and sequence errors say what to do', () => {
  const v = code => new RuleViolation(code, code);
  assert.equal(errorMessage(v('STALE_PREVIEW'), 'RECORD'), '这条记录刚在别处更新过，请重新查看影响');
  assert.equal(errorMessage(v('ANCHOR_CONFLICT'), 'RECORD'), '这部经的顺序记录前后对不上，暂时不能修改');
  assert.equal(errorMessage(v('SCRIPTURE_LOCKED'), 'SCRIPTURE'), '这部经已有记录引用，段数与分段单位不能再改，只能改名称');
  assert.equal(errorMessage(v('EMPTY_TITLE'), 'SCRIPTURE'), '请填写名称');
  assert.equal(errorMessage(v('MISSING_SCRIPTURE'), 'TASK'), '请选择经典');
});
```

（文件头从 `../entry/src/main/ets/domain/DailyRecord.ts` 导入 `RuleViolation`，已导入的复用。）

- [ ] **Step 2: 运行，确认失败**

- [ ] **Step 3: 实现**

`TaskForm.ts`：
- `TaskField` 加 `'scripture'`。
- 新增：

```ts
export const FIXED_DEFAULTS: FixedDefaults = { unit: '遍', dailyTarget: '1' };

export interface FixedDefaults {
  unit: string;
  dailyTarget: string;
}

export interface SequenceForm {
  name: string;
  scriptureId: string | null;
  chapterCount: number; // 所选经典的段数；未选时为 0
  segmentUnit: string;  // 所选经典的分段单位
  dailyTarget: string;
  longGoal: string;
  baselineBooks: string;
  baselineProgress: string;
  activeFrom: LocalDate;
}

export function buildSequenceTask(form: SequenceForm): FormResult {
  if (form.scriptureId === null) return failedForm('scripture', '请选择经典');
  const errors: FieldError[] = [];
  const dailyTarget = parseOptional(form.dailyTarget);
  if (dailyTarget === undefined) errors.push(fieldError('dailyTarget', NOT_WHOLE));
  else if (dailyTarget !== null && dailyTarget > MAX_DAILY_QUANTITY) {
    errors.push(fieldError('dailyTarget', `每日目标不能超过 ${grouped(MAX_DAILY_QUANTITY)}`));
  }
  const longGoal = parseOptional(form.longGoal);
  if (longGoal === undefined) errors.push(fieldError('longGoal', NOT_WHOLE));
  const books = parseOptional(form.baselineBooks);
  const progress = parseOptional(form.baselineProgress);
  if (books === undefined || progress === undefined) errors.push(fieldError('baseline', NOT_WHOLE));
  else if (progress !== null && progress >= form.chapterCount) {
    errors.push(fieldError('baseline', `这一轮已读的须少于 ${amount(form.chapterCount, form.segmentUnit)}`));
  }
  if (errors.length > 0) {
    const failed: FormResult = { task: null, errors: errors };
    return failed;
  }
  const definition: TaskDefinition = {
    kind: 'SEQUENTIAL', name: form.name, unit: null, scriptureId: form.scriptureId, fixedChapterId: null,
    baselineQuantity: 0, baselineBooks: books ?? 0, baselineProgress: progress ?? 0, longGoal: longGoal ?? null,
  };
  const task: NewTask = {
    definition: definition, activeFrom: form.activeFrom,
    goal: { dailyTarget: dailyTarget ?? null, subtasks: [] }, newScripture: null,
  };
  const result: FormResult = { task: task, errors: [] };
  return result;
}

/** 固定品与普通日课字段相同，只是多绑定经与品。 */
export function buildFixedTask(form: TaskForm, scriptureId: string | null, chapterId: string | null): FormResult {
  if (scriptureId === null || chapterId === null) return failedForm('scripture', '请选择经典与品');
  const result = buildNewTask(form);
  if (result.task !== null) {
    result.task.definition.scriptureId = scriptureId;
    result.task.definition.fixedChapterId = chapterId;
  }
  return result;
}

function failedForm(field: TaskField, message: string): FormResult {
  const failed: FormResult = { task: null, errors: [fieldError(field, message)] };
  return failed;
}
```

（`??` 作用于 `number | null | undefined`：此处已排除 `undefined`，用 `??` 只是把 `null` 换成默认值。`amount` 从 `./Format` 导入。）
- `taskErrorField` 加：`MISSING_SCRIPTURE`、`INCOMPLETE_FIXED_CHAPTER`、`SCRIPTURE_NOT_FOUND`、`CHAPTER_NOT_FOUND` → `'scripture'`；`BASELINE_PROGRESS_OUT_OF_RANGE` → `'baseline'`。

`Errors.ts`：
- `ErrorContext` 加 `'SCRIPTURE'`（新建与编辑经典）；`errorMessage` 按上下文选表，`SCRIPTURE` 的兜底为 `没有保存成功，经典没有改动。请重试`。
- `RECORD_MESSAGES` 加：`STALE_PREVIEW` → `这条记录刚在别处更新过，请重新查看影响`；`ANCHOR_CONFLICT` → `这部经的顺序记录前后对不上，暂时不能修改`；`REAFFIRMATION_REQUIRED` → `这次修改会改变之后的品目，请先查看影响`。
- `TASK_MESSAGES` 加：`MISSING_SCRIPTURE` → `请选择经典`；`INCOMPLETE_FIXED_CHAPTER` → `请选择经典与品`；`BASELINE_PROGRESS_OUT_OF_RANGE` → `这一轮已读的须少于总段数`；`SCRIPTURE_NOT_FOUND` → `这部经典已不存在，请重新选择`；`CHAPTER_NOT_FOUND` → `这一品已不存在，请重新选择`。
- 新表 `SCRIPTURE_MESSAGES`：`EMPTY_TITLE` → `请填写名称`；`EMPTY_UNIT` → `请填写分段单位`；`INVALID_CHAPTER_COUNT` → `段数须是 1 到 1,000 之间的整数`（用 `grouped(MAX_CHAPTERS)` 拼）；`EMPTY_CHAPTER_TITLE` → `段名不能为空`；`SCRIPTURE_LOCKED` → `这部经已有记录引用，段数与分段单位不能再改，只能改名称`。

- [ ] **Step 4: 运行全部测试**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick`
Expected: PASS（字体覆盖若因新文案失败，按 README 运行 `python 品牌/subset_font.py` 后重跑）

- [ ] **Step 5: 提交**

```bash
git add entry/src/main/ets/presentation/TaskForm.ts entry/src/main/ets/presentation/Errors.ts tests/presentation-task-form.test.mjs tests/presentation-errors.test.mjs
git commit -m "新建顺序通读与固定品的表单解析，经典与顺序相关的错误提示"
```

### Task 6: 经典选择页与经典页

页面代码以编译通过、真机外观对得上为准；下文给出结构、状态、绑定与控件 `id`（设备用例要用），布局细节按 `design.css` 组件与 C1 新建页的写法（字段下小字用 `FieldNote` 一类子组件，不用带参数的 `@Builder`）。

**Files:**
- Create: `entry/src/main/ets/pages/scripture/ScripturePickPage.ets`、`entry/src/main/ets/pages/scripture/ScriptureEditPage.ets`
- Modify: `entry/src/main/ets/pages/Index.ets`（`destinations` 注册两个路由名）
- Move: `TaskCreatePage.ets` 里的 `FieldNote`、`UnitChip`、`FormField` 三个子组件移到新文件 `entry/src/main/ets/pages/form/FormParts.ets` 并导出，新建页与经典页共用（只移动，不改行为）

**路由与参数**（`NavPathStack`，与 C1 新建页相同的写法）：
- `scripture-pick`：参数 `ScripturePickParam { mode: 'SCRIPTURE' | 'CHAPTER' }`。选中后 `stack.pop(result)`，`result` 为 `ScripturePickResult { scriptureId: string; title: string; segmentUnit: string; chapterCount: number; chapterId: string | null; chapterOrdinal: number | null; chapterTitle: string | null }`（`mode` 为 `SCRIPTURE` 时三个 chapter 字段为 null）。两个接口定义在 `ScripturePickPage.ets` 并导出。
- `scripture-edit`：参数 `ScriptureEditParam { scriptureId: string | null }`（null 为新建）。保存后 `stack.pop(scriptureId)`。

**ScripturePickPage**：
- 页头：返回、标题“选择经典”（`mode` 为 `CHAPTER` 时“选择经典与品”）。
- 列表（`List`，`scrollBar(BarState.Off)`）：`services.scriptures.listScriptures()` 按创建先后；每行经名（文楷 `FS_NAME`）与小字“28 品”，行右侧文字按钮“编辑”（`id` `scripture-edit-{index}`）推 `scripture-edit`，返回后重读列表。
- 列表下“＋ 新建经典”（`id` `scripture-new`）推 `scripture-edit`，返回的 `scriptureId` 非空时：`SCRIPTURE` 模式直接把它作为选中结果 `pop`；`CHAPTER` 模式展开它的品目。
- 行点击：`SCRIPTURE` 模式直接 `pop` 结果；`CHAPTER` 模式在该行下展开品目列表（“第25品 观世音菩萨普门品”，`id` `chapter-{ordinal}`），点品 `pop` 结果。
- 空列表：说明“还没有经典。新建一部，填名称、分段单位和段数，品名可以整段粘贴。”。
- 读取失败：`errorMessage(error, 'LOAD')` 与“重试”。

**ScriptureEditPage**：
- 页头：返回、标题“新建经典”或“编辑经典”；底部通栏“保存”（`id` `scripture-save`），按设计稿 `scripture.html`。
- 字段：名称（`id` `scripture-title`）；分段单位快捷项 `SEGMENT_UNITS` 加“自填”（`id` `scripture-unit-{index}`、自填输入 `scripture-unit-custom`）；段数（数字键盘，`id` `scripture-count`）；“各品名称，可逐个修改”与“粘贴品名”文字按钮（`id` `scripture-paste`）；段名列表每行“第N品”标签加输入框（`id` `chapter-title-{index}`）。
- 状态：`draft: ChapterDraft`；段数或单位变化时 `draft = resizeTitles(draft, count, unit)`；改某段名时把该段 `edited` 置为 true。
- 粘贴：点“粘贴品名”展开一个多行输入框（`id` `scripture-paste-input`）与“填入”按钮（`id` `scripture-paste-apply`）；填入时 `titles = pastedTitles(text)`，段数改为行数，全部标为已改。锁定时粘贴的行数必须等于段数，否则就地提示“粘贴的行数须等于 28”（这句写进 `ScriptureForm.ts` 的 `pasteMismatch(count)` 并加测试）。
- 编辑模式：`getScripture(id)` 预填；`locked` 时顶部提示 `lockHint(true)`，单位与段数只读（压暗、不可点）。
- 保存：`buildScriptureSpec(...)`，有错误就地显示在对应字段；通过后新建调 `createScripture(spec)`、编辑调 `updateScripture(id, spec)`；服务报错 `errorMessage(error, 'SCRIPTURE')` 显示在保存按钮上方。

- [ ] **Step 1**：移动三个子组件到 `pages/form/FormParts.ets`，新建页改为导入；编译通过，新建普通日课在真机上不变。
- [ ] **Step 2**：`ScriptureForm.ts` 加 `pasteMismatch(count: number): string`（返回 `粘贴的行数须等于 ${count}`）与测试；`check.ps1 -Quick` 通过。
- [ ] **Step 3**：写两页并在 `Index.ets` 注册路由；编译通过（`scripts/hvigor.ps1`）。
- [ ] **Step 4**：真机手动核对：新建一部 8 品经（粘贴 8 行品名）、改一个品名、返回选择页能看到；截图对照 `scripture.html`。
- [ ] **Step 5**：提交 `git commit -m "经典选择页与经典页：新建、改名、粘贴品名，被引用后锁定结构"`

### Task 7: 新建页的三种类型

**Files:**
- Create: `entry/src/main/ets/pages/task/CountTaskFields.ets`、`SequenceTaskFields.ets`、`FixedTaskFields.ets`
- Modify: `entry/src/main/ets/pages/task/TaskCreatePage.ets`

- 顶部分段切换“普通日课｜顺序通读｜固定品”（与记录面板的“分项填写｜直接填总量”同样式，`id` `task-kind-count`、`task-kind-sequence`、`task-kind-fixed`）。切换类型保留各自已填的内容（三份表单状态各自保存在页面里）。
- `CountTaskFields`：把现有普通日课的字段原样移入，由页面以 `@Param` 传入 `TaskForm` 并通过 `@Event` 回传修改；行为与 C1 完全相同。
- `SequenceTaskFields`：
  - “经典”一行（`id` `task-scripture`）：未选时“选择经典”，已选时“妙法莲华经 · 28 品”；点击推 `scripture-pick`（`SCRIPTURE` 模式），返回后写入 `scriptureId`、`chapterCount`、`segmentUnit`，名称为空或仍是上次自动填的经名时改为新经名。
  - 名称（`id` `task-name`）、每日目标（选填，单位显示经典的分段单位，`id` `task-target`），下方实时提示沿用 `targetHint`（单位用分段单位）。
  - 更多设置（`id` `task-more`）：长期目标（部，`id` `task-long-goal`）、使用前进度两格“已完成 [ ] 部，这一轮读到第 [ ] 品”（`id` `task-baseline-books`、`task-baseline-progress`；第二格填的是“已读品数”，提示文字写“这一轮已读几品，0 表示从第1品开始”）、开始日期（与普通日课相同）。
- `FixedTaskFields`：
  - “经与品”一行（`id` `task-scripture`）：点击推 `scripture-pick`（`CHAPTER` 模式）；返回后显示“法华经 · 第25品 观世音菩萨普门品”，名称为空或仍是自动名时预填品名。
  - 名称、单位快捷项（默认 `FIXED_DEFAULTS.unit`）、每日目标（默认 `FIXED_DEFAULTS.dailyTarget`）、更多设置（长期目标、使用前累计、开始日期），与普通日课相同。
- 保存：按类型调用 `buildNewTask` / `buildSequenceTask` / `buildFixedTask`；字段错误就地显示，`taskErrorField` 返回 `'scripture'` 时显示在“经典”一行下；成功后 `stack.pop('created')`（与 C1 相同）。

- [ ] **Step 1**：拆出 `CountTaskFields`，页面只剩切换、保存与错误归位。现有带参数的 `label(text)`（`TaskCreatePage.ets`，`tests/page-builders.test.mjs` 的登记名单里有 `'task/TaskCreatePage.ets: label'`）随字段移到哪个文件，就把名单里的键改成新位置（如 `'task/CountTaskFields.ets: label'`；顺序通读与固定品组件若也定义 `label`，各登记一条，说明同为“固定的字段标题”）。`check.ps1 -Quick` 与编译通过，C1 的设备用例仍全过。
- [ ] **Step 2**：加顺序通读与固定品两个组件；编译通过。
- [ ] **Step 3**：真机手动核对：新建一项顺序通读（选上一 Task 建的 8 品经、目标 2 品、使用前已完成 5 部且这一轮已读 3 品），今日页出现“第 6 部 · 3/8 品”；新建固定品（第3品，名称预填“譬喻品”，目标 1 遍）。
- [ ] **Step 4**：提交 `git commit -m "新建页加顺序通读与固定品：选经典或经与品、默认名称与目标、使用前进度"`

### Task 8: 顺序记录面板接入今日页

**Files:**
- Create: `entry/src/main/ets/pages/today/SequenceSheet.ets`
- Modify: `entry/src/main/ets/pages/today/TodayPage.ets`、`entry/src/main/ets/pages/today/TaskRow.ets`

**TaskRow**：名称后显示 `row.nameNote`（`FS_NOTE`、次要灰，与名称底部对齐，设计稿 `today.html` 的 `.prog`）。

**TodayPage**：
- `openSheet`：顺序任务（`task.kind === 'SEQUENTIAL'`）另读 `services.scriptures.getScripture(task.scriptureId)` 取品名，打开 `SequenceSheet`；其余任务打开原 `RecordSheet`。两种面板共用 `sheetShown`、`sheetSession` 与 `sheetDone`。
- “＋”菜单说明改为“普通日课、顺序通读或固定品”。

**SequenceSheet** 的视图状态（一个 `@Local view: SheetView`，`type SheetView = 'EDIT' | 'CONFIRM_DELETE' | 'IMPACT' | 'STALE' | 'CONFLICT'`）：

- `EDIT`（设计稿 `sheet-sequence.html`）：顶部与数量面板相同（日期“· 今天按顺序读了几品”、经名、右上“×”同一行）；中间加减控件：圆形“−”（`id` `sequence-minus`）、大号数字框（`id` `sequence-input`，数字键盘，“点数字可直接输入”）、圆形“＋”（`id` `sequence-plus`）；下方“按顺序推定的品目”列出 `readingLines(...).chapters`（及 `more`），再一行 `after`（`finished` 非空时用金色另起一行），再一行 `next`；底部主按钮 `sequenceSaveAction(...)`（`id` `sequence-save`，`danger` 时红色描边，同数量面板）。
  - 进入与每次品数变化（加减或输入，输入停顿 300ms 后）调用 `previewDay(taskId, date, value)` 取 `preview`。品数一变化就立即把当前 `preview` 置为 null（不等防抖），推定区显示“正在推算…”；每次请求带递增序号，返回时序号不是最新的、或面板已关闭（`aboutToDisappear` 后）就丢弃。`value` 为 0 时不预览，推定区显示“删除后这天不再有记录”。
  - 预览报 `ANCHOR_CONFLICT` → 切到 `CONFLICT`（见下）。
- 点主按钮：
  - `danger` → `CONFIRM_DELETE`：原处一行确认 `deleteWarning(...)`（单位用分段单位）[取消][删除]；点“删除”调 `previewDay(..., 0)`，若 `impact.requiresReaffirmation` 进入 `IMPACT`，否则 `confirmEdit(preview, false)`。
  - 非 `danger`：只有 `previewFits(preview, taskId, date, 当前品数)` 为真才用它，否则先按当前品数重新预览再继续（保存按钮在此期间显示忙碌）。`requiresReaffirmation` 为真、或 `showsBookChange(preview)` 为真（只影响部数与完成日期，产品规定仍要展示）时进入 `IMPACT`；否则直接 `confirmEdit(preview, false)`。
  - 进入 `IMPACT` 时把这份 `preview` 固定为确认快照，`IMPACT` 期间品数控件不可改；“返回修改”回到 `EDIT` 才解除。
- `IMPACT`（设计稿 `sheet-impact.html`）：`impactView(...)` 的标题、`count`、表格（日期｜品数｜起始品｜完成；`edited` 行标“所改”）、`books`、`completions` 各行、`progress`。
  - `needsReaffirmation` 为真：说明“只有这些日子确实是按新的顺序读的，才确认。如果并非按顺序读，请返回修改。”；按钮“确认调整记录”（远离拇指侧，`id` `impact-confirm`）调用 `confirmEdit(快照, true)`、“返回修改”（拇指侧，`id` `impact-back`）回到 `EDIT`。
  - `needsReaffirmation` 为假（只有部数或完成日期变化）：不显示上面的说明，按钮为“保存”（`id` `impact-confirm`）调用 `confirmEdit(快照, false)`，另有“返回修改”。
  - “改用自由选品记录”不放（C3）。
- 确认时报 `ANCHOR_CONFLICT` → `CONFLICT`；报 `STALE_PREVIEW` → `STALE`（设计稿 `sheet-impact-stale.html`）：在预览上方显示提示条“这条记录刚在别处更新过，请重新查看影响”与“重新查看”（`id` `impact-refresh`），点后重新 `previewDay` 并回到 `IMPACT`（或无需确认时回到 `EDIT`）。
- `CONFLICT`（设计稿 `sheet-conflict.html`）：`ANCHOR_CONFLICT` 异常本身不带是哪几天，预览、确认、重新查看三条路径遇到它都走同一处理：调 `services.days.dayView(date)` 重读这一天，取这项任务的 `sequence.conflicts`，用 `conflictLines(...)` 列出；重读失败时只显示标题与说明。标题“这部经的顺序记录前后对不上，暂时不能修改”，说明“其他日课照常记录，已有记录都没有改动。”；只留“关闭”。“查看哪几天”“从备份恢复”不放（C3、B4）。
- 保存或删除成功：`onDone(true, session, taskId)`，与数量面板相同（今日页重读、圈依次填实、轻微震动）。
- 其余失败：`errorMessage(error, 'RECORD')` 与“重试”，同数量面板。

- [ ] **Step 1**：`TaskRow` 名称旁小字、“＋”菜单说明；编译通过。
- [ ] **Step 2**：写 `SequenceSheet` 的 `EDIT` 与保存、删除；接入 `TodayPage`；编译通过。
- [ ] **Step 3**：加 `IMPACT`、`STALE`、`CONFLICT` 三种视图；编译通过。
- [ ] **Step 4**：真机手动核对：在 Task 7 的顺序通读（使用前已完成 5 部、这一轮已读 3 品）上记 2 品（今日行变为“第4～5品 · 下次第6品 …”，名称旁“第 6 部 · 5/8 品”）、改为 5 品（第4～8品）读完一部（金色“这天读完一部”，行上“· 读完一部”）、清空删除并确认。影响预览需要“明天”已有记录才出现，由设备用例覆盖（Task 9）。
- [ ] **Step 5**：提交 `git commit -m "顺序记录面板：加减品数、推定品目与进度、清空即删除、影响预览与过期、对不上的说明"`

### Task 9: 设备用例与真机检查

**Files:**
- Modify: `entry/src/ohosTest/ets/test/TodayUi.test.ets`、`scripts/device-test.ps1`（`-Expected` 默认值 20 → 22）

先改辅助函数：`formField(driver, id, container = 'task-form')` 多一个可选的容器 `id`，C1 用例不变；经典页的滚动容器 `id` 定为 `scripture-form`，经典选择页的列表 `id` 定为 `scripture-list`（Task 6 写页面时就用这两个 `id`），在这两个容器里查找控件都走 `formField(driver, id, 容器)`。

新增两条界面用例（沿用文件里的 `type`、`tapText`、`shows`、`openPanel` 等辅助函数，测试库机制不变）：

1. `sequentialTaskIsCreatedFromANewScriptureAndRecorded`：今日页“＋”→“新建日课”→“顺序通读”→点“经典”→“新建经典”→名称“界面测试经”、单位“品”、段数 3、“粘贴品名”填“甲品\n乙品\n丙品”→保存→选中返回→每日目标 2 →保存；今日页出现“第 1 部 · 0/3 品”与“下次第1品 甲品”；点“记录品数”→面板显示“第1品 甲品”“第2品 乙品”→点“将今日设为 2 品”；今日行出现“第1～2品 · 下次第3品 丙品”；再开面板点“＋”到 3 品并保存，出现“读完一部”与“第 2 部 · 0/3 品”。
2. `fixedChapterTaskDefaultsToItsChapterAndRecordsTheGoal`：新建“固定品”→选上一用例的经与“乙品”→名称预填“乙品”、每日目标预填 1 →保存；今日行小字以“界面测试经 第2品”开头；点“按目标记录 1 遍”后显示“1 遍 · 已达标”。

（影响预览的完整路径在 `Services.test.ets` 与电脑端 `sequence-service` 已覆盖；界面用例要构造“明天”的记录需改日界，C2 不在界面上做，列入质量与验收的未覆盖说明。）

- [ ] **Step 1**：写两条用例，`device-test.ps1` 预期改为 22。
- [ ] **Step 2**：完整检查 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`（不带 `-Quick`，含正式包与测试包编译和严格类型检查）通过；签名两个目标；设备测试 22 项全过。
- [ ] **Step 3**：真机截图核对：经典页、选择页、三种新建表单、顺序面板（`EDIT`、读完一部、删除确认）、今日顺序行与固定品行，浅色与深色各一组。
- [ ] **Step 4**：提交 `git commit -m "设备用例：顺序通读从新建经典到读完一部，固定品按目标记录"`

### Task 10: 文档与设计稿同步

- [ ] **产品规划**：经典“在设置中”改为“C2 起从新建页的选择经典进入，设置里的列表随设置页加入”（或按实现措辞）；固定品默认名称、默认单位与目标；顺序面板“清空即删除”；“＋”菜单说明。
- [ ] **技术设计**：`DayTask` 带出 `scriptureId` 与 `fixedChapter`（事实目录不变，只是查询扩展）；顺序面板的预览都经 `previewDay`，页面不推算品目；若执行中发现新的设备绘制或布局规律，写进“界面展示规则”。
- [ ] **质量与验收**：只登记实际覆盖的场景。AC-07～AC-10 的规则场景（8 品经跨日 2、3、3，一天 20 品，单品经）界面用例没有逐一覆盖，守护列不加界面；新增验收行（编号接 AC-48）：顺序通读从新建经典到记录、当天读完一部（界面：`TodayUi.test.ets`）；固定品默认名称与目标、按目标记录（界面：`TodayUi.test.ets`）；经典被引用后锁定结构（服务：`scripture-service`；界面：真机手动）。AC-15 补“界面：面板内预览已实现，设备界面用例未覆盖”。
- [ ] **工作清单**：删掉 C2 一条，现状改为 C1、C2 已完成；C3 标为下一个。新增一条未关闭事项：顺序面板的影响预览、“记录刚在别处更新过”“前后对不上”三种视图只在电脑端与服务设备用例验证过，界面路径未在设备上自动化（需改日界造“明天”的记录或造冲突数据），下一步在 C3 历史页补记与更正时补界面用例。
- [ ] **设计稿**：新增 `scripture-pick.html`、`task-new-sequence.html`、`task-new-fixed.html`，按成品截图对齐；`index.html` 加入口；`today.html` 的“＋”菜单说明。
- [ ] 运行 `node --test tests/docs-maintenance.test.mjs`，提交 `git commit -m "同步 C2 文档与设计稿"`
