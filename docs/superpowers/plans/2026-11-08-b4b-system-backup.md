# 计划 B4b：接入系统备份与手机克隆 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 系统“备份和恢复”或“手机克隆”时，念迹的数据随之备份与恢复：系统备份的是一份与手动备份格式相同的导出文件；恢复后念迹下次启动时按 B4a 的同一套校验整库导入。

**Architecture（审查后改定）：** 备份扩展**不打开数据库**，只搬文件。
- **备份侧**（二审修订）：应用自己“发布”一份导出 `system-backup/nianji-backup.json`：在备份范围**之外**的 `system-staging/` 写临时文件，写完再 `renameSync` 进 `system-backup/`，备份目录里永远只有完整文件。发布时机：启动时、每次退到后台时、以及前台每次保存成功后约 5 秒（多次保存合并为一次）；只有当前数据的 payload 摘要与已发布文件不同才发布。扩展的 `onBackupEx` 不碰数据库也不等应用，直接返回成功——**系统备份拿到的是“最近一次成功发布的快照”**：正常情况下包含几秒前之前保存的全部内容；若发布失败或被打断，就是上一次的快照。这一点写进技术设计，不承诺“退到后台即最新”。
- **恢复侧**（二审修订）：`fullBackupOnly: true`，系统把恢复的文件解压到扩展上下文的 `backupDir` 下的 `restore/` 临时目录（不覆盖本机的日常发布文件）。`onRestoreEx` 只在这个临时目录里（有限深度）找名为 `nianji-backup.json` 的文件，复制为 `system-restore/incoming.json`（先写临时再改名）；临时目录里没有就什么也不做——**只认本次恢复带来的文件**，绝不从日常发布路径推断。念迹下次启动时，在服务交给页面之前处理 `incoming.json`（见下面“启动导入”）。
- 这样数据库只被应用进程读写，B4a 的单进程保障（排队事务、恢复前备份、启动补救、入口约束）原样成立。扩展只写 `system-restore/`，应用只发布 `system-backup/`，两者不写同一个文件。
- **启动导入**（二审修订）：正式库启动时，`open()` 依次：① **等待** `settlePendingSnapshot()`——失败则本次不导入、保留 `incoming.json`、记日志，下次启动再试；② 处理 `incoming.json`：
  - 摘要与当前数据相同：视为“已恢复（或本就相同）”，若还没有待显示的提示就写一条“已恢复”，再删除文件（覆盖“提交后、写提示前”中断的情形）；
  - 不同：`restore`；按结果分四类——**成功**（含 `BACKUP_PROMOTE_FAILED`：数据已恢复，提示里附 `Errors.ts` 的说明）→ 写提示后删除文件；**内容问题**（`BACKUP_NOT_JSON`、`BACKUP_NOT_NIANJI`、`BACKUP_TOO_NEW`、`BACKUP_DAMAGED`、`BACKUP_INVALID`、`BACKUP_INCONSISTENT`）→ 改名为 `failed.json`、提示原因与“原数据没有改动”、以后不再重试；**回滚不确定**（`BACKUP_ROLLBACK_FAILED`）→ 用 `Errors.ts` 的现有提示、保留文件不再自动重试（改名为 `failed.json`），恢复前数据已另存可还原；**环境问题**（其他错误、文件读写失败）→ 保留 `incoming.json`、记日志、下次启动再试，不写失败提示。
  - 清理（删除或改名）失败只记日志，不改变已写下的结果。
  ③ 然后发布导出。
- **提示的持久化**（二审修订）：待显示的提示存在 `app_meta.system_restore_notice`（本机元数据，同 `last_export_at`：不进备份、恢复时保留本机值），内容为结果类别、提示文字与时间；今日页读取并显示，用户关闭时删除该键。顺序为“恢复提交 → 写提示 → 删除 incoming”，任一步之间中断，下次启动都能补上提示（见上面摘要相同的分支）。

**Tech Stack:** HarmonyOS SDK 26 `@ohos.application.BackupExtensionAbility`（`onBackupEx`、`onRestoreEx` 自 API 12）、`fileIo`、ArkData；电脑端 Node 测试。

**配置依据：** OpenHarmony 文档《应用接入数据备份恢复》（`app-file-backup-extension.md`）：`module.json5` 的 `extensionAbilities` 中 `type: "backup"`，`metadata` 名 `ohos.extension.backup`、资源 `$profile:backup_config`；`allowToBackupRestore` 默认 false；`includes` 不配置时默认包含各 `database` 目录，所以必须显式配置；`fullBackupOnly` 为 false 时恢复的文件解压回原路径、同名覆盖；为 true 时解压到临时目录（可经 `backupDir` 取得），由 `onRestoreEx` 自行迁移（文档与社区示例中的子路径不完全一致，所以只按文件名在其中有限深度查找）。

**目录：** `includes` 写 `data/storage/el2/base/files/system-backup/`，对应**应用级**文件目录（`ApplicationContext.filesDir`）；B4a 的恢复前备份用的是 `UIAbilityContext.filesDir`（模块级，`.../base/haps/entry/files/`），不在备份范围内。两处都从应用级上下文取 `system-backup/` 与 `system-restore/`，扩展里用 `this.context.getApplicationContext().filesDir`。设备用例打印并断言实际路径以 `/data/storage/el2/base/files` 开头。

**范围：** 产品规划 [P-10](../../product.md#p-10-本地备份与恢复) 的“接入系统的备份和恢复与手机克隆”。

**取舍（2026-11-08 用户确认的标“已确认”）：**
- **验证方式**（已确认）：设备测试在测试库上验证导出维护与启动导入的整段逻辑；系统“备份和恢复”界面不由我实测（本机没有 `backup_tool`，系统备份与恢复作用于正式数据），交付时给用户自测步骤，工作清单记“待用户实测系统备份”。
- **摘要比较**：比较 payload 的 SHA-256（不比较头部时间），同一份数据不会触发恢复。
- **提示文字**：成功——“已从系统备份恢复念迹数据。恢复前的数据已另存，可在设置里还原。”；内容问题——“系统备份中的念迹数据没能恢复：<原因>。原数据没有改动。”；回滚不确定——沿用 `Errors.ts` 的 `BACKUP_ROLLBACK_FAILED` 提示。
- **导出时机的代价**：退到后台时读一遍全部数据（实测每行约 0.03 毫秒，五年数据约十万行以内，零点几秒）；仅在摘要不同时才写文件。若以后感觉耗电或卡顿，再改为按写入计数判断。
- 测试库（二审修订）：是否参与系统备份只看**解析后的数据库名**是否等于 `DATABASE_NAME`（`databaseNameFor` 已把缺省、非法、非字符串参数回落为正式库），不另查参数是否存在；测试会话不发布也不导入。

**执行约定：** 同 B4a（代码由 Codex 编写，主会话审查、编译、在真机测试库上核对；修完直接跑，通过就提交——用户 2026-11-08 的授权）。

---

## 文件结构

| 文件 | 职责 |
|---|---|
| `entry/src/main/ets/application/SystemBackup.ts`（新） | `refreshExport()`（摘要不同才写）、`importIncoming()`（摘要相同删除；不同则 `restore`；失败改名为 failed）；结果供页面提示 |
| `entry/src/main/ets/application/BackupPorts.ts`（改） | `SystemBackupFiles`：`readExport`、`writeExport`、`readIncoming`、`removeIncoming`、`markIncomingFailed`、`readFailed`、`removeFailed` |
| `entry/src/main/ets/infrastructure/SystemBackupDir.ets`（新） | 应用级 `filesDir` 下 `system-backup/`、`system-restore/` 的读写、原子替换与改名 |
| `entry/src/main/ets/infrastructure/AppServices.ets`（改） | 正式库启动时：服务就绪前先 `importIncoming()`，再 `refreshExport()`；`appSignals` 加一次性提示 |
| `entry/src/main/ets/entryability/EntryAbility.ets`（改） | `onBackground` 调 `refreshExport()`（正式库时） |
| `entry/src/main/ets/backupextability/EntryBackupAbility.ets`（新） | `onBackupEx` 返回成功；`onRestoreEx` 把恢复来的文件改名为 `incoming.json`；结果 JSON `{"type":"ErrorInfo","errorCode":0,"errorInfo":""}`（数字码，依官方示例） |
| `entry/src/main/module.json5`（改）、`resources/base/profile/backup_config.json`（新） | `{"allowToBackupRestore": true, "includes": ["data/storage/el2/base/files/system-backup/"], "fullBackupOnly": true}` |
| `entry/src/main/ets/pages/today/TodayPage.ets`（改）、`presentation/BackupView.ts`（改） | 一次性提示文字与显示 |
| `tests/system-backup.test.mjs`（新） | 电脑端用例 |
| `entry/src/ohosTest/ets/test/Services.test.ets`（改） | 设备：真实目录的维护、改名与导入；路径断言 |

---

### Task 1: 编排

- [ ] **测试**（内存端口）：
  - `refreshExport()`：无文件时写出；数据未变时不重写（写入次数为 0）；数据变了重写；写出的文本 `inspect` 通过。
  - `importIncoming()`：无文件——不做事；摘要相同——不恢复（恢复前备份不变）、写“已恢复”提示（已有则不重写）、删除文件；不同——`restore`、写提示、删除文件；内容问题——改名 failed、原库不变、写失败提示、下次不重试；`BACKUP_PROMOTE_FAILED`——按成功处理并附说明；`BACKUP_ROLLBACK_FAILED`——用现有提示、改名 failed；环境问题（注入读文件失败、`settlePendingSnapshot` 失败）——保留 incoming、不写提示、下次再试成功；删除 incoming 失败不改变结果。
  - 中断补救：恢复提交后、写提示前中断（模拟：手动 restore 后保留 incoming 且无提示）→ 下次 `importIncoming()` 补写“已恢复”并删除；用户关闭提示后重启不再出现。
  - 发布：临时文件写在 staging，`system-backup/` 中只出现完整文件；注入写失败时已发布的旧文件保持不变。
  - 数据库名判定：合法测试库名、缺省、非法、非字符串参数四种情况下“是否参与系统备份”的判断（纯函数，放 `DatabaseSetup.ts` 旁）。
  - 导入后的 `refreshExport()` 写出新数据的导出。
- [ ] **实现** `SystemBackup`（构造注入 `BackupService`、`SystemBackupFiles`、时钟；导出时间格式与设置页导出共用一处）。

### Task 2: 设备实现

- [ ] `SystemBackupDir`（应用级 `filesDir`；发布：`system-staging/` 写临时文件后 `renameSync` 到 `system-backup/`；`system-restore/` 的读写、改名与删除）。
- [ ] `AppServices`：正式库时，`open()` 在返回服务前依次等待 `settlePendingSnapshot()`、`importIncoming()`、`refreshExport()`（顺序与失败处理见取舍“启动导入”）；出错只记日志、不阻止启动。服务另提供“保存成功后约 5 秒合并发布一次”的调度（由各写入入口成功后触发；在 `AppServices` 里按 `dataVersion`/写入计数实现，不在每个服务里各写一份）。
- [ ] `EntryAbility.onBackground`：正式库时调 `refreshExport()`（不等待，出错只记日志）。
- [ ] `EntryBackupAbility`：`onBackupEx` 返回成功 JSON；`onRestoreEx`：在 `this.context.backupDir` 下的 `restore/` 中有限深度（≤ 12 层）查找 `nianji-backup.json`，找到则复制为 `system-restore/incoming.json`（临时文件再改名，覆盖旧的 incoming），记录找到的相对路径到日志；找不到返回成功 JSON；出错返回非 0 数字码。只用 `hilog`。
- [ ] `module.json5` 注册扩展（`exported: false`）；`backup_config.json` 如上。
- [ ] 今日页：读 `app_meta.system_restore_notice`（经 `BackupService` 的读取与清除方法，写者唯一），非空时顶部显示一条可关闭的提示（`today-system-restore-notice`，关闭按钮 `today-system-restore-dismiss`）。
- [ ] 完整检查通过。

### Task 3: 设备用例

- [ ] `Services.test.ets` 加一条：取应用级 `filesDir`，断言以 `/data/storage/el2/base/files` 开头；在测试库上经服务建数据 → 用真实 `SystemBackupDir`（指向测试专用子目录，不碰正式的 `system-backup/`）`refreshExport()` → 把导出改名为 incoming → 对一个新测试库 `importIncoming()` → 统计一致、incoming 已删除。`$Expected` 加 1。
- [ ] 安装后 `hdc shell bm dump -n com.app.nianji` 核对出现 `type` 为 backup 的扩展与 `ohos.extension.backup` 元数据。

### Task 4: 文档与交付

- [ ] 技术设计“备份与恢复”补“系统备份与手机克隆”一段（扩展不碰数据库；应用维护导出、启动时导入；目录与 `includes`；测试库不参与）；规范入口加 `SystemBackup`；平台待核验第 5 项改为“已接入，系统界面实测待用户”。
- [ ] 质量：新增 AC-58（系统备份与手机克隆）——守护 `system-backup`、设备 `Services.test.ets`；系统界面实测：待用户。
- [ ] 产品规划 P-10：补恢复后的一次性提示。工作清单：B4b 完成；“需要用户亲手核对”加“系统备份和恢复实测”。
- [ ] 完整检查；设备 `ServicesOnArkData`、`TodayUi`；通过即提交：`git commit -m "接入系统备份与手机克隆：应用维护导出文件，恢复后启动时按同一校验导入"`。

---

## 执行偏差

- “保存后约 5 秒发布”的触发挂在 `SerialDatabase` 的写入提交通知上（只在真正写入并提交的调用之后），没有在各服务里逐个调用。
- 恢复前备份的补救在 `importIncoming()` 内部等待，启动时不再单独调用。
- 设备上的扩展回调未能触发（本机没有 `backup_tool`），只核对了 `bm dump` 中扩展与 `ohos.extension.backup` 元数据已注册；系统界面实测待用户。
