# 历史页“补记”改为空心胶囊 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 历史页未记录的行，行尾“补记”从灰色小字改为绿色细边的空心胶囊，一眼看出可点；“＋ 补记自由选品”改为与各行左右对齐的通栏空心胶囊。

**Architecture:** “这一行是补记”由 `historyRow()` 现算的布尔字段 `backfill` 表达（真源 `task.actual === null`），页面据此画胶囊，不再靠比较文字或灰色语气判断。整行仍是唯一的点击区与读屏焦点，胶囊只是入口标记，不单独可点、不单独朗读。

**Tech Stack:** `node:test`、ArkUI、`@ohos/hypium`。

---

**用户已确认（2026-11-08）：** 选方案 A（空心胶囊）。不用实心（实心绿是今日页“记当天”的主操作，历史页补漏不应同样醒目，一列实心会成一堵墙）；不用“改色加箭头”（与产品规划“历史行不画箭头”冲突，且仍无按钮形状）。已记录的行不变，只显示数值。

**真机现状（2026-11-08 截图）：** “补记”与今日页“未记录”同色同字重，像状态标签；“＋ 补记自由选品”比小标题和各行多缩进约 45 像素，原因是 `Button` 自带的左右内边距（`HistoryPage.ets:195`）。

**执行约定：** 同 D1。设备测试安装到手机须用户授权。

## 文件结构

| 文件 | 职责 |
|---|---|
| `entry/src/main/ets/presentation/HistoryView.ts`（改，第 34～42、201～215 行） | `HistoryRowModel.backfill` |
| `tests/presentation-history.test.mjs`（改，第 120～127 行附近） | 守护 `backfill` |
| `entry/src/main/ets/pages/history/HistoryRow.ets`（改，第 27～28 行） | 补记行画胶囊 |
| `entry/src/main/ets/pages/history/HistoryPage.ets`（改，第 195～197 行） | “＋ 补记自由选品”通栏胶囊、对齐 |
| `docs/product.md`、`docs/design/README.md`、`docs/design/design.css`、`history.html`、`history-month.html`（改） | 同步 |

---

### Task 1: 模型字段

- [ ] **Step 1: 改测试（先失败）**

`tests/presentation-history.test.mjs` 中 `unrecorded history rows show muted back-filling text...` 用例的期望对象加 `backfill: true`（放在 `note` 之后）；并新增：

```js
test('only a row without a record is a back-fill row', () => {
  assert.equal(historyRow(task()).backfill, true);
  assert.equal(historyRow(task({ mode: 'DIRECT', actual: 1800, status: 'RECORDED' })).backfill, false);
  assert.equal(historyRow(task({ mode: 'DIRECT', actual: 3000, status: 'REACHED' })).backfill, false);
});
```

（若该文件里其他用例对整行做 `deepEqual`，同样补上 `backfill`。）

- [ ] **Step 2: 运行确认失败**

Run: `node --test tests/presentation-history.test.mjs`
Expected: FAIL（`backfill` 为 undefined）

- [ ] **Step 3: 实现**

`HistoryView.ts` 的 `HistoryRowModel` 在 `note` 之后加：
```ts
  backfill: boolean;          // 当天没有记录：行尾画“补记”胶囊；整行仍是唯一点击区
```
`historyRow()` 的 `model` 对象加 `backfill: task.actual === null,`。`valueText` 仍为“补记”，读屏整句不变。

- [ ] **Step 4: 运行确认通过**

Run: `node --test tests/presentation-history.test.mjs`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add entry/src/main/ets/presentation/HistoryView.ts tests/presentation-history.test.mjs
git commit -m "历史行模型增加 backfill：没有记录的行"
```

---

### Task 2: 胶囊与对齐

- [ ] **Step 1: HistoryRow**

`HistoryRow.ets` 的 import 加入 `RADIUS_PILL, FS_BODY`；把数值那一个 `Text(this.row.valueText)...flexShrink(1)` 改为：

```ts
        if (this.row.backfill) {
          // 只是入口标记：不单独可点、不单独朗读，点击与读屏都在整行上。
          Text(this.row.valueText)
            .fontSize(FS_BODY).fontColor($r('app.color.ink'))
            .height(30).padding({ left: 14, right: 14 })
            .border({ width: 1, color: $r('app.color.ink'), radius: RADIUS_PILL })
        } else {
          Text(this.row.valueText).fontSize(FS_VALUE).fontColor(this.valueColor())
            .fontWeight(this.row.valueTone === 'MUTED' ? FontWeight.Normal : FontWeight.Medium).flexShrink(1)
        }
```
行的 `alignItems(VerticalAlign.Bottom)` 改为 `VerticalAlign.Center`（胶囊与楷体名称居中对齐）。

- [ ] **Step 2: “＋ 补记自由选品”**

`HistoryPage.ets:195-197` 改为：

```ts
          Button('＋ 补记自由选品').id('history-free-add').type(ButtonType.Capsule)
            .width('100%').height(MIN_TOUCH).fontSize(FS_BODY).fontColor($r('app.color.ink'))
            .backgroundColor(Color.Transparent)
            .border({ width: 1, color: $r('app.color.ink'), radius: RADIUS_PILL })
            .enabled(!this.busy).onClick((): void => this.openFree(null))
```
（import 补 `RADIUS_PILL`。）通栏后左右边缘与上面各行对齐，原来的缩进随之消失。

- [ ] **Step 3: 完整检查**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`
Expected: 全部通过（含编译）

- [ ] **Step 4: 设备测试与真机看一眼（先请用户授权安装）**

只跑 `HistoryUi` 与 `EditUi`（两处按行文字含“补记”查找，文字未变应仍通过）。真机截图核对：胶囊与名称垂直居中、深浅两套颜色下胶囊边线清楚、“＋ 补记自由选品”与各行左右对齐、大字号（2 倍）下胶囊不被挤出行外。

- [ ] **Step 5: 提交**

```bash
git add entry/src/main/ets/pages/history/HistoryRow.ets entry/src/main/ets/pages/history/HistoryPage.ets
git commit -m "历史页补记改为空心胶囊，补记自由选品通栏对齐"
```

---

### Task 3: 文档与设计稿

- [ ] **Step 1: 产品规划**：`docs/product.md` 历史页一节“未记录时右侧显示灰色文字‘补记’”改为“未记录时右侧为墨绿细边的‘补记’胶囊（只作入口标记，点整行打开）”；“补记自由选品”写明为通栏空心胶囊。
- [ ] **Step 2: 设计规范**：`docs/design/README.md` 组件一节加一条“**空心胶囊**：墨绿细边、墨绿字，用于次要入口（历史页‘补记’、‘＋ 补记自由选品’）；实心胶囊只给今日页的主按钮”。
- [ ] **Step 3: 设计稿**：`design.css` 在 `.btn.text` 之后加
```css
.btn.line { border-color: var(--ink); color: var(--ink); height: 30px; }
.btn.line.full { width: 100%; height: 48px; justify-content: center; }
```
`history.html`、`history-month.html` 里 `<span class="val none">补记</span>` 改为 `<span class="btn line">补记</span>`；`history.html` 的 `<span class="btn text">＋ 补记自由选品</span>` 改为 `<span class="btn line full">＋ 补记自由选品</span>`。浏览器打开核对。
- [ ] **Step 4: 检查**：`node --test tests/docs-maintenance.test.mjs tests/design-colors.test.mjs` → PASS
- [ ] **Step 5: 提交**

```bash
git add docs/product.md docs/design
git commit -m "文档与设计稿：历史页补记为空心胶囊"
```

---

## 自查

- 覆盖：模型（Task 1）、胶囊与对齐（Task 2）、真机深浅色与大字号（Task 2 Step 4）、文档（Task 3）。
- 不含：已记录行的改动；整行按下反馈（属“其余精修候选”）。
- 与 D4 都改 `HistoryPage.ets`，位置不同（页头 / 自由选品小节），按位置合并。

## 追加（2026-11-08 用户要求统一）

- [ ] **“新建经典”**：`entry/src/main/ets/pages/today/FreeSheet.ets` 约第 198 行 `Button('新建经典')` 改为 `Button('＋ 新建经典')`，样式与 Task 2 Step 2 的“＋ 补记自由选品”完全相同（通栏、高 `MIN_TOUCH`、墨绿细边胶囊、透明底），id `free-create-scripture` 不变。两处样式相同，可提成 `pages/form/FormParts.ets` 里的一个共用按钮，避免各写一份。真机核对与上方说明文字左右对齐。
