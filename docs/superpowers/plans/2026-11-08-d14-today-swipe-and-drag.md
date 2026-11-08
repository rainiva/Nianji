# 今日页：长按拖动排序、左滑出操作 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 今日页日课行改为：长按拿起直接拖动排序；向左滑出“编辑 / 归档”两个按钮；点一下照旧打开记录面板。去掉长按弹出的菜单。

**Architecture:** 台账从 `Scroll + Column + ForEach` 改为系统 `List + ListItem`（`ForEach.onMove` 拖动、`ListItem.swipeAction` 左滑），行内容仍是 `TaskRow`。排序写入只走规范用例 `TaskService.reorderTasks`；今日页只看得到当天生效的日课，所以新增纯函数 `todayReorder()`（`presentation/TaskManage.ts`）：把全部日课的现有顺序里“今天可见的那几项”按新顺序重排，今天看不见的（未开始、已归档）留在原有相对位置，有测试。拖起的样子与日课管理页一致（米色圆角卡片，见 `TaskManagePage.ets`），抽成两页共用的一处。读屏用户做不了滑动与拖动，保留“更多操作”自定义动作，改为三项：编辑、归档、调整顺序（进日课管理页）。

**Tech Stack:** ArkUI `List`/`ListItem.swipeAction`/`ForEach.onMove`（含 `ItemDragEventHandler`）、`node:test`、`@ohos/hypium`。

---

**用户已确认：** 2026-11-08 提出“首页卡片直接拖动排序，交互改为微信式左滑出操作菜单”；讨论后的方案：长按拖、左滑两个按钮“编辑 / 归档”（不放删除：有记录的只能归档，删除只在编辑页且从未记录过时才有）；归档仍先弹确认，写明从哪天起不再出现；拿起时轻震；读屏保留“更多操作”；日课管理页保留（取消归档的唯一入口、读屏的排序入口）。此前按“未确认”没有放进第一批，用户指出后补做。

**要保住的现有行为（逐项回归）：** 主按钮在握持手一侧并在大字号时上下排列（`TaskRow`）；记完那一行原地收紧的过渡（D1，`TodayPage.reload` 里的 `animateTo`）；整行按下反馈（D10，`pressFeedback`）；滚动时冻结握持侧（现在挂在 `Scroll` 的 `onScrollStart/Stop` 上，改挂到 `List`）；页头与概览固定、只有台账滚动；台账下方“今天的自由选品”小结与空状态。

**执行约定：** 同 D1。手势与拖动外观只能真机看；装机须用户授权。

---

### Task 1: 今日排序的纯函数

**Files:** `entry/src/main/ets/presentation/TaskManage.ts`；Test `tests/presentation-task-manage.test.mjs`。

- [ ] **Step 1（先失败）**：新增测试：全部日课按现有顺序 `[a, f(未开始), b, x(已归档), c]`，今天可见 `[a, b, c]`，在今日页把 `c` 拖到最前得到 `[c, a, b]`，`todayReorder(tasks, ['c','a','b'], today)` 返回 `['c', 'f', 'a', 'x', 'b']`——今天可见的三个槽位依次填入新顺序，看不见的保持原位；再测“新顺序与今天可见集合不一致时抛错”。
- [ ] **Step 2**：运行 → FAIL。
- [ ] **Step 3**：实现 `export function todayReorder(tasks: TaskRecord[], todayOrder: string[], today: LocalDate): string[]`：按 `sortedTasks(tasks)` 得全部 id；可见集合即 `todayOrder` 中的 id（须与全部 id 中今天生效者一致，否则 `throw new Error('Today order does not match today tasks')`）；遍历全部 id，遇到可见 id 就依次取 `todayOrder` 的下一个，其余原样保留。
- [ ] **Step 4**：运行 → PASS；提交 `git commit -m "今日页排序的纯函数：只重排今天可见的日课，其余保持原位"`。

### Task 2: 拖起卡片样式共用

- [ ] 把 `TaskManagePage.ets` 里拖起时 `ListItem` 的样式（圆角 `RADIUS_FIELD`、`clip`、左右内缩 12，及配套的 `draggingId` 判断）抽成 `pages/form/FormParts.ets` 里的一个 `AttributeModifier`（如 `LIFTED_CARD` / `RESTING_ITEM` 两个实例），日课管理页改为引用。外观按用户 2026-11-08 比稿选“乙”调整：拿起的卡片底色由 `paper` 改为亮一档的 `surface`，并加阴影（`shadow` 色，参照 `FormParts.ets` 已有的 `.shadow({ radius: 6, color: $r('app.color.shadow'), offsetY: 1 })`，可略加大）；核对 `clip` 不把阴影切掉（切掉就把阴影挂到不裁剪的外层）。两页共用，日课管理页的拖起外观随之一起变。`scripts/check.ps1` 后提交 `git commit -m "拖起卡片样式抽为共用：亮一档底色加阴影"`。

### Task 3: 今日台账改为 List

**Files:** `entry/src/main/ets/pages/today/TodayPage.ets`、`TaskRow.ets`。

- [ ] **Step 1**：`pageContent()` 里台账部分改为 `List`：日课行每项一个 `ListItem`（内容 `TaskRow`，参数不变），台账下方的自由选品小结与空状态、读取失败作为后续 `ListItem`（或 `List` 的 footer），保持现在的顺序、留白与上边线；`List` 带原 `Scroll` 的 `onScrollStart/onScrollStop`（握持冻结）、`scrollBar(Off)`、`clipContent(ContentClipMode.BOUNDARY)`（拖起放大不被切，见日课管理页的修复）。页头与概览仍在 `List` 外，固定不动。
- [ ] **Step 2（拖动）**：日课行的 `ForEach` 加 `.onMove((from, to) => this.reorder(from, to), dragEvents)`：`dragEvents` 在 `onLongPress` 时记下被拖行 id 并 `saveVibration()`（轻震，已有），`onDrop` 清除；被拖行用 Task 2 的拿起样式。`reorder()`：先按新顺序重排 `this.rows`（只移动原有行对象，保证落位动画），再读全部日课 `services.tasks.listTasks()` 与 `services.settings.today()`，`services.tasks.reorderTasks(todayReorder(tasks, newOrder, today))`；失败时提示并 `reload()` 还原。`busy` 时不允许拖（`onMove(undefined, …)`）。
- [ ] **Step 3（左滑）**：日课行 `ListItem.swipeAction({ end: { builder: () => this.rowActions(task) } })`：两个等高按钮“编辑”（`muted`/中性底、正文色字）与“归档”（墨绿底 `on_ink` 字），各宽约 72，高等于行高；id `today-swipe-edit-{index}`、`today-swipe-archive-{index}`；点“编辑”调原 `editTask(taskId)`，点“归档”调原 `requestArchive(taskId)`（系统确认框不变）；点任一按钮或点别处自动收回。归档后行消失由原 `reload()` 负责。
- [ ] **Step 4（去掉长按菜单）**：`TaskRow.ets` 删去 `bindContextMenu` 长按菜单与 `beginMenu/endMenu/closeMenu`、`menuOpen` 状态；`accessibilityCustomActions` 的“更多操作”保留，弹出的菜单（`bindMenu(this.accessibleMenu, …)`）改为三项：编辑、归档、调整顺序（`onOrder` 进日课管理页），菜单项 id 沿用 `today-menu-edit`、`today-menu-archive`、`today-menu-order`。`TodayPage` 里给 `TaskRow` 的 `onLongPress` 删除（不再需要关“＋”菜单）。
- [ ] **Step 5**：`scripts/check.ps1`（看清两次 BUILD SUCCESSFUL）；若 `tests/page-builders.test.mjs` 报 Builder 清单不一致，同步清单。提交 `git commit -m "今日页台账改为列表：长按拖动排序，左滑出编辑与归档，去掉长按菜单"`。

### Task 4: 设备测试

- [ ] `EditUi.test.ets` 中经由长按菜单的用例（`archive()` 的 `longPress` → `today-menu-archive`、`edit()` 等）改为左滑：对行做向左的 `swipe`（在行内从右侧约 80% 处滑到 20% 处），再点 `today-swipe-archive-{行号}` / `today-swipe-edit-{行号}`；`AccessUi.test.ets` 里 `longClick` 打开菜单的用例改为左滑或改走读屏“更多操作”的同一菜单（按现有可测方式选）。新增一例：在今日页长按第一行拖到第二行之后，回到日课管理页核对顺序一致（拖动在设备测试里用 `driver.drag` 从行中部拖过一行的高度）。设备测试只跑 `TodayUi`、`EditUi`、`AccessUi`。

### Task 5: 文档

- [ ] `docs/product.md` 今日页一节：长按出菜单那句改为“长按拿起后拖动排序，放下即保存；向左滑出‘编辑 / 归档’；读屏的‘更多操作’提供编辑、归档、调整顺序”；“设置 → 日课管理”一节的“排序只在这一页，今日页长按‘调整顺序’也进入这一页”改为“今日页可直接拖动排序；这一页另有已归档分组、取消归档与读屏的排序入口”。`docs/design/README.md` 台账行与确认行说明同步；设计稿 `today-longpress.html`、`today-menu.html` 改为左滑与拖起的样子（或改名）。`docs/work.md` 删除“今日页是否改为长按拖动＋左滑”的待定与依赖它的两项（长按菜单高亮、行增减过渡改记为本计划后的真机核对项）。
- [ ] `node --test tests/docs-maintenance.test.mjs`；提交。

### Task 6: 真机

- [ ] （先请用户授权安装）截图核对：左滑露出两个按钮、拖起卡片、放下后顺序保存（切到日课管理页一致）、大字号与左手握持下主按钮仍正确；请用户亲手试左滑与系统返回手势是否打架（从行中部起手应不触发返回）。

## 自查

- 覆盖：排序写入（Task 1、3）、左滑（Task 3）、去掉长按菜单与保留读屏入口（Task 3）、设备测试与新用例（Task 4）、文档（Task 5）、真机（Task 6）。
- 单一入口：排序只经 `reorderTasks`；归档、编辑沿用页面原有入口。
- 回归清单见开头“要保住的现有行为”。
