# 空心胶囊里的“＋”改用图标；设备测试三处修正 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** “＋ 新建经典”“＋ 补记自由选品”“＋ 添加子项”里的“＋”现在是正文里的一个字符，太小；改为与今日页右上角“＋”同一个线条图标（`ICON_PLUS`），尺寸接近。顺带修正 2026-11-08 设备测试暴露的三处测试代码问题。

**Architecture:** `pages/form/FormParts.ets` 的 `OutlineWideButton` 增加可选参数 `icon: string = ''`：有图标时按钮内容为 `Row`（图标 + 文字，间距约 6，整体居中），图标颜色 `ink`、尺寸 20（今日页“＋”为 24、按钮文字为 `FS_BODY`；20 与文字更匀称，真机上用户看过再定是否改为 24，尺寸常量只定义一处）；无图标时与现在完全一样。四处调用改为 `icon: ICON_PLUS`，`label` 去掉“＋ ”。

---

**用户已确认（2026-11-08）：** “新建经典、补记自由选品前面的 + 太小了，应该用跟首页 + 号差不多或者一样的尺寸图标。”“＋ 添加子项”同属空心胶囊，一并统一。

---

### Task 1: 图标

- [ ] `OutlineWideButton` 加 `icon` 参数与上述布局；读屏文字仍为完整标签（如“新建经典”），图标不单独朗读。
- [ ] 调用处：`HistoryPage.ets`（补记自由选品）、`ScripturePickPage.ets`（新建经典）、`FreeSheet.ets`（新建经典）、`CountTaskFields.ets`（添加子项）。

### Task 2: 设备测试修正（只改测试代码）

- [ ] `HistoryUi.test.ets` 约第 224 行：`driver.findComponents(...)` 找不到时返回空值而不是空数组，遍历前按空数组处理（`?? []`）。
- [ ] `HistoryUi.test.ets` 约第 325 行：今日页已由 `Scroll` 改为 `List`（D14），按 id `today-list` 取滚动区，不再找 `Scroll` 类型。
- [ ] `EditUi.test.ets` 的 `openTaskManage`：整套连跑时偶发点齿轮后没进设置页（单独重跑通过）；归档后今日页还在忙，齿轮暂时不可点。点之前先等 `today-settings` 可点（`isEnabled()` 为真，轮询带超时），点后等 `settings-list` 出现再点 `settings-tasks`。

### Task 3: 检查、设备测试与文档

- [ ] `scripts/check.ps1`（两次 BUILD SUCCESSFUL），提交 `git commit -m "空心胶囊的加号改用图标；修正三处设备测试"`。
- [ ] 设备测试只跑 `HistoryUi`、`EditUi`（以及与 D8 同批时 D8 列出的套件）。
- [ ] `docs/design/README.md` 空心胶囊一条写明“前面的加号用与今日页‘＋’同一图标（尺寸见代码常量）”，`docs/product.md` 中“＋ 补记自由选品”的写法不变（读者看到的仍是加号加文字）。`docs/work.md` 本项关闭。`node --test tests/docs-maintenance.test.mjs`，提交。
