# 交互与一致性小修 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 收掉工作清单“其余精修候选”与真机逐屏里不改行为的六项：整行按下反馈、确认行与失败条淡入、空状态留白、加载失败样式统一、日课管理页同名可分、每日目标带千分位。

**Architecture:** 每种样式只定义一处：按下反馈是一个 `AttributeModifier`（`pages/PressFeedback.ets`），出现过渡是一个返回 `TransitionEffect` 的函数（`pages/Motion.ets`，内部读 `infrastructure/Feedback` 的 `motionReduced()`），加载失败是一个组件（`pages/form/FormParts.ets` 的 `LoadFailure`）；各页面只引用。两处文字（日课管理页小字、目标提示）在 `presentation/` 现算，先写测试。

**Tech Stack:** ArkUI（`AttributeModifier`、`stateStyles`/`applyPressedAttribute`、`TransitionEffect`）、`node:test`、`@ohos/hypium`。

---

**用户已确认（2026-11-08）：** 这六项并为一份计划，排在 D1 之后。不含：日课行增减过渡、长按菜单高亮（等今日页“长按拖动＋左滑操作”是否改造再定）；一键记目标后的撤销（行为变化，待用户决定）；保存后可见反馈（这批装机时先核实）。

**执行约定：** 同 D1。视觉与动效只能真机看，装机须用户授权；不加按 `.ets` 文本匹配实现细节的测试。

---

### Task 1: 整行按下反馈

**Files:** Create `entry/src/main/ets/pages/PressFeedback.ets`；Modify 下列各行。

- [ ] **Step 1**：新建
```ts
/** 整行可点的按下反馈：按下时铺一层墨绿浅底，松开即回。所有“点整行”的地方共用这一处。 */
export class PressFeedback implements AttributeModifier<CommonAttribute> {
  applyNormalAttribute(instance: CommonAttribute): void {
    instance.backgroundColor(Color.Transparent);
  }
  applyPressedAttribute(instance: CommonAttribute): void {
    instance.backgroundColor($r('app.color.ink_soft'));
  }
}
export const pressFeedback: PressFeedback = new PressFeedback();
```
（若 `CommonAttribute` 泛型或 `$r` 在类里编译不过，按 SDK 要求改成具体属性类型或在构造时传入颜色，保持“只定义一处”。）
- [ ] **Step 2**：给这些“点整行”的元素加 `.attributeModifier(pressFeedback)`：`pages/today/TaskRow.ets` 行主体 Column；`pages/today/TodayPage.ets` 自由选品小结每行；`pages/history/HistoryRow.ets` 根 Column；`pages/history/HistoryPage.ets` 自由选品小结每行；设置页各 `SettingsLink` 行（定义所在文件）；`pages/task/TaskManagePage.ets` 的 `ManageTaskRow` 名称区；经典列表与选择页的行（`pages/scripture/ScripturePickPage.ets`）。已有非透明底的元素（如拖起的卡片）不加。
- [ ] **Step 3**：`scripts/check.ps1` 全部通过；提交 `git commit -m "整行可点处加按下反馈，样式只定义一处"`。

### Task 2: 确认行与失败条淡入

**Files:** Create `entry/src/main/ets/pages/Motion.ets`；Modify `pages/today/RecordSheet.ets`、`SequenceSheet.ets`、`FreeSheet.ets`。

- [ ] **Step 1**：新建
```ts
import { motionReduced } from '../infrastructure/Feedback';

/** 面板里条件出现的一行（确认、失败、切换提示）：约 150 毫秒淡入淡出；减弱动效时直接出现。 */
export function appearEffect(): TransitionEffect {
  return TransitionEffect.OPACITY.animation({ duration: motionReduced() ? 0 : 150, curve: Curve.EaseOut });
}
```
- [ ] **Step 2**：三处面板里由 `if (...)` 条件出现的确认行、失败条、切换提示的根 `Row` 加 `.transition(appearEffect())`。不改它们的内容、id 与启用条件。
- [ ] **Step 3**：`docs/product.md` 视觉方向一节的动效那句再加“面板里确认行与失败条的淡入”。
- [ ] **Step 4**：`scripts/check.ps1`；提交 `git commit -m "面板里确认行与失败条淡入出现"`。

### Task 3: 空状态留白

- [ ] `pages/today/TodayPage.ets` `emptyToday()` 的 `.padding({ left: 28, right: 28, top: 72 })` 改为 `left: GUTTER, right: GUTTER`（`top` 不变）。随 Task 4 一起提交。

### Task 4: 加载失败样式统一

**Files:** Modify `pages/form/FormParts.ets` 与所有页面级“读取失败 + 重试”。

- [ ] **Step 1**：`FormParts.ets` 新增 `@ComponentV2 export struct LoadFailure`：`@Param message: string`、`@Param retryId: string = 'load-retry'`、`@Event onRetry`；样式照 `RecordSheet.ets` 的失败条：`Row({ space: 10 })`，`Icon({ path: ICON_ALERT, iconSize: 20, color: text })`、`Text(message)` 正文色 `layoutWeight(1)`、透明底墨绿字“重试”按钮（`BUTTON_HEIGHT`、`TOUCH_REGION`），整行 `padding({ left: 14, right: 14, top: 12, bottom: 12 })`、`borderRadius(RADIUS_FIELD)`、`backgroundColor(notice)`。
- [ ] **Step 2**：把页面级的“`Text(loadError)` 红字 + `Button('重试')`”换成 `LoadFailure`：`TodayPage`、`HistoryPage`、`StatsPage`，以及 `grep "Button('重试')"` 找到的其他整页（经典、设置、关于、日界时间、许可、编辑日课、日课管理）。面板里（`RecordSheet`、`SequenceSheet`、`FreeSheet`）本来就是这种失败条，不动。原来有 id 的重试按钮沿用原 id。
- [ ] **Step 3**：`scripts/check.ps1`；提交 `git commit -m "加载失败统一为提示条加重试；今日空状态留白对齐"`（含 Task 3）。

### Task 5: 日课管理页同名可分

**Files:** `entry/src/main/ets/presentation/TaskManage.ts:24-38`；Test `tests/presentation-task-manage.test.mjs`。

- [ ] **Step 1（先失败）**：在测试里加：未归档、未安排归档的行，`note` 写类型与开始日期，数量与固定品再带单位：
```js
test('active rows say what kind of task they are and since when, so same names can be told apart', () => {
  const t = (id, kind, unit, from) => ({ id, definition: { kind, name: '念佛', unit, scriptureId: null, fixedChapterId: null, baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null }, activeFrom: from, archivedFrom: null, sortOrder: 0 });
  const model = manageModel([t('a', 'COUNT', '声', '2026-11-05'), t('b', 'SEQUENTIAL', null, '2026-11-06')], '2026-11-08');
  assert.deepEqual(model.active.map(row => row.note), ['普通日课 · 声 · 11月5日开始', '顺序通读 · 11月6日开始']);
});
```
（`kind` 的取值与文件里已有测试的写法一致；固定品若 `kind` 为数量且带 `fixedChapterId`，写“固定品”。以 `domain/TaskRules.ts` 的定义为准。）已有断言里未归档行的 `note: ''` 同步改成新文字；已归档与“某日起归档”的文字不变。
- [ ] **Step 2**：`node --test --import ./tests/register-ets.mjs tests/presentation-task-manage.test.mjs` → FAIL。
- [ ] **Step 3**：`manageModel` 中 `date === null` 时的 `note` 改为上述文字（类型名：普通日课 / 顺序通读 / 固定品；日期用已引入的 `monthDay`）。
- [ ] **Step 4**：同命令 → PASS；`TaskManagePage` 已在 `note !== ''` 时显示小字，无需改页面。提交 `git commit -m "日课管理页每行写类型、单位与开始日期，同名日课可分"`。

### Task 6: 每日目标带千分位

**Files:** `entry/src/main/ets/presentation/TaskForm.ts:209-225`；Test `tests/presentation-task-form.test.mjs`。

- [ ] **Step 1（先失败）**：断言 `targetHint('20000', '声', [])` 以 `'20,000 声 · '` 开头、其后仍是原来的“N 圈，每圈 … 声”；已有对 `targetHint` 完整文字的断言同步加上这段前缀。
- [ ] **Step 2**：运行 → FAIL。
- [ ] **Step 3**：`targetHint` 返回前加前缀 `` `${amount(target, unit.trim())} · ` ``（`amount` 从 `./Format` 引入，与其他页面的千分位同一函数）。新建与编辑日课页都显示这行提示（`CountTaskFields`、`SequenceTaskFields` 已在用），编辑页输入大数字时下方即有带逗号的读数。
- [ ] **Step 4**：运行 → PASS；`scripts/check.ps1`；提交 `git commit -m "每日目标提示带千分位读数"`。

### Task 7: 真机与文档

- [ ] **Step 1（先请用户授权安装）**：截图核对按下反馈（按住一行）、确认行淡入、空状态、加载失败条（可用设备测试已有的失败注入或暂时断开读取验证，验证后复原）、日课管理页小字、编辑页目标读数；设备测试只跑受影响的套件。
- [ ] **Step 2**：`docs/design/README.md` 组件一节加“**按下反馈**：整行可点处按下铺 `ink_soft`”“**加载失败**：提示条底、警示图标、‘重试’”；颜色表 `ink_soft` 用途补“按下反馈”。`docs/work.md` 删除已完成的条目。
- [ ] **Step 3**：`node --test tests/docs-maintenance.test.mjs`；提交 `git commit -m "设计规范：按下反馈与加载失败条"`。

## 自查

- 覆盖六项：Task 1（按下）、2（淡入）、3（留白）、4（失败条）、5（同名可分）、6（千分位）。
- 单一真源：按下反馈、出现过渡、失败条各一处定义；文字在 `presentation/` 现算并有测试。
- 不含的三项与原因见开头。
