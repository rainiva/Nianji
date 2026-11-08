# 更多控件跟随握持手 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 记录面板的快捷胶囊、自由选品每品的“－ 1 ＋”放到握持手一侧；各处确认行改为“取消”在拇指侧、“删除 / 确认 / 切换”在远侧（与影响预览同一规则）。

**Architecture:** 握持侧只由 `infrastructure/GripSideAdapter` 给出（`side: 'LEFT' | 'RIGHT'`，面板打开、输入框有焦点、滚动时已冻结，不会在操作中途换边）；页面只读它决定左右，不各自判断。确认行的两个按钮抽成一个共用组件 `ConfirmActions`（放 `pages/form/FormParts.ets`），各处只传文字、是否危险与两个回调；影响预览现有的按钮排列（`SequenceSheet.ets` 与 `TaskEditPage.ets` 里按 `side` 换 `Row/RowReverse` 的写法）是参照。

**Tech Stack:** ArkUI、`@ohos/hypium`。

---

**用户已确认（2026-11-08）：** 按排查结果扩大跟随握持手的范围：记录面板“按目标 N”与“全部按目标”、自由选品每品的“－ 1 ＋”、各面板与整页的确认行。不改：页头“＋”、齿轮、返回箭头、历史页箭头（产品规划已定不随握姿）；设置页开关（系统惯例靠右）；日课管理页“取消归档”、经典页“删除”“粘贴品名”（很少用）；通栏按钮（左右都够得到；历史页“＋ 补记自由选品”与“＋ 新建经典”由 D5 改为通栏）。

**确认行的规则：** 右手握持时“取消”在最右（拇指下）、危险或确认的按钮在它左侧（远侧）；左手相反。理由：“删除”放在拇指正下方最容易误点，影响预览早已是“返回修改在拇指侧、确认在远侧”。

**验证边界：** 设备测试无法模拟握持（已在工作清单“需要用户亲手核对”一项里），换边规则由电脑端 `presentation-grip-side` 守护；本计划只改摆放，自动化只能证明编译与原有用例仍通过（按 id 查找不受左右影响），左右是否正确由用户打开智感握姿、左右手各握数秒亲手核对。

**执行约定：** 同 D1。装机须用户授权。

---

### Task 1: 共用确认按钮

- [ ] **Step 1**：`FormParts.ets` 新增 `@ComponentV2 export struct ConfirmActions`：`@Param cancelLabel: string = '取消'`、`@Param confirmLabel: string`、`@Param confirmId: string = ''`、`@Param cancelId: string = ''`、`@Param danger: boolean = false`、`@Param enabled: boolean = true`、`@Local grip: GripSideAdapter = gripSideAdapter`、`@Event onCancel`、`@Event onConfirm`。布局：`Flex({ direction: this.grip.side === 'LEFT' ? FlexDirection.RowReverse : FlexDirection.Row, alignItems: ItemAlign.Center, space: { main: LengthMetrics.vp(10) } })`，先放确认按钮、后放取消按钮，于是右手时取消在右（拇指侧）、确认在左；左手时反过来。按钮样式沿用各处现有写法：确认为胶囊描边（`danger` 时 `danger` 色字与边，否则 `control` 边、正文色字），取消为透明底墨绿字；高 `BUTTON_HEIGHT`、`responseRegion(TOUCH_REGION)`。id 为空字符串时不设 id。
- [ ] **Step 2**：替换这些确认行的按钮部分（说明文字与外层提示条保持原样，按钮行改为 `ConfirmActions`，原有 id、启用条件、回调不变）：
  - `pages/today/RecordSheet.ets`：切换提示（取消 / 切换，id `record-mode-confirm`）、删除确认（取消 / 删除，id `record-delete-confirm`，`danger`）。
  - `pages/today/SequenceSheet.ets`：删除确认（`record-delete-cancel` / `record-delete-confirm`，`danger`）。
  - `pages/today/FreeSheet.ets`：删除确认（同上 id，`danger`）。
  - `pages/scripture/ScriptureEditPage.ets`：删除经典的确认（取消 / 确认，id `scripture-delete-confirm`，`danger`）。
  - `pages/task/TaskEditPage.ets`：`confirmLine` 下的取消 / 确认（id `task-edit-confirm`；删除时 `danger`，其余不危险）。
  - `pages/settings/SettingsPage.ets`：导出前提示的“继续导出 / 取消”（`settings-export-continue`，不危险）。
  若某处说明文字与按钮在同一行，改为说明一行、按钮一行，避免按钮被挤。
- [ ] **Step 3**：`scripts/check.ps1` 全部通过；提交 `git commit -m "确认行共用一个组件：取消在拇指侧，删除与确认在远侧"`。

### Task 2: 记录面板快捷胶囊

- [ ] `RecordSheet.ets`：`directInput()` 里“按目标 N”胶囊与“上次……”小字所在的 `Flex`，非大字号时按 `gripSideAdapter.side` 排：右手时胶囊在右端（`FlexDirection.RowReverse` 并让小字占满左侧），左手时在左端；大字号（`stackedAt`）时仍上下排列、胶囊通栏，不变。`subtaskInputs()` 末尾“合计 + 全部按目标”一行同理：胶囊在握持手一侧，合计文字在另一侧。

### Task 3: 自由选品每品的“－ 1 ＋”

- [ ] `FreeSheet.ets` 已选品目列表每一行：非大字号时，`－ 1 ＋` 控件在握持手一侧、品名在另一侧（右手时同现在；左手时 `RowReverse`，品名右对齐）；大字号时上下排列不变。
- [ ] `scripts/check.ps1`；提交 `git commit -m "记录面板快捷胶囊与自由选品加减跟随握持手"`（含 Task 2）。

### Task 4: 文档

- [ ] `docs/product.md` 单手操作一节“随握持手换边的只有……”改为列出：今日页台账行主按钮；记录面板“按目标 N”与“全部按目标”；自由选品每品的加减；影响预览与各处确认行（取消 / 返回修改在拇指侧，确认 / 删除在远侧）；编辑日课页底部归档 / 删除。“不变”的清单补上设置页开关、日课管理页取消归档、经典页按钮、通栏按钮。
- [ ] `docs/design/README.md`：“影响预览”与“确认行”两条写明按钮的左右规则；`docs/work.md` “需要用户亲手核对”一项补上这些新跟随的控件。
- [ ] `node --test tests/docs-maintenance.test.mjs`；提交 `git commit -m "文档：跟随握持手的控件扩大到记录面板与确认行"`。

### Task 5: 真机

- [ ] （先请用户授权安装）设备测试只跑 `TodayUi`、`HistoryUi`、`EditUi`、`SettingsUi`；请用户打开智感握姿，左右手各握数秒，核对上列控件换边。

## 自查

- 覆盖：确认行（Task 1）、快捷胶囊（Task 2）、自由选品加减（Task 3）、文档（Task 4）、亲手核对（Task 5）。
- 单一真源：握持侧只读 `GripSideAdapter`；确认按钮排列只在 `ConfirmActions` 一处。
- 与 D10 的 `appearEffect()` 不冲突：确认行外层的淡入照旧加在外层 `Row` 上。
