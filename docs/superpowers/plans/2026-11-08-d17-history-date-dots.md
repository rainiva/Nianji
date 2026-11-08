# 历史页日期条：有记录的日子加小绿点 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 历史页一周日期条与展开的整月里，有记录的日子在数字下方显示一个墨绿小点；过去没记录的日子不再显示成浅灰，与有记录的日子同为正文色，只有未来日期变淡、不可点。

**Architecture:** 只改 `pages/history/DateStrip.ets` 的 `DateCell` 显示，按现有 `DayCell.state`（`presentation/HistoryView.ts`）判断：`RECORDED`、`FUTURE_RECORDED` 显示点，`EMPTY` 不显示，`FUTURE` 保持现在的淡化与不可点。不改数据与读屏文字（`dayCellText` 已读出“已记录 / 没有记录”）。

**Tech Stack:** ArkUI、`@ohos/hypium`。

---

**用户已确认（2026-11-08）：** 比稿三选一选 A（A 小绿点且日期统一正文色；B 小绿点并保留灰色；C 现状）。理由：现在墨色与浅灰都是偏暗的暖灰，一眼难分；过去没记录的日子可以点进去补记，显示成灰色像不能点。点只表示“有记录”，不区分达标（一天有多项日课时“这天算不算达标”说不清，达标仍看各行金色）。取代产品规划“不画圆点”。

**执行约定：** 同 D1。外观只能真机看，装机须用户授权。

---

### Task 1: 日期格

- [ ] `DateCell`：数字下方加一个直径约 5vp 的圆点（id `history-dot-{date}`，只在有记录时渲染），颜色 `ink`，选中格（墨绿底）上改为 `on_ink`；点与数字间距约 2vp。有点、无点的格子高度一致（无点时保留同样占位），日期条不因记录变化而跳动。
- [ ] 颜色：`EMPTY` 改为与 `RECORDED` 相同的正文色；字重统一为常规（是否有记录只由点表示）；`FUTURE` 不变（0.4 透明度、不可点）。
- [ ] 点不参与读屏（整格已是 `accessibilityGroup`，读屏文字不变）。
- [ ] 周视图与整月视图共用 `DateCell`，两处同时生效。
- [ ] `scripts/check.ps1`，提交 `git commit -m "历史页日期条：有记录的日子加小绿点，没记录的过去日子不再变灰"`。

### Task 2: 设备测试

- [ ] `HistoryUi.test.ets` 新增一例：在设备测试库里造“某天有记录、相邻一天没有”，核对有记录那天存在 `history-dot-{date}`、没有记录那天不存在；展开整月后同样成立。只跑 `HistoryUi`。

### Task 3: 文档

- [ ] `docs/product.md` 历史页一节：“有记录的日期为墨色，无记录为浅灰，不画圆点”改为“有记录的日期数字下方有一个墨绿小点；过去的日期都用正文色，未来日期变淡”。`docs/design/README.md` 若写到日期条颜色同步；设计稿 `history.html`、`history-month.html` 加点。`docs/work.md` 删除本项。`node --test tests/docs-maintenance.test.mjs`，提交。

### Task 4: 真机

- [ ] （先请用户授权安装）浅色、深色各截一周视图与整月视图，核对点的大小、选中格上的浅色点、未来日期淡化。

## 自查

- 只改显示，不动数据与读屏；记录状态仍只来自 `HistoryView` 的 `DayCell.state`。
