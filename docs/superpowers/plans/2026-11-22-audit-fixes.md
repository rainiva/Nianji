# 审查问题修复实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 修掉 2026-11-22 两轮全项目审查中核对属实的问题：备份坏文件卡死恢复、统计与卡片的真 bug、只读查询的多余外键检查、测试选择与拦截脚本的漏洞、正式包的测试库入口、反馈服务端的超时与重复提交，四份正式文档的漂移，以及界面偏离已定设计规范的地方。

**进度：** 第一至五批已实施并提交（50d5cbc～3fa5112）。第六批（界面）为 2026-11-22 新增，尚未开始；实施者从第六批做起。

**Architecture:** 不加新模块、不改存储结构与备份格式。每个修复落在问题所属的那一层：规则与判断放 `domain/`、`application/`、`presentation/`（电脑上可测），平台适配只做薄改动。分层与规范入口见[技术设计](../../technical-design.md#分层与规范入口)。

**Tech Stack:** ArkTS（HarmonyOS SDK 26）、ArkData、电脑端 `node --test`（直接导入 `.ts`，真实 SQLite）、设备端 Hypium、服务端 Node.js 20（函数计算）。

**开工前必读：** [AGENTS.md](../../../AGENTS.md)（尤其“完成标准”“硬约束”“按需实现”）、[最小充分回归](../../quality.md#最小充分回归)、[README 常用命令](../../../README.md#常用命令)。ArkTS 不支持解构、对象展开与无类型对象字面量。

---

## 执行规则（实施者必须遵守）

1. **按批次做，一批一次提交。** 批内各任务先写会失败的测试，确认失败，再做最小实现，再确认通过。
2. **电脑端检查**只跑判定脚本选出的：`powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Affected`（含编译）。
3. **设备用例**只跑本计划每批写明的 `套件#用例`，用 `scripts/device-test.ps1 -Target <设备> -Cases "<列表>"`；运行前按 [quality.md 设备端](../../quality.md#最小充分回归)四段说明列出。不跑全量，失败只重跑失败的那条。
4. **提交、推送、安装到手机、部署服务端都要用户明确授权**；没有授权就停在“电脑端通过、等待授权”并报告。
5. 文本文件 UTF-8 无 BOM；`scripts/*.ps1` 只写 ASCII；不写 `_archive/`；工作区可能有其他会话的改动，提交前看 `git status`，只提交本批文件。
6. 每批按 AGENTS“文档跟随改动同步”表判断要不要改文档；本计划在每批末尾已列出。
7. 标 **【先复现】** 的任务是审查里读代码推断、尚未实际证实的：先写测试或实测证明问题存在；证明不了就不改，在报告里写“未复现”。
8. 标 **【已定 Dn】** 的步骤按下表的决定做，不再另行确认。

## 已定的取舍（2026-11-22 用户决定，全部按推荐）

| 编号 | 问题 | 决定 | 没选 |
|---|---|---|---|
| D1 | 恢复前暂存文件读不出来时怎么办 | 改名挪开保留（`before-restore.unreadable.json`），不再拦恢复 | 直接删除 |
| D2 | 写备份文件后是否强制落盘（`fileIo.fsyncSync`） | 做：触发条件是改名后立即断电，后果是快照变空文件，成本每次写多一次落盘 | 不做，只靠 D1 的自愈 |
| D3 | 反馈“已存下但邮件没发出”时 | 服务端改回 202，App 把 202 当“已收到” | 只改 App 提示文案（分不清平台 503） |
| D4 | 限频计数顺序 | 两个计数都读出、都没满才各加一 | 不改 |
| D5 | 正式包是否接受测试库启动参数 | 只有调试构建接受（`BuildProfile.DEBUG`）；当前手机装的也是调试包，行为不变，只影响将来的发布包 | 不改 |

---

## 第一批：备份坏文件自愈（数据安全）

### 任务 1.1 恢复前暂存读不出来时不再拦恢复　【已定 D1、D2】

**问题（已用探针证实）：** `before-restore.pending.json` 为空或残缺时，`BackupService.settleIn` 里 `parseBackup` 抛 `BACKUP_NOT_JSON`。于是：手动恢复、“还原到恢复前”每次都失败，提示把错推给用户选的文件；启动时 `SystemBackup.importIncoming` 第一步就抛错，系统恢复与手机克隆每次启动都重试、都失败、没有提示。

**文件：**
- 改：`entry/src/main/ets/application/BackupPorts.ts`（`BackupStore` 加 `quarantinePending(): Promise<void>`）
- 改：`entry/src/main/ets/application/BackupService.ts`（`settleIn`）
- 改：`entry/src/main/ets/infrastructure/FileBackupStore.ets`（实现 `quarantinePending`；D2 时 `writeComplete` 关闭前 `fileIo.fsyncSync(file.fd)`）
- 改：`tests/support/memory-backup-store.mjs`（加 `quarantined` 字段与方法）
- 测：`tests/backup-service.test.mjs`、`tests/system-backup.test.mjs`

- [ ] **写失败测试**（`backup-service.test.mjs`）：`backupStore.pending` 设为 `''` 与 `text.slice(0, 100)` 两种，分别断言 `restore(text)` 成功、`settlePendingSnapshot()` 不抛错、坏内容已挪到 `quarantined`、`before` 不变。
- [ ] **写失败测试**（`system-backup.test.mjs`）：暂存为空时 `importIncoming()` 照常导入 incoming 并写成功提示。
- [ ] 跑测试，确认失败（当前报 `BACKUP_NOT_JSON`）。
- [ ] **实现**：`settleIn` 里只对暂存的 `parseBackup` 捕获 `RuleViolation`，捕获到就 `quarantinePending()` 后返回；当前数据的快照解析失败仍照常抛出。`FileBackupStore.quarantinePending` 用 `renameSync(pending, unreadable)`。
- [ ] D2：`FileBackupStore.writeComplete` 在 `closeSync` 前 `fsyncSync`。
- [ ] 跑测试，确认通过。

### 任务 1.2 系统备份的旧导出坏了也要能被覆盖

**问题（读代码确认）：** `SystemBackup.refreshExport` 对旧的 `system-backup/nianji-backup.json` 先 `inspect(old)`，旧文件损坏时直接抛错返回，之后永远不再发布新快照。

**文件：** 改 `entry/src/main/ets/application/SystemBackup.ts`；按 D2 改 `entry/src/main/ets/infrastructure/SystemBackupDir.ets`（写临时文件后 `fsyncSync`）；测 `tests/system-backup.test.mjs`。

- [ ] **写失败测试**：假文件端口的旧导出设为 `''`，断言 `refreshExport()` 不抛错并写入新导出。
- [ ] **实现**：`inspect(old)` 或解析头部失败时视为“与当前不同”，照常 `writeExport(text)`。
- [ ] 跑测试，确认通过。

### 任务 1.3 系统恢复的内容错误不再被当成环境问题

**问题（读代码确认）：** `BackupService.restoreOne` 把非 `RuleViolation` 的错误（如提交前外键检查或唯一约束抛的 `SqlConstraintError`）包成 `BACKUP_RESTORE_FAILED`；`SystemBackup.importIncoming` 只把 `CONTENT_ERRORS` 当内容问题，其余重抛，于是同一份坏的 incoming 每次启动都整库替换一次再回滚。另外 `parseBackup` 对 payload 递归 `canonicalJson`，层级极深的 JSON 会抛 `RangeError`，同样不属于 `RuleViolation`。

**文件：** 改 `entry/src/main/ets/application/BackupService.ts`、`entry/src/main/ets/application/BackupInspect.ts`；测 `tests/backup-service.test.mjs`、`tests/system-backup.test.mjs`。

- [ ] **写失败测试**：构造一份通过 `inspect` 但插入时违反唯一约束的备份（两行 `daily_record` 同 `task_id + local_date`，重算摘要）；断言 `restore` 抛 `BACKUP_INCONSISTENT`；`importIncoming` 把它记为内容问题（incoming 改名为 failed、写 CONTENT 提示）。若构造时发现 `inspect` 已拦下，改用其他能过 `inspect` 的约束；都构造不出就在报告写明，只做下一条。
- [ ] **写失败测试**：payload 某字段嵌套 10 万层数组，`inspect` 抛 `BACKUP_INVALID` 而不是 `RangeError`。
- [ ] **实现**：`restoreOne` 中 `SqlConstraintError` 映射为 `BACKUP_INCONSISTENT`；`parseBackup` 里 `canonicalJson(payload)` 包一层，`RangeError` 映射为 `BACKUP_INVALID`。
- [ ] 跑测试，确认通过。

### 第一批验证与收尾

- [ ] `check.ps1 -Affected` 通过。
- [ ] 设备用例（安装需授权）：`ServicesOnArkData#backupFileRoundTripRestoresOverviewIntoFreshDatabase`、`ServicesOnArkData#systemBackupPublishesAndRestoresIntoFreshDatabase`、`ServicesOnArkData#backupInspectRejectsOneChangedByteWithoutChangingAnyDatabaseRow`。理由：改了真机文件端口（改名、可能的落盘），要证明导出、恢复、拒收在 ArkData 与真实文件系统上仍成立。不选界面套件：界面路径没变。
- [ ] 文档：[技术设计·备份与恢复](../../technical-design.md#备份与恢复)补“暂存读不出来时挪开保留（或删除），不拦恢复；旧系统导出读不出来时直接覆盖；约束错误按内容问题处理”。
- [ ] 提交（需授权）。

---

## 第二批：统计、卡片的真 bug 与只读查询

### 任务 2.1 各品次数表的行键不唯一

**问题（读代码确认）：** `pages/stats/StatsDetailParts.ets` 的 `ForEach` 键是 `row.ordinal`；品没改过名时（标题就是“第N品”）`StatsSections` 把 `ordinal` 置为 `''`，整表键全相同；键也不含次数，次数变了行不重画（同类坑见技术设计“矢量图形”一条）。

**文件：** 改 `entry/src/main/ets/presentation/StatsSections.ts`（导出 `chapterRowKey(row, index)`）、`entry/src/main/ets/pages/stats/StatsDetailParts.ets`（改用它）；测 `tests/presentation-stats-details.test.mjs`；设备 `entry/src/ohosTest/ets/test/StatsUi.test.ets` 新增一条。

- [ ] **写失败测试**（电脑端）：默认品名的 28 品经，所有行的 `chapterRowKey` 互不相同；同一行次数变化后键也变化。
- [ ] **实现**：键 = 序号 + `ordinal` + `title` + 四个数。页面只调用。
- [ ] **新增设备用例** `StatsUi#defaultNamedChaptersAllShowInTable`：造一部品名全为默认的经，记两品自由选品，打开它的次数表，断言每一行都在且数字正确。先在改前跑一次确认它失败（若改前也通过，说明平台对重复键容忍，保留用例、在报告里写明）。

### 任务 2.2 卡片确认倒计时按卡片管理；中卡行键带上名称

**问题（读代码确认）：** `formability/TodayFormAbility.ets` 的 `confirm` 每次新起一个 3 秒定时器、从不取消：3 秒内先点 A 再点 B，A 的定时器到点会把 B 的确认态提前清掉；`onRemoveForm` 也不清理。`widget/pages/TodayMediumCard.ets` 行键不含 `row.name`，改名后卡片上名称可能不更新。

**文件：** 改 `TodayFormAbility.ets`、`TodayMediumCard.ets`、`entry/src/main/ets/presentation/WidgetView.ts`（导出 `widgetRowKey(row, confirmTaskId)`）；测 `tests/presentation-widget.test.mjs`。

- [ ] **写失败测试**：`widgetRowKey` 在名称、数值、后缀、按钮文字、是否待确认任一变化时都变化。
- [ ] **实现**：中卡键改用 `widgetRowKey`；卡片扩展用 `Map<string, number>` 按 `formId` 记定时器，新的确认先 `clearTimeout` 旧的，`onRemoveForm` 清掉。
- [ ] 手动核对（交给用户，第一下不写入）：中卡上先点 A 的“记 N”，1 秒内点 B 的“记 N”，B 的“再点一下确认”应完整停留 3 秒。

### 任务 2.3 卡片“该不该写”的判断移到展示层并补测试

**问题：** 卡片第二下写入前的判断（卡片上的日子仍是今天、那项仍是“按目标记录”）写在 `infrastructure/AppServices.ets` 的 `recordTargetFromCard`，电脑上测不了，至今无测试。

**文件：** 改 `presentation/WidgetView.ts`（导出纯函数 `cardRecordTask(today, cardDate, view, taskId): DayTask | null`）、`infrastructure/AppServices.ets`（只调用它）；测 `tests/presentation-widget.test.mjs`。

- [ ] **写测试**：返回 null 的情况：日期不同、找不到那项、已记录、已归档（视图里没有）、顺序通读、没设目标；返回那项：今天、未记录、设了目标。
- [ ] **实现**：行为不变，只搬位置。
- [ ] 设备：不跑（行为不变，call 事件无法自动化）；编译通过即可。真机点两下会写进正式库，留给用户自己点。

### 任务 2.4 只读事务跳过全库外键检查　【先复现：耗时】

**问题（读代码确认）：** `infrastructure/RdbDatabase.ets` 的 `read()` 直接走 `transaction()`，后者每次在提交前跑全库 `PRAGMA foreign_key_check`；`StatsService.overview` 等纯读也走 `transaction()`。没有写入的事务不可能产生新的外键违规，这次检查是多余的；很可能就是[工作清单](../../work.md)统计读取里约 230 毫秒去向未测的部分。

**文件：** 改 `RdbDatabase.ets`（`transaction` 里给 executor 的 `run`/`update` 记“写过”，只有写过才 `assertNoForeignKeyViolations`）；设备 `entry/src/ohosTest/ets/test/Database.test.ets` 新增一条。

- [ ] **先测耗时**：用临时设备用例（不入库）按工作清单第 3 项的数据量造数，测 `StatsService.overview()` 五次取中位数，记下改前数值。
- [ ] **新增设备用例** `ArkDataVerification#readOnlyTransactionSkipsTheForeignKeyCheckButWritesStillDo`：只读事务里能读；写事务里插孤儿记录仍在提交时被拒、整笔回滚。
- [ ] **实现**，再用同一临时用例测改后数值。
- [ ] 设备用例：`ArkDataVerification#foreignKeysAreEnforcedInsideTransactions`、`ArkDataVerification#failedTransactionRollsBackAndRethrowsOriginalError`、`ArkDataVerification#readOnlyConnectionReadsTheCardAndRefusesAnotherSchema`、新用例。理由：改的是存储底座的事务提交路径，要证明写入仍受外键保护、回滚不变。
- [ ] 按 AGENTS，存储底座改动的设备测试范围可以全量：执行前向用户说明，由用户决定是否追加全量。

### 第二批验证与收尾

- [ ] `check.ps1 -Affected` 通过。
- [ ] 设备用例（安装需授权）：任务 2.1 新用例、`StatsUi#statsShowsSequentialRoundAndChapterTable`、`StatsUi#fixedOnlyScriptureOpensItsChapterTableFromTheList`（次数表页换了键）；任务 2.4 所列四条；截图 `ShotsUi#statsTable`（默认与最大字号）。
- [ ] 文档：技术设计“桌面卡片”一行写上 `cardRecordTask`；“事务与幂等”补“没有写入的事务不做提交前外键检查”；工作清单第 3 项写入改后耗时，第 13 项删去“未跑测试”。
- [ ] 提交（需授权）。

---

## 第三批：测试选择、拦截脚本与字体覆盖

### 任务 3.1 判定脚本不再吞掉只改空格的改动

**问题（读代码确认）：** `scripts/affected.mjs` 第 32、43 行用 `git diff -w`，把 `"7/28 品"` 改成 `"7 / 28 品"` 这类改动判为无改动，测试与编译都不跑。

- [ ] **写失败测试**（`tests/affected.test.mjs`，沿用已有的临时 Git 仓库用例写法）：只在字符串里加空格的改动，`gitChanges` 能列出该文件和行号。
- [ ] **实现**：两处 `-w` 换成 `--ignore-cr-at-eol`（只忽略行尾回车，保留其余空白变化）。
- [ ] 跑 `tests/affected.test.mjs`、`tests/impact-git.test.mjs`。

### 任务 3.2 判定脚本的另外三处疑点　【先复现】

审查称：动态变量 `import()` 让 `system-backup`、`presentation-font-prefs`、`history-ui-dates` 三个测试逃出依赖图；测试包编译只看一层导入，`ohosTest` 间接依赖的约 27 个文件改动时漏判 `compile.test`；`scripts/stale-haps.mjs` 删除源文件后不判定为旧包。

- [ ] 每项先在 `tests/affected.test.mjs` 或 `tests/stale-haps.test.mjs` 写一条用例重现；重现了再修，修法分别为：把这些测试的动态导入目标登记进扫描、`compile.test` 按传递闭包算、比较时纳入源目录自身的修改时间或文件清单。
- [ ] 重现不了的写进报告，不改。

### 任务 3.3 拦截钩子：空 `-Cases` 也要审批

**问题（读代码确认）：** `scripts/hooks/agent-guard.mjs` 只检查命令里有没有 `-Cases`；`device-test.ps1` 把空值当全量，`-Cases ""` 因此绕过全量审批。审查另称 `hdc -l 3 -t X uninstall ...` 与带引号的 `-t "a b"` 能绕过卸载拦截　【先复现】。

- [ ] **写失败测试**（`tests/agent-guard.test.mjs`）：`-Cases ""`、`-Cases ''`、`-Cases:""` 返回“需确认”；两种 hdc 写法返回“拒绝”（先确认当前确实放行）。
- [ ] **实现**：`-Cases` 后取到的值为空即按未带处理；hdc 前置选项循环剥离所有已知选项（含带引号的值）。

### 任务 3.4 字体覆盖检查纳入 `domain/`

**问题（字体文件已查）：** `tests/font-coverage.test.mjs` 与 `品牌/subset_font.py` 只扫 `presentation/`、`pages/`；`domain/Observances.ts` 里“涅槃”的“槃”不在楷体子集里。眼下纪念日名称用系统字体，看不出；内置名单将来进楷体显示就会缺字。

- [ ] 测试的 `SOURCES` 加 `entry/src/main/ets/domain` 与 `entry/src/main/ets/widget`，确认因“槃”失败。
- [ ] 脚本同样加这两个目录，运行 `python 品牌/subset_font.py` 重新生成子集（字体原件已在 `品牌/字体/`），测试通过。

### 第三批验证与收尾

- [ ] `check.ps1 -Affected` 通过。设备：不跑（只改电脑端脚本与字体子集；子集只多一个字，字体页截图不变）。
- [ ] 文档：README“自动拦截”表与“常用命令”如有语义变化同步；[质量与验收·最小充分回归](../../quality.md#最小充分回归)如有判定规则变化同步。
- [ ] 提交（需授权）。

---

## 第四批：正式包入口与反馈服务端

### 任务 4.1 测试库参数只在调试构建接受　【已定 D5】

**问题（读代码确认）：** `EntryAbility` 是 `exported: true`，`onCreate` 无条件读 `nianji.uitestDatabase`；同机其他应用带这个参数启动念迹，就能让念迹打开一个空白测试库（原数据不丢，但用户以为记录没了，新记的也不进系统备份）。

**文件：** 改 `application/DatabaseSetup.ts`（`databaseNameFor(requested, allowTestDatabase: boolean)`）、`entryability/EntryAbility.ets`（传 `BuildProfile.DEBUG`；导入方式按 hvigor 生成的 `BuildProfile` 核对）；测 `tests/database-setup.test.mjs`。

- [ ] **写失败测试**：`allowTestDatabase` 为 false 时，合规的测试库名也返回正式库名；为 true 时行为同现在。
- [ ] **实现**，编译通过。
- [ ] 设备：`TodayUi` 的第一条用例即可，证明调试包下测试库参数仍生效、界面测试不会写到正式库。
- [ ] 文档：技术设计“事实目录”或平台说明里写一句“只有调试构建接受测试库参数”。

### 任务 4.2 反馈服务端：邮件超时、202、限频　【已定 D3、D4】

**文件：** 改 `server/feedback/aliyun.mjs`、`server/feedback/handler.mjs`、`entry/src/main/ets/presentation/Feedback.ts`；测 `tests/feedback-server.test.mjs`、`tests/presentation-feedback.test.mjs`、`tests/feedback-limits.test.mjs`。

- [ ] **SMTP 超时**（读代码确认未设）：`createTransport` 加 `connectionTimeout`、`greetingTimeout`、`socketTimeout`，总和小于函数超时 60 秒（如各 10、10、20 秒）。测试经 `realDeps` 的 `makeSmtp` 注入，断言配置里有这三项。
- [ ] **D3**：发信失败返回 202（已存下）；App `sendOutcome` 把 202 视为 `OK`。测试两端各一条。
- [ ] **D4**：`handleFeedback` 先读两个计数、都没满再各加一；被总量挡下的不占 IP 次数。`limiter` 接口相应拆成 `peek`/`take` 或一次 `takeBoth`，测试覆盖“总量满时 IP 计数不变”。
- [ ] **依赖**　【先复现】：在 `server/feedback` 运行 `npm audit`；确有 nodemailer 告警时升级到修复版本（属于升级已有依赖，仍需在报告里写明版本变化），跑服务端测试。
- [ ] **部署需用户授权**：按 README“反馈服务”重新打包上传；未获授权就停在电脑端通过。

### 任务 4.3 截图压缩的资源释放　【先复现】

审查称 `infrastructure/ShotCompressor.ets` 里打开文件、建图片源、建打包器在 `try` 外，前一个释放失败会跳过后一个；长条图缩放可能算出 0。

- [ ] 读代码核对；属实时改为每个资源各自 `try/finally` 释放，`fitWithin` 结果至少为 1。编译通过。设备：`SettingsUi` 没有选截图的用例，不跑；请用户在测试库里手动选一张长截图，看缩略图正常即可，不必发送（发送会真的联网提交）。

### 第四批验证与收尾

- [ ] `check.ps1 -Affected` 通过；设备用例按各任务所列。
- [ ] 文档：ADR-031 补“发信失败回 202，App 视为已收到；SMTP 设超时”；README“反馈服务”同步部署说明（如有变化）。
- [ ] 提交（需授权）；部署（需授权）。

---

## 第五批：文档对齐（不改代码）

按 AGENTS“文档写法”，只写当前有效的事实；数值以源码为准，不抄。

- [ ] `docs/technical-design.md`
  - 第 7 行“尚无业务页面”改写为当前形态。
  - “分层与规范入口”里“单进程”改为“应用一个进程；桌面卡片扩展在单独的卡片进程，只读（ADR-032）”。
  - “事务与幂等”表“删除任务”一行与“目标、基线…·删除”一致（日记录与子项明细、目标版本、长期目标历史，最后任务）。
  - “数据模型”表补 `task_long_goal_history`。
  - “备份与恢复”的 JSON 示例版本号改为占位、补 `longGoalHistory`；`settings` 不逐项列举，改为“`SETTING_KEYS` 所列的用户设置”。
  - I19 的 `taskRules.ts` 改为 `TaskRules.ts`。
  - ADR 表 025 之后的倒序（033→026）改为升序。
- [ ] `docs/work.md`
  - 第 14 项去掉“未提交”，只留“开关关掉后的样子没看”。
  - 编号重排（补上跳掉的 10）。
  - “整页页头在 13 个页面各写一份”改为实际数目（核对后应为 14）。
  - 第 5 项截图套件的屏数与“深色未截”按 `ShotsUi.test.ets` 当前内容改。
  - 删除前四批已修复的条目；新发现、未修的（如第二批 2.4 改后仍超线）按实际写。
- [ ] `docs/product.md`
  - “后续版本·试用期间”里已实现的“农历日期与斋日标记”“桌面卡片”两条删去（规则已在正文）。
  - “农历与斋日”里“只标在正月份，闰月不重复”改为“闰月不重复标，只标在非闰的那个月”。
- [ ] `docs/quality.md`：AC-23、27、35、37 的“待实现”指测试尚未写，改为“待补测试”，并在工作清单登记；验收用例编号顺序若要整理，只调顺序、不改编号。
- [ ] `check.ps1 -Affected`（文档检查）通过；提交（需授权）。

---

## 第六批：界面偏离已定规范的地方

来源是 2026-11-22 的视觉层级审查。只收**代码偏离了[设计规范](../../design/README.md)或已定设计稿**的条目；属于口味、要用户看草图再定的，列在本批末尾，不做。下面各处都是规范定稿（2026-11-16）之前写的，`git log` 里没有后来有意调成这样的记录。

**改界面前必做：** 按[设计规范](../../design/README.md)开头的说明，色值与字号只用 `color.json` 与 `Theme.ets` 里已有的名称，不新增数值；按钮、提示条、页头等能复用 `pages/form/FormParts.ets` 里现成组件的就复用。界面上的判断（哪个按钮是主按钮、大字号下怎么排）按 ADR-023 放进 `presentation/`，在电脑上测。

### 任务 6.1 影响预览的主次按钮统一

**问题：** 设计稿 `docs/design/sheet-impact.html` 里，需要重新确认时实心给“返回修改”、“确认调整记录”为描边。顺序面板（`pages/today/SequenceSheet.ets`）照此做了，但不需要重新确认、按钮写“保存”时实心仍给了“返回修改”；编辑页改使用前进度（`pages/task/TaskEditPage.ets` 的影响预览）整个反了，实心给了“确认调整”。

**规则（写进设计规范）：** 需要重新确认时，“返回修改”实心、确认为描边；不需要重新确认时，“保存”实心、“返回修改”为无边文字按钮。左右位置仍按握姿（“返回修改”在拇指侧），不变。

- [ ] **写失败测试**（`tests/presentation-sequence-panel.test.mjs` 或新建 `tests/presentation-impact-actions.test.mjs`）：`presentation/` 新增 `impactActions(needsReaffirmation)`，返回两个按钮的文案与哪个是主按钮；两种情况各断言一次。
- [ ] **实现**：两处页面都按它决定样式；实心用 `ink_fill` + `on_ink`，描边用 `ink` 细边 + `ink` 字。新建 `.ts` 时在 `scripts/impact-map.mjs` 登记类别。
- [ ] 设备：`HistoryUi#editingAnOldSequentialDayAsksToReaffirmAndCanSwitchToFree`、`HistoryUi#confirmingTheImpactRewritesLaterStarts`、`AccessUi#largeTextKeepsActionsReachable`（这三条按 `impact-confirm`/`impact-back` 找按钮，证明换样式后仍点得到、行为不变）。编辑页改使用前进度没有设备用例，请用户手动看一次。

### 任务 6.2 影响预览按设计稿还原层次

**问题：** 设计稿有：楷体小标题“这次修改会改变之后的品目”，“之后 **1 天** 推定读到的品目会变”里天数加粗，“所改”为 `ink` 细边小胶囊，部数与进度放在纸色底块里、关键数字加粗，警示语单独一段。`pages/record/ImpactPreview.ets` 全部写成同字号、同颜色的 `FS_BODY` 正文。

- [ ] **写失败测试**（`tests/presentation-sequence-panel.test.mjs`，被测的是 `presentation/SequencePanel.ts` 的 `impactView`）：标题、导语里的加粗片段、部数块里的加粗片段以 `TextPart` 片段给出（与今日页 `summaryParts` 同一写法），读屏整句不变。
- [ ] **实现**：页面按设计稿摆放；小标题用 `FS_SECTION` 与标题字体，部数块用 `paper` 底、`RADIUS_FIELD`；大字号下表格已有的“一条一块”排法不动。
- [ ] 截图：`ShotsUi` 目前没有影响预览这一屏（见[工作清单](../../work.md)截图缺口）。新增 `ShotsUi#sequenceImpact`：造一条之后还有日子的顺序记录，改段数打开影响预览后截图，默认与最大字号各一张。

### 任务 6.3 各品次数表在大字号下改为一条一块

**问题：** `pages/stats/StatsDetailParts.ets` 的 `StatsChapterRow` 四列各写死 `13%` 宽，过阈值不换排法，违反大字号通用规则第 1 条“多列表格过阈值改为一条一块”。

- [ ] **写失败测试**（`tests/presentation-stats-details.test.mjs`）：`StatsSections` 为每行再给一份大字号用的分段文字（如“顺序 3 · 固定 0 · 自由 2 · 合计 5”），按通用规则第 4 条分段。
- [ ] **实现**：`stackedAt` 时名称一行、分段文字一行（用现有 `SegmentLine`），表头隐藏；默认字号不变。
- [ ] 截图：`ShotsUi#statsTable`（默认与最大字号）。

### 任务 6.4 历史页星期名改用文字色

**问题：** `pages/history/DateStrip.ets` 星期表头用 `control`（规范里是输入框边框与开关关闭色，不是文字色）。

- [ ] **实现**：星期表头改 `muted`。未来日期的禁用样子不在本任务里改。
- [ ] 截图：`ShotsUi#history`（默认与最大字号）。

### 任务 6.5 自由选品面板的保存失败用统一的失败提示条

**问题：** 规范“加载失败：提示条底、警示图标、正文说明与灰绿字‘重试’”。数量与顺序面板都这样做了，`pages/today/FreeSheet.ets` 的失败只有一行 `danger` 红字加重试。

- [ ] **实现**：改用 `FormParts.ets` 的 `LoadFailure`（与另两个面板同样的参数与淡入）。
- [ ] **守护**：在已有的界面源码检查（如 `tests/free-sheet-ui.test.mjs`）里加一条：三个面板的失败都经 `LoadFailure` 显示。
- [ ] 设备：保存失败无法在设备上按需制造，只编译、靠代码审阅；报告里写明“未上机看”。

### 任务 6.6 数量面板的输入框与面板同底

**问题：** 规范“输入框：与所在底色同底（不铺 `surface`），只靠细边区分；平时 `control` 0.5 细边”。`pages/today/RecordSheet.ets` 面板是 `surface` 底，大数字输入行与分项输入框却铺了 `paper` 底。

- [ ] **实现**：这两处底色改为透明，细边按规范（平时 0.5 `control`，聚焦 1 `ink`）；顺带核对同面板单位快捷项未选中时的边框是否为 0.5，不是就改。
- [ ] 截图：`ShotsUi#recordSheet`（默认与最大字号）。

### 任务 6.7 分组标题统一为灰色小字

**问题：** 规范“分组标题为灰色小字”（设置页、纪念日页都是 `FS_NOTE` `muted`）。`pages/settings/FontPage.ets` 的“字体样式”“字体大小”用了 `FS_SECTION` 楷体正文色，与同页页名同级；`pages/task/TaskManagePage.ets` 的“已归档”用了 `FS_SECTION` 楷体。

- [ ] **实现**：三处改为 `FS_NOTE` `muted` 系统字体，上下间距沿用设置页分组标题的写法。
- [ ] 截图：`ShotsUi#settingsFont`、`ShotsUi#taskManage`（默认与最大字号）。

### 任务 6.8 补齐整行的按下反馈

**问题：** 规范“整行可点处按下铺 `press_wash` 淡墨圆角底”。日界时间页每个钟点的行（`pages/settings/DayStartPage.ets`）、字体页的样式与字号选项行（`FontPage.ets`）、关于页的“字体许可”行（`AboutPage.ets`）都可点却没有按下反馈。

- [ ] **实现**：前两处套用 `pressFeedback`（写法同设置页链接行，含左右外扩与负外边距抵消）；关于页那一行直接改用 `LinkRow`。
- [ ] **守护**：若已有检查“可点整行带按下反馈”的源码测试，把这三个文件纳入；没有就不新建（按下状态截图拍不到，靠代码审阅）。

### 任务 6.9 反馈页“添加”格的加号改用线条图标

**问题：** 规范“‘＋ 添加’格……加号沿用线条图标”；`pages/settings/FeedbackPage.ets` 用的是文字“＋”。

- [ ] **实现**：改用 `Icon` + `ICON_PLUS`，尺寸 `OUTLINE_ICON_SIZE`，颜色 `ink`；“添加”二字不变，仍分两行。
- [ ] 截图：`ShotsUi#feedback`（默认与最大字号）。

### 任务 6.10 固定品“选择经典与品”未选时用灰色

**问题：** `pages/task/FixedTaskFields.ets` 未选时提示文字用正文色，看上去像已填的值；顺序通读的同类入口（`SequenceTaskFields.ets`）用 `muted`。

- [ ] **实现**：未选时 `muted`，选了之后正文色。
- [ ] 截图：`ShotsUi#taskForm` 只截数量日课，不覆盖固定品；请用户手动看一次。

### 任务 6.11 抽出共用整页页头，页名加大字号上限

**问题：** 规范“页面大标题……按 `TextScale.ts` 的上限放大，单行，放不下就缩小”。带返回箭头的整页里只有统计详情等少数页给页名加了 `maxFontScale(CHROME_MAX_FONT_SCALE)`、`maxLines(1)`、`minFontSize`；设置、新建与编辑日课、日课管理、经典、日界、字体、反馈、关于、字体许可、恢复确认、纪念日等页都没有。页头本身在这些页里各写一份（[工作清单](../../work.md)已登记）。

- [ ] **实现**：在 `pages/form/` 新建一个整页页头组件（返回箭头贴边、楷体页名、可选的右侧内容、纸色底），页名带上述上限；各整页改用它，只传页名、返回动作与右侧内容。不改页头的视觉。在 `scripts/impact-map.mjs` 登记新文件类别。
- [ ] **守护**：加一条源码检查：带返回箭头的整页都使用这个组件（或至少页名都带 `CHROME_MAX_FONT_SCALE`）。
- [ ] 截图：所有带返回页头的屏，即 `ShotsUi#settings`、`settingsDayStart`、`settingsFont`、`feedback`、`about`、`backup`、`scripture`、`taskForm`、`taskManage`、`memorials`、`statsDetail`、`statsTable`、`statsArchived`（默认与最大字号）。理由：每一屏的页头都换成了新组件。
- [ ] 完成后删去工作清单里“整页页头在各页各写一份”那一条。

### 任务 6.12 编辑页只读字段左缘缩进　【先复现】

审查称编辑日课时“经典”“经与品”去掉边框后仍保留 14 的左内边距，只读的经名比上方标签缩进一截。

- [ ] 读 `CountTaskFields.ets`、`FixedTaskFields.ets`、`SequenceTaskFields.ets` 的编辑态写法核对；属实就在编辑态把左右内边距归零（或改用规范的只读提示样式：`muted` 字加左侧 2vp `control` 竖线，二选一时用前者，改动更小）。编辑页没有截图，请用户手动看一次。

### 第六批验证与收尾

- [ ] `check.ps1 -Affected` 通过。
- [ ] 设备用例与截图按各任务所列合并成一次运行（`-Cases` 逐条列出，截图组最后），安装需授权；手机须亮屏解锁。
- [ ] 文档：[设计规范](../../design/README.md)的“影响预览”写上 6.1 的主次规则，“页头”写上共用组件与字号上限，“链接行”里“分组标题为灰色小字”补上字体页与日课管理页；[工作清单](../../work.md)删去已修的页头条目、截图缺口里补上新增的 `sequenceImpact`。
- [ ] 提交（需授权）。

### 本批不做、需用户看草图再定的视觉条目

这些不是偏离已定规范，而是口味取舍；要做时先画对比草图请用户选，不在本批实施：

| 条目 | 说明 |
|---|---|
| 统计详情：沙堆说明夹在图与总数之间 | 动线建议，设计稿未规定 |
| 统计详情：“设定新目标”只是一行文字 | 是否改为空心胶囊 |
| 统计详情：已归档整页发灰 | 是否名称与数值恢复正文色 |
| 各品次数表：零值是否变灰或写“—” | 降噪建议 |
| 统计总览与次数表合计用 `Bold` | 是否统一为 `Medium` |
| 三个记录面板页头顺序（日期在上还是标题在上） | 自由选品与另两个相反，设计稿 `sheet-free.html` 为准时先核对 |
| 面板主按钮的禁用样子 | 数量面板退灰，另两个仍是实心绿；是否统一 |
| 表单里的选择入口不带箭头 | 是否加右箭头区分于输入框 |
| 今日空状态说明用 `FS_VALUE` 正文色 | 是否降为 `FS_BODY` `muted` |
| 日界时间页分组留白与分隔线 | 版面建议 |
| 历史页“补记”胶囊偏紧 | 规范只要求“小胶囊” |
| 历史页周条底边加细线 | 规范只要求固定区铺纸色 |
| 历史页当日概览数字加粗、自由选品行与今日页同样式 | 一致性建议 |
| 历史页未来日期的禁用颜色 | 禁用态对比度，WCAG 不强制 |

---

## 不修的条目（审查提过，核对后不做）

| 条目 | 理由 |
|---|---|
| 顺序确认在内容相同时跳过版本检查 | 技术设计明文规定：内容相同的确认直接成功，是有意设计 |
| 极大基线导致统计溢出 | 要填到千万亿级才触发；输入框与正常使用到不了 |
| 记录面板键盘监听泄漏 | 只在几毫秒内关面板才发生 |
| 反馈发送锁死页面 | `sendFeedback` 自己已吞错、只返回状态码 |
| 归档退场动画读到空行崩溃 | 真机归档用例一直通过；以后真机复现再修 |
| 每次多几条设置查询、日期条重复计算等微性能 | 数据量小、收益小；统计耗时以 2.4 的实测为准 |
| 统计列表加分隔线、今日页头加细线、未记录行去“未记录” | 用户 2026-11-22 看草图后选定保持现状，见[设计规范](../../design/README.md) |
| 测试库下点卡片写进测试库 | 只影响开发自测 |

## 完成定义

- 六批各自电脑端检查通过，所列设备用例与截图通过或写明未获授权。
- 每个【先复现】任务都写明“已复现并修复”或“未复现、未改”。
- 文档按各批收尾与第五批同步完毕。
- 第六批的截图由用户过目；需要用户手动看的几处在报告里逐条列出。
- 最终报告按 AGENTS：先结论与对用户的影响，再细节；电脑上的结果与真机结果分开写；列出未验证的部分。
