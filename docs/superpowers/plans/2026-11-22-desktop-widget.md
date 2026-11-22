# 桌面卡片 实施计划

**Goal:** 小卡（2×2）与中卡（2×4）按[产品规划·桌面卡片](../../product.md#桌面卡片)与设计稿 `docs/design/widget.html` 上桌面；读取按 [ADR-032](../../technical-design.md#重要决策)。

**用户已确认：** 2026-11-22 选定两种尺寸、只显示和跳转、中卡最多两行（行高 44，按真机微调）、复用方式按 ADR-032；接受过日界可能晚几分钟到半小时换天、卡片用系统字体。

**Architecture:** 查询与文案只有一份：`DayQueryService.dayView` → `presentation/WidgetView.ts` 的纯函数 → 卡片数据。只换数据库连接：应用用现有排队连接，卡片扩展用只读连接（DEFERRED 读事务，已上机验证）。两条更新路径：应用写入后、启动与回前台时推送；卡片扩展在添加与定时刷新时自己查。

---

## 批次 A：电脑端可测的部分

### A1 只读端口
- `application/SqlPort.ts`：新增 `SqlQuery { query() }`（`SqlExecutor` 继承它）与 `SqlReadDatabase extends SqlQuery { read<T>(work: (q: SqlQuery) => Promise<T>): Promise<T> }`；`SqlDatabase` 同时继承 `SqlReadDatabase`。`read` 的含义：work 内看到同一时刻的数据，不写。
- `RdbDatabase.read` 走现有事务（应用内行为不变）；`SerialDatabase.read` 排队执行、不触发 `onWriteCompleted`；电脑测试的 node:sqlite 实现同样补上。
- 今日查询用到的只读仓储函数（`allTasks`、`goalVersions`、`findRecord`、`subtaskDetails`、`readSequence`、`requireScripture`、`findFreeDay`、`freeDayScripturesOn`、`recordDatesBetween`、`freeDayDatesBetween`、`readMeta` 等）参数收窄为 `SqlQuery`。
- `DayQueryService` 构造参数改为 `(db: SqlReadDatabase, today: TodayPort)`，`dayView`、`recordedDates` 改用 `db.read`。`TodayPort { today(): Promise<LocalDate> }`，`SettingsService` 结构上满足。

### A2 “今天”只算一处
- `SettingsService.ts` 导出 `readSettings(q: SqlQuery)` 与 `practiceToday(q: SqlQuery, clock: Clock)`；`getSettings`、`today` 改为调用它们。卡片用 `practiceToday`。

### A3 到下一个日界的分钟数
- `domain/LocalDate.ts` 新增 `minutesUntilNextDayStart(clock: 含分钟的本机时刻, dayStartHour): number`，返回到下一个日界整点的分钟数（正好在日界时为 24×60）。卡片扩展再取 `max(5, 结果 + 1)` 交给 `setFormNextRefreshTime`。

### A4 卡片显示模型 `presentation/WidgetView.ts`
- `widgetCard(view: DayView | null): WidgetCard`；`null` 表示读不到（库不存在、版本不符、打开失败），显示“打开念迹”占位，点开今日页。
- 字段：`empty`（没有日课：“从一项日课开始”）、`dateText`（`11月22日`）、`lotus`（沿用今日页三档）、`countText`（“4/6”）、`smallSummary`（“已记录 · 达标 1/5”；没有设目标的不写达标；全部达标写“全部达标”并转金）、`mediumSummary`（“4/6 · 达标 1/5”）、`allReached`、`rows`（最多 `WIDGET_ROWS = 2`，每行 `taskId`、`name`、`valueText`、`valueSuffix`、`tone`，取自 `taskRow`）、`overflowText`（“另 N 项 · M 项未记录”，未记录为 0 时只写“另 N 项”；不超出为 null）、读屏整句。
- 只含日课，不含自由选品。

### A5 测试（先写、先失败）
- `tests/presentation-widget.test.mjs`：空、占位、部分记录、全部达标、无目标、超出两行与“另 N 项”两种写法、行尾与今日页 `taskRow` 一致。
- `tests/local-date.test.mjs` 补 `minutesUntilNextDayStart`：日界前、日界后、正好日界、日界为 0 点。
- `tests/serial-database.test.mjs` 补：`read` 排队且不触发写通知。
- 写入通知改为可挂多个订阅（`AppServices` 内一处分发：系统备份导出、卡片推送），不得互相覆盖；补测试：一次提交同时安排了两者。
- `tests/day-query-service.test.mjs`、`tests/settings-service.test.mjs` 现有用例照常通过；补一条：`DayQueryService` 能只凭一个只实现 `query`/`read` 的连接算出视图。
- 新文件登记到 `scripts/impact-map.mjs`。

## 批次 B：平台部分（设备上编译与验证）

### B1 只读连接 `infrastructure/ReadOnlyRdbDatabase.ets`
- `relationalStore.getRdbStore(context, { name: DATABASE_NAME, securityLevel: S1, isReadOnly: true })`；`read` 用 `createTransaction({ transactionType: DEFERRED })`，结束 `commit`；只实现 `SqlReadDatabase`。
- 同一连接同一时刻只开一个事务：卡片扩展内的读取经 `SerialDatabase` 同样的排队（或每次回调只读一次、结果推给该回调涉及的全部卡片）。
- 打开前不建库、不迁移；`app_meta.schema_version` 不等于 `SCHEMA_VERSION` 时当作读不到。

### B2 卡片扩展 `formability/TodayFormAbility.ets`
- `onAddForm`：同步返回占位数据，随后异步读取并 `updateForm`；`onUpdateForm`、`onCastToNormalForm` 同样读取并推送；每次推送后按 A3 设下次刷新。卡片尺寸由 `form_config` 的卡片名区分。
- 只读真实数据库 `nianji.db`；不写、不迁移。

### B3 卡片页面 `widget/pages/TodaySmallCard.ets`、`TodayMediumCard.ets`
- 按设计稿；配色用应用的颜色资源（深色跟随系统）；名称与数字系统字体。数据经 `LocalStorageProp` 收卡片数据。
- 小卡点任何地方、中卡点页头：`postCardAction` router 打开 `EntryAbility`，参数 `nianji.open = 'today'`；中卡点一行：参数加 `nianji.task = <taskId>`。
- `resources/base/profile/form_config.json` 两张卡（`today_small` 2*2、`today_medium` 2*4，`updateEnabled: true`，不用定点刷新）；`module.json5` 登记 `extensionAbilities` 的 `form` 类型。

### B4 应用推送 `infrastructure/WidgetPublisher.ets`
- 只在用真实数据库时启用（与系统备份同一判断，测试库不推送）。
- 启动完成、回到前台、写入提交后（合并 1 秒）：`getPublishedRunningFormInfos` 取本应用卡片编号，用应用自己的 `DayQueryService` 与同一个 `widgetCard` 算好后 `updateForm`；失败只记日志。

### B5 点卡片进应用
- 卡片的 router 参数以 JSON 字符串放在 `want.parameters.params`（官方 router 事件文档）；解析只写一处纯函数（`presentation/WidgetView.ts` 的 `widgetLaunch(paramsJson)`，电脑端测试），设备用例按同样形状传 `params`，不用平铺键。
- `EntryAbility.onCreate` 与 `onNewWant` 读参数，写入 `appSignals`（新增“要打开今日页 / 某项日课”的请求序号与 taskId）；`Index` 切到今日标签；`TodayPage` 读完当天视图后调用现有 `open(taskId)`（含跨日核对）。那项今天已不在（被归档、换天）时只停在今日页。

### B6 设备验证
- 设备用例（`TodayUi`）：以测试库与 `nianji.task` 参数启动，弹出该项记录面板；以 `nianji.open = 'today'` 启动停在今日页。
- 手动（需用户授权安装、在桌面添加两张卡）：截图核对浅色/深色、中卡行高与真实尺寸、点行弹面板（不保存）。卡片显示真实数据，推送只跟真实库，所以“记一笔后卡片立即更新”由用户用自己的真实记录核对；接线（提交 → 合并推送 → 新视图的卡片数据）在电脑端测。过日界换天留待用户次日观察。
- 批次 B 的新路径（`formability/`、`widget/pages/`、`ReadOnlyRdbDatabase`、`WidgetPublisher`、`form_config.json`）同步登记 `scripts/impact-map.mjs`；`tests/layering.test.mjs` 让 `formability` 与 `entryability` 同等对待，卡片页面不得引用 `pages/`。

## 文档
- 技术设计：规范入口表、模块地图、事实目录补卡片；ADR-032 改为已实现。
- 质量与验收：补桌面卡片验收用例。
- 工作清单：第 13 项更新为剩余的上机观察项。
