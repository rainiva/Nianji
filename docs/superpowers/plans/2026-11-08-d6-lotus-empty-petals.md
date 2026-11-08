# 莲花未填花瓣改浅 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 统计页 108 瓣莲花里未填的花瓣轮廓改浅，让已填的墨绿（或金色）花瓣成为视觉重点。

**Architecture:** 新增一个只给莲花空瓣用的颜色 `lotus_empty`（浅色、深色各一值），`LotusChart` 的空瓣描边改用它。不改 `control`：它还用于输入框、未选中胶囊、开关等控件边框，需要保持约 3:1 的对比。色值按设计规范只在 `docs/design/design.css` 定义，`color.json` 是副本，由 `tests/design-colors.test.mjs` 核对一致。

**Tech Stack:** ArkUI `Shape`/`Path`、`node:test`。

---

**用户已确认（2026-11-08）：** 用“浅两档”：浅色 `#C9C0AC`（对纸色约 1.6:1）、深色 `#3F4844`（对夜墨约 1.9:1）；实线，先不用虚线。能这么淡的理由：进度始终有“已填 N/108 瓣”文字，读屏也读这段文字，空瓣只是底纹。

**不含：** 虚线（已讨论：中心小花瓣上虚线会碎成点，先不做）；长期目标不超过 30 时的一排圈（`GoalCircles.ets`）与今日页小莲花空态（`LotusMark.ets`）仍用 `control`，如需一并改浅另议。

**执行约定：** 同 D1。安装到手机须用户授权；最终色值在真机上看过再定，若要微调只改 `design.css` 与两份 `color.json` 的这一项。

---

### Task 1: 颜色与莲花

**Files:**
- Modify: `entry/src/main/resources/base/element/color.json`、`entry/src/main/resources/dark/element/color.json`
- Modify: `docs/design/design.css:8-41`（`:root`）、`:42-67`（`:root[data-theme="dark"]`）
- Modify: `entry/src/main/ets/pages/stats/LotusChart.ets:23`
- Test: `tests/design-colors.test.mjs`（已有，核对两边一致）

- [ ] **Step 1: 先加应用资源（让核对测试失败）**

`base/element/color.json` 在 `control` 一项之后加 `{ "name": "lotus_empty", "value": "#C9C0AC" },`；`dark/element/color.json` 同位置加 `{ "name": "lotus_empty", "value": "#3F4844" },`。

- [ ] **Step 2: 运行确认失败**

Run: `node --test tests/design-colors.test.mjs`
Expected: FAIL（设计稿缺 `lotus-empty`）

- [ ] **Step 3: 设计稿定义**

`design.css` 的 `:root` 块在 `--control` 一行之后加：
```css
  --lotus-empty: #C9C0AC;  /* 莲花未填花瓣：只作底纹，进度以文字为准 */
```
`:root[data-theme="dark"]` 块在 `--control` 一行之后加：
```css
  --lotus-empty: #3F4844;
```
`stats.html`、`stats-more.html` 第 19 行 `.lotus path { ... stroke: var(--control); ... }` 改为 `stroke: var(--lotus-empty)`（`stats-empty.html` 的空态小莲花不改）。

- [ ] **Step 4: 运行确认通过**

Run: `node --test tests/design-colors.test.mjs`
Expected: PASS

- [ ] **Step 5: 莲花改用新颜色**

`LotusChart.ets:23` 的 `.stroke($r('app.color.control'))` 改为 `.stroke($r('app.color.lotus_empty'))`。

- [ ] **Step 6: 完整检查**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`
Expected: 全部通过（含编译）

- [ ] **Step 7: 提交**

```bash
git add entry/src/main/resources docs/design/design.css docs/design/stats.html docs/design/stats-more.html entry/src/main/ets/pages/stats/LotusChart.ets
git commit -m "莲花未填花瓣改用独立的浅色 lotus_empty"
```

---

### Task 2: 真机确认与设计规范

- [ ] **Step 1: 装到手机看（先请用户授权安装）**：统计页莲花浅色、深色各截一张，请用户确认空瓣是否够淡、是否仍看得出花形。要微调就只改这一项的两个色值，重跑 Task 1 Step 4、6。
- [ ] **Step 2: 设计规范**：`docs/design/README.md` 颜色表在 `control` 之后加一行：“`lotus_empty` | 莲花未填花瓣的轮廓，只作底纹（进度以‘已填 N/108 瓣’文字为准）”；“莲花与目标圈”一条写明未填花瓣用 `lotus_empty`。
- [ ] **Step 3: 检查与提交**

Run: `node --test tests/docs-maintenance.test.mjs`
```bash
git add docs/design/README.md
git commit -m "设计规范：莲花未填花瓣颜色"
```

---

## 自查

- 覆盖：两套色值（Task 1）、设计稿与资源一致（已有测试守护）、莲花使用（Task 1 Step 5）、真机确认（Task 2）。
- 统计页改版（D7）会把莲花放进紧凑行与详情页，两处都复用 `LotusChart`，本计划的颜色随之生效，先后不冲突。
