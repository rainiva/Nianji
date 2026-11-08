# 今日页已记录行收紧 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 今日页的日课行记完后原地“退后”：名称变灰、行高平滑收紧；行的位置与顺序不变。

**Architecture:** “已记录”是 `taskRow()` 现算的一个布尔字段 `recorded`（真源是 `task.actual !== null`，与主按钮是否出现同源，不另存）。`TaskRow` 只读这个字段决定名称颜色与上下内边距；保存后重读视图时，`TodayPage` 把新的 `rows` 赋值放进 `animateTo`，让行高变化与下方各行的位移一起平滑过渡。系统开启“减弱动态效果”时沿用现有的 `motionReduced()`，直接换。

**Tech Stack:** ArkUI 状态管理 V2、`animateTo`、`node:test`（电脑端）、`@ohos/hypium` + `@kit.TestKit`（设备端）。

---

**用户已确认（2026-11-08）：** 选“位置不动，完成行变灰、收紧”，不把完成项移到上方或下方；“完成”指**已记录**（行上主按钮消失的那一刻），不是“已达标”。理由：产品规划已定“行按用户排定的顺序排列，不随状态移动”；换位会让拇指刚要点的下一行变动，点错即写入记录。

**范围：** 今日页台账行（`pages/today/TaskRow.ets`）。不含历史页的行（它本来就是紧凑行）、主按钮淡出（按钮随模型变化直接消失）、其他精修项。

**执行约定：** 同 C6——代码由 Codex 编写，主会话审查、编译、在真机测试库上核对；页面代码以编译通过为准；动画手感只能在手机上判断，所以 Task 4 出一版实验包让用户亲手试；安装到手机须用户授权；修完直接跑，通过就提交。

## 文件结构

| 文件 | 职责 |
|---|---|
| `entry/src/main/ets/presentation/TodayView.ts`（改） | `TaskRowModel` 增加 `recorded`，`taskRow()` 现算 |
| `entry/src/main/ets/pages/Theme.ets`（改） | 收紧后的内边距与过渡时长常量，只定义一处 |
| `entry/src/main/ets/pages/today/TaskRow.ets`（改） | 按 `recorded` 设名称颜色与内边距 |
| `entry/src/main/ets/pages/today/TodayPage.ets`（改） | 保存后重读时把 `rows` 赋值放进 `animateTo` |
| `tests/presentation-today.test.mjs`（改） | 守护 `recorded` 的定义 |
| `entry/src/ohosTest/ets/test/TodayUi.test.ets`（改） | 守护“记完后这一行变矮、位置不变” |
| `docs/product.md`、`docs/design/README.md`、`docs/design/design.css`（改） | 规则、组件说明、设计稿同步 |

---

### Task 1: 模型字段 `recorded`

**Files:**
- Modify: `entry/src/main/ets/presentation/TodayView.ts:75-87`（接口）与 `:279-291`（`taskRow` 返回值）
- Test: `tests/presentation-today.test.mjs`

- [ ] **Step 1: 写失败的测试**

在 `tests/presentation-today.test.mjs` 里，把 `an unrecorded row with a goal offers recording the goal` 用例的 `deepEqual` 期望值里加上 `recorded: false`（放在 `accessibilityText` 之后），并在该用例之后新增：

```js
test('a row is recorded once it has an amount, reached or not, and only then loses its button', () => {
  const rows = [
    task(),
    task({ mode: 'DIRECT', actual: 1800, status: 'RECORDED' }),
    task({ mode: 'DIRECT', actual: 3000, status: 'REACHED' }),
    task({ target: null, mode: 'DIRECT', actual: 108, status: 'RECORDED' }),
    dabei({ mode: 'SUBTASK', actual: 21, status: 'RECORDED', subtasks: parts(21, null) }),
  ].map(taskRow);
  assert.deepEqual(rows.map(row => row.recorded), [false, true, true, true, true]);
  for (const row of rows) assert.equal(row.recorded, row.primaryLabel === null);
});
```

- [ ] **Step 2: 运行确认失败**

Run: `node --test tests/presentation-today.test.mjs`
Expected: FAIL（`recorded` 为 undefined）

- [ ] **Step 3: 最小实现**

`TodayView.ts` 的 `TaskRowModel` 在 `accessibilityText` 之前加：

```ts
  recorded: boolean;           // 当天已有记录（已记录或已达标）；界面据此淡化名称并收紧整行，位置不变
```

`taskRow()` 的 `row` 对象里，`accessibilityText: spoken(task, circles),` 之后加：

```ts
    recorded: task.actual !== null,
```

- [ ] **Step 4: 运行确认通过**

Run: `node --test tests/presentation-today.test.mjs`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add entry/src/main/ets/presentation/TodayView.ts tests/presentation-today.test.mjs
git commit -m "今日行模型增加 recorded：与主按钮是否出现同源"
```

---

### Task 2: 台账行的视觉（名称变灰、收紧）

**Files:**
- Modify: `entry/src/main/ets/pages/Theme.ets`
- Modify: `entry/src/main/ets/pages/today/TaskRow.ets:83-85`（名称颜色）与 `:124`（内边距）

- [ ] **Step 1: 加常量**

`Theme.ets` 末尾（`TOUCH_REGION` 之前）加：

```ts
// 今日页台账行：未记录的行与已记录（收紧）的行上下内边距，以及记完后收紧的过渡时长
export const ROW_PAD_TOP: number = 14;
export const ROW_PAD_BOTTOM: number = 12;
export const ROW_PAD_TOP_DONE: number = 8;
export const ROW_PAD_BOTTOM_DONE: number = 8;
export const ROW_SETTLE_MS: number = 280;
```

- [ ] **Step 2: 改 TaskRow**

`TaskRow.ets` 的 import 把 `FS_VALUE, RADIUS_PILL, TOUCH_REGION` 一行改为同时引入 `ROW_PAD_BOTTOM, ROW_PAD_BOTTOM_DONE, ROW_PAD_TOP, ROW_PAD_TOP_DONE`。

名称那一行（`Text(this.row.name)` 链上）把 `.fontColor($r('app.color.text'))` 改为：

```ts
              .fontColor(this.row.recorded ? $r('app.color.muted') : $r('app.color.text'))
```

行主体 Column 的 `.padding({ top: 14, bottom: 12 })` 改为：

```ts
      .padding({
        top: this.row.recorded ? ROW_PAD_TOP_DONE : ROW_PAD_TOP,
        bottom: this.row.recorded ? ROW_PAD_BOTTOM_DONE : ROW_PAD_BOTTOM,
      })
```

数值、金色“已达标”仍用原颜色，不随名称变灰。

- [ ] **Step 3: 编译**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/hvigor.ps1`
Expected: 编译通过

- [ ] **Step 4: 提交**

```bash
git add entry/src/main/ets/pages/Theme.ets entry/src/main/ets/pages/today/TaskRow.ets
git commit -m "今日行记完后名称变灰、上下内边距收紧"
```

---

### Task 3: 保存后的平滑过渡

**Files:**
- Modify: `entry/src/main/ets/pages/today/TodayPage.ets:75-94`（`reload`）、`:16`（import）

- [ ] **Step 1: 引入常量**

`TodayPage.ets` 的 `Theme` import 加入 `ROW_SETTLE_MS`。

- [ ] **Step 2: 包 animateTo**

`reload()` 里把
```ts
      this.rows = view.tasks.map((task: DayTask): TaskRowModel => taskRow(task));
```
改为：
```ts
      const rows = view.tasks.map((task: DayTask): TaskRowModel => taskRow(task));
      // 刚保存的那一行（animateTaskId 非空，且未开启“减弱动态效果”）：行高变化与下方各行的位移一起平滑过渡。
      if (this.animateTaskId !== '') {
        this.getUIContext().animateTo({ duration: ROW_SETTLE_MS, curve: Curve.EaseInOut }, (): void => {
          this.rows = rows;
        });
      } else {
        this.rows = rows;
      }
```

- [ ] **Step 3: 编译**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/hvigor.ps1`
Expected: 编译通过

- [ ] **Step 4: 提交**

```bash
git add entry/src/main/ets/pages/today/TodayPage.ets
git commit -m "今日页保存后行高变化用 animateTo 平滑过渡"
```

---

### Task 4: 设备测试与实验包

**Files:**
- Modify: `entry/src/ohosTest/ets/test/TodayUi.test.ets:15-38`

- [ ] **Step 1: 写测试**

在 `TodayUi.test.ets` 的 `describe` 之前加辅助函数：

```ts
async function rowHeight(driver: Driver, id: string): Promise<number> {
  const rect = await (await byId(driver, id)).getBounds();
  return rect.bottom - rect.top;
}
```

在 `quantityTaskIsCreatedRecordedChangedAndCleared` 里，`await tapText(driver, '按目标记录 500 声');` 之前加 `const before: number = await rowHeight(driver, 'today-row-0');`，之后（`expect(await shows(driver, '500 声 · 已达标'))` 之后）加：

```ts
      await driver.delayMs(600); // 等收紧的过渡结束
      expect(await rowHeight(driver, 'today-row-0') < before).assertTrue();
```

清空删除后（最后的 `shows(... '按目标记录 500 声')` 之后）加：

```ts
      await driver.delayMs(600);
      expect(await rowHeight(driver, 'today-row-0')).assertEqual(before);
```

- [ ] **Step 2: 完整检查**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`
Expected: 全部通过（含编译）

- [ ] **Step 3: 设备测试（先请用户授权安装到手机）**

签名两个目标、设备测试命令见 README；只跑 `TodayUi` 套件的用例数与通过数须等于预期，按汇总行判定。

- [ ] **Step 4: 出实验包请用户亲手试**

在手机上点一次“按目标记录”，看三件事：行收紧是否顺滑、是否有下方行跳动、名称变灰后是否仍好认。试的是测试库，不动正式数据。若手感不对：时长（`ROW_SETTLE_MS`）与曲线可调；若 `animateTo` 没有带动内容撑开的高度变化，退回到在 `TaskRow` 外层容器上加显式 `.animation()`。把结论记在提交说明里。

- [ ] **Step 5: 提交**

```bash
git add entry/src/ohosTest/ets/test/TodayUi.test.ets
git commit -m "设备测试：记完后今日行变矮、清空后恢复"
```

---

### Task 5: 文档与设计稿

**Files:**
- Modify: `docs/product.md:186`
- Modify: `docs/design/README.md`（“台账行”一条）
- Modify: `docs/design/design.css`

- [ ] **Step 1: 产品规划**

`docs/product.md` 第 186 行，“已记录的行不放按钮，行尾一个灰色箭头，点整行打开记录面板修改”之后接：“已记录的行名称变灰、上下留白收紧，位置不动；记完时这一变化用约 0.3 秒平滑过渡，系统开启‘减弱动态效果’时直接变。”

同时改第 163 行“整套界面只有一处动效：保存成功时记数圈依次填实……”：这条会因本计划不再成立，改为“只有保存成功后的两处动效：记数圈依次填实（约0.3秒）并轻微震动；已记录的行同时收紧（约0.3秒）；系统开启‘减少动效’时直接显示结果。”

- [ ] **Step 2: 设计规范**

`docs/design/README.md` 的“台账行”一条末尾加：“已记录的行：名称用 `muted`、上下留白收紧（尺寸见 `Theme.ets` 的 `ROW_PAD_*`），位置不动。”

- [ ] **Step 3: 设计稿**

`docs/design/design.css` 在 `.row .note` 规则之后加（设计稿里已记录的行都有 `.go` 箭头，直接按它识别，不改各页 HTML）：

```css
.row:has(.bot .go) { padding: 8px 0; }
.row:has(.bot .go) .name { color: var(--muted); }
```

- [ ] **Step 4: 文档检查**

Run: `node --test tests/docs-maintenance.test.mjs tests/design-colors.test.mjs`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add docs/product.md docs/design/README.md docs/design/design.css
git commit -m "文档：已记录的日课行名称变灰、收紧留白"
```

---

## 自查

- 覆盖：位置不动（无排序代码，Task 1～3 都不触碰顺序）、名称变灰/收紧（Task 2）、平滑过渡与减弱动效（Task 3，沿用 `animateTaskId`）、删除记录后恢复（Task 4 测试覆盖）、文档（Task 5）。
- 不含：主按钮淡出；实验包手感不满意时的调参，属 Task 4 Step 4。
- 一致性：字段名 `recorded`、常量 `ROW_PAD_*`/`ROW_SETTLE_MS` 在各任务中一致。
