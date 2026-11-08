# 计划 C5b：设置 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在真机上有设置页：今日、历史、统计三页页头的设置齿轮；设置页最上面“深色模式 / 跟随系统”两个互斥开关；进入日课管理、经典列表（可删除未被引用的经典）、日界时间、关于与隐私（离线说明、版本、霞鹜文楷许可全文）。

**Architecture:** 设置的唯一写者仍是 `SettingsService`（`app_meta` 键值），新增外观键 `color_mode`；外观的套用是平台动作，放在 `infrastructure/Appearance.ets`，启动时在首页加载完成后套用一次（SDK 要求 `setColorMode` 在 `loadContent` 之后调用，见 `ApplicationContext.d.ts`），设置页改动后立即套用。删除经典是新的规范入口 `ScriptureService.deleteScripture`，在一个事务里复查引用、先删品目再删经典（外键为 RESTRICT，ADR-022 不用级联）。开关互斥、日界说明、行尾摘要等文字与判断放 `presentation/SettingsView.ts`，页面只绑定。经典列表复用 `ScripturePickPage`，加一个“管理”模式，不另建列表页。

**Tech Stack:** HarmonyOS SDK 26（`ApplicationContext.setColorMode` 与 `ConfigurationConstant.ColorMode.COLOR_MODE_NOT_SET` 已在 SDK 的 d.ts 核实；前者须在页面 `loadContent` 之后调用）、ArkUI 状态管理 V2、`@ohos/hypium` 与 `@kit.TestKit`、DevEco 自带 Node 24、hvigor、hdc。

**范围：** 产品规划的[设置](../../product.md#设置)（除智感握姿、导出备份、从备份恢复）、[P-12 日界时间](../../product.md#p-12-日界时间)的设置入口、[界面与交互](../../product.md#界面与交互)的设置齿轮。不包含：智感握姿（C6）、导出与恢复（B4）；这几行在 C5b 不显示。

**取舍（2026-11-08 用户确认的标“已确认”）：**
- **外观**（已确认两个开关，互斥）：设置页最上面一组“外观”，依次为“深色模式”“跟随系统”两个开关。三种状态：
  - 跟随系统开、深色模式关：随手机的深浅色（`SYSTEM`，默认；`app_meta` 没有这一行即为它，不需要迁移）；
  - 深色模式开、跟随系统关：始终深色（`DARK`）；
  - 两个都关：始终浅色（`LIGHT`）。
  打开一个会自动关掉另一个；关掉“深色模式”得到浅色，关掉“跟随系统”也得到浅色（两者都关）。外观随备份导出与恢复（B4），重启后保留。启动时先按系统外观显示首页，数据库就绪后再套用所存外观；首页本来就先显示加载状态，所存外观与系统不同时可能在加载状态里换一次色，手动核对时看是否明显。
- **日界时间**（已确认）：设置里点“日界时间”进入一个小页面，7 行单选（0 点～6 点），顶部一段说明随所选钟点变化，点一行即保存并打勾，没有单独的保存按钮。说明写法：选 h 点（h≥1）时“一天从凌晨 h 点开始算。凌晨 (h−1):30 做完的晚课记在前一天。”；选 0 点时“一天从午夜开始算，过了 0 点就是新的一天。”；下面固定一句“只影响之后的新记录，已有记录的日期不变。”
- **删除经典**（已确认放在经典编辑页底部）：只对没有被任何日课（含已归档）或自由选品记录引用的经典，在编辑页保存按钮上方显示红色“删除”；点后在页内再确认一次：“删除「金刚经」？没有日课或记录引用它，删除后不能恢复。”确认后回到列表并重读。保存时若已被引用（例如别处刚建了日课），服务拒绝并提示“这部经典已被日课或记录引用，不能删除”，数据不变。
- **字体许可**（已确认一行入口）：关于与隐私页写名称与版本、离线说明（“念迹只在本机保存记录，不联网、不需要账号，不收集任何数据。”），一行“字体许可 · 霞鹜文楷 · SIL OFL 1.1”，点开进入全文页（读 `rawfile/fonts/OFL.txt`）。
- 设置页分组与各行沿用 `docs/design/settings.html`：外观（新增）、日课（日课管理“6 项 · 归档 1”、经典“3 部”）、记录（日界时间“凌晨 3 点”）、关于（关于与隐私“0.1.0”），页尾一句离线说明。智感握姿、导出备份、从备份恢复三行 C5b 不显示。
- 齿轮为墨绿色线条图标，读屏读作“设置”：今日页在“＋”右侧；统计页在标题“统计”右侧；历史页放在页头最右、月份右箭头之后（设计稿 `history.html` 与 `history-month.html` 同步补上）。
- 从三页进入设置、返回时该页重读（日界、日课管理、外观都可能变了）。设置页内各子页返回时设置页重读行尾摘要。
- 经典列表从设置进入时标题为“经典”，点一行进入编辑，不做选择；从新建日课进入时保持现有的选择行为。

**执行约定：**（同 C5a）代码由 Codex 编写，主会话审查、编译、在真机测试库上核对（手动核对用 `--ps nianji.uitestDatabase nianji-uitest-manual.db` 启动，不碰正式数据）；页面代码以编译通过为准；`Path` 坐标预换算成 px；滚动容器 `scrollBar(BarState.Off)`；带参数的 `@Builder` 只放不变参数；`.ts` 写法贴近 ArkTS；图标路径只用绝对的 `M L A Z`（`tests/icon-commands` 守护）；新加的楷体文字须在字体子集里（`tests/font-coverage` 守护，缺字时运行 `python 品牌/subset_font.py` 重新生成）；设备界面测试不用 `withinComponent`、不为不存在的行做无界 `scrollSearch`；不加按 `.ets` 文本匹配实现细节的测试；提交前完整检查 `scripts/check.ps1`；设备测试只跑受影响的套件。

---

## 文件结构

| 文件 | 职责 |
|---|---|
| `entry/src/main/ets/application/SettingsService.ts`（改） | `ColorMode`、`DEFAULT_COLOR_MODE`、`Settings.colorMode`、`setColorMode` |
| `entry/src/main/ets/application/ScriptureService.ts`、`ScriptureRepository.ts`（改） | `deleteScripture`（一个事务：复查引用、删品目、删经典）；仓储加删除行的函数 |
| `entry/src/main/ets/presentation/SettingsView.ts`（新） | 外观开关状态与互斥后的下一状态；日界钟点文字与说明；设置行尾摘要 |
| `entry/src/main/ets/presentation/ScriptureForm.ts`（改） | 删除确认文字 |
| `entry/src/main/ets/presentation/Errors.ts`（改） | 新上下文 `SETTINGS`（兜底“没有保存成功，设置没有改动。请重试”）及其 `INVALID_COLOR_MODE`、`INVALID_DAY_START_HOUR`；`SCRIPTURE` 上下文补 `SCRIPTURE_REFERENCED`、`SCRIPTURE_NOT_FOUND` |
| `entry/src/main/ets/infrastructure/Appearance.ets`（新） | `applyColorMode(context, mode)` |
| `entry/src/main/ets/entryability/EntryAbility.ets`（改） | 首页加载成功后读设置并套用外观 |
| `entry/src/main/ets/pages/settings/SettingsPage.ets`、`DayStartPage.ets`、`AboutPage.ets`、`LicensePage.ets`（新） | 设置页与三个子页 |
| `entry/src/main/ets/pages/scripture/ScripturePickPage.ets`、`ScriptureEditPage.ets`（改） | 管理模式；删除与确认 |
| `entry/src/main/ets/pages/Icon.ets`（改） | `ICON_SETTINGS`（绝对命令） |
| `entry/src/main/ets/pages/today/TodayPage.ets`、`history/HistoryPage.ets`、`stats/StatsPage.ets`、`Index.ets`（改） | 齿轮与导航目的页 `settings`、`day-start`、`about`、`license` |
| `tests/settings-service.test.mjs`、`tests/scripture-service.test.mjs`、`tests/presentation-settings.test.mjs`（新）、`tests/presentation-scripture-form.test.mjs`、`tests/presentation-errors.test.mjs` | 对应用例 |
| `entry/src/ohosTest/ets/test/SettingsUi.test.ets`（新）、`TestAbility.ets`、`scripts/device-test.ps1` | 设备用例 |

---

### Task 1: 外观设置的保存

**Files:**
- Modify: `entry/src/main/ets/application/SettingsService.ts`
- Test: `tests/settings-service.test.mjs`

- [ ] **Step 1: 写失败的测试**（加在现有用例之后；第一条用例的 `deepEqual` 补上 `colorMode`）

```js
import { SettingsService, DEFAULT_ONE_HAND_MODE, DEFAULT_COLOR_MODE } from '../entry/src/main/ets/application/SettingsService.ts';

test('settings use their defaults until the user sets them', async () => {
  const { settings } = await open();
  assert.deepEqual(await settings.getSettings(),
    { dayStartHour: DEFAULT_DAY_START_HOUR, oneHandMode: DEFAULT_ONE_HAND_MODE, colorMode: DEFAULT_COLOR_MODE });
  assert.equal(DEFAULT_COLOR_MODE, 'SYSTEM');
});

test('the appearance is saved, overwritten and kept after reopening', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'nianji-settings-'));
  const path = join(dir, 'nianji.db');
  try {
    const first = await openPreparedDatabase(path);
    const settings = new SettingsService(first, fixedClock());
    await settings.setColorMode('DARK');
    await settings.setColorMode('LIGHT');
    first.close();
    const reopened = await openPreparedDatabase(path);
    assert.equal((await new SettingsService(reopened, fixedClock()).getSettings()).colorMode, 'LIGHT');
    reopened.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('an unknown appearance is refused and a corrupt stored one is reported', async () => {
  const { db, settings } = await open();
  await assert.rejects(settings.setColorMode('SEPIA'), violation('INVALID_COLOR_MODE'));
  await db.run("INSERT INTO app_meta(key, value) VALUES ('color_mode', 'SEPIA')", []);
  await assert.rejects(settings.getSettings(), /color_mode is invalid/);
});
```

现有“保存后重开”用例的 `deepEqual` 同样补 `colorMode: DEFAULT_COLOR_MODE`。

- [ ] **Step 2: 运行确认失败**

Run: `pwsh -File scripts/check.ps1 -Quick`（单跑一个文件须用 DevEco 自带 Node 并加 `--import ./tests/register-ets.mjs`；红灯须确认来自目标行为，而不是模块解析错误）
Expected: FAIL，`DEFAULT_COLOR_MODE` 未导出。

- [ ] **Step 3: 实现**

```ts
/** 跟随系统／始终深色／始终浅色。设置页的两个开关互斥，三种状态见产品规划“设置”。 */
export type ColorMode = 'SYSTEM' | 'DARK' | 'LIGHT';
export const DEFAULT_COLOR_MODE: ColorMode = 'SYSTEM';
const COLOR_MODE_KEY: string = 'color_mode';

function isColorMode(value: string): boolean {
  return value === 'SYSTEM' || value === 'DARK' || value === 'LIGHT';
}
```

`Settings` 加 `colorMode: ColorMode`；`getSettings` 读 `color_mode`，非法值抛 `Error('Stored color_mode is invalid: …')`，缺行取默认；新增：

```ts
  async setColorMode(mode: ColorMode): Promise<void> {
    if (!isColorMode(mode)) throw new RuleViolation('INVALID_COLOR_MODE', `Unknown color mode: ${mode}`);
    await writeMeta(this.db, COLOR_MODE_KEY, mode);
  }
```

文件头注释的“用户设置（日界时间、单手操作方式）”补“外观”。

- [ ] **Step 4: 运行确认通过**：同上，PASS。

---

### Task 2: 删除未被引用的经典

**Files:**
- Modify: `entry/src/main/ets/application/ScriptureRepository.ts`、`ScriptureService.ts`
- Test: `tests/scripture-service.test.mjs`

- [ ] **Step 1: 写失败的测试**（沿用该文件已有的建库与建经典辅助函数；建日课与自由选品记录用 `TaskService` 与 `FreeChapterService` 的公开入口，与用户同一路径）

```js
test('an unreferenced scripture is deleted with its chapters', async () => {
  // 建一部3品的经，删除后列表里没有它，scripture_chapter 也没有它的行
  const { db, scriptures } = await openServices();
  const id = await scriptures.createScripture(spec(3, '品', '测试经'));
  await scriptures.deleteScripture(id);
  assert.deepEqual((await scriptures.listScriptures()).map(v => v.scripture.id).includes(id), false);
  assert.deepEqual(await db.query('SELECT COUNT(*) AS n FROM scripture_chapter WHERE scripture_id = ?', [id]), [{ n: 0 }]);
});

test('a scripture used by a task, even an archived one, cannot be deleted', async () => {
  // 建顺序通读日课引用它；归档后再删仍被拒绝；经典与品目都还在
  await assert.rejects(scriptures.deleteScripture(id), violation('SCRIPTURE_REFERENCED'));
});

test('a scripture used only by a free-chapter record cannot be deleted', async () => {
  // 只有自由选品记录引用时同样拒绝
  await assert.rejects(scriptures.deleteScripture(id), violation('SCRIPTURE_REFERENCED'));
});

test('deleting a scripture that is already gone reports it as missing', async () => {
  await assert.rejects(scriptures.deleteScripture('no-such-id'), /* 与 requireScripture 现有的错误一致 */);
});
```

（服务与数据库一律从 `openServices()` 取；`spec` 的签名是 `spec(count, unit, title)`；自由选品引用用该文件已有的 `referenceByFreeDay`；顺序通读日课照该文件现有建日课的写法。断言不变。）

- [ ] **Step 2: 运行确认失败**：`deleteScripture is not a function`。

- [ ] **Step 3: 实现**

`ScriptureRepository.ts`：

```ts
export async function deleteScriptureRows(sql: SqlExecutor, id: string): Promise<void> {
  // 外键为 RESTRICT，先删品目再删经典（ADR-022）。
  await sql.run('DELETE FROM scripture_chapter WHERE scripture_id = ?', [id]);
  await sql.run('DELETE FROM scripture WHERE id = ?', [id]);
}
```

`ScriptureService.ts`：

```ts
  /** 只删除没有被任何日课（含已归档）或自由选品记录引用的经典；引用在同一事务里复查。 */
  async deleteScripture(id: string): Promise<void> {
    await this.db.transaction(async (tx): Promise<void> => {
      await requireScripture(tx, id);
      if (await isScriptureReferenced(tx, id)) {
        throw new RuleViolation('SCRIPTURE_REFERENCED', 'A scripture used by a task or a record cannot be deleted');
      }
      await deleteScriptureRows(tx, id);
    });
  }
```

- [ ] **Step 4: 运行确认通过。**

---

### Task 3: 设置页的文字与互斥规则

**Files:**
- Create: `entry/src/main/ets/presentation/SettingsView.ts`
- Modify: `entry/src/main/ets/presentation/ScriptureForm.ts`、`Errors.ts`
- Test: `tests/presentation-settings.test.mjs`（新）、`tests/presentation-scripture-form.test.mjs`、`tests/presentation-errors.test.mjs`

- [ ] **Step 1: 写失败的测试**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appearanceSwitches, nextColorMode, dayStartLabel, dayStartExplanation, taskSummary, scriptureSummary
} from '../entry/src/main/ets/presentation/SettingsView.ts';

test('the two appearance switches show the saved mode and are never both on', () => {
  assert.deepEqual(appearanceSwitches('SYSTEM'), { dark: false, followSystem: true });
  assert.deepEqual(appearanceSwitches('DARK'), { dark: true, followSystem: false });
  assert.deepEqual(appearanceSwitches('LIGHT'), { dark: false, followSystem: false });
});

test('turning one switch on turns the other off; turning either off means light', () => {
  assert.equal(nextColorMode('SYSTEM', 'DARK', true), 'DARK');
  assert.equal(nextColorMode('DARK', 'FOLLOW_SYSTEM', true), 'SYSTEM');
  assert.equal(nextColorMode('LIGHT', 'FOLLOW_SYSTEM', true), 'SYSTEM');
  assert.equal(nextColorMode('DARK', 'DARK', false), 'LIGHT');
  assert.equal(nextColorMode('SYSTEM', 'FOLLOW_SYSTEM', false), 'LIGHT');
});

test('a switch event that matches the current state changes nothing', () => {
  // 开关被程序改动时若也回调，不得连锁改成别的状态
  assert.equal(nextColorMode('DARK', 'FOLLOW_SYSTEM', false), 'DARK');
  assert.equal(nextColorMode('SYSTEM', 'DARK', false), 'SYSTEM');
  assert.equal(nextColorMode('DARK', 'DARK', true), 'DARK');
  assert.equal(nextColorMode('SYSTEM', 'FOLLOW_SYSTEM', true), 'SYSTEM');
  assert.equal(nextColorMode('LIGHT', 'DARK', false), 'LIGHT');
});

test('day start hours read as clock times with an example of what they mean', () => {
  assert.equal(dayStartLabel(0), '0 点（午夜）');
  assert.equal(dayStartLabel(3), '凌晨 3 点');
  assert.equal(dayStartExplanation(3), '一天从凌晨 3 点开始算。凌晨 2:30 做完的晚课记在前一天。');
  assert.equal(dayStartExplanation(1), '一天从凌晨 1 点开始算。凌晨 0:30 做完的晚课记在前一天。');
  assert.equal(dayStartExplanation(0), '一天从午夜开始算，过了 0 点就是新的一天。');
});

test('settings rows summarise tasks and scriptures', () => {
  assert.equal(taskSummary(6, 1), '6 项 · 归档 1');
  assert.equal(taskSummary(4, 0), '4 项');
  assert.equal(taskSummary(0, 0), '还没有日课');
  assert.equal(scriptureSummary(3), '3 部');
  assert.equal(scriptureSummary(0), '还没有经典');
});
```

`taskSummary(active, archived)` 的 `active` 为未归档（含已安排归档但未生效）的数量，`archived` 为已归档；两者与日课管理页两组的划分一致，计数取自 `TaskManage.ts` 的 `manageModel`，不另写分组规则。

`presentation-scripture-form.test.mjs` 加：

```js
test('deleting a scripture is confirmed with its name', () => {
  assert.equal(scriptureDeleteConfirm('金刚经'), '删除「金刚经」？没有日课或记录引用它，删除后不能恢复。');
});
```

`presentation-errors.test.mjs` 加：
- `SCRIPTURE` 上下文：`SCRIPTURE_REFERENCED` → “这部经典已被日课或记录引用，不能删除”；`SCRIPTURE_NOT_FOUND` → “这部经典已不存在，返回列表可看到最新内容”。
- 新上下文 `SETTINGS`：`INVALID_COLOR_MODE`、`INVALID_DAY_START_HOUR` 各有提示；其他写入错误落到“没有保存成功，设置没有改动。请重试”，不出现日课、经典或记录字样。

- [ ] **Step 2: 运行确认失败。**

- [ ] **Step 3: 实现**

```ts
import type { ColorMode } from '../application/SettingsService';

export type AppearanceSwitch = 'DARK' | 'FOLLOW_SYSTEM';

export interface AppearanceSwitches {
  dark: boolean;
  followSystem: boolean;
}

export function appearanceSwitches(mode: ColorMode): AppearanceSwitches {
  const result: AppearanceSwitches = { dark: mode === 'DARK', followSystem: mode === 'SYSTEM' };
  return result;
}

/** 打开一个即关掉另一个；关掉任一个为浅色；与当前状态相同的回调不改变状态。 */
export function nextColorMode(current: ColorMode, changed: AppearanceSwitch, on: boolean): ColorMode {
  const switches = appearanceSwitches(current);
  const wasOn = changed === 'DARK' ? switches.dark : switches.followSystem;
  if (wasOn === on) return current;
  if (!on) return 'LIGHT';
  return changed === 'DARK' ? 'DARK' : 'SYSTEM';
}

export function dayStartLabel(hour: number): string {
  return hour === 0 ? '0 点（午夜）' : `凌晨 ${hour} 点`;
}

export function dayStartExplanation(hour: number): string {
  if (hour === 0) return '一天从午夜开始算，过了 0 点就是新的一天。';
  return `一天从凌晨 ${hour} 点开始算。凌晨 ${hour - 1}:30 做完的晚课记在前一天。`;
}

export const DAY_START_NOTE: string = '只影响之后的新记录，已有记录的日期不变。';

export function taskSummary(active: number, archived: number): string {
  if (active === 0 && archived === 0) return '还没有日课';
  return archived === 0 ? `${active} 项` : `${active} 项 · 归档 ${archived}`;
}

export function scriptureSummary(count: number): string {
  return count === 0 ? '还没有经典' : `${count} 部`;
}
```

钟点范围取 `DAY_START_HOUR_MAX`（`domain/LocalDate`），页面按它生成 0～最大值各行，不写死 6。

- [ ] **Step 4: 运行确认通过。**

---

### Task 4: 套用外观

**Files:**
- Create: `entry/src/main/ets/infrastructure/Appearance.ets`
- Modify: `entry/src/main/ets/entryability/EntryAbility.ets`

- [ ] **Step 1: 实现**

```ts
import { common, ConfigurationConstant } from '@kit.AbilityKit';
import type { ColorMode } from '../application/SettingsService';

/** 应用级外观；SYSTEM 也要显式设回“未设定”，免得上一次的深浅色残留。 */
export function applyColorMode(context: common.Context, mode: ColorMode): void {
  const value = mode === 'DARK' ? ConfigurationConstant.ColorMode.COLOR_MODE_DARK
    : mode === 'LIGHT' ? ConfigurationConstant.ColorMode.COLOR_MODE_LIGHT
    : ConfigurationConstant.ColorMode.COLOR_MODE_NOT_SET;
  context.getApplicationContext().setColorMode(value);
}
```

`EntryAbility.onWindowStageCreate`：照旧立即 `loadContent`（首页自己显示加载与失败状态，不让数据库初始化挡住首页）；加载成功后再读设置并套用外观：

```ts
  onWindowStageCreate(windowStage: window.WindowStage): void {
    windowStage.loadContent('pages/Index', (err): void => {
      if (err.code) {
        hilog.error(0x0000, 'Nianji', 'loadContent failed: %{public}d', err.code);
        return;
      }
      // setColorMode 须在页面加载后调用。读不到设置时保持系统外观；数据库打不开由首页显示失败页。
      appServices()
        .then((services: AppServices): Promise<Settings> => services.settings.getSettings())
        .then((settings: Settings): void => applyColorMode(this.context, settings.colorMode))
        .catch((error: Error): void => { hilog.error(0x0000, 'Nianji', 'appearance not applied: %{public}s', error.message); });
    });
  }
```

- [ ] **Step 2: 编译**：`pwsh -File scripts/check.ps1`，PASS。

---

### Task 5: 设置页与子页

**Files:**
- Create: `entry/src/main/ets/pages/settings/SettingsPage.ets`、`DayStartPage.ets`、`AboutPage.ets`、`LicensePage.ets`
- Modify: `entry/src/main/ets/pages/Index.ets`、`Icon.ets`、`today/TodayPage.ets`、`history/HistoryPage.ets`、`stats/StatsPage.ets`、`scripture/ScripturePickPage.ets`、`scripture/ScriptureEditPage.ets`

页面代码以编译通过为准，以下为必须满足的行为与 id。

- [ ] **Step 1: 齿轮图标与入口**
  - `Icon.ets` 加 `ICON_SETTINGS`：齿轮轮廓加中心小圆，24 视口，**只用绝对 `M L A Z`**（设计稿里的 lucide 路径含相对的 `a h v`，须换算为绝对命令或重画）。
  - 今日页“＋”右侧（替换现有“设置齿轮随设置页在 C5 加入”的注释）、统计页标题右侧、历史页页头最右（月份右箭头之后）各放一个圆形透明按钮，`MIN_TOUCH` 见方，图标墨绿（`app.color.ink`），`accessibilityText('设置')`；id 分别为 `today-settings`、`history-settings`、`stats-settings`。
  - 点击 `stack.pushPathByName('settings', '', onPop)`，`onPop` 里各页重读（今日 `reload()`、历史与统计各自的重读）。
- [ ] **Step 2: 设置页 `SettingsPage`**（目的页名 `settings`）
  - 页头返回箭头与系统返回都 `pop('back')`（同日课管理页，保证调用方 `onPop` 触发）。
  - 分组“外观”：`Toggle({ type: ToggleType.Switch })` 两行，id `settings-dark`（“深色模式”）、`settings-follow-system`（“跟随系统”，小字“随手机的深浅色切换”）；`isOn` 绑定 `appearanceSwitches(mode)`；`onChange(isOn)` 取 `nextColorMode(mode, which, isOn)`，与当前相同则不动；不同则 `setColorMode` 成功后更新 `mode` 并 `applyColorMode(getContext(this), next)`；失败时开关回到原状态并在组下显示 `errorMessage(error, 'SETTINGS')`。
  - 分组“日课”：`settings-tasks`“日课管理”（小字“排序、已归档、取消归档”，行尾 `taskSummary`）→ `task-manage`；`settings-scriptures`“经典”（行尾 `scriptureSummary`）→ `scripture-pick`，参数 `{ mode: 'MANAGE' }`。
  - 分组“记录”：`settings-day-start`“日界时间”（小字为 `dayStartExplanation` 的示例句，行尾 `dayStartLabel`）→ `day-start`。
  - 分组“关于”：`settings-about`“关于与隐私”（行尾版本号）→ `about`。
  - 页尾小字“念迹只在本机保存记录，不联网、不需要账号。”
  - `onShown` 重读：设置、日课计数（与日课管理页同一读取 + `manageModel`）、经典数量。读取失败显示错误与“重试”。
- [ ] **Step 3: 日界时间页 `DayStartPage`**（`day-start`）：顶部 `dayStartExplanation(所选)` 与 `DAY_START_NOTE`；0～`DAY_START_HOUR_MAX` 每行 `dayStartLabel`，id `day-start-<h>`，选中行右侧打勾；点击即 `setDayStartHour`，成功后更新勾，失败就地提示 `errorMessage(error, 'SETTINGS')`、勾不动。返回 `pop('back')`。
- [ ] **Step 4: 关于与隐私 `AboutPage`**（`about`）：“念迹”与版本（`bundleManager.getBundleInfoForSelfSync(bundleManager.BundleFlag.GET_BUNDLE_INFO_DEFAULT).versionName`）；离线说明；一行 `about-license`“字体许可”，小字“霞鹜文楷 · SIL OFL 1.1”→ `license`。`LicensePage`：标题“字体许可”，滚动显示 `resourceManager.getRawFileContentSync('fonts/OFL.txt')` 经 `util.TextDecoder` 解码的全文，id `license-text`。
- [ ] **Step 5: 经典列表的管理模式**：`ScripturePickParam.mode` 加 `'MANAGE'`；标题“经典”；点一行或“编辑”都进入编辑页；不返回选择结果；新建后不自动选中。现有两种模式行为不变。
- [ ] **Step 6: 经典编辑页的删除**：编辑已有且 `locked === false` 时，在保存按钮上方放红色文字按钮“删除”（id `scripture-delete`）；点后显示 `scriptureDeleteConfirm(title)` 与“取消 / 确认”（确认 id `scripture-delete-confirm`，红色），确认调用 `deleteScripture`，成功 `pop('deleted')`，失败就地显示 `errorMessage(error, 'SCRIPTURE')`。新建与已锁定时不显示。
- [ ] **Step 7: `Index.ets`** 注册 `settings`、`day-start`、`about`、`license` 四个目的页。
- [ ] **Step 8: 完整检查**：`pwsh -File scripts/check.ps1`，PASS（含 `icon-commands`、`font-coverage`；缺字则运行 `python 品牌/subset_font.py` 后重跑）。

---

### Task 6: 设备用例

**Files:**
- Create: `entry/src/ohosTest/ets/test/SettingsUi.test.ets`
- Modify: `entry/src/ohosTest/ets/testability/TestAbility.ets`、`scripts/device-test.ps1`（`$Expected` 加上新用例数）

前置：与 `EditUi` 相同，`beforeAll` 里 `await initializeUiDatabase(context)`（context 由 `TestAbility` 传入），每条用例开始先 `requireTestDatabase()`；单独以 `-s class SettingsUi` 运行时也必须能自行建库。`afterEach` 里 `backToToday`，并把本条改过的设置改回默认（外观跟随系统、日界默认钟点），断言中途失败也能还原。

用例：

- [ ] `gearOpensSettingsFromEveryTab`：今日、历史、统计三页的齿轮都能进入设置页（以 `settings-dark` 出现为准），返回后回到原标签。
- [ ] `appearanceSwitchesAreExclusive`：点 `settings-dark` 后 `settings-dark` 为开、`settings-follow-system` 为关；返回再进入设置仍如此；点 `settings-follow-system` 后反过来；最后两个都关时为浅色，再打开“跟随系统”恢复默认。
- [ ] `dayStartIsSavedFromItsPage`：进入日界时间，点 `day-start-5`，返回设置页行尾为“凌晨 5 点”；再进入改回默认钟点。
- [ ] `onlyUnreferencedScripturesCanBeDeleted`：设置 → 经典 → 新建一部名称唯一的经（`createUiScripture`，保存后回到列表，须等 `scripture-list` 恢复）→ 在列表里滚到底找到它所在行（新建项在末尾）、点它重新进入编辑页 → 有 `scripture-delete`，点删除、确认 → 回到列表后滚到底、稍等，再用 `findComponent` 确认没有这一名称（不能对不存在的项用 `formField`/`scrollSearch`，会挂住；也不能只凭“当前屏幕没有”下结论，须先滚到底）。被引用的一侧：用新建日课里“顺序通读 → 选择经典”建一部经并保存日课后，从设置 → 经典进入它的编辑页，没有 `scripture-delete`（有界的 `findComponent`）。
- [ ] `aboutShowsVersionAndLicense`：关于与隐私显示版本号，点 `about-license` 出现 `license-text`。

- [ ] **Step: 运行**：签名两个目标并安装后，只跑 `SettingsUi`：`hdc shell aa test -b com.app.nianji -m entry_test -s unittest NianjiTestRunner -s class SettingsUi -s timeout 180000`。改了今日、历史、统计三页页头，补跑这三套里点页头的用例所在套件（`TodayUi`、`HistoryUi`、`StatsUi`）各一次。

---

### Task 7: 文档与设计稿

- [ ] `docs/product.md`：[设置](../../product.md#设置) 加“外观”组与三种状态、默认跟随系统、随备份；日界时间页的写法；删除经典的位置、条件与确认；关于与隐私的内容与字体许可入口；[界面与交互](../../product.md#界面与交互) 的齿轮位置补历史页。
- [ ] `docs/technical-design.md`：事实目录加“外观 `app_meta.color_mode`，缺行为跟随系统，写者 `SettingsService`”；`app_meta` 一行与“`settings` 收录”一句补外观；规范入口加 `setColorMode`、`ScriptureService.deleteScripture`（事务边界：复查引用、先删品目）；新增 ADR-026（外观为应用级设置，两个互斥开关、默认跟随系统、首页加载后套用、随备份）。
- [ ] `docs/quality.md`：新增或改写验收行：外观开关互斥与重开保留（`presentation-settings`、`settings-service`、设备 `SettingsUi`）；删除经典仅限未被引用（`scripture-service`、设备 `SettingsUi`）；AC-27 的 L2 仍待实现（设备用例只核对日界的保存，不核对已有记录不搬动）。
- [ ] `docs/work.md`：C5b 标为完成，下一个为 C6；“正式库里的一部测试经”改为“删除入口已有（设置 → 经典 → 测试经 → 删除），等用户自己删除”。
- [ ] `docs/design/`：`settings.html` 加外观组、去掉 C5b 不显示的三行（或注明后续批次）；新增 `day-start.html`、`about.html`；`scripture.html` 加删除与确认；`history.html`、`history-month.html` 补齿轮；`index.html` 登记新稿。
- [ ] 本计划补“执行偏差”一节（如有）。
- [ ] 文档检查：`node --test tests/docs-maintenance.test.mjs`，PASS。

---

### Task 8: 交付

- [ ] 完整检查 `pwsh -File scripts/check.ps1`，PASS。
- [ ] 设备：`SettingsUi` 全过；`TodayUi`、`HistoryUi`、`StatsUi` 各一次（页头变了）。
- [ ] 手动核对（测试库）：所存外观与系统不同时冷启动，看首页换色是否明显；从设置切深色、切浅色、切回跟随系统，回到今日、历史、统计三页逐页看颜色是否都跟着变（在代码里而非资源里取色的地方会留旧色）；杀进程重开后外观保持；日界页说明随所选变化。核对完把外观设回跟随系统，并 `aa force-stop` 退出测试库。
- [ ] 提交：`git commit -m "新增设置页：外观开关、日界时间、经典删除、关于与字体许可；三页页头齿轮；文档对齐"`。

---

## 执行偏差

- 设置页的设备用例起初按类型找滚动容器（`ON.type('Scroll')`），在真机上会匹配到设置页下层标签页的 Scroll，改为按 id（`settings-list`、`day-start-list`）查找；设置页与子页的 Scroll 同时加 `align(Alignment.Top)`，修掉内容不满一屏时垂直居中留下的空白。
- 从设置页返回后立即在新建页 `scrollSearch` 顶部的类型切换会在入场转场中落空；顶部控件改为等页面稳定后按 id 直接点击。
- 设置页日界一行的小字改由 `dayStartExample` 生成（原先在页面里切字符串）；保存进行中拨动开关时重建开关，避免界面与已存外观不一致。
