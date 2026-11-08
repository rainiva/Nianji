# 分段切换改为白色滑块 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 新建日课页的“普通日课 | 顺序通读 | 固定品”与记录面板的“分项填写 | 直接填总量”，选中项从实心墨绿改为浅底轨道上的白色滑块，整页只留“保存”一个实心墨绿按钮。

**Architecture:** 两处分段切换样式相同，抽成一个共用的 Builder 或小组件（放 `pages/form/FormParts.ets`，与其他表单零件同处），两个页面只传选项与当前值，不各写一份样式。新增两种颜色：轨道 `seg_track`、滑块 `seg_thumb`，各有浅色、深色值；色值只在 `docs/design/design.css` 定义，`color.json` 是副本，由 `tests/design-colors.test.mjs` 核对。

**Tech Stack:** ArkUI、`node:test`、`@ohos/hypium`。

---

**用户已确认（2026-11-08）：** 选方案 A（白色滑块），真机实验包看过。理由：实心墨绿的选中分段与底部“保存”同样醒目，一页出现两个“主按钮”。已知代价：与单位胶囊（浅绿底、墨绿边）的选中样式不同，用户接受。

**真机实验包的样式（浅色，已在 MIA-AL00 上看过）：** 轨道 `rule`（`#E2DCCD`），无描边；选中项 `surface`（`#FBF8F1`）、墨绿文字、中等字重、阴影 `{ radius: 6, color: '#29000000', offsetY: 1 }`；未选中项透明底、`muted` 文字。深色若直接沿用 `rule`/`surface`，滑块（`#1C2220`）会比轨道（`#2C3431`）更暗，所以单独定色。

**色值：**

| 名称 | 浅色 | 深色 | 对比（计算） |
|---|---|---|---|
| `seg_track` | `#E2DCCD` | `#1C2220` | 未选中 `muted` 文字：浅 3.9:1、深 6.3:1 |
| `seg_thumb` | `#FBF8F1` | `#34403B` | 选中 `ink` 文字：浅 5.1:1、深 4.6:1；深色滑块对轨道 1.5:1 |

**执行约定：** 同 D1。安装到手机须用户授权；深色在真机上看过再定（若要调，只改 `design.css` 与两份 `color.json` 的这两项）。

## 文件结构

| 文件 | 职责 |
|---|---|
| `entry/src/main/resources/base|dark/element/color.json`、`docs/design/design.css`（改） | 两种新颜色 |
| `entry/src/main/ets/pages/form/FormParts.ets`（改） | 共用分段切换 |
| `entry/src/main/ets/pages/task/TaskCreatePage.ets`（改，第 183～209 行） | 改用共用分段 |
| `entry/src/main/ets/pages/today/RecordSheet.ets`（改，第 160～174、321～331 行） | 改用共用分段 |
| `docs/design/README.md`、设计稿 `task-new*.html`、`sheet-subtask.html`（改） | 同步 |

---

### Task 1: 颜色

- [ ] **Step 1**：两份 `color.json` 在 `control` 之后加 `seg_track`、`seg_thumb`（值见上表）。
- [ ] **Step 2**：`node --test tests/design-colors.test.mjs` → FAIL（设计稿缺这两项）。
- [ ] **Step 3**：`design.css` 的 `:root` 与 `:root[data-theme="dark"]` 各加 `--seg-track`、`--seg-thumb`（注释：分段切换的轨道与选中滑块）。
- [ ] **Step 4**：同一命令 → PASS。

### Task 2: 共用分段切换

- [ ] **Step 1**：在 `FormParts.ets` 新增 `@ComponentV2 export struct SegmentSwitch`：`@Param options: SegmentOption[]`（`{ label: string; value: string; id: string }`）、`@Param selected: string`、`@Param enabled: boolean = true`、`@Event onSelect: (value: string) => void`。轨道：`Row` 宽 100%、`padding(3)`、`borderRadius(RADIUS_PILL)`、`backgroundColor($r('app.color.seg_track'))`、无描边。**滑块要滑过去，不是瞬间换格**（用户 2026-11-08 要求：现在切换很生硬）：轨道内用 `Stack`，底层是一个独立的滑块（宽为轨道内宽的 1/n、高 42、`borderRadius(RADIUS_PILL)`、`backgroundColor(seg_thumb)`、`shadow({ radius: 6, color: '#29000000', offsetY: 1 })`），按选中序号设 `translate({ x: index * 每格宽 })`，并加 `.animation({ duration: motionReduced() ? 0 : 220, curve: Curve.FastOutSlowIn })`（`motionReduced` 来自 `infrastructure/Feedback`，每格宽由 `onAreaChange` 量出轨道宽后算得）；上层是一排文字项 `Text(label).id(id).layoutWeight(1).height(42).textAlign(Center).fontSize(FS_BODY)`，选中 `fontWeight(Medium)`、`fontColor(ink)`，未选中 `fontWeight(Normal)`、`fontColor(muted)`，文字颜色同样加 `.animation({ duration: 同上 })` 随滑块渐变；文字项透明底、负责点击与读屏（选中时“${label}，已选中”）。第一次显示时滑块直接在选中位置，不从第一格滑过来（量出宽度前不加动画）。
- [ ] **Step 2**：`TaskCreatePage.ets` 删去 `kindItem` 与外层 `Row`，改为 `SegmentSwitch({ options: [...三项，id 沿用 task-kind-count / task-kind-sequence / task-kind-fixed], selected: this.kind, enabled: !this.busy, onSelect: ... })`，`onSelect` 内容与原 `onClick` 相同（设 kind、清 errors 与 failure），保留 `margin({ bottom: 20 })`。
- [ ] **Step 3**：`RecordSheet.ets` 删去 `modeItem` 与外层 `Row`，改为 `SegmentSwitch`（id 沿用 record-mode-subtask / record-mode-direct），`onSelect` 调 `this.requestMode(mode)`，`enabled` 沿用 `!this.busy && !this.confirmDelete`。
- [ ] **Step 4**：`powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1` → 全部通过（含编译）。
- [ ] **Step 5**：提交 `git commit -m "分段切换改为白色滑块：新建日课与记录面板共用"`。

### Task 3: 设备与文档

- [ ] **Step 1（先请用户授权安装）**：设备测试只跑用到这两个分段的套件（`TodayUi`、`EditUi` 中新建日课与子任务面板路径；按 id 查找，应不受影响）。真机浅色、深色各截新建日课页与子任务记录面板，请用户看深色滑块是否够明显。
- [ ] **Step 2**：`docs/design/README.md` 颜色表加 `seg_track`、`seg_thumb` 两行；组件一节加“**分段切换**：浅底轨道上的白色滑块，墨绿字，切换时滑块约 0.2 秒滑到新位置；实心墨绿只给主按钮”。`docs/product.md` 视觉方向一节“整套界面只有一处动效”那句（D1 已改为两处）再加上“分段切换的滑块滑动”，减弱动效时直接切换。真机核对滑动手感（Task 3 Step 1 一并看）。设计稿 `task-new.html`、`task-new-sequence.html`、`task-new-fixed.html`、`sheet-subtask.html` 的 `.seg` 改用新样式（`design.css` 的 `.seg` 规则改为 `background: var(--seg-track); border: 0;`，选中项 `background: var(--seg-thumb); color: var(--ink); box-shadow: 0 1px 3px rgba(0,0,0,.16);`）。
- [ ] **Step 3**：`node --test tests/docs-maintenance.test.mjs tests/design-colors.test.mjs` → PASS；提交 `git commit -m "设计规范与设计稿：分段切换白色滑块"`。

## 自查

- 覆盖：两处分段（Task 2）、深浅两套色值（Task 1、Task 3 真机）、设计规范（Task 3）。
- 单一真源：样式只在 `SegmentSwitch` 一处；颜色只在 `design.css` 一处定义。
- 不含：单位胶囊的选中样式（保持浅绿底、墨绿边）。

## 追加（用户 2026-11-08 确认）：编辑日课页“从明天起 / 从今天起”

- [ ] `entry/src/main/ets/pages/task/TaskEditPage.ets` `footer()` 里两颗按钮（`task-goal-start-tomorrow`、`task-goal-start-today`，选中为实心墨绿，紧挨“保存”）改用 `SegmentSwitch`，选项文字改为对称的“从明天起 / 从今天起”，id、`goalStart` 取值与“以前的日子不变”说明不变。设备测试若按旧文字“新目标从明天起”查找，改按 id。产品规划“新建与编辑日课”一节若引用按钮文字，同步。
- [ ] 完整检查（看清两次编译均 BUILD SUCCESSFUL）后提交 `git commit -m "编辑日课页目标起始日改用白色滑块分段"`。
