# 计划 C6：握姿与收尾 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 设置里的“智感握姿”开关与左手摆放；系统字号放大到约 2 倍时各页不遮挡、不截断；读屏逐页核对与补齐；从成品整理设计规范。

**Architecture:** 握姿的判定规则（左手或右手稳定约 1 秒才换边、双手与未握持保持原位、冻结期间不换边）是纯规则，放 `presentation/GripSide.ts` 并在电脑上测试；`infrastructure/GripSideAdapter.ets` 是唯一订阅 `motion.on('holdingHandChanged')` 的地方，把系统事件和时间喂给规则，对外只给出一个可观察的“当前摆放侧”。是否跟随由 `SettingsService.oneHandMode` 决定（已有）。页面只读摆放侧决定按钮在左还是右，不各自判断。字号跟随系统，上限 2 倍（`AppScope` 的 `configuration`）；放大时的换行判断（数字与按钮上下排列）由页面按 `fontSizeScale` 阈值切换，阈值只定义一处。

**Tech Stack:** HarmonyOS SDK 26（`@kit.MultimodalAwarenessKit` 的 `motion`，权限 `ohos.permission.DETECT_GESTURE` 为 `system_grant`、安装即授予，已在 SDK `PermissionDefinitions.json` 核实；`ApplicationContext.setFontSizeScale` 自 API 13）、ArkUI 状态管理 V2、`@ohos/hypium` 与 `@kit.TestKit`。

**真机核实（2026-11-08，MIA-AL00）：** 临时探针订阅 `holdingHandChanged` 成功、无授权弹窗，20 秒内收到 `BOTH_HANDS_HELD`(3) 与 `NOT_HELD`(0)；本机支持该能力。探针已删除。

**范围：** 产品规划的[单手操作](../../product.md#单手操作)、[状态与无障碍](../../product.md#状态与无障碍)、[设置](../../product.md#设置)中的智感握姿一行；工作清单 C6 的“整理设计规范”。不包含：备份与恢复（B4）。

**取舍（2026-11-08 用户确认的标“已确认”）：**
- **关怀模式**（已确认）：SDK 中查不到判断关怀模式的接口，去掉“关怀模式时不显示开关”这一条；只在机型不支持（订阅返回 801）时不显示开关。
- **权限**：`DETECT_GESTURE` 是系统授权，安装即有，不弹窗；“打开时才申请权限”改为“打开时才订阅握姿事件”。关闭时不订阅；应用退到后台时取消订阅，回到前台且开关为开时重新订阅。
- **读屏验收**（已确认）：做完后给用户一份核对清单，由用户打开屏幕朗读听一遍；电脑端测试守护各处读屏整句。读屏的真机结论等用户听过才算通过，不阻塞提交。
- **大字号验证**（已确认）：设备测试里用应用自己的 `setFontSizeScale(2)` 放大，截图核对，测完恢复 1；不改手机系统字号。
- **字号上限**（已确认）：应用字号跟随系统，上限 2 倍（`fontSizeMaxScale: "2"`），与产品规划的“约 2 倍”一致；系统调到更大（3.2 倍）时本应用停在 2 倍。以后若 2 倍不够用，再单独排一批做超大字号布局并放开上限。
- **跟着握持手换边的控件**（沿用产品规划）：
  - 今日页台账行的主按钮在握持手一侧（右手在右、左手在左），行内其他内容镜像排列；
  - 影响预览的“返回修改”在拇指侧、“确认调整记录”在远侧（记录面板与编辑页两处）；
  - 编辑日课页底部“归档 / 取消归档”在远离拇指一侧、“删除”在拇指侧。
  其余（页头的“＋”与齿轮、历史页箭头、通栏按钮）不随握姿变化。
- **换边节奏**：左手或右手连续稳定约 1 秒才换；双手、未握持、无法识别时保持原侧；页面在滚动、输入框有焦点或记录面板打开时冻结，解冻后若握持侧已稳定再换。换边用约 200 ms 的平移动画，系统开启“减弱动态效果”时直接换（沿用 `infrastructure/Feedback` 的 `motionReduced()`，标签切换也用它）。
- 默认右手；开关关闭、机型不支持、订阅失败时一律右手。

**执行约定：**（同 C5b）代码由 Codex 编写，主会话审查、编译、在真机测试库上核对；页面代码以编译通过为准；滚动容器 `scrollBar(BarState.Off)` 并按 id 查找；图标路径只用绝对命令；新增楷体文字须在字体子集里；设备测试不用 `withinComponent`、不对不存在的项做无界 `scrollSearch`、进入新页后先等转场结束再点顶部控件；不加按 `.ets` 文本匹配实现细节的测试；完整检查 `scripts/check.ps1`；设备测试只跑受影响的套件；修完直接跑，通过就提交。

---

## 文件结构

| 文件 | 职责 |
|---|---|
| `entry/src/main/ets/presentation/GripSide.ts`（新） | 握姿判定规则：输入握持状态、时刻与冻结状态，输出摆放侧；稳定时长常量只定义在这里 |
| `entry/src/main/ets/presentation/TextScale.ts`（新） | 大字号阈值：`stackedAt(fontScale)`，台账行与面板据此改上下排列 |
| `entry/src/main/ets/infrastructure/TextScaleSignal.ets`（新） | 当前字号倍率的可观察信号，随系统配置变化更新 |
| `entry/src/main/ets/infrastructure/GripSideAdapter.ets`（新） | 订阅与取消订阅、801 判定“不支持”、冻结计数、对外的可观察摆放侧 |
| `entry/src/main/ets/entryability/EntryAbility.ets`（改） | 前台／后台时让适配器按设置订阅或取消 |
| `entry/src/main/module.json5`（改） | 声明 `ohos.permission.DETECT_GESTURE` |
| `AppScope/app.json5`、`AppScope/resources/base/profile/configuration.json`（新） | `fontSizeScale: followSystem`、`fontSizeMaxScale: "2"` |
| `entry/src/main/ets/pages/settings/SettingsPage.ets`（改） | “记录”组加“智感握姿”开关（不支持时不显示） |
| `entry/src/main/ets/pages/today/TaskRow.ets`、`TodayPage.ets`、`SequenceSheet.ets`、`task/TaskEditPage.ets`、`record/ImpactPreview.ets` 所在的按钮行（改） | 按摆放侧排列；滚动、输入、面板打开时冻结 |
| `tests/presentation-grip-side.test.mjs`、`tests/presentation-text-scale.test.mjs`（新） | 规则测试 |
| `entry/src/ohosTest/ets/test/AccessUi.test.ets`（新）、`TestAbility.ets`、`scripts/device-test.ps1` | 大字号截图与关键控件可见；握姿开关显示 |
| `docs/design/README.md`（新）、`AGENTS.md` | 设计规范；登记位置 |

---

### Task 1: 握姿判定规则

**Files:** Create `entry/src/main/ets/presentation/GripSide.ts`；Test `tests/presentation-grip-side.test.mjs`

- [ ] **Step 1: 写失败的测试**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { GripSideRule, GRIP_STABLE_MS } from '../entry/src/main/ets/presentation/GripSide.ts';

// 状态码与 SDK 的 HoldingHandStatus 一致：0 未握持、1 左手、2 右手、3 双手、16 无法识别
const LEFT = 1, RIGHT = 2, BOTH = 3, NONE = 0, UNKNOWN = 16;

test('starts on the right and changes only after the new hand is stable', () => {
  const rule = new GripSideRule();
  assert.equal(rule.side, 'RIGHT');
  rule.observe(LEFT, 0);
  assert.equal(rule.tick(GRIP_STABLE_MS - 1), 'RIGHT');
  assert.equal(rule.tick(GRIP_STABLE_MS), 'LEFT');
});

test('a brief switch that comes back does not move the buttons', () => {
  const rule = new GripSideRule();
  rule.observe(LEFT, 0);
  rule.observe(RIGHT, 400);
  assert.equal(rule.tick(5000), 'RIGHT');
});

test('both hands, not held and unknown keep the current side', () => {
  const rule = new GripSideRule();
  rule.observe(LEFT, 0); rule.tick(GRIP_STABLE_MS);
  for (const status of [BOTH, NONE, UNKNOWN]) {
    rule.observe(status, 2000);
    assert.equal(rule.tick(9000), 'LEFT');
  }
});

test('while frozen the side stays; after unfreezing a stable hand applies', () => {
  const rule = new GripSideRule();
  rule.freeze(true);
  rule.observe(LEFT, 0);
  assert.equal(rule.tick(5000), 'RIGHT');
  rule.freeze(false);
  assert.equal(rule.tick(5001), 'LEFT');
});

test('reset returns to the right-hand layout but keeps a freeze held by the page', () => {
  const rule = new GripSideRule();
  rule.observe(LEFT, 0); rule.tick(GRIP_STABLE_MS);
  rule.freeze(true);
  rule.reset();
  assert.equal(rule.side, 'RIGHT');
  rule.observe(LEFT, 0);
  assert.equal(rule.tick(5000), 'RIGHT');
});

test('dueAt tells when a pending hand becomes stable, so a timer can apply it without a new event', () => {
  const rule = new GripSideRule();
  assert.equal(rule.dueAt(), null);
  rule.observe(LEFT, 300);
  assert.equal(rule.dueAt(), 300 + GRIP_STABLE_MS);
  rule.observe(RIGHT, 500);
  assert.equal(rule.dueAt(), null);
});
```

- [ ] **Step 2: 运行确认失败**：`pwsh -File scripts/check.ps1 -Quick`，FAIL（模块不存在）。
- [ ] **Step 3: 实现**

```ts
/** 握持手到按钮摆放侧的判定（产品规划“单手操作”）：只认稳定的单手，其余保持原侧；冻结期间不换。 */
export type GripSide = 'LEFT' | 'RIGHT';
export const GRIP_STABLE_MS: number = 1000;
const LEFT_HELD: number = 1;
const RIGHT_HELD: number = 2;

export class GripSideRule {
  side: GripSide = 'RIGHT';
  private candidate: GripSide | null = null;
  private since: number = 0;
  private frozen: boolean = false;

  observe(status: number, nowMs: number): void {
    const hand: GripSide | null = status === LEFT_HELD ? 'LEFT' : (status === RIGHT_HELD ? 'RIGHT' : null);
    if (hand === null) { this.candidate = null; return; }
    if (hand !== this.candidate) { this.candidate = hand; this.since = nowMs; }
  }

  freeze(on: boolean): void { this.frozen = on; }

  tick(nowMs: number): GripSide {
    if (!this.frozen && this.candidate !== null && this.candidate !== this.side && nowMs - this.since >= GRIP_STABLE_MS) {
      this.side = this.candidate;
    }
    return this.side;
  }

  /** 待换的手何时稳定；没有待换的手时为 null。适配器据此定时，不依赖下一次系统事件。 */
  dueAt(): number | null {
    return this.candidate === null || this.candidate === this.side ? null : this.since + GRIP_STABLE_MS;
  }

  /** 停止订阅时回到右手；冻结由页面持有，不在这里清除。 */
  reset(): void { this.side = 'RIGHT'; this.candidate = null; }
}
```

（“短暂换手又回来”的用例：400 ms 时回到右手，候选变为与当前相同的右手，不换。双手等状态清空候选，保持原侧。）

- [ ] **Step 4: 运行确认通过。**

---

### Task 2: 大字号阈值与配置

**Files:** Create `entry/src/main/ets/presentation/TextScale.ts`、`AppScope/resources/base/profile/configuration.json`；Modify `AppScope/app.json5`；Test `tests/presentation-text-scale.test.mjs`

- [ ] **Step 1: 测试**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { stackedAt, STACK_FONT_SCALE } from '../entry/src/main/ets/presentation/TextScale.ts';

test('rows stack numbers above buttons from the large-text threshold on', () => {
  assert.equal(stackedAt(1), false);
  assert.equal(stackedAt(1.45), false);
  assert.equal(stackedAt(STACK_FONT_SCALE), true);
  assert.equal(stackedAt(2), true);
  assert.ok(STACK_FONT_SCALE > 1.45 && STACK_FONT_SCALE <= 1.75);
});
```

- [ ] **Step 2: 实现**：`STACK_FONT_SCALE = 1.75`（系统可选档位里“约 2 倍”之前的一档；以 Task 6 的截图为准，若 1.45 已挤坏则下调并改测试）；`stackedAt(scale) = scale >= STACK_FONT_SCALE`。
- [ ] **Step 3: 配置**：`AppScope/app.json5` 的 `app` 加 `"configuration": "$profile:configuration"`；`configuration.json` 为 `{ "configuration": { "fontSizeScale": "followSystem", "fontSizeMaxScale": "2" } }`（取值以 SDK `toolchains/modulecheck/configuration.json` 的枚举为准）。
- [ ] **Step 4: 字号变化的通知**：新建 `entry/src/main/ets/infrastructure/TextScaleSignal.ets`：`@ObservedV2` 单例，`@Trace fontScale: number`，启动时取 `applicationContext.config.fontSizeScale ?? 1`；在 `EntryAbility.onCreate` 用 `applicationContext.on('environment', { onConfigurationUpdated(config) {...}, onMemoryLevel() {} })` 更新它（`fontSizeScale` 为可选字段，缺省时保持原值），返回的编号在 `onDestroy` 里 `off`。页面只读这个信号再调 `stackedAt`。
- [ ] **Step 5: 完整检查通过。**

---

### Task 3: 握姿适配器与开关

**Files:** Create `entry/src/main/ets/infrastructure/GripSideAdapter.ets`；Modify `entry/src/main/module.json5`、`entryability/EntryAbility.ets`、`pages/settings/SettingsPage.ets`

- [ ] `module.json5` 的 `requestPermissions` 加 `{ "name": "ohos.permission.DETECT_GESTURE" }`（系统授权，不需 `reason`/`usedScene`；若构建要求则补齐并说明“按握持手调整按钮位置”）。
- [ ] `GripSideAdapter`（单例，`@ObservedV2`，`@Trace side: GripSide`、`@Trace supported: boolean | null`）：
  - 适配器是订阅的唯一所有者，内部记 `subscribed`、`foreground`、`wanted`（设置为跟随握姿）与一个递增的 `generation`。
  - `sync()`：唯一的启停入口。由前后台切换和设置页保存后调用；先 `generation++` 记下编号，异步读设置后若编号已变或已不在前台则什么也不做；否则 `foreground && wanted` 时 `start()`，否则 `stop()`。补一条测试意图：读取设置尚未完成就退到后台，读完后不得重新订阅（这一条在设备上手动核对，规则部分由 `generation` 写法保证）。
  - `start()`（幂等，已订阅直接返回）：`motion.on('holdingHandChanged', this.callback)`；抛 801 时 `supported = false`、保持右手；其他错误记日志、保持右手；成功 `supported = true`、`subscribed = true`。回调里 `rule.observe(status, Date.now())` 后调 `schedule()`。
  - `schedule()`：清掉旧定时器；`rule.dueAt()` 非空时按剩余时长 `setTimeout` 到点 `tick`，结果变化时写回 `side`。解冻时也调 `schedule()`，保证“稳定期内没有新事件”或“解冻时还没稳定满 1 秒”都能在到点后换边。
  - `stop()`：只 `motion.off('holdingHandChanged', this.callback)`（**必须传回调**，不传会移除该事件的所有回调），`subscribed = false`，`rule.reset()`，`side = 'RIGHT'`，清定时器。不清冻结。
  - 冻结：`hold(): number` 返回一个令牌、`release(token)` 释放；冻结状态 = 仍有未释放的令牌，变化时 `rule.freeze(...)` 并 `schedule()`。页面在开始滚动、面板打开、输入获得焦点时取令牌，在对应的结束事件以及组件 `aboutToDisappear` 里释放；前后台切换不清令牌。
  - `probe()`：设置页决定是否显示开关。`supported` 已知时直接返回；未知且未订阅时用一个**独立的探测回调**订阅、立即只取消这个回调，判出支持与否；已订阅时不探测。
- [ ] `EntryAbility`：`onForeground` 置 `foreground = true` 后 `sync()`；`onBackground` 置 `foreground = false` 后 `sync()`。读设置失败记日志、不订阅。
- [ ] 设置页“记录”组在日界时间之后加一行 `settings-grip`：“智感握姿”，小字“按握持的手换边；关闭时按右手摆放”，`Toggle` 绑定 `oneHandMode === 'FOLLOW_GRIP'`；`probe()` 判定不支持时整行不显示。打开或关闭：`setOneHandMode(...)` 成功后调用适配器的 `sync()`（不直接 `start`/`stop`）；失败用 `errorMessage(error, 'SETTINGS')`，开关回到原状态（与外观开关同样的重建写法）。
- [ ] 完整检查通过。

---

### Task 4: 按摆放侧排列

**Files:** Modify `pages/today/TaskRow.ets`、`pages/today/TodayPage.ets`、`pages/today/SequenceSheet.ets`、`pages/today/RecordSheet.ets`（如有输入）、`pages/task/TaskEditPage.ets`

- [ ] 今日页台账行：现在是 `Stack` 把主按钮叠在 `Alignment.BottomEnd`，说明行按按钮宽度在右侧留白（`TaskRow.ets` 约第 71 行）。左手时同时改三处：`Stack` 对齐改为 `BottomStart`、说明行的留白改到左侧、名称与状态一行保持原有左右关系（名称在前）。不靠交换节点顺序，读屏分组与整句不变。
- [ ] 影响预览（`SequenceSheet` 与 `TaskEditPage` 中“确认调整记录 / 返回修改”那一行）：右手时“返回修改”在右，左手时在左。
- [ ] 编辑日课页底部：右手时“归档 / 取消归档”在左、“删除”在右；左手反过来。
- [ ] 换边动画：`animateTo({ duration: 200 })` 包住摆放侧的变化；`motionReduced()` 为真时时长为 0。
- [ ] 冻结：今日页列表 `onScrollStart` 取令牌、`onScrollStop` 释放；记录面板打开时取令牌、关闭或组件 `aboutToDisappear` 时释放；面板与表单里的输入框 `onFocus` 取、`onBlur` 与 `aboutToDisappear` 释放。每个令牌只释放一次。
- [ ] 完整检查通过。

---

### Task 5: 大字号排版

**Files:** Modify `pages/today/TaskRow.ets`、记录面板（`RecordSheet.ets`、`SequenceSheet.ets`、`FreeSheet.ets`）及 Task 6 截图发现被遮挡或截断的页面

- [ ] 读 Task 2 的 `TextScaleSignal.fontScale`（可观察，配置变化会刷新），`stackedAt(fontScale)` 为真时：台账行的数值与主按钮上下排列；面板里的数字与 ± 按钮上下排列；记数圈尺寸不变、放不下换行（`Flex({ wrap: FlexWrap.Wrap })`）。
- [ ] 可点区域保持不小于 `MIN_TOUCH`。
- [ ] 完整检查通过。

---

### Task 6: 设备用例与截图

**Files:** Create `entry/src/ohosTest/ets/test/AccessUi.test.ets`；Modify `TestAbility.ets`、`scripts/device-test.ps1`（`$Expected` 加新用例数）

前置同 `SettingsUi`（`beforeAll` 建测试库，每条先 `requireTestDatabase()`，`afterEach` 恢复字号 1、握姿开关关闭并 `backToToday`）。

- [ ] `largeTextKeepsActionsReachable`：先在 1 倍下建数据，再在页面已显示时 `setFontSizeScale(2)`，等重排后重新取句柄（验证动态重排）。数据与状态矩阵（都有界）：
  - 一项带目标与两个子任务的数量日课：今日行、数量面板（`record-save`）、子任务面板；
  - 一项顺序通读，昨天与今天各有记录：在历史页改昨天，进入影响预览（`impact-confirm`、`impact-back`），并看今日的顺序面板（`sequence-save`）；
  - 自由选品面板（`free-save`）；
  - 编辑日课页（`task-save`、`task-edit-archive`）与设置页（`settings-dark`、`settings-grip`）。
  每个状态 `expect(await driver.screenCap('/data/storage/el2/base/cache/size-<状态>.png')).assertTrue()`；关键按钮用有界等待找到后取 `getBounds()`，断言完全落在屏幕内（`Component` 没有 `isVisible()`，不要用）。屏幕外的控件只在已知的滚动容器里按 id 有限次滚动查找，不用 `formField` 去找可能不存在的控件。截图由主会话拉回逐张核对文字是否截断（边界检查代替不了这一步；顺序面板的结果区是固定高度，尤其要看）。
- [ ] `gripSwitchShowsWhenSupported`：本机支持，设置页能找到 `settings-grip`；打开后再进设置仍为开；关闭恢复。
- [ ] 第一次跑完先只看截图：列出被遮挡、截断、重叠之处，回到 Task 5 修，再跑。
- [ ] 握姿换边无法在测试里模拟握持，改为手动核对（Task 8）。

---

### Task 7: 读屏补齐与核对清单

- [ ] 逐页检查可聚焦控件都有读屏文字：今日卡片（整句进度，已有）、记录面板（标题、数值、± 按钮、主按钮）、历史日期格（已有）、统计页莲花与各节（核对 `StatsSections` 已给出的整句是否都挂到控件上）、设置页开关（`accessibilityText` 与开关状态）。缺的在 `presentation/` 补整句并加电脑端测试，页面只绑定。
- [ ] 写给用户的读屏核对清单（放在交付汇报里，不入库）：今日卡片读成一句完整进度；记录面板读出“某月某日 · 当天累计”与数值；历史日期格读出日期与是否有记录；统计页莲花读出已填瓣数；设置页两个外观开关与智感握姿读出名称与开关状态。

---

### Task 8: 文档、设计规范与交付

- [ ] `docs/product.md`：单手操作一节去掉关怀模式条件、“申请权限”改为“订阅握姿事件”；设置一节的智感握姿去掉“（C6 加入）”；状态与无障碍补“应用字号跟随系统，上限 2 倍”。
- [ ] `docs/technical-design.md`：单手操作与握姿一节对齐（规则在 `presentation/GripSide`，适配器在 `infrastructure/GripSideAdapter` 是订阅唯一所有者，`sync()` 为唯一启停入口，系统授权、前后台订阅、冻结令牌）；平台待核验第 6 项改为已核实：本机支持，该事件只需 `DETECT_GESTURE`（系统授权），删去 `ACTIVITY_MOTION 或` 的写法与关怀模式；规范入口表“握持侧适配”改为已实现；ADR-021 中“开启跟随时申请权限”改为“开启时才订阅握姿事件（权限为系统授权）”，并注明 2026-11-08 修订（用户决定去掉关怀模式条件）。
- [ ] `docs/quality.md`：AC-39 改为“不支持的机型不显示开关；关闭时按右手”，守护 `AccessUi`；AC-40 手动核对；AC-41 守护 `AccessUi` 截图与 `presentation-text-scale`；AC-42 用户读屏核对（待用户）。
- [ ] `docs/design/README.md`（新）：从成品整理设计规范——色值（引用 `resources/base|dark/element/color.json` 的名称与用途，不抄数值）、字号与字体（`pages/Theme.ets` 的常量名与用途）、间距与触控尺寸、组件（台账行、记录面板、确认行、开关行、齿轮与页头）、深浅色与大字号下的视觉表现；握姿的换边规则、稳定时长与冻结条件只链接[单手操作](../../product.md#单手操作)，不在设计规范里再写一份；`AGENTS.md` 文档分工表“界面外观”一行写明设计规范在 `docs/design/README.md`。
- [ ] `docs/work.md`：C6 完成；“读屏文字的设备验证”改为等用户按清单核对。
- [ ] 手动核对（测试库）：打开智感握姿，左右手各握持数秒看按钮换边、放在桌上与滚动时不跳；核对后关闭开关并退出测试库。
- [ ] 完整检查；设备：`AccessUi` 全过，`TodayUi`、`HistoryUi`、`EditUi`、`SettingsUi` 各一次（台账行、影响预览、编辑页底部、设置页都改了）；通过即提交：`git commit -m "新增智感握姿与左手摆放、大字号排版、读屏补齐；整理设计规范"`。

---

## 执行偏差

- 影响预览在编辑页原是上下两个通栏按钮，改为与记录面板一致的左右并排，再按握持侧排列。
- 大字号下三种记录面板改用系统“大”尺寸的固定高度，正文放进可滚动区域并填满面板；先前按页面高度估算滚动区高度的做法在真机上估大，内容被面板截断而不能滚动，已撤回。顺序面板的固定高度只在正常字号保留。
- 大字号下面板的主要按钮文字最多折两行、按钮随之变高（自由选品的“保存这天的自由选品”原被截断）；今日、历史、统计三页标题单行、放不下时缩小字号。
- 删除了 `tests/sequence-sheet.test.mjs` 中按源码文本核对顺序面板固定高度的用例（与“不按 .ets 文本匹配实现细节”的约定相悖，且大字号下这些高度不再固定）。
- 换边动画沿用 `motionReduced()`（计划初稿误写为不另判断）。
- 读屏逐页核对后无需改代码：只有图标的按钮都有读屏文字，记数圈、莲花与目标圈各读一整句。
