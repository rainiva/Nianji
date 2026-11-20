# 统计页莲座塔 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 统计页的 108 瓣莲花与目标圈换成“莲座塔”：设了长期目标的日课画楼阁式塔、沙按比例往上填、圆满转金后定格；没设的画沙堆、按记录天数长；详情页的塔按年分层、带沙粒；进页时沙从年初高度涨到现在。

**Architecture:**
- **事实不变，图形现算**：塔的填充比例、是否圆满过、沙堆大小、各年层与年初高度，全部由 `domain/` 纯函数从记录和日课设置现算，不存储、不反写。唯一新增的事实是“被替换掉的旧长期目标”（Task 1），因为现在只存当前长期目标，换成更大目标后算不出以前圆满过。
- **分层**：`domain/Pagoda.ts`（比例、圆满、沙堆曲线、年层，纯函数）→ `StatsService` 在现有 `TaskStats` 上补出所需的原始数（记录天数、各年累计、长期目标历史）→ `presentation/StatsSections.ts` 生成图形模型与文字 → `presentation/PagodaShape.ts` 预先算好 px 路径 → 页面组件只画。
- **两种详细程度**：列表用 `Shape` 画纯色简化版（与今日页 `LotusMark` 同法：由后往前叠、每片先垫纸色描边切缝；路径预缩放为 px，见技术设计“矢量图形”）；详情页用 `Canvas` 画完整版（沙粒、年层、门、相轮）。
- **规则与外观的依据**：[产品规划·莲座塔](../../product.md#莲座塔)、[设计规范·莲座塔](../../design/README.md#莲座塔)、取舍见[设计说明](../../design/stats-pagoda.md)。

**Tech Stack:** ArkTS/ArkUI（`Shape`/`Path`、`Canvas`、`animateTo`）、关系型存储与备份格式、`node:test`、`@ohos/hypium`。

---

**用户已确认（2026-11-20）：** 方向、构图、楼阁式塔、塔同高同层、沙堆长法与样子、浅碗切口、圆满后定格、年层、进页动画、归档定格、列表简化版与详情完整版、颜色只用现有色值。逐条见设计说明第一至三节。

**长期目标的历史**：2026-11-20 用户选定新建表记录（ADR-029；只记被替换掉的旧目标，当前目标仍在 `task.long_goal`）。**未定：** 页顶“记录 N 天 · 达标 M 天”去留，列表做出来后再定，本计划不动。

**执行约定：** 代码交给 Codex 写，Claude 审查、跑测试、改文档。测试范围按 `node scripts/affected.mjs` 选；Task 1 动存储结构，属存储底座，全量设备测试须先经用户审批。每个 Task 测试通过后提交。

---

## 几何与数值（从定稿草图量出，单位为标志的 1024 坐标）

- **莲座与背光**：四片外瓣与中瓣取 `presentation/Lotus.ts` 的 `PETALS`（与标志同源，`品牌/gen_logo.py --lotus`）。外瓣 `sage`；中瓣位置填 `ink_soft` 作背光。切缝：外瓣各垫宽 30 的 `paper` 描边；中瓣垫宽 63；塔基两块再垫宽 36。视口 `x 170..854, y 66..846`。
- **楼阁式塔**：塔基 260×34（底在 y=772）、其上 210×26；五层自下而上 `[屋身宽, 屋身高, 檐宽]` = `[100,72,190] [90,60,200] [80,54,180] [70,48,160] [60,42,140]`；每层屋身上压一道檐，檐高 18，两端上翘 20（左端路径：`M L-8 yE-20 Q L+8 yE L+34 yE`，右端对称，上沿两端各比屋身宽出 10）。塔刹：宽 10、高 118 的细杆，杆上两道相轮（椭圆 rx22 ry6、rx17 ry5，距塔顶 30、50），顶上宝珠取中瓣形状缩小（高约 52）。
- **填沙**：沙面高度 `y = 772 − (772 − 塔身顶) × 比例`，塔刹只在圆满时转金。未填 `lotus_empty`，沙 `ink`，圆满整座 `gold_fill`。详情页的沙面在当前那层中间隆起约 12。
- **沙堆**：大小 `s` 见 Task 2 的曲线；底宽 `B = 120 + 360·s`，坡 42°，顶部圆角取半底宽的 0.16，底边在 y=772，直坡落地。浅碗切口：沙堆下垫一个 `paper` 扁椭圆，中心 (512, 772)，`rx = B/2 + 30`，`ry = 0.62 × 沙堆高`；沙堆本身再垫宽 36 的 `paper` 描边。
- **沙粒**（只在详情页）：每项日课用 taskId 的哈希做种子，固定生成颗粒（3–5 边小多边形，半径 1.3–3.6，越往下越密），亮粒 `paper`、暗粒 `on_ink`，透明度 0.07–0.24；填多少只露出多少。
- **年层**（只在详情页的塔）：从下往上每年一层，隔年叠一层透明度 0.2 的 `paper`；沙堆不分层。
- **动画**：沙从年初高度涨到现在，约 0.8 秒、先快后慢，列表各行错开约 60 ms；今年圆满的再用约 0.3 秒转金。系统开启减少动效时直接显示。

---

### Task 1: 长期目标的历史（存储，第一次结构迁移）

**方案（用户已选，ADR-029）：** `task.long_goal` 仍是当前目标的唯一所有者；新表 `task_long_goal_history` 只记被替换掉的旧目标（`id`、`task_id`、`long_goal`、`replaced_on` 修习日、`created_at_ms`）。改长期目标（含改成别的数、清空）时，`TaskService` 在同一事务里写一行旧值；保存被拒时不写。迁移只建表、把结构版本升到 2，不改任何现有行；本版之前改过的目标没有历史。

**比较过（不采用）：** 在日课上存“曾圆满”标记（派生值，补记、删除后与记录不一致）；整表版本加保留 `task.long_goal`（长期双写）或删掉该列（SQLite 删列要在外键下重建表，ArkData 的 SQLite 版本未核实）。

**Files:**
- Modify: `entry/src/main/ets/domain/Schema.ts`（新表；`SCHEMA_VERSION` 改为 2；不用级联删除，见 ADR-022）
- Modify: `entry/src/main/ets/application/DatabaseSetup.ts`（把 `NO_MIGRATION` 改为按起始版本排好的迁移步骤，每步与 `schema_version` 更新在同一事务；新装仍直接执行 `SCHEMA_STATEMENTS`）
- Modify: `entry/src/main/ets/application/TaskRepository.ts`、`TaskService.ts`（写历史；删除日课时一并删除它的历史，与 `task_goal_version` 的做法一致）
- Modify: `entry/src/main/ets/application/BackupFormat.ts`、`BackupInspect.ts`、`BackupService.ts`、`BackupDataset.ts`、`SystemBackup.ts`（导出含新表；导入同时接受结构版本 1 与 2、格式版本 1 与 2，版本 1 的备份历史为空；恢复时历史在日课之后写入）
- Create: `entry/src/ohosTest/ets/test/SchemaV1.ts`（冻结的版本 1 建表语句，电脑端与设备的迁移测试共用；改 `SCHEMA_STATEMENTS` 之前先抄出来）
- Test: `tests/schema.test.mjs`、`tests/task-service.test.mjs`、`tests/backup-format.test.mjs`、`tests/backup-service.test.mjs`、`tests/backup-dataset.test.mjs`、`tests/system-backup.test.mjs`；设备 `Services.test.ets`

- [ ] **先失败**：
  - 迁移：按版本 1 建好并写入数据的库，经 `prepareDatabase` 后结构与新装的版本 2 完全相同（比较 `sqlite_master`），原有每一行不变，`schema_version` 为 2；迁移中途出错时整体回滚，仍是版本 1。
  - 写历史：把长期目标从 1 万改成 10 万，多一行旧值 1 万、替换日为当天；清空目标也记一行；只改名称等其他字段不记；保存被拒时不记；删除日课后历史一并删除。
  - 备份：导出含历史；恢复后历史一致；读结构版本 1 的旧备份可以恢复，历史为空，其余数据与导入前一致；系统备份恢复同样接受版本 1。比版本 2 更新的备份仍拒绝。
- [ ] 实现 → 电脑端测试通过。
- [ ] 这是存储底座改动：经用户审批后跑全量设备测试。
- [ ] 技术设计“事实目录与所有者”加长期目标历史，备份一节写明接受版本 1 与 2；`docs/quality.md` 补迁移与旧备份恢复的用例；提交。
- [ ] 装到用户手机前：请用户先用当前版本导出一份备份；安装须用户授权。

### Task 2: 图形规则纯函数

**Files:**
- Create: `entry/src/main/ets/domain/Pagoda.ts`
- Test: `tests/pagoda.test.mjs`

- [ ] **先失败**，逐条覆盖：
  - `pagodaFill(total, goal)`：0 到 1，`total ≥ goal` 为 1；目标不超过 30 也按比例。
  - `everReached(currentGoal, history, cumulativeThrough)`：当前目标已达到为真；某个旧目标在它的替换日（含当天）累计已达到为真；换成更大目标后仍为真；补记后变为达到、删记录后不再达到，都按当前记录重算。
  - `heapSize(recordedDays)`：`d ≤ 365` 时 `0.62 × ln(1+d) / ln(366)`；之后 `t = min(1, (d/365 − 1)/9)`，`0.62 + 0.38 × (1 − (1−t)^1.5)`；十年为 1，之后不变；单调不减。
  - `yearLayers(baseline, perYear, goal)`：各年在塔里所占的上下边（比例），使用前的累计算最底一层；总和等于当前比例；圆满后封顶为 1。
  - `startOfYearFill`：年初的比例，今年没记过时等于当前比例（不动）。
  - 顺序通读：比例 = (已读部数 + 本部品数 / 段数) / 目标部数。
- [ ] 实现 → 通过，提交。

### Task 3: 统计服务补原始数

**Files:**
- Modify: `entry/src/main/ets/application/StatsService.ts`（`TaskStats` 加 `recordedDays`、`yearTotals`（各年累计，顺序通读按完成部数与品）、`longGoalHistory`）
- Test: `tests/stats-service.test.mjs`

- [ ] **先失败**：记录天数只数有记录的日子；跨年记录分到各年；使用前累计单列；归档日之后的记录不计（与现有口径一致）；顺序通读的各年按完成日期分。
- [ ] 实现 → 通过，提交。

### Task 4: 显示模型

**Files:**
- Modify: `entry/src/main/ets/presentation/StatsSections.ts`（`GoalPart` 的 `LOTUS`/`ROW` 换成 `figure: 'PAGODA' | 'HEAP'`，带比例、是否金色、沙堆大小、年层、年初比例；顺序通读同样带图形）
- Modify: `entry/src/main/ets/presentation/StatsListRows.ts`、`StatsDetails.ts`
- Test: `tests/presentation-stats.test.mjs`、`presentation-stats-list.test.mjs`、`presentation-stats-details.test.mjs`

- [ ] **先失败**：
  - 列表说明：设了长期目标写“长期目标 … · 已完成 x%”（目标不超过 30 写“已完成 N / M 单位”）；没设写“未设长期目标”；圆满写“已达长期目标，继续累计”并转金；圆满后设了更大目标，图形仍为金塔、说明写新目标进度。
  - 没设部数目标的顺序通读为沙堆；设了的为塔，比例按 Task 2。
  - 读屏文字只读文字，不读图形；归档的日课图形停在归档日。
  - 不再出现“瓣”“已填 N / 108 瓣”。
- [ ] 实现 → 通过，提交。

### Task 5: 图形路径

**Files:**
- Create: `entry/src/main/ets/presentation/PagodaShape.ts`（按上节几何算出 px 路径：外瓣、背光、塔各段、塔刹、门、沙堆、浅碗切口；输入为显示尺寸与 Task 4 的图形模型）
- Test: `tests/presentation-pagoda-shape.test.mjs`

- [ ] **先失败**：同一输入路径确定；塔各段都在视口内；圆满与未圆满只差颜色分组；沙堆随 `s` 单调变大；路径已按 px 预缩放（不依赖 `viewPort` 缩放三次曲线）。
- [ ] 实现 → 通过，提交。

### Task 6: 列表小图与详情大图

**Files:**
- Create: `entry/src/main/ets/pages/stats/PagodaMark.ets`（列表，`Shape` 纯色，约 56vp）
- Create: `entry/src/main/ets/pages/stats/PagodaCanvas.ets`（详情，`Canvas`：沙粒、年层、沙面隆起、门与相轮）
- Modify: `entry/src/main/ets/pages/stats/StatsPage.ets`（行尾加小图，不算前置图案栏）、`StatsDetailParts.ets`（换掉 `LotusChart`、`GoalCircles`；顺序通读详情页页顶加图）
- Delete: `pages/stats/LotusChart.ets`、`pages/stats/GoalCircles.ets`（若无其他引用）、`presentation/LotusLayout.ts` 及其测试 `tests/presentation-lotus-layout.test.mjs`；`domain/CountCircles.ts` 的 `longGoalCircles` 若不再使用一并删除并改测试
- [ ] 图不随字号放大；放大到 `TextScale.ts` 阈值后，名称、数字、说明上下排，图留在行尾。
- [ ] 进页动画：统计页进入时播一次；从详情页返回不重播；减少动效直接显示；今年圆满的涨满后转金。
- [ ] `scripts/check.ps1` 两次 BUILD SUCCESSFUL，提交。

### Task 7: 设备测试与截图

- [ ] `StatsUi.test.ets`：原来断言莲花与目标圈的用例改为断言列表说明文字与详情页文字；新增：圆满后设更大目标仍显示“已达长期目标”且图形为金色（按读屏或 id 断言）；没设目标的行有沙堆、无“瓣”。
- [ ] 只跑 `node scripts/affected.mjs` 选出的用例；截统计列表与详情，默认与最大字号、浅色与深色，人工核对（测试库）。

### Task 8: 文档

- [ ] `docs/technical-design.md`：统计页一段把 108 瓣螺旋与 `LotusLayout` 换成 `domain/Pagoda`、`presentation/PagodaShape` 与两种画法；长期目标版本进事实目录（Task 1 已做则核对）。
- [ ] `docs/quality.md`：AC-38 的验证方式填上实际测试名。
- [ ] `docs/work.md`：删除第 12 项与莲花轮廓、小莲花辨识度两条；遗留问题另记。
- [ ] `docs/product.md`：待决定事项删除“圆满后怎么知道以前圆满过”。
- [ ] `node --test tests/docs-maintenance.test.mjs`，提交。
