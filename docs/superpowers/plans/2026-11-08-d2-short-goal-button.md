# 今日页“按目标记录”按钮缩短 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 有每日目标的日课，行上主按钮文字从“按目标记录 30,000 声”缩短为“记 30,000 声”，数字大时不再是一条长横幅，也不再挤占左侧说明小字。

**Architecture:** 按钮文字只在 `taskRow()` 一处生成（`primaryLabel`），页面原样显示；本计划只改这一处和引用它的测试、设计稿、文档。不改按钮样式、不改点击行为（点击仍直接写入目标量）。

**Tech Stack:** `node:test`（电脑端）、`@ohos/hypium` + `@kit.TestKit`（设备端）。

---

**用户已确认（2026-11-08）：** 选方案 A：去掉“按目标”，保留动词和数字。理由：该按钮一点就直接写入，没有确认，按钮上的数字是写入前唯一的核对机会，所以不收走；“按目标”的含义由整行的圈数和“每圈 N 声”说明承担。

**不做：** 不给按钮加宽度上限与省略号——省略会遮住数字，与保留数字的理由相悖；A 的最长文字（单日上限的数字）仍明显短于现状。无目标的“记录”、顺序通读的“记录品数”不变。

**执行约定：** 同 D1（代码由 Codex 编写，主会话审查、编译、在真机测试库上核对；修完直接跑，通过就提交）。设备测试安装到手机须用户授权。

## 文件结构

| 文件 | 职责 |
|---|---|
| `entry/src/main/ets/presentation/TodayView.ts`（改，第 262 行） | 唯一生成按钮文字的地方 |
| `tests/presentation-today.test.mjs`（改，第 71、138、157 行） | 守护新文字 |
| `entry/src/ohosTest/ets/test/TodayUi.test.ets`（改，第 26、37、117 行）、`EditUi.test.ets`（改，第 185、190 行） | 设备测试里按文字找按钮 |
| `docs/product.md`（改，第 186 行）、`docs/design/*.html`（改） | 规则与设计稿同步 |

---

### Task 1: 按钮文字

**Files:**
- Modify: `entry/src/main/ets/presentation/TodayView.ts:262`
- Test: `tests/presentation-today.test.mjs:71,138,157`

- [ ] **Step 1: 改测试期望（先让测试失败）**

`tests/presentation-today.test.mjs` 三处期望改为：
- 第 71 行：`'按目标记录 3,000 声'` → `'记 3,000 声'`
- 第 138 行：`['每圈 7 遍', '按目标记录 49 遍']` → `['每圈 7 遍', '记 49 遍']`
- 第 157 行：`['每圈 3,000 声', '按目标记录 30,000 声']` → `['每圈 3,000 声', '记 30,000 声']`

- [ ] **Step 2: 运行确认失败**

Run: `node --test tests/presentation-today.test.mjs`
Expected: FAIL（三处实际值仍是“按目标记录 …”）

- [ ] **Step 3: 最小实现**

`TodayView.ts:262` 的
```ts
`按目标记录 ${amount(target, task.unit)}`
```
改为
```ts
`记 ${amount(target, task.unit)}`
```
同一行的 `'记录'`、`` `记录${task.unit}数` `` 不动。

- [ ] **Step 4: 运行确认通过**

Run: `node --test tests/presentation-today.test.mjs`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add entry/src/main/ets/presentation/TodayView.ts tests/presentation-today.test.mjs
git commit -m "今日行主按钮缩短：“按目标记录 N 声”改为“记 N 声”"
```

---

### Task 2: 设备测试、文档与设计稿

**Files:**
- Modify: `entry/src/ohosTest/ets/test/TodayUi.test.ets:26,37,117`
- Modify: `entry/src/ohosTest/ets/test/EditUi.test.ets:185,190`
- Modify: `docs/product.md:186`
- Modify: `docs/design/today.html`、`today-large.html`、`today-longpress.html`、`today-menu.html`

- [ ] **Step 1: 设备测试里的文字**

- `TodayUi.test.ets` 第 26、37 行：`'按目标记录 500 声'` → `'记 500 声'`；第 117 行：`'按目标记录 1 遍'` → `'记 1 遍'`。
- `EditUi.test.ets` 第 185、190 行两处：`'按目标记录 500 声'` → `'记 500 声'`。

（若 D1 已合入，其 `TodayUi.test.ets` 新增的断言不含这段文字，不冲突。）

- [ ] **Step 2: 产品规划**

`docs/product.md` 第 186 行：“有目标时为‘按目标记录 500 声’（墨绿实底）”改为“有目标时为‘记 500 声’（墨绿实底，一点就按目标量写入；数字留在按钮上，是写入前的唯一核对）”。第 63、72 行的“按目标记录”是动作名，不是按钮文字，不改。

- [ ] **Step 3: 设计稿**

Run:
```bash
sed -i 's/按目标记录 /记 /g' docs/design/today.html docs/design/today-large.html docs/design/today-longpress.html docs/design/today-menu.html
```
然后 `grep -n "按目标记录" docs/design/*.html` 应无输出；用 `git diff --stat docs/design` 确认只有这四个文件、每个文件改动很小。

- [ ] **Step 4: 文档检查与完整检查**

Run: `node --test tests/docs-maintenance.test.mjs`
Expected: PASS

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`
Expected: 全部通过（含编译）

- [ ] **Step 5: 设备测试（先请用户授权安装）**

只跑 `TodayUi` 与 `EditUi` 两个套件；按汇总行判定，用例数、通过数都等于预期。

- [ ] **Step 6: 提交**

```bash
git add entry/src/ohosTest/ets/test/TodayUi.test.ets entry/src/ohosTest/ets/test/EditUi.test.ets docs/product.md docs/design
git commit -m "设备测试、产品规划与设计稿同步：主按钮改为“记 N 声”"
```

---

## 自查

- 覆盖：文字生成（Task 1）、引用它的 3 处电脑端测试与 5 处设备端文字（Task 1、2）、产品规划与 4 张设计稿（Task 2）。
- 不含：按钮宽度上限（理由见上）；整行读屏整句不变（`accessibilityText` 不引用按钮文字），但按钮自己的读屏会从“按目标记录 3,000 声”变成“记 3,000 声”——待用户确认是否给按钮单独加完整读屏文字（`TaskRow.ets:144` 的 Button 加 `.accessibilityText`，需在 `TaskRowModel` 增一个字段，故没写进本计划）。
- 与 D1 互不依赖，先后顺序不限；两者都改 `TodayUi.test.ets`，后做的一个按文字位置合并即可。
