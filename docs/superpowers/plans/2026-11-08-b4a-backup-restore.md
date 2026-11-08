# 计划 B4a：手动备份与恢复 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在设置里导出一份完整备份文件，并能从备份文件整库恢复；恢复前自动另存当前数据，恢复后可一键还原到恢复前；设置页写“上次导出”。

**Architecture:** 规范入口 `application/BackupService.ts`：`exportBackup()` 生成备份文本，`inspect(text)` 解析与校验并给出摘要，`restore(text)` 整库替换。格式与校验规则见[技术设计·备份与恢复](../../technical-design.md#备份与恢复)。平台能力经两个端口进入应用层：`Digest`（SHA-256）与 `BackupStore`（读写用户选定的文件、应用内“恢复前备份”一格）；设备实现放 `infrastructure/`，电脑测试用 Node 的 `crypto` 与内存实现。恢复在**一个排队事务**里完成：读当前数据快照 → 删除全部业务行 → 按备份插入 → 业务校验（复用并补充 `domain/` 的规则函数）→ 把快照写入暂存文件 → 提交；外键与 CHECK 在提交时由数据库再守一道（ADR-022），任何一步失败整笔回滚、暂存文件删除，原数据与原有的“恢复前备份”都不动。提交成功后才把暂存文件替换为“恢复前备份”。页面只调服务、展示 `presentation/` 给出的文字。

**Tech Stack:** HarmonyOS SDK 26（`@kit.CoreFileKit` 的 `picker.DocumentViewPicker` 与 `fileIo`、`@kit.CryptoArchitectureKit` 的 SHA-256）、ArkUI V2、Node 24 `node:sqlite` 与 `node:crypto`（电脑测试）、`@ohos/hypium`。

**范围：** 产品规划 [P-10 本地备份与恢复](../../product.md#p-10-本地备份与恢复)、[设置](../../product.md#设置)中的“导出备份”“从备份恢复”两行、今日空状态的“从备份恢复”。不包含：接入系统备份与手机克隆（B4b，复用本批的导出与恢复）。

**取舍（2026-11-08 用户确认的标“已确认”）：**
- **提醒**（已确认）：不做自动备份与弹窗；设置页“导出备份”一行的小字写“上次导出：10月15日”，从未导出写“还没有导出过”。上次导出时间存 `app_meta.last_export_at`（本机元数据，写者 `BackupService`，**不进备份**、恢复后保留本机原值）。
- **备份内容**：`payload` 收录八张业务表（`scripture`、`scripture_chapter`、`task`、`task_goal_version`、`daily_record`、`daily_subtask_detail`、`free_chapter_day`、`free_chapter_item`）与用户设置（日界、外观、单手操作方式）；不收录 `schema_version`（头部单列）、`dataset_id`（头部单列）、`last_export_at`。经典另带一个 `list_position`（按 `rowid` 的名次），恢复按它插入以保持列表先后（时钟回拨或同毫秒创建也不乱）。恢复后 `dataset_id` 取备份的值（“这一份数据”随备份走），技术设计的事实目录同步把 `BackupService.restore` 列为它的第二个写者。
- **校验分两层**（审查后修订）：
  1. 解析层（`inspect`，不碰数据库）：JSON；头部完整——`format === 'nianji-backup'`、`backupFormatVersion` 与 `schemaVersion` 都**等于**当前支持的 1（还没有旧版本，出现旧版本时再写迁移；更新的版本报“由更新的念迹导出”）、`datasetId` 为非空字符串、`exportedAt` 为合法 ISO 时间；摘要一致；`payload` 八个数组与 `settings` 都在，每行字段齐全且类型正确，主键（含复合主键）不重复；`settings` 只含允许的三个键且值合法——用从 `SettingsService` 抽出的纯函数 `parseSettings(entries)` 校验（`getSettings` 也改用它，规则只有一处；不能在恢复事务里调 `getSettings()`，它走外层数据库，会与排队相互等待）。失败给出用户看得懂的原因，不进入确认页。
  2. 业务层（`restore` 事务内，插入之后）：新增 `domain/DatasetCheck.ts`，由 `BackupService` 编排调用，规则只引用现有函数并补齐缺口：
     - 每部经典（含未被引用的）：品目行数等于 `chapter_count`，序号恰为 1…N（Schema 只保证唯一与正数）；
     - 每项日课：`validateTaskDefinition`、顺序基线 `checkSequentialBaseline`、每个目标版本 `validateGoalVersion`（**不**要求首个版本生效日等于开始日期：日界改晚后按“今天生效”改目标可产生早一天的首版，这是现有写入路径允许的数据）；
     - 每条日记录：日期在任务区间内（`checkRecordDate` 的区间部分，不检查“未来日期”——日界改晚后“明天”已有记录是允许的）、模式与任务类型相符、`normalizeEntry` 结果**非空**（空的或全零的子任务记录、空汇总都拒绝）；子任务明细的父记录必须是 SUBTASK，键属于当天生效的目标；
     - 每天自由选品：品属于该经、`normalizeFreeDay` 结果非空；
     - 每项顺序通读：可推定且锚点无冲突（`projectSequential` + `findAnchorConflicts`，读取方式与 `SequenceService` 相同）。
     不一致一律拒绝（`BACKUP_INCONSISTENT`，附第一处问题的说明），不静默修补或删除。
- **恢复前备份**（审查后修订）：应用内只保留一格 `before-restore.json`。恢复时当前数据的快照在**同一个事务里**读出（不调用公开的 `exportBackup`，避免快照与替换之间插入别的写入），校验通过后写入暂存 `before-restore.pending.json`，事务提交成功后再用它替换那一格；校验或提交失败则删除暂存，原有的一格不动（“选错文件仍可找回”不被一次失败的恢复破坏）。
  - 提交成功但替换文件失败、或在两者之间崩溃：启动时若发现暂存文件，比较它的 payload 摘要与当前数据的摘要——相同说明提交没发生，删除暂存；不同说明已恢复，用暂存替换那一格。
  - 恢复成功后设置页出现“还原到恢复前（11月8日 10:20 的数据）”；点它走同一个 `restore`，于是那一格变成“恢复后的数据”，再点一次又回来（来回切换，不会丢）。
- **经典顺序**：经典列表按 `rowid`（插入先后）排序；备份数组按主键排序。恢复时经典按 `created_at_ms`、再按 `id` 插入，保持原有先后；日课按 `sort_order` 排序不受影响。
- **恢复期间与之后**：整个恢复是 `SerialDatabase` 里的一个事务，之前排队的写入先完成、之后的写入等它结束。恢复只能从设置页（由三个标签页推入）和今日空状态进入，此时不会有记录面板或编辑页同时打开（面板是模态的、编辑页不能进入设置）；恢复会带回备份里的行 ID 与 `row_revision`，所以不能依赖版本号识别旧表单——依靠的是“恢复时没有打开的编辑会话”这一入口约束，计划在页面里不另开新入口。成功后：`appSignals.dataVersion++` 让三个标签页与设置页重读；重新套用外观（`applyColorMode`）与握姿订阅（`gripSideAdapter.sync()`）；套用失败只提示“数据已恢复，外观或握姿设置暂未生效，请重新打开念迹”，不算恢复失败。
- **文件**（审查后修订）：导出用系统文件选择器另存，默认文件名 `念迹备份-2026-11-08.json`；恢复用系统选择器选 `.json`。导出前在页面上提示“备份文件含你的修习记录，未加密，请妥善保管”（产品规划已定）。选择器给的是用户文件 URI，打开时带 `TRUNC` 会先清空原文件，沙箱的 `renameSync` 也不适用于它，所以**不承诺**“写失败不影响已选文件”：一次写入整份文本后读回比较摘要，不一致或写入出错都报“导出没有完成，这个文件可能不完整，请重新导出”，并且不更新“上次导出”。技术设计中“失败不覆盖已有文件”一句按此改写。应用内的“恢复前备份”在沙箱内，用临时文件加 `renameSync` 保证替换完整。
- **确认页**（整页 `restore-confirm`）：备份日期（`exportedAt` 换成本地“2026年11月8日 10:20”）、日课数、记录天数（日记录条数 + 自由选品天数，按“条”说即可：“日课 6 项，记录 1,234 条”）、说明“恢复会替换本机全部念迹数据；恢复前会自动另存当前数据，之后可以还原”，按钮“恢复”（危险色描边）与“取消”。

**执行约定：**（同 C6）代码由 Codex 编写，主会话审查、编译、在真机测试库上核对；页面代码以编译通过为准；`.ts` 写法贴近 ArkTS；不加按 `.ets` 文本匹配实现细节的测试；完整检查 `scripts/check.ps1`；设备测试只跑受影响的套件；修完直接跑，通过就提交（用户 2026-11-08 的授权）。设备上的系统文件选择器属于别的应用，界面测试不驱动它：服务路径用设备测试（经 `BackupStore` 的应用内文件）覆盖，选择器流程手动核对（测试库）。

---

## 文件结构

| 文件 | 职责 |
|---|---|
| `entry/src/main/ets/application/BackupFormat.ts`（新） | 备份头与 payload 的类型、当前格式版本、规范化序列化（键排序、数组按主键排序、无多余空白） |
| `entry/src/main/ets/application/BackupService.ts`（新） | `exportBackup`、`inspect`、`restore`、`saveBeforeRestore`、`lastExport`；解析层校验与事务内业务校验 |
| `entry/src/main/ets/application/BackupPorts.ts`（新） | `Digest`（`sha256Hex(text)`）与 `BackupStore`（`writeUserFile(uri, text)`、`readUserFile(uri)`、`writePending`、`readPending`、`promotePending`、`discardPending`、`readBeforeRestore`）接口 |
| `entry/src/main/ets/domain/DatasetCheck.ts`（新） | 整库一致性核对：经典品目连续、任务与目标版本、记录区间与模式、子任务明细归属、自由选品、顺序锚点；只调用现有规则函数并补缺口 |
| `entry/src/main/ets/application/SettingsService.ts`（改） | 抽出纯函数 `parseSettings(entries)` 与允许的键名，`getSettings` 与恢复共用 |
| `entry/src/main/ets/infrastructure/DeviceDigest.ets`、`FileBackupStore.ets`（新） | 设备实现（cryptoFramework、fileIo；应用内文件在 `filesDir/backups/`） |
| `entry/src/main/ets/infrastructure/AppServices.ets`（改） | 装配 `backups: BackupService`；`appSignals.dataVersion` |
| `entry/src/main/ets/presentation/BackupView.ts`（新） | 确认页摘要文字、“上次导出”文字、解析失败原因对应的提示、默认文件名 |
| `entry/src/main/ets/presentation/Errors.ts`（改） | `BACKUP` 上下文与各错误码提示 |
| `entry/src/main/ets/pages/settings/SettingsPage.ets`（改）、`RestoreConfirmPage.ets`（新）、`pages/Index.ets`（改）、`pages/today/TodayPage.ets`（改） | 设置两行与还原入口、确认页、路由、空状态按钮 |
| `tests/backup-format.test.mjs`、`tests/backup-service.test.mjs`、`tests/presentation-backup.test.mjs`（新）、`tests/support/memory-backup-store.mjs`（新） | 电脑端用例 |
| `entry/src/ohosTest/ets/test/Services.test.ets`（改） | 设备：导出→恢复到新库后统计一致；损坏文件被拒、原数据不变 |

---

### Task 1: 格式与规范化

**Files:** Create `application/BackupFormat.ts`；Test `tests/backup-format.test.mjs`

- [ ] **Step 1: 测试**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalJson, BACKUP_FORMAT, BACKUP_FORMAT_VERSION } from '../entry/src/main/ets/application/BackupFormat.ts';

test('canonical JSON sorts object keys and has no extra whitespace', () => {
  assert.equal(canonicalJson({ b: 1, a: [2, { d: null, c: 'x' }] }), '{"a":[2,{"c":"x","d":null}],"b":1}');
});

test('the same data always serializes to the same text', () => {
  const x = { payload: { tasks: [{ id: 'b' }, { id: 'a' }] } };
  assert.equal(canonicalJson(x), canonicalJson(JSON.parse(JSON.stringify(x))));
});

test('format identity is frozen', () => {
  assert.equal(BACKUP_FORMAT, 'nianji-backup');
  assert.equal(BACKUP_FORMAT_VERSION, 1);
});
```

- [ ] **Step 2: 实现** `canonicalJson(value)`（递归、对象键按 Unicode 码位排序、数组保持给定顺序——按主键排序由导出时的查询 `ORDER BY` 负责）；导出 `BackupHeader`、`BackupPayload`（八个业务数组加 `settings`，字段名与列名一一对应，用 snake_case）类型，以及八张表的映射（数组名 ↔ 表名、列名与类型、可空、主键列）。
- [ ] **Step 3: 与真实结构对齐的测试**：在 `tests/backup-format.test.mjs` 里用 `openPreparedDatabase()` 读每张表的 `PRAGMA table_info`，断言映射里的列集合、类型（INTEGER/TEXT）、可空性与主键列和建表结果完全一致——以后加列忘了改备份会让这条测试失败。
- [ ] **Step 4: `-Quick` 通过。**

### Task 2: 端口与内存实现

- [ ] `application/BackupPorts.ts` 定义 `Digest`、`BackupStore`；`tests/support/memory-backup-store.mjs` 内存实现（可注入写失败）；Node 的 `Digest` 用 `node:crypto` 的 `createHash('sha256')`，放在 `tests/support/fixture.mjs` 的 `openServices()` 里一起装配。

### Task 3: 导出

**Files:** Create `application/BackupService.ts`；Test `tests/backup-service.test.mjs`

- [ ] **Step 1: 测试**（数据一律经现有服务写入）

```js
test('an export contains every table, the settings and a matching digest', async () => {
  const s = await openServices();            // 含 backups
  // 建：一部经、一项带子任务的数量日课（两个目标版本）、一项顺序通读、各若干记录、一天自由选品；改日界为 4、外观为 DARK
  const text = await s.backups.exportBackup('2026-11-08T10:20:00+08:00');
  const backup = JSON.parse(text);
  assert.equal(backup.format, 'nianji-backup');
  assert.equal(backup.payloadHashSha256, sha256(canonicalJson(backup.payload)));
  assert.deepEqual(Object.keys(backup.payload).sort(),
    ['chapters','dailyRecords','freeDays','freeItems','goalVersions','scriptures','settings','subtaskDetails','tasks']);
  assert.deepEqual(backup.payload.settings, { day_start_hour: '4', color_mode: 'DARK' }); // 只含已设置的键
  assert.equal(backup.datasetId, (await s.db.query("SELECT value FROM app_meta WHERE key='dataset_id'"))[0].value);
});

test('exporting records the time but the time is not part of the backup', async () => {
  // exportBackup 后 markExported(at)；lastExport() 返回该时刻；payload.settings 不含 last_export_at
});
```

- [ ] **Step 2: 实现**：在一个事务里按主键顺序读九张表（`SELECT * ... ORDER BY` 主键；复合主键按各列）与 `app_meta` 中的用户设置键（键名列表由 `SettingsService` 导出常量提供，不在备份里再写一份）；组头部、`canonicalJson(payload)` 求摘要、返回 `canonicalJson(整份)`。`markExported(isoTime)` 写 `app_meta.last_export_at`（先 UPDATE 后 INSERT，同 `SettingsService.writeMeta` 的写法；抽成共用函数，不复制）。导出与标记分开：页面在文件写成功后才调 `markExported`。

### Task 4: 解析层校验 `inspect`

- [ ] **测试**：合法备份返回摘要 `{ exportedAt, taskCount, recordCount, scriptureCount }`；以下各被拒且错误码明确——不是 JSON（`BACKUP_NOT_JSON`）、`format` 不对（`BACKUP_NOT_NIANJI`）、版本更新（`BACKUP_TOO_NEW`）、摘要不符（`BACKUP_DAMAGED`）、缺数组或字段类型错（`BACKUP_INVALID`）、主键重复（`BACKUP_INVALID`）。
- [ ] **实现**：逐表的字段规格（名 → `string` / `string|null` / `int` / `int|null`）只定义一处，导出读取与解析校验共用它。

### Task 5: 恢复 `restore`

- [ ] **测试**：
  - 导出 → 在另一个空库 `restore` → 两库的 `StatsService.overview()`、各日 `DayQueryService` 结果、设置、`dataset_id` 相同；经典列表顺序相同。
  - 恢复覆盖已有数据：恢复后原有而备份没有的日课不再存在。
  - 业务层拒绝（各写一条，构造方式：导出后改 JSON 再重算摘要）：记录早于开始日期、子任务键不属于当日目标、顺序锚点冲突、自由选品的品不属于该经、首个目标版本生效日不等于开始日期 → `BACKUP_INCONSISTENT`，原库逐表不变。
  - 数据库约束失败（如 `daily_record.mode` 非法）同样整笔回滚、原库不变（`failingAt` 注入写失败也回滚）。
  - 业务层还要拒绝：经典品目序号不连续或行数与 `chapter_count` 不符（含未被引用的经典）；空的或全零的子任务记录；DIRECT/SEQUENTIAL 记录挂了子任务明细；空的自由选品天；设置值非法（`day_start_hour='99'`、未知外观、旧值 `FIXED_LEFT`）。
  - 接受：日界改晚后按“今天生效”改目标、首个目标版本早于开始日期的数据（用现有服务造出），恢复后与导出前一致。
  - 经典顺序：先建创建时间 2000 的经、再建创建时间 1000 的经（时钟回拨），以及同毫秒创建的两部，往返后列表顺序不变。
  - 恢复前备份：已有一格 A、当前数据 B，导入一份摘要正确但业务不一致的文件 → 被拒，那一格仍是 A、数据仍是 B；成功恢复后那一格是恢复前的数据；暂存文件写失败时不恢复、报 `BACKUP_SAVE_CURRENT_FAILED`。
  - 崩溃补救：留下一个暂存文件，分别模拟“提交未发生”（暂存摘要等于当前数据）与“已提交”（不等）后调用启动补救 `settlePendingSnapshot()`，前者删除暂存、后者替换那一格。
  - 快照与替换之间无插入写入：恢复与一次记录保存同时发起，结果要么记录在快照里、要么在恢复之后保存于新数据上，不会两头都没有。
  - 回滚失败（`SqlRollbackError`，用 `failingAt` 注入）：报 `BACKUP_ROLLBACK_FAILED`，暂存快照保留并升为那一格，提示数据状态需要核对、可以还原。
  - 还原：`restore(readBeforeRestore())` 回到原数据；再还原一次回到恢复后的数据。
  - `last_export_at` 恢复后保持本机原值。
- [ ] **实现**：`restore(text)`：`inspect` → 一个事务：用内部的 `snapshotIn(tx)` 读当前数据（`exportBackup` 也调它）→ 按子先父后删全部业务行（`free_chapter_item`、`free_chapter_day`、`daily_subtask_detail`、`daily_record`、`task_goal_version`、`task`、`scripture_chapter`、`scripture`）、删用户设置键 → 按父先子后插入（经典按 `list_position`）、写设置与 `dataset_id` → `domain/DatasetCheck` 业务校验（读回用现有仓储函数，全部经 `tx`）→ `store.writePending(快照)` → 提交 → `store.promotePending()`。失败时删除暂存；`SqlRollbackError` 时保留暂存并升为那一格。`BackupStore` 相应改为 `writePending`、`promotePending`、`discardPending`、`readPending`、`readBeforeRestore`（Task 2 一并定义）。`AppServices` 启动时调用 `settlePendingSnapshot()`。

### Task 6: 文字与错误提示

- [ ] `presentation/BackupView.ts`：`backupFileName(date)` → `念迹备份-2026-11-08.json`；`lastExportLine(iso | null, today)` → “上次导出：10月15日” / “还没有导出过”；`restoreSummary(summary)` → 确认页的几行；`beforeRestoreLine(iso)` → “还原到恢复前（11月8日 10:20 的数据）”。均有测试。
- [ ] `Errors.ts` 新上下文 `BACKUP`：解析失败、业务不一致、提交前失败、已确认回滚——提示写明原数据未受影响；`BACKUP_ROLLBACK_FAILED` 写“恢复中断，数据可能不完整；恢复前的数据已另存，可在设置里还原”；提交成功后套用设置失败另有提示（见取舍）。兜底只用于确认回滚的失败：“没有完成，原数据没有改动。请重试”。

### Task 7: 设备实现与页面

- [ ] `DeviceDigest`（cryptoFramework `createMd('SHA256')`，UTF-8 编码后求摘要，输出小写十六进制）；`FileBackupStore`（`fileIo.openSync(uri, READ_WRITE|CREATE|TRUNC)` 写、读；应用内一格在 `context.filesDir/backups/`，先写 `.tmp` 再 `renameSync`）。
- [ ] 设置页“数据”组：`settings-export`“导出备份”（小字 `lastExportLine`）→ 先显示一行提示与“继续导出”，再调 `DocumentViewPicker.save({ newFileNames: [backupFileName(today)] })`，写入成功后 `markExported`；`settings-restore`“从备份恢复”（小字“恢复前会自动保存当前数据”）→ `DocumentViewPicker.select({ fileSuffixFilters: ['.json'] })` → 读文本 → `inspect` → 跳确认页；有恢复前备份时下方再出 `settings-undo-restore`“还原到恢复前（…）”。
- [ ] `RestoreConfirmPage`：摘要、说明、`restore-confirm`（恢复）与 `restore-cancel`；进行中禁用并显示“正在恢复…”；成功后 `appSignals.dataVersion++`，弹回设置页并显示“已恢复”；失败就地提示。
- [ ] 今日页空状态补“从备份恢复”（与设置同一流程）。
- [ ] 三页在 `dataVersion` 变化时重读。

### Task 8: 设备用例

- [ ] `Services.test.ets` 加两条：在 ArkData 上经服务建数据 → `exportBackup` → 在一个新建的测试库上 `restore` → 两库统计一致；改坏一个字节的备份 `inspect` 被拒且原库不变。`scripts/device-test.ps1` 的 `$Expected` 加 2。
- [ ] 选择器流程手动核对（测试库）：导出到“下载”、看文件名与内容、从该文件恢复、确认页文字、恢复后三页刷新、“还原到恢复前”来回切换、设置页“上次导出”。

### Task 9: 文档与交付

- [ ] 技术设计：备份与恢复一节补“快照、替换与暂存在同一事务、提交后替换恢复前备份、启动补救”“经典按 `list_position` 插入”“`last_export_at` 为本机元数据不进备份”“业务层校验在 `domain/DatasetCheck`”“头部只接受版本 1，旧版本出现时再写迁移”；导出一句的“失败不覆盖已有文件”改为“写后读回核对，失败提示文件可能不完整”；事实目录的数据集身份一行加写者 `BackupService.restore`；事实目录加 `last_export_at`；规范入口“备份与恢复”改为已实现；平台待核验第 3 项（选择器 URI 权限与写入）按实测改写；I12 守护补测试名。
- [ ] 质量：AC-30～AC-32、AC-35 的守护列填上；工作清单删掉 B4 里已完成的部分与“经典顺序”一句，留 B4b。
- [ ] 完整检查；设备 `ServicesOnArkData`（新增两条）与 `SettingsUi`、`TodayUi` 各一次；通过即提交：`git commit -m "新增手动备份与恢复：导出、校验、整库恢复与恢复前备份、还原；设置页上次导出"`。

---

## 执行偏差

- `BackupService` 按职责拆为 `BackupFormat`（格式与表映射）、`BackupInspect`（解析与逐行校验）、`BackupDataset`（读回数据交给 `domain/DatasetCheck`）与 `BackupService`（导出、恢复编排）。
- 两处 ArkTS 编译错误（无类型的导航参数、无类型的重新抛出）在本机编译时修正。
- 选择器流程在真机测试库上手动核对：导出到“下载”、按扩展名选择、确认页摘要、恢复后设置页“已恢复”与“还原到恢复前”、还原后回到恢复前的数据。
