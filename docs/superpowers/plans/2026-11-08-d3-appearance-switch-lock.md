# 设置页外观开关：跟随系统时深色模式置灰 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 设置页“跟随系统”打开时，“深色模式”开关整个置灰、不可点；只有先关掉“跟随系统”，才能打开“深色模式”。

**Architecture:** 开关状态与互斥规则只在 `presentation/SettingsView.ts` 一处定义：`appearanceSwitches()` 增加 `darkEnabled`，`nextColorMode()` 在跟随系统时忽略对深色模式的打开请求。页面只读 `darkEnabled` 设置 `enabled`，不自己判断。存储的外观值（`SYSTEM`/`LIGHT`/`DARK`）与关掉跟随系统后变为浅色的规则不变。

**Tech Stack:** `node:test`、ArkUI 状态管理 V2、`@ohos/hypium`。

---

**用户已确认（2026-11-08）：** 选择跟随系统时，深色模式选项整个变灰不可选；先取消跟随系统，才能选深色模式。取代此前“打开一个自动关掉另一个”的互斥方式。关掉跟随系统后外观为浅色（沿用现有规则），再打开深色模式即为始终深色。

**执行约定：** 同 D1。设备测试安装到手机须用户授权；设备测试会改外观设置，`SettingsUi.test.ets` 已有 `restoreAppearance` 在结束时恢复。

## 文件结构

| 文件 | 职责 |
|---|---|
| `entry/src/main/ets/presentation/SettingsView.ts`（改） | 开关状态与规则的唯一定义 |
| `tests/presentation-settings.test.mjs`（改，第 8～20 行附近） | 守护新规则 |
| `entry/src/main/ets/pages/settings/SettingsPage.ets`（改，第 235 行附近） | 深色模式 Toggle 按 `darkEnabled` 置灰 |
| `entry/src/ohosTest/ets/test/SettingsUi.test.ets`（改，第 31～43、126～141 行） | 设备上守护置灰与操作顺序 |
| `docs/product.md`（改，第 245 行） | 规则文字 |

---

### Task 1: 规则与测试

**Files:**
- Modify: `entry/src/main/ets/presentation/SettingsView.ts:5-21`
- Test: `tests/presentation-settings.test.mjs`

- [ ] **Step 1: 改测试（先让它失败）**

把 `appearanceSwitches` 的三条断言改为包含 `darkEnabled`，并替换“互斥”用例：

```js
  assert.deepEqual(appearanceSwitches('SYSTEM'), { dark: false, darkEnabled: false, followSystem: true });
  assert.deepEqual(appearanceSwitches('DARK'), { dark: true, darkEnabled: true, followSystem: false });
  assert.deepEqual(appearanceSwitches('LIGHT'), { dark: false, darkEnabled: true, followSystem: false });
```

```js
test('dark mode can only be turned on after following the system is turned off', () => {
  assert.equal(nextColorMode('SYSTEM', 'DARK', true), 'SYSTEM'); // 置灰时忽略
  assert.equal(nextColorMode('SYSTEM', 'FOLLOW_SYSTEM', false), 'LIGHT');
  assert.equal(nextColorMode('LIGHT', 'DARK', true), 'DARK');
  assert.equal(nextColorMode('DARK', 'DARK', false), 'LIGHT');
  assert.equal(nextColorMode('LIGHT', 'FOLLOW_SYSTEM', true), 'SYSTEM');
  assert.equal(nextColorMode('DARK', 'FOLLOW_SYSTEM', true), 'SYSTEM');
});
```

- [ ] **Step 2: 运行确认失败**

Run: `node --test tests/presentation-settings.test.mjs`
Expected: FAIL（缺 `darkEnabled`；`nextColorMode('SYSTEM','DARK',true)` 返回 `DARK`）

- [ ] **Step 3: 最小实现**

`SettingsView.ts`：

```ts
export interface AppearanceSwitches {
  dark: boolean;
  darkEnabled: boolean; // 跟随系统时置灰；先关掉跟随系统才能选深色
  followSystem: boolean;
}

export function appearanceSwitches(mode: ColorMode): AppearanceSwitches {
  const result: AppearanceSwitches = { dark: mode === 'DARK', darkEnabled: mode !== 'SYSTEM', followSystem: mode === 'SYSTEM' };
  return result;
}

/** 跟随系统时深色模式不可选；关掉任一个为浅色；打开跟随系统为跟随；与当前状态相同的回调不改变状态。 */
export function nextColorMode(current: ColorMode, changed: AppearanceSwitch, on: boolean): ColorMode {
  const switches = appearanceSwitches(current);
  if (changed === 'DARK' && !switches.darkEnabled) return current;
  const wasOn = changed === 'DARK' ? switches.dark : switches.followSystem;
  if (wasOn === on) return current;
  if (!on) return 'LIGHT';
  return changed === 'DARK' ? 'DARK' : 'SYSTEM';
}
```

- [ ] **Step 4: 运行确认通过**

Run: `node --test tests/presentation-settings.test.mjs`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add entry/src/main/ets/presentation/SettingsView.ts tests/presentation-settings.test.mjs
git commit -m "外观开关：跟随系统时深色模式不可选，先关跟随才能选深色"
```

---

### Task 2: 页面置灰

**Files:**
- Modify: `entry/src/main/ets/pages/settings/SettingsPage.ets:234-238`

- [ ] **Step 1: 置灰**

“深色模式”那一行：Toggle 链上加 `.enabled(appearanceSwitches(this.mode).darkEnabled)`；行内标题随之变灰：`Text('深色模式')` 的 `.fontColor(...)` 改为
```ts
appearanceSwitches(this.mode).darkEnabled ? $r('app.color.text') : $r('app.color.muted')
```
读屏：Toggle 的 `accessibilityText` 保持“深色模式”，系统会读出“不可用”。

- [ ] **Step 2: 编译**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/hvigor.ps1`
Expected: 编译通过

- [ ] **Step 3: 提交**

```bash
git add entry/src/main/ets/pages/settings/SettingsPage.ets
git commit -m "设置页：跟随系统时深色模式整行置灰"
```

---

### Task 3: 设备测试与文档

**Files:**
- Modify: `entry/src/ohosTest/ets/test/SettingsUi.test.ets:31-43,126-141`
- Modify: `docs/product.md:245`

- [ ] **Step 1: 改 appearanceState 与用例**

`appearanceState` 增加参数 `darkEnabled: boolean`，循环判定与末尾断言里加入 `(await byId(driver, 'settings-dark')).isEnabled() === darkEnabled`。用例 `appearanceSwitchesAreExclusive` 改名 `darkModeIsLockedWhileFollowingSystem`，内容：

```ts
      await openSettings(driver);
      restoreAppearance = true;
      await appearanceState(driver, false, true, false);   // 默认跟随系统，深色置灰
      await (await byId(driver, 'settings-follow-system')).click();
      await appearanceState(driver, false, false, true);   // 关掉跟随后为浅色，深色可选
      await (await byId(driver, 'settings-dark')).click();
      await appearanceState(driver, true, false, true);
      await openSettings(driver);
      await appearanceState(driver, true, false, true);    // 重进后保留
      await (await byId(driver, 'settings-follow-system')).click();
      await appearanceState(driver, false, true, false);   // 打开跟随，深色又置灰
```
（若测试开始时库里不是“跟随系统”，先按 `restoreAppearance` 的现有约定把外观设回默认；文件中其他 `appearanceState` 调用同步补第四个参数。）

- [ ] **Step 2: 产品规划**

`docs/product.md` 第 245 行“两个开关，互斥：打开一个即关掉另一个”改为“两个开关：跟随系统（默认）打开时，深色模式整行置灰不可选，须先关掉跟随系统；关掉跟随系统后为始终浅色，再打开深色模式为始终深色”。

- [ ] **Step 3: 检查**

Run: `node --test tests/docs-maintenance.test.mjs` → PASS；
Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1` → 全部通过；
设备测试（先请用户授权安装）只跑 `SettingsUi` 与 `AccessUi`，按汇总行判定。

- [ ] **Step 4: 提交**

```bash
git add entry/src/ohosTest/ets/test/SettingsUi.test.ets docs/product.md
git commit -m "设备测试与产品规划：跟随系统时深色模式置灰"
```

---

## 自查

- 覆盖：规则（Task 1）、置灰显示（Task 2）、设备操作顺序与持久化（Task 3）、产品规划（Task 3）。
- 不含：改成三选一；存储值不变，备份导出恢复不受影响。
- 一致性：`darkEnabled` 在规则、页面、测试中同名。

## 追加：设置页重排（用户 2026-11-08 确认方案 A，与本计划同改设置页，合并执行）

不改任何设置的含义与写入路径，只改排列与样式。

- [ ] **分组与顺序**（`entry/src/main/ets/pages/settings/SettingsPage.ets` 约第 228～312 行）：
  1. “日课”组：日课管理、经典、日界时间（日界时间从原“记录”组移入）。
  2. “显示与操作”组（原“外观”组改名）：跟随系统在上、深色模式在下（深色按本计划置灰），其后是智感握姿（从原“记录”组移入，仍只在机型支持时显示，失败提示紧跟其后）。
  3. “数据”组：导出备份、从备份恢复、还原到恢复前（有恢复前备份时才显示，保留为单独一行）。
  4. “关于”组不变；“记录”组取消。
- [ ] **组内分隔线**：同一组相邻两行之间加 1 像素 `rule` 细线（与今日、历史页行的分隔线一致），组的第一行上方与最后一行下方不加；行上下内边距在不低于 `MIN_TOUCH` 的前提下收紧，争取浅色默认字号下一屏放下（真机截图核对）。
- [ ] **还原到恢复前**：标题固定为“还原到恢复前”，日期改放说明小字。`presentation/BackupView.ts` 的 `beforeRestoreLine()` 改为返回说明文字 `回到 ${monthDay} ${time} 恢复前的数据`（读屏整行仍读标题加说明），先改 `tests/presentation-backup.test.mjs` 里对应断言让它失败，再改实现。设备测试里若按旧标题文字查找，改按 id `settings-undo-restore`。
- [ ] **产品规划**：`docs/product.md`“设置”一节按新分组与顺序改写（含智感握姿归“显示与操作”、日界时间归“日课”）；**设计稿** `docs/design/settings.html` 同步分组、顺序与分隔线。
- [ ] 完整检查、真机截图（浅色、深色各一张，深色看完改回用户原设置）后与本计划其余部分一起提交，或单独提交“设置页重排”。
