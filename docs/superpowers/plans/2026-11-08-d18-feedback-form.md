# 设置 → 问题反馈：内嵌飞书表单 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 设置“关于”组在“关于与隐私”上方加一行“问题反馈”，点进一个整页，在念迹里内嵌打开飞书表单，打开时自动预填版本号。这是念迹唯一联网的地方，记录仍只在本机。

**Architecture:**
- 表单地址与预填参数只定义一处：纯函数 `feedbackUrl(version)`（`presentation/`，有测试）返回 `表单链接?prefill_版本号=<URL 编码的版本号>`（飞书官方的预填写法，见“设置多维表格表单预填默认值”）。
- 新页 `pages/settings/FeedbackPage.ets` 用系统 `Web` 组件加载该地址；顶层导航只放行飞书域名（`feishu.cn` 及其子域，含登录跳转 `accounts.feishu.cn`），其他一律拦下不打开；不开文件访问、定位等权限。版本号沿用关于页的取法（`bundleManager.getBundleInfoForSelfSync(...).versionName`），不另起一份。
- `module.json5` 增加 `ohos.permission.INTERNET`。不建网络模块、不发任何请求：联网只发生在 `Web` 组件里，内容是飞书的页面与用户自己填写提交的内容。

**Tech Stack:** ArkWeb `Web` 组件（`@ohos.web.webview`）、`node:test`、`@ohos/hypium`。

---

**用户已确认（2026-11-08）：** 表单链接 `https://my.feishu.cn/share/base/form/shrcnvtVbgzG0RRSlHWQNJqJxLc`；内嵌打开（不跳系统浏览器），接受由此带来的网络权限、应用市场显示为联网应用，以及修改“首版全程离线”的规则；只预填版本号；入口放“关于”组。

**开工前须完成：**
1. ~~表单里加“版本号”文本问题~~：用户 2026-11-08 已加好（名称须与 `prefill_` 后完全一致，真机核对预填是否生效）。
2. ~~用户确认规则与说明文案~~：用户 2026-11-08 已确认下面的文案。

（已核对：用户 2026-11-08 确认表单无需登录飞书即可填写提交。）

**规则与说明文案（用户 2026-11-08 已确认）：**
- `AGENTS.md` 硬约束改为：“首版只读写本机数据，不加账号、遥测。唯一联网的地方是设置里的‘问题反馈’页：内嵌飞书表单，只加载飞书域名，提交的只有用户自己填写的内容与预填的版本号；其余功能全程离线。云同步是已确认的后续方向……（后文不变）”
- 关于页离线说明改为：“记录只保存在本机，不需要账号，念迹不收集数据。‘问题反馈’会联网打开飞书表单，表单页面由飞书提供，提交的只有你填写的内容和版本号。”
- 设置行：标题“问题反馈”，说明小字“联网打开飞书表单”。

---

### Task 1: 地址纯函数

**Files:** `entry/src/main/ets/presentation/` 新文件（如 `Feedback.ts`）；Test `tests/presentation-feedback.test.mjs`。

- [ ] **先失败**：`feedbackUrl('1.0.0')` 等于表单链接加 `?prefill_` + `encodeURIComponent('版本号')` + `=1.0.0`；版本号含空格、加号等字符时被正确编码；`isFeedbackHost(url)` 对 `my.feishu.cn`、`accounts.feishu.cn` 为真，对 `feishu.cn.evil.com`、`http://` 非 https 地址、其他域名为假。运行 → FAIL；实现 → PASS，提交。

### Task 2: 反馈页与入口

**Files:** `pages/settings/FeedbackPage.ets`（新）、`SettingsPage.ets`、路由表、`entry/src/main/module.json5`。

- [ ] 权限加 `ohos.permission.INTERNET`。
- [ ] 反馈页：页头返回箭头加“问题反馈”；正文为 `Web` 组件铺满；加载中显示一行“正在打开飞书表单…”；主文档加载失败（无网络等）显示共用的 `LoadFailure`：“没有打开表单，请检查网络后重试”［重试］；顶层导航用 `isFeedbackHost` 判断，不通过的拦下。页面里的后退：网页能后退时先网页后退，否则返回设置页（系统返回手势同样处理）。
- [ ] 设置“关于”组在“关于与隐私”上方加 `LinkRow`“问题反馈”（说明“联网打开飞书表单”），点进反馈页。
- [ ] 读屏：页头可读；失败条与重试按钮可读；网页内容由系统读屏处理。
- [ ] `scripts/check.ps1`，提交。

### Task 3: 规则与说明

- [ ] 按上面已确认的文案改 `AGENTS.md` 硬约束、关于页说明（`AboutPage.ets`）。
- [ ] `tests/` 加一项静态检查：`module.json5` 里的网络权限只允许 `ohos.permission.INTERNET` 这一项，且除 `FeedbackPage.ets` 外不得引用 `@ohos.web.webview`、`@ohos.net.*` 或 `Web(` 组件——把“只有反馈页联网”变成测试守护的不变量。
- [ ] `scripts/check.ps1`，提交。

### Task 4: 设备测试

- [ ] `SettingsUi.test.ets` 新增：设置页能看到“问题反馈”并能进入反馈页、返回回到设置页。不断言网页内容（依赖网络与飞书页面）。只跑 `SettingsUi`。

### Task 5: 文档

- [ ] `docs/product.md`：产品定位与首版范围里“首版完全离线”改为“除问题反馈外完全离线”；设置“关于”一条加“问题反馈”并改离线说明；P-11 或设置一节写明反馈的行为与预填。`docs/technical-design.md`：ADR-012 旁新增 ADR（唯一联网点、只放行飞书域名、为什么内嵌、由测试守护），[为云同步保留的边界](../../technical-design.md#为云同步保留的边界)若受影响同步。`docs/quality.md`：L3 加一项“断网时反馈页显示失败与重试；联网时表单能打开且版本号已预填”。`docs/work.md` 删除“问题反馈（飞书表单）”一项。`node --test tests/docs-maintenance.test.mjs`，提交。

### Task 6: 真机

- [ ] （先请用户授权安装）联网打开表单，核对版本号已预填、能提交（提交一条标明“测试”的反馈，用户事后删除）；断网打开显示失败与重试；点表单里指向其他网站的链接不会打开。

## 自查

- 唯一联网点由测试守护；地址与预填只定义一处；版本号与关于页同一取法。
- 不建网络模块、不碰记录数据；云同步边界不变。
