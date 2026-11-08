# 三个标签页的页头与标签栏：滚动时变低透明度毛玻璃 Implementation Plan

> **已取消（2026-11-08）：** 两次实现真机效果都不理想（第一次预设模糊档发白，第二次自定义模糊下文字透成一团团灰影），用户决定移除毛玻璃、不再做。本文件只作过程记录。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 今日、历史、统计三个标签页：静止时页头与底部标签栏和现在一样是平的纸色；内容滚到页头下面时，页头变成低透明度的毛玻璃并在下沿出现一条细线；内容还没滚到底、有内容压在标签栏下面时，标签栏同样变毛玻璃并在上沿出现细线。内容不再在页头与标签栏边缘被硬切。

**Architecture:**
- **布局**：每个标签页改为 `Stack`：底层是铺满整页的滚动区（今日为 `List`，历史、统计为 `Scroll`），顶部留出与页头等高的空白（页头高度用 `onAreaChange` 实测，大字号换行后自动变高），底部留出标签栏高度的空白；上层是浮在顶部的页头。统计页的标题从随内容滚动改为固定在浮动页头里（统计页改版 D7 要加的总览以后放进同一个页头）。
- **标签栏**：`Index.ets` 的 `Tabs` 开 `barOverlap(true)` 让内容伸到栏下面，`barBackgroundBlurStyle` 与半透明底色只在需要时打开。
- **状态与判断**：是否变毛玻璃由纯函数决定（`presentation/` 新文件，有测试）：输入为滚动区距顶部的偏移与是否已到底，输出页头、标签栏各自是“平”还是“玻璃”。每个标签页自己持有页头状态；标签栏状态由当前显示的标签页通过一个可观察信号（`infrastructure/`，同 `TextScaleSignal` 的写法，唯一写者是当前标签页）告诉 `Index`。
- **外观常量**：新增颜色 `bar_glass`（纸色约 80% 不透明，浅色、深色各一，同步写进 `docs/design/design.css`，`design-colors` 测试守护），模糊用 `backgroundEffect`（自定半径与底色，不用 `BlurStyle` 预设档），参数以真机截图为准，细线用 `rule`。平与玻璃之间约 150 毫秒淡入淡出，减少动效时直接切换。

**Tech Stack:** ArkUI `Stack`、`List`/`Scroll`（`onDidScroll`、`currentOffset`、`isAtEnd`）、`backgroundBlurStyle`、`Tabs.barOverlap` / `barBackgroundBlurStyle`（SDK `tabs.d.ts` 已核实存在）、`node:test`、`@ohos/hypium`。

---

**第一次实现已回退（2026-11-08，提交 63f3ee2 → ba289bc）：** 用系统预设模糊档 `BlurStyle.COMPONENT_THIN`（页头 `backgroundBlurStyle`、标签栏 `barBackgroundBlurStyle`），真机上它自带偏白材质，盖过 `bar_glass`，标签栏成了发白的实心板、内容透不出；手势条安全区没跟着变，栏下多一条纸色带。用户评价“垃圾”，要求回退重做。重做规则：
- 不用任何 `BlurStyle` 预设档；玻璃一律用 `backgroundEffect({ radius, saturation, brightness, color: bar_glass })`（标签栏用 `barBackgroundEffect`），底色与模糊程度都由我们定。
- 标签栏的背景（平与玻璃两态）延伸到底部手势条安全区，不留色带。
- 分步交付：先只做标签栏与统计页，真机浅色、深色各截“静止、滚到中间、滚到底”给用户看，用户认可后再做历史页与今日页。

**用户已确认（2026-11-08）：** 方案 C（静止时平、内容滚到栏下面才变低透明度毛玻璃并带细线），范围先只做今日、历史、统计三个标签页；排在 D14、D15 之后，不等统计页改版。菜单原先的 `BlurStyle.NONE` 不构成约束（用户从未见过模糊、也没要求关掉）。

**风险与要保住的行为：**
- 大字号：页头换行变高，顶部空白须跟着变；最大 2 倍下截图核对。
- 握姿换边：页头控件不换边（现规则），不受影响；滚动时冻结握持侧（今日 `List` 的 `onScrollStart/Stop`）保留。
- 键盘与面板：今日页 `expandSafeArea([SafeAreaType.KEYBOARD])` 与面板宿主不受影响。
- 今日页：D14 的拖动、左滑，D19 的行增减过渡，D1 的收紧都在 `List` 里，改为铺满整页后逐项回归；拖起的卡片拖到页头下方时不被页头盖住（拖动期间页头保持在上层即可，卡片从页头下穿过）。
- 历史页：周条（`DateStrip`）和页头一起浮在顶部；左右滑换周的手势不受滚动区影响。
- 对比度：玻璃底上的标题、日期、标签文字在浅色、深色下都要看清（以真机截图为准，不够就提高 `bar_glass` 不透明度）。
- 读屏：浮动页头仍在读屏顺序最前，内容区顶部空白不读。

---

### Task 1: 判断函数

- [ ] **先失败**：`barStates(offsetTop, atEnd)`：偏移 0 且已到底（内容不满一屏）→ 页头平、标签栏平；偏移 > 0 → 页头玻璃；未到底 → 标签栏玻璃；偏移为负（下拉回弹）按 0 处理。运行 → FAIL；实现 → PASS，提交。

### Task 2: 颜色与信号

- [ ] `color.json` 浅色、深色新增 `bar_glass`，`docs/design/design.css` 同名变量；`infrastructure/` 新增标签栏状态信号（字段：是否玻璃）。`node --test` 中 `design-colors` 通过。提交。

### Task 3: 标签栏

- [ ] `Index.ets`：`barOverlap(true)`；信号为玻璃时 `barBackgroundEffect({ radius, color: bar_glass })`（不用 `BlurStyle`） + 上沿细线，否则维持现在的纸色、无线；切换标签时由新标签页立即上报一次自己的状态。三个标签页内容底部留出 `TABBAR_HEIGHT` 空白（不在这里改页面，Task 4～6 各自留）。

### Task 4: 今日页

- [ ] `TodayPage.pageContent()`：页头与概览改为浮层，`List` 铺满整页，`List` 内容顶部与底部空白分别等于页头实测高度与标签栏高度（用 `contentStartOffset` / `contentEndOffset` 或首尾占位项，选能让滚动条与回弹正确的那种）；`onDidScroll` 更新页头状态并上报标签栏状态；页头玻璃时背景 `backgroundEffect({ radius, color: bar_glass })`（不用 `BlurStyle`） + 下沿 `rule` 细线。回归 D14、D19、D1 与握持冻结。

### Task 5: 历史页

- [ ] `HistoryPage.pageContent()`：页头与 `DateStrip` 合为浮层，`Scroll` 铺满整页并留出顶部、底部空白；同样的状态与外观。

### Task 6: 统计页

- [ ] `StatsPage.build()`：标题移出滚动区，成为浮动页头；`Scroll` 铺满并留空白；同样的状态与外观。

### Task 7: 检查与提交

- [ ] `scripts/check.ps1`（两次 BUILD SUCCESSFUL），提交 `git commit -m "三个标签页滚动时页头与标签栏变低透明度毛玻璃"`。

### Task 8: 设备测试

- [ ] 布局改动会影响定位与滚动：跑 `TodayUi`、`HistoryUi`、`StatsUi`、`EditUi`（今日页左滑与拖动）。新增一例：今日页造足够多的日课，向上滚动后页头仍可见、最后一行能滚到标签栏上方完整露出并可点。

### Task 9: 文档

- [ ] `docs/product.md` 整体结构或视觉方向写明“三个标签页的页头与标签栏静止时为纸色，内容滚到下面时变为低透明度毛玻璃并带细线”；统计页标题改为固定。`docs/design/README.md` 色板加 `bar_glass`、组件加“浮动页头与标签栏”。`docs/technical-design.md` 若写到页面布局（如“页头与概览固定、只有台账滚动”）同步。`docs/work.md` 删除毛玻璃一项与“滚动内容在页头与标签栏边缘被硬切”一条。`node --test tests/docs-maintenance.test.mjs`，提交。

### Task 10: 真机

- [ ] 浅色、深色各截：三页静止、滚到中间（页头与标签栏都是玻璃）、滚到底（标签栏变回平）；最大字号下页头变高后内容不被遮；请用户亲手滑动看手感与模糊强度，按反馈调 `bar_glass` 与模糊档位。

## 自查

- 是否变玻璃只由纯函数判断；标签栏状态只有当前标签页一个写者；颜色只定义在设计 CSS 与资源一处（测试守护一致）。
- 不改数据与业务规则；回归项见“风险与要保住的行为”。
