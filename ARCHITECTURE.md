# 念迹跨端架构权威地图（仅记录慢变量，上限 100 行）

> 本文件只登记全端共享真源、产品红线与不做清单、业务事实唯一写者、模块责任契约与不可逆决策；细粒度规则与交互语义以可执行源码（`entry/src/main/ets/{domain,application,presentation}/`）与自动化测试为准。

## 1. 产品定位、不做清单与云同步搁置边界

- **定位**：离线优先的个人日课登记工具（念念有迹，久久成章）。每天事后登记**实际完成量**（SET 覆盖语义），长期正确统计累计量、顺序通读完整部数与各品次数；允许漏记与补记。
- **始终不做**：实时计数器、电子念珠、念诵音频、经文全文库、协作或社交、AI、复杂提醒、功德数字化打分、断签归零惩罚；**App 不内置经名与品名**（经典一律由用户自建，规避宗教信息服务审核风险）。
- **语气与格式红线**：不出现“失败”“中断归零”“功德积分”；未改数据统一写“没有改动”；进度写“7 / 28 品”（斜杠两侧空格）；品序写“第3品”、部数写“第 6 部”；短句空态与报错末尾不加句号。
- **云同步搁置边界**：首版及当前阶段不做账号、同步表、变更队列或空同步服务；仅零成本保持五项底座边界——全部主键为应用生成 UUID、`app_meta.dataset_id` 标识数据集、修习日永存本地 `YYYY-MM-DD` 不换算 UTC、记录带 `row_revision`/`record_revision`、统计全由原始记录现算。待上线后大量用户明确需要时再以整份快照三方合并重启。

## 2. 全端共享真源（HarmonyOS / Android / 未来 iOS）

| 共享资产 | 唯一真源 | 生成或交叉验证机制 |
|---|---|---|
| 浅/深语义色值与设计原则 | [docs/design/design.css](docs/design/design.css)、[docs/design/README.md](docs/design/README.md)、[docs/design/design-principles.md](docs/design/design-principles.md)、[docs/design/lotus-pond.md](docs/design/lotus-pond.md) | `scripts/design-tokens.mjs` 单向生成各端色表，禁手改；`tests/design-tokens.test.mjs` 守卫 |
| 规则黄金向量与备份格式 | `tests/fixtures/engine-vectors.json`、`nianji-backup` JSON（Schema V3） | 双端直读黄金向量 + SQLite 契约 + 鸿蒙↔安卓备份字节级互导验证 |
| 品牌标志、荷莲素材与字库 | `品牌/gen_logo.py`、浅/深透明 WebP、霞鹜文楷子集 | `tests/presentation-lotus.test.mjs`、`tests/font-coverage.test.mjs` |
| 离线外链反馈与隐私底稿 | `server/feedback/`（仅附 `?v=`）、[docs/privacy-policy.md](docs/privacy-policy.md) | 各端 App 本体零 `INTERNET` 权限；`tests/feedback-boundary.test.mjs` 守卫 |

## 3. 核心业务事实权威源登记表

| 业务事实 | 唯一权威源（SQLite `nianji.db`） | 规范写者（唯一入口） | 只读投影 / 跨端与 Local-First 边界 |
|---|---|---|---|
| 日课定义、目标/周期版本、暂停 | `task`、`task_goal_version`、`task_long_goal_history`、`task_schedule_version`、`task_pause` | `TaskService`（创建后顺序基线归 `SequenceService`） | 主键稳定 UUID；旧目标/周期版本不可变；暂停左闭右开 `[start, resume)` 仅限今天或未来 |
| 经典结构与分段 | `scripture`、`scripture_chapter` | `ScriptureService` | 有引用后锁定结构；分段单位归经典不双存 |
| 每日实际量与顺序锚点 | `daily_record`、`daily_subtask_detail` | `DailyRecordService`、`SequenceService` | 修习日为本地字符串 `YYYY-MM-DD`；顺序改史先预览确认并验 `record_revision`；统计纯现算 |
| 自由选品与每日回向 | `free_chapter_day`、`free_chapter_item`、`daily_note` | `FreeChapterService`、`DailyNoteService` | 自由选品永不折算完整部数；回向绝不计入记录/达标天数 |
| 用户设置与本机元数据 | `app_meta` | `SettingsService`、`BackupService`、`prepareDatabase` | 禁建 `Preferences`/`AppStorage` 影子真源；本机键（上次导出/恢复提示）不进备份 |
| 佛菩萨纪念日与十斋日 | `domain/Observances` 静态规则 + 系统中国农历 | 无运行时写者（现算不存储） | 鸿蒙 `@ohos.i18n` / 安卓 `android.icu.util.ChineseCalendar`（小月三十落廿九，闰月不重标纪念日） |

## 4. 模块责任契约（Owns / Does Not Own）

| 模块 | 负责（Owns） | 明确不负责（Does Not Own） |
|---|---|---|
| `entry/src/main/ets/domain/` | 鸿蒙纯规则、校验、统计口径、记数圈/莲池换算、Schema V3（零平台依赖） | 平台 API、`Date.now()`、UI、I/O |
| `entry/src/main/ets/application/` | 端口（`SqlPort`/`LunarPort`/`BackupPorts`）、仓储、用例服务、备份与一致性核对 | 直接调用 `@kit.*`/`ohos.*`、UI 文案 |
| `entry/src/main/ets/presentation/` | 平台无关显示模型、文案、表单与面板会话状态机（`SheetSessions`/`SequenceSheetFlow`） | 直接写入数据库、调用平台能力 |
| `entry/src/main/ets/infrastructure/` & `pages/` & `widget/` | 鸿蒙 ArkData、农历/字号/外链适配、薄 ArkUI 视图、只读桌面卡片进程 | 业务计算、绕过服务直写 SQL、联网请求 |
| `android/` | 原生 Kotlin 四模块（`core-domain`/`core-application`/`core-presentation` 纯 JVM + `app` Compose/原生 SQLite），`minSdk=26`/`targetSdk=35`，零渠道 SDK、零联网权限 | 在纯核心引入 Android/Java 专属依赖、引入 Room/网络库（为未来 iOS 保留 KMP 或 Swift 对等选择权） |

## 5. 不可逆架构决策（ADR）

| 日期 | 决策 | 原因 |
|---|---|---|
| 2026-11-05 | 离线本地优先、SET 覆盖语义、顺序锚点预览确认、统计纯现算、禁 `REPLACE INTO` 并在事务提交前 `PRAGMA foreign_key_check` | 保障长期日课统计不失真、不丢记录、外键约束与设备端 SQLite 一致 |
| 2026-11-26 | 正式移除智感握姿，全站固定常规自然顺序；`SettingsService` 仅保留旧备份 `one_hand_mode` 键兼容解析 | 降低布局与状态复杂度，不破坏老备份恢复 |
| 2026-11-28 | App 本体彻底零联网（移除 `INTERNET` 权限），问题反馈与隐私政策经系统浏览器外链打开；桌面卡片只读进程 + 4 秒原地撤销 | 隐私与离线极简边界，保障审核与用户信任 |
| 2026-11-30 | 移除内置经典模板，经典一律由用户自建；隐私政策采用华为托管（安卓版采用内置离线全文页 + 首启克制弹窗） | 规避应用商店宗教信息服务前置资质风险 |
| 2026-12-09 | Schema 与备份格式统一升至版本 3（重复周期、暂停、每日回向、回顾报数），无损兼容恢复 v1/v2 旧备份 | 一次结构迁移到位并保证老数据无损升级 |
| 2026-12-15 | 迁入卷舒确定性优先治理体系（AST 棘轮/单写主/死代码/平台中立/测试质量/BFS/变异/Eval/单向令牌/双层钩子与 Stop Hook），并消融退役旧四份大散文文档与 `commit-msg` 钩子 | 消除过时文档沦为第二真源的毒害，把约束彻底下沉到可执行代码与机器门禁，支撑鸿蒙/安卓/未来 iOS 多端演进 |
| 2026-12-15 | 启动原生 Android 适配（`android/` 四模块编译期分层 + 原生 `SQLiteDatabase` 直接实现 `SqlPort` + 零 `INTERNET` 权限通用单包 + 内置离线隐私政策全文与首启弹窗） | 与鸿蒙 Schema V3 与 `nianji-backup` JSON 100% 字节级互通，免渠道 SDK 耦合，直接通过 `scripts/design-tokens.mjs` 与 `scripts/sync-android-assets.mjs` 守卫跨端零漂移 |
| 2026-12-15 | 将 `server/feedback/` 从阿里云 FC 3.0 + SMTP 迁移为零依赖的阿里云 ESA 免费版（Pages 静态页 + ≤4 子请求边缘函数 + OSS V4 PostObject 直传 + DirectMail HTTPS API） | 消除 FC 3.0 匿名公网触发器每小时保底 ¥0.011 计费与 `ali-oss`/`nodemailer` 依赖，保持各端 App 零联网边界与 `feedback.ibooks.cc` 外链不变 |
