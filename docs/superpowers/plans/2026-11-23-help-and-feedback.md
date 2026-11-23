# 帮助与反馈实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 设置里的“问题反馈”换成“帮助与反馈”入口，进去先是常见问题，再进现有反馈页；编辑日课页不能删除时，在归档行说明小字里写明何时能删。

**Architecture:** 规则见[产品规划·设置](../../product.md#设置)“关于”一条与[编辑日课](../../product.md#p-01-任务管理)，外观见设计稿 `docs/design/help.html` 与[设计规范·帮助与反馈页](../../design/README.md)。常见问题的问与答是只读常量，只定义在 `presentation/Help.ts` 一处；帮助与反馈页只摆放、展开收起，不读写数据库，不碰网络（`tests/feedback-boundary.test.mjs` 已守护：网络接口只许出现在 `FeedbackSender.ets`）。编辑页的补充半句由 `presentation/TaskEditForm.ts` 按 `canDeleteTask` 的同一判定给出，不复制规则。

**Tech Stack:** ArkTS（HarmonyOS SDK 26）、电脑端 `node --test`（直接导入 `.ts`）、设备端 Hypium。

**开工前必读：** [AGENTS.md](../../../AGENTS.md)、[最小充分回归](../../quality.md#最小充分回归)。ArkTS 不支持解构、对象展开与无类型对象字面量。新增源文件在 `scripts/impact-map.mjs` 登记类别。

---

## 常见问题定稿（2026-11-23 用户确认）

按此顺序显示。实现后以 `presentation/Help.ts` 为准，本表不再同步。

| # | 问题 | 答案 |
|---|---|---|
| 1 | 有记录的日课，为什么没有“删除”？ | 有记录的日课要先归档，归档生效后才能连同全部记录一起删除。今天已经记过的话，归档从明天起生效，要到明天才能删。从未记录过的日课，随时可以直接删。 |
| 2 | 为什么填 0 保存不了？ | 0 不算记录，当天没做不用记。想删掉已有的记录，把数字清空就行。 |
| 3 | 改了目标，以前的达标为什么没变？ | 新目标从明天起生效，修改时也可以选从今天起；以前的日子仍按当时的目标算。 |
| 4 | 改了单位，数量为什么没换算？ | 单位只改显示的名称，已记的数量不换算。比如把“声”改成“遍”，记过的 800 还是 800。 |
| 5 | 改了以前的通读记录，后面几天的品目怎么也变了？ | 顺序通读每天从哪一品读起，是接着上一次读到的地方往下推的。改了以前某天，之后各天的品目会跟着重算；保存前会先列出哪些天有变化，你确认了才改。 |
| 6 | 凌晨记的数，为什么算在前一天？ | 一天从日界时间开始算，默认凌晨 3 点，所以凌晨 0:30 做完的晚课仍记在前一天。可以在“设置 → 日界时间”里改，改了只影响之后的新记录。 |
| 7 | 经典为什么删不了？ | 还有日课在用这部经，已归档的也算。先删掉在用它的日课，才能删这部经典。 |
| 8 | 已归档的日课，为什么只能改名称？ | 归档后的统计已经定格，再改目标、单位等设置，统计就会变样。想改别的，先取消归档。 |
| 9 | 归档期间的日子算漏记吗？ | 不算。归档期间这项日课不出现在今日，不计入未记录，也不影响那些天算不算达标。 |
| 10 | 莲座塔会变小吗？ | 漏记、跨年、设定新目标，都不会让莲座塔或沙堆变小。补记、改正或删除记录后按现在的记录重新算：把记录改小或删掉，塔会相应变矮；删掉记录，沙堆也会变矮。 |

答案 6 里的“凌晨 3 点”是日界默认值的写法，不随用户设置变；若默认值改了，这条一起改。

---

### Task 1：编辑页归档行补半句

**Files:** `entry/src/main/ets/presentation/TaskEditForm.ts`、`entry/src/main/ets/pages/task/TaskEditPage.ets`、`tests/presentation-task-edit.test.mjs`。

- [ ] 先写失败测试：有记录、未安排归档时，归档行说明为“今后不再出现在今日，历史与统计保留；归档后才能删除”；没有记录时仍为 `ARCHIVE_NOTE` 原文；已安排以后归档（`archivedFrom > today`）时取消归档行说明为“11月24日起归档，那天起可以删除”（月日取 `archivedFrom`）；归档已生效时仍为“恢复后可改目标等设置”。
- [ ] 在 `TaskEditForm.ts` 加 `archiveNote(view, today)` 与 `unarchiveNote(view, today)`，是否补半句只看 `canDeleteTask` 的结果；`ARCHIVE_NOTE` 保持原文（今日页菜单 `TaskRow.ets` 仍用它）。
- [ ] `TaskEditPage.ets` 第 424、427 行附近的两处 `note` 改用新函数，去掉页面里拼月日的那段。

### Task 2：常见问题常量

**Files:** 新建 `entry/src/main/ets/presentation/Help.ts`，新建电脑端测试 `tests/presentation-help.test.mjs`，`scripts/impact-map.mjs` 登记。

- [ ] 导出只读数组 `FAQ`（每项 `question`、`answer` 两个字符串），内容逐字照上表。
- [ ] 测试：共 10 条、问题不重复、每条都以“？”结尾、答案非空；第 1 条问题与答案逐字匹配上表（防止误改核心那条）。

### Task 3：帮助与反馈页

**Files:** 新建 `entry/src/main/ets/pages/settings/HelpPage.ets`；改 `entry/src/main/ets/pages/Index.ets`（加 `'help'` 路由）、`entry/src/main/ets/pages/settings/SettingsPage.ets`；`scripts/impact-map.mjs` 登记。

- [ ] 页头用 `pages/form/PageHeader.ets`，页名“帮助与反馈”，标题控件 id `help-title`。
- [ ] 分组标题“常见问题”沿用 `SettingsGroupTitle`；每条一行（id `help-q-<序号>`），整行可点，行尾 `ExpandChevron`，展开状态按条记录、可同时展开几条，用 `expandAnimation`／`expandEffect`；答案 id `help-a-<序号>`，`FS_BODY` `muted`；读屏为问题加“已展开／已收起”。行间细线、按下反馈沿用设置页行。
- [ ] 列表下留 `SPACE_L`，通栏空心胶囊“问题反馈”（id `help-feedback`，无箭头），下方居中 `FS_NOTE` `muted`“联网发送给开发者”；点后进现有反馈页（`'feedback'` 路由），反馈页本身不改。
- [ ] 设置页“关于”组第一行改为 `LinkRow({ rowId: 'settings-help', title: '帮助与反馈', note: '常见问题，或把问题发给开发者', onOpen: → 'help' })`。
- [ ] 本页不 import 任何数据库或网络模块。

### Task 4：其余文字

- [ ] `entry/src/main/ets/pages/today/SequenceSheet.ets` 第 394 行“在问题反馈里告诉开发者”改为“在帮助与反馈里告诉开发者”，同步相应电脑端测试中的期望文字（若有）。
- [ ] `AboutPage.ets` 隐私说明里的“问题反馈”仍指反馈页本身，不改。

### Task 5：设备用例与截图

- [ ] `SettingsUi.test.ets` 里经 `settings-feedback` 进反馈页的四处（约第 398～435 行）改为经 `settings-help` → `help-feedback`；返回路径相应多退一层。
- [ ] 新增设备用例：进帮助与反馈页，点 `help-q-1` 后 `help-a-1` 出现，再点消失。
- [ ] `ShotsUi.test.ets` 第 362 行的反馈截图改走新入口；新增一屏 `help`（展开第一条），默认与最大字号各一张。
- [ ] `EditUi.test.ets`：有记录未归档的日课，编辑页归档行说明含“归档后才能删除”。

### Task 6：文档与回归

- [ ] 技术设计[规范入口](../../technical-design.md#分层与规范入口)能力表“问题反馈”一行补上 `presentation/Help.ts` 与 `pages/settings/HelpPage.ets`，注明帮助页不联网。
- [ ] 跑 `node scripts/affected.mjs` 选出的电脑端测试与编译；设备只跑 Task 5 列出的用例与截图，运行前逐套件说明理由。
- [ ] 真机看一眼：MIA-AL00（约 362vp 宽）上十条全收起、展开一条时是否一屏，最大字号下滚动是否顺；结果写进设计规范。
- [ ] 完成后删除工作清单第 13 项。
