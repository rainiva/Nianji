# 按钮布局整理 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 收掉“悬着的单个按钮”：编辑日课页与经典编辑页的归档、删除从底部固定栏移到表单末尾，写成带说明的行；表单里“预览影响”“＋ 添加子项”“填入”、今日空状态“从备份恢复”统一为通栏空心胶囊。

**Architecture:** 不新建样式：次要入口用已有的 `OutlineWideButton`（`pages/form/FormParts.ets`）；表单末尾的“归档 / 取消归档 / 删除”行用与设置页 `SettingsLink` 相同的行样式——把 `SettingsLink` 从 `pages/settings/SettingsPage.ets` 挪到 `pages/form/FormParts.ets` 并导出为 `LinkRow`（参数与现在一致，另加 `@Param danger: boolean = false` 让标题用 `danger` 色），设置页改为引用它；确认行沿用页面现有的确认流程（D11 会把按钮换成共用的 `ConfirmActions`）。所有 id、确认流程与回调不变，只换位置与外观。

**Tech Stack:** ArkUI、`@ohos/hypium`。

---

**用户已确认（2026-11-08）：** 编辑日课页“归档”悬在“保存”上方很别扭，改为表单末尾一行；并要求把同类别扭的按钮布局一起调整。排查结果与处理：

| 位置 | 现在 | 改为 |
|---|---|---|
| 编辑日课页 归档 / 取消归档 / 删除 | 底部固定栏里“保存”上方的一条灰字或红字，按握持手左右分 | 表单末尾两行：“归档这项日课”（小字“今后不再出现在今日，历史保留”）或“取消归档”（小字写归档日期）；能删时再一行红字“删除”（小字“只有从未记录过的日课可以删除”）。点了照旧出确认行，确认行紧跟在这两行下方 |
| 编辑日课页 确认行（取消 / 确认） | 底部固定栏里两个默认样式按钮 | 随上一行移到表单末尾 |
| 经典编辑页 删除 与其确认 | 底部固定栏里“保存”上方的一个红字，确认也在栏里 | 表单末尾一行红字“删除这部经典”（小字“只有没有日课引用的经典可以删除”），确认行跟在下方 |
| 编辑日课页 顺序通读“预览影响” | 帮助小字下面一个孤零零的文字按钮（这是保存前必须的一步） | 通栏空心胶囊 |
| 编辑日课页 子任务“＋ 添加子项” | 文字按钮，略有缩进 | 通栏空心胶囊，与“＋ 补记自由选品”一致 |
| 经典编辑页 粘贴区“填入” | 粘贴框下一个孤零零的文字按钮 | 通栏空心胶囊 |
| 今日空状态“从备份恢复” | 实心“新建日课”下面一条透明文字按钮 | 通栏空心胶囊 |

**不改：** 统计页“设定新目标”（随 D7 统计页改版处理）；经典选择页每行的“编辑”、日课管理页每行的“取消归档”（行内操作，位置合理）；今日页系统恢复提示条里的“关闭”；恢复确认页（已是通栏主按钮加通栏取消）。

**与其他计划的关系：** 排在 D10 之后、D11 之前。本计划做完后，产品规划里“编辑日课页底部的归档 / 删除随握持手换边”这条去掉（两行变成通栏，左右都够得到）；D11 里引用这条的文字随之删去，D11 的确认行仍覆盖编辑日课页与经典编辑页（位置已移到表单末尾）。

**执行约定：** 同 D1。装机须用户授权。

---

### Task 1: 共用行组件

- [ ] **Step 1**：把 `SettingsLink`（`pages/settings/SettingsPage.ets` 顶部的私有组件）原样移到 `pages/form/FormParts.ets`，改名 `LinkRow` 并导出；新增 `@Param danger: boolean = false`，为真时标题用 `$r('app.color.danger')`。注意：不要用 `enabled`、`width` 等系统属性名作参数名（会编译失败）。设置页改为引用 `LinkRow`，行为与外观不变。
- [ ] **Step 2**：`scripts/check.ps1`（看清两次 BUILD SUCCESSFUL）；提交 `git commit -m "设置行组件移入表单零件，供编辑页复用"`。

### Task 2: 编辑日课页

**Files:** `entry/src/main/ets/pages/task/TaskEditPage.ets`（`footer()` 与表单末尾）。

- [ ] **Step 1**：从 `footer()` 删去归档 / 取消归档 / 删除那一排（按 `grip.side` 排列的 `Flex`）与 `confirmLine` 的文字和两个按钮；底部固定栏只留“从明天起 / 从今天起”分段（D9 追加）、单位确认等原有内容和“保存”。
- [ ] **Step 2**：在可滚动表单的最后（开始日期之后）加：一条 `rule` 细线分组，再用 `LinkRow`：`editActions(view).archive` 时 `rowId 'task-edit-archive'`、标题“归档这项日课”、说明“今后不再出现在今日，历史保留”；否则 `rowId 'task-edit-unarchive'`、标题“取消归档”、说明写归档日期（沿用现有取消归档的文案来源）；`editActions(view).delete` 时再一行 `rowId 'task-edit-delete'`、`danger`、标题“删除”、说明“只有从未记录过的日课可以删除”。点击分别调用原来的 `prepareAction('ARCHIVE' | 'UNARCHIVE' | 'DELETE')`。`confirmLine` 不为空时，在这几行正下方显示原来的确认文字与“取消 / 确认”（`task-edit-confirm`），逻辑不变。
- [ ] **Step 3**：设备测试 `EditUi.test.ets` 里点归档、删除、取消归档的地方按 id 查找，若因为移到表单末尾需要先滚动，改用文件里已有的滚动到可见的辅助函数（如 `reachable`/`formField`）；不按文字找。
- [ ] **Step 4**：`scripts/check.ps1`；提交 `git commit -m "编辑日课页：归档与删除移到表单末尾，底部只留保存"`。

### Task 3: 经典编辑页

**Files:** `entry/src/main/ets/pages/scripture/ScriptureEditPage.ets`。

- [ ] **Step 1**：底部栏里的“删除”（`scripture-delete`）与删除确认（文字 + `取消` / `scripture-delete-confirm`）移到可滚动表单末尾（品名列表之后）：细线分组后一行 `LinkRow`（`rowId 'scripture-delete'`、`danger`、标题“删除这部经典”、说明“只有没有日课引用的经典可以删除”），点了 `deleteShown = true`；确认文字与两个按钮紧跟其下。显示条件不变（`scriptureId !== null && !locked && ready`）。底部栏只留失败提示、重试与“保存”。
- [ ] **Step 2**：粘贴区的“填入”（`scripture-paste-apply`）改为 `OutlineWideButton`（`canTap` 沿用原启用条件，若无则默认）。
- [ ] **Step 3**：设备测试里经典删除的路径按 id 查找、必要时先滚动。`scripts/check.ps1`；提交 `git commit -m "经典编辑页：删除移到表单末尾；填入改为通栏胶囊"`。

### Task 4: 其余通栏胶囊

- [ ] `pages/task/SequenceTaskFields.ets` 的“预览影响”（`task-baseline-preview`）、`pages/task/CountTaskFields.ets` 的“＋ 添加子项”（`subtask-add`）、`pages/today/TodayPage.ets` 空状态的“从备份恢复”（`today-restore`）改为 `OutlineWideButton`，id、启用条件与回调不变；“从备份恢复”保留与“新建日课”之间的间距。
- [ ] `scripts/check.ps1`；提交 `git commit -m "预览影响、添加子项与从备份恢复统一为通栏空心胶囊"`。

### Task 5: 文档

- [ ] `docs/product.md`：“新建与编辑日课”一节把“远离拇指一侧放‘归档’……从未记录过的才显示‘删除’”改为“表单末尾一行‘归档这项日课’（已归档或已安排归档的为‘取消归档’），从未记录过的再显示一行‘删除’；点后在行下方确认”；“单手操作”一节去掉“编辑日课页底部的归档 / 删除”；经典管理一节写明删除在表单末尾。
- [ ] `docs/design/README.md` 组件一节：设置行改称“链接行”，注明也用于编辑页末尾的归档与删除；“空心胶囊”用途补上述四处；设计稿 `task-edit.html`、`scripture.html`、`today-empty.html` 同步。
- [ ] 打开 D11 计划，删去其中“编辑日课页底部归档 / 删除”的引用（D11 的确认行任务仍保留编辑日课页与经典编辑页两处）。
- [ ] `node --test tests/docs-maintenance.test.mjs`；提交 `git commit -m "文档：归档与删除移到表单末尾，次要入口统一为通栏胶囊"`。

### Task 6: 真机

- [ ] （先请用户授权安装）设备测试只跑 `EditUi`、`AccessUi`（经典与编辑页路径）、`TodayUi`；截图核对编辑日课页、经典编辑页的末尾两行与确认行、底部只剩保存、各通栏胶囊对齐。

## 自查

- 覆盖：表格中七处（Task 2～4）、文档与 D11 联动（Task 5）、真机（Task 6）。
- 单一真源：链接行样式只在 `LinkRow`，次要入口只在 `OutlineWideButton`。
- 不改行为：确认流程、id、启用条件不变，只换位置与外观。
