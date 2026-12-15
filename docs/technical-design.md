# 念迹技术设计

本文件维护架构、数据与接口语义、事实所有者、重要决策和不变量。可执行的类型、常量和算法以 `entry/src/main/ets/domain/` 与 `tests/` 为准，本文只写含义、所有者和理由。功能归[产品规划](product.md)，验收归[质量与验收](quality.md)，进展归[工作清单](work.md)。

## 当前代码形态

HarmonyOS 工程已建立（`entry/` 单模块），首版功能、页面、桌面卡片、系统备份与反馈服务端已实现。业务规则的唯一可执行版本在 `entry/src/main/ets/domain/`：

| 位置 | 内容 |
|---|---|
| `entry/src/main/ets/domain/` | 纯函数：日期与日界、顺序通读、目标与状态、日记录校验、任务生命周期、统计口径、记数圈与莲池开合换算、纪念日规则、建表语句 |
| `entry/src/main/ets/application/` | 端口 `SqlPort`、`IdGenerator`、`Clock`、`BackupPorts` 与初始化 `prepareDatabase`；用例服务与仓储；只读查询 `DayQueryService`、`StatsService`（只经数据库端口执行 SQL） |
| `entry/src/main/ets/presentation/` | 不依赖平台的显示模型、文案、表单与面板流程判断 |
| `entry/src/main/ets/pages/` | ArkUI 页面、记录面板与公共组件 |
| `entry/src/main/ets/infrastructure/` | ArkData 实现 `RdbDatabase`、桌面卡片只读连接 `ReadOnlyRdbDatabase`、文件备份、系统农历、握姿、字号、打开反馈网页等平台适配 |
| `entry/src/main/ets/formability/`、`widget/` | 桌面卡片扩展 `TodayFormAbility`（单独的卡片进程）与小卡、中卡页面；卡片页面只引用 `pages/Theme` 的字号，不引用应用页面 |
| `tests/` | 在电脑上直接运行 `domain/`、`application/`、`presentation/` 与服务端的测试；`tests/fixtures/engine-vectors.json` 是黄金样例 |

`domain/`、`application/` 与 `presentation/` 写成不依赖平台模块的 `.ts`，由 `tests/register-ets.mjs` 补全无扩展名导入后在 Node 上测试；页面与平台适配写 `.ets`，由 hvigor 编译。ArkTS 编译只覆盖页面可达的文件，因此这三层另由检查脚本用 SDK 自带 TypeScript 做严格类型检查。分层方向由 `tests/layering.test.mjs` 守护。

## 分层与规范入口

目标工程采用模块化单体：应用一个进程；桌面卡片扩展在单独的卡片进程，只读（ADR-032）：

```text
pages/（ArkUI 页面与弹层）→ presentation/（显示文案与界面判断）→ application/（用例服务）→ domain/（纯规则）
                                   ↓
                         infrastructure/（ArkData 数据库、UUID、文件、平台适配）
```

- `domain/` 不依赖 ArkUI、ArkData 或任何平台 API；`application/` 只依赖 `domain/` 和自己定义的端口；`infrastructure/` 实现这些端口。仓储写在 `application/`，只经数据库端口执行 SQL，因而能在电脑上用真实 SQLite 测试。
- `presentation/` 是不依赖平台的 `.ts`，只依赖 `domain/` 与 `application/`：把视图数据变成页面要显示的文字与界面判断（按钮文案、记数圈说明、读屏整句、错误码对应的提示、表单就地校验的文案），在电脑上测试。它不写入、不调用服务，见 ADR-023。
- 页面只发出业务意图，不写 SQL、不计算部数、不直接改仓储；要显示的文字与判断取自 `presentation/`，页面只负责摆放与绑定。
- **多适配、单执行；多读取、单写入。** 同一业务动作可以从多个界面入口触发（今日卡片、历史页、补记），但都必须调用下表同一个用例，不各写一套校验或保存逻辑。

| 业务能力 | 规范入口（语义接口） | 说明 |
|---|---|---|
| 记录或修改数量 | `DailyRecordService.setDailyQuantity` | SET 语义；今日“按目标记录”也走这里。它与 `replaceDailySubtasks` 返回本次新建那一行的 `RowVersion`，没有新建行（修改、内容相同、清空）时为 `null` |
| 记录或修改子任务 | `DailyRecordService.replaceDailySubtasks` | 整体替换当天子项；全为0则删除当天记录 |
| 删除日记录 | `DailyRecordService.deleteDailyRecord` | 数量与固定品；顺序任务走下一行。“按目标记录”后的撤销（今日页撤销条、桌面卡片“撤销”）也走这里，带回那一下新建行的版本，期间被改过时由版本守卫拒绝 |
| 顺序记录、补记、删除、改基线 | `SequenceService.previewDay`（某日段数，0 即删除该日）、`previewBaseline` → `confirmEdit` | 一律先预览，确认执行的正是预览里的修改；见[历史更正与影响预览](#历史更正与影响预览) |
| 自由选品 | `FreeChapterService.replaceFreeChapterDay` / `deleteFreeChapterDay` | 同经同日整体替换 |
| 任务创建、改资料、排序、改目标、改开始日期、归档、取消归档、删除 | `TaskService.createTask`、`updateDetails`、`reorderTasks`、`changeGoal`、`changeActiveFrom`、`archiveTask`、`unarchiveTask`、`deleteTask` | 规则见[目标、基线、开始日期与归档](#目标基线开始日期与归档)；编辑页所需读取（`getTask`、`listTasks`）也由该服务提供 |
| 编辑日课（一次保存） | `TaskService.editTask` | 详情、开始日期、新目标在同一事务内依次写入，任一步被拒整笔回滚；与上一行的单项方法共用事务内函数，规则不另写。顺序通读的使用前进度同样收口在编辑页底部“保存”触发，写者仍是 `SequenceService.previewBaseline` → `confirmEdit`（仅改已完成部数且无连锁变化时直接确认写入；引发变化时经半屏影响预览确认后写入） |
| 经典与分段 | `ScriptureService` | 有引用后锁定结构；没有日课引用时可删除，连同这部经的自由选品；读取（`getScripture`、`listScriptures`，删除判断用的 `getUsage`）也由该服务提供 |
| 日界时间 | `SettingsService.setDayStartHour` | 只影响之后的新记录；“今天”是哪个修习日由 `SettingsService.today`（即 `practiceToday`）求得 |
| 农历与斋日开关 | `SettingsService.setLunarMarks` | 见 ADR-033 |
| 备份与恢复 | `BackupService.exportBackup` / `inspect` / `restore` | 见[备份与恢复](#备份与恢复) |
| 今日与历史某日 | `DayQueryService.dayView`、`recordedDates` | 只读，现算，整份在一次一致读取里读完（只依赖只读端口，桌面卡片的只读连接用同一个查询，ADR-032）；今日页即“今天”这一天，与历史页共用同一个查询；子项按当日配置顺序，有记录的子项名称取保存时的快照；顺序任务列出锚点冲突的日期，供页面“查看哪几天”；顺序任务与固定品带出所属经典（`scriptureId`），固定品带出经名、品序与品名（`fixedChapter`）；记录面板的预填也取自这里 |
| 桌面卡片 | `presentation/WidgetView.ts` `loadWidget` → `widgetCard`、`widgetBindingPayload` | 只读：应用经排队连接、卡片扩展经只读连接，都走今日查询 `DayQueryService.dayView`；中卡由 `mediumSlots` 按“未记可直记 → 其余未记 → 已记未达标”智能递补最多 2 项待办（仅剩 1 项时右格展示进度，全部完成展示圆满态），小卡“下一项”同取自今日页 `taskRow` 的按目标记录判断；推送：应用启动、回前台、写入提交后合并 1 秒（`WidgetPublisher`，只在真实库启用），卡片扩展在添加与定时刷新时自己读；绑定数据经 `widgetBindingPayload` 将撤销状态拆成顶层非空基础字段（`undoTaskId`、`undoName`、`undoAmount` 空串清零 + 递增 `undoSeq`），避免跨进程更新时嵌套 `null` 被忽略导致残留“撤销”；点卡片的参数由 `widgetParams` / `widgetLaunch` 编解码；卡片上一点即记：“记 N”经 call 事件在后台拉起 `EntryAbility`，由 `AppServices.recordTargetFromCard` 核对仍是今天、那项仍是“按目标记录”后，走与今日页按钮同一个 `AppServices.recordTarget`（记录服务的规范用例）写入；新建了行时把它的版本作为待撤销项留在应用内存里，经 `WidgetPublisher.pushUndo` 推出带“撤销”的卡片（`withUndo`），约 4 秒（`QUICK_UNDO_MS`）后推常规内容（小卡与中卡主体均立即递补下一项不阻塞连记，仅在眉栏／底行显示 4 秒轻撤销）；“撤销”同样经 call 事件由 `AppServices.undoTargetFromCard` 核对待撤销项（`canUndoCardRecord`：同一项、同一天、10 秒内）后经 `deleteDailyRecord` 删除，无论删没删都立即推常规卡片。卡片扩展只读、只负责添加与定时刷新，见 ADR-032 |
| 统计查询 | `StatsService.overview` | 只读，现算（已保存的记录），整份在一个短事务里读完 |
| 回顾与报数 | `ReviewService.rangeReview` | 只读，现算任意 `[from, to]` 修习日区间的记录/达标天数、期间圆满长期目标（按含基线历史累计现算，按日课去重）、各项日课合计（不含基线）、顺序通读期间成部与读完段数（沿用经典分段单位）、自由选品汇总与当期每日备注；月度、年度与自定义区间共用同一查询 |
| 重复周期与暂停 | `TaskService.changeSchedule`、`pauseTask`、`resumeTask`、`cancelPause`（`createTask` / `editTask` 同事务支持周期） | 周期按生效日版本化（`task_schedule_version`）；暂停仅支持今天或未来开始（`task_pause`），保留历史已结束段且同任务各段 `[start_date, resume_date)` 互不重叠、至多 1 条未结束暂停；`resumeTask` 对 `start_date >= today` 直接删行、对 `start_date < today` 截断 `resume_date = today`；已生效归档日课拒改周期与暂停；删除日课时同事务清理 |
| 每日回向与备注 | `DailyNoteService.setNote`、`deleteNote`、`getNote` | 按修习日 `local_date` 唯一；未来日期只拦新建（同日记录与自由选品）；按 Unicode 码点上限 100 字；清空或删除即删行；不影响记录天数与达标天数 |
| 农历只读端口 | `LunarPort.lunarOf(date)` | 位于 `application/`，由 `infrastructure/LunarCalendar` 适配系统 `@ohos.i18n`；供 `DayQueryService`（含桌面卡片只读进程）、`StatsService`、`ReviewService` 判定农历重复周期，不受 `app_meta.lunar_marks` 显示开关影响 |

每个用例负责前置校验、事务边界、幂等、错误映射，并调用 `domain/` 的同一组规则函数；规则函数在 `domain/`，见[模块地图](#模块地图)。

## 事实目录与所有者

| 事实 | 唯一权威来源 | 唯一写者 | 副本与派生 |
|---|---|---|---|
| 每日实际量 | `daily_record.actual_quantity`；子任务模式为 `daily_subtask_detail` 各行 | `DailyRecordService`、`SequenceService`；删除已归档日课时由 `TaskService` 一并删除 | 今日状态、累计、部数均为派生，不存储 |
| 子项名称快照 | `daily_subtask_detail.title_snapshot` | `DailyRecordService` | 历史显示的子项名称；含义见[目标版本](#目标基线开始日期与归档) |
| 顺序推定起始品锚点 | `daily_record.seq_confirmed_start_ordinal` | `SequenceService` | 只用于核对历史修改，不参与计数 |
| 自由选品 | `free_chapter_day` + `free_chapter_item` | `FreeChapterService`；删除经典时由 `ScriptureService` 一并删除这部经的自由选品 | 自由品次为派生 |
| 每日目标与子任务配置 | `task_goal_version`（按生效日的不可变快照） | `TaskService` | 某日目标由 `goalOn` 现取 |
| 任务定义、基线、开始与归档日期 | `task` | `TaskService`；创建后的顺序基线只由 `SequenceService` 写 | — |
| 被替换掉的旧长期目标 | `task_long_goal_history`（结构版本 2 起） | `TaskService`：改资料时长期目标换掉（改数或清空），同一事务记下旧值与当天修习日；删除日课时一并删除 | 当前目标只在 `task.long_goal`；统计页“圆满过”由它与记录现算（ADR-029）；版本 2 之前改过的目标没有历史 |
| 日课重复周期 | `task_schedule_version`（结构版本 3 起） | `TaskService`：新建、改周期、改开始日期重基准、删除日课时一并维护 | 某日是否在计划内由 `domain/Schedule` 结合 `LunarPort` 现算；缺版本视为 `EVERY_DAY` |
| 日课暂停区间 | `task_pause`（结构版本 3 起） | `TaskService`：设置暂停、改恢复日、提前恢复、取消暂停、删除日课时一并维护 | 保留历史已结束段且同任务各段互不重叠；某日是否暂停由任一段满足 `start_date <= d && (resume_date IS NULL || d < resume_date)` 现算，不反写记录 |
| 每日回向与备注 | `daily_note`（结构版本 3 起） | `DailyNoteService` | 仅独立展示与随备份往返；不参与记录天数、达标天数或累计计算 |
| 顺序历史版本 | `task.record_revision` | `SequenceService` | 预览与确认之间的乐观并发；顺序日记录不再逐行比对版本 |
| 经典结构与分段单位 | `scripture`、`scripture_chapter` | `ScriptureService` | 顺序任务的单位取自经典，`task.unit` 为空 |
| 佛菩萨纪念日名单与十斋日规则 | `domain/Observances.ts`（只读常量与纯函数；名单由用户 2026-11-22 选定） | 无运行时写者；改名单即改代码 | 不入库、不进备份；农历日期由系统现算，见 ADR-033；含义见[产品规划·农历与斋日](product.md#农历与斋日) |
| 日界时间 | `app_meta.day_start_hour`；缺行取 `DEFAULT_DAY_START_HOUR` | `SettingsService` | 默认值只在代码常量一处 |
| 外观 | `app_meta.color_mode`（跟随系统／深色／浅色）；缺行为跟随系统 | `SettingsService` | 由 `infrastructure/Appearance` 套用到应用，见 ADR-026；统计页莲池与详情单莲的 `Canvas`（水晕与嫩茎）在页面开着时订阅应用环境，深浅色一变即重画，透明 WebP 图片由 `base/media` 与 `dark/media` 同名资源原生切换 |
| 字体样式 | `app_meta.font_style`；缺行取标准 | `SettingsService` | `presentation/FontPrefs` 按角色映射，`infrastructure/FontSignal` 为运行时投影；见 ADR-028 |
| 字号偏好 | `app_meta.font_scale`；缺行取跟随系统 | `SettingsService` | 档位与倍率由 `domain/FontPreferences` 定义，旧版五档里去掉的值（本机与旧备份）读取时由 `readFontScale` 就近往大映射，不改存储；`infrastructure/FontScaleAdapter` 统一套用平台字号并更新 `TextScaleSignal`，供大字号布局判断 |
| 上次导出时间 | `app_meta.last_export_at`（本机元数据） | `BackupService.markExported` | 不进备份，恢复后保留本机原值 |
| 系统恢复后的待显示提示 | `app_meta.system_restore_notice`（本机元数据） | `SystemBackup`（经 `BackupService`） | 不进备份；用户关闭时删除 |
| 农历与斋日开关 | `app_meta.lunar_marks`；缺行为打开 | `SettingsService` | 今日页与历史页据此决定是否显示农历与标记，见 ADR-033 |
| 历史旧键兼容（单手方式） | `app_meta.one_hand_mode`（仅旧库/旧备份遗留） | `SettingsService`（只作旧备份解析兼容，界面已移除） | 见 ADR-021（2026-11-26 废弃） |
| 数据集身份与结构版本 | `app_meta.dataset_id`、`schema_version` | `prepareDatabase`（启动初始化；旧结构按 `SCHEMA_MIGRATIONS` 逐步迁移，每步与版本号同一事务）；`dataset_id` 另由 `BackupService.restore` 换成备份的值；只有调试构建（`BuildProfile.DEBUG`）接受测试库启动参数，正式包一律打开正式库 | 备份头中的同名字段是导出时的快照 |
| 界面状态 | 页面状态 | 页面 | 只读投影，保存成功后从仓储重读 |

不设持久化统计缓存。日后若为性能加缓存，缓存只能从上表权威来源重算，可整体丢弃，不得反写。

## 数据模型

表结构以 `entry/src/main/ets/domain/Schema.ts` 为准，这里只写关系与含义。

| 表 | 含义 |
|---|---|
| `scripture` / `scripture_chapter` | 经典与分段；`segment_unit` 是该经的分段单位；`(scripture_id, ordinal)` 唯一且 1～N 连续 |
| `task` | 日课定义，`kind` 为 `COUNT` 或 `SEQUENTIAL`；固定品是带 `scripture_id + fixed_chapter_id` 的 `COUNT`；基线是开始日期之前的状态 |
| `task_goal_version` | 每个生效日一份目标配置，子任务以 `subtask_plan_json` 快照保存 |
| `task_long_goal_history` | 被替换掉的旧长期目标（目标值与替换日），供统计页现算“圆满过”（ADR-029） |
| `task_schedule_version` | 按生效日版本化的重复周期配置（`EVERY_DAY` / `WEEKLY` / `LUNAR_FIRST_FIFTEENTH` / `LUNAR_TEN_FAST` / `LUNAR_CUSTOM`，结构版本 3 起） |
| `task_pause` | 日课暂停区间（`start_date` 起暂停，`resume_date` 可空表示手动恢复，非空时为左闭右开 `[start_date, resume_date)`，结构版本 3 起） |
| `daily_note` | 按修习日 `local_date` 主键存放的每日一行回向与备注（上限 100 字，结构版本 3 起） |
| `daily_record` | 每任务每修习日最多一条，`mode` 为 `DIRECT`、`SUBTASK` 或 `SEQUENTIAL` |
| `daily_subtask_detail` | 子任务模式下各子项当天实际量，以稳定 `subtask_key` 关联当日配置 |
| `free_chapter_day` / `free_chapter_item` | 某经某日的自由选品汇总与各品次数 |
| `app_meta` | 结构版本、数据集身份、日界时间、外观、字体样式、字号偏好、单手操作方式、农历与斋日开关 |

- 全部主键为应用生成的稳定 UUID，不用自增 ID 作外部身份。
- 子任务模式不再保存父级总量，避免明细与总量两套事实；当天实际量由 `dayActual` 求和。
- 跨表规则（记录模式与任务类型匹配、日期在任务区间内、子项键属于当日配置、自由品属于该经）由用例调用 `domain/DailyRecord.ts` 的校验函数守护，数据库只守单表约束。

## 时间与日界

- 所有业务日期都是修习日字符串 `YYYY-MM-DD`，由 `practiceDate` 根据设备本地时钟读数和日界时间求得；不用 UTC 时间戳表示“哪一天”。
- `created_at_ms`、`updated_at_ms` 只用于审计显示，不参与排序或统计。
- 用户在历史页选哪天就写哪天；修改日界、时区变化或旅行都不搬动已存日期。
- 不允许记录未来日期，也不允许早于任务开始日期；之前的累计用基线表达。未来日期只拦新建：日界改晚后落在“明天”的已有日记录、自由选品仍可修改或清空，服务先查已有记录，没有时才做日期检查（已有记录的日期在写入时已校验，区间由 I14、I19 保证）。
- 日期必须是真实日历日期：服务层用 `isValidLocalDate`，数据库用 `date(x, '+0 days') IS x` 双重守护。修饰符不能省：设备上的 SQLite 3.44 对不带修饰符的 `date(x)` 原样返回 `2026-02-30` 这类不存在的日期，加修饰符才会按日历换算；`tests/schema.test.mjs` 检查每处日期约束都带它。
- 将来做云端备份时，也不把 `local_date` 换算成服务器时区的日期。

## 目标、基线、开始日期与归档

- **目标版本**：创建任务时在开始日期建首个版本。改目标默认次日生效，可确认从今天生效；同一生效日重复修改即覆盖该日版本，更晚、尚未生效的版本以这次修改为准删除（`goalChangeEffects`）。生效日及以后的已有记录须能按新配置保存（`normalizeEntry`），否则整笔拒绝并返回 `RECORDS_INCOMPATIBLE`，由用户换生效日或先改那天的记录；通常只有今天可能已有记录，日界改晚后原先那天会落在“明天”。子项以稳定键跨版本关联，新子项由服务分配键。旧日期按 `goalOn` 取当日版本，记录的子项键与名称都取自记录日生效的版本。历史显示子项名称用记录里的名称快照 `title_snapshot`：当天内容最后一次改变时写入；内容相同的重复保存不刷新快照，所以同日改名后只要不改数量，仍显示原名。
- **基线**：数量任务记开始前的累计量；顺序任务记已完成部数 B 与当前轮已读段数 P（0 ≤ P < 段数）。修改有历史的顺序基线，走与历史更正相同的预览确认。
- **开始日期**：可提前；可推后到第一条记录当天为止；不晚于今天。调整时同一事务内调整目标版本（`rebaseGoalVersions`）：提前时首个版本随之提前；推后时新开始日期当天生效的版本移到新开始日期，更早的版本不再适用于任何日期而删除，之后再提前也不恢复。规则函数 `checkActiveFromChange`。
- **归档**：归档日当天起不出现（`isEffectiveOn`）；归档日不晚于今天的才算已归档（`isArchivedBy`），归档日在以后的今天仍出现。归档日不早于开始日期、晚于最后一条记录（`checkArchiveDate`）；可取消归档；归档区间内不产生“未记录”。
- **删除**：无日记录的任务，或已归档（`isArchivedBy`）的任务可删（`canDeleteTask`、`checkTaskDeletable`），只安排了以后归档的不算；同一事务里依次删除日记录与子项明细、目标版本、长期目标历史，最后删任务。
- **经典锁定**：被任务或自由选品引用后，段数、顺序、分段单位不可改，`structure_version` 不变；只允许改显示名称。未被引用时修改段数或分段单位，`structure_version` 加1，保留的段沿用原 id。

## 统计计算

| 指标 | 来源与规则函数 |
|---|---|
| 顺序完整部数、当前进度、下一段 | 仅该顺序任务的基线与日记录，`projectSequential`；公式要点：部数 = B + ⌊(P + 累计段数) / 段数⌋ |
| 数量累计（含固定品）、长期目标进度 | `countTotal`：基线 + 各日实际量 |
| 当日状态 | `dayStatus(实际量, 当日目标)`；子任务模式实际量为 `dayActual` |
| 记录天数、达标天数 | `practiceDayStats`，口径见[产品统计](product.md#p-09-统计)；只判定有日记录或自由选品的日子 |
| 自由品次 | `free_chapter_item.repeat_count` 求和，按经或按品分组 |
| 顺序中某段被经过次数 | `chapterVisitCounts`，不含基线 |
| 某段全来源次数 | 三种来源分项相加并标注来源，都只计本应用记录的次数、不含使用前累计；只作参考，不反算部数 |
| 各部完成日期 | `bookCompletions`：读完最后一段的那天；部序连同使用前的部数一起数 |

- 普门品这类单篇以“部”为单位的数量任务，其“部”属于该任务，不与顺序完整部数合并。
- 不同单位或不同任务的数值不相加成“总功课数”。
- 顺序投影的部数与进度每天用整除和取模计算，不把品数展开成逐条存储记录；当天全部推定品目由领域投影生成，查询与面板直接使用，不另设截断规则。品目数组的生成时间与空间随记录的总品数增长。统计每次全量现算、不缓存；日记录与分项明细按任务各一次查询读出（`entriesFrom`），查询次数不随天数增长。

## 历史更正与影响预览

**两个不能混淆的事实**：每天读了几段，数据库能如实保存；具体是哪几段，是在“从基线开始、按顺序、无跳读重复”前提下推定的，数据库无法证明。`seq_confirmed_start_ordinal` 记录用户保存那天时界面展示的推定起始段，用来发现之后的修改会不会重新解释这一天。

预览流程：

1. 读取任务基线、经典结构、全部顺序日记录和 `task.record_revision`。
2. 先用 `findAnchorConflicts` 检查现有锚点与当前投影是否一致；不一致说明数据需要核查，禁止在其上继续做顺序修改，引导用户核查或从备份恢复。服务返回 `ANCHOR_CONFLICT`。
3. 构造拟议的日记录列表或新基线，调用 `compareHistory(段数, 原历史, 拟议历史, 被编辑日期)`；修改基线时被编辑日期传 `null`。
4. 展示 `changedDays`：每个受影响日期的旧→新起始段、部数变化和完成日期变化；超过10天时显示“共影响N天”并可滚动查看全部。
5. `requiresReaffirmation` 为真时（其他已有日期的起始段变了），须用户确认新推定符合实际所读；只有部数变化、起始段不变时只展示不要求确认。
6. 用户确认后在一个事务内：按预览里的修改意图重算，比较并递增 `task.record_revision`（不符则返回 `STALE_PREVIEW`，重新预览）；`requiresReaffirmation` 为真而确认未带用户的重新确认时返回 `REAFFIRMATION_REQUIRED`；然后把各日写成新投影：不再存在的删除，新出现的插入，段数或起始段变了的改写并递增该行 `row_revision`，起始段即新锚点。

- 用户取消、确认失败或冲突时，数据库不变。
- 确认只接受预览结果并执行其中的修改意图，不另传参数，所以写入的正是预览过的那一份。内容与已存相同的确认（段数未变、删除已不存在的日、基线未变）直接视为成功，不比对版本、不写数据；删除已不存在的日不做日期检查。
- 新推定不符合实际时，不得用“确认”把假定当事实：应取消，修正原记录，或改用自由选品；顺序完全接不上时，可归档旧任务、新建任务并设可信基线。
- 修改目标值不触发段落重算。
- SQLite 没有 `SELECT … FOR UPDATE`；用写事务加 `UPDATE task SET record_revision = record_revision + 1 WHERE id = ? AND record_revision = ?` 做乐观并发控制，回滚时 revision 一并回退。

## 事务与幂等

一次用户操作涉及多张表时全部提交或全部失败。用户思考期间不持有事务：顺序预览与某一天的视图只在读取和计算期间开短事务（保证读到的是同一时刻的状态），写入只在最终确认后开启短事务。数据库同一时刻只允许一个事务（含上述只读的短事务），调用方须串行：

```text
校验输入 → 预览/确认 → 开启事务 → 校验 revision 与业务规则 → 写主记录 → 写明细/锚点
→ 递增 revision → 提交 → 提示成功并从仓储重读
任一错误：回滚 → 保留原数据 → 显示可重试的错误
```

| 操作 | 同一事务内完成 |
|---|---|
| 创建任务 | `task`（含基线）＋首个目标版本；新经典连同全部分段 |
| 保存数量或子任务 | 插入或更新 `daily_record`，删除旧子项并写入新子项；切换模式时旧形式的数据同时消失 |
| 保存顺序记录或改顺序基线 | 比对并递增任务 revision → 写当日或基线 → 更新受影响锚点 |
| 保存自由选品 | 插入或更新 `free_chapter_day`，整体替换当日 `free_chapter_item`，递增 revision |
| 改开始日期 | `task.active_from` 与目标版本的调整（见[开始日期](#目标基线开始日期与归档)） |
| 删除任务 | 依次删除日记录与子项明细、目标版本、长期目标历史，最后删任务 |
| 恢复备份 | 见[备份与恢复](#备份与恢复) |

- 界面在执行中禁用重复提交；`UNIQUE(task_id, local_date)` 与 `UNIQUE(scripture_id, local_date)` 是最后一道防线。
- 写入是 SET：重复发送“今天500声”结果仍是500。
- 修改或删除已有数量日记录、自由选品须带回读取时的行身份与版本（`RowVersion`：行 id 与 `row_revision`），两者都对上才写，否则返回 `STALE_RECORD`，提示“记录已被其他操作更新，请刷新核对”，不显示保存成功。只比版本不够：删除后同一天重建的新行版本也从 1 开始。内容与已存相同的重复保存、删除已不存在的记录直接视为成功（`sameEntry`、`sameFreeItems`），所以重复点击不会报冲突。
- 顺序日记录与顺序基线的并发由任务的 `record_revision` 把关（见[历史更正与影响预览](#历史更正与影响预览)），不逐行比对版本。
- 不用 SQLite 的 `REPLACE` 冲突策略：它会隐式删除旧行再插入，有子项时违反外键（结构不用级联，见 ADR-022）。显式判断存在后 UPDATE 或 INSERT，或使用在目标 SDK 上验证过的 UPSERT。
- 数据库端口只对 UPDATE/DELETE 返回受影响行数（`update`），乐观并发一律用它判断；其余写语句用 `run`。没有写入（未调用 `run`/`update`）的事务不做提交前外键检查。事务失败后回滚也失败时抛 `SqlRollbackError`，保留两个错误，调用方不得当作已回滚。

## 备份与恢复

**格式**：逻辑数据快照（JSON），不复制数据库文件；ArkData 运行时有 `.db-wal` / `.db-shm` 伴随文件，单独复制 `.db` 不可靠。

```json
{
  "format": "nianji-backup",
  "backupFormatVersion": "<BACKUP_FORMAT_VERSION>",
  "schemaVersion": "<SCHEMA_VERSION>",
  "datasetId": "uuid",
  "exportedAt": "2026-11-05T15:00:00+08:00",
  "payloadHashSha256": "<规范化 payload 的 SHA-256>",
  "payload": {
    "settings": {}, "scriptures": [], "chapters": [], "tasks": [],
    "goalVersions": [], "longGoalHistory": [], "dailyRecords": [], "subtaskDetails": [],
    "freeDays": [], "freeItems": []
  }
}
```

- 规范化：对象键按字典序、数组按主键排序、UTF-8、无多余空白，再计算摘要。摘要只发现意外损坏，不防篡改，也不是加密。
- `settings` 收录 `app_meta` 中 `SETTING_KEYS` 所列的用户设置。旧备份缺少新增设置键时取默认；已有非法值拒绝恢复，不静默替换。
- **导出**：一致性读取全部表 → 规范化序列化 → 计算摘要 → 写入用户在系统选择器中选定的文件 → 读回核对。用户文件 URI 打开即被清空，不能做沙箱式原子替换，所以写入失败或读回不一致时提示“这个文件可能不完整，请重新导出”，并且不更新“上次导出”（`app_meta.last_export_at`，本机元数据，不进备份，恢复后保留本机原值）。
- 经典另带 `list_position`（按 `rowid` 的名次），恢复按它插入，保持列表先后。头部的格式版本与结构版本同升同降：当前导出为 2（含长期目标历史）；仍接受版本 1 的旧备份（两者都为 1、没有 `longGoalHistory`，读入后按空历史处理），更新的版本拒绝；恢复后的数据集校验另查历史是否指向备份里的日课（设备上事务内不执行外键）。
- **恢复**：解析与头部、摘要、逐行字段校验（`BackupInspect`，设置值经 `SettingsService.parseSettings`；嵌套过深触发栈溢出时同样按格式无效拒收）→ 展示备份日期、日课数、记录数并确认 → 一个排队事务（`BackupService.restore`）：读当前数据快照 → 子先父后删除全部业务行 → 父先子后插入、写设置与 `dataset_id` → 整库一致性核对（`domain/DatasetCheck`：经典品目连续、任务与目标版本、记录区间与模式、子任务明细归属、自由选品、顺序锚点）→ 把快照写入暂存文件（写完强制落盘后再改名发布）→ 提交 → 用暂存替换应用内唯一一份“恢复前备份”。任何一步失败整笔回滚、删除暂存，原数据与原有的恢复前备份不动（数据库约束错误按内容不一致 `BACKUP_INCONSISTENT` 报告，不视作环境错误）；回滚本身失败时保留暂存并升为恢复前备份、提示数据状态需要核对。启动或下次恢复前若有遗留暂存，比较其摘要与当前数据：相同则删除，不同则升为恢复前备份；暂存读不出来时改名挪开保留（`before-restore.unreadable.json`），不再拦住恢复。提交后重读各页、重新套用外观与握姿订阅。
- **还原到恢复前**走同一个 `restore`，于是恢复前备份与当前数据互换，可来回切换。
- **系统备份与手机克隆**（`application/SystemBackup.ts`、`backupextability/EntryBackupAbility.ets`）：备份扩展**不打开数据库**。应用在应用级 `filesDir` 的 `system-backup/` 发布一份导出（写在范围外的 `system-staging/`、强制落盘后再改名进来；启动、退到后台、保存成功约 5 秒后，摘要不同或旧导出读不出来时直接覆盖发布；保存的触发挂在 `SerialDatabase` 的写入提交通知上），`backup_config.json` 只包含这个目录、不包含数据库目录，所以系统备份拿到的是最近一次成功发布的快照。恢复时 `fullBackupOnly` 为 true，系统解压到扩展的 `backupDir/restore/`，扩展只在其中按文件名找到本次恢复的文件、复制为 `system-restore/incoming.json`；应用下次启动、页面拿到服务之前，先等待恢复前备份的补救，再经同一个 `restore` 导入，结果分为成功、内容问题（含数据库约束错误，不再重试）、回滚不确定（不再自动重试）、环境问题（下次再试），提示存 `app_meta.system_restore_notice`（本机元数据，不进备份），顺序为“提交 → 写提示 → 删除 incoming”以便中断后补上提示。是否参与只看解析后的数据库名是否为正式库，测试库不发布也不导入。
- 恢复只能从设置页与今日空状态进入，此时没有打开的记录面板或编辑页；恢复带回备份里的行 ID 与 `row_revision`，所以不靠版本号识别旧表单，而靠这一入口约束。
- 首版是整库覆盖，不做合并。

## 界面展示规则

- **记数圈与莲花开合换算**（每圈代表多少、画几个圈、超额与子任务分段、长经只显示当前十段；统计页莲花的 6 档开合、是否圆满过与远景归档朵数）是确定性规则，归 `domain/CountCircles` 与 `domain/LotusPond` 纯函数，页面只按结果绘制；规则含义见[产品记数圈](product.md#视觉方向念佛记数图)与[莲池与莲花](product.md#莲池与莲花)。
- **影响预览**的内容全部来自 `compareHistory` 的结果，页面不自行计算品目或部数。
- **矢量图形**：设备上 `Path` 的三次曲线命令（C）不随 `Shape.viewPort` 缩放，按原始像素绘制（2026-11-07 在 MIA-AL00 实测；直线与圆弧正常缩放）。含曲线的图形（品牌莲花）按实际像素预缩放路径（`scalePathCommands`），视口与像素一比一；线条图标只用 M、L、A、Z。同一设备上还发现：`Shape` 内出现 `if` 分支时整个图形失去视口缩放；起初为空、之后才填入命令的 `Path` 不会重新测量，须写明尺寸。所以分层图标始终绘制全部图层，每层写明 24px。守护：`tests/icon-commands.test.mjs`。
- **键盘避让**：整个应用设为压缩页面（`KeyboardAvoidMode.RESIZE`），页面不被整体上推到状态栏下；今日页只被记录面板盖住，不需要让位，设 `expandSafeArea([SafeAreaType.KEYBOARD])` 不参与压缩（否则列表会滚走一截、关面板后不复位）。记录面板关闭自带避让，按键盘高度在底部留白，整块面板露在键盘上方。
- **面板宿主**：数量、顺序、自由选品三种面板只经 `pages/record/DaySheetHost` 打开（今日页与历史页共用）；页面发打开请求（`SheetRequest`，带打开那一刻的日期），宿主负责绑定与导航，关闭后打开、新建与返回重开的决策由 `presentation/SheetSessions` 持有，旧面板关闭的回调不会关掉新面板。自由选品面板的流程在 `FreeSheetFlow`；经典快捷项按 `FreeChapterService.scripturesByRecentUse` 排序，未来已有记录日只提供当天已有自由记录的经典，补读发现记录消失后禁存并说明原因。今日页与历史页从其他标签切回时重读，共用 `presentation/LatestRead` 的请求编号守卫，只接受最新一次结果与错误；连接服务和读取修习日也计入本次请求。
- **历史导航**：日期查询同时包含可见周/月与今天以后的已有记录，以今天和最晚记录日中较晚者为前进上限。未来空格仍禁用；换周/月保留星期或日数意图后落到最近的可选日，未来已有记录日只更正已有记录。
- **顺序记录面板**：会话状态、异步请求与影响确认由纯展示层 `SequenceSheetFlow` 持有，`SequenceSheet` 只绑定状态和渲染。打开时经 `SequenceService.previewDay` 读取当天起点；之后选择与输入只调用领域纯函数 `projectSequentialDay` 即时推算区间和进度，与完整历史投影共用同一单日算术，不展开逐品数组。改动品数立即作废旧保存预览，确认时只用与当前输入一致的那份（`previewFits`），服务仍在事务内重算真实历史。只改当天且之后没有日子时直接保存；之后日期的起始品、完成部数或完成日期会变时先在面板内显示影响（`showsBookChange`、`impactView`）。`ANCHOR_CONFLICT` 不带日期，面板重读当天视图列出冲突。
- **滚动条**：所有可滚动容器（Scroll、List、Grid、WaterFlow）一律隐藏滚动条（`scrollBar(BarState.Off)`），由 `tests/scrollbars.test.mjs` 守护。
- **统计页与整屏莲池画卷**：显示模型归 `presentation/StatsSections`（各节文字与读屏整句、各品次数表归属、已归档与空状态判断、每项日课的 6 档莲花状态与档内连续微生长、圆满项数与画卷摘要），顺序通读的本轮记数圈仍由 `domain/CountCircles` 换算。莲花 6 档开合、档内连续细分进度、是否曾圆满与远景归档朵数由 `domain/LotusPond` 从 `StatsService` 补出的原始数现算；莲池与详情单莲的归一化槽位、花茎抽高／花冠微饱满／配叶由嫩渐茂及详情 4 套按 `taskId` 确定性匹配的荷叶小品构图归 `presentation/PondLayout`。浅／深 6 档莲花、4 款立体荷叶与详情 4 款碧青配叶以同名透明 WebP 存放在 `resources/base/media/` 与 `resources/dark/media/`，随深浅色原生无缝切换；纯没骨水墨水晕、贴水浮叶柔水影与圆柱渐变柔化入水嫩茎由 `pages/stats/LotusMedia.ets` 用抗锯齿 `Canvas` 现画。主页 `StatsPage` 宣纸通底叠顶／底渐进羽化雾，顶部无缝莲池（`LotusPondCanvas`，展示前 6 项活跃与远景归档）随滚动收进顶雾，下方全部活跃日课收进一整张去左侧竖签的纯净润玉汇总大卡；点莲池进独立整屏 `LotusPondPage`（路由 `stats-pond`，支持超宽横向漫游、默认不选中、点花浮淡灰绿虚线柔环与底部素宣白玉小笺）。进页播一次温润绽放微动效，从详情或画卷返回不重播，减少动效时直接呈现。`StatsService` 的任务统计带归档日与所属经典，只供页面摆放，不参与计算。页面切回与回到前台时重读，重读期间保留已显示的内容。
- **统计列表模型与详情**：`presentation/StatsListRows.statsListRows` 从同一节模型生成行文案与目标颜色，不保存派生值。活跃日课、独立次数表与归档入口分别导航到详情；固定品的经名、品序与分段单位由 `StatsService` 从已读取的经典定义提供，不从日课名推断。`stats-task` 只传 taskId，`stats-table` 只传 scriptureId，`stats-archived` 与 `stats-pond` 不传统计数据；详情重新调用 `StatsService.overview()` 并经 `statsPage` 按 id 定位。日课详情顶部居中展示「方案一 · 宋画花叶分离 · 亭亭一枝」单朵大莲（`LotusDetailHero`）与中轴主数据，数量详情以两列润玉卡呈本年／本月、下接带已记录天数的「年度累计」条列，顺序详情以润玉卡呈本轮经卷推进线与续读品目、下接默认仅列品名与次数的「各品次数」并可按需「展开详情」查看四列来源。编辑返回后重新读取；找不到目标与读取失败分开显示。
- **编辑页与日课管理页**：编辑表单的带入、改动对比、改单位确认、归档与删除确认归 `presentation/TaskEditForm`；默认归档日是规则，归 `domain/TaskRules.defaultArchiveDate`；日课管理的分组与排序结果归 `presentation/TaskManage`（交给 `reorderTasks` 的是全部任务的排列）。今日页台账为系统 `List`：长按拖动的结果经 `presentation/TaskManage.todayReorder`（只重排今天可见的日课，未开始与已归档的保持原位）交给 `reorderTasks`；左滑出编辑与归档，归档由今日页弹系统确认框；行上的记录与打开面板按 taskId 定位，不按数组位置。读屏的“更多操作”菜单内容固定，点项先收起菜单再导航或弹框。编辑页与日课管理页无论保存还是返回都带结果出栈，调用方据此重读（导航的出栈回调只在带结果时触发）。
- **底部标签栏与渐进羽化毛玻璃**：`Index.ets` 的 `Tabs` 启用 `.barOverlap(true)` 与透明底色，去除顶边硬切线；顶、底渐进羽化雾由共用组件 `pages/EdgeFog.ets` 承载（静止时 0 雾清透，列表滚入顶/底栏下方时平滑启用轻 `backdropBlur` 与 `paper_fog_*` 宣纸渐进羽化，不拦截触摸，减少动效时即时切换）；各列表底部留足 `tabBarHeight + SPACE_L` 内边距避免末项被遮。

## 单手操作与握姿

- 2026-11-26 正式移除「智感握姿」（见 ADR-021 修订）：删除 `presentation/GripSide.ts`、`infrastructure/GripSideAdapter.ets` 与 `ohos.permission.DETECT_GESTURE` 权限声明，全应用固定常规自然顺序（左读右点，确认行左确认、右取消）。
- 为保证老版本导出的备份文件无错恢复，`SettingsService.parseSettings` 保留对历史旧键 `one_hand_mode`（`FOLLOW_GRIP` / `FIXED_RIGHT`）的合法解析兼容，但不再在设置页显示、也不再订阅任何握持传感器。

## 为云同步保留的边界

云同步已搁置（ADR-012；何时重启见[产品规划·待决定事项](product.md#待决定事项)），首版不实现。首版只保持以下不需要额外成本的边界，使以后加同步不必迁移身份或日期：

- 全部主键是应用生成的稳定 UUID；`app_meta.dataset_id` 标识“这一份数据”。
- 业务日期是修习日字符串，任何时候都不换算成服务器时区。
- 每日记录、自由选品与任务都有 `row_revision` 或 `record_revision`，可作为以后检测并发修改的依据。
- 统计全部由原始记录现算，同步只需传原始记录，不传派生值。
- 备份经 `BackupStore` 端口读写，以后可以增加云存储实现。

首版**不**建同步冲突表、变更队列、远端 ID、账号模块或空的同步服务。同步范围、冲突合并规则与账号边界已于 2026-11-20 定下（ADR-030，规则见[产品规划·后续版本](product.md#后续版本)）；实现时把模块、事实所有者与不变量补进本文件。整库恢复不能当作同步使用。

## 平台待核验

以下是平台能力验证项；除注明已验证通过的，均不是已验证结论：

1. ArkData 事务与连接：`createTransaction`（IMMEDIATE）的提交与回滚、提交前外键检查（ADR-022）、UPDATE/DELETE 返回受影响行数，已于 2026-11-05 在 MIA-AL00（HarmonyOS 7.0.0.109）上由 `entry/src/ohosTest/ets/test/Database.test.ets` 验证通过。
2. 约束行为：直接写入路径的外键（`PRAGMA foreign_keys=ON` 只作用于写连接）、复合外键、`RESTRICT`、`CHECK (date(x, '+0 days') IS x)`（设备 SQLite 3.44.4 上不带修饰符的 `date(x)` 放过不存在的日期）、`UNIQUE(task_id, local_date)` 在 ArkData 上与 SQLite 参考一致，同上验证。查询结果的列顺序不保证与 SQL 书写顺序一致（实测按列名字母序），代码与测试一律按列名取值。提交或回滚本身失败的路径难以在设备上人为制造，暂无自动化覆盖。
3. 系统文件选择器的持久访问（2026-11-08 MIA-AL00 已核实：`DocumentViewPicker.save` 返回的 URI 可在本次会话内写入并读回，`select` 只列出 `.json` 并可读；是否能跨重启再次访问同一 URI 未核实，目前也不需要）。
4. 杀进程、闪退、导入中断下的恢复行为：2026-12-03 真机手动核对保存后杀进程重启，数据与统计一致；闪退与导入中断仍未自动化覆盖。
5. 系统“备份和恢复”与手机克隆的真实流程：已按 `BackupExtensionAbility` 接入。2026-11-08 开发签名版在 MIA-AL00 的“备份和恢复”中看不到念迹（华为云备份模块返回 `isSupportAppBackup = false`、`isSupportAppDataBackup = false`，仅收录应用市场上架版本）。2026-12-09 正式版上架后，用户已在真机核对系统“备份和恢复”/手机克隆流程无误。
6. 霞鹜文楷子集（ADR-025）：2026-12-03 真机核对通过——字表外生僻字自动回落系统字体且显示自然，子集文件约 3.34 MB，主包（`entry-default-signed.hap`）约 8.31 MB；OFL 许可声明位于“设置 → 关于与隐私 → 字体许可”。
7. 桌面卡片（[产品规划·桌面卡片](product.md#桌面卡片)）：2026-11-22 查 OpenHarmony 官方文档（[卡片生命周期](https://github.com/openharmony/docs/blob/master/zh-cn/application-dev/form/arkts-ui-widget-lifecycle.md)、[被动刷新](https://github.com/openharmony/docs/blob/master/zh-cn/application-dev/form/arkts-ui-widget-passive-refresh.md)、[卡片配置](https://github.com/openharmony/docs/blob/master/zh-cn/application-dev/form/arkts-ui-widget-configuration.md)、[router 事件](https://github.com/openharmony/docs/blob/master/zh-cn/application-dev/form/arkts-ui-widget-event-router.md)、[formProvider](https://github.com/openharmony/docs/blob/master/zh-cn/application-dev/reference/apis-form-kit/js-apis-app-form-formProvider.md)），只是文档结论，未在设备上验证：
   - **能做到的**：2×2 与 2×4 都在支持的尺寸里；卡片扩展（`FormExtensionAbility`）每次回调后约存活 10 秒，可做短的异步工作，耗时任务文档建议拉起主应用做完再 `formProvider.updateForm`；应用保存记录后可用 `updateForm` 按卡片编号推送新内容，卡片编号也能经 `getPublishedRunningFormInfos` 从系统查回；点卡片用 `postCardAction` 的 router 事件带参数打开 `EntryAbility`，冷启动在 `onCreate`、已在后台在 `onNewWant` 里读到，可据此弹出某项日课的记录面板。
   - **换天有限制**：定点刷新 `scheduledUpdateTime`／`multiScheduledUpdateTime` 写在 `form_config.json` 里，是固定时刻，跟不上用户自己设的日界时间；`setFormNextRefreshTime` 最短 5 分钟，可在每次刷新时算好到下一个日界的分钟数再设；定时类刷新每卡每天最多 50 次，新加的卡第一次定时刷新可偏差最多 30 分钟；卡片不可见时不刷新，等可见时补刷。所以过日界后卡片可能晚几分钟到半小时才换天。
   - **上机验证（2026-11-22，MIA-AL00，只读的最小验证卡片，未提交）**：卡片扩展能用自己的 context 以只读方式（`isReadOnly: true`）打开 `nianji.db`，与应用读的是同一个文件（`/data/storage/el2/database/entry`），一次查询加打开 4～34 毫秒，远在 10 秒存活期内；卡片扩展跑在单独的进程 `com.app.nianji:form`，不是应用进程，所以卡片要读数据须自己打开数据库，不能借应用进程里的服务对象；两边同时写的并发未测，卡片只读、不迁移、不写。卡片里用不了应用注册的霞鹜文楷（同名 `fontFamily` 显示为系统字体：字体只注册在应用进程，卡片在桌面进程里渲染）。桌面上的卡片能被 `uitest dumpLayout` 读到控件编号与文字，设备测试可以找到卡片。点卡片的 router 事件与 `setFormNextRefreshTime` 换天未上机试。卡片怎么复用今日查询见 ADR-032。正式卡片上机（2026-11-22）又发现三点，均已按此实现：卡片进程里开读事务报 801“Capability not support”，只读连接改为直接读；一直开着的只读连接看不到应用之后的写入，卡片扩展改为每次读新开、读完即关；卡片页面的 `ForEach` 键只用日课编号时，同一项记录后那一行不重画，键须含行内容。卡片 call 事件在应用里 `readString()` 读到的是 postCardAction 的 params 原样 JSON（含 method）。只读连接上开 DEFERRED 读事务在应用进程里可行（2026-11-22 同机设备测试，临时用例未入库）：读事务里先查一次，另一连接随即写入并提交、没有报错也没被挡住，读事务里再查仍是写入前的数，提交后才看到新数，说明读到的是同一时刻的数据；这只在同一进程的两个连接上测过，SQLite 的锁按文件，跨进程应相同，未在卡片进程里复测。只读连接与写连接上 `PRAGMA journal_mode` 都查不出行，日志模式没直接读到。2026-12-03 真机手动核对通过：2×2 与 2×4 卡片添加、“记 N”后台直记、4 秒内撤销与过日界换天均表现正常。
8. 系统中国农历（[农历与斋日](product.md#农历与斋日)，ADR-033）：SDK 26 的 `@ohos.i18n` 声明里有 `getCalendar(locale, 'chinese')`（字段含 `is_leap_month`）与 `getChineseCalendar`；2026-11-22 真机核对通过（`LunarOnDevice`：2024～2026 年春节、2023 年闰二月与 2025 年闰六月首日、两年中秋、小月廿九与大月三十共 10 天）；纪念日列表里 2027 年春节显示为 2 月 6 日，与官方历书一致。注意：电脑上 Node 自带的 ICU 把这年春节算成 2 月 7 日（朔在北京时间午夜前几分钟），不能拿 Node 当万年历用。

相关官方资料：[ArkData 常见问题](https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/data-faq)、[ArkData API 变更清单](https://developer.huawei.com/consumer/cn/doc/doccenter-release-notes/js-apidiff-arkdata-b123sp18)、[数据存储方案如何选择](https://developer.huawei.com/consumer/cn/doc/doccenter-dev-faq/faqs-local-database-management-38)。

## 重要决策

ADR-001～012 由 2026-11-05 的 v0.2 需求审查和 v0.4 工程设计确定，原文存于 `_archive/v0.2-v0.4/`；ADR-013 起为 v0.5 新增。日后只修改受影响的决策并注明替代关系。

| ID | 状态 | 决定与理由 |
|---|---|---|
| ADR-001 | Accepted | 只做事后登记，不做实时计数、电子念珠、经文库；用户已用其他工具计数 |
| ADR-002 | Accepted | 底层只有 `COUNT` 与 `SEQUENTIAL` 两类任务，固定品是绑定某品的 `COUNT` 预设；避免五种重叠类型 |
| ADR-003 | Accepted | 每任务每修习日一份汇总记录，写入为 SET；符合事后登记习惯，消除叠加歧义 |
| ADR-004 | Accepted | 完整部数唯一来源是同一顺序任务的完整轮次；固定品、自由选品、其他任务与单篇“部”均不折算 |
| ADR-005 | Accepted | 自由选品是临时记录，不进每日任务分母 |
| ADR-006 | Accepted | 子任务只一层，直接总量与分项互斥，子项目标和等于父目标；避免双计 |
| ADR-007 | Accepted | 目标按生效日版本化，默认次日生效；旧日达标结论不被改写 |
| ADR-008 | Accepted | 经典结构被引用后锁定，变更须另建经典；防止历史被重新解释 |
| ADR-009 | Accepted | 顺序日记录存段数加推定起始段锚点；历史修改走预览、确认、乐观并发提交 |
| ADR-010 | Accepted | 本地 RDB 是唯一真源，统计全部现算，不持久化缓存 |
| ADR-011 | Accepted，ADR-016 修订 | 逻辑备份、整库覆盖恢复；云端只预留存储接口 |
| ADR-012 | Accepted，2026-11-05 修订（用户确认） | 首版离线、无账号。云同步 2026-11-22 起搁置（用户决定），正式上线后有大量用户提出需要时再研究；首版只保留[必要边界](#为云同步保留的边界)，不预建同步或账号模块；做法见 ADR-030 |
| ADR-013 | Accepted 2026-11-05（用户决定） | 文档按卷舒治理结构重组：产品规划、技术设计、质量与验收、工作清单四份正文，AGENTS 规定归属与写法，Markdown 唯一正文；旧版文档原样归档 |
| ADR-014 | Accepted 2026-11-05（用户确认默认3点） | 引入日界时间，作为用户设置项保存在 `app_meta.day_start_hour`，未设置时取 `DEFAULT_DAY_START_HOUR`；理由是晚课常过零点，按自然日记录会错记到次日。修改日界不搬动历史，设置随备份恢复 |
| ADR-015 | Accepted 2026-11-05 | 分段单位归经典（`scripture.segment_unit`），顺序任务不再存单位；《华严经》按卷、《金刚经》按分，单位写死为“品”不符合实际，且两处存单位会成为双真源 |
| ADR-016 | Accepted 2026-11-05 | 恢复前强制自动备份当前数据；备份格式标识改为 `nianji-backup` 并在首发前冻结；备份收录用户设置 |
| ADR-017 | Accepted 2026-11-05；2026-11-21 修订（用户选定） | 开始日期可提前、可推后至首条记录；归档日须晚于最后记录，可取消归档；无记录的任务可删除，已归档的任务可连同全部记录删除 |
| ADR-018 | Accepted 2026-11-05，计划 A 落实 | 业务规则唯一可执行版本在 `entry/src/main/ets/domain/`，原参考实现已删除；domain 与 application 用不依赖平台的 `.ts`，在 Node 上直接测试；ArkTS 编译只覆盖页面可达的文件，所以这两层由检查脚本用 SDK 自带 TypeScript 做严格类型检查；黄金样例保留在 `tests/fixtures/` |
| ADR-019 | Accepted 2026-11-05 | 只有其他已有日期的推定起始段变化才要求重新确认；修改基线时所有已有日期都参与比较。理由是只变部数不会重新解释用户读过哪些段 |
| ADR-020 | Accepted 2026-11-05（用户选定），2026-11-06 修订（用户选定） | 界面采用“念佛记数图”视觉方向，记数圈为唯一标志性元素，今日最多10圈并按目标换算（能整除时每圈一样多）、长期目标用108瓣重瓣莲花（原为莲花轮廓内的108圈点阵，用户认为不美观；2026-11-20 统计页改为莲座塔，见 ADR-029）；系统骨架用鸿蒙原生组件，品牌体现在配色、字体与记数圈。替代 v0.3 原型。理由：最贴近居士手填记数图的习惯；固定圈数解决上万声无法画圈的问题 |
| ADR-021 | Superseded 2026-11-26（用户决定正式移除智感握姿） | 原支持智感握姿换边与 `ohos.permission.DETECT_GESTURE` 权限；2026-11-26 重塑今日页/历史页与全应用交互时正式移除智感握姿开关、传感器适配与镜像布局，统一固定左读右点自然构图；仅保留 `SettingsService.parseSettings` 对旧备份中 `one_hand_mode` 键的静默兼容以保障老备份恢复 |
| ADR-022 | Accepted 2026-11-05（设备核验发现） | ArkData 的查询走读连接、`createTransaction` 事务跑在单独连接上，`PRAGMA foreign_keys` 只作用于写连接，事务内不执行外键。处理：事务提交前执行 `PRAGMA foreign_key_check`，违规回滚并报约束错误；电脑端事务用 `defer_foreign_keys` 使报错时机一致；结构不用 `ON DELETE CASCADE`，子记录由服务显式删除；初始化以试写孤儿记录确认外键。代价：事务内外键错误在提交时才报告；旧式 `beginTransaction` 事务内读不到自己的写入，不采用 |
| ADR-023 | Accepted 2026-11-06（用户确认） | 新增 `presentation/` 层承载显示文案与界面判断，页面只摆放与绑定。理由：页面代码在电脑上跑不了测试，逻辑写进页面只能靠真机界面测试，慢且覆盖弱；放进 `application/` 又会把界面文案混进用例 |
| ADR-024 | Accepted 2026-11-06（用户确认） | 数据库调用由包在数据库端口外的一层统一排队、依次执行，页面不自行保证先后。理由：数据库同一时刻只允许一个事务（含只读短事务），同时发出时第二个会失败，电脑端已复现；由一处排队比要求每个页面串行可靠。代价：前提是服务不在事务回调里再直接调用数据库，否则互相等待 |
| ADR-025 | Accepted 2026-11-06（用户选定） | 霞鹜文楷只打包一个字重，并子集化为 GB2312 全部汉字加界面文案用字与常用符号，子集由脚本从字体原件生成并提交进库；字表外的字由系统字体显示。理由：一个字重原件约 26 MB；日课名由用户输入，只收界面用字不够 |
| ADR-026 | Accepted 2026-11-08（用户决定） | 外观为应用级设置，存 `app_meta.color_mode`，默认跟随系统；设置页“深色模式”“跟随系统”两个互斥开关，两个都关为浅色。由 `infrastructure/Appearance` 调 `ApplicationContext.setColorMode` 套用：SDK 要求在首页 `loadContent` 之后调用，所以启动时先按系统外观显示首页，数据库就绪后再套用；不为此推迟首页加载。随备份导出与恢复 |
| ADR-027 | Accepted 2026-11-08（用户决定）；2026-11-21 被 ADR-031 替代，内嵌表单已移除 | 唯一联网点是设置里的“问题反馈”页：`pages/settings/FeedbackPage.ets` 用系统 `Web` 内嵌飞书表单，地址与预填（`prefill_版本号`）只在 `presentation/Feedback.ts`，顶层导航只放行 https 的 `feishu.cn` 及子域；应用只申请 `ohos.permission.INTERNET`，不建网络模块、不发请求，记录不离开本机。`tests/feedback-boundary.test.mjs` 守护“网络权限只此一项、只有反馈页引用 Web 与网络接口”。理由：用户要求在应用内直接填写反馈；系统浏览器打开虽不需联网权限，但要离开应用。对 ADR-012 的修订：首版仍无账号、无同步，离线范围改为“除问题反馈外” |
| ADR-028 | Accepted 2026-11-08（用户选定） | 字体按标题、名称角色取用，三档语义见产品规划“视觉方向”；数字、按钮与说明始终用系统字体，避免文楷单字重与生僻字覆盖影响常读内容。字体名唯一来源在纯层 `FontPrefs`，`Theme` 重导出注册名，避免纯层反向依赖页面。设置由 `SettingsService` 保存，提交成功后通知 `FontSignal`；启动及备份恢复经同一套用函数重建投影。`FontScaleAdapter` 在启动、页面保存与备份恢复后统一调用平台字号接口；启动时在任何应用覆盖之前捕获系统字号，首次跟随系统不调用接口，自选切回时恢复捕获值。固定档位直接替换系统倍数，布局信号以受应用上限约束的生效倍数为准；真机核对（2026-11-08）：本进程调用过设置接口后，平台不再下发系统字号变化，`settings.display.FONT_SCALE` 也读不到实际字号（恒为 1），直到进程重启；平台无“恢复跟随”接口，故切回跟随系统后由字体页提示“重新打开念迹后生效”（用户选定），不自动重启 |
| ADR-029 | Accepted 2026-11-20（用户选定），已实现 | 长期目标保留历史：`task.long_goal` 仍是当前目标的唯一所有者；新表只记“被替换掉的旧目标”（目标值与替换日），由 `TaskService` 在改长期目标的同一事务里写入。统计页莲座塔“圆满过”由历史与记录现算：某个旧目标在替换日的累计已达到即为圆满过。迁移只建新表、升结构版本，不改现有行；本版之前改过的目标没有历史，算不到。不在日课上存“曾圆满”标记（派生值，补记、删除后会与记录不一致），也不改成整表版本（与 `task.long_goal` 长期双写，删列又要重建表）。这是第一次结构迁移，需同时让恢复接受结构版本 1 的旧备份。见[实施计划](superpowers/plans/2026-11-20-stats-pagoda.md) Task 1 |
| ADR-030 | Accepted 2026-11-20（用户选定），未实现；2026-11-22 起随云同步搁置 | 云同步用整份快照三方合并：本机留上次同步的基准快照，与云端快照分别比较后由纯函数 `domain/SyncMerge` 按业务单位（以自然键识别，如日课 + 日期）合并，云端只存一份带版本号与代次的快照、仅在版本未变时覆盖。理由：合并规则不依赖云端，将来可换跨平台后端；删除由“基准有、现在无”识别，不需删除标记、不改 ADR-022；复用备份格式、校验与 `DatasetCheck`。不选逐行增量同步（每表加删除标记与修改时间，迁移大、与华为绑得紧），不选系统端云同步（冲突由平台决定，做不到“两值都保留可换回”，仅鸿蒙可用）。后保存按不倒退的保存时刻判断，跨设备时钟偏差由“两值都保留、可换回”兜底。需结构版本 3 与备份格式 3。细节与开工前关卡见[云同步设计](superpowers/specs/2026-11-20-cloud-sync-design.md) |
| ADR-031 | Accepted 2026-11-21（用户决定），已实现；2026-11-28 修订（用户决定）；2026-12-06 补充隐私政策外链；替代 ADR-027 | 问题反馈是念迹自己的表单，经自建服务器转成邮件；2026-11-28 起表单放在网页上，**App 本身不联网、不申请 `ohos.permission.INTERNET`**。App 侧：帮助页“问题反馈”调用 `infrastructure/FeedbackLink.ets` 的 `openFeedbackPage`，经 `UIAbilityContext.openLink`（不需要联网权限）用系统浏览器打开 `presentation/FeedbackLink.ts` 里登记的 `https://feedback.ibooks.cc/`，网址只附带版本号 `?v=`；2026-12-06 起“关于与隐私 → 隐私政策”同样经该适配器 `openPrivacyPolicyPage` 用系统浏览器打开华为托管隐私声明（优先调用 `@kit.AppGalleryKit` 的 `privacyManager.getAppPrivacyMgmtInfo()` 读取动态托管链接，开发签名未关联或读取失败时回落到 `presentation/FeedbackLink.ts` 登记的华为托管地址）。App 中所有网址字面量集中登记在 `presentation/FeedbackLink.ts`，`openLink` 只在 `infrastructure/FeedbackLink.ets` 调用；浏览器拉不起时所在页面就地提示。服务端（`server/feedback/`，阿里云函数计算，华东1杭州，域名 `ibooks.cc` 是用户唯一已 ICP 备案的域名）：GET `/` 给表单页，GET `/form.mjs`、`/rules.mjs`、`/limits.mjs` 给它的脚本（`site.mjs`），其余 GET 回 404，GET 不限频、不存储；页面带 CSP，只能加载本站脚本、只能连本站。网页在浏览器里按 `limits.mjs` 把截图压成 JPEG，以同源 `application/json` POST 到 `/v1/feedback`（文字、选填联系方式、至多 3 张截图、版本号；没有版本号时记“未知”）。限制只定义在 `limits.mjs`，网页规则 `rules.mjs` 与服务端校验共用。POST 处理不变：先按来源 IP 与总量两个计数都未满再各加一（IP 只以加盐散列出现在当天计数对象名里，不随反馈保存），再把原件存入 OSS，最后用阿里云邮件推送把正文和截图附件发到开发者的 QQ 邮箱（开发者靠微信的“QQ 邮箱提醒”收到通知）；存 OSS 在前，邮件失败不丢反馈，发信失败回 202，网页把 202 视为已收到；SMTP 设连接/握手/读写超时（总和小于函数超时）。服务端只接受 `Content-Type: application/json`（可带 `charset`）的合法 UTF-8 请求体，否则回 415（跨站网页用 `text/plain` 简单请求可绕过预检借访客浏览器提交）；请求体须是合法 UTF-8 且正文不含 U+FFFD，否则回 400（函数计算进入函数前已按文本解码，非法字节变成替换符；GBK 字节恰好构成合法 UTF-8 的仍无法识别，属已知限制）。不带设备标识，限频由服务端按来源 IP 做；限额拒收回 429 并带 `rules.mjs` 的 `DAILY_LIMIT` 说明，函数实例占满时平台也回 429（同步调用不排队）但不带它，网页据此分别提示“明天再试”与“稍后再试”。实例上限仍为 2（2026-11-28 用户决定：没有多人同时提交的证据前不加）。防机器人（2026-11-28 用户决定）：GET `/` 每次在页面里放一枚服务端签发的令牌（签发时刻 + HMAC 签名，密钥沿用 `IP_SALT`、签名内容带 `form:` 前缀，部署不新增环境变量；页面 `no-store`），POST 必须带回令牌与陷阱栏内容：伪造或缺令牌回 400，超过 `maxFormAgeMs` 回 410（网页提示刷新后再发）；陷阱栏有字或打开不到 `minFillMs` 的回 201 但不计数、不存、不发信，只记一行日志——这样只会自动填表或拿到页面立刻提交的脚本占不掉每天的总量，真人无感。挡不住专门针对的脚本（拿令牌等几秒、同一令牌在有效期内可重复用），那一层仍靠限频与费用预警；没选人机验证（要引入第三方脚本，与网页只连本站冲突），真出现针对性滥用再议。守护：`tests/feedback-boundary.test.mjs`（App 不声明联网权限，任何源文件不引用网络接口或 `Web`，登记网址与 `openLink` 只在上述两处）、`tests/feedback-server.test.mjs`、`tests/feedback-web.test.mjs`。服务端部署须用户授权。理由（2026-11-28）：去掉联网权限，App 在权限与隐私上做到完全离线；代价是填写反馈要离开 App 到浏览器，截图在浏览器里压缩，部分浏览器读不出的格式（如 HEIC）会提示换一张。没选：只给一键复制邮箱（用户选了网页表单，复制邮箱暂不加）；App 内保留原生表单（必须保留联网权限）。2026-11-21 原决定的理由：飞书不便通知、手机上不便查看，且外观不能定制；用户最常看微信，邮件也开着通知。没选：飞书或企业微信机器人 Webhook 直连（地址写进安装包，等于公开，挡不住刷写）、第三方推送服务（多一家经手）、系统邮件分享（要用户自己发送） |
| ADR-032 | Accepted 2026-11-22（用户选定），已实现 | 桌面卡片与今日页共用同一个查询和同一套文案，只换数据库连接。数据库端口增加“一致读取”，`DayQueryService` 只依赖这项只读能力：应用里仍走现有的排队写事务，行为不变；卡片扩展在自己进程里以只读方式打开 `nianji.db`，一致读取用 DEFERRED 读事务；卡片进程不支持开事务时退为直接读，最坏在应用写入的一瞬间差一笔，下次推送纠正；卡片扩展每次读都新开连接（见平台待核验第 7 项）。“今天是哪个修习日”的读设置部分拆成只读函数，两边共用。卡片内容由 `presentation/` 的一个纯函数从当天视图算出，行尾沿用今日页 `taskRow`。两条更新路径：记录写入后应用用自己的查询算好、`updateForm` 推送；添加卡片和过日界由卡片扩展自己查。不只靠应用推送，因为应用没开时卡片也要换天。2026-11-22 用户改为中卡可直接记目标：卡片与卡片扩展仍只读，写入一律由应用进程经规范用例完成（卡片 call 事件后台拉起 `EntryAbility`，需 `KEEP_BACKGROUND_RUNNING` 权限），数据库仍只有应用一个写者；call 事件读到的参数串为 params 原样 JSON，解析不出不写入；写完应用立即推送卡片。2026-11-28 用户改为一点即记 + 约 4 秒原地撤销，取消“点两下确认”：卡片扩展不再处理 message 事件，撤销的计时与待撤销项都在应用进程；小卡点“记 N”后主体立即切到下一项（或进度页）不阻塞连续记录，仅借顶部眉栏／进度底行轻示 4 秒撤销；绑定数据把撤销状态拆为顶层非空基础字段（空串清除）并附递增序号，避免跨进程嵌套 `null` 覆盖失效；应用进程在后台被冻结时 4 秒收起可能推不出去，所以撤销态推送时把下次定时刷新设为最短间隔，卡片扩展自己的刷新不带撤销态，残留的“撤销”最多停到那时，期间再点也只在 10 秒内生效 |
| ADR-033 | Accepted 2026-11-22（用户选定），已实现 | 农历与斋日只显示、现算、不存储。公历到农历的换算用系统 `@ohos.i18n` 的中国农历，只在 `infrastructure/LunarCalendar` 一处调用：按修习日的年月日取当天正午换算（不用当前时刻，免得日界前后取错天），输出农历月（平台月份从 0 起，在适配器内换成从 1 起）、日、是否闰月、是否小月（从这天往后数到“三十”，落在下月初一即小月，不依赖未核实的月长接口）。十斋日与纪念日的判定、纪念日名单归 `domain/Observances`，是纯函数与只读常量，在电脑上测试；日期行、第二行与读屏整句归 `presentation/`，今日页与历史页共用。页面拿到修习日后调用适配器，把结果交给展示层，自己不写规则。农历与标记不建表、不进备份；唯一存下的是设置里的总开关 `app_meta.lunar_marks`（缺行为打开），由 `SettingsService` 写，随备份导出与恢复，关掉时页面不调适配器。纪念日列表（今日页点日期行进入）由 `domain/Observances.nextMemorials` 从修习日起逐日换算，每个纪念日取下一次，最多查 400 天（含闰月的一年也覆盖）；同样现算、不存储。不自带农历表、不引第三方库：系统已有这项能力，自带表还要维护到哪一年；系统换算已上机核对，见平台待核验第 8 项 |
| ADR-034 | Accepted 2026-12-09（用户选定），已实现 | V1.1 打包四项能力并一次性升至结构与备份版本 3（兼容恢复 v1/v2 旧备份）：① 重复周期独立建表 `task_schedule_version`，不并入 `task_goal_version`，使改周期不触发子任务记录兼容性检查、老数据缺行即默认为 `EVERY_DAY`；改开始日期时同步执行 `rebaseScheduleVersions`。② 暂停日课独立建表 `task_pause` 并限定仅从今天或未来起暂停（`start_date >= today`、不回溯改写历史达标结论），保留已结束的历史暂停段且同任务各段 `[start_date, resume_date)` 互不重叠、至多 1 条未结束暂停；采用左闭右开 `[start_date, resume_date)`（`resume_date` 为“恢复日期”，空为手动恢复），匹配系统 `DatePickerDialog` 交互且消除“含不含当天”歧义；当天或未来起暂停提前恢复时直接删行（不触 `resume_date > start_date` 约束），早于今天开始的暂停恢复时截断为 `today`；已生效归档日课不许改周期或暂停。③ 农历周期判定通过 `application/LunarPort` 注入 `infrastructure/LunarCalendar`，使纯层不依赖平台且桌面卡片只读进程可直接复用系统农历，不内置万年历表，且不受 `app_meta.lunar_marks` 显示开关影响。④ 每日一行回向与备注独立建表 `daily_note`（主键 `local_date`，不复用 `daily_record.note`），避免依附具体日课导致单日多条或无日课记录无法写回向，未来日期只拦新建，并严格隔离于记录天数与历史日历圆点之外。⑤ 月度/年度回顾与自定义区间报数合并为同一只读引擎 `ReviewService` + `domain/RangeStats`，统一三段同构页面与半屏「报数纸笺」，纯现算不存储 |
| ADR-035 | Accepted 2026-12-15（用户决定），已实现 | 引入确定性优先全套工程治理体系并确立跨端（HarmonyOS / Android / 未来可能 iOS）共享真源契约：① 根级新增 ≤ 100 行慢变量权威地图 `ARCHITECTURE.md` 与机器校验到期日的例外租约表 `EXCEPTIONS.md`，将 `AGENTS.md` 瘦身为 `Rule ↔ Enforcer` 表并锁死上限与 `CLAUDE.md` 单源指针；② 新增双向 AST 架构棘轮（`scripts/architecture-ratchets.mjs` + `tests/architecture-ratchet.test.mjs`，含削除文件防复活门禁）、单写主权威守卫（`tests/canonical-authority-guard.test.mjs`）、死代码与孤儿资源守卫（`tests/dead-code-and-orphan-resources.test.mjs`）、纯层平台中立守卫（`tests/platform-neutrality-guard.test.mjs`）与测试质量守卫（`tests/test-quality-guard.test.mjs`）；③ 引入通用有界 BFS 协议模型检测（`tests/helpers/bfs-model-check.mjs` + `tests/protocol-bfs-model-check.test.mjs`）、定向 AST 变异测试（`scripts/mutation-test.mjs`）与 Rule-to-Guard 确定性 Eval 套件（`tests/evals/`）；④ 将 `docs/design/design.css` 升级为 `scripts/design-tokens.mjs` 单向生成各端色表（鸿蒙 `color.json` 与未来安卓 `NianjiColors.kt`）；⑤ 升级 `.githooks/pre-commit`（Stage 0 `<1s` 快速门禁防密钥/签名/大文件/Schema 漏升版/LOC 余量冻结 + 非阻断文档与高杠杆提醒）、新增 `.githooks/pre-push` 全量门禁、接入 `.agents/hooks.json` Antigravity Stop Hook，并为 `scripts/check.ps1` 增加有界超时进程树清理 |

## 模块地图

状态只描述实现范围，不代表验证结果。

| 功能 | 入口 | 状态 |
|---|---|---|
| 修习日与日界 | `domain/LocalDate.ts` `practiceDate`、`isValidLocalDate` | 已实现 |
| 顺序投影与历史影响 | `domain/Sequential.ts` `projectSequential`、`compareHistory`、`findAnchorConflicts`、`chapterVisitCounts` | 已实现 |
| 目标版本与当日状态 | `domain/Goals.ts` `validateGoalVersion`、`goalOn`、`dayStatus` | 已实现 |
| 日记录与自由选品校验 | `domain/DailyRecord.ts` `checkNotFutureDate`、`isEffectiveOn`、`isArchivedBy`、`checkRecordDate`、`normalizeEntry`、`dayActual`、`normalizeFreeDay`、`sameEntry`、`sameFreeItems` | 已实现 |
| 任务生命周期规则 | `domain/TaskRules.ts` `checkArchiveDate`、`checkActiveFromChange`、`checkTaskDeletable` | 已实现 |
| 累计、天数口径与今日概览 | `domain/Stats.ts` `countTotal`、`practiceDayStats`、`todaySummary` | 已实现 |
| 记数圈换算 | `domain/CountCircles.ts` `circleUnit`、`dailyCircles`、`subtaskCircles`、`sequentialCircles`、`longGoalCircles` | 已实现 |
| 数据库端口与初始化 | `application/SqlPort.ts`、`application/DatabaseSetup.ts` `prepareDatabase` | 已实现 |
| ArkData 实现 | `infrastructure/RdbDatabase.ets` `RdbDatabase.open/run/update/query/transaction` | 已实现（ArkData 已核验） |
| 数据库结构 | `domain/Schema.ts` `SCHEMA_STATEMENTS`、`SCHEMA_VERSION` | 已实现（ArkData 已核验） |
| 渐进羽化毛玻璃 | `pages/EdgeFog.ets`（方案 B 顶/底渐进羽化雾） | 已实现 |
| 设置与修习日 | `application/SettingsService.ts` `getSettings`、`setDayStartHour`、`setColorMode`、`setFontStyle`、`setFontScale`、`setOneHandMode`、`today` | 已实现；字号经 `infrastructure/FontScaleAdapter` 套用 |
| 经典与分段 | `domain/Scripture.ts`；`application/ScriptureService.ts` `createScripture`、`updateScripture`、`deleteScripture`、`getScripture`、`listScriptures`、`getUsage`；`deleteScripture` 在一个事务里复查日课引用（含已归档），被日课引用即拒绝，否则依次删自由选品明细与汇总、品目、经典；经典页的删除说明与确认语由 `presentation/ScriptureForm.ts` `scriptureDeleteBlocked`、`scriptureDeleteConfirm` 生成 | 已实现 |
| 任务管理 | `domain/TaskRules.ts` `validateTaskDefinition`、`checkStartDate`；`domain/Goals.ts` `goalChangeEffects`、`rebaseGoalVersions`；`application/TaskService.ts` | 已实现 |
| 数量日记录 | `application/DailyRecordService.ts` `setDailyQuantity`、`replaceDailySubtasks`、`deleteDailyRecord`、`getDailyRecord` | 已实现 |
| 自由选品 | `application/FreeChapterService.ts` `replaceFreeChapterDay`、`deleteFreeChapterDay`、`getFreeChapterDay` | 已实现 |
| 顺序记录与顺序基线 | `domain/TaskRules.ts` `checkSequentialBaseline`；`application/SequenceService.ts` `previewDay`、`previewBaseline`、`confirmEdit` | 已实现 |
| 今日与历史某日 | `application/DayQueryService.ts` `dayView`、`recordedDates`；顺序历史读取：`application/SequenceService.ts` 导出的 `readSequence` | 已实现 |
| 桌面卡片 | `presentation/WidgetView.ts`（含 `cardRecordTask`、`widgetRowKey`）；`infrastructure/ReadOnlyRdbDatabase.ets`、`WidgetCards.ets`、`WidgetPublisher.ets`；`formability/TodayFormAbility.ets`；`widget/pages/TodaySmallCard.ets`、`TodayMediumCard.ets`；配置 `resources/base/profile/form_config.json` | 已实现；2026-12-03 真机手动核对通过（外观、直记撤销与换天） |
| 统计查询与莲池 | `domain/Sequential.ts` `bookCompletions`；`domain/LotusPond.ts`；`application/StatsService.ts` `overview`；`presentation/PondLayout.ts`、`StatsSections.ts`、`StatsListRows.ts`、`StatsDetails.ts`；`pages/stats/StatsPage.ets`、`LotusPondPage.ets`、`LotusPondCanvas.ets`、`LotusDetailHero.ets` | 已实现 |
| 备份与恢复 | `application/BackupService.ts` `exportBackup`、`markExported`、`inspect`、`restore`、`settlePendingSnapshot`；`domain/DatasetCheck.ts`；系统备份 `application/SystemBackup.ts` `refreshExport`、`importIncoming` | 已实现 |
| 帮助与问题反馈 | 帮助页 `presentation/Help.ts`、`pages/settings/HelpPage.ets`（App 全程不联网）；打开反馈网页 `presentation/FeedbackLink.ts` `feedbackUrl`、`infrastructure/FeedbackLink.ets` `openFeedbackPage`；服务端 `server/feedback/handler.mjs` `handleFeedback`（GET 网页经 `site.mjs` `siteResponse`）、`aliyun.mjs` `handler`，网页规则 `rules.mjs`、交互 `form.mjs`，见 ADR-031 | 已实现；网页已部署，2026-12-03 真机 L3 全链路核对通过 |
| 农历与斋日 | 换算 `infrastructure/LunarCalendar`（导出 `systemLunarPort` 供 `application/LunarPort`）；判定与名单 `domain/Observances.ts`；文字与读屏 `presentation/LunarText.ts`；纪念日列表 `presentation/MemorialList.ts` 与 `pages/today/MemorialPage.ets`；开关 `SettingsService.setLunarMarks`，见 ADR-033 | 已实现 |
| 重复周期与暂停 | 规则 `domain/Schedule.ts`；写者 `application/TaskService.ts`；展示 `presentation/ScheduleForm.ts`；界面 `pages/task/ScheduleSheet.ets`、`PauseSheet.ets`、`pages/record/OffPlanGroup.ets`，见 ADR-034 | 已实现 |
| 每日回向与备注 | 规则 `domain/DailyNote.ts`；服务 `application/DailyNoteService.ts`；展示 `presentation/NoteSheetView.ts`；界面 `pages/today/NoteSheet.ets`、`pages/record/DailyNoteStrip.ets`，见 ADR-034 | 已实现 |
| 回顾与报数 | 规则 `domain/RangeStats.ts`；服务 `application/ReviewService.ts`；展示 `presentation/ReviewView.ts`；剪贴板 `infrastructure/Clipboard.ets`；界面 `pages/stats/ReviewPage.ets`、`ReportSheet.ets`，见 ADR-034 | 已实现 |

## 关键不变量

“守护测试”是实际执行该规则的测试文件；“无”表示目前没有自动化覆盖，补测列在[工作清单](work.md)。

| 编号 | 不变量 | 写者或执行位置 | 守护测试 |
|---|---|---|---|
| I01 | 一个任务一个修习日最多一条日记录 | 数据库 UNIQUE | `tests/schema.test.mjs` |
| I02 | 一部经一个修习日最多一份自由选品汇总，每品一个次数 | 数据库 UNIQUE | `tests/schema.test.mjs` |
| I03 | 实际量为不超过单日上限（`MAX_DAILY_QUANTITY`）的正整数；未记录不是0；子项全为0即无记录 | `normalizeEntry` + 数据库 CHECK | `tests/daily-rules.test.mjs`、`tests/schema.test.mjs`、`tests/daily-record-service.test.mjs` |
| I04 | 子任务模式下当天实际量只来自子项之和，不另存父总量；直接与分项互斥 | `dayActual`、`DailyRecordService` | `tests/daily-rules.test.mjs`（求和）；互斥替换：`tests/daily-record-service.test.mjs` |
| I05 | 完整部数只由同一顺序任务的基线与日记录推出 | `projectSequential` | `tests/sequential.test.mjs` |
| I06 | 固定品与自由选品永不改变顺序部数 | 来源分表，顺序投影只读顺序记录 | 结构保证；服务层：`tests/sequence-service.test.mjs` |
| I07 | 经典被引用后结构锁定 | `ScriptureService` | `tests/scripture-rules.test.mjs`、`tests/scripture-service.test.mjs`、`tests/task-service.test.mjs` |
| I08 | 旧日期按当日生效的目标版本判定 | `goalOn` | `tests/daily-rules.test.mjs` |
| I09 | 顺序历史修改先预览、确认、比对 revision 后提交；取消或冲突不改数据 | `compareHistory`、`SequenceService` | 预览：`tests/sequential.test.mjs`；确认、取消不变与冲突：`tests/sequence-service.test.mjs`、设备 `Services.test.ets` |
| I10 | 提示保存成功的数据在重启或崩溃后可读；失败不半提交 | 事务 | 无 |
| I11 | 同一原始数据在所有页面得出相同统计 | 统计只走规则函数 | 结构保证 |
| I12 | 备份恢复后统计与导出前相同；失败不破坏原库；恢复前自动备份 | `BackupService` | `backup-service`、`backup-dataset`、`backup-format`；设备 `Services.test.ets`（往返与损坏文件） |
| I13 | 记录模式与任务类型匹配 | `normalizeEntry` | `tests/daily-rules.test.mjs` |
| I14 | 记录日期是真实日期、不在未来、在 [开始日, 归档日) 内 | `checkRecordDate` + 数据库 CHECK | `tests/daily-rules.test.mjs`、`tests/schema.test.mjs` |
| I15 | 子项键属于当日生效的子任务配置 | `normalizeEntry` | `tests/daily-rules.test.mjs`；按记录日取配置：`tests/daily-record-service.test.mjs` |
| I16 | 自由选品的品属于该经；空明细即删除当日汇总 | `normalizeFreeDay` + 数据库外键 | `tests/daily-rules.test.mjs`、`tests/schema.test.mjs`、`tests/free-chapter-service.test.mjs` |
| I17 | 修习日由本地时钟与日界时间求得；修改日界不搬动已有记录 | `practiceDate`、`SettingsService` | 换算：`tests/local-date.test.mjs`；不搬动：`tests/task-service.test.mjs`；设置保存与重开：`tests/settings-service.test.mjs` |
| I18 | 顺序任务的单位只来自经典 | 数据库 CHECK | `tests/schema.test.mjs` |
| I19 | 归档、开始日期调整与删除不让任何记录落在任务区间外 | `TaskRules.ts` | `tests/daily-rules.test.mjs`、`tests/task-service.test.mjs` |
| I20 | 每日目标不超过单日上限，“按目标记录”总能保存 | `validateGoalVersion` | `tests/daily-rules.test.mjs`、`tests/task-service.test.mjs` |
| I21 | 重复周期至少覆盖 1 天且合法；暂停开始日不早于今天、恢复日若非空则严格晚于开始日；同任务各暂停区间 `[start_date, resume_date)` 互不重叠、至多 1 条无限期暂停（`resume_date IS NULL`）且至多 1 条未结束暂停 | `domain/Schedule.ts`、`TaskService`、`DatasetCheck` + 数据库 CHECK | `tests/schedule-rules.test.mjs`、`tests/schema.test.mjs`、`tests/task-service.test.mjs`、`tests/backup-dataset.test.mjs`、设备 `Services.test.ets` |
| I22 | 非计划日与暂停日不计入当日分子分母与达标要求；实际记了数时累计、部数与记录天数照常计入；当日无任何计划内有目标任务时不计达标天 | `domain/Stats.ts`、`DayQueryService`、`StatsService`、`ReviewService` | `tests/daily-rules.test.mjs`、`tests/day-query-service.test.mjs`、`tests/stats-service.test.mjs`、`tests/review-service.test.mjs`、`tests/presentation-today.test.mjs`、`tests/presentation-widget.test.mjs`、设备 `Services.test.ets` |
| I23 | 每日回向与备注按修习日唯一、纯文本不超过 100 字、清空即删行，且绝不计入记录天数或达标天数 | `DailyNoteService` + 数据库 CHECK | `tests/schema.test.mjs`、`tests/daily-note-service.test.mjs`、`tests/day-query-service.test.mjs`、`tests/stats-service.test.mjs`、`tests/review-service.test.mjs`、设备 `Services.test.ets`、`TodayUi.test.ets` |
| I24 | 结构版本 1、2 的旧库可无损升至版本 3；版本 1、2 的旧备份可在版本 3 整库恢复，缺新表按空与默认“每天”处理 | `prepareDatabase`、`BackupService`、`DatasetCheck` | `tests/database-setup.test.mjs`、`tests/backup-format.test.mjs`、`tests/backup-service.test.mjs`、`tests/system-backup.test.mjs`、设备 `Services.test.ets`（`versionOneDatabaseMigratesOnArkData`、`versionTwoDatabaseMigratesToV3OnArkData`） |
