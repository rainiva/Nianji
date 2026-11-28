# 桌面卡片与今日页：一键按目标记录与统一撤销 实施计划

**Goal:** 将桌面卡片（2×2 小卡与 2×4 中卡）从“点两下确认”升级为**一点即记 + 4 秒原地撤销**，同时为 App 今日页补齐**底部悬浮轻胶囊 4 秒撤销**，打通全应用“一键按目标记录”的统一体验，并关闭 [产品规划·待决定事项](../../product.md#待决定事项) 中的“一键按目标记录后的撤销”。

**用户已确认（2026-11-28）：**
- 桌面卡片优先“一下搞定”的顺滑感，采用“一点即记 + 约 4 秒原地撤销”；
- 软件内今日页的一键按目标记录撤销一步做到位，采用“底部悬浮轻胶囊 4 秒撤销”；
- 面板内手动保存/改数、顺序通读、删除日课/经典不纳入本次轻量撤销。

**Architecture:** 坚持**单一入口、单一真源、复用现有并发机制**：
- **写入**：今日页与桌面卡片继续共用 `AppServices.recordTarget` → `DailyRecordService.setDailyQuantity` / `replaceDailySubtasks`；两个方法顺手返回写入后的 `RowVersion | null`（调用方按需接收，向后兼容）。
- **撤销**：今日页与桌面卡片共用同一套安全删除语义，带上刚写入的 `RowVersion` 经规范用例 `DailyRecordService.deleteDailyRecord` 删除。若期间记录在别处被修改、已删除或已过日界，乐观并发守卫（`STALE_RECORD`）与修习日核对自动拦截，绝不误删用户的新改动。
- **卡片进程简化**：取消 `TodayFormAbility` 的 `message` 二次确认与 `confirmTimers`，卡片扩展回归纯粹的只读与定时换天刷新；卡片上「记 N」与「撤销」一律经 `call` 事件由主应用 `EntryAbility` 串行处理并即时推送卡片，少一跳进程通信。
- **同心智、异容器**：两处共享“一点即记 + 4 秒可撤”的心智与时长常量；今日页用底部润玉悬浮轻胶囊（不打断记数圈填满与达标收紧动画，零列表高度跳动），桌面卡片受画框所限在卡内原地展示撤销态。

---

## 审查修订（2026-11-28，与下文冲突时以本节为准）

1. **只撤销本次新建的记录（阻断项）**：`save()` 仅在本次新插入行时返回 `{ id, revision: 1 }`，其余（清空删除、与已存相同、修改已有记录）一律返回 `null`、不提供撤销。原方案在 `sameEntry` 分支返回已有行版本：若别处（如桌面卡片）刚记了同样的数，今日页旧画面再点「记 N」会拿到那条记录的版本，点撤销就把不是这一下写入的记录删掉，属于静默丢失。修改分支的 `revision + 1` 也无人使用，一并去掉。
2. **撤销不再核对日界**：安全由 `RowVersion` 守卫保证；日界刚过时撤销仍删的是刚写的那一行，原方案会提示“刚被修改”而不实。`undoTargetRecord` 包装方法取消，今日页与卡片直接调用规范用例 `deleteDailyRecord`；`canUndoCardRecord` 去掉 `today` 参数，只核对挂起项、日课、日期与 10 秒窗口。今日页撤销遇 `STALE_RECORD` 提示由 `TodayView.quickUndoFailure` 给出。
3. **时长常量只定义一处**：`QUICK_UNDO_MS` / `QUICK_UNDO_ACCESSIBLE_MS` 定义在 `TodayView.ts`，卡片直接引用，不另设 `WIDGET_UNDO_MS`。`PendingCardUndo` 定义在 `WidgetView.ts`，供纯函数守卫与 `AppServices` 共用。
4. **卡片撤销态的兜底刷新**：卡片的 4 秒定时器从卡片扩展移到被 `call` 后台拉起的主应用进程，该进程能存活多久未经核实。推送撤销态时把下次定时刷新设为 `WIDGET_MIN_REFRESH_MINUTES`（5 分钟），卡片扩展自己的刷新不带撤销态，即便主进程被冻结，残留「撤销」最多停留到那次刷新；4 秒后落定的常规推送恢复到换天刷新。真机人工核对第一条即“卡片 4 秒后自行落定”。
5. **今日页撤销条拆成独立组件** `pages/today/QuickUndoBar.ets`（`TodayPage.ets` 已约 950 行），页面只持有状态与定时器；新文件按 `page` 类别自动归类。撤销条在 `busy` 解除后才出现，点「撤销」即收起（不另设 `undoing`）。
6. **中卡读屏**：撤销态的行同样不合并成一组（`accessibilityGroup` 按“有记 N 或处于撤销态”判断），否则读屏聚焦不到「撤销」。
7. **卡片按钮描边改 `ink_border_btn`** 与今日页胶囊按钮统一，同步设计规范的色值用途说明。
8. **设备回归按规则走全量**：`AppServices.ets`、`EntryAbility.ets` 属对照表的存储底座（`full`），规则要求全部设备用例，不需审批也不能缩成精选集；电脑端通过后跑一次全量（含新增的 `TodayUi#quickTargetRecordCanBeUndoneFromTheFloatingBar`）。卡片进程更新的写监听同步 `appSignals.dataVersion` 一项不做（分屏下才可见，按需实现）。

---

## 交互与视觉规格

### 1. 共享常量与文案口径
- **撤销停留时长**：`QUICK_UNDO_MS = 4000`（与现有 `Theme.NOTICE_MS = 4000` 一致；今日页开启屏幕朗读 `screenReaderOn()` 时可放宽至 `8000` 毫秒，方便读屏聚焦）。
- **桌面撤销最大有效窗口**：`WIDGET_UNDO_MAX_AGE_MS = 10000`（后端兜底：即便系统极端省电冻结后台导致 4 秒定时收起延迟，超过 10 秒点残留「撤销」也绝不删库，仅刷新卡片消掉按钮）。
- **数值格式**：统一经 `presentation/Format.ts` 的 `amount(target, unit)` 格式化（含千分位与空格，如 `21 遍`、`3,000 声`）。

### 2. 桌面中卡（2×4）
- **默认未记录行**：左为名称，右为全圆胶囊细描边按钮 `记 21 遍`（描边 `$r('app.color.ink_border_btn')`、字色 `$r('app.color.ink')`，与今日页统一）。
- **点一下「记 21 遍」**：
  - 直接触发 `call` 写库，写入成功后轻震动（`saveVibration()`，失败只记日志不影响结果）；
  - 卡片立即刷新：页头计数与三档莲花同步更新，该行右侧在 **4 秒内** 变为：轻小字 `已记`（`FS_META`、`$r('app.color.muted')`）+ 紧邻轻描边胶囊 **`撤销`**（`FS_NOTE`、`$r('app.color.ink')`、边框 `1vp` `$r('app.color.card_border')`、高度 `30`、`padding({ left: 10, right: 10 })`），总宽度收敛不挤压左侧日课名；
  - 点左侧日课名称仍走 `router` 打开该项记录面板；点 `撤销` 走 `call` 删除该笔记录并恢复为 `记 21 遍`。
- **4 秒后自动落定**：该行变为常规已记录态（如 `21 遍 · 已达标`）。
- **连续记录**：4 秒内直接点另一行的 `记 N`，不阻塞——前一行立即落定为常规已记录态，新点击的行进入自己的 4 秒撤销态。

### 3. 桌面小卡（2×2）
- **默认未记录态**：顶部 `今日 1/3` 与日期，中间 `大悲咒` + `未记录 · 目标 21 遍`，底部全圆胶囊细描边 `记 21 遍`。
- **点一下「记 21 遍」**：
  - 直接写库 + 轻震动；
  - 卡片立即刷新并在 **4 秒内** 停留于落定确认态（避免瞬间切走让用户不知刚记了哪项）：
    - 顶部更新为最新计数 `今日 2/3` 与日期；
    - 中间明确展示刚记下的项：`大悲咒` + `已记 21 遍`（`$r('app.color.ink')`，点名称仍可打开该项记录面板改数）；
    - 底部通宽按钮变为降噪轻描边 **`撤销`**（字色 `$r('app.color.muted')` 或 `$r('app.color.ink')`、边框 `1vp` `$r('app.color.card_border')`、透明底），点击发 `call` 撤销并回到该项未记录态。
- **4 秒后自动翻页**：推送常规快照，小卡自动切换至下一项可按目标记录的日课（或“还有 N 项未记录” / 三档莲花“全部达标”总结态）。

### 4. App 今日页底部悬浮轻胶囊撤销条
- **触发时机**：仅在今日页点击卡片右侧「记 N」（`primaryAction === 'RECORD_TARGET'`）写入成功后出现；通过记录面板手动保存、修改或顺序通读保存不显示。
- **视觉样式（零新增颜色 Token，严格遵循 `design-colors.test.mjs` 与 `large-font-rules.test.mjs`）**：
  - 浮层容器：挂载在 `TodayPage.ets` `pageContent()` 最外层 `Stack` 中，位于底部 `EdgeFog` 之上；距屏幕底部 `tabBarHeight(TABBAR_HEIGHT, FS_META, this.textScale.fontScale) + this.safeArea.bottom + SPACE_S`，左右外边距 `TAB_GUTTER`（通过父级 `padding({ left: TAB_GUTTER, right: TAB_GUTTER })` 控制，避免违规硬编码 `margin`）。
  - 润玉小笺造型：背景 `$r('app.color.surface')`，边框 `1vp` `$r('app.color.ink_border_soft')`，常规字号圆角 `RADIUS_PILL`、大字号（`stackedAt`）圆角 `RADIUS_CARD`，投影 `.shadow({ radius: 16, color: $r('app.color.shadow'), offsetX: 0, offsetY: 4 })`。
  - 内部排版：
    - 常规字号：左侧 `Row` 显示 `已记 ` + 日课名（`maxLines(1)` + `Ellipsis` + `flexShrink(1)`）+ ` 21 遍`（`flexShrink(0)`，超长经名只截名称、绝不截数量）；中间 `1vp × 14vp` `$r('app.color.rule')` 矩形竖线（**禁用原生 `Divider()`**）；右侧 `Button('撤销')`（透明底、`$r('app.color.ink')`、`FontWeight.Medium`、`constraintSize({ minWidth: MIN_TOUCH, minHeight: MIN_TOUCH })`，**必须声明 `.labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_NOTE })`**）。
    - 大字号（`stackedAt(this.textScale.fontScale)`）：左侧用整句 `Text` 允许最多 2 行折行（`layoutWeight(1)`），右侧 `撤销` 按钮保持 `flexShrink(0)` 与 `MIN_TOUCH` 热区。
  - 动效与退场：使用 `appearEffect()` 淡入淡出（遵守 `motionReduced()`）；停留 `NOTICE_MS`（4 秒，读屏开时 8 秒）自动淡出。
- **状态收起边界**：
  - 4 秒内连续点击另一项「记 N」→ 不排队，胶囊原地更新为最新一项并重置定时器；
  - 切离今日 Tab、打开任意记录面板（`open` / `openFree` / `primary` 走 `OPEN_PANEL`）、长按拖动排序、点击新建/设置/农历/编辑/归档、页面销毁 `aboutToDisappear` → 立即清除定时器并静默收起撤销条；
  - 点击「撤销」→ 禁用连点，经共享撤销方法删除该记录，成功后收起撤销条并重读今日页（`animateTaskId = ''`，不播放填圈动画），卡片恢复「记 N」与未记录态，页头进度与莲花同步回退；若遇 `STALE_RECORD`（期间已在别处修改），收起撤销条、刷新今日页并轻提示 `这条记录刚被修改，已刷新`。

---

## 批次 A：纯层与服务层（电脑端可测）

### A1 数量日记录写入返回行版本
- 修改 `entry/src/main/ets/application/DailyRecordService.ts`：
  - `save()` 事务结束返回 `Promise<RowVersion | null>`：
    - `entry === null`（清空删除）返回 `null`；
    - `existing === null`（新建）返回 `{ id: id, revision: 1 }`；
    - `sameEntry`（重复同值）返回 `{ id: existing.id, revision: existing.revision }`；
    - `updateCountRecord` 成功返回 `{ id: existing.id, revision: version.revision + 1 }`。
  - `setDailyQuantity` 与 `replaceDailySubtasks` 返回 `Promise<RowVersion | null>`。
- 不改变任何业务规则与事务边界；现有忽略返回值的调用方零破坏。

### A2 今日页一键撤销模型
- 修改 `entry/src/main/ets/presentation/TodayView.ts`：
  - 新增并导出：
    - `export const QUICK_UNDO_MS: number = 4000;`
    - `export const QUICK_UNDO_ACCESSIBLE_MS: number = 8000;`
    - `export interface QuickUndoState { taskId: string; date: LocalDate; version: RowVersion; name: string; amountText: string; }`
    - `export function quickUndoOf(task: DayTask, date: LocalDate, version: RowVersion): QuickUndoState`（要求 `task.target !== null`，`amountText = amount(task.target, task.unit)`）
    - `export function quickUndoText(undo: QuickUndoState): string`（返回 `已记 ${undo.name} ${undo.amountText}`，供大字号与读屏使用）。

### A3 桌面卡片撤销模型与参数编解码
- 修改 `entry/src/main/ets/presentation/WidgetView.ts`：
  - **移除旧两下确认符号**：删除 `WIDGET_CONFIRM_LABEL`、`WIDGET_CONFIRM_MS`、`widgetConfirmParams`、`widgetConfirmRequest`、`withConfirm` 与 `WidgetCard.confirmTaskId`。
  - **新增一键撤销符号与字段**：
    - `export const WIDGET_UNDO_MS: number = 4000;`
    - `export const WIDGET_UNDO_MAX_AGE_MS: number = 10000;`
    - `export const WIDGET_UNDO_LABEL: string = '撤销';`
    - `export const WIDGET_UNDO_METHOD: string = 'nianjiUndoTarget';`
    - `export interface WidgetUndo { taskId: string; date: LocalDate; name: string; amountText: string; }`
    - `WidgetCard` 用 `undo: WidgetUndo | null` 替换 `confirmTaskId`。
    - `withUndo(card: WidgetCard, undo: WidgetUndo | null): WidgetCard`：当 `undo !== null && undo.date === card.date` 时附着 `undo`，否则置 `null`（防跨日界脏态）。
    - `widgetRowKey(row: WidgetRow, undoTaskId: string | null): string`：键含 `undoTaskId === row.taskId`，保证中卡行从「记 N」→「已记 撤销」→「已达标」每次都能触发真机 `ForEach` 重画。
    - `widgetSmallKey(card: WidgetCard): string`：小卡渲染键纯函数，包含 `undo` / `next` / `countText` / `recordLabel`，避免状态切换漏重绘。
    - `widgetUndoParams(taskId: string, date: LocalDate): Record<string, string>`（`method: WIDGET_UNDO_METHOD`、`nianji: 'undo'`、`task`、`date`）。
    - `widgetUndoRequest(json: string | undefined): WidgetRecordRequest | null`（同 `widgetRecordRequest`，兼容外层包裹 `params` 的两种格式，非撤销请求一律返回 `null`）。
    - `canUndoCardRecord(pending: PendingCardUndo | null, request: WidgetRecordRequest, today: LocalDate, nowMs: number): boolean`：纯函数守卫——仅当 `pending !== null`、`pending.taskId === request.taskId`、`pending.date === request.date`、`today === request.date`、且 `nowMs >= pending.recordedAtMs && nowMs - pending.recordedAtMs <= WIDGET_UNDO_MAX_AGE_MS` 时返回 `true`。
  - 保留并继续复用 `cardRecordTask(today, cardDate, view, taskId)` 守卫（防跨日界误写与重复点击）。

### A4 电脑端测试（TDD：先补/改测试并确认失败，再实现）
- `tests/daily-record-service.test.mjs`：
  - 新增用例：验证 `setDailyQuantity`（新建返回 `revision: 1`、更新递增为 `2`、同值幂等保持 `2`）与 `replaceDailySubtasks`（新建返回 `revision: 1`、全 0 清空返回 `null`）返回的 `RowVersion`，以及将该 `RowVersion` 交给 `deleteDailyRecord` 可精确删回空记录，若期间已被修改则 `deleteDailyRecord` 抛 `STALE_RECORD` 拒绝删除。
- `tests/presentation-today.test.mjs`：
  - 新增用例：验证 `quickUndoOf`、`quickUndoText`（含普通日课、固定品与千分位格式）。
- `tests/presentation-widget.test.mjs`：
  - 替换旧的 `confirm` 两下确认用例为新的撤销用例：
    - `withUndo` 仅在 `undo.date === card.date` 时挂载，跨日自动丢弃；
    - `widgetUndoParams` / `widgetUndoRequest` 编解码（含嵌套 `params` 兼容）与非法输入拒收，且与 `widgetRecordRequest`、`widgetLaunch` 互不串台；
    - `widgetRowKey` 与 `widgetSmallKey` 在进入/退出撤销态时键必须变化；
    - `canUndoCardRecord` 覆盖正常通过、无挂起项、taskId 不符、date 不符、跨日界、超过 `WIDGET_UNDO_MAX_AGE_MS`（10 秒）、时钟倒拨等全部边界。

---

## 批次 B：平台与界面层（ArkTS 实现与防竞态）

### B1 应用服务统一写入与撤销 `entry/src/main/ets/infrastructure/AppServices.ets`
- 新增内存态记录 `private pendingCardUndo: PendingCardUndo | null = null;`（含 `taskId`, `date`, `version`, `name`, `amountText`, `recordedAtMs`）。
- `recordTarget(task: DayTask, date: string): Promise<RowVersion | null>`：返回 `setDailyQuantity` / `replaceDailySubtasks` 得到的 `RowVersion | null`。
- 新增共享撤销方法 `undoTargetRecord(taskId: string, date: string, expected: RowVersion): Promise<boolean>`：
  - 核对当前修习日 `await this.settings.today() === date`，不符返回 `false`；
  - 调用 `await this.records.deleteDailyRecord({ taskId, date, expected })` 返回 `true`；
  - 捕获 `RuleViolation('STALE_RECORD')` 返回 `false`（不误删，由调用方刷新界面）；其他异常原样抛出给调用方提示。
- 重写 `recordTargetFromCard(taskId: string, date: string): Promise<void>`：
  - 仍先核对 `today === date` 与 `cardRecordTask`；不符时清掉 `pendingCardUndo` 并 `widgets.pushNow()`；
  - 写入 `const version = await this.recordTarget(task, today)`；
  - 若 `version !== null`：
    - 触发 `saveVibration()`；
    - 构建 `pendingCardUndo`（记录 `Date.now()`）与 `WidgetUndo`；
    - 调用 `widgets.publishUndo(undo, () => this.clearCardUndo(task.taskId, version.id))`：立即推送带撤销态卡片，并取消刚才写监听器排上的 1 秒防抖推送（**防止 1 秒后把 4 秒撤销态冲掉**），4 秒到期后自动清理并推常规快照；
    - 递增 `appSignals.dataVersion++`（同步可能正处于分屏/前台的今日页）。
- 新增 `undoTargetFromCard(taskId: string, date: string): Promise<void>`：
  - 读取 `today = await this.settings.today()`，用 `canUndoCardRecord(this.pendingCardUndo, { taskId, date }, today, Date.now())` 核对；
  - 先取局部变量 `pending = this.pendingCardUndo`，立刻清空 `this.pendingCardUndo = null` 与 `widgets.clearUndoTimer()`；
  - 仅在守卫通过时调用 `await this.undoTargetRecord(pending.taskId, pending.date, pending.version)`（若成功可轻震或静默，同时 `appSignals.dataVersion++`）；
  - 无论守卫是否通过、删除是否命中，最终都立即 `await this.widgets?.pushNow()` 推一份最新无撤销态卡片，确保残留按钮瞬间消失。
- 在 `open()` 的写监听器中：`db.addWriteListener()` 触发 `widgets.schedule()` 时，若非卡片写入自身触发（例如用户在 App 内做了编辑、删记录、恢复备份），`schedule()` 推送的是无 `undo` 的常规卡片并自动取消未到期的卡片撤销定时，保证卡片不留幽灵撤销态。

### B2 卡片推送器防竞态改造 `entry/src/main/ets/infrastructure/WidgetPublisher.ets`
- 持有 `private undoTimer: number | null = null;`。
- 新增 `publishUndo(undo: WidgetUndo, onExpired: () => void): Promise<void>`：
  - 先取消普通防抖 `this.timer` 与旧 `this.undoTimer`（消除“1 秒防抖冲掉 4 秒撤销”以及连点两行定时器打架）；
  - 立即读库生成 `snapshot`，用 `withUndo(snapshot.card, undo)` 推送给桌面卡片；
  - 启动 `WIDGET_UNDO_MS`（4000ms）定时器：到期后执行 `onExpired()` 并调用 `pushNow()` 落定为常规态。
- 新增 `clearUndoTimer(): void`；在 `pushNow()` 与 `schedule()` 触发真正推送前均先 `clearUndoTimer()`，保证回到前台或 App 内有新改动时彻底清掉过期撤销态。

### B3 主应用注册撤销事件 `entry/src/main/ets/entryability/EntryAbility.ets`
- 新增 `takeCardUndo(data: rpc.MessageSequence): rpc.Parcelable`（解析 `widgetUndoRequest`，调用 `services.undoTargetFromCard(request.taskId, request.date)`，回 `CardCallReply`）。
- `onCreate` 中注册 `this.callee.on(WIDGET_UNDO_METHOD, takeCardUndo)`，`onDestroy` 中 `this.callee.off(WIDGET_UNDO_METHOD)`。
- `onForeground` 仍推送最新常规卡片（用户回 App 后桌面残留撤销态自动落定）。

### B4 卡片扩展简化 `entry/src/main/ets/formability/TodayFormAbility.ets`
- 移除 `confirmTimers`、`clearConfirmTimer`、`confirm` 与 `onFormEvent` 中的确认逻辑（可保留空 `onFormEvent` 或直接移除不需要的导入）。
- 仅保留 `onAddForm`、`onUpdateForm`、`onCastToNormalForm`、`onRemoveForm`、`onAcquireFormState` 与只读 `refresh`。

### B5 桌面卡片页面更新
- `entry/src/main/ets/widget/pages/TodayMediumCard.ets`：
  - `recordButton(row)`：点击直接发 `postCardAction(this, { action: 'call', abilityName: 'EntryAbility', params: widgetRecordParams(row.taskId, this.card.date) })`；描边统一用 `$r('app.color.ink_border_btn')`（对齐今日页）。
  - `taskLine(row)`：新增分支——当 `this.card.undo !== null && this.card.undo.taskId === row.taskId` 时，行尾渲染 `undoControls(this.card.undo)`（`已记` 辅字 + `撤销` 轻描边胶囊，点击发 `call` `widgetUndoParams`；`accessibilityGroup` 保持 `false` 以便读屏单独聚焦撤销按钮）。
  - `ForEach` 键改用 `widgetRowKey(row, this.card.undo === null ? null : this.card.undo.taskId)`。
- `entry/src/main/ets/widget/pages/TodaySmallCard.ets`：
  - `nextTask(row)`：按钮点击直接发 `call` `widgetRecordParams(row.taskId, this.card.date)`；描边用 `$r('app.color.ink_border_btn')`。
  - 新增 `@Builder undoTask(undo: WidgetUndo)`：顶部沿用 `今日 ${this.card.countText}` + 日期；中间展示 `undo.name`（点名称仍 `router` 打开该项记录面板）与 `已记 ${undo.amountText}`（`$r('app.color.ink')`）；底部通宽轻描边 `撤销` 按钮发 `call` `widgetUndoParams(undo.taskId, undo.date)`。
  - `build()` 渲染优先级：`if (this.card.undo !== null)` → `undoTask`；`else if (this.card.next !== null)` → `nextTask`；`else` → `progress()`。使用 `widgetSmallKey(this.card)` 作为 `ForEach` 重绘键。

### B6 今日页底部悬浮轻胶囊撤销条 `entry/src/main/ets/pages/today/TodayPage.ets`
- 新增状态：
  - `@Local undoNotice: QuickUndoState | null = null;`
  - `@Local undoing: boolean = false;`
  - `private undoTimer: number | null = null;`
- 生命周期与收起：
  - 新增 `clearUndo(): void`（清 `undoTimer`，在非 `motionReduced()` 下淡出收起 `undoNotice = null`）。
  - `aboutToDisappear()` 清 `undoTimer`。
  - 在 `onActive`（`!this.active`）、`open`、`openFree`、`createTask`、`editTask`、`openMemorials`、`manageTasks`、`requestArchive`、`dragEvents().onLongPress`、底部 `settings` 跳转、以及 `primary` 走 `OPEN_PANEL` 时先调用 `clearUndo()`。
- 写入与撤销逻辑：
  - `recordTarget(task, date)`：拿回 `const version = await (await appServices()).recordTarget(task, date)`；调用 `await this.saved(task.taskId)` 后，若 `version !== null`，展示 `this.showUndo(quickUndoOf(task, date, version))`，启动定时器（`screenReaderOn() ? QUICK_UNDO_ACCESSIBLE_MS : QUICK_UNDO_MS`）。
  - 新增 `undoQuickRecord(): Promise<void>`：
    - 读取 `const current = this.undoNotice; if (current === null || this.busy || this.undoing) return;`
    - 设置 `this.undoing = true` 与 `this.busy = true`，清除定时器；
    - 调用 `const undone = await (await appServices()).undoTargetRecord(current.taskId, current.date, current.version)`；
    - 置 `this.undoNotice = null`、`this.animateTaskId = ''`，调用 `await this.reload()`；
    - 若 `!undone`（已跨天或期间被修改），`this.toast('这条记录刚被修改，已刷新')`；异常则 `this.toast(errorMessage(error as Error, 'RECORD'))` 并重读。
- 界面组件（严格过所有静态守卫）：
  - 在 `pageContent()` 最外层 `Stack` 底部 `EdgeFog` 之后增加 `if (this.undoNotice !== null)` 浮层容器：
    - 外层 `Row().width('100%').padding({ left: TAB_GUTTER, right: TAB_GUTTER }).position({ left: 0, bottom: tabBarHeight(TABBAR_HEIGHT, FS_META, this.textScale.fontScale) + this.safeArea.bottom + SPACE_S })`（使用 `hitTestBehavior(HitTestMode.Transparent)`，让两侧留白不拦截列表点击）。
    - 内层胶囊 `.id('today-undo-bar')`：润玉浮底 + `ink_border_soft` 1vp 细边 + `shadow` + `transition(appearEffect())`。
    - 注意规避静态守卫雷区：
      1. 所有 `.margin()` 与 `Row/Column({ space })` 只用 `SPACE_XS/S/M/L` 或 `0`（不写硬编码正整数，守护：`tests/design-colors.test.mjs`）；
      2. `Button('撤销')` 必带 `.labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_NOTE })`，不写死 `.height(BUTTON_HEIGHT)`（守护：`tests/large-font-rules.test.mjs`）；
      3. 不使用原生 `Divider()`，用 `Row().width(1).height(14).backgroundColor($r('app.color.rule'))`；
      4. 不使用 `.backgroundColor($r('app.color.ink'))`（守护：`tests/design-colors.test.mjs`）。
- 可在 `tests/design-colors.test.mjs` 中为今日页撤销条补两条轻量静态断言（确认存在 `today-undo-bar`、`today-undo-button` 与 `appearEffect()`，且不使用 `Divider`）。

---

## 批次 C：验证与最小充分回归

### C1 电脑端测试与编译（按 `scripts/affected.mjs` 判定执行）
1. 核对新增/改动路径均已在 `scripts/impact-map.mjs` 覆盖（本计划未新增源码文件，全为现有文件修改；若后续拆分新文件须先登记）。
2. 运行判定脚本：`node scripts/affected.mjs`（预期命中并自动运行 `daily-record-service`、`presentation-today`、`presentation-widget`、`design-colors`、`large-font-rules`、`motion`、`layering`、`font-coverage`、`docs-maintenance` 等测试，以及纯层 TypeScript 严格检查与主包/测试包 hvigor 编译）。
3. 若 `tests/font-coverage.test.mjs` 报错提示缺少字符，运行 `python 品牌/subset_font.py` 后复测（“撤”“销”均在 GB2312 内，预期直接通过）。

### C2 设备端测试（按 [质量与验收·最小充分回归](../../quality.md#最小充分回归) 逐条选定并先报备）
- **注意**：本改动触及 `AppServices.ets` 与 `EntryAbility.ets`（在 `scripts/impact-map.mjs` 中属 `full` 底座类别）。按 [质量与验收](../../quality.md#最小充分回归) 规则，实施 AI 运行设备测试前须先向用户报备风险与选定清单；若用户批准精准范围，推荐以下最小充分设备回归集（若用户要求底座全量则按规程执行）：
  1. **在 `entry/src/ohosTest/ets/test/TodayUi.test.ets` 新增 1 条用例** `quickTargetRecordCanBeUndoneFromTheFloatingBar`：
     - 造一项带目标的数量日课 → 点「记 500 声」→ 断言出现 `500 声`、`· 已达标` 与 `today-undo-bar` / `today-undo-button` → 点 `today-undo-button` → 断言撤销条消失、行恢复为 `记 500 声`；再点一次「记 500 声」后立即点开该行面板，断言撤销条立即收起。
  2. **选定自动化设备用例**：
     - `TodayUi#quantityTaskIsCreatedRecordedChangedAndCleared`（确认既有数量一键记录、改数、清空链路不受撤销条遮挡或破坏）
     - `TodayUi#fixedChapterTaskDefaultsToItsChapterAndRecordsTheGoal`（确认固定品一键记录正常）
     - `TodayUi#quickTargetRecordCanBeUndoneFromTheFloatingBar`（覆盖新增的今日页撤销主路径与打断收起）
     - `TodayUi#cardTapOpensTheTaskPanelAndHeaderTapReturnsToToday`（确认 `EntryAbility` 卡片路由与启动路径未回归）
     - `ServicesOnArkData` 中经过 `DailyRecordService` 的读写删用例（确认返回 `RowVersion` 后在真机 ArkData 上无异常）
     - `ShotsUi#today`（核对默认与 2 倍大字号下今日页整体无回归）
- **人工真机核对项（自动化无法触达桌面进程，须单独列出并由用户/真机亲手核对）**：
  1. 桌面 2×2 小卡点一下「记 N」：是否立即落库 + 轻震动、4 秒内清晰展示 `大悲咒 / 已记 21 遍 / 撤销`、4 秒后平滑翻至下一项；期间点「撤销」是否立即恢复未记录态；
  2. 桌面 2×4 中卡点一下第一行「记 N」：是否不挤压左侧经名、4 秒内可直接连点第二行（第一行立即落定、第二行进入撤销态）；
  3. 桌面小卡/中卡在浅色与深色模式下的视觉观感，以及今日页底部悬浮撤销条在浅色、深色、超长经名、2 倍大字号下的排版与淡出节奏。

---

## 批次 D：文档与设计稿同步（缺一不算完成）

按 `AGENTS.md` 硬约束表同步更新以下文档：
1. `docs/product.md`：
   - 「今日页」：补充一键按目标记录后底部浮现轻胶囊撤销条（4 秒淡出、点撤销恢复未记录、连续记录原地刷新、切页或打开面板即收起）；
   - 「桌面卡片」：将小卡与中卡的“点两下确认（3 秒）”改为“一点即记 + 4 秒原地撤销”；
   - 「后续版本」与「待决定事项」：删除/关闭“一键按目标记录后的撤销”待定项。
2. `docs/technical-design.md`：
   - 「分层与规范入口」：更新数量/子任务写入返回 `RowVersion | null`、今日页与桌面卡片共享一键记录与 `RowVersion` 撤销守卫；更新“桌面卡片”一行说明（移除 `message` 确认，改为 `call` 直记与 `call` 撤销）；
   - 「重要决策」ADR-032：补充 2026-11-28 修订（取消卡片两下确认，改一点即记 + 4 秒原地撤销，`TodayFormAbility` 回归纯只读刷新）；
   - 「模块地图」：更新 `WidgetView.ts`、`TodayView.ts` 相关导出符号说明。
3. `docs/quality.md`：
   - 更新 `AC-63`（桌面卡片一点即记与撤销验收步骤与期望），新增 `AC-65`（今日页一键按目标记录底部悬浮撤销条与并发保护）。
4. `docs/work.md`：
   - 更新第 11 项桌面卡片现状与待人工核对项。
5. `docs/design/widget.html`：
   - 将设计稿里的“再点一下确认”状态更新为小卡与中卡的“已记 + 撤销”状态，保持设计稿与实现一致。
