# D22 最大字号排版整改 Implementation Plan

**Goal:** 应用字号放大到 2 倍时，各页不截字、不叠字、数字不拆行；底部标签栏文字完整。规则由用户 2026-11-08 按示意图选定。

**问题来源：** 测试库最大字号逐页截图，见[工作清单](../../work.md)“最大字号下各页排版严重变形”。

## 统一规则（用户已确认）

1. **页头与标签栏限放大**：页面大标题与标签栏文字的放大倍数封顶（常量 `CHROME_MAX_FONT_SCALE`，定在 `presentation/TextScale.ts`，取 1.5）；标题单行，放不下再缩小字号；“＋”、齿轮、返回与翻页箭头这些图标大小与位置不动，不被标题挤压。标签栏高度随（封顶后的）文字增高，文字完整不切。
2. **“名称＋数值”行上下排列**：`stackedAt(fontScale)` 为真时，名称在上、数值在下、左对齐、占满整行；数字与单位不拆行（整行宽度单行显示，极端长时缩小字号而不换行）。
3. **统计详情**：大字号时莲花放上面，数字单独占一整行，单位不出屏。
4. **分段控件、左滑按钮**：文字保持一行，放不下就缩小，不溢出胶囊或按钮。
5. **固定区域有底色**：页头、历史周条等不随列表滚动的区域铺纸色底，滚动内容不从下面透出。

阈值与倍数只定义在 `presentation/TextScale.ts`；页面从 `textScaleSignal.fontScale` 读当前倍数，不各自判断。正常字号下各页外观不变。

## 涉及位置

| 问题 | 位置 |
|---|---|
| 标签栏文字下缘被切 | `pages/Index.ets` `tabItem`、`barHeight` |
| 今日页标题挤压“＋”与齿轮 | `pages/today/TodayPage.ets` 页头 |
| 历史页标题只剩“历”、压住左箭头；周条下透出列表 | `pages/history/HistoryPage.ets` 页头与 `DateStrip` 区域 |
| 历史行日课名一字一行、与数值重叠 | `pages/history/HistoryRow.ets` |
| 统计列表说明挤窄、数值拆行；“达标 0 天”被 ⓘ 压住 | `pages/stats/StatsPage.ets` |
| 统计详情大数字拆行、单位出屏 | `pages/stats/StatsDetailPage.ets`、`StatsDetailParts.ets` |
| 设置页带行尾值的行说明被挤窄 | `pages/form/FormParts.ets` `LinkRow` |
| 新建日课分段文字折行溢出 | `pages/form/FormParts.ets` `SegmentSwitch` |
| 左滑按钮只剩“…” | `pages/today/TodayPage.ets` `TodaySwipeActions` |

字体页、日课管理、日界时间、经典、关于与其余用到 `LinkRow` 的页面随共用组件一起受益，截图核对时一并看。

## 测试

- 电脑端：`tests/presentation-text-scale.test.mjs` 补 `CHROME_MAX_FONT_SCALE` 与任何新增纯函数（如标签栏高度）的用例。
- 设备：`AccessUi.test.ets` 在应用内 `setFontSizeScale(2)` 下补断言：历史行名称与数值的矩形不重叠；统计列表与详情的数值矩形在屏内且单行高度；标签栏三个文字矩形完整落在标签栏内；新建日课分段控件每段文字在胶囊内。先确认这些断言在改前失败。
- 回归：`TodayUi`、`HistoryUi`、`StatsUi`、`SettingsUi`、`EditUi` 各跑一次。

## 完成后

- 测试库最大字号逐页截图对比，补看未看的页面。
- `docs/design/README.md` 字号一节写入规则；`docs/product.md` 状态与无障碍补一句页头与标签栏限放大；`docs/quality.md` AC-41 守护列补新断言；`docs/work.md` 删除该条。
