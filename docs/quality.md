# 念迹质量与验收

本文件统一维护证据层级、回归要求、验收用例与完成定义。需求归[产品规划](product.md)，契约与不变量归[技术设计](technical-design.md)，当前结果归[工作清单](work.md)，执行命令只在[README](../README.md#常用命令)维护。

## 证据层级

**统一证据边界**：文档中写“通过”“已验证”的结论只限所写的层级、环境和范围；没写到的层级、设备、字号或状态一律视为未验证。需求已确认不等于已实现，已实现不等于已验收。各文档引用本条，不逐句重复。

| 层级 | 环境与内容 | 结论边界 |
|---|---|---|
| L0 文档与静态 | 文档链接、锚点、编码；类型检查；ArkTS 编译 | 只证明对应检查 |
| L1 宿主行为 | `domain/` 纯函数与 SQLite 参考约束（`node:sqlite`），电脑上运行 | 不证明 ArkData、文件系统或界面在 HarmonyOS 上的行为 |
| L2 模拟器 | ArkData 事务与约束、文件选择器、生命周期与重启、界面 | 只证明该模拟器镜像与 API |
| L3 真机 | 实际设备上的触控、字号、离线（含问题反馈页：断网时显示失败与重试，联网时表单能打开且版本号已预填）、崩溃恢复、发布冒烟 | 只限实际设备与系统版本 |

选择能证明结论的最低层级；低层失败先在低层定位修复。每项结果记为通过、失败、受阻或未运行，不伪记通过。“验证受阻”不算通过。

## 最小充分回归

| 改动 | 至少运行 | 必要时追加 |
|---|---|---|
| 纯文档 | 文档检查（`tests/docs-maintenance.test.mjs`），再核对内容一致 | — |
| 规则函数、建表语句、黄金样例 | 完整检查脚本（含编译） | 规则含义变化时同步改产品或技术设计 |
| ArkTS 业务服务、仓储、迁移 | 相关 L1 与 L2；事务中断、重复提交、revision 冲突 | 崩溃恢复补 L3 |
| 界面 | 相关 L2；字号放大、深浅色、安全区 | 触控与单手操作补 L3 |

- 用例断言业务结果与不变量；不复制算法当期望，不只测替身，不删断言、不跳过失败、不放宽判据换通过。
- 补的测试必须在行为被破坏时失败；新增规则时先确认测试能抓到故意改坏的实现。

## 测试复用生产代码

测试直接运行生产代码，替身只用在平台边界。`domain/` 与 `application/` 的测试在 Node 上直接加载工程里的 `.ts` 源文件；`tests/fixtures/engine-vectors.json` 是唯一一份黄金样例。数据库相关测试通过 `tests/support/node-sql.mjs` 用真实 SQLite 实现数据库端口，这是电脑端唯一的平台替身，其事务按 ADR-022 在提交时检查外键以与设备一致。ArkData 实现由设备测试 `entry/src/ohosTest/ets/test/Database.test.ets` 核验与平台相关的部分：建表与外键生效、重复初始化、日期检查、复合外键、唯一约束、UPDATE/DELETE 计数、事务提交前外键检查与回滚、删除父记录受限；版本号分支等纯逻辑只在电脑端覆盖。设备上的 SQLite 版本可能旧于电脑端，行为差异只有设备测试能发现；已知差异在电脑端另加静态检查守护（如日期约束必须带 `'+0 days'`）。设备测试结果只按汇总行判定，要求用例数、通过数都等于预期。服务的设备冒烟测试 `entry/src/ohosTest/ets/test/Services.test.ets` 在 ArkData 上跑设置、经典、任务、数量日记录、自由选品与顺序记录的主要写路径，以及某一天视图与统计的读取，被导入的 `domain/`、`application/` 文件随测试包编译（`.ts` 只经互操作检查，不是完整 ArkTS 语法检查）。服务测试一律经服务写入记录，不直接写表造数；写入中途失败的回滚用 `tests/support/fixture.mjs` 的 `failingAt` 注入故障验证。唯一例外是模拟服务自身写不出的需要核查的数据（如与推定不符的顺序锚点），这时测试直接改表，并在用例中注明。设备界面测试只用项目里已在用的 TestKit 查找方式：这台设备的测试框架不支持 `On.withinComponent`，调用会卡住应用主线程直至被系统杀掉，限定范围一律用 `within(ON.id(...))`；滚出屏幕的控件句柄会失效，不跨滚动或重读保留；保存日课一律经 `UiHelpers.saveTask`，等新建页退场后再操作今日列表。前一条与这一条由 `tests/device-test-guards` 守护。

## 验收用例

本表是唯一验收清单，合并了 v0.2 需求、审查报告与 v0.4 设计中的三份清单。“守护”列出已自动化的测试；“待实现”表示依赖尚未实现的服务或平台，列在[工作清单](work.md)。

| ID | 操作 | 必须满足 | 层级 | 守护 |
|---|---|---|---|---|
| AC-01 | 目标500，今天记700 | 已达标，累计增加700 | L1 | `daily-rules` COUNT-001；累计：`stats-service` |
| AC-02 | 今天已记320，改为500 | 当天为500，不是820 | L1/L2 | `daily-record-service`、设备 `Services.test.ets` |
| AC-03 | 子任务200＋120、200＋300 | 当天分别为320、500 | L1 | `daily-rules` COUNT-003/004 |
| AC-04 | 子任务模式切为直接总量450 | 当天只计450，旧分项消失，切换前有提示 | L1/L2 | 替换：`daily-record-service`、设备 `Services.test.ets`；切换前提示：`presentation-record-panel` |
| AC-05 | 子项全部填0 | 当天不产生记录 | L1 | `daily-rules` COUNT-005、`daily-record-service` |
| AC-06 | 子项键不在当日配置中 | 拒绝写入 | L1 | `daily-rules`；按记录日取配置：`daily-record-service` |
| AC-07 | 8品经依次记2、3、3品 | 完整1部，进度0/8，下次第1品 | L1 | `sequential` SEQ-001；服务：`sequence-service` |
| AC-08 | 进度7/8，再记3品 | 部数加1，进度2/8 | L1 | `sequential` SEQ-002 |
| AC-09 | 基线5部＋3/8，记5品；或记10品 | 6部＋0/8；或6部＋5/8 | L1 | `sequential` SEQ-003/007 |
| AC-10 | 8品经一天记20品；单品经一天记3品 | 2部＋4/8；3部 | L1 | `sequential` SEQ-004/005 |
| AC-11 | 固定第3品累计30次 | 固定品30次，顺序部数不变 | L1/L2 | 计数：`daily-rules`；隔离：结构保证、`sequence-service` |
| AC-12 | 自由选1、3、5品各1、2、1次 | 自由4品次，顺序不变 | L1 | 计数：`daily-rules` FREE-001；服务：`free-chapter-service`、设备 `Services.test.ets`；界面：设备 `HistoryUi.test.ets`（从今日“＋”保存、在历史页清空删除） |
| AC-13 | 自由选完全部8品各1次 | 仍不算通读1部 | L1/L2 | 计数：`daily-rules` FREE-002；隔离：结构保证、`sequence-service` |
| AC-14 | 同一经两个顺序任务各剩4/8 | 不合并成1部 | L1 | `sequence-service` |
| AC-15 | 修改旧顺序记录，使之后日期起始品改变 | 先展示受影响日期与旧→新品目；须确认；取消后一切不变 | L1/L2 | 预览：`sequential`；须确认、取消不变：`sequence-service`、设备 `Services.test.ets`；面板内预览的显示与状态：`presentation-sequence-panel`、`sequence-sheet`；界面：设备 `HistoryUi.test.ets`（改昨天：进入预览、返回修改、改用自由选品记录不保存、确认调整后今天的起始品改变） |
| AC-16 | 修改顺序基线 | 所有已有日期参与预览 | L1 | `sequential`、`sequence-service` |
| AC-17 | 给旧日加整整一轮 | 展示部数变化，不要求重新确认 | L1 | `sequential`、`sequence-service` |
| AC-18 | 预览后另一处已提交修改 | 本次确认返回 `STALE_PREVIEW`，不保存 | L1/L2 | `sequence-service`、设备 `Services.test.ets` |
| AC-19 | 昨天目标500，改为明天起800 | 昨天达标判定不变 | L1 | `daily-rules`、`day-query-service` |
| AC-20 | 归档任务；归档日早于最后记录 | 之后不出现、历史可查；后者被拒绝 | L1/L2 | 规则：`daily-rules`；服务：`task-service`；显示：`day-query-service`（今日不含已过归档日的、历史含当天仍生效的并标已归档）、`presentation-stats`（统计列表提供已归档入口，进入归档详情查看）；默认归档日：`daily-rules`、`task-service`；界面：设备 `EditUi.test.ets`（今日页左滑归档后今日不再显示、统计列表进入已归档详情可见；日课管理页取消归档） |
| AC-21 | 提前开始日期补记旧日；删除有记录的任务 | 补记成功；删除被拒绝，只能归档 | L1/L2 | 规则：`daily-rules`；服务：`task-service`（提前开始日期、拒绝删除有记录的任务）、`daily-record-service`（提前开始日期后补记旧日）；设备：`Services.test.ets` 只覆盖提前开始日期与删除无记录任务；界面：设备 `EditUi.test.ets`（编辑页把开始日期提前一天后历史页可补记；没有记录的才有删除，删除后今日不再显示） |
| AC-22 | 经典已被使用后改段数 | 被阻止，只能另建经典 | L1/L2 | `scripture-service`、`task-service`、设备 `Services.test.ets` |
| AC-23 | 连续快速点击保存 | 不产生重复记录 | L1/L2 | 唯一约束：`schema`；重复保存视为成功：`daily-record-service`、`free-chapter-service`、设备 `Services.test.ets`；界面：待实现 |
| AC-24 | 记录未来日期、不存在的日期、早于开始日期 | 拒绝 | L1 | `daily-rules`、`schema` |
| AC-25 | 记录模式与任务类型不匹配 | 拒绝 | L1 | `daily-rules` |
| AC-26 | 日界设为3点，凌晨0:30记录 | 记到前一天 | L1 | `local-date` |
| AC-27 | 修改日界时间 | 已有记录日期不变 | L2 | L1：`task-service`；L2：待实现 |
| AC-43 | 日界改晚后，已有记录落在“明天” | 可修改、清空、删除；那天不能新建记录 | L1 | `daily-record-service`、`free-chapter-service` |
| AC-44 | 同一部经有顺序、固定品、自由选品记录，固定品有使用前累计 | 各品三种来源分列，都不含使用前累计，合计为三者之和 | L1/L2 | `stats-service`；设备 `Services.test.ets` 只覆盖顺序与自由两种来源；显示：`presentation-stats`；界面：设备 `StatsUi.test.ets`（顺序来源的各品次数表） |
| AC-45 | 使用前已完成2部，之后一天读完两部 | 日课详情列出全部各部完成日期，序号接着使用前的部数 | L1/L2 | `sequential`、`stats-service`；设备 `Services.test.ets` 只覆盖无使用前部数、一天完成一部；显示：`presentation-stats`（从新到旧、全部列出）；界面：设备 `StatsUi.test.ets`（从统计列表进入详情） |
| AC-46 | 新建日课时每日目标填超过单日上限的数；记录面板填超过上限的数 | 新建被拒并在每日目标下提示上限，不建日课；面板提示“单日最多 …”，保存按钮不可用 | L1/L2 | 规则：`daily-rules`；服务：`task-service`；提示：`presentation-task-form`、`presentation-record-panel`、`presentation-errors`；界面：2026-11-07 真机手动核对 |
| AC-47 | 已有记录时清空面板里的数字（数量与子任务两种面板） | 主按钮变为红色描边的删除、小字显示删除后累计；点后面板内出一行确认（写明累计减少多少），点“删除”才删，点“取消”不变；确认期间不能保存。没有记录时清空数字，按钮仍为不可点的“填写数量后保存” | L1/L2 | 按钮与文字：`presentation-record-panel`；删除路径：设备 `TodayUi.test.ets`；取消不变：真机手动核对 |
| AC-48 | 新建顺序通读：新建 3 品经并逐个命名，每日目标 2 品；记 2 品，再改为 3 品 | 今日行为“第 1 部 · 0/3 品”、记后“第1～2品 · 下次第3品 丙品”；改为 3 品时面板显示这天读完一部，保存后行上“读完一部”、名称旁“第 2 部 · 0/3 品”；只改当天不额外弹影响预览 | L1/L2 | 显示：`presentation-today`、`presentation-sequence-panel`；界面：设备 `TodayUi.test.ets` |
| AC-49 | 新建固定品，选经与第2品 | 名称预填品名、目标预填 1 遍；行下小字以“经名 第2品”开头；按目标记录后已达标 | L1/L2 | 表单：`presentation-task-form`；界面：设备 `TodayUi.test.ets` |
| AC-50 | 顺序记录减到 0 并确认删除 | 面板内一行确认后删除，当天回到未记录；取消不变 | L1/L2 | 按钮与文字：`presentation-sequence-panel`；界面：真机手动核对（测试库） |
| AC-51 | 经典被引用后编辑 | 段数与分段单位锁定，只能改名称 | L1/L2 | 规则：`scripture-rules`、`scripture-service`；提示：`presentation-scripture-form`；界面：真机手动 |
| AC-52 | 历史页补记昨天的数量日课 | 面板写昨天，行显示新值；日期格变为已记录 | L1/L2 | 显示模型：`presentation-history`；界面：设备 `HistoryUi.test.ets`（日期格样式只由电脑端守护，设备测试读不到读屏文字） |
| AC-53 | 自由选品全部取消 | 按钮变为删除，确认后当天该经的自由记录删除 | L1/L2 | `presentation-free-panel`、`presentation-free-sheet-flow`；界面：设备 `HistoryUi.test.ets` |
| AC-54 | 日界改晚后“明天”已有记录 | 日期格可点，只能修改或删除已有记录，不显示补记 | L1 | `presentation-history`；界面：未自动化 |
| AC-55 | 历史与今日两个标签来回切换 | 切回时重读，显示另一页刚保存的记录 | L1/L2 | 读取只接受最新：`presentation-history-read`；界面：真机手动 |
| AC-56 | 设置里依次打开“深色模式”、打开“跟随系统”、关掉“跟随系统”，并重开设置页与重启 | 两个开关从不同时打开；分别为始终深色、跟随系统、始终浅色；重开与重启后保持，界面颜色随之改变 | L1/L2 | 互斥规则：`presentation-settings`；保存与重开：`settings-service`；界面：设备 `SettingsUi.test.ets`（开关状态与重开）；颜色与重启：真机手动核对 |
| AC-57 | 删除经典 | 没有日课（含已归档）或自由选品记录引用的才能删，品目一并删除；被引用的编辑页没有“删除”，服务也拒绝 | L1/L2 | `scripture-service`；确认文字与提示：`presentation-scripture-form`、`presentation-errors`；界面：设备 `SettingsUi.test.ets` |
| AC-58 | 系统备份后在新手机或同一手机恢复 | 念迹数据随系统备份带走；恢复后下次打开导入、提示一次；损坏或不一致不导入、原数据不动 | L1/L2/L3 | 编排与四类结果：`system-backup`；发布与写入通知：`serial-database`；设备 `Services.test.ets`（真实目录的发布与导入、应用级目录路径）；系统界面实测：未能进行——华为云备份的支持清单不含开发签名应用，见工作清单 |
| AC-35 | 在设置中把日界改为5点，凌晨4点记录；然后重启、备份再恢复 | 记到前一天；重启和恢复后设置仍为5点 | L2 | 设置保存与重开：`settings-service`、设备 `Services.test.ets`；在设置页保存日界：设备 `SettingsUi.test.ets`；设置随备份恢复：`backup-service`；凌晨记录归日：待实现 |
| AC-36 | 每日目标分别为 1、7、49、108、500、13、30000 声，并记超额；子任务早课21＋晚课28、早课7＋晚课7 | 圈数不超过10；能按不小于5的约数整除时每圈一样多（49为7圈、108为9圈）；不能时（13）每圈取 1、2、3、5 乘以10的整数次方并标末圈数；子任务的每圈数同时整除各子项（7遍，3＋4圈），整除后不足5圈的按后一种换算（7＋7为每圈2遍、4＋4圈，不标末圈）；超额不加圈，圈尾标“+N 声”；不分段且6圈及以上时第五圈后多留空隙，分段的排不按五分组 | L1 | 换算：`count-circles`；圈尾与分组：`presentation-today` |
| AC-37 | 子任务200＋300 只记早课 | 圈按子项分段，早课段填满、晚课段为空 | L1/L2 | 分段：`count-circles`；显示：待实现 |
| AC-38 | 长期目标 1,000,000 声与 10 部 | 前者为108瓣重瓣莲花并标“已填 N / 108 瓣”；后者为一排10圈 | L1/L2 | 圈数：`count-circles`；显示：待实现 |
| AC-39 | 不支持智感握姿的机型；开关关闭 | 前者设置不显示开关；两者界面都按右手摆放 | L1/L2 | 判定规则：`presentation-grip-side`；开关显示与保存：设备 `AccessUi.test.ets`（本机支持一侧）；不支持一侧：无此机型，未验证 |
| AC-40 | 跟随握姿时左右换手、放在桌上、滚动列表 | 稳定约1秒才换边；放下或滚动时不跳动 | L1/L3 | 规则（稳定时长、双手与未握持保持、冻结）：`presentation-grip-side`；真机手动核对 |
| AC-41 | 字号放大到上限（2倍）、深色模式 | 主按钮与确认按钮不被遮挡；文字不截断；记数圈与文字对比度达标 | L1/L2/L3 | 阈值：`presentation-text-scale`；按钮落在屏内与截图：设备 `AccessUi.test.ets`（应用内 `setFontSizeScale(2)`，截图人工核对）；名称与数值不重叠、数值单行、标签栏文字完整、分段文字在胶囊内、统计详情数字在屏内：同一设备测试；深色对比度：真机手动核对 |
| AC-42 | 读屏朗读今日卡片 | 一组记数圈读成一句完整进度，不逐圈朗读 | L1/L3 | 整句：`presentation-today` 等；真机读屏：待用户按清单核对 |
| AC-28 | 《华严经》按卷建经典并顺序通读 | 单位显示为卷，计算同品 | L1/L2 | 单位来源：`schema`；统计页显示：`presentation-stats`（本轮圈、这一段与各卷次数按卷）；其他页面显示：待核对 |
| AC-29 | 记录天数与达标天数；从统计列表进入日课详情，再设定新目标并返回 | 天数符合[产品口径](product.md#p-09-统计)；列表与详情累计一致，编辑返回后重读并显示最新目标与进度 | L1/L2 | `daily-rules`、`stats-service`、设备 `Services.test.ets`；显示：`presentation-stats`；界面：设备 `StatsUi.test.ets`（列表与详情一致、编辑返回刷新） |
| AC-30 | 整库备份后恢复到空库 | 全部数据恢复，重算的部数、进度与合计与导出前一致 | L1/L2 | `backup-service`（统计、各日视图、设置、经典顺序一致）；设备 `Services.test.ets`（ArkData 往返）；选择器导出与恢复：2026-11-08 真机手动核对（测试库） |
| AC-31 | 恢复无效或不兼容的备份 | 报错，原数据完整可用 | L1/L2 | 解析与头部：`backup-service`、`backup-format`；整库一致性：`backup-dataset`；设备 `Services.test.ets`（改一个字节被拒、原库不变） |
| AC-32 | 恢复任意备份 | 恢复前自动生成当前数据的备份；失败的恢复不破坏已有的恢复前备份；可来回还原 | L1/L2 | `backup-service`（暂存、提交后替换、启动补救、回滚失败）；还原来回切换：2026-11-08 真机手动核对（测试库） |
| AC-33 | 保存成功后杀进程重启 | 记录与统计一致 | L2/L3 | 待实现 |
| AC-34 | 断网、无账号 | 所有首版功能可用 | L3 | 待实现 |

## 完成定义

- 功能：对应验收用例在所写层级通过，且相关不变量有守护测试或已列入工作清单。
- 文档：改动按 [AGENTS](../AGENTS.md) 的同步规则更新到对应文档。
- 汇报：电脑上的测试结果与模拟器、真机结果分开写；未验证的部分明确说明。
