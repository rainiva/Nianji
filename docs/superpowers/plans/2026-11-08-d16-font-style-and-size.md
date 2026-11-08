# 字体：样式三档与应用内字号 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 设置里新增“字体”一页：上方一段实时预览，下面选字体样式（标准 / 楷体 / 黑体）和字体大小（跟随系统，或在 5 档里自选，最大 2 倍）。默认样式“标准”改为楷体只用在页面标题，日课名、经名与功能行改用鸿蒙黑体。顺带收掉编辑日课页下半部分多余的分割线。

**Architecture:**
- 两项新设置写在 `app_meta`，由 `SettingsService` 唯一写入，随备份导出与恢复（与外观同一路径，见 ADR-026）。
- 字体按“角色”取：**标题**（页面标题、分节标题、空状态标题）与**名称**（日课名、经名、链接行与“更多设置”的标题）两种角色，由纯函数 `fontFamilies(style)`（`presentation/`，有测试）给出各自的字体名；运行时由一个可观察信号（同 `TextScaleSignal` 的做法，放 `infrastructure/`）持有当前结果，页面只读信号，不再直接写 `FONT_KAI`。数字、按钮、说明小字在三档里都用系统字体，不受样式影响。
- 字号用平台接口 `ApplicationContext.setFontSizeScale`（API 13 起，SDK 声明见 `ApplicationContext.d.ts`；`configuration.json` 已是 `followSystem` 加 `fontSizeMaxScale: 2`，超出 2 时平台自动取 2），套用逻辑与外观一样放在 `infrastructure/`（启动时页面加载后套用一次，设置页修改后再套用）。档位与文字由纯函数给出，有测试。

**Tech Stack:** ArkUI、`@ohos.app.ability` `ApplicationContext.setFontSizeScale`、`node:test`、`@ohos/hypium`。

---

**用户已确认（2026-11-08）：**
- 默认规则改为“楷体只用在页面标题，其余用鸿蒙黑体”（取代产品规划“页面标题与日课名用霞鹜文楷”）；讨论依据：苹果设计规范要求少用字体种类、Material 3 品牌字体只管标题，文楷只有一个字重、跟不上系统粗细调节，日课名天天看且可能含生僻字。
- 字体样式三档，名称“标准 / 楷体 / 黑体”：标准为上面的默认规则；楷体为标题与名称都用楷体（即改版前的样子）；黑体为全部系统字体。不做“连数字、按钮都用楷体”的全楷体。每档须有小字写清楚生效位置，以免困惑。
- 字体大小：默认跟随系统，可改为自选档位；自选后不再随系统字号变化；上限保持 2 倍；做成单独一页、滑块加实时预览，与字体样式合为同一页。
- 编辑日课页“更多设置”与“归档 / 删除”之间：只在行与行之间画一条细线，首尾不画、不留空段（现在三条线叠一段空白）。

**界面文案（已定：名称与“写清生效位置”由用户确认，以下措辞按此执行，不再另行确认）：**
- 设置“显示与操作”组新增一行“字体”，行尾摘要如“标准 · 跟随系统”“楷体 · 大”。
- 字体页标题“字体”。分节“字体样式”，三个单选行：
  - **标准**：页面标题用楷体，如“今日”“设置”；日课名、经名和各项设置用鸿蒙黑体。
  - **楷体**：页面标题，以及日课名、经名和各项设置的名称都用楷体。
  - **黑体**：全部文字都用鸿蒙黑体，页面标题也是。
  - 分节下的说明小字：数字、按钮和说明文字在三种样式下都用鸿蒙黑体，小字号也清楚。楷体没有收录的生僻字会用黑体显示。
- 分节“字体大小”：单选“跟随系统”（说明：随手机设置里的字体大小变化）与“自选”；选“自选”后出现 5 档滑块，档名“标准 / 大 / 较大 / 特大 / 最大”，说明：只改变念迹里的字，不影响其他应用。

---

### Task 0: 真机实验（先做，决定 Task 4 的写法）

`setFontSizeScale` 的官方文档只写了“设置后不再随系统变化、也收不到系统字号变化”，没写能否回到跟随系统。在真机上用临时代码核实，结果写进本计划再继续：

- [ ] 页面加载后调用 `setFontSizeScale(1.5)`：界面是否立即放大；`onConfigurationUpdated` 是否带着 1.5 回调、`context.config.fontSizeScale` 读到什么（`TextScaleSignal` 与 `stackedAt` 靠它判断上下排列）。
- [ ] 杀掉进程重开、不再调用：是否回到系统字号（设置是否只在本次运行有效）。
- [ ] 运行中从自选切回“跟随系统”的可行做法：用启动时读到、尚未自行设置前的系统倍数再调一次，之后改系统字号能否再跟随。若运行中无法恢复，改为“重新打开念迹后生效”，在说明小字里写明，并先请用户确认这句文案。
- [ ] 临时代码撤掉，不提交。

### Task 1: 设置的存储、校验与备份

**Files:** `entry/src/main/ets/application/SettingsService.ts`、`domain/`（若设置取值规则在此）、`tests/` 中设置与备份相关测试。

- [ ] **先失败**：新增测试——`font_style` 取 `STANDARD | KAI | SANS`，缺行为 `STANDARD`；`font_scale` 取 `SYSTEM` 或五档之一（倍数常量只定义一处），缺行为 `SYSTEM`；非法值在读取与备份恢复校验时被拒绝；`setFontStyle` / `setFontScale` 写入后 `getSettings()` 读回一致；带新键的备份导出再恢复后值不变；不带新键的旧备份照常恢复并取默认。运行 → FAIL。
- [ ] 实现：两个键加入 `SETTING_KEYS` 与校验，`Settings` 增加两个字段，`SettingsService` 增加两个写方法（与 `setColorMode` 同样经 `writeMeta`）。运行 → PASS，提交。

### Task 2: 纯函数——字体角色与档位

**Files:** `entry/src/main/ets/presentation/` 新文件（如 `FontPrefs.ts`）；Test `tests/presentation-font-prefs.test.mjs`。

- [ ] **先失败**：`fontFamilies('STANDARD')` 标题为文楷、名称为系统字体；`'KAI'` 两者都为文楷；`'SANS'` 两者都为系统字体。`fontScaleLevels()` 返回五档的倍数与档名，最大为 2；`fontSummary(settings)` 给出设置页行尾摘要（“标准 · 跟随系统”“楷体 · 大”）。运行 → FAIL；实现 → PASS，提交。
- [ ] 文楷字体名仍只在 `Theme.ets` 的 `FONT_KAI` 定义一处；系统字体名同样只定义一处。

### Task 3: 全应用按角色取字体

**Files:** 引用 `FONT_KAI` 的各页面（`grep -rn "FONT_KAI" entry/src/main/ets`，约 21 个文件）、`infrastructure/` 新信号。

- [ ] 新增字体信号（`@ObservedV2`，字段为标题与名称两个字体名），启动时与设置修改后由同一处根据 `fontFamilies()` 更新。
- [ ] 把每处 `.fontFamily(FONT_KAI)` 换成对应角色：页面标题、分节与页头标题、空状态标题 → 标题角色；日课名、经名、`LinkRow` 标题、编辑页“更多设置”标题 → 名称角色。逐处分类时以设计规范的三级字号为参照（`FS_TITLE`、`FS_SECTION` 多为标题，`FS_NAME` 多为名称），拿不准的列出来交给审查者。
- [ ] 默认“标准”下，日课名等改用系统字体后核对字号与粗细：名称用系统字体时可加中等粗细以保持层级（以真机截图为准）。
- [ ] `scripts/check.ps1`，提交。

### Task 4: 字体页与设置入口

**Files:** `pages/settings/` 新页（如 `FontPage.ets`）、`SettingsPage.ets`、`infrastructure/` 字号套用、`EntryAbility.ets`、路由表。

- [ ] 设置“显示与操作”组在“深色模式”与“智感握姿”之间加一行“字体”（`LinkRow`，行尾为 `fontSummary`），点进字体页。
- [ ] 字体页：顶部预览为一段静态示例（今日页一行的样子：名称、进度小字、主按钮；只用示例文字，不读写任何记录），随所选样式与字号实时变化；下面按“界面文案”放两个分节。选中即保存（同日界时间页），保存经 `SettingsService`，失败时提示且界面回到原值。
- [ ] 字号套用按 Task 0 的结论实现；启动时与外观一样在页面加载后套用（`EntryAbility` 里 `applyColorMode` 旁边）；从备份恢复后同样重新套用（`RestoreConfirmPage` 现在会重套外观，字体与字号一并重套）。
- [ ] 大字号上下排列的判断（`stackedAt`）在自选档位下仍以实际生效的倍数为准。
- [ ] 读屏：预览整体读作“预览”加示例内容；单选行读出名称与说明；滑块读出当前档名。
- [ ] `scripts/check.ps1`，提交。

### Task 5: 编辑日课页分割线

**Files:** `pages/task/CountTaskFields.ets`、`SequenceTaskFields.ets`、`TaskEditPage.ets`。

- [ ] “更多设置”行去掉上下边线；`actionRows()` 开头的 `Divider` 改为只在“更多设置”与第一行操作之间出现一条，操作行之间（归档与删除）各一条；去掉中间那段空白，行距与设置页一致。新建日课页（没有操作行）“更多设置”下不画线。
- [ ] “更多设置”标题改为与 `LinkRow` 同一字号、同一名称角色字体，说明小字不变。
- [ ] `scripts/check.ps1`，提交。

### Task 6: 设备测试

- [ ] 新增：进字体页，选“黑体”、选“自选”并拖到“较大”，返回设置页核对行尾摘要；重开应用后摘要不变；再改回“标准 / 跟随系统”。用设备测试库，不碰正式数据。只跑新用例所在的套件与 `SettingsUi`（或现有设置页套件）、`EditUi`（分割线改动）。

### Task 7: 文档

- [ ] `docs/product.md`：“视觉方向”字体一条改为新的默认规则并指向设置里的三档；“设置 → 显示与操作”加“字体”一项（样式三档含义、字号跟随系统或自选、上限 2 倍）；“状态与无障碍”字号一条改为“默认跟随系统，可在设置里自选，最大 2 倍”。
- [ ] `docs/technical-design.md`：事实目录加两行（`app_meta.font_style`、`app_meta.font_scale`，写者 `SettingsService`，由 `infrastructure/` 套用）；`app_meta` 表说明与备份 `settings` 收录项同步；ADR-025 旁新增一条 ADR：字体按标题、名称两种角色取用，三档预设，数字与按钮始终系统字体，及理由。
- [ ] `docs/design/README.md`：“字体与字号”一节改为按角色说明三档；“链接行”的“楷体名称”改为“名称角色”。
- [ ] `docs/work.md` 删除本项。`node --test tests/docs-maintenance.test.mjs`，提交。

### Task 8: 真机

- [ ] （先请用户授权安装）三档样式各截今日、统计、设置一张；字号“最大”下今日页上下排列正确；切回跟随系统后改系统字号能否跟随（按 Task 0 结论核对）；编辑日课页分割线。

## 自查

- 单一真源：两项设置只由 `SettingsService` 写；字体名、档位倍数各只定义一处；页面只读信号。
- 存储改动有测试，含旧备份兼容。
- 不确定项（运行中能否回到跟随系统）先由 Task 0 实验定，未定前不写死文案。
