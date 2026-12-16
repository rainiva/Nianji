# 念迹

念念有迹，久久成章。HarmonyOS 原生、离线优先的个人日课登记应用：念佛、诵经之后记下实际完成量，长期正确统计累计数、完整通读部数和各品次数。

## 文档

| 文档 | 内容 |
|---|---|
| [ARCHITECTURE](ARCHITECTURE.md) | 跨端慢变量权威地图、不做清单、唯一写者与关键 ADR（上限 100 行） |
| [EXCEPTIONS](EXCEPTIONS.md) | 架构与门禁例外租约登记表（机器校验到期日） |
| [设计规范](docs/design/README.md) | 视觉令牌、审美原则与莲池规范（色值真源 `docs/design/design.css`） |
| [隐私政策底稿](docs/privacy-policy.md) | 离线隐私政策条款底稿（鸿蒙托管与安卓内置共用） |
| [AGENTS](AGENTS.md) | AI 执行规则与 Rule ↔ Enforcer 对照表 |

`_archive/` 存放 v0.2～v0.4 的历史原稿，只读。

## 环境

- DevEco Studio（含 HarmonyOS SDK 26），默认路径 `D:\Apps\DevEco Studio`，其他路径设环境变量 `DEVECO_HOME`。检查脚本使用其自带的 Node（24.x）与 hvigor。首次需运行 `ohpm install` 安装测试框架。
- Android 轻量工具链（`android/`）：独立 JDK 21 LTS（`D:\Apps\Android\jdk-21*` 或 `ANDROID_JDK_HOME`）、Android CLI 与轻量 SDK API 35（`D:\Apps\Android\Sdk` 或 `ANDROID_HOME`）、Gradle 缓存（`D:\Apps\Android\gradle-home`），由 `scripts/android-gradle.ps1` 自动隔离调用，不改动全局 `JAVA_HOME`。
- Python 3：仅用于生成品牌资源。
- 首次克隆后启用提交钩子：`git config core.hooksPath .githooks`。
- PowerShell 脚本（`scripts/*.ps1`）只写 ASCII 字符：Windows PowerShell 5.1 会按系统编码读取无 BOM 的 UTF-8 脚本，中文会破坏解析。

## 常用命令

```powershell
# 完整检查：编译主包与设备测试包（无签名）+ 全部测试 + domain/application 类型检查
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1

# 只跑测试与类型检查，不编译
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick

# 按改动判定并只跑选中的电脑端检查（设备用例由开发者逐条选定，脚本不选）
# （默认对比 HEAD，含未跟踪文件；-Base <提交> 从已测过的提交算起）
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Affected
node scripts/affected.mjs --base <提交>

# 提交钩子使用：全部电脑端测试与类型检查，按改动决定是否编译
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Commit

# 单向生成跨端视觉色值（由 docs/design/design.css 生成 color.json 与安卓 NianjiColors.kt）
node scripts/design-tokens.mjs
node scripts/design-tokens.mjs --check

# 同步跨端共享素材至 android/app（莲花 WebP、霞鹜文楷子集、图标、OFL 许可、离线隐私政策）
node scripts/sync-android-assets.mjs
node scripts/sync-android-assets.mjs --check

# Android 纯 JVM 核心测试与 Debug 包构建（自动绑定 D 盘 JDK 21 与 SDK）
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/android-gradle.ps1 :core-domain:test :core-application:test :core-presentation:test
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/android-gradle.ps1 :app:assembleDebug

# 定向 AST 变异测试与 Rule-to-Guard 确定性 Eval 套件
node scripts/mutation-test.mjs
node tests/evals/run-evals.mjs

# 只编译
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/hvigor.ps1

# 签名两个目标（签名凭据由 DevEco Studio 自动签名写入被忽略的 build-profile.json5）
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/hvigor.ps1 -Task 'default@SignHap' -NoIncremental
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/hvigor.ps1 -Task 'ohosTest@SignHap' -Target ohosTest -NoIncremental

# 设备测试（需获授权安装到指定设备；设备标识见 hdc list targets）
# 安装前由 scripts/stale-haps.mjs 核对：签名包比源码旧或不存在时先自动签名该目标，不必手动跑上面两条
# -Cases 取逐条选定的列表（套件名或 套件#用例，逗号分隔）；不带 -Cases 为全量，须经审批
# 含 ShotsUi 截图用例时，截图拉回 entry/build/shots/（失败也拉回）；手机须亮屏解锁
# 每个套件以独立进程和新测试库单独运行（分组见 node scripts/affected.mjs --runs <用例列表|all>），ShotsUi 最后，合并判定结果
# 每 10 秒核对手机上的测试进程（以 uitest 守护进程登记的 pid 为准）；它消失后该组约 20 秒内中止并判失败，接着跑下一组
# 手机上残留的 aa test 命令无权结束，重启手机后消失
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/device-test.ps1 -Target <设备标识> -Cases "<用例列表>"
```

设计规范在 [docs/design/README.md](docs/design/README.md)（审美底线见 [docs/design/design-principles.md](docs/design/design-principles.md)，色值真源在 `docs/design/design.css`）。同目录保留了 1.0 早期逐屏 HTML 原型参考，从仓库根目录起一个本地服务器后可打开 `http://127.0.0.1:8765/docs/design/index.html` 查看：

```powershell
python -m http.server 8765 --bind 127.0.0.1
```

提交钩子 `.githooks/pre-commit` 在工作区存在未暂存修改或未跟踪文件时拒绝提交，先运行 `<1s` Stage 0 快速门禁（`scripts/pre-commit-fast-gate.mjs`），再运行 `check.ps1 -Commit`，最后输出非阻断慢变量文档同步与高杠杆提醒（`scripts/doc-sync-check.mjs`）；`.githooks/pre-push` 在推送前运行完整 `check.ps1`；`.agents/hooks.json` 为 Antigravity 配置回合结束慢变量同步与高杠杆提醒。

## 反馈服务

`server/feedback/` 采用零第三方依赖、零固定费的 **阿里云 ESA 免费版（Pages 静态托管 + 边缘函数免费模式）+ 私有 OSS V4 直传 + 阿里云邮件推送 DirectMail HTTPS API** 架构（规则见 [ARCHITECTURE.md](ARCHITECTURE.md) 与 `tests/feedback-boundary.test.mjs`）：

- App 本体零联网权限，仅经系统浏览器打开 `https://feedback.ibooks.cc/?v=<版本号>`；
- `index.html`、`404.html` 及 `form.mjs` / `rules.mjs` / `limits.mjs` 由 ESA Pages 边缘静态缓存直出（爬虫扫描 0 次触发边缘函数）；
- `/v1/*` 由 `esa.jsonc` 的 `edgeFunctionFirst` 精准路由至 `esa.mjs`（单次请求外部 `fetch` 严格 ≤ 4 次）：
  1. `GET /v1/token`（0 次子请求）：签发防机器人单次令牌；
  2. `POST /v1/feedback/prepare`（≤ 4 次子请求）：校验字段、OSS 原子防重放与单 IP 槽位限流，签发锁死精确字节数与 `x-oss-content-type` 的 **OSS V4 PostObject** 表单直传凭证（并预留未来大文件扩展）；
  3. 浏览器直接 `POST` 附件至私有 OSS 桶 `nianji-feedback`，不经边缘函数中转；
  4. `POST /v1/feedback/commit`（2 次子请求）：幂等落盘 `feedback.json`，生成 7 天有效 OSS V4 预签名查看链接，经 DirectMail `SingleSendMail` HTTPS API 发往收件邮箱。

本地构建静态产物、验证与打包上传：

```powershell
node server/feedback/build-static.mjs
node --test tests/feedback-boundary.test.mjs tests/feedback-server.test.mjs tests/feedback-web.test.mjs
cd server/feedback
C:\Windows\System32\tar.exe -a -c -f ..\feedback.zip esa.jsonc package.json esa.mjs handler.mjs oss-v4.mjs directmail.mjs limits.mjs rules.mjs site.mjs form.mjs build-static.mjs public
```

ESA 与 OSS 配置要求：
- **阿里云 ESA**：在已备案站点 `ibooks.cc`（免费版，CNAME 接入）的「函数和 Pages（免费模式，10 万次/天超限 503 不扣费）」创建 `nianji-feedback` 项目，绑定 `feedback.ibooks.cc` 并申请免费自动续期 Let's Encrypt 证书；
- **最小权限 RAM 子账号**：共用 `feedback-esa`（策略 `FeedbackEsaPolicy` 仅授予 `nianji-feedback` / `juanshu-feedback` 两桶 `oss:ListObjects`/`GetObject`/`PutObject`/`DeleteObject` 与 `dm:SingleSendMail`）；
- **OSS 桶跨域 CORS & 生命周期**（保存期限见[隐私政策底稿](docs/privacy-policy.md)）：来源 `https://feedback.ibooks.cc`、允许方法 `POST`、允许 Headers `*`、暴露 `ETag`、缓存 `3600` 秒；生命周期 `feedback/` 保留 365 天、`ratelimit/` 与 `tokens/` 保留 7 天。

函数变量（在 ESA 控制台按加密/明文配置，不入库）：

| 名称 | 含义 |
|---|---|
| `ALIYUN_ACCESS_KEY_ID` | `feedback-esa` 最小权限 RAM 子账号 AccessKey ID |
| `ALIYUN_ACCESS_KEY_SECRET` | `feedback-esa` AccessKey Secret（`secret_text` 加密存储） |
| `OSS_REGION` | 桶所在地域，形如 `oss-cn-hangzhou` |
| `OSS_BUCKET` | 私有桶名 `nianji-feedback` |
| `MAIL_FROM` | DirectMail 已验证发信地址 `feedback@mail.toolminds.cc` |
| `MAIL_TO` | 收件邮箱 |
| `IP_SALT` | 随机长串（`secret_text` 加密存储），用于来源 IP 哈希与令牌签名 |

`ALIYUN_ACCESS_KEY_SECRET`、`MAIL_TO`、`IP_SALT` 属敏感配置，只放在 ESA 函数变量里，不进仓库、不进安装包。

## 自动拦截

`.claude/settings.json` 为 Claude Code 配置了 hook，规则在 `scripts/hooks/agent-guard.mjs`，由 `tests/agent-guard.test.mjs` 守护。hook 只检查命令文本与文件内容，是安全带而不是证明。

| 时机 | 拦什么 | 处理 |
|---|---|---|
| 执行命令前 | 卸载应用、清除应用数据、经 `hdc shell` 删除文件、向应用数据目录发送文件 | 拒绝 |
| 执行命令前 | 启动念迹却没带测试库参数 | 请用户确认 |
| 执行命令前 | 不带 `-Cases` 或 `-Cases` 为空的设备测试、不带 `-s class` 的 `aa test` | 请用户确认（全量须审批） |
| 执行命令前、写文件前 | 写入 `_archive/` | 拒绝 |
| 写文件后 | 带 BOM、不是合法 UTF-8、`.ps1` 含非 ASCII 字符 | 要求立即改正 |

新克隆或改了 hook 配置后，需要重新打开会话才会加载。

## 品牌资源

`品牌/` 存放标志、应用图标与文字组合，由 `品牌/gen_logo.py` 生成；颜色与比例只在该脚本内修改，改完重新运行：

```powershell
python 品牌/gen_logo.py
```

文字使用开源字体霞鹜文楷（SIL OFL 1.1），字体文件不入库。首次生成前把 `LXGWWenKai-Medium.ttf` 与 `LXGWWenKai-Regular.ttf` 从 [LxgwWenKai 发布页](https://github.com/lxgw/LxgwWenKai/releases) 下载到 `品牌/字体/`；许可证 `品牌/字体/OFL.txt` 随库保留。PNG 图标需另行用浏览器或绘图工具从 SVG 导出，替换 `品牌/` 下的 1024 图与 `AppScope`、`entry` 资源里的前景图和启动图标。

改了花瓣形状后，运行 `python 品牌/gen_logo.py --lotus`，把输出粘贴进 `entry/src/main/ets/presentation/Lotus.ts`，今日页的莲花才会同步。

应用内置的霞鹜文楷子集与 OFL 许可证放在 `entry/src/main/resources/rawfile/fonts/`，由脚本从字体原件生成（收字范围见脚本说明）。界面文案新增了字表外的字时，`tests/font-coverage.test.mjs` 会失败，重新生成：

```powershell
python 品牌/subset_font.py
```

## 目录

```text
docs/                 设计规范（design/）与隐私政策底稿（privacy-policy.md）
entry/src/main/ets/   ArkTS 源码；domain/ 为业务规则
android/              原生 Android 四模块工程（core-domain/core-application/core-presentation/app）
AppScope/             应用级配置与图标
tests/                测试与黄金样例 fixtures/
server/feedback/      “问题反馈”的零依赖 ESA 静态页与边缘函数源码
scripts/              构建与检查脚本
品牌/                 标志与图标
_archive/             历史原稿
```
