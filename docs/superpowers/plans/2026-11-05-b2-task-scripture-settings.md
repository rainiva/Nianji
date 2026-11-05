# 计划 B2：任务、经典与设置服务 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 B1 的数据库端口之上实现 `SettingsService`、`ScriptureService`、`TaskService` 及其仓储，使设置、经典与任务的全部写操作都有唯一规范入口，并在电脑（真实 SQLite）与测试机（ArkData）上验证。

**Architecture:** 业务规则先补进 `domain/`（任务定义校验、开始日期、目标版本的覆盖与随开始日期调整、经典结构与锁定、日界取值）；`application/` 的服务只做前置校验、事务边界与错误映射，调用这些规则函数；仓储写在 `application/`，只经 `SqlExecutor` 执行 SQL，因此能在 Node 上用 `tests/support/node-sql.mjs` 测试。时间经新的 `Clock` 端口注入，“今天”由 `SettingsService.today()` 按日界求得。业务错误统一抛 `domain/DailyRecord.ts` 的 `RuleViolation(code)`，页面按 `code` 映射文案。

**Tech Stack:** HarmonyOS SDK 26、`@ohos/hypium` 1.0.25、DevEco 自带 Node 24（`node:test`、`node:sqlite`）、hvigor、hdc。

**范围：** 包含设置（日界时间、单手操作方式）、经典的新建与编辑（含锁定）、任务的创建（含当场新建经典）、资料编辑、排序、改目标、调整开始日期、归档、取消归档、删除，以及编辑页需要的读取（`getTask`、`listTasks`、`getScripture`、`listScriptures`、`getSettings`）。不包含：顺序任务基线的修改（会改写历史推定，归 B3 的 `SequenceService`）、日记录写入（B3）、系统时钟实现 `SystemClock`（计划 C 装配页面时连同调用方一起加）、经典归档（产品未要求）。

**用户已确认的取舍（2026-11-05，已写入产品规划 P-01；技术设计在 Task 9 随实现同步）：**
1. **同一天多次改目标，以最后一次为准。** 已设“明天起800”后又改“今天起700”，明天的800随之作废，否则今天的修改明天就被盖掉。
2. **开始日期推后时，跨过的中间目标随之删除。** 例：10月1日起目标300、11月3日改为500，把开始日期推后到11月4日，保留的是11月4日当天生效的500（移到11月4日），10月1日的300删除；之后再提前，不会恢复300。技术设计原文只写了“首个目标版本随开始日期移动”，没覆盖推后跨过中间版本的情况，照原文做会让11月4日起错用300。
3. **改目标时，生效日起已填的分项与新配置不符则拒绝，不改写已有记录**（错误码 `RECORDS_INCOMPATIBLE`），由界面引导换生效日或先改那天的记录；“重新确认今天的明细”的交互在计划 C 做。通常只有今天可能已有记录；Codex 审查指出日界改晚后“今天”会回退一天，原先那天的记录落在“明天”，所以按生效日及以后的全部已有记录检查。

**审查记录：** 2026-11-05 经 Codex 只读审查一轮，已按意见修订：Task 5 的改坏方式改为用单独事务先建经典（电脑端替身事务内外共用连接，原改法测不出）；改目标按生效日及以后的全部已有记录检查兼容性并补日界回退的回归测试；经典列表按 `rowid` 排序，不用审计时间戳；Task 9 补规范入口表并收窄 ArkTS 与 AC-21 的证据表述；同步 `checkActiveFromChange` 注释；写明提交钩子要求工作区干净。

**执行约定：**
- 代码由 Codex（`codex:codex-rescue`）按步骤编写，主会话审查 diff 并运行验证。
- Windows PowerShell 5.1 按系统编码读取无 BOM 的 UTF-8，`.ps1` 只写 ASCII。受限沙箱里 Node 测试若报 `spawn EPERM`，验证时追加 `--test-isolation=none`，不改脚本。
- `domain/`、`application/` 的 `.ts` 写法贴近 ArkTS：不用对象展开与解构、对象字面量有声明类型、不用 `any`，便于日后页面直接使用。证据边界分开写：类型正确性由检查脚本的 TypeScript 严格检查保证；hvigor 对 `.ts` 只做互操作检查、不做完整 ArkTS 语法检查；Task 8 的设备测试证明这些文件能随测试包编译并在设备上按预期运行。测试文件（`.mjs`）不受此限。
- 设备测试在已连接的测试机上运行（签名已配置；先 `hdc list targets` 确认设备），每次改代码后重新签名两个目标。
- 提交钩子拒绝存在未暂存修改或未跟踪文件的提交。开始执行前，本计划文件与产品规划 P-01 的修改已单独提交；每个 Task 提交前用 `git status --short` 确认工作区只剩该 Task 列出的文件。

---

## 文件结构

| 文件 | 职责 |
|---|---|
| `entry/src/main/ets/domain/Goals.ts`（改） | 目标校验改抛 `RuleViolation('INVALID_GOAL')`；新增 `goalChangeEffects`、`rebaseGoalVersions` |
| `entry/src/main/ets/domain/TaskRules.ts`（改） | 新增 `TaskDefinition`、`validateTaskDefinition`、`checkStartDate` |
| `entry/src/main/ets/domain/Scripture.ts`（新） | 经典规格校验、默认段名、结构变化判断与锁定 |
| `entry/src/main/ets/domain/LocalDate.ts`（改） | 新增 `isValidDayStartHour`，`practiceDate` 改用它 |
| `entry/src/main/ets/application/Clock.ts`（新） | 时钟端口 |
| `entry/src/main/ets/application/SettingsService.ts`（新） | 设置的唯一写者、单手操作方式的取值与默认值、`today()` |
| `entry/src/main/ets/application/ScriptureRepository.ts`（新） | `scripture`、`scripture_chapter` 的读写 |
| `entry/src/main/ets/application/ScriptureService.ts`（新） | 经典的唯一写者；`createScriptureIn` 供创建顺序任务时同事务新建经典 |
| `entry/src/main/ets/application/TaskRepository.ts`（新） | `task`、`task_goal_version` 的读写 |
| `entry/src/main/ets/application/DailyRecordRepository.ts`（新） | 日记录的只读查询（条数与日期范围、某日内容）；写入在 B3 加 |
| `entry/src/main/ets/application/TaskService.ts`（新） | 任务的唯一写者 |
| `tests/support/fixture.mjs`（新） | 服务测试装配：预备好的数据库、顺序 ID、固定时钟、B3 前的日记录造数 |
| `tests/daily-rules.test.mjs`、`tests/local-date.test.mjs`（改） | 新规则函数的测试 |
| `tests/scripture-rules.test.mjs`、`tests/settings-service.test.mjs`、`tests/scripture-service.test.mjs`、`tests/task-service.test.mjs`（新） | 规则与服务测试 |
| `entry/src/ohosTest/ets/test/Services.test.ets`（新）、`entry/src/ohosTest/ets/testability/TestAbility.ets`（改）、`scripts/device-test.ps1`（改） | 服务在 ArkData 上的冒烟测试，设备用例 9 → 12 |

---

### Task 1: 目标版本与任务定义规则

**Files:**
- Modify: `entry/src/main/ets/domain/Goals.ts`
- Modify: `entry/src/main/ets/domain/TaskRules.ts`
- Test: `tests/daily-rules.test.mjs`

- [ ] **Step 1: 写失败的测试**

In `tests/daily-rules.test.mjs` replace the two import lines

```js
import { validateGoalVersion, goalOn, dayStatus } from '../entry/src/main/ets/domain/Goals.ts';
```

```js
import { checkArchiveDate, checkActiveFromChange, checkTaskDeletable } from '../entry/src/main/ets/domain/TaskRules.ts';
```

with

```js
import { validateGoalVersion, goalOn, dayStatus, goalChangeEffects, rebaseGoalVersions } from '../entry/src/main/ets/domain/Goals.ts';
```

```js
import {
  checkArchiveDate, checkActiveFromChange, checkTaskDeletable, checkStartDate, validateTaskDefinition
} from '../entry/src/main/ets/domain/TaskRules.ts';
```

Append to `tests/daily-rules.test.mjs`:

```js
const version = (effectiveFrom, dailyTarget) => ({ effectiveFrom, dailyTarget, subtasks: [] });

test('a goal change overwrites its own day and drops later versions', () => {
  const versions = [version('2026-11-01', 500), version('2026-11-06', 800)];
  assert.deepEqual(goalChangeEffects(versions, '2026-11-05'), { overwrite: false, dropped: ['2026-11-06'] });
  assert.deepEqual(goalChangeEffects(versions, '2026-11-06'), { overwrite: true, dropped: [] });
  assert.deepEqual(goalChangeEffects(versions, '2026-11-01'), { overwrite: true, dropped: ['2026-11-06'] });
  assert.throws(() => validateGoalVersion(version('2026-11-01', 0), 'COUNT'), violation('INVALID_GOAL'));
});

test('moving the start date keeps the goal that applies on the new start', () => {
  const versions = [version('2026-10-01', 300), version('2026-11-03', 500), version('2026-11-06', 800)];
  assert.deepEqual(rebaseGoalVersions(versions, '2026-09-20'), { dropped: [], moved: { from: '2026-10-01', to: '2026-09-20' } });
  assert.deepEqual(rebaseGoalVersions(versions, '2026-11-05'), { dropped: ['2026-10-01'], moved: { from: '2026-11-03', to: '2026-11-05' } });
  assert.deepEqual(rebaseGoalVersions(versions, '2026-11-03'), { dropped: ['2026-10-01'], moved: null });
  assert.deepEqual(rebaseGoalVersions(versions, '2026-10-01'), { dropped: [], moved: null });
});

test('task definitions are validated by kind and trimmed', () => {
  const countDef = {
    kind: 'COUNT', name: ' 念佛 ', unit: ' 声 ', scriptureId: null, fixedChapterId: null,
    baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null,
  };
  const seqDef = { ...countDef, kind: 'SEQUENTIAL', name: '法华经', unit: null, scriptureId: 'S', baselineBooks: 5, baselineProgress: 3 };
  assert.deepEqual(validateTaskDefinition(countDef, null), { ...countDef, name: '念佛', unit: '声' });
  assert.deepEqual(validateTaskDefinition(seqDef, 8), seqDef);
  validateTaskDefinition({ ...countDef, scriptureId: 'S', fixedChapterId: 'C3' }, 8);
  const rejects = (definition, chapterCount, code) =>
    assert.throws(() => validateTaskDefinition(definition, chapterCount), violation(code), code);
  rejects({ ...countDef, name: '  ' }, null, 'EMPTY_NAME');
  rejects({ ...countDef, unit: ' ' }, null, 'EMPTY_UNIT');
  rejects({ ...countDef, unit: null }, null, 'EMPTY_UNIT');
  rejects({ ...countDef, longGoal: 0 }, null, 'INVALID_LONG_GOAL');
  rejects({ ...countDef, baselineQuantity: -1 }, null, 'INVALID_BASELINE');
  rejects({ ...countDef, baselineQuantity: 1.5 }, null, 'INVALID_BASELINE');
  rejects({ ...countDef, scriptureId: 'S' }, null, 'INCOMPLETE_FIXED_CHAPTER');
  rejects({ ...countDef, baselineBooks: 1 }, null, 'FIELD_NOT_ALLOWED');
  rejects({ ...seqDef, scriptureId: null }, null, 'MISSING_SCRIPTURE');
  rejects({ ...seqDef, unit: '品' }, 8, 'FIELD_NOT_ALLOWED');
  rejects({ ...seqDef, baselineProgress: 8 }, 8, 'BASELINE_PROGRESS_OUT_OF_RANGE');
});

test('start dates must be real and not in the future', () => {
  checkStartDate('2026-11-05', '2026-11-05');
  assert.throws(() => checkStartDate('2026-02-30', '2026-11-05'), violation('INVALID_DATE'));
  assert.throws(() => checkStartDate('2026-11-06', '2026-11-05'), violation('FUTURE_DATE'));
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/daily-rules.test.mjs`
Expected: FAIL，报 `goalChangeEffects` / `checkStartDate` 等导出不存在（`SyntaxError: The requested module ... does not provide an export named`）。

- [ ] **Step 3: 目标版本规则**

In `entry/src/main/ets/domain/Goals.ts` replace

```ts
import { isValidLocalDate, type LocalDate } from './LocalDate';
```

with

```ts
import { isValidLocalDate, type LocalDate } from './LocalDate';
import { RuleViolation } from './DailyRecord';
```

Replace the whole `validateGoalVersion` function with:

```ts
export function validateGoalVersion(version: GoalVersion, kind: 'COUNT' | 'SEQUENTIAL'): void {
  if (!isValidLocalDate(version.effectiveFrom)) throw new RuleViolation('INVALID_GOAL', 'Invalid effectiveFrom');
  const target = version.dailyTarget;
  if (target !== null && (!Number.isSafeInteger(target) || target < 1)) {
    throw new RuleViolation('INVALID_GOAL', 'Daily target must be a positive integer or null');
  }
  if (version.subtasks.length === 0) return;
  if (kind !== 'COUNT') throw new RuleViolation('INVALID_GOAL', 'Only COUNT tasks can have subtasks');
  if (target === null) throw new RuleViolation('INVALID_GOAL', 'Subtasks require a daily target');
  const keys = new Set<string>();
  let sum = 0;
  for (const subtask of version.subtasks) {
    if (subtask.key.trim() === '' || keys.has(subtask.key)) throw new RuleViolation('INVALID_GOAL', 'Subtask keys must be unique and non-empty');
    if (subtask.name.trim() === '') throw new RuleViolation('INVALID_GOAL', 'Subtask name must be non-empty');
    if (!Number.isSafeInteger(subtask.target) || subtask.target < 1) throw new RuleViolation('INVALID_GOAL', 'Subtask target must be a positive integer');
    keys.add(subtask.key);
    sum += subtask.target;
  }
  if (sum !== target) throw new RuleViolation('INVALID_GOAL', 'Subtask targets must add up to the daily target');
}
```

Append to `entry/src/main/ets/domain/Goals.ts`:

```ts
export interface GoalChange {
  overwrite: boolean;   // 同一生效日已有版本：覆盖它
  dropped: LocalDate[]; // 更晚、尚未生效的版本：以这次修改为准删除
}

/** 在 effectiveFrom 设定新目标时，已有版本怎样处理：同日覆盖，更晚的删除，最后一次修改为准。 */
export function goalChangeEffects(versions: GoalVersion[], effectiveFrom: LocalDate): GoalChange {
  const change: GoalChange = {
    overwrite: versions.some((version: GoalVersion): boolean => version.effectiveFrom === effectiveFrom),
    dropped: versions
      .filter((version: GoalVersion): boolean => version.effectiveFrom > effectiveFrom)
      .map((version: GoalVersion): LocalDate => version.effectiveFrom),
  };
  return change;
}

export interface GoalMove {
  from: LocalDate;
  to: LocalDate;
}

export interface GoalRebase {
  dropped: LocalDate[];    // 早于新开始日期、不再适用于任何日期的版本
  moved: GoalMove | null;  // 移到新开始日期的那一版；已在新开始日期时为 null
}

/**
 * 开始日期改为 newActiveFrom 后目标版本的去留。提前：首个版本移到新开始日期。
 * 推后：新开始日期当天生效的那一版移到新开始日期，更早的版本不再适用于任何日期，删除。
 * versions 至少有一版（任务创建时即建首个版本）。
 */
export function rebaseGoalVersions(versions: GoalVersion[], newActiveFrom: LocalDate): GoalRebase {
  if (versions.length === 0) throw new Error('A task always has at least one goal version');
  let first = versions[0];
  for (const version of versions) {
    if (version.effectiveFrom < first.effectiveFrom) first = version;
  }
  const kept = goalOn(versions, newActiveFrom) ?? first;
  const rebase: GoalRebase = {
    dropped: versions
      .filter((version: GoalVersion): boolean => version.effectiveFrom < kept.effectiveFrom)
      .map((version: GoalVersion): LocalDate => version.effectiveFrom)
      .sort(),
    moved: kept.effectiveFrom === newActiveFrom ? null : { from: kept.effectiveFrom, to: newActiveFrom },
  };
  return rebase;
}
```

- [ ] **Step 4: 任务定义与开始日期规则**

In `entry/src/main/ets/domain/TaskRules.ts` replace

```ts
/**
 * 任务生命周期：开始日期调整、归档与删除的前置条件。
 * lastRecordDate / firstRecordDate 为该任务已有日记录的最晚 / 最早日期，没有记录时为 null。
 */
import { isValidLocalDate, type LocalDate } from './LocalDate';
import { RuleViolation, type TaskWindow } from './DailyRecord';
```

with

```ts
/**
 * 任务定义的校验，以及开始日期、归档与删除的前置条件。
 * lastRecordDate / firstRecordDate 为该任务已有日记录的最晚 / 最早日期，没有记录时为 null。
 */
import { isValidLocalDate, type LocalDate } from './LocalDate';
import { RuleViolation, type TaskKind, type TaskWindow } from './DailyRecord';

/** 任务创建后的资料，字段与 task 表一一对应。 */
export interface TaskDefinition {
  kind: TaskKind;
  name: string;
  unit: string | null;           // 数量任务必填；顺序任务为 null，单位取自经典
  scriptureId: string | null;    // 顺序任务必填；固定品与 fixedChapterId 同时填写
  fixedChapterId: string | null;
  baselineQuantity: number;      // 数量任务：开始日期之前的累计量
  baselineBooks: number;         // 顺序任务：已完成部数
  baselineProgress: number;      // 顺序任务：当前一轮已读段数，0 ≤ P < 段数
  longGoal: number | null;       // 数量任务按自身单位，顺序任务按完整部数
}

function isCount(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

function trimmed(definition: TaskDefinition, name: string, unit: string | null): TaskDefinition {
  const copy: TaskDefinition = {
    kind: definition.kind,
    name: name,
    unit: unit,
    scriptureId: definition.scriptureId,
    fixedChapterId: definition.fixedChapterId,
    baselineQuantity: definition.baselineQuantity,
    baselineBooks: definition.baselineBooks,
    baselineProgress: definition.baselineProgress,
    longGoal: definition.longGoal,
  };
  return copy;
}

/** 校验任务资料并返回去掉首尾空白后的副本。chapterCount 为所选经典的段数，没有经典时为 null。 */
export function validateTaskDefinition(definition: TaskDefinition, chapterCount: number | null): TaskDefinition {
  const name = definition.name.trim();
  if (name === '') throw new RuleViolation('EMPTY_NAME', 'Task name is required');
  const longGoal = definition.longGoal;
  if (longGoal !== null && (!Number.isSafeInteger(longGoal) || longGoal < 1)) {
    throw new RuleViolation('INVALID_LONG_GOAL', 'Long-term goal must be a positive integer or empty');
  }
  if (!isCount(definition.baselineQuantity) || !isCount(definition.baselineBooks) || !isCount(definition.baselineProgress)) {
    throw new RuleViolation('INVALID_BASELINE', 'Baseline values must be non-negative integers');
  }
  if (definition.kind === 'SEQUENTIAL') {
    if (definition.scriptureId === null || chapterCount === null) {
      throw new RuleViolation('MISSING_SCRIPTURE', 'Sequential tasks need a scripture');
    }
    if (definition.unit !== null || definition.fixedChapterId !== null || definition.baselineQuantity !== 0) {
      throw new RuleViolation('FIELD_NOT_ALLOWED', 'Sequential tasks take the unit from the scripture and have no fixed chapter or quantity baseline');
    }
    if (definition.baselineProgress >= chapterCount) {
      throw new RuleViolation('BASELINE_PROGRESS_OUT_OF_RANGE', 'Progress in the current round must be less than the chapter count');
    }
    return trimmed(definition, name, null);
  }
  const unit = (definition.unit ?? '').trim();
  if (unit === '') throw new RuleViolation('EMPTY_UNIT', 'Count tasks need a unit');
  if ((definition.scriptureId === null) !== (definition.fixedChapterId === null)) {
    throw new RuleViolation('INCOMPLETE_FIXED_CHAPTER', 'A fixed chapter needs both the scripture and the chapter');
  }
  if (definition.baselineBooks !== 0 || definition.baselineProgress !== 0) {
    throw new RuleViolation('FIELD_NOT_ALLOWED', 'Count tasks have no sequential baseline');
  }
  return trimmed(definition, name, unit);
}

/** 开始日期须是真实日期且不晚于今天（修习日）。 */
export function checkStartDate(date: LocalDate, today: LocalDate): void {
  if (!isValidLocalDate(date)) throw new RuleViolation('INVALID_DATE', `Invalid date: ${date}`);
  if (date > today) throw new RuleViolation('FUTURE_DATE', 'Start date cannot be in the future');
}
```

In the comment above `checkActiveFromChange` replace

```ts
 * 调整时服务层须同时把首个目标版本的生效日改为新的开始日期，并提示基线含义随之改变：
```

with

```ts
 * 调整时服务层在同一事务内按 rebaseGoalVersions 调整目标版本（提前移首版，推后保留新开始日当天生效的版本），
 * 并提示基线含义随之改变：
```

In `checkActiveFromChange` replace

```ts
  if (!isValidLocalDate(newActiveFrom)) throw new RuleViolation('INVALID_DATE', `Invalid date: ${newActiveFrom}`);
  if (newActiveFrom > today) throw new RuleViolation('FUTURE_DATE', 'Start date cannot be in the future');
```

with

```ts
  checkStartDate(newActiveFrom, today);
```

- [ ] **Step 5: 运行，确认通过**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/daily-rules.test.mjs`
Expected: 全部 PASS（新增 4 项）。

- [ ] **Step 6: 快速检查**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick`
Expected: `ℹ pass 78`、`ℹ fail 0`、`==> check.ps1 passed`

- [ ] **Step 7: Commit**

```bash
git add entry/src/main/ets/domain/Goals.ts entry/src/main/ets/domain/TaskRules.ts tests/daily-rules.test.mjs
git commit -m "新增任务定义校验、开始日期与目标版本调整规则"
```

---

### Task 2: 经典结构与日界取值规则

**Files:**
- Create: `entry/src/main/ets/domain/Scripture.ts`
- Modify: `entry/src/main/ets/domain/LocalDate.ts`
- Test: `tests/scripture-rules.test.mjs`、`tests/local-date.test.mjs`

- [ ] **Step 1: 写失败的测试**

Create `tests/scripture-rules.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkStructureChange, defaultChapterTitles, structureChanged, validateScriptureSpec
} from '../entry/src/main/ets/domain/Scripture.ts';
import { MAX_CHAPTERS } from '../entry/src/main/ets/domain/Sequential.ts';

const violation = code => error => error.code === code;
const spec = (count, unit = '品') => ({ title: '法华经', segmentUnit: unit, chapterTitles: defaultChapterTitles(count, unit) });

test('default chapter titles follow the segment unit', () => {
  assert.deepEqual(defaultChapterTitles(3, '卷'), ['第1卷', '第2卷', '第3卷']);
  assert.throws(() => defaultChapterTitles(0, '品'), violation('INVALID_CHAPTER_COUNT'));
  assert.throws(() => defaultChapterTitles(MAX_CHAPTERS + 1, '品'), violation('INVALID_CHAPTER_COUNT'));
});

test('a scripture needs a title, a unit and a name for every chapter', () => {
  assert.deepEqual(
    validateScriptureSpec({ title: ' 金刚经 ', segmentUnit: ' 分 ', chapterTitles: [' 法会因由分 '] }),
    { title: '金刚经', segmentUnit: '分', chapterTitles: ['法会因由分'] });
  assert.throws(() => validateScriptureSpec({ ...spec(2), title: ' ' }), violation('EMPTY_TITLE'));
  assert.throws(() => validateScriptureSpec({ ...spec(2), segmentUnit: '' }), violation('EMPTY_UNIT'));
  assert.throws(() => validateScriptureSpec({ ...spec(2), chapterTitles: [] }), violation('INVALID_CHAPTER_COUNT'));
  assert.throws(() => validateScriptureSpec({ ...spec(2), chapterTitles: ['第1品', ' '] }), violation('EMPTY_CHAPTER_TITLE'));
});

test('a referenced scripture keeps its unit and chapter count', () => {
  const renamed = { ...spec(8), title: '妙法莲华经', chapterTitles: spec(8).chapterTitles.map(title => `${title}·改`) };
  assert.equal(structureChanged(spec(8), renamed), false);
  checkStructureChange(spec(8), renamed, true);
  assert.equal(structureChanged(spec(8), spec(7)), true);
  assert.equal(structureChanged(spec(8), spec(8, '卷')), true);
  assert.throws(() => checkStructureChange(spec(8), spec(7), true), violation('SCRIPTURE_LOCKED'));
  assert.throws(() => checkStructureChange(spec(8), spec(8, '卷'), true), violation('SCRIPTURE_LOCKED'));
  checkStructureChange(spec(8), spec(7), false);
});
```

In `tests/local-date.test.mjs` replace

```js
import { isValidLocalDate, addDays, practiceDate, DEFAULT_DAY_START_HOUR } from '../entry/src/main/ets/domain/LocalDate.ts';
```

with

```js
import {
  isValidLocalDate, addDays, practiceDate, isValidDayStartHour, DEFAULT_DAY_START_HOUR, DAY_START_HOUR_MAX
} from '../entry/src/main/ets/domain/LocalDate.ts';
```

and append:

```js
test('a day start hour is a whole hour from 0 to the maximum', () => {
  for (const hour of [0, DEFAULT_DAY_START_HOUR, DAY_START_HOUR_MAX]) assert.equal(isValidDayStartHour(hour), true, String(hour));
  for (const hour of [-1, DAY_START_HOUR_MAX + 1, 2.5, Number.NaN]) assert.equal(isValidDayStartHour(hour), false, String(hour));
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/scripture-rules.test.mjs tests/local-date.test.mjs`
Expected: FAIL（`Scripture.ts` 不存在；`isValidDayStartHour` 不是导出）。

- [ ] **Step 3: 经典规则**

Create `entry/src/main/ets/domain/Scripture.ts`:

```ts
/**
 * 经典结构规则：名称、分段单位与各段名称的校验，默认段名，以及被引用后的结构锁定（ADR-008）。
 */
import { RuleViolation } from './DailyRecord';
import { MAX_CHAPTERS } from './Sequential';

/** 经典的可编辑内容；chapterTitles 依次为第1～N段的名称，长度即段数。 */
export interface ScriptureSpec {
  title: string;
  segmentUnit: string;
  chapterTitles: string[];
}

function checkChapterCount(count: number): void {
  if (!Number.isSafeInteger(count) || count < 1 || count > MAX_CHAPTERS) {
    throw new RuleViolation('INVALID_CHAPTER_COUNT', `Chapter count must be an integer in 1..${MAX_CHAPTERS}`);
  }
}

/** 新建经典时自动生成的段名：第1品、第2品……，单位取该经典的分段单位。 */
export function defaultChapterTitles(chapterCount: number, segmentUnit: string): string[] {
  checkChapterCount(chapterCount);
  const titles: string[] = [];
  for (let ordinal = 1; ordinal <= chapterCount; ordinal++) titles.push(`第${ordinal}${segmentUnit.trim()}`);
  return titles;
}

/** 校验并返回去掉首尾空白后的副本。 */
export function validateScriptureSpec(spec: ScriptureSpec): ScriptureSpec {
  const title = spec.title.trim();
  if (title === '') throw new RuleViolation('EMPTY_TITLE', 'Scripture title is required');
  const segmentUnit = spec.segmentUnit.trim();
  if (segmentUnit === '') throw new RuleViolation('EMPTY_UNIT', 'Segment unit is required');
  checkChapterCount(spec.chapterTitles.length);
  const chapterTitles = spec.chapterTitles.map((chapter: string): string => chapter.trim());
  if (chapterTitles.some((chapter: string): boolean => chapter === '')) {
    throw new RuleViolation('EMPTY_CHAPTER_TITLE', 'Every chapter needs a title');
  }
  const valid: ScriptureSpec = { title: title, segmentUnit: segmentUnit, chapterTitles: chapterTitles };
  return valid;
}

/** 段数或分段单位是否改变；只改名称不算。段的顺序由序号决定，编辑不提供重排。 */
export function structureChanged(current: ScriptureSpec, next: ScriptureSpec): boolean {
  return current.segmentUnit !== next.segmentUnit || current.chapterTitles.length !== next.chapterTitles.length;
}

/** 已被任务或自由选品引用的经典只能改名称；需要不同结构就另建经典。 */
export function checkStructureChange(current: ScriptureSpec, next: ScriptureSpec, referenced: boolean): void {
  if (referenced && structureChanged(current, next)) {
    throw new RuleViolation('SCRIPTURE_LOCKED', 'A referenced scripture can only be renamed');
  }
}
```

- [ ] **Step 4: 日界取值**

In `entry/src/main/ets/domain/LocalDate.ts` add after `export const DAY_START_HOUR_MAX = 6;`:

```ts

/** 日界时间须是 0..DAY_START_HOUR_MAX 的整点。 */
export function isValidDayStartHour(hour: number): boolean {
  return Number.isInteger(hour) && hour >= 0 && hour <= DAY_START_HOUR_MAX;
}
```

and in `practiceDate` replace

```ts
  if (!Number.isInteger(dayStartHour) || dayStartHour < 0 || dayStartHour > DAY_START_HOUR_MAX) {
    throw new Error('Invalid day start hour');
  }
```

with

```ts
  if (!isValidDayStartHour(dayStartHour)) throw new Error('Invalid day start hour');
```

- [ ] **Step 5: 运行，确认通过**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/scripture-rules.test.mjs tests/local-date.test.mjs`
Expected: 全部 PASS。

- [ ] **Step 6: 快速检查**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick`
Expected: `ℹ pass 82`、`ℹ fail 0`、`==> check.ps1 passed`

- [ ] **Step 7: Commit**

```bash
git add entry/src/main/ets/domain/Scripture.ts entry/src/main/ets/domain/LocalDate.ts tests/scripture-rules.test.mjs tests/local-date.test.mjs
git commit -m "新增经典结构规则与日界取值校验"
```

---

### Task 3: 时钟端口与设置服务

**Files:**
- Create: `entry/src/main/ets/application/Clock.ts`、`entry/src/main/ets/application/SettingsService.ts`
- Create: `tests/support/fixture.mjs`
- Test: `tests/settings-service.test.mjs`

- [ ] **Step 1: 测试装配**

Create `tests/support/fixture.mjs`:

```js
// 服务测试的公共装配：预备好的真实 SQLite 数据库、按序编号的 ID、固定的本地时钟。
import { prepareDatabase } from '../../entry/src/main/ets/application/DatabaseSetup.ts';
import { openNodeDatabase } from './node-sql.mjs';

export function sequenceIds(prefix = 'id') {
  let count = 0;
  return { next: () => `${prefix}-${++count}` };
}

// 默认 2026-11-05 10:00；测试可改 clock.local 模拟换日。
export function fixedClock(local = { year: 2026, month: 11, day: 5, hour: 10 }) {
  return {
    local,
    localNow() {
      return this.local;
    },
    epochMs() {
      return 1000;
    },
  };
}

export async function openPreparedDatabase(path = ':memory:') {
  const db = openNodeDatabase(path);
  await prepareDatabase(db, sequenceIds('dataset'));
  return db;
}
```

- [ ] **Step 2: 写失败的测试**

Create `tests/settings-service.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SettingsService, DEFAULT_ONE_HAND_MODE } from '../entry/src/main/ets/application/SettingsService.ts';
import { DEFAULT_DAY_START_HOUR, DAY_START_HOUR_MAX } from '../entry/src/main/ets/domain/LocalDate.ts';
import { fixedClock, openPreparedDatabase } from './support/fixture.mjs';

const violation = code => error => error.code === code;

async function open(local) {
  const db = await openPreparedDatabase();
  return { db, settings: new SettingsService(db, fixedClock(local)) };
}

test('settings use their defaults until the user sets them', async () => {
  const { settings } = await open();
  assert.deepEqual(await settings.getSettings(), { dayStartHour: DEFAULT_DAY_START_HOUR, oneHandMode: DEFAULT_ONE_HAND_MODE });
});

test('settings are saved, overwritten and kept after reopening the database', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'nianji-settings-'));
  const path = join(dir, 'nianji.db');
  try {
    const first = await openPreparedDatabase(path);
    const settings = new SettingsService(first, fixedClock());
    await settings.setDayStartHour(5);
    await settings.setDayStartHour(4);
    await settings.setOneHandMode('FOLLOW_GRIP');
    first.close();
    const reopened = await openPreparedDatabase(path);
    assert.deepEqual(await new SettingsService(reopened, fixedClock()).getSettings(), { dayStartHour: 4, oneHandMode: 'FOLLOW_GRIP' });
    assert.deepEqual(
      await reopened.query("SELECT COUNT(*) AS n FROM app_meta WHERE key IN ('day_start_hour', 'one_hand_mode')"), [{ n: 2 }]);
    reopened.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the day start hour must be a whole hour within range', async () => {
  const { settings } = await open();
  for (const bad of [-1, DAY_START_HOUR_MAX + 1, 2.5]) {
    await assert.rejects(settings.setDayStartHour(bad), violation('INVALID_DAY_START_HOUR'), String(bad));
  }
  assert.equal((await settings.getSettings()).dayStartHour, DEFAULT_DAY_START_HOUR);
});

test('corrupt stored settings are reported instead of falling back to defaults', async () => {
  const { db, settings } = await open();
  await db.run("INSERT INTO app_meta(key, value) VALUES ('day_start_hour', '9')");
  await assert.rejects(settings.getSettings(), /day_start_hour/);
  await db.run("UPDATE app_meta SET value = '3' WHERE key = 'day_start_hour'");
  await db.run("INSERT INTO app_meta(key, value) VALUES ('one_hand_mode', 'SIDEWAYS')");
  await assert.rejects(settings.getSettings(), /one_hand_mode/);
});

test('today follows the day start hour', async () => {
  const { settings } = await open({ year: 2026, month: 11, day: 6, hour: 4 });
  assert.equal(await settings.today(), '2026-11-06');
  await settings.setDayStartHour(5);
  assert.equal(await settings.today(), '2026-11-05');
});
```

- [ ] **Step 3: 运行，确认失败**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/settings-service.test.mjs`
Expected: FAIL（`SettingsService.ts` 不存在）。

- [ ] **Step 4: 时钟端口**

Create `entry/src/main/ets/application/Clock.ts`:

```ts
/** 时钟端口：设备上由平台实现，测试用固定值。 */
import type { LocalClock } from '../domain/LocalDate';

export interface Clock {
  /** 设备本地时区的时钟读数，用于求修习日。 */
  localNow(): LocalClock;
  /** 当前毫秒时间戳，只写入审计字段 created_at_ms / updated_at_ms。 */
  epochMs(): number;
}
```

- [ ] **Step 5: 设置服务**

Create `entry/src/main/ets/application/SettingsService.ts`:

```ts
/**
 * 用户设置（日界时间、单手操作方式）的唯一写者，并按日界时间求“今天”是哪个修习日。
 * 设置存于 app_meta；缺行取默认值，存了非法值视为数据损坏而报错，不静默回落。
 */
import { RuleViolation } from '../domain/DailyRecord';
import {
  DAY_START_HOUR_MAX, DEFAULT_DAY_START_HOUR, isValidDayStartHour, practiceDate, type LocalDate
} from '../domain/LocalDate';
import type { Clock } from './Clock';
import type { SqlDatabase, SqlExecutor } from './SqlPort';

/** 跟随握姿／固定右手／固定左手。 */
export type OneHandMode = 'FOLLOW_GRIP' | 'FIXED_RIGHT' | 'FIXED_LEFT';
export const DEFAULT_ONE_HAND_MODE: OneHandMode = 'FIXED_RIGHT';

export interface Settings {
  dayStartHour: number;
  oneHandMode: OneHandMode;
}

const DAY_START_KEY: string = 'day_start_hour';
const ONE_HAND_KEY: string = 'one_hand_mode';

function isOneHandMode(value: string): boolean {
  return value === 'FOLLOW_GRIP' || value === 'FIXED_RIGHT' || value === 'FIXED_LEFT';
}

async function readMeta(sql: SqlExecutor, key: string): Promise<string | null> {
  const rows = await sql.query('SELECT value FROM app_meta WHERE key = ?', [key]);
  return rows.length === 0 ? null : String(rows[0]['value']);
}

// 先 UPDATE，没有该行再 INSERT；不用 REPLACE（见技术设计“事务与幂等”）。
async function writeMeta(db: SqlDatabase, key: string, value: string): Promise<void> {
  await db.transaction(async (tx): Promise<void> => {
    const changed = await tx.update('UPDATE app_meta SET value = ? WHERE key = ?', [value, key]);
    if (changed === 0) await tx.run('INSERT INTO app_meta(key, value) VALUES (?, ?)', [key, value]);
  });
}

export class SettingsService {
  private readonly db: SqlDatabase;
  private readonly clock: Clock;

  constructor(db: SqlDatabase, clock: Clock) {
    this.db = db;
    this.clock = clock;
  }

  async getSettings(): Promise<Settings> {
    const hour = await readMeta(this.db, DAY_START_KEY);
    if (hour !== null && (!/^\d+$/.test(hour) || !isValidDayStartHour(Number(hour)))) {
      throw new Error(`Stored day_start_hour is invalid: ${hour}`);
    }
    const mode = await readMeta(this.db, ONE_HAND_KEY);
    if (mode !== null && !isOneHandMode(mode)) throw new Error(`Stored one_hand_mode is invalid: ${mode}`);
    const settings: Settings = {
      dayStartHour: hour === null ? DEFAULT_DAY_START_HOUR : Number(hour),
      oneHandMode: mode === null ? DEFAULT_ONE_HAND_MODE : mode as OneHandMode,
    };
    return settings;
  }

  /** 只影响之后的新记录；已有记录的日期不变。 */
  async setDayStartHour(hour: number): Promise<void> {
    if (!isValidDayStartHour(hour)) {
      throw new RuleViolation('INVALID_DAY_START_HOUR', `Day start hour must be a whole hour in 0..${DAY_START_HOUR_MAX}`);
    }
    await writeMeta(this.db, DAY_START_KEY, String(hour));
  }

  async setOneHandMode(mode: OneHandMode): Promise<void> {
    await writeMeta(this.db, ONE_HAND_KEY, mode);
  }

  /** 当前时刻属于哪个修习日。 */
  async today(): Promise<LocalDate> {
    const settings = await this.getSettings();
    return practiceDate(this.clock.localNow(), settings.dayStartHour);
  }
}
```

- [ ] **Step 6: 运行，确认通过**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/settings-service.test.mjs`
Expected: 5 项 PASS。

- [ ] **Step 7: 快速检查**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick`
Expected: `ℹ pass 87`、`ℹ fail 0`、`==> check.ps1 passed`（分层检查同时确认 `application/` 未导入平台模块）

- [ ] **Step 8: Commit**

```bash
git add entry/src/main/ets/application/Clock.ts entry/src/main/ets/application/SettingsService.ts tests/support/fixture.mjs tests/settings-service.test.mjs
git commit -m "新增时钟端口与设置服务"
```

---

### Task 4: 经典仓储与经典服务

**Files:**
- Create: `entry/src/main/ets/application/ScriptureRepository.ts`、`entry/src/main/ets/application/ScriptureService.ts`
- Modify: `tests/support/fixture.mjs`
- Test: `tests/scripture-service.test.mjs`

- [ ] **Step 1: 装配加入经典服务**

In `tests/support/fixture.mjs` replace

```js
import { prepareDatabase } from '../../entry/src/main/ets/application/DatabaseSetup.ts';
import { openNodeDatabase } from './node-sql.mjs';
```

with

```js
import { prepareDatabase } from '../../entry/src/main/ets/application/DatabaseSetup.ts';
import { ScriptureService } from '../../entry/src/main/ets/application/ScriptureService.ts';
import { SettingsService } from '../../entry/src/main/ets/application/SettingsService.ts';
import { openNodeDatabase } from './node-sql.mjs';
```

and append:

```js
export async function openServices(local) {
  const db = await openPreparedDatabase();
  const ids = sequenceIds();
  const clock = fixedClock(local);
  const settings = new SettingsService(db, clock);
  return { db, ids, clock, settings, scriptures: new ScriptureService(db, ids, clock) };
}
```

- [ ] **Step 2: 写失败的测试**

Create `tests/scripture-service.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultChapterTitles } from '../entry/src/main/ets/domain/Scripture.ts';
import { openServices } from './support/fixture.mjs';

const violation = code => error => error.code === code;
const spec = (count, unit = '品', title = '法华经') => ({ title, segmentUnit: unit, chapterTitles: defaultChapterTitles(count, unit) });
const titles = view => view.scripture.chapters.map(chapter => chapter.title);
const tableCount = async (db, table) => (await db.query(`SELECT COUNT(*) AS n FROM ${table}`))[0].n;
// 自由选品服务在计划 B3 实现；在那之前用 SQL 造一条引用。
const referenceByFreeDay = (db, scriptureId) => db.run(
  "INSERT INTO free_chapter_day(id, scripture_id, local_date, created_at_ms, updated_at_ms) VALUES ('F1', ?, '2026-11-05', 1, 1)",
  [scriptureId]);

test('a scripture is created with chapters 1..N named after its unit', async () => {
  const { scriptures } = await openServices();
  const id = await scriptures.createScripture(spec(3, '卷', ' 华严经 '));
  const view = await scriptures.getScripture(id);
  assert.equal(view.scripture.title, '华严经');
  assert.equal(view.scripture.segmentUnit, '卷');
  assert.deepEqual(view.scripture.chapters.map(chapter => chapter.ordinal), [1, 2, 3]);
  assert.deepEqual(titles(view), ['第1卷', '第2卷', '第3卷']);
  assert.equal(view.locked, false);
});

test('pasted chapter titles are kept', async () => {
  const { scriptures } = await openServices();
  const id = await scriptures.createScripture({ title: '金刚经', segmentUnit: '分', chapterTitles: ['法会因由分', '善现启请分'] });
  assert.deepEqual(titles(await scriptures.getScripture(id)), ['法会因由分', '善现启请分']);
});

test('an invalid scripture writes nothing', async () => {
  const { db, scriptures } = await openServices();
  await assert.rejects(scriptures.createScripture({ ...spec(2), chapterTitles: ['第1品', ''] }), violation('EMPTY_CHAPTER_TITLE'));
  assert.equal(await tableCount(db, 'scripture'), 0);
  assert.equal(await tableCount(db, 'scripture_chapter'), 0);
});

test('an unreferenced scripture can change its structure and keeps chapter ids', async () => {
  const { scriptures } = await openServices();
  const id = await scriptures.createScripture(spec(4));
  const before = (await scriptures.getScripture(id)).scripture;
  await scriptures.updateScripture(id, spec(2));
  await scriptures.updateScripture(id, { ...spec(3, '卷'), chapterTitles: ['甲', '乙', '丙'] });
  const after = (await scriptures.getScripture(id)).scripture;
  assert.equal(after.segmentUnit, '卷');
  assert.deepEqual(after.chapters.map(chapter => [chapter.ordinal, chapter.title]), [[1, '甲'], [2, '乙'], [3, '丙']]);
  assert.deepEqual(after.chapters.slice(0, 2).map(chapter => chapter.id), before.chapters.slice(0, 2).map(chapter => chapter.id));
  assert.equal(after.structureVersion, before.structureVersion + 2);
});

test('a scripture used by a free-chapter day can only be renamed', async () => {
  const { db, scriptures } = await openServices();
  const id = await scriptures.createScripture(spec(8));
  await referenceByFreeDay(db, id);
  const before = await scriptures.getScripture(id);
  assert.equal(before.locked, true);
  await assert.rejects(scriptures.updateScripture(id, spec(7)), violation('SCRIPTURE_LOCKED'));
  await assert.rejects(scriptures.updateScripture(id, spec(8, '卷')), violation('SCRIPTURE_LOCKED'));
  await scriptures.updateScripture(id, { ...spec(8, '品', '妙法莲华经'), chapterTitles: spec(8).chapterTitles.map(title => `${title}·改`) });
  const after = (await scriptures.getScripture(id)).scripture;
  assert.equal(after.title, '妙法莲华经');
  assert.equal(after.chapters.length, 8);
  assert.equal(after.chapters[0].title, '第1品·改');
  assert.equal(after.structureVersion, before.scripture.structureVersion);
});

test('scriptures are listed in creation order with their lock state', async () => {
  const { clock, db, scriptures } = await openServices();
  clock.epochMs = () => 2000;
  const first = await scriptures.createScripture(spec(2, '品', '甲经'));
  clock.epochMs = () => 1000; // 时钟回拨：审计时间不决定顺序
  const second = await scriptures.createScripture(spec(2, '品', '乙经'));
  await referenceByFreeDay(db, second);
  const listed = await scriptures.listScriptures();
  assert.deepEqual(listed.map(view => [view.scripture.id, view.locked]), [[first, false], [second, true]]);
  await assert.rejects(scriptures.getScripture('missing'), violation('SCRIPTURE_NOT_FOUND'));
});
```

- [ ] **Step 3: 运行，确认失败**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/scripture-service.test.mjs`
Expected: FAIL（`ScriptureService.ts` 不存在）。

- [ ] **Step 4: 经典仓储**

Create `entry/src/main/ets/application/ScriptureRepository.ts`:

```ts
/**
 * scripture 与 scripture_chapter 的读写。写函数只由 ScriptureService 模块调用。
 */
import type { ScriptureSpec } from '../domain/Scripture';
import type { SqlExecutor, SqlRow } from './SqlPort';

export interface ChapterRecord {
  id: string;
  ordinal: number;
  title: string;
}

export interface ScriptureRecord {
  id: string;
  title: string;
  segmentUnit: string;
  structureVersion: number;
  chapters: ChapterRecord[]; // 按序号 1～N 排列
}

export function specOf(scripture: ScriptureRecord): ScriptureSpec {
  const spec: ScriptureSpec = {
    title: scripture.title,
    segmentUnit: scripture.segmentUnit,
    chapterTitles: scripture.chapters.map((chapter: ChapterRecord): string => chapter.title),
  };
  return spec;
}

function toChapter(row: SqlRow): ChapterRecord {
  const chapter: ChapterRecord = { id: String(row['id']), ordinal: Number(row['ordinal']), title: String(row['title']) };
  return chapter;
}

export async function findScripture(sql: SqlExecutor, id: string): Promise<ScriptureRecord | null> {
  const rows = await sql.query('SELECT id, title, segment_unit, structure_version FROM scripture WHERE id = ?', [id]);
  if (rows.length === 0) return null;
  const chapters = await sql.query('SELECT id, ordinal, title FROM scripture_chapter WHERE scripture_id = ? ORDER BY ordinal', [id]);
  const scripture: ScriptureRecord = {
    id: String(rows[0]['id']),
    title: String(rows[0]['title']),
    segmentUnit: String(rows[0]['segment_unit']),
    structureVersion: Number(rows[0]['structure_version']),
    chapters: chapters.map(toChapter),
  };
  return scripture;
}

/** 按插入先后排列；created_at_ms 只用于审计，不参与排序。 */
export async function listScriptureIds(sql: SqlExecutor): Promise<string[]> {
  const rows = await sql.query('SELECT id FROM scripture ORDER BY rowid');
  return rows.map((row: SqlRow): string => String(row['id']));
}

/** 被任务（顺序或固定品）或自由选品引用即为已引用。 */
export async function isScriptureReferenced(sql: SqlExecutor, id: string): Promise<boolean> {
  const rows = await sql.query(
    'SELECT EXISTS (SELECT 1 FROM task WHERE scripture_id = ?) OR EXISTS (SELECT 1 FROM free_chapter_day WHERE scripture_id = ?) AS referenced',
    [id, id]);
  return Number(rows[0]['referenced']) === 1;
}

export async function insertScripture(sql: SqlExecutor, id: string, spec: ScriptureSpec, nowMs: number): Promise<void> {
  await sql.run(
    'INSERT INTO scripture(id, title, segment_unit, chapter_count, created_at_ms) VALUES (?, ?, ?, ?, ?)',
    [id, spec.title, spec.segmentUnit, spec.chapterTitles.length, nowMs]);
}

export async function updateScriptureRow(sql: SqlExecutor, id: string, spec: ScriptureSpec, structureVersion: number): Promise<void> {
  await sql.run(
    'UPDATE scripture SET title = ?, segment_unit = ?, chapter_count = ?, structure_version = ? WHERE id = ?',
    [spec.title, spec.segmentUnit, spec.chapterTitles.length, structureVersion, id]);
}

export async function insertChapter(sql: SqlExecutor, id: string, scriptureId: string, ordinal: number, title: string): Promise<void> {
  await sql.run('INSERT INTO scripture_chapter(id, scripture_id, ordinal, title) VALUES (?, ?, ?, ?)', [id, scriptureId, ordinal, title]);
}

export async function renameChapter(sql: SqlExecutor, id: string, title: string): Promise<void> {
  await sql.run('UPDATE scripture_chapter SET title = ? WHERE id = ?', [title, id]);
}

export async function deleteChapter(sql: SqlExecutor, id: string): Promise<void> {
  await sql.run('DELETE FROM scripture_chapter WHERE id = ?', [id]);
}
```

- [ ] **Step 5: 经典服务**

Create `entry/src/main/ets/application/ScriptureService.ts`:

```ts
/**
 * 经典与分段的唯一写者。被任务或自由选品引用后只能改名称（ADR-008）。
 * createScriptureIn 供 TaskService 在创建顺序任务的同一事务内当场新建经典，规则与这里相同。
 */
import { RuleViolation } from '../domain/DailyRecord';
import {
  checkStructureChange, structureChanged, validateScriptureSpec, type ScriptureSpec
} from '../domain/Scripture';
import type { Clock } from './Clock';
import type { IdGenerator } from './Ids';
import {
  deleteChapter, findScripture, insertChapter, insertScripture, isScriptureReferenced, listScriptureIds, renameChapter,
  specOf, updateScriptureRow, type ChapterRecord, type ScriptureRecord
} from './ScriptureRepository';
import type { SqlDatabase, SqlExecutor } from './SqlPort';

export interface ScriptureView {
  scripture: ScriptureRecord;
  locked: boolean; // 已被引用：段数与分段单位不可再改
}

export async function requireScripture(sql: SqlExecutor, id: string): Promise<ScriptureRecord> {
  const scripture = await findScripture(sql, id);
  if (scripture === null) throw new RuleViolation('SCRIPTURE_NOT_FOUND', `Scripture ${id} does not exist`);
  return scripture;
}

/** 在调用方的事务内新建经典及全部分段。 */
export async function createScriptureIn(tx: SqlExecutor, ids: IdGenerator, spec: ScriptureSpec, nowMs: number): Promise<ScriptureRecord> {
  const valid = validateScriptureSpec(spec);
  const id = ids.next();
  await insertScripture(tx, id, valid, nowMs);
  const chapters: ChapterRecord[] = [];
  for (let index = 0; index < valid.chapterTitles.length; index++) {
    const chapter: ChapterRecord = { id: ids.next(), ordinal: index + 1, title: valid.chapterTitles[index] };
    await insertChapter(tx, chapter.id, id, chapter.ordinal, chapter.title);
    chapters.push(chapter);
  }
  const created: ScriptureRecord = { id: id, title: valid.title, segmentUnit: valid.segmentUnit, structureVersion: 1, chapters: chapters };
  return created;
}

export class ScriptureService {
  private readonly db: SqlDatabase;
  private readonly ids: IdGenerator;
  private readonly clock: Clock;

  constructor(db: SqlDatabase, ids: IdGenerator, clock: Clock) {
    this.db = db;
    this.ids = ids;
    this.clock = clock;
  }

  async createScripture(spec: ScriptureSpec): Promise<string> {
    const nowMs = this.clock.epochMs();
    return this.db.transaction(async (tx): Promise<string> => (await createScriptureIn(tx, this.ids, spec, nowMs)).id);
  }

  /**
   * 整体保存编辑页内容。未被引用时可改段数与分段单位（structure_version 加1），
   * 多出的段删除、新增的段追加，保留的段沿用原 id；被引用后只能改名称。
   */
  async updateScripture(id: string, spec: ScriptureSpec): Promise<void> {
    await this.db.transaction(async (tx): Promise<void> => {
      const current = await requireScripture(tx, id);
      const next = validateScriptureSpec(spec);
      const before = specOf(current);
      checkStructureChange(before, next, await isScriptureReferenced(tx, id));
      const version = current.structureVersion + (structureChanged(before, next) ? 1 : 0);
      await updateScriptureRow(tx, id, next, version);
      for (const chapter of current.chapters) {
        if (chapter.ordinal > next.chapterTitles.length) {
          await deleteChapter(tx, chapter.id);
        } else if (chapter.title !== next.chapterTitles[chapter.ordinal - 1]) {
          await renameChapter(tx, chapter.id, next.chapterTitles[chapter.ordinal - 1]);
        }
      }
      for (let ordinal = current.chapters.length + 1; ordinal <= next.chapterTitles.length; ordinal++) {
        await insertChapter(tx, this.ids.next(), id, ordinal, next.chapterTitles[ordinal - 1]);
      }
    });
  }

  async getScripture(id: string): Promise<ScriptureView> {
    const scripture = await requireScripture(this.db, id);
    const view: ScriptureView = { scripture: scripture, locked: await isScriptureReferenced(this.db, id) };
    return view;
  }

  async listScriptures(): Promise<ScriptureView[]> {
    const views: ScriptureView[] = [];
    for (const id of await listScriptureIds(this.db)) views.push(await this.getScripture(id));
    return views;
  }
}
```

- [ ] **Step 6: 运行，确认通过**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/scripture-service.test.mjs`
Expected: 6 项 PASS。

- [ ] **Step 7: 故意改坏，确认锁定测试能抓到**

临时把 `checkStructureChange` 调用中的 `await isScriptureReferenced(tx, id)` 改为 `false`，重跑上一步命令，确认 “a scripture used by a free-chapter day can only be renamed” FAIL；再改回并确认 PASS。

- [ ] **Step 8: 快速检查**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick`
Expected: `ℹ pass 93`、`ℹ fail 0`、`==> check.ps1 passed`

- [ ] **Step 9: Commit**

```bash
git add entry/src/main/ets/application/ScriptureRepository.ts entry/src/main/ets/application/ScriptureService.ts tests/support/fixture.mjs tests/scripture-service.test.mjs
git commit -m "新增经典仓储与经典服务，被引用后锁定结构"
```

---

### Task 5: 任务仓储与任务的创建、编辑、排序

**Files:**
- Create: `entry/src/main/ets/application/TaskRepository.ts`、`entry/src/main/ets/application/DailyRecordRepository.ts`、`entry/src/main/ets/application/TaskService.ts`
- Modify: `tests/support/fixture.mjs`
- Test: `tests/task-service.test.mjs`

- [ ] **Step 1: 装配加入任务服务与日记录造数**

In `tests/support/fixture.mjs` replace

```js
import { SettingsService } from '../../entry/src/main/ets/application/SettingsService.ts';
```

with

```js
import { SettingsService } from '../../entry/src/main/ets/application/SettingsService.ts';
import { TaskService } from '../../entry/src/main/ets/application/TaskService.ts';
```

replace

```js
  return { db, ids, clock, settings, scriptures: new ScriptureService(db, ids, clock) };
```

with

```js
  return {
    db, ids, clock, settings,
    scriptures: new ScriptureService(db, ids, clock),
    tasks: new TaskService(db, ids, clock, settings),
  };
```

and append:

```js
// 日记录服务在计划 B3 实现；在那之前测试用 SQL 直接写入日记录，B3 起改走服务。
let recordCount = 0;
export async function insertRecordRow(db, taskId, date, { quantity = 1, subtasks = null } = {}) {
  const id = `record-${++recordCount}`;
  if (subtasks === null) {
    await db.run(
      "INSERT INTO daily_record(id, task_id, local_date, mode, actual_quantity, created_at_ms, updated_at_ms) VALUES (?, ?, ?, 'DIRECT', ?, 1, 1)",
      [id, taskId, date, quantity]);
    return;
  }
  await db.run(
    "INSERT INTO daily_record(id, task_id, local_date, mode, created_at_ms, updated_at_ms) VALUES (?, ?, ?, 'SUBTASK', 1, 1)",
    [id, taskId, date]);
  for (const subtask of subtasks) {
    await db.run('INSERT INTO daily_subtask_detail VALUES (?, ?, ?, ?)', [id, subtask.key, subtask.name, subtask.quantity]);
  }
}
```

- [ ] **Step 2: 写失败的测试**

Create `tests/task-service.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultChapterTitles } from '../entry/src/main/ets/domain/Scripture.ts';
import { insertRecordRow, openServices } from './support/fixture.mjs';

const violation = code => error => error.code === code;
const countDef = (changes = {}) => ({
  kind: 'COUNT', name: '念佛', unit: '声', scriptureId: null, fixedChapterId: null,
  baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null, ...changes,
});
const sequentialDef = (changes = {}) => countDef({ kind: 'SEQUENTIAL', name: '法华经', unit: null, ...changes });
const scriptureSpec = (count, title = '法华经') => ({ title, segmentUnit: '品', chapterTitles: defaultChapterTitles(count, '品') });
const goal = (dailyTarget, subtasks = []) => ({ dailyTarget, subtasks });
const newTask = (definition, changes = {}) => ({ definition, activeFrom: '2026-11-05', goal: goal(null), newScripture: null, ...changes });
const tableCount = async (db, table) => (await db.query(`SELECT COUNT(*) AS n FROM ${table}`))[0].n;
const targets = view => view.goals.map(version => [version.effectiveFrom, version.dailyTarget]);
const morningEvening = goal(500, [{ key: null, name: '早课', target: 200 }, { key: null, name: '晚课', target: 300 }]);

test('a count task is created with its first goal version on the start date', async () => {
  const { tasks } = await openServices();
  const id = await tasks.createTask(newTask(
    countDef({ name: ' 念佛 ', longGoal: 1000000, baselineQuantity: 30000 }), { activeFrom: '2026-11-01', goal: morningEvening }));
  const view = await tasks.getTask(id);
  assert.deepEqual(view.task.definition, countDef({ longGoal: 1000000, baselineQuantity: 30000 }));
  assert.equal(view.task.activeFrom, '2026-11-01');
  assert.equal(view.task.archivedFrom, null);
  assert.deepEqual(targets(view), [['2026-11-01', 500]]);
  const keys = view.goals[0].subtasks.map(subtask => subtask.key);
  assert.equal(new Set(keys).size, 2);
  assert.ok(keys.every(key => key.length > 0));
  assert.deepEqual(view.goals[0].subtasks.map(subtask => [subtask.name, subtask.target]), [['早课', 200], ['晚课', 300]]);
  assert.equal(view.recordCount, 0);
});

test('a sequential task can create its scripture in the same transaction', async () => {
  const { scriptures, tasks } = await openServices();
  const id = await tasks.createTask(newTask(sequentialDef({ baselineBooks: 5, baselineProgress: 3 }), { newScripture: scriptureSpec(8) }));
  const listed = await scriptures.listScriptures();
  assert.equal(listed.length, 1);
  assert.equal((await tasks.getTask(id)).task.definition.scriptureId, listed[0].scripture.id);
  assert.equal(listed[0].scripture.chapters.length, 8);
  assert.equal(listed[0].locked, true);
});

test('a failed task creation leaves no new scripture behind', async () => {
  const { db, tasks } = await openServices();
  await assert.rejects(
    tasks.createTask(newTask(sequentialDef({ baselineProgress: 8 }), { newScripture: scriptureSpec(8) })),
    violation('BASELINE_PROGRESS_OUT_OF_RANGE'));
  await assert.rejects(tasks.createTask(newTask(countDef(), { newScripture: scriptureSpec(8) })), violation('NEW_SCRIPTURE_NOT_ALLOWED'));
  assert.equal(await tableCount(db, 'scripture'), 0);
  assert.equal(await tableCount(db, 'scripture_chapter'), 0);
  assert.equal(await tableCount(db, 'task'), 0);
});

test('a fixed-chapter task must use a chapter of its scripture', async () => {
  const { scriptures, tasks } = await openServices();
  const lotus = await scriptures.createScripture(scriptureSpec(8));
  const diamond = await scriptures.createScripture(scriptureSpec(2, '金刚经'));
  const chapter3 = (await scriptures.getScripture(lotus)).scripture.chapters[2].id;
  const foreign = (await scriptures.getScripture(diamond)).scripture.chapters[0].id;
  const fixed = chapterId => countDef({ name: '普门品', unit: '次', scriptureId: lotus, fixedChapterId: chapterId });
  await assert.rejects(tasks.createTask(newTask(fixed(foreign))), violation('CHAPTER_NOT_FOUND'));
  await assert.rejects(
    tasks.createTask(newTask(countDef({ scriptureId: 'missing', fixedChapterId: chapter3 }))), violation('SCRIPTURE_NOT_FOUND'));
  const id = await tasks.createTask(newTask(fixed(chapter3), { goal: goal(1) }));
  assert.equal((await tasks.getTask(id)).task.definition.fixedChapterId, chapter3);
});

test('future start dates and invalid goals are refused', async () => {
  const { db, tasks } = await openServices();
  await assert.rejects(tasks.createTask(newTask(countDef(), { activeFrom: '2026-11-06' })), violation('FUTURE_DATE'));
  await assert.rejects(
    tasks.createTask(newTask(countDef(), { goal: goal(500, [{ key: null, name: '早课', target: 200 }]) })), violation('INVALID_GOAL'));
  await assert.rejects(tasks.createTask(newTask(countDef({ unit: ' ' }))), violation('EMPTY_UNIT'));
  assert.equal(await tableCount(db, 'task'), 0);
});

test('a scripture used by a task keeps its structure', async () => {
  const { scriptures, tasks } = await openServices();
  const lotus = await scriptures.createScripture(scriptureSpec(8));
  await tasks.createTask(newTask(sequentialDef({ scriptureId: lotus })));
  await assert.rejects(scriptures.updateScripture(lotus, scriptureSpec(7)), violation('SCRIPTURE_LOCKED'));
  await scriptures.updateScripture(lotus, scriptureSpec(8, '妙法莲华经'));
  assert.equal((await scriptures.getScripture(lotus)).scripture.title, '妙法莲华经');
});

test('task details are edited under the same rules as creation', async () => {
  const { scriptures, tasks } = await openServices();
  const count = await tasks.createTask(newTask(countDef()));
  await tasks.updateDetails(count, { name: '阿弥陀佛', unit: '遍', longGoal: 100000, baselineQuantity: 5000 });
  assert.deepEqual((await tasks.getTask(count)).task.definition,
    countDef({ name: '阿弥陀佛', unit: '遍', longGoal: 100000, baselineQuantity: 5000 }));
  await assert.rejects(
    tasks.updateDetails(count, { name: ' ', unit: '遍', longGoal: null, baselineQuantity: 0 }), violation('EMPTY_NAME'));
  const lotus = await scriptures.createScripture(scriptureSpec(8));
  const reading = await tasks.createTask(newTask(sequentialDef({ scriptureId: lotus })));
  await assert.rejects(
    tasks.updateDetails(reading, { name: '法华经', unit: '品', longGoal: 3, baselineQuantity: 0 }), violation('FIELD_NOT_ALLOWED'));
  await tasks.updateDetails(reading, { name: '法华经', unit: null, longGoal: 3, baselineQuantity: 0 });
  assert.equal((await tasks.getTask(reading)).task.definition.longGoal, 3);
});

test('tasks are listed in the order the user arranged', async () => {
  const { tasks } = await openServices();
  const a = await tasks.createTask(newTask(countDef({ name: '甲' })));
  const b = await tasks.createTask(newTask(countDef({ name: '乙' })));
  const c = await tasks.createTask(newTask(countDef({ name: '丙' })));
  const order = async () => (await tasks.listTasks()).map(task => task.id);
  assert.deepEqual(await order(), [a, b, c]);
  await tasks.reorderTasks([c, a, b]);
  assert.deepEqual(await order(), [c, a, b]);
  await assert.rejects(tasks.reorderTasks([c, a]), violation('TASK_LIST_CHANGED'));
  await assert.rejects(tasks.reorderTasks([c, a, a]), violation('TASK_LIST_CHANGED'));
  assert.deepEqual(await order(), [c, a, b]);
});

test('unknown tasks are reported', async () => {
  const { tasks } = await openServices();
  await assert.rejects(tasks.getTask('missing'), violation('TASK_NOT_FOUND'));
  await assert.rejects(
    tasks.updateDetails('missing', { name: '念佛', unit: '声', longGoal: null, baselineQuantity: 0 }), violation('TASK_NOT_FOUND'));
});
```

- [ ] **Step 3: 运行，确认失败**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/task-service.test.mjs`
Expected: FAIL（`TaskService.ts` 不存在）。

- [ ] **Step 4: 任务仓储**

Create `entry/src/main/ets/application/TaskRepository.ts`:

```ts
/**
 * task 与 task_goal_version 的读写。写函数只由 TaskService 调用。
 */
import type { TaskKind } from '../domain/DailyRecord';
import type { GoalVersion, SubtaskPlan } from '../domain/Goals';
import type { LocalDate } from '../domain/LocalDate';
import type { TaskDefinition } from '../domain/TaskRules';
import type { SqlExecutor, SqlRow, SqlValue } from './SqlPort';

export interface TaskRecord {
  id: string;
  definition: TaskDefinition;
  activeFrom: LocalDate;
  archivedFrom: LocalDate | null;
  sortOrder: number;
}

const TASK_COLUMNS: string =
  'id, kind, name, unit, scripture_id, fixed_chapter_id, active_from, archived_from, ' +
  'baseline_quantity, baseline_books, baseline_progress, long_goal, sort_order';

function textOrNull(value: SqlValue): string | null {
  return value === null ? null : String(value);
}

function toTask(row: SqlRow): TaskRecord {
  const definition: TaskDefinition = {
    kind: String(row['kind']) as TaskKind,
    name: String(row['name']),
    unit: textOrNull(row['unit']),
    scriptureId: textOrNull(row['scripture_id']),
    fixedChapterId: textOrNull(row['fixed_chapter_id']),
    baselineQuantity: Number(row['baseline_quantity']),
    baselineBooks: Number(row['baseline_books']),
    baselineProgress: Number(row['baseline_progress']),
    longGoal: row['long_goal'] === null ? null : Number(row['long_goal']),
  };
  const task: TaskRecord = {
    id: String(row['id']),
    definition: definition,
    activeFrom: String(row['active_from']),
    archivedFrom: textOrNull(row['archived_from']),
    sortOrder: Number(row['sort_order']),
  };
  return task;
}

export async function findTask(sql: SqlExecutor, id: string): Promise<TaskRecord | null> {
  const rows = await sql.query(`SELECT ${TASK_COLUMNS} FROM task WHERE id = ?`, [id]);
  return rows.length === 0 ? null : toTask(rows[0]);
}

/** 全部任务（含已归档），按用户排定的顺序；同序号按创建先后。 */
export async function allTasks(sql: SqlExecutor): Promise<TaskRecord[]> {
  const rows = await sql.query(`SELECT ${TASK_COLUMNS} FROM task ORDER BY sort_order, rowid`);
  return rows.map(toTask);
}

export async function nextSortOrder(sql: SqlExecutor): Promise<number> {
  const rows = await sql.query('SELECT COALESCE(MAX(sort_order) + 1, 0) AS next_order FROM task');
  return Number(rows[0]['next_order']);
}

export async function insertTask(
  sql: SqlExecutor, id: string, definition: TaskDefinition, activeFrom: LocalDate, sortOrder: number, nowMs: number
): Promise<void> {
  await sql.run(
    'INSERT INTO task(id, kind, name, unit, scripture_id, fixed_chapter_id, active_from, baseline_quantity, ' +
    'baseline_books, baseline_progress, long_goal, sort_order, created_at_ms, updated_at_ms) ' +
    'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [id, definition.kind, definition.name, definition.unit, definition.scriptureId, definition.fixedChapterId, activeFrom,
      definition.baselineQuantity, definition.baselineBooks, definition.baselineProgress, definition.longGoal,
      sortOrder, nowMs, nowMs]);
}

/** 只写创建后允许直接修改的字段：名称、单位、长期目标、数量任务的基线。 */
export async function updateTaskDetails(sql: SqlExecutor, id: string, definition: TaskDefinition, nowMs: number): Promise<void> {
  await sql.run(
    'UPDATE task SET name = ?, unit = ?, long_goal = ?, baseline_quantity = ?, updated_at_ms = ? WHERE id = ?',
    [definition.name, definition.unit, definition.longGoal, definition.baselineQuantity, nowMs, id]);
}

export async function setActiveFrom(sql: SqlExecutor, id: string, activeFrom: LocalDate, nowMs: number): Promise<void> {
  await sql.run('UPDATE task SET active_from = ?, updated_at_ms = ? WHERE id = ?', [activeFrom, nowMs, id]);
}

export async function setArchivedFrom(sql: SqlExecutor, id: string, archivedFrom: LocalDate | null, nowMs: number): Promise<void> {
  await sql.run('UPDATE task SET archived_from = ?, updated_at_ms = ? WHERE id = ?', [archivedFrom, nowMs, id]);
}

export async function setSortOrder(sql: SqlExecutor, id: string, sortOrder: number): Promise<void> {
  await sql.run('UPDATE task SET sort_order = ? WHERE id = ?', [sortOrder, id]);
}

export async function deleteTaskRow(sql: SqlExecutor, id: string): Promise<void> {
  await sql.run('DELETE FROM task WHERE id = ?', [id]);
}

// 持久化内容在读取边界核对形状；损坏即报错，不静默修补。
function parseSubtasks(json: string): SubtaskPlan[] {
  const parsed = JSON.parse(json) as Object;
  if (!Array.isArray(parsed)) throw new Error(`Corrupt subtask plan: ${json}`);
  return (parsed as Object[]).map((item: Object): SubtaskPlan => {
    if (item === null || typeof item !== 'object') throw new Error(`Corrupt subtask plan: ${json}`);
    const fields = item as Record<string, Object>;
    if (typeof fields['key'] !== 'string' || typeof fields['name'] !== 'string' || typeof fields['target'] !== 'number') {
      throw new Error(`Corrupt subtask plan: ${json}`);
    }
    const subtask: SubtaskPlan = { key: fields['key'] as string, name: fields['name'] as string, target: fields['target'] as number };
    return subtask;
  });
}

function subtaskJson(subtasks: SubtaskPlan[]): string {
  return JSON.stringify(subtasks.map((subtask: SubtaskPlan): SubtaskPlan => {
    const plain: SubtaskPlan = { key: subtask.key, name: subtask.name, target: subtask.target };
    return plain;
  }));
}

/** 按生效日升序。 */
export async function goalVersions(sql: SqlExecutor, taskId: string): Promise<GoalVersion[]> {
  const rows = await sql.query(
    'SELECT effective_from, daily_target, subtask_plan_json FROM task_goal_version WHERE task_id = ? ORDER BY effective_from',
    [taskId]);
  return rows.map((row: SqlRow): GoalVersion => {
    const version: GoalVersion = {
      effectiveFrom: String(row['effective_from']),
      dailyTarget: row['daily_target'] === null ? null : Number(row['daily_target']),
      subtasks: parseSubtasks(String(row['subtask_plan_json'])),
    };
    return version;
  });
}

export async function insertGoalVersion(sql: SqlExecutor, id: string, taskId: string, version: GoalVersion, nowMs: number): Promise<void> {
  await sql.run(
    'INSERT INTO task_goal_version(id, task_id, effective_from, daily_target, subtask_plan_json, created_at_ms) VALUES (?, ?, ?, ?, ?, ?)',
    [id, taskId, version.effectiveFrom, version.dailyTarget, subtaskJson(version.subtasks), nowMs]);
}

/** 覆盖同一生效日的版本内容。 */
export async function replaceGoalVersion(sql: SqlExecutor, taskId: string, version: GoalVersion): Promise<void> {
  await sql.run(
    'UPDATE task_goal_version SET daily_target = ?, subtask_plan_json = ? WHERE task_id = ? AND effective_from = ?',
    [version.dailyTarget, subtaskJson(version.subtasks), taskId, version.effectiveFrom]);
}

export async function moveGoalVersion(sql: SqlExecutor, taskId: string, from: LocalDate, to: LocalDate): Promise<void> {
  await sql.run('UPDATE task_goal_version SET effective_from = ? WHERE task_id = ? AND effective_from = ?', [to, taskId, from]);
}

export async function deleteGoalVersion(sql: SqlExecutor, taskId: string, effectiveFrom: LocalDate): Promise<void> {
  await sql.run('DELETE FROM task_goal_version WHERE task_id = ? AND effective_from = ?', [taskId, effectiveFrom]);
}

export async function deleteGoalVersions(sql: SqlExecutor, taskId: string): Promise<void> {
  await sql.run('DELETE FROM task_goal_version WHERE task_id = ?', [taskId]);
}
```

- [ ] **Step 5: 日记录只读查询**

Create `entry/src/main/ets/application/DailyRecordRepository.ts`:

```ts
/**
 * daily_record 与 daily_subtask_detail 的只读查询。写入归 DailyRecordService 与 SequenceService（计划 B3）。
 */
import type { DailyEntry } from '../domain/DailyRecord';
import type { LocalDate } from '../domain/LocalDate';
import type { SqlExecutor, SqlRow } from './SqlPort';

/** 某任务已有日记录的条数与最早、最晚日期；没有记录时日期为 null。 */
export interface RecordSpan {
  count: number;
  first: LocalDate | null;
  last: LocalDate | null;
}

export async function recordSpan(sql: SqlExecutor, taskId: string): Promise<RecordSpan> {
  const rows = await sql.query(
    'SELECT COUNT(*) AS n, MIN(local_date) AS first_date, MAX(local_date) AS last_date FROM daily_record WHERE task_id = ?',
    [taskId]);
  const span: RecordSpan = {
    count: Number(rows[0]['n']),
    first: rows[0]['first_date'] === null ? null : String(rows[0]['first_date']),
    last: rows[0]['last_date'] === null ? null : String(rows[0]['last_date']),
  };
  return span;
}

export interface DatedEntry {
  date: LocalDate;
  entry: DailyEntry;
}

// 按记录模式还原一条日记录的内容。
async function entryOf(sql: SqlExecutor, row: SqlRow): Promise<DailyEntry> {
  const mode = String(row['mode']);
  if (mode === 'SUBTASK') {
    const details = await sql.query(
      'SELECT subtask_key, actual_quantity FROM daily_subtask_detail WHERE record_id = ? ORDER BY subtask_key',
      [String(row['id'])]);
    return {
      mode: 'SUBTASK',
      values: details.map((detail: SqlRow) => ({ key: String(detail['subtask_key']), quantity: Number(detail['actual_quantity']) })),
    };
  }
  const quantity = Number(row['actual_quantity']);
  return mode === 'DIRECT' ? { mode: 'DIRECT', quantity: quantity } : { mode: 'SEQUENTIAL', quantity: quantity };
}

/** 某任务在 fromDate 及以后各日的记录内容，按日期升序。 */
export async function entriesFrom(sql: SqlExecutor, taskId: string, fromDate: LocalDate): Promise<DatedEntry[]> {
  const rows = await sql.query(
    'SELECT id, local_date, mode, actual_quantity FROM daily_record WHERE task_id = ? AND local_date >= ? ORDER BY local_date',
    [taskId, fromDate]);
  const entries: DatedEntry[] = [];
  for (const row of rows) {
    const dated: DatedEntry = { date: String(row['local_date']), entry: await entryOf(sql, row) };
    entries.push(dated);
  }
  return entries;
}
```

- [ ] **Step 6: 任务服务（创建、读取、编辑、排序）**

Create `entry/src/main/ets/application/TaskService.ts`:

```ts
/**
 * 任务的唯一写者：创建、修改资料、排序、改目标、调整开始日期、归档、取消归档与删除。
 * 规则来自 domain（TaskRules、Goals、Scripture、DailyRecord），每个写操作一个事务。
 * 顺序任务的基线修改会改变历史推定，归 SequenceService（计划 B3），这里不提供。
 */
import { RuleViolation, type TaskKind } from '../domain/DailyRecord';
import { validateGoalVersion, type GoalVersion, type SubtaskPlan } from '../domain/Goals';
import type { LocalDate } from '../domain/LocalDate';
import type { ScriptureSpec } from '../domain/Scripture';
import { checkStartDate, validateTaskDefinition, type TaskDefinition } from '../domain/TaskRules';
import type { Clock } from './Clock';
import { recordSpan } from './DailyRecordRepository';
import type { IdGenerator } from './Ids';
import { createScriptureIn, requireScripture } from './ScriptureService';
import type { SettingsService } from './SettingsService';
import type { SqlDatabase, SqlExecutor } from './SqlPort';
import {
  allTasks, findTask, goalVersions, insertGoalVersion, insertTask, nextSortOrder, setSortOrder, updateTaskDetails,
  type TaskRecord
} from './TaskRepository';

/** key 为 null 表示新加的子项，由服务分配稳定键；已有子项沿用原键。 */
export interface SubtaskInput {
  key: string | null;
  name: string;
  target: number;
}

export interface GoalInput {
  dailyTarget: number | null;
  subtasks: SubtaskInput[];
}

export interface NewTask {
  definition: TaskDefinition;
  activeFrom: LocalDate;
  goal: GoalInput;
  /** 顺序通读当场新建经典时提供，与任务同一事务写入；此时 definition.scriptureId 为 null。 */
  newScripture: ScriptureSpec | null;
}

/** 创建后可直接修改的资料；顺序任务的 unit 为 null、baselineQuantity 为 0。 */
export interface TaskDetails {
  name: string;
  unit: string | null;
  longGoal: number | null;
  baselineQuantity: number;
}

export interface TaskView {
  task: TaskRecord;
  goals: GoalVersion[]; // 按生效日升序
  recordCount: number;  // 为 0 时编辑页才显示“删除”
}

async function requireTask(sql: SqlExecutor, id: string): Promise<TaskRecord> {
  const task = await findTask(sql, id);
  if (task === null) throw new RuleViolation('TASK_NOT_FOUND', `Task ${id} does not exist`);
  return task;
}

/** 所选经典的段数；固定品的品须属于该经。没有经典时为 null。 */
async function chapterCountFor(sql: SqlExecutor, definition: TaskDefinition): Promise<number | null> {
  if (definition.scriptureId === null) return null;
  const scripture = await requireScripture(sql, definition.scriptureId);
  const chapterId = definition.fixedChapterId;
  if (chapterId !== null && !scripture.chapters.some((chapter): boolean => chapter.id === chapterId)) {
    throw new RuleViolation('CHAPTER_NOT_FOUND', `Chapter ${chapterId} is not part of scripture ${scripture.id}`);
  }
  return scripture.chapters.length;
}

function withScripture(definition: TaskDefinition, scriptureId: string): TaskDefinition {
  const copy: TaskDefinition = {
    kind: definition.kind,
    name: definition.name,
    unit: definition.unit,
    scriptureId: scriptureId,
    fixedChapterId: definition.fixedChapterId,
    baselineQuantity: definition.baselineQuantity,
    baselineBooks: definition.baselineBooks,
    baselineProgress: definition.baselineProgress,
    longGoal: definition.longGoal,
  };
  return copy;
}

function withDetails(definition: TaskDefinition, details: TaskDetails): TaskDefinition {
  const copy: TaskDefinition = {
    kind: definition.kind,
    name: details.name,
    unit: details.unit,
    scriptureId: definition.scriptureId,
    fixedChapterId: definition.fixedChapterId,
    baselineQuantity: details.baselineQuantity,
    baselineBooks: definition.baselineBooks,
    baselineProgress: definition.baselineProgress,
    longGoal: details.longGoal,
  };
  return copy;
}

export class TaskService {
  private readonly db: SqlDatabase;
  private readonly ids: IdGenerator;
  private readonly clock: Clock;
  private readonly settings: SettingsService;

  constructor(db: SqlDatabase, ids: IdGenerator, clock: Clock, settings: SettingsService) {
    this.db = db;
    this.ids = ids;
    this.clock = clock;
    this.settings = settings;
  }

  /** 任务与首个目标版本（生效日为开始日期）同一事务写入；顺序通读可当场新建经典。 */
  async createTask(input: NewTask): Promise<string> {
    checkStartDate(input.activeFrom, await this.settings.today());
    const nowMs = this.clock.epochMs();
    const taskId = this.ids.next();
    await this.db.transaction(async (tx): Promise<void> => {
      let definition = input.definition;
      if (input.newScripture !== null) {
        if (definition.kind !== 'SEQUENTIAL' || definition.scriptureId !== null) {
          throw new RuleViolation('NEW_SCRIPTURE_NOT_ALLOWED', 'Only a sequential task without a chosen scripture can create one');
        }
        const created = await createScriptureIn(tx, this.ids, input.newScripture, nowMs);
        definition = withScripture(definition, created.id);
      }
      const valid = validateTaskDefinition(definition, await chapterCountFor(tx, definition));
      const goal = this.goalVersion(valid.kind, input.activeFrom, input.goal);
      await insertTask(tx, taskId, valid, input.activeFrom, await nextSortOrder(tx), nowMs);
      await insertGoalVersion(tx, this.ids.next(), taskId, goal, nowMs);
    });
    return taskId;
  }

  async getTask(id: string): Promise<TaskView> {
    const task = await requireTask(this.db, id);
    const view: TaskView = { task: task, goals: await goalVersions(this.db, id), recordCount: (await recordSpan(this.db, id)).count };
    return view;
  }

  /** 全部任务（含已归档），按用户排定的顺序。 */
  async listTasks(): Promise<TaskRecord[]> {
    return allTasks(this.db);
  }

  /** 改名称、单位、长期目标与数量任务的基线；已有记录时改单位由界面先提示。 */
  async updateDetails(id: string, details: TaskDetails): Promise<void> {
    const nowMs = this.clock.epochMs();
    await this.db.transaction(async (tx): Promise<void> => {
      const task = await requireTask(tx, id);
      const definition = withDetails(task.definition, details);
      const valid = validateTaskDefinition(definition, await chapterCountFor(tx, definition));
      await updateTaskDetails(tx, id, valid, nowMs);
    });
  }

  /** orderedIds 须恰好是全部任务（含已归档）的一个排列，否则说明列表已变，需重新加载。 */
  async reorderTasks(orderedIds: string[]): Promise<void> {
    await this.db.transaction(async (tx): Promise<void> => {
      const current = (await allTasks(tx)).map((task): string => task.id);
      const same = orderedIds.length === current.length && new Set<string>(orderedIds).size === current.length &&
        current.every((id): boolean => orderedIds.includes(id));
      if (!same) throw new RuleViolation('TASK_LIST_CHANGED', 'The task list has changed; reload and arrange again');
      for (let index = 0; index < orderedIds.length; index++) await setSortOrder(tx, orderedIds[index], index);
    });
  }

  private goalVersion(kind: TaskKind, effectiveFrom: LocalDate, goal: GoalInput): GoalVersion {
    const subtasks = goal.subtasks.map((subtask): SubtaskPlan => {
      const plan: SubtaskPlan = { key: subtask.key ?? this.ids.next(), name: subtask.name.trim(), target: subtask.target };
      return plan;
    });
    const version: GoalVersion = { effectiveFrom: effectiveFrom, dailyTarget: goal.dailyTarget, subtasks: subtasks };
    validateGoalVersion(version, kind);
    return version;
  }
}
```

- [ ] **Step 7: 运行，确认通过**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/task-service.test.mjs`
Expected: 9 项 PASS。

- [ ] **Step 8: 故意改坏，确认原子性测试能抓到**

电脑端替身里事务内外共用同一连接，所以把 `tx` 换成 `this.db` 测不出问题；要用单独的事务先建经典来破坏事务边界。临时在 `createTask` 的 `await this.db.transaction(...)` 之前加

```ts
    const early = input.newScripture === null ? null
      : await this.db.transaction(async (tx) => createScriptureIn(tx, this.ids, input.newScripture, nowMs));
```

并把事务内的 `const created = await createScriptureIn(tx, this.ids, input.newScripture, nowMs);` 改为 `const created = early;`（临时改动只跑电脑端测试，不做类型检查）。重跑上一步命令，确认 “a failed task creation leaves no new scripture behind” FAIL；全部改回并确认 PASS。

- [ ] **Step 9: 快速检查**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick`
Expected: `ℹ pass 102`、`ℹ fail 0`、`==> check.ps1 passed`

- [ ] **Step 10: Commit**

```bash
git add entry/src/main/ets/application/TaskRepository.ts entry/src/main/ets/application/DailyRecordRepository.ts entry/src/main/ets/application/TaskService.ts tests/support/fixture.mjs tests/task-service.test.mjs
git commit -m "新增任务仓储与任务服务：创建（含当场新建经典）、编辑与排序"
```

---

### Task 6: 改目标

**Files:**
- Modify: `entry/src/main/ets/application/TaskService.ts`
- Test: `tests/task-service.test.mjs`

- [ ] **Step 1: 写失败的测试**

Append to `tests/task-service.test.mjs`:

```js
test('a goal change starts tomorrow by default and leaves earlier days alone', async () => {
  const { tasks } = await openServices();
  const id = await tasks.createTask(newTask(countDef(), { activeFrom: '2026-11-01', goal: goal(500) }));
  await tasks.changeGoal(id, goal(800), 'TOMORROW');
  assert.deepEqual(targets(await tasks.getTask(id)), [['2026-11-01', 500], ['2026-11-06', 800]]);
});

test('the latest goal change wins', async () => {
  const { tasks } = await openServices();
  const id = await tasks.createTask(newTask(countDef(), { activeFrom: '2026-11-01', goal: goal(500) }));
  await tasks.changeGoal(id, goal(800), 'TOMORROW');
  await tasks.changeGoal(id, goal(900), 'TOMORROW');
  assert.deepEqual(targets(await tasks.getTask(id)), [['2026-11-01', 500], ['2026-11-06', 900]]);
  await tasks.changeGoal(id, goal(700), 'TODAY');
  assert.deepEqual(targets(await tasks.getTask(id)), [['2026-11-01', 500], ['2026-11-05', 700]]);
});

test('a goal starting on the start date replaces the first version', async () => {
  const { tasks } = await openServices();
  const id = await tasks.createTask(newTask(countDef(), { goal: goal(500) }));
  await tasks.changeGoal(id, goal(600), 'TODAY');
  assert.deepEqual(targets(await tasks.getTask(id)), [['2026-11-05', 600]]);
});

test('subtask keys stay stable across goal versions', async () => {
  const { tasks } = await openServices();
  const id = await tasks.createTask(newTask(countDef(), { activeFrom: '2026-11-01', goal: morningEvening }));
  const [morning, evening] = (await tasks.getTask(id)).goals[0].subtasks;
  await tasks.changeGoal(id, goal(600, [
    { ...morning, target: 250 }, { ...evening, target: 250 }, { key: null, name: '午课', target: 100 },
  ]), 'TOMORROW');
  const next = (await tasks.getTask(id)).goals[1].subtasks;
  assert.deepEqual(next.slice(0, 2).map(subtask => [subtask.key, subtask.target]), [[morning.key, 250], [evening.key, 250]]);
  assert.ok(![morning.key, evening.key].includes(next[2].key));
});

test("a goal starting today must fit today's subtask record", async () => {
  const { db, tasks } = await openServices();
  const id = await tasks.createTask(newTask(countDef(), { activeFrom: '2026-11-01', goal: morningEvening }));
  const [morning, evening] = (await tasks.getTask(id)).goals[0].subtasks;
  await insertRecordRow(db, id, '2026-11-05', { subtasks: [{ key: morning.key, name: '早课', quantity: 200 }] });
  await assert.rejects(tasks.changeGoal(id, goal(500), 'TODAY'), violation('RECORDS_INCOMPATIBLE'));
  assert.deepEqual(targets(await tasks.getTask(id)), [['2026-11-01', 500]]);
  await tasks.changeGoal(id, goal(600, [{ ...morning, target: 300 }, { ...evening, target: 300 }]), 'TODAY');
  await tasks.changeGoal(id, goal(500), 'TOMORROW');
  assert.deepEqual(targets(await tasks.getTask(id)), [['2026-11-01', 500], ['2026-11-05', 600], ['2026-11-06', 500]]);
});

test('after the day start moves later, a record on the new "tomorrow" still blocks an incompatible goal', async () => {
  const { db, clock, settings, tasks } = await openServices();
  clock.local = { year: 2026, month: 11, day: 6, hour: 4 };
  const id = await tasks.createTask(newTask(countDef(), { activeFrom: '2026-11-01', goal: morningEvening }));
  const [morning] = (await tasks.getTask(id)).goals[0].subtasks;
  await insertRecordRow(db, id, '2026-11-06', { subtasks: [{ key: morning.key, name: '早课', quantity: 200 }] });
  await settings.setDayStartHour(5);
  assert.equal(await settings.today(), '2026-11-05');
  await assert.rejects(tasks.changeGoal(id, goal(500), 'TOMORROW'), violation('RECORDS_INCOMPATIBLE'));
  await assert.rejects(tasks.changeGoal(id, goal(500), 'TODAY'), violation('RECORDS_INCOMPATIBLE'));
  assert.deepEqual(targets(await tasks.getTask(id)), [['2026-11-01', 500]]);
  assert.deepEqual(await db.query('SELECT subtask_key, actual_quantity FROM daily_subtask_detail'),
    [{ subtask_key: morning.key, actual_quantity: 200 }]);
});

test('sequential tasks cannot get subtasks', async () => {
  const { scriptures, tasks } = await openServices();
  const lotus = await scriptures.createScripture(scriptureSpec(8));
  const id = await tasks.createTask(newTask(sequentialDef({ scriptureId: lotus }), { goal: goal(2) }));
  await assert.rejects(
    tasks.changeGoal(id, goal(2, [{ key: null, name: '上午', target: 2 }]), 'TOMORROW'), violation('INVALID_GOAL'));
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/task-service.test.mjs`
Expected: 新增 7 项 FAIL（`tasks.changeGoal is not a function`），原有 9 项 PASS。

- [ ] **Step 3: 实现改目标**

In `entry/src/main/ets/application/TaskService.ts` replace the imports

```ts
import { RuleViolation, type TaskKind } from '../domain/DailyRecord';
import { validateGoalVersion, type GoalVersion, type SubtaskPlan } from '../domain/Goals';
import type { LocalDate } from '../domain/LocalDate';
```

with

```ts
import { normalizeEntry, RuleViolation, type TaskKind, type TaskWindow } from '../domain/DailyRecord';
import { goalChangeEffects, validateGoalVersion, type GoalVersion, type SubtaskPlan } from '../domain/Goals';
import { addDays, type LocalDate } from '../domain/LocalDate';
```

replace

```ts
import { recordSpan } from './DailyRecordRepository';
```

with

```ts
import { entriesFrom, recordSpan } from './DailyRecordRepository';
```

replace

```ts
import {
  allTasks, findTask, goalVersions, insertGoalVersion, insertTask, nextSortOrder, setSortOrder, updateTaskDetails,
  type TaskRecord
} from './TaskRepository';
```

with

```ts
import {
  allTasks, deleteGoalVersion, findTask, goalVersions, insertGoalVersion, insertTask, nextSortOrder, replaceGoalVersion,
  setSortOrder, updateTaskDetails, type TaskRecord
} from './TaskRepository';
```

After the `TaskView` interface add:

```ts

/** 改目标默认从明天起生效，用户确认后可从今天起。 */
export type GoalStart = 'TODAY' | 'TOMORROW';
```

After the `requireTask` function add:

```ts

function windowOf(task: TaskRecord): TaskWindow {
  const window: TaskWindow = { kind: task.definition.kind, activeFrom: task.activeFrom, archivedFrom: task.archivedFrom };
  return window;
}

/**
 * 新目标从生效日起取代所有更晚的版本，所以生效日及以后的已有记录都须能按新配置保存（例如分项的键仍在新配置里）。
 * 通常只有今天可能已有记录；日界改晚后“今天”会回退一天，原先那天的记录就落在“明天”。
 */
async function checkRecordsFit(sql: SqlExecutor, task: TaskRecord, version: GoalVersion): Promise<void> {
  for (const dated of await entriesFrom(sql, task.id, version.effectiveFrom)) {
    try {
      normalizeEntry(windowOf(task), version, dated.entry);
    } catch (error) {
      if (error instanceof RuleViolation) {
        const reason = (error as RuleViolation).code;
        throw new RuleViolation('RECORDS_INCOMPATIBLE', `The record on ${dated.date} does not fit the new goal (${reason})`);
      }
      throw error as Error;
    }
  }
}
```

In the class, after `reorderTasks` add:

```ts

  /**
   * 设定新的每日目标。同一生效日再改即覆盖；更晚、尚未生效的版本以这次修改为准删除。
   * 生效日及以后的已有记录须符合新配置，否则整笔拒绝（RECORDS_INCOMPATIBLE），不改写已有记录。
   */
  async changeGoal(id: string, goal: GoalInput, start: GoalStart): Promise<void> {
    const today = await this.settings.today();
    const effectiveFrom = start === 'TODAY' ? today : addDays(today, 1);
    const nowMs = this.clock.epochMs();
    await this.db.transaction(async (tx): Promise<void> => {
      const task = await requireTask(tx, id);
      const version = this.goalVersion(task.definition.kind, effectiveFrom, goal);
      await checkRecordsFit(tx, task, version);
      const change = goalChangeEffects(await goalVersions(tx, id), effectiveFrom);
      for (const date of change.dropped) await deleteGoalVersion(tx, id, date);
      if (change.overwrite) {
        await replaceGoalVersion(tx, id, version);
      } else {
        await insertGoalVersion(tx, this.ids.next(), id, version, nowMs);
      }
    });
  }
```

- [ ] **Step 4: 运行，确认通过**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/task-service.test.mjs`
Expected: 16 项 PASS。

- [ ] **Step 5: 故意改坏，确认日界回退的测试能抓到**

临时把 `checkRecordsFit` 里的 `entriesFrom(sql, task.id, version.effectiveFrom)` 改为 `entriesFrom(sql, task.id, '9999-12-31')`（等于不检查任何已有记录），重跑上一步命令，确认 “after the day start moves later ...” 与 “a goal starting today must fit today's subtask record” FAIL；改回并确认 PASS。

- [ ] **Step 6: 快速检查**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick`
Expected: `ℹ pass 109`、`ℹ fail 0`、`==> check.ps1 passed`

- [ ] **Step 7: Commit**

```bash
git add entry/src/main/ets/application/TaskService.ts tests/task-service.test.mjs
git commit -m "任务服务支持改目标：默认明日生效、同日覆盖、生效日起的已有记录须兼容"
```

---

### Task 7: 开始日期、归档与删除

**Files:**
- Modify: `entry/src/main/ets/application/TaskService.ts`
- Test: `tests/task-service.test.mjs`

- [ ] **Step 1: 写失败的测试**

Append to `tests/task-service.test.mjs`:

```js
test('the start date can move earlier for back-filling and the first goal moves with it', async () => {
  const { tasks } = await openServices();
  const id = await tasks.createTask(newTask(countDef(), { goal: goal(500) }));
  await tasks.changeActiveFrom(id, '2026-10-20');
  const view = await tasks.getTask(id);
  assert.equal(view.task.activeFrom, '2026-10-20');
  assert.deepEqual(targets(view), [['2026-10-20', 500]]);
});

test('moving the start date later keeps the goal that applies on the new start', async () => {
  const { clock, tasks } = await openServices();
  const id = await tasks.createTask(newTask(countDef(), { activeFrom: '2026-10-01', goal: goal(300) }));
  clock.local = { year: 2026, month: 11, day: 3, hour: 10 };
  await tasks.changeGoal(id, goal(500), 'TODAY');
  clock.local = { year: 2026, month: 11, day: 5, hour: 10 };
  await tasks.changeActiveFrom(id, '2026-11-04');
  assert.deepEqual(targets(await tasks.getTask(id)), [['2026-11-04', 500]]);
  await tasks.changeActiveFrom(id, '2026-10-01');
  assert.deepEqual(targets(await tasks.getTask(id)), [['2026-10-01', 500]]);
});

test('the start date cannot pass the first record or today', async () => {
  const { db, tasks } = await openServices();
  const id = await tasks.createTask(newTask(countDef(), { activeFrom: '2026-11-01', goal: goal(500) }));
  await insertRecordRow(db, id, '2026-11-02');
  await assert.rejects(tasks.changeActiveFrom(id, '2026-11-03'), violation('RECORDS_BEFORE_ACTIVE'));
  await assert.rejects(tasks.changeActiveFrom(id, '2026-11-06'), violation('FUTURE_DATE'));
  await tasks.changeActiveFrom(id, '2026-11-02');
  const view = await tasks.getTask(id);
  assert.equal(view.task.activeFrom, '2026-11-02');
  assert.deepEqual(targets(view), [['2026-11-02', 500]]);
});

test('archiving needs a date after the last record and can be undone', async () => {
  const { db, tasks } = await openServices();
  const id = await tasks.createTask(newTask(countDef(), { activeFrom: '2026-11-01' }));
  await insertRecordRow(db, id, '2026-11-04');
  await assert.rejects(tasks.archiveTask(id, '2026-11-04'), violation('RECORDS_AFTER_ARCHIVE'));
  await tasks.archiveTask(id, '2026-11-05');
  assert.equal((await tasks.getTask(id)).task.archivedFrom, '2026-11-05');
  await tasks.unarchiveTask(id);
  assert.equal((await tasks.getTask(id)).task.archivedFrom, null);
});

test('only tasks without records can be deleted, together with their goal versions', async () => {
  const { db, tasks } = await openServices();
  const unused = await tasks.createTask(newTask(countDef(), { activeFrom: '2026-11-01', goal: goal(500) }));
  await tasks.changeGoal(unused, goal(800), 'TOMORROW');
  const used = await tasks.createTask(newTask(countDef({ name: '大悲咒' })));
  await insertRecordRow(db, used, '2026-11-05');
  await tasks.deleteTask(unused);
  await assert.rejects(tasks.getTask(unused), violation('TASK_NOT_FOUND'));
  assert.deepEqual(await db.query('SELECT COUNT(*) AS n FROM task_goal_version WHERE task_id = ?', [unused]), [{ n: 0 }]);
  await assert.rejects(tasks.deleteTask(used), violation('HAS_RECORDS'));
  assert.equal((await tasks.getTask(used)).recordCount, 1);
});

test('changing the day start moves no existing records', async () => {
  const { db, clock, settings, tasks } = await openServices();
  clock.local = { year: 2026, month: 11, day: 6, hour: 4 };
  const id = await tasks.createTask(newTask(countDef(), { activeFrom: '2026-11-01' }));
  assert.equal(await settings.today(), '2026-11-06');
  await insertRecordRow(db, id, '2026-11-06');
  await settings.setDayStartHour(5);
  assert.equal(await settings.today(), '2026-11-05');
  assert.deepEqual(await db.query('SELECT local_date FROM daily_record WHERE task_id = ?', [id]), [{ local_date: '2026-11-06' }]);
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/task-service.test.mjs`
Expected: 新增 6 项中前 5 项 FAIL（`changeActiveFrom` / `archiveTask` / `deleteTask` 不存在），最后一项 PASS（它守护的是设置服务的既有行为），原有 16 项 PASS。

- [ ] **Step 3: 实现开始日期、归档与删除**

In `entry/src/main/ets/application/TaskService.ts` replace

```ts
import { goalChangeEffects, validateGoalVersion, type GoalVersion, type SubtaskPlan } from '../domain/Goals';
```

with

```ts
import { goalChangeEffects, rebaseGoalVersions, validateGoalVersion, type GoalVersion, type SubtaskPlan } from '../domain/Goals';
```

replace

```ts
import { checkStartDate, validateTaskDefinition, type TaskDefinition } from '../domain/TaskRules';
```

with

```ts
import {
  checkActiveFromChange, checkArchiveDate, checkStartDate, checkTaskDeletable, validateTaskDefinition, type TaskDefinition
} from '../domain/TaskRules';
```

replace

```ts
import {
  allTasks, deleteGoalVersion, findTask, goalVersions, insertGoalVersion, insertTask, nextSortOrder, replaceGoalVersion,
  setSortOrder, updateTaskDetails, type TaskRecord
} from './TaskRepository';
```

with

```ts
import {
  allTasks, deleteGoalVersion, deleteGoalVersions, deleteTaskRow, findTask, goalVersions, insertGoalVersion, insertTask,
  moveGoalVersion, nextSortOrder, replaceGoalVersion, setActiveFrom, setArchivedFrom, setSortOrder, updateTaskDetails,
  type TaskRecord
} from './TaskRepository';
```

In the class, after `changeGoal` add:

```ts

  /** 开始日期可提前，可推后到第一条记录当天，不晚于今天；目标版本按 rebaseGoalVersions 同一事务调整。 */
  async changeActiveFrom(id: string, newActiveFrom: LocalDate): Promise<void> {
    const today = await this.settings.today();
    const nowMs = this.clock.epochMs();
    await this.db.transaction(async (tx): Promise<void> => {
      const task = await requireTask(tx, id);
      checkActiveFromChange(windowOf(task), newActiveFrom, (await recordSpan(tx, id)).first, today);
      const rebase = rebaseGoalVersions(await goalVersions(tx, id), newActiveFrom);
      for (const date of rebase.dropped) await deleteGoalVersion(tx, id, date);
      if (rebase.moved !== null) await moveGoalVersion(tx, id, rebase.moved.from, rebase.moved.to);
      await setActiveFrom(tx, id, newActiveFrom, nowMs);
    });
  }

  /** 归档日当天起不再出现；须晚于最后一条记录。 */
  async archiveTask(id: string, archivedFrom: LocalDate): Promise<void> {
    const nowMs = this.clock.epochMs();
    await this.db.transaction(async (tx): Promise<void> => {
      const task = await requireTask(tx, id);
      checkArchiveDate(windowOf(task), archivedFrom, (await recordSpan(tx, id)).last);
      await setArchivedFrom(tx, id, archivedFrom, nowMs);
    });
  }

  async unarchiveTask(id: string): Promise<void> {
    const nowMs = this.clock.epochMs();
    await this.db.transaction(async (tx): Promise<void> => {
      await requireTask(tx, id);
      await setArchivedFrom(tx, id, null, nowMs);
    });
  }

  /** 只有没有日记录的任务可以删除；先删目标版本再删任务（结构不用级联，ADR-022）。 */
  async deleteTask(id: string): Promise<void> {
    await this.db.transaction(async (tx): Promise<void> => {
      await requireTask(tx, id);
      checkTaskDeletable((await recordSpan(tx, id)).count);
      await deleteGoalVersions(tx, id);
      await deleteTaskRow(tx, id);
    });
  }
```

- [ ] **Step 4: 运行，确认通过**

Run: `node --no-warnings --import ./tests/register-ets.mjs --test tests/task-service.test.mjs`
Expected: 22 项 PASS。

- [ ] **Step 5: 故意改坏，确认推后开始日期的测试能抓到**

临时把 `changeActiveFrom` 中的

```ts
      const rebase = rebaseGoalVersions(await goalVersions(tx, id), newActiveFrom);
```

替换为技术设计原文的做法（只把首个版本移到新开始日期）：

```ts
      const rebase: GoalRebase = { dropped: [], moved: { from: (await goalVersions(tx, id))[0].effectiveFrom, to: newActiveFrom } };
```

（临时在 Goals 导入里加 `type GoalRebase`。）重跑上一步命令，确认 “moving the start date later keeps the goal that applies on the new start” FAIL；全部改回并确认 PASS。

- [ ] **Step 6: 快速检查**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Quick`
Expected: `ℹ pass 115`、`ℹ fail 0`、`==> check.ps1 passed`

- [ ] **Step 7: Commit**

```bash
git add entry/src/main/ets/application/TaskService.ts tests/task-service.test.mjs
git commit -m "任务服务支持调整开始日期、归档、取消归档与删除"
```

---

### Task 8: 服务在 ArkData 上的冒烟测试

**Files:**
- Create: `entry/src/ohosTest/ets/test/Services.test.ets`
- Modify: `entry/src/ohosTest/ets/testability/TestAbility.ets`、`scripts/device-test.ps1`

- [ ] **Step 1: 设备用例（共 3 个）**

Create `entry/src/ohosTest/ets/test/Services.test.ets`:

```ts
import { describe, it, expect, beforeEach, afterEach } from '@ohos/hypium';
import { relationalStore } from '@kit.ArkData';
import type { common } from '@kit.AbilityKit';
import { RdbDatabase } from '../../../main/ets/infrastructure/RdbDatabase';
import { UuidGenerator } from '../../../main/ets/infrastructure/UuidGenerator';
import { prepareDatabase } from '../../../main/ets/application/DatabaseSetup';
import type { Clock } from '../../../main/ets/application/Clock';
import { SettingsService } from '../../../main/ets/application/SettingsService';
import { ScriptureService } from '../../../main/ets/application/ScriptureService';
import { TaskService } from '../../../main/ets/application/TaskService';
import type { NewTask, TaskView } from '../../../main/ets/application/TaskService';
import { RuleViolation } from '../../../main/ets/domain/DailyRecord';
import type { TaskKind } from '../../../main/ets/domain/DailyRecord';
import type { LocalClock } from '../../../main/ets/domain/LocalDate';
import { defaultChapterTitles } from '../../../main/ets/domain/Scripture';
import type { ScriptureSpec } from '../../../main/ets/domain/Scripture';
import type { TaskDefinition } from '../../../main/ets/domain/TaskRules';

const TEST_DB: string = 'nianji-services-test.db';

// 固定在 2026-11-05 10:00，使“今天”与断言中的日期一致。
class FixedClock implements Clock {
  localNow(): LocalClock {
    const now: LocalClock = { year: 2026, month: 11, day: 5, hour: 10 };
    return now;
  }

  epochMs(): number {
    return 1000;
  }
}

async function violationCode<T>(action: () => Promise<T>): Promise<string> {
  try {
    await action();
    return 'NONE';
  } catch (error) {
    if (error instanceof RuleViolation) return (error as RuleViolation).code;
    return `OTHER: ${(error as Error).message}`;
  }
}

function scriptureSpec(chapterCount: number): ScriptureSpec {
  const spec: ScriptureSpec = { title: '法华经', segmentUnit: '品', chapterTitles: defaultChapterTitles(chapterCount, '品') };
  return spec;
}

function definition(kind: TaskKind, baselineProgress: number): TaskDefinition {
  const value: TaskDefinition = {
    kind: kind,
    name: kind === 'COUNT' ? '念佛' : '法华经',
    unit: kind === 'COUNT' ? '声' : null,
    scriptureId: null,
    fixedChapterId: null,
    baselineQuantity: 0,
    baselineBooks: 0,
    baselineProgress: baselineProgress,
    longGoal: null,
  };
  return value;
}

function newTask(value: TaskDefinition, activeFrom: string, dailyTarget: number | null, newScripture: ScriptureSpec | null): NewTask {
  const task: NewTask = {
    definition: value,
    activeFrom: activeFrom,
    goal: { dailyTarget: dailyTarget, subtasks: [] },
    newScripture: newScripture,
  };
  return task;
}

export default function servicesTests(context: common.UIAbilityContext): void {
  describe('ServicesOnArkData', (): void => {
    let db: RdbDatabase | undefined;
    const clock: FixedClock = new FixedClock();

    // ArkTS 不支持嵌套函数声明，用箭头函数。
    const open = async (): Promise<RdbDatabase> => {
      const opened = await RdbDatabase.open(context, TEST_DB);
      db = opened;
      await prepareDatabase(opened, new UuidGenerator());
      return opened;
    };

    beforeEach(async (): Promise<void> => {
      await relationalStore.deleteRdbStore(context, TEST_DB);
    });

    afterEach(async (): Promise<void> => {
      if (db !== undefined) await db.close();
      db = undefined;
      await relationalStore.deleteRdbStore(context, TEST_DB);
    });

    it('settingsPersistAcrossReopen', 0, async (): Promise<void> => {
      const first = await open();
      const settings = new SettingsService(first, clock);
      await settings.setDayStartHour(5);
      await settings.setOneHandMode('FOLLOW_GRIP');
      await first.close();
      db = undefined;
      const reopened = await open();
      const stored = await new SettingsService(reopened, clock).getSettings();
      expect(stored.dayStartHour).assertEqual(5);
      expect(stored.oneHandMode).assertEqual('FOLLOW_GRIP');
    });

    it('taskWithNewScriptureIsAtomicAndLocksTheScripture', 0, async (): Promise<void> => {
      const opened = await open();
      const ids = new UuidGenerator();
      const settings = new SettingsService(opened, clock);
      const scriptures = new ScriptureService(opened, ids, clock);
      const tasks = new TaskService(opened, ids, clock, settings);
      const failed = await violationCode((): Promise<string> =>
        tasks.createTask(newTask(definition('SEQUENTIAL', 8), '2026-11-05', null, scriptureSpec(8))));
      expect(failed).assertEqual('BASELINE_PROGRESS_OUT_OF_RANGE');
      expect((await scriptures.listScriptures()).length).assertEqual(0);
      const taskId = await tasks.createTask(newTask(definition('SEQUENTIAL', 3), '2026-11-05', 2, scriptureSpec(8)));
      const listed = await scriptures.listScriptures();
      expect(listed.length).assertEqual(1);
      expect(listed[0].locked).assertTrue();
      const view: TaskView = await tasks.getTask(taskId);
      expect(view.task.definition.scriptureId).assertEqual(listed[0].scripture.id);
      const locked = await violationCode((): Promise<void> => scriptures.updateScripture(listed[0].scripture.id, scriptureSpec(7)));
      expect(locked).assertEqual('SCRIPTURE_LOCKED');
    });

    it('goalAndLifecycleChangesApply', 0, async (): Promise<void> => {
      const opened = await open();
      const settings = new SettingsService(opened, clock);
      const tasks = new TaskService(opened, new UuidGenerator(), clock, settings);
      const id = await tasks.createTask(newTask(definition('COUNT', 0), '2026-10-01', 300, null));
      await tasks.changeGoal(id, { dailyTarget: 500, subtasks: [] }, 'TOMORROW');
      await tasks.changeActiveFrom(id, '2026-09-20');
      await tasks.archiveTask(id, '2026-11-05');
      const view: TaskView = await tasks.getTask(id);
      expect(view.task.activeFrom).assertEqual('2026-09-20');
      expect(view.task.archivedFrom).assertEqual('2026-11-05');
      expect(view.goals.length).assertEqual(2);
      expect(view.goals[0].effectiveFrom).assertEqual('2026-09-20');
      expect(view.goals[1].effectiveFrom).assertEqual('2026-11-06');
      await tasks.unarchiveTask(id);
      await tasks.deleteTask(id);
      expect(await violationCode((): Promise<TaskView> => tasks.getTask(id))).assertEqual('TASK_NOT_FOUND');
    });
  });
}
```

- [ ] **Step 2: 接入测试 Ability，更新预期用例数**

In `entry/src/ohosTest/ets/testability/TestAbility.ets` replace

```ts
import databaseTests from '../test/Database.test';
```

with

```ts
import databaseTests from '../test/Database.test';
import servicesTests from '../test/Services.test';
```

and replace

```ts
        databaseTests(this.context);
```

with

```ts
        databaseTests(this.context);
        servicesTests(this.context);
```

In `scripts/device-test.ps1` replace `[int]$Expected = 9,` with `[int]$Expected = 12,`.

- [ ] **Step 3: 完整检查（编译两个目标）**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`
Expected: 两次 `BUILD SUCCESSFUL`、`ℹ pass 115`、`ℹ fail 0`、`==> check.ps1 passed`。这证明测试包能连同被导入的 `domain/`、`application/` 文件一起编译（`.ets` 受完整 ArkTS 检查，`.ts` 只受互操作检查），不证明 `.ts` 符合全部 ArkTS 语法限制。若编译报这些文件的问题，按报错修正，重跑电脑端测试确认行为不变。

- [ ] **Step 4: 签名并在测试机上运行**

```powershell
& 'D:\Apps\DevEco Studio\sdk\default\openharmony\toolchains\hdc.exe' list targets
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/hvigor.ps1 -Task 'default@SignHap' -NoIncremental
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/hvigor.ps1 -Task 'ohosTest@SignHap' -Target ohosTest -NoIncremental
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/device-test.ps1 -Target <设备标识>
```

Expected: `OHOS_REPORT_RESULT: stream=Tests run: 12, Failure: 0, Error: 0, Pass: 12, Ignore: 0` 与 `==> device tests passed`。

任一用例失败时不放宽断言：记录用例名与报错原文，先判断是平台差异还是实现错误（必要时加临时诊断用例读出实际值，诊断后撤掉），修正后重跑电脑端与设备测试。

- [ ] **Step 5: Commit**

```bash
git add entry/src/ohosTest/ets/test/Services.test.ets entry/src/ohosTest/ets/testability/TestAbility.ets scripts/device-test.ps1
git commit -m "新增设置、经典与任务服务在 ArkData 上的冒烟测试"
```

如果 Step 3 为 ArkTS 兼容改了 `domain/` 或 `application/` 文件，一并 `git add`，并在提交说明写明改了什么。

---

### Task 9: 文档同步

按 Task 8 的实际结果写；设备未全部通过时，模块地图与验收表如实写明卡在哪一项。

**Files:**
- Modify: `docs/technical-design.md`、`docs/quality.md`、`docs/work.md`

- [ ] **Step 1: 产品规划核对**

用户确认取舍时已在“### P-01 任务管理”写入两条（同日多次改目标以最后一次为准、生效日起已填分项不符时不自动改写；开始日期推后时以新开始日当天的目标为准）。核对实现与这两条一致；不一致时以产品规划为准修实现，不改文档迁就实现。

- [ ] **Step 2: 技术设计**

1. “## 当前代码形态”表中 `entry/src/main/ets/application/` 一行替换为：

```markdown
| `entry/src/main/ets/application/` | 端口 `SqlPort`、`IdGenerator`、`Clock` 与初始化 `prepareDatabase`；用例服务 `SettingsService`、`ScriptureService`、`TaskService` 及其仓储（只经数据库端口执行 SQL） |
```

2. “## 分层与规范入口”的代码块中 `infrastructure/（ArkData 仓储、文件、平台适配）` 改为 `infrastructure/（ArkData 数据库、UUID、文件、平台适配）`；其下第一条要点末尾加：`仓储写在 \`application/\`，只经数据库端口执行 SQL，因而能在电脑上用真实 SQLite 测试。` 规范入口表中任务一行 `| 任务创建、改目标、改开始日期、归档、取消归档、删除 | \`TaskService\` 对应方法 | 规则见[目标、基线、开始日期与归档](#目标基线开始日期与归档) |` 替换为：

```markdown
| 任务创建、改资料、排序、改目标、改开始日期、归档、取消归档、删除 | `TaskService.createTask`、`updateDetails`、`reorderTasks`、`changeGoal`、`changeActiveFrom`、`archiveTask`、`unarchiveTask`、`deleteTask` | 规则见[目标、基线、开始日期与归档](#目标基线开始日期与归档)；编辑页所需读取（`getTask`、`listTasks`）也由该服务提供 |
```

经典一行的“说明”列改为 `有引用后锁定结构；读取（\`getScripture\`、\`listScriptures\`）也由该服务提供`；日界时间一行的“说明”列改为 `只影响之后的新记录；“今天”是哪个修习日由 \`SettingsService.today\` 求得`。
3. “## 数据模型”表中 `app_meta` 一行的含义改为 `结构版本、数据集身份、日界时间、单手操作方式`。
4. “## 目标、基线、开始日期与归档”：
   - “目标版本”条中 `同一生效日重复修改即覆盖该日版本。若今天已有子任务明细而新配置不兼容，须让用户重新确认今天的明细，或改为次日生效。` 替换为 `同一生效日重复修改即覆盖该日版本，更晚、尚未生效的版本以这次修改为准删除（\`goalChangeEffects\`）。生效日及以后的已有记录须能按新配置保存（\`normalizeEntry\`），否则整笔拒绝并返回 \`RECORDS_INCOMPATIBLE\`，由用户换生效日或先改那天的记录；通常只有今天可能已有记录，日界改晚后原先那天会落在“明天”。子项以稳定键跨版本关联，新子项由服务分配键。`
   - “开始日期”条中 `调整时同一事务内把首个目标版本的生效日一并改为新开始日期。` 替换为 `调整时同一事务内调整目标版本（\`rebaseGoalVersions\`）：提前时首个版本随之提前；推后时新开始日期当天生效的版本移到新开始日期，更早的版本不再适用于任何日期而删除，之后再提前也不恢复。`
   - “经典锁定”条中 `有任务或记录引用后` 改为 `被任务或自由选品引用后`，并在句末加 `未被引用时修改段数或分段单位，\`structure_version\` 加1，保留的段沿用原 id。`
5. “## 事务与幂等”表中 `| 改开始日期 | \`task.active_from\` 与首个目标版本生效日一起改 |` 替换为两行：

```markdown
| 改开始日期 | `task.active_from` 与目标版本的调整（见[开始日期](#目标基线开始日期与归档)） |
| 删除任务 | 先删目标版本，再删任务 |
```

6. “## 模块地图”表中 `| 各应用服务、仓储、页面、备份 | — | 未实现 |` 替换为：

```markdown
| 设置与修习日 | `application/SettingsService.ts` `getSettings`、`setDayStartHour`、`setOneHandMode`、`today` | 已实现 |
| 经典与分段 | `domain/Scripture.ts`；`application/ScriptureService.ts` `createScripture`、`updateScripture`、`getScripture`、`listScriptures` | 已实现 |
| 任务管理 | `domain/TaskRules.ts` `validateTaskDefinition`、`checkStartDate`；`domain/Goals.ts` `goalChangeEffects`、`rebaseGoalVersions`；`application/TaskService.ts` | 已实现 |
| 日记录、顺序、自由选品与统计服务、页面、备份 | — | 未实现 |
```

7. “## 关键不变量”表：I07 的守护改为 `` `tests/scripture-rules.test.mjs`、`tests/scripture-service.test.mjs`、`tests/task-service.test.mjs` ``；I17 的守护改为 `` 换算：`tests/local-date.test.mjs`；不搬动：`tests/task-service.test.mjs`；设置保存与重开：`tests/settings-service.test.mjs` ``；I19 的守护在原有基础上加 `` `tests/task-service.test.mjs` ``。

- [ ] **Step 3: 质量与验收**

1. “## 测试复用生产代码”正文末尾加：`服务的设备冒烟测试 \`entry/src/ohosTest/ets/test/Services.test.ets\` 在 ArkData 上跑设置、经典与任务的主要写路径，被导入的 \`domain/\`、\`application/\` 文件随测试包编译（\`.ts\` 只经互操作检查，不是完整 ArkTS 语法检查）；B3 之前，服务测试用 \`tests/support/fixture.mjs\` 的 \`insertRecordRow\` 直接写日记录造数。`
2. 验收表“守护”列：
   - AC-20：`规则：\`daily-rules\`；服务：\`task-service\`；显示：待实现`
   - AC-21：`规则：\`daily-rules\`；服务：\`task-service\`（提前开始日期、拒绝删除有记录的任务）；设备：\`Services.test.ets\` 只覆盖提前开始日期与删除无记录任务；补记写入待 B3；界面：待实现`
   - AC-22：`\`scripture-service\`、\`task-service\`、设备 \`Services.test.ets\``
   - AC-27：`L1：\`task-service\`；L2：待实现`
   - AC-35：`设置保存与重开：\`settings-service\`、设备 \`Services.test.ets\`；记录归日与备份恢复：待实现`

- [ ] **Step 4: 工作清单**

1. “## 现状”正文替换为：`HarmonyOS 工程骨架已建立；业务规则在 \`domain/\`，数据库端口、初始化与 ArkData 实现已在设备上核验；设置、经典与任务服务已实现并在电脑与设备上测试；界面与交互设计已定稿，尚无日记录服务与页面。`
2. “## 下一步”第1项替换为：

```markdown
1. **计划 B3：记录服务与查询**（`DailyRecordService`、`SequenceService`、`FreeChapterService`、今日与历史查询；顺序基线修改也在这里），随后 B4 备份与恢复，并补齐下列守护缺口。B3 起测试改走服务写日记录，删除 `tests/support/fixture.mjs` 的 `insertRecordRow`。B4 恢复时须保持经典的列表顺序：经典按插入先后（`rowid`）排列，而备份数组按主键排序，恢复的写入顺序需另行保证。
```

3. “## 不变量守护缺口”：删除 `- I07 经典锁定（AC-22）`；`- I17 修改日界不搬动已有记录，设置项保存、重启与备份恢复后保留（AC-27、AC-35）` 改为 `- I17 设置项在备份恢复后保留（AC-35）`。

- [ ] **Step 5: 检查**

Run: `node --no-warnings --test tests/docs-maintenance.test.mjs`
Expected: `ℹ fail 0`

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`
Expected: 两次 `BUILD SUCCESSFUL`、`ℹ pass 115`、`ℹ fail 0`、`==> check.ps1 passed`

- [ ] **Step 6: Commit**

```bash
git add docs/technical-design.md docs/quality.md docs/work.md
git commit -m "文档同步计划 B2：设置、经典与任务服务"
```
