# 输入框聚焦双环与墨色阴影 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 所有输入框平时为细边，聚焦时细边变墨绿、外加一圈浅绿光晕（双环），看得出正在填哪一格；记录面板大输入框不再常亮粗墨绿边。阴影不用纯黑，改用墨色。

**Architecture:** 输入框外框只定义一处：`pages/form/FormParts.ets` 导出两个 `AttributeModifier`——`FIELD_FRAME_REST`（`control` 1 像素边、无外环）与 `FIELD_FRAME_FOCUSED`（`ink` 1 像素边 + `outline` 3 像素 `ink_soft` 外环），各输入框按自己的聚焦状态挂其中一个。阴影颜色新增一个颜色 `shadow`（浅色、深色各一值），定义在 `docs/design/design.css`，`color.json` 是副本，由 `tests/design-colors.test.mjs` 核对。

**Tech Stack:** ArkUI（`AttributeModifier`、`outline`、`shadow`）、`node:test`。

---

**用户已确认（2026-11-08）：** 参考“微对比色阶、聚焦双环、不用纯黑”的做法：背景层次已是微对比，不再压淡；控件边界保持约 3:1（年长用户与昏暗环境需要）；补上输入框聚焦状态（双环）；阴影改墨色。要求做完在真机上看效果。

**色值：**

| 名称 | 浅色 | 深色 | 用途 |
|---|---|---|---|
| `shadow` | `rgba(43,42,39,0.16)`（墨色 `#2B2A27` 的 16%） | `rgba(0,0,0,0.32)` | 分段滑块等浮起元素的阴影；深色底上墨色阴影看不见，仍用黑，透明度加大 |

**执行约定：** 同 D1。装机须用户授权；效果在真机截图给用户看。

---

### Task 1: 颜色

- [ ] 两份 `color.json` 加 `shadow`（ArkUI 写作 `#AARRGGBB`：浅色 `#292B2A27`，深色 `#52000000`）；先跑 `node --test tests/design-colors.test.mjs` 见失败，再在 `design.css` 的浅色与深色块加 `--shadow`（`rgba(...)` 写法，见上表），再跑见通过。

### Task 2: 输入框外框

- [ ] **Step 1**：`FormParts.ets` 新增并导出：
```ts
/** 输入框外框：平时细边；聚焦时墨绿细边加一圈浅绿外环（双环）。所有输入框共用这两种。 */
class FieldFrame implements AttributeModifier<CommonAttribute> {
  private focused: boolean;
  constructor(focused: boolean) { this.focused = focused; }
  applyNormalAttribute(instance: CommonAttribute): void {
    instance.border({ width: 1, color: this.focused ? $r('app.color.ink') : $r('app.color.control'), radius: RADIUS_FIELD });
    instance.outline({ width: this.focused ? 3 : 0, color: $r('app.color.ink_soft'), radius: RADIUS_FIELD + 3 });
  }
}
export const FIELD_FRAME_REST: FieldFrame = new FieldFrame(false);
export const FIELD_FRAME_FOCUSED: FieldFrame = new FieldFrame(true);
```
（若严格模式下 `$r` 或 `outline` 的参数形式不被接受，按 SDK 声明调整写法，保持只此一处定义。）
- [ ] **Step 2**：`FormField` 增加 `@Local focused: boolean = false`，`onFocus` / `onBlur` 中同时设置它（保留原有握姿冻结逻辑）；外层 `Row` 去掉 `.border(...)`，改为 `.attributeModifier(this.focused ? FIELD_FRAME_FOCUSED : FIELD_FRAME_REST)`。
- [ ] **Step 3**：同样改造：`RecordSheet.ets` 的直接填总量大输入框（去掉常亮的 `1.5` 墨绿边）与各子项输入框；`SequenceSheet.ets` 的品数输入框；`ScriptureEditPage.ets` 的粘贴框 `TextArea`。各处用自己的 `@Local` 聚焦状态（多个子项输入框用当前聚焦的 key 或序号），保留原有 `onFocus`/`onBlur` 里的握姿冻结与释放。
- [ ] **Step 4**：`scripts/check.ps1`（看清两次 BUILD SUCCESSFUL）；提交 `git commit -m "输入框聚焦时墨绿细边加浅绿外环，所有输入框共用一处定义"`。

### Task 3: 阴影改墨色

- [ ] `FormParts.ets` 的 `SegmentSwitch` 滑块阴影 `color: '#29000000'` 改为 `$r('app.color.shadow')`；全项目 `grep "shadow("` 确认无其他纯黑阴影。`scripts/check.ps1`；提交 `git commit -m "阴影改用墨色 shadow，不用纯黑"`（含 Task 1）。

### Task 4: 文档与真机

- [ ] `docs/design/README.md`：颜色表加 `shadow`；组件一节加“**输入框**：平时 `control` 细边；聚焦时 `ink` 细边加 3 像素 `ink_soft` 外环；记录面板的大输入框同样，不常亮”；在颜色一节开头补一句原则：“层次靠相近的底色区分；可点、可输入的边界保持约 3:1，不跟着变淡；不用纯黑纯白。”
- [ ] `node --test tests/docs-maintenance.test.mjs`；提交。
- [ ] （先请用户授权安装）真机截图：新建日课页名称框聚焦前后、记录面板大输入框（浅色、深色各一张），给用户看效果；深色下外环是否看得见，不够就只调 `ink_soft` 用途或外环宽度，并记入提交说明。

## 自查

- 覆盖：聚焦双环（Task 2，五类输入框）、墨色阴影（Task 1、3）、原则写入设计规范（Task 4）。
- 单一真源：外框两种状态只在 `FieldFrame` 一处；阴影色只在 `design.css` 一处。
- 不改：背景层次色值、控件边界对比度。
