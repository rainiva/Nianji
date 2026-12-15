# 念迹跨端架构权威地图（仅记录慢变量，上限 100 行）

> 本文件只登记全端共享真源、业务事实唯一写者、模块责任契约与关键跨端里程碑；详细契约与完整 ADR 见[技术设计](docs/technical-design.md)，功能语义见[产品规划](docs/product.md)。

## 1. 全端共享真源（HarmonyOS / Android / 未来 iOS）

| 共享资产 | 唯一真源 | 生成或交叉验证机制 |
|---|---|---|
| 需求、契约、质量与待办 | `docs/product.md`、`docs/technical-design.md`、`docs/quality.md`、`docs/work.md` | `tests/docs-maintenance.test.mjs` + `.githooks/commit-msg` |
| 浅/深语义色值令牌 | [docs/design/design.css](docs/design/design.css) | `scripts/design-tokens.mjs` 单向生成各端色表，禁手改；`tests/design-tokens.test.mjs` 守卫 |
| 规则黄金向量与备份格式 | `tests/fixtures/engine-vectors.json`、`nianji-backup` JSON（Schema V3） | 双端直读黄金向量 + SQLite 契约 + 鸿蒙↔安卓备份字节级互导验证 |
| 品牌标志、荷莲素材与字库 | `品牌/gen_logo.py`、浅/深透明 WebP、霞鹜文楷子集 | `tests/presentation-lotus.test.mjs`、`tests/font-coverage.test.mjs` |
| 离线外链问题反馈服务 | `server/feedback/`（阿里云函数计算 + 网页表单，仅附 `?v=`） | 各端 App 本体零 `INTERNET` 权限；`tests/feedback-boundary.test.mjs` 守卫 |

## 2. 核心业务事实权威源登记表

| 业务事实 | 唯一权威源（SQLite `nianji.db`） | 规范写者（唯一入口） | 只读投影 / 跨端与 Local-First 边界 |
|---|---|---|---|
| 日课定义、目标/周期版本、暂停 | `task`、`task_goal_version`、`task_long_goal_history`、`task_schedule_version`、`task_pause` | `TaskService`（创建后顺序基线归 `SequenceService`） | 全部主键为稳定 UUID；旧目标/周期版本不可变 |
| 经典结构与分段 | `scripture`、`scripture_chapter` | `ScriptureService` | 有引用后锁定结构；分段单位归经典不双存 |
| 每日实际量与顺序锚点 | `daily_record`、`daily_subtask_detail` | `DailyRecordService`、`SequenceService` | 修习日为本地字符串 `YYYY-MM-DD`，永不换算 UTC；部数/达标/累计均现算 |
| 自由选品与每日回向 | `free_chapter_day`、`free_chapter_item`、`daily_note` | `FreeChapterService`、`DailyNoteService` | 永不折算完整部数；回向绝不计入记录/达标天数 |
| 用户设置与本机元数据 | `app_meta` | `SettingsService`、`BackupService`、`prepareDatabase` | 禁建 `Preferences`/`AppStorage` 影子真源；本机键不进备份 |
| 佛菩萨纪念日与十斋日 | `domain/Observances` 静态规则 + 系统中国农历 | 无运行时写者（现算不存储） | 鸿蒙 `@ohos.i18n` / 安卓 `android.icu.util.ChineseCalendar` |

## 3. 模块责任契约（Owns / Does Not Own）

| 模块 | 负责（Owns） | 明确不负责（Does Not Own） |
|---|---|---|
| `entry/src/main/ets/domain/` | 鸿蒙纯规则、校验、统计口径、记数圈/莲池换算、Schema V3（零平台依赖） | 平台 API、`Date.now()`、UI、I/O |
| `entry/src/main/ets/application/` | 端口（`SqlPort`/`LunarPort`/`BackupPorts`）、仓储、用例服务、备份与一致性核对 | 直接调用 `@kit.*`/`ohos.*`、UI 文案 |
| `entry/src/main/ets/presentation/` | 平台无关显示模型、文案、表单与面板会话状态机（`SheetSessions`/`SequenceSheetFlow`） | 直接写入数据库、调用平台能力 |
| `entry/src/main/ets/infrastructure/` & `pages/` & `widget/` | 鸿蒙 ArkData、农历/字号/外链适配、薄 ArkUI 视图、只读桌面卡片进程 | 业务计算、绕过服务直写 SQL、联网请求 |
| `android/`（规划落地中） | 原生 Kotlin 四模块（`core-domain`/`core-application`/`core-presentation` 纯 JVM + `app` Compose/原生 SQLite），零渠道 SDK、零联网权限 | 直接依赖 Java/Android 专属 API 于纯核心（为未来 iOS 保留 KMP 或 Swift 对等选择权） |

## 4. 关键架构决策摘要（完整版见[技术设计·重要决策](docs/technical-design.md#重要决策)）

| 日期 | 编号 | 决策 | 原因 |
|---|---|---|---|
| 2026-11-05 | ADR-001~022 | 离线本地优先、SET 覆盖语义、顺序锚点预览确认、统计纯现算、`PRAGMA foreign_key_check` | 保障长期日课统计不失真、不丢记录、外键约束与设备一致 |
| 2026-11-28 | ADR-031~033 | App 本体零联网（网页外链反馈）、桌面卡片只读进程 + 4 秒撤销、系统农历现算 | 隐私与离线极简边界，免内置万年历表与网络权限 |
| 2026-12-09 | ADR-034 | Schema/备份升至版本 3（重复周期、暂停、每日回向、回顾报数），无损兼容 v1/v2 | 一次迁移到位并保持旧备份无损恢复 |
| 2026-12-15 | ADR-035 | 引入确定性优先全套 AST/棘轮/租约/BFS/变异/Eval 治理与单向令牌生成，开启同仓原生 Android 适配（并预留未来 iOS 跨端契约） | 把人工记忆下沉为机器门禁，确保多端行为与备份 100% 一致 |
