# 统计页“各品次数”展开按钮改为平铺行 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 统计页“法华经各品次数”这类展开按钮不再是白底圆角卡片，改为与其他行一致的平铺行：名称、行尾展开箭头，按下为共用的淡墨圆角底，没有底色块。

**Architecture:** 只改 `pages/stats/StatsPage.ets` 的 `StatsChapterTable` 标题行：去掉 `surface` 底色、`RADIUS_FIELD` 圆角和左右 14 的内缩，改用共用按下样式 `pressFeedback`（左右外扩 10，做法与 D15 的 `LinkRow` 相同），文字与上下内容左缘对齐。展开后的表格不变。

**Tech Stack:** ArkUI、`@ohos/hypium`。

---

**用户已确认（2026-11-08）：** 截图指出这个按钮的样子没改；此前已提出“展开项统一为平铺加细线、楷体名称与箭头”。用户明确这是一个单独的按钮改动，不等统计页整体改版（D7）。名称字体随 D16 的“名称”角色一起变，这里先沿用现在的楷体。

---

### Task 1: 标题行

- [ ] `StatsChapterTable` 的标题按钮：不用 `Button`（会带系统按下效果和自带内边距），改为 `Row`：名称（`FS_NAME`，现字体）`layoutWeight(1)`，行尾 `ICON_EXPAND / ICON_COLLAPSE`；`constraintSize({ minHeight: MIN_TOUCH })`、上下内边距 8；宽度 `calc(100% + 20vp)`、左右外边距 -10、左右内边距 10；`.attributeModifier(pressFeedback)`；保留 id `stats-fold-{scriptureId}`、读屏文字“展开 / 收起 + 名称”与点击切换；不加底色与圆角，不另画分隔线（统计页各节之间已有细线）。
- [ ] `scripts/check.ps1`（两次 BUILD SUCCESSFUL），提交 `git commit -m "统计页各品次数展开按钮改为平铺行"`。

### Task 2: 设备测试与文档

- [ ] `StatsUi.test.ets` 中点 `stats-fold-*` 展开的用例照常通过（只跑 `StatsUi`）。
- [ ] `docs/design/README.md` 若写到展开项为卡片则改为平铺行；设计稿 `stats-more.html` 的展开按钮改为平铺；`docs/work.md` 统计页改版一条里删去“展开项……统一为平铺”的部分。`node --test tests/docs-maintenance.test.mjs`，提交。

### Task 3: 真机

- [ ] （已获授权时随批安装）截图看浅色、深色下的展开行与按下效果。
