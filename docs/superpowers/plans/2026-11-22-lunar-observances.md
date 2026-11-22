# 农历与斋日实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 今日页页头与历史页选中那天的标题在日期后接农历，有十斋日或佛菩萨纪念日的日子多一行小字；只显示，不提醒。

**Architecture:** 规则见[产品规划·农历与斋日](../../product.md#农历与斋日)，做法见技术设计 ADR-033。十斋日与纪念日判定是 `domain/Observances.ts` 的纯函数与只读常量；公历到农历只在 `infrastructure/LunarCalendar.ets` 调系统 `@ohos.i18n` 中国农历；日期行、第二行与读屏整句由 `presentation/LunarText.ts` 拼出，今日页与历史页共用；页面只调适配器、把结果交给展示层、摆放。不建表、不进备份。

**Tech Stack:** ArkTS（HarmonyOS SDK 26）、`@kit.LocalizationKit` 的 `i18n`、电脑端 `node --test`（直接导入 `.ts`）、设备端 Hypium。

**开工前必读：** [AGENTS.md](../../../AGENTS.md)、[最小充分回归](../../quality.md#最小充分回归)。ArkTS 不支持解构、对象展开与无类型对象字面量，下面的代码都按此写。

---

## 纪念日名单（2026-11-22 用户选定，A、B 两组全收）

按农历月日排列。同一天有多条时按这个顺序写。落在三十的两条遇到小月提前到廿九；闰月里不标。实现后以 `domain/Observances.ts` 为准，本表不再同步。

| 农历 | 纪念日 |
|---|---|
| 正月初一 | 弥勒菩萨圣诞 |
| 正月初六 | 定光佛圣诞 |
| 二月初八 | 释迦牟尼佛出家 |
| 二月十五 | 释迦牟尼佛涅槃 |
| 二月十九 | 观世音菩萨圣诞 |
| 二月廿一 | 普贤菩萨圣诞 |
| 三月十六 | 准提菩萨圣诞 |
| 四月初四 | 文殊菩萨圣诞 |
| 四月初八 | 释迦牟尼佛圣诞 |
| 四月廿八 | 药王菩萨圣诞 |
| 五月十三 | 伽蓝菩萨圣诞 |
| 六月初三 | 韦驮菩萨圣诞 |
| 六月十九 | 观世音菩萨成道 |
| 七月十三 | 大势至菩萨圣诞 |
| 七月十五 | 佛欢喜日 |
| 七月廿四 | 龙树菩萨圣诞 |
| 七月三十 | 地藏菩萨圣诞 |
| 八月廿二 | 燃灯佛圣诞 |
| 九月十九 | 观世音菩萨出家 |
| 九月三十 | 药师佛圣诞 |
| 十月初五 | 达摩祖师圣诞 |
| 十一月十七 | 阿弥陀佛圣诞 |
| 十二月初八 | 释迦牟尼佛成道 |
| 十二月廿三 | 监斋菩萨圣诞 |
| 十二月廿九 | 华严菩萨圣诞 |

## 文件

| 文件 | 职责 |
|---|---|
| 新建 `entry/src/main/ets/domain/Observances.ts` | `LunarDay` 类型、十斋日判定、纪念日名单与判定、当天标记的顺序 |
| 新建 `tests/observances.test.mjs` | 上面规则的电脑端测试 |
| 新建 `entry/src/main/ets/infrastructure/LunarCalendar.ets` | 唯一调用系统农历的地方：修习日 → `LunarDay` |
| 新建 `entry/src/ohosTest/ets/test/Lunar.test.ets` | 设备上把系统换算与万年历逐日对照 |
| 改 `entry/src/ohosTest/ets/testability/TestAbility.ets` | 登记新套件 |
| 改 `scripts/impact-map.mjs` | 登记设备用例与新适配器 |
| 新建 `entry/src/main/ets/presentation/LunarText.ts` | 农历写法、日期行分段、第二行、读屏整句 |
| 新建 `tests/presentation-lunar.test.mjs` | 上面文字的电脑端测试 |
| 改 `entry/src/main/ets/pages/today/TodayPage.ets` | 页头日期行接农历、加第二行 |
| 改 `entry/src/main/ets/pages/history/HistoryPage.ets` | 选中那天的标题接农历、加第二行 |
| 改 `品牌/字体子集.txt`、`entry/src/main/resources/rawfile/fonts/LXGWWenKai-Subset.ttf` | 历史页标题用楷体，农历用字须进子集（脚本生成） |

**共用工作区：** 另一会话可能在同一工作区改文件（见记忆“shared-worktree-commits”）。每次改文件前看 `git status`，改到别人也改过的文件时先备份、手工合并。提交钩子在有未暂存修改或未跟踪文件时拒绝提交，不绕过；那时先停下，告诉用户。

---

### Task 1: 十斋日与纪念日规则（电脑端）

**Files:**
- Create: `entry/src/main/ets/domain/Observances.ts`
- Test: `tests/observances.test.mjs`

- [ ] **Step 1: 写失败的测试**

```js
// tests/observances.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { MEMORIALS, isTenFastDay, memorialsOn, observancesOn } from '../entry/src/main/ets/domain/Observances.ts';

const day = (month, d, changes = {}) => ({ month, day: d, leap: false, smallMonth: false, ...changes });

test('ten fast days in a big month', () => {
  const fast = [];
  for (let d = 1; d <= 30; d++) if (isTenFastDay(day(3, d))) fast.push(d);
  assert.deepEqual(fast, [1, 8, 14, 15, 18, 23, 24, 28, 29, 30]);
});

test('a small month moves the last three fast days to 27-29', () => {
  const fast = [];
  for (let d = 1; d <= 29; d++) if (isTenFastDay(day(3, d, { smallMonth: true }))) fast.push(d);
  assert.deepEqual(fast, [1, 8, 14, 15, 18, 23, 24, 27, 28, 29]);
});

test('a leap month still keeps the ten fast days', () => {
  assert.equal(isTenFastDay(day(6, 8, { leap: true })), true);
  assert.equal(isTenFastDay(day(6, 9, { leap: true })), false);
});

test('the memorial list has the 25 days the user chose, in calendar order', () => {
  assert.equal(MEMORIALS.length, 25);
  const keys = MEMORIALS.map(m => m.month * 100 + m.day);
  assert.deepEqual(keys, [...keys].sort((a, b) => a - b));
  assert.equal(new Set(keys).size, 25);
  assert.deepEqual(MEMORIALS[0], { month: 1, day: 1, name: '弥勒菩萨圣诞' });
  assert.deepEqual(MEMORIALS[24], { month: 12, day: 29, name: '华严菩萨圣诞' });
});

test('memorials fall on their own month and day', () => {
  assert.deepEqual(memorialsOn(day(2, 15)), ['释迦牟尼佛涅槃']);
  assert.deepEqual(memorialsOn(day(4, 8)), ['释迦牟尼佛圣诞']);
  assert.deepEqual(memorialsOn(day(4, 9)), []);
});

test('memorials are not repeated in a leap month', () => {
  assert.deepEqual(memorialsOn(day(6, 19, { leap: true })), []);
  assert.deepEqual(memorialsOn(day(6, 19)), ['观世音菩萨成道']);
});

test('a memorial on the 30th moves to the 29th in a small month', () => {
  assert.deepEqual(memorialsOn(day(7, 29, { smallMonth: true })), ['地藏菩萨圣诞']);
  assert.deepEqual(memorialsOn(day(7, 29)), []);
  assert.deepEqual(memorialsOn(day(7, 30)), ['地藏菩萨圣诞']);
  assert.deepEqual(memorialsOn(day(9, 29, { smallMonth: true })), ['药师佛圣诞']);
});

test('a memorial on the 29th stays there in a small month', () => {
  assert.deepEqual(memorialsOn(day(12, 29, { smallMonth: true })), ['华严菩萨圣诞']);
});

test('marks list the fast day first, then memorials', () => {
  assert.deepEqual(observancesOn(day(2, 15)), ['十斋日', '释迦牟尼佛涅槃']);
  assert.deepEqual(observancesOn(day(2, 19)), ['观世音菩萨圣诞']);
  assert.deepEqual(observancesOn(day(2, 8)), ['十斋日', '释迦牟尼佛出家']);
  assert.deepEqual(observancesOn(day(2, 17)), []);
  assert.deepEqual(observancesOn(day(7, 29, { smallMonth: true })), ['十斋日', '地藏菩萨圣诞']);
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `node --test tests/observances.test.mjs`
Expected: FAIL，找不到模块 `Observances.ts`。

- [ ] **Step 3: 最小实现**

```ts
// entry/src/main/ets/domain/Observances.ts
/**
 * 十斋日与佛菩萨纪念日：给定农历月日，求当天的标记。只显示，不提醒；名单由用户 2026-11-22 选定。
 * 含义见产品规划“农历与斋日”。农历由系统换算，见 infrastructure/LunarCalendar。
 */

export interface LunarDay {
  month: number;       // 1～12
  day: number;         // 1～30
  leap: boolean;       // 闰月
  smallMonth: boolean; // 这个月只有 29 天
}

export interface Memorial {
  month: number;
  day: number;
  name: string;
}

export const TEN_FAST_DAY_MARK = '十斋日';

const BIG_MONTH_FAST_DAYS: number[] = [1, 8, 14, 15, 18, 23, 24, 28, 29, 30];
const SMALL_MONTH_FAST_DAYS: number[] = [1, 8, 14, 15, 18, 23, 24, 27, 28, 29];

/** 按农历月日排列；同日多条时按此顺序写。 */
export const MEMORIALS: Memorial[] = [
  { month: 1, day: 1, name: '弥勒菩萨圣诞' },
  { month: 1, day: 6, name: '定光佛圣诞' },
  { month: 2, day: 8, name: '释迦牟尼佛出家' },
  { month: 2, day: 15, name: '释迦牟尼佛涅槃' },
  { month: 2, day: 19, name: '观世音菩萨圣诞' },
  { month: 2, day: 21, name: '普贤菩萨圣诞' },
  { month: 3, day: 16, name: '准提菩萨圣诞' },
  { month: 4, day: 4, name: '文殊菩萨圣诞' },
  { month: 4, day: 8, name: '释迦牟尼佛圣诞' },
  { month: 4, day: 28, name: '药王菩萨圣诞' },
  { month: 5, day: 13, name: '伽蓝菩萨圣诞' },
  { month: 6, day: 3, name: '韦驮菩萨圣诞' },
  { month: 6, day: 19, name: '观世音菩萨成道' },
  { month: 7, day: 13, name: '大势至菩萨圣诞' },
  { month: 7, day: 15, name: '佛欢喜日' },
  { month: 7, day: 24, name: '龙树菩萨圣诞' },
  { month: 7, day: 30, name: '地藏菩萨圣诞' },
  { month: 8, day: 22, name: '燃灯佛圣诞' },
  { month: 9, day: 19, name: '观世音菩萨出家' },
  { month: 9, day: 30, name: '药师佛圣诞' },
  { month: 10, day: 5, name: '达摩祖师圣诞' },
  { month: 11, day: 17, name: '阿弥陀佛圣诞' },
  { month: 12, day: 8, name: '释迦牟尼佛成道' },
  { month: 12, day: 23, name: '监斋菩萨圣诞' },
  { month: 12, day: 29, name: '华严菩萨圣诞' },
];

/** 小月没有三十，十斋日的最后三天改为廿七、廿八、廿九；闰月照常。 */
export function isTenFastDay(lunar: LunarDay): boolean {
  return (lunar.smallMonth ? SMALL_MONTH_FAST_DAYS : BIG_MONTH_FAST_DAYS).includes(lunar.day);
}

/** 只标在正月份，闰月不重复；落在三十的遇小月提前到廿九。 */
export function memorialsOn(lunar: LunarDay): string[] {
  if (lunar.leap) return [];
  return MEMORIALS
    .filter((memorial: Memorial): boolean => memorial.month === lunar.month
      && (memorial.day === lunar.day || (memorial.day === 30 && lunar.smallMonth && lunar.day === 29)))
    .map((memorial: Memorial): string => memorial.name);
}

/** 当天全部标记：先十斋日，再按名单顺序写纪念日。 */
export function observancesOn(lunar: LunarDay): string[] {
  const marks: string[] = isTenFastDay(lunar) ? [TEN_FAST_DAY_MARK] : [];
  return marks.concat(memorialsOn(lunar));
}
```

- [ ] **Step 4: 运行，确认通过**

Run: `node --test tests/observances.test.mjs tests/layering.test.mjs`
Expected: PASS。

---

### Task 2: 系统农历适配器与设备对照（关卡）

**这一步是关卡：** 设备用例不通过，先拿失败的那天去对万年历（如香港天文台的公历与农历对照表），确认是期望值写错还是系统换算错。系统换算错就停下，告诉用户哪几天不对，不继续 Task 3。

**Files:**
- Create: `entry/src/main/ets/infrastructure/LunarCalendar.ets`
- Create: `entry/src/ohosTest/ets/test/Lunar.test.ets`
- Modify: `entry/src/ohosTest/ets/testability/TestAbility.ets`（导入与调用新套件）
- Modify: `scripts/impact-map.mjs`（`CASES` 与 `INFRA`）

- [ ] **Step 1: 写设备用例**

（2026-11-22 已写入；下面代码里的大小月是初稿时的猜测，有五条不对，以 `Lunar.test.ets` 为准，那里的值已用 Node 的 ICU 中国农历逐条复核。）下表的期望值来自公开的万年历，写进用例前逐条再对一遍万年历：2024、2025、2026 年春节；2023 年闰二月、2025 年闰六月的第一天；2024、2025 年中秋；2025-01-28 是腊月廿九（这年腊月是小月，没有年三十），2024-02-09 是腊月三十。

```ts
// entry/src/ohosTest/ets/test/Lunar.test.ets
import { describe, it, expect } from '@ohos/hypium';
import { lunarDayOf } from '../../../main/ets/infrastructure/LunarCalendar';
import type { LunarDay } from '../../../main/ets/domain/Observances';

interface Expected {
  date: string;
  month: number;
  day: number;
  leap: boolean;
  smallMonth: boolean;
}

// 来源：万年历（公历与农历对照）；不一致时先复核这张表，再怀疑系统换算。
const CALENDAR: Expected[] = [
  { date: '2024-02-10', month: 1, day: 1, leap: false, smallMonth: false },
  { date: '2025-01-29', month: 1, day: 1, leap: false, smallMonth: false },
  { date: '2026-02-17', month: 1, day: 1, leap: false, smallMonth: false },
  { date: '2023-03-22', month: 2, day: 1, leap: true, smallMonth: false },
  { date: '2025-07-25', month: 6, day: 1, leap: true, smallMonth: false },
  { date: '2024-09-17', month: 8, day: 15, leap: false, smallMonth: false },
  { date: '2025-10-06', month: 8, day: 15, leap: false, smallMonth: false },
  { date: '2025-01-27', month: 12, day: 28, leap: false, smallMonth: true },
  { date: '2025-01-28', month: 12, day: 29, leap: false, smallMonth: true },
  { date: '2024-02-09', month: 12, day: 30, leap: false, smallMonth: false },
];

function describeDay(lunar: LunarDay): string {
  return `${lunar.leap ? '闰' : ''}${lunar.month}月${lunar.day}日${lunar.smallMonth ? '（小月）' : ''}`;
}

export default function lunarTests(): void {
  describe('LunarOnDevice', (): void => {
    it('systemChineseCalendarMatchesThePublishedCalendar', 0, (): void => {
      const wrong: string[] = [];
      for (const row of CALENDAR) {
        const lunar = lunarDayOf(row.date);
        if (lunar.month !== row.month || lunar.day !== row.day || lunar.leap !== row.leap || lunar.smallMonth !== row.smallMonth) {
          const want: LunarDay = { month: row.month, day: row.day, leap: row.leap, smallMonth: row.smallMonth };
          wrong.push(`${row.date}: 得到 ${describeDay(lunar)}，应为 ${describeDay(want)}`);
        }
      }
      expect(wrong.join('；')).assertEqual('');
    });
  });
}
```

- [ ] **Step 2: 登记套件**

`TestAbility.ets` 里，在 `import shotsUiTests ...` 一行前加 `import lunarTests from '../test/Lunar.test';`，在 `Hypium.hypiumTest` 回调里 `servicesTests(this.context);` 之后加 `lunarTests();`。

`scripts/impact-map.mjs` 的 `CASES` 里，在第一条 `TodayUi#…` 之前加：

```js
  { id: 'LunarOnDevice#systemChineseCalendarMatchesThePublishedCalendar', screens: [], check: 'functional' },
```

`INFRA` 里加：

```js
  'entry/src/main/ets/infrastructure/LunarCalendar.ets': ['LunarOnDevice#systemChineseCalendarMatchesThePublishedCalendar'],
```

- [ ] **Step 3: 写适配器**

```ts
// entry/src/main/ets/infrastructure/LunarCalendar.ets
import { i18n } from '@kit.LocalizationKit';
import { addDays } from '../domain/LocalDate';
import type { LocalDate } from '../domain/LocalDate';
import type { LunarDay } from '../domain/Observances';

interface LunarDate {
  month: number;
  day: number;
  leap: boolean;
}

/** 取修习日当天正午换算，不用当前时刻，免得日界前后取错天。平台月份从 0 起。 */
function lunarDate(date: LocalDate): LunarDate {
  const values = date.split('-').map((part: string): number => Number(part));
  const calendar = i18n.getCalendar('zh-Hans', 'chinese');
  calendar.setTime(new Date(values[0], values[1] - 1, values[2], 12, 0, 0));
  const result: LunarDate = {
    month: calendar.get('month') + 1,
    day: calendar.get('date'),
    leap: calendar.get('is_leap_month') === 1,
  };
  return result;
}

/** 系统农历的唯一调用处。从这天往后数到“三十”：落在三十是大月，落在下月初一是小月。 */
export function lunarDayOf(date: LocalDate): LunarDay {
  const today = lunarDate(date);
  const probe = lunarDate(addDays(date, 30 - today.day));
  const lunar: LunarDay = { month: today.month, day: today.day, leap: today.leap, smallMonth: probe.day !== 30 };
  return lunar;
}
```

- [ ] **Step 4: 跑判定与电脑端检查**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Affected`
Expected: 电脑端检查通过（含 `affected`、`layering`），打印的设备用例里有 `LunarOnDevice#systemChineseCalendarMatchesThePublishedCalendar`。

- [ ] **Step 5: 上机（需用户已授权安装）**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/device-test.ps1 -Target <设备标识> -Cases "LunarOnDevice#systemChineseCalendarMatchesThePublishedCalendar"`
Expected: PASS。失败按本任务开头的关卡处理；`is_leap_month` 或月份从 0 起的假设不对时，改适配器再只重跑这一条。

---

### Task 3: 日期行与第二行的文字（电脑端）

**Files:**
- Create: `entry/src/main/ets/presentation/LunarText.ts`
- Test: `tests/presentation-lunar.test.mjs`
- Modify: `品牌/字体子集.txt`、`entry/src/main/resources/rawfile/fonts/LXGWWenKai-Subset.ttf`（脚本生成）

- [ ] **Step 1: 写失败的测试**

```js
// tests/presentation-lunar.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { lunarText, withLunar } from '../entry/src/main/ets/presentation/LunarText.ts';

const day = (month, d, changes = {}) => ({ month, day: d, leap: false, smallMonth: false, ...changes });

test('lunar dates are written out in full', () => {
  assert.equal(lunarText(day(1, 1)), '正月初一');
  assert.equal(lunarText(day(2, 15)), '二月十五');
  assert.equal(lunarText(day(10, 10)), '十月初十');
  assert.equal(lunarText(day(11, 20)), '十一月二十');
  assert.equal(lunarText(day(12, 21)), '十二月廿一');
  assert.equal(lunarText(day(7, 30)), '七月三十');
  assert.equal(lunarText(day(6, 3, { leap: true })), '闰六月初三');
});

test('the lunar date follows the date as its own segment', () => {
  const lines = withLunar(['3月24日 周三'], day(2, 17));
  assert.deepEqual(lines.segments, ['3月24日 周三 ·', '二月十七']);
  assert.equal(lines.line, '3月24日 周三 · 二月十七');
  assert.equal(lines.marks, null);
  assert.equal(lines.spoken, '3月24日 周三，二月十七');
});

test('history titles keep their own segments, today included', () => {
  const lines = withLunar(['11月22日', '周日 ·', '今天'], day(10, 3));
  assert.deepEqual(lines.segments, ['11月22日', '周日 ·', '今天 ·', '十月初三']);
  assert.equal(lines.line, '11月22日 周日 · 今天 · 十月初三');
  assert.equal(lines.spoken, '11月22日，周日，今天，十月初三');
});

test('marked days get a second line, fast day first', () => {
  const lines = withLunar(['3月22日 周一'], day(2, 15));
  assert.equal(lines.marks, '十斋日 · 释迦牟尼佛涅槃');
  assert.equal(lines.spoken, '3月22日 周一，二月十五，十斋日，释迦牟尼佛涅槃');
});

test('the first and fifteenth are not repeated on the second line', () => {
  assert.equal(withLunar(['x'], day(10, 1)).marks, '十斋日');
  assert.equal(withLunar(['x'], day(10, 15)).marks, '十斋日');
});
```

- [ ] **Step 2: 运行，确认失败**

Run: `node --test tests/presentation-lunar.test.mjs`
Expected: FAIL，找不到模块 `LunarText.ts`。

- [ ] **Step 3: 最小实现**

```ts
// entry/src/main/ets/presentation/LunarText.ts
/** 日期后接农历，有标记的日子多一行小字；今日页页头与历史页标题共用。规则见 domain/Observances。 */
import { observancesOn } from '../domain/Observances';
import type { LunarDay } from '../domain/Observances';

const MONTHS: string[] = ['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
const TENS: string[] = ['初', '十', '廿', '三'];
const DIGITS: string[] = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];

export interface LunarLines {
  segments: string[];   // 大字号按段换行，分隔点留在前段末尾
  line: string;         // 同一行连写
  marks: string | null; // 第二行；没有标记为 null
  spoken: string;       // 两行连成的读屏整句
}

function dayName(day: number): string {
  if (day === 10) return '初十';
  if (day === 20) return '二十';
  if (day === 30) return '三十';
  return `${TENS[Math.floor(day / 10)]}${DIGITS[day % 10]}`;
}

export function lunarText(lunar: LunarDay): string {
  return `${lunar.leap ? '闰' : ''}${MONTHS[lunar.month - 1]}月${dayName(lunar.day)}`;
}

/** dateSegments 是页面原有的日期分段（今日页一段，历史页按段）。 */
export function withLunar(dateSegments: string[], lunar: LunarDay): LunarLines {
  const date = lunarText(lunar);
  const segments = dateSegments.slice(0, dateSegments.length - 1)
    .concat([`${dateSegments[dateSegments.length - 1]} ·`, date]);
  const marks = observancesOn(lunar);
  const spokenParts = dateSegments.map((segment: string): string => segment.replace(/ ·$/, ''))
    .concat([date]).concat(marks);
  const lines: LunarLines = {
    segments: segments,
    line: segments.join(' '),
    marks: marks.length === 0 ? null : marks.join(' · '),
    spoken: spokenParts.join('，'),
  };
  return lines;
}
```

- [ ] **Step 4: 运行，确认通过**

Run: `node --test tests/presentation-lunar.test.mjs tests/observances.test.mjs`
Expected: PASS。

- [ ] **Step 5: 补字体子集**

Run: `node --test tests/font-coverage.test.mjs`
若报缺字（如“闰”“廿”“腊”以外的农历用字），按 [README](../../../README.md) 字体一节运行 `python 品牌/subset_font.py` 重新生成，再跑这一条，Expected: PASS。

---

### Task 3b: 设置里的总开关（2026-11-22 用户选定，等桌面卡片会话提交后再做）

规则见[产品规划·农历与斋日](../../product.md#农历与斋日)的“开关”一条。`SettingsService.ts` 与设置页此刻有桌面卡片会话未提交的修改，开工前先确认它已提交，再现场读这两个文件。

**Files:**
- Modify: `entry/src/main/ets/application/SettingsService.ts`
- Modify: `entry/src/main/ets/pages/settings/SettingsPage.ets`
- Modify: `entry/src/main/ets/domain/Schema.ts` 第 35 行的注释（列出的键里加 `lunar_marks`）
- Test: `tests/settings-service.test.mjs`、`tests/backup-service.test.mjs`

- [ ] **Step 1: 写失败的测试**（加在 `tests/settings-service.test.mjs`，沿用该文件建服务与库的辅助函数）
  - 新库读设置：`lunarMarks` 为 `true`。
  - `setLunarMarks(false)` 后重新读：`false`；再 `setLunarMarks(true)`：`true`。
  - `parseSettings({ lunar_marks: 'off' })` 返回 `lunarMarks: false`，`parseSettings({ lunar_marks: 'x' })` 抛错。
  - 在 `tests/backup-service.test.mjs` 现有的设置往返用例里，导出前设 `setLunarMarks(false)`，恢复到新库后断言仍为 `false`；不带这个键的旧备份恢复后为 `true`。

- [ ] **Step 2: 运行，确认失败**

Run: `node --test tests/settings-service.test.mjs tests/backup-service.test.mjs`
Expected: FAIL，`setLunarMarks` 不存在、`lunarMarks` 为 `undefined`。

- [ ] **Step 3: 实现**（照 `one_hand_mode` 的写法）
  - 常量 `const LUNAR_MARKS_KEY: string = 'lunar_marks';` 加进 `SETTING_KEYS`。这样备份导出与恢复会自动带上它，不另写备份代码。
  - `Settings` 加 `lunarMarks: boolean;`。`parseSettings` 里取 `entries[LUNAR_MARKS_KEY]`：`undefined` 为 `true`；`'on'`／`'off'` 以外的值抛 `Stored lunar_marks is invalid: …`。
  - `async setLunarMarks(shown: boolean): Promise<void> { await writeMeta(this.db, LUNAR_MARKS_KEY, shown ? 'on' : 'off'); }`
  - 设置页“显示与操作”组：在 `LinkRow({ rowId: 'settings-font', … })` 之后、智感握姿之前加一行开关，写法照“跟随系统”那一行。名称“农历与斋日”，说明“在日期旁显示农历、十斋日和佛菩萨纪念日”，编号 `settings-lunar`，读屏“农历与斋日”。点开关调用 `setLunarMarks`，失败时提示紧跟该行、开关回到原值，照智感握姿失败的处理。

- [ ] **Step 4: 运行，确认通过**

Run: `node --test tests/settings-service.test.mjs tests/backup-service.test.mjs tests/presentation-settings.test.mjs`
Expected: PASS。

- [ ] **Step 5: 核对旧版本读新备份**：`parseSettings` 遇到不认识的键会拒绝整份备份。确认这对“新版导出、旧版恢复”的影响和此前加 `font_scale` 时一致（看 `docs/technical-design.md` 备份与恢复一节）。不一致就停下，告诉用户。

---

### Task 4: 接到今日页与历史页

**Files:**
- Modify: `entry/src/main/ets/pages/today/TodayPage.ets`（`pageHead`、读取后设 `header` 处）
- Modify: `entry/src/main/ets/pages/history/HistoryPage.ets`（读取的 `apply`、`dayContent`）

页面只调适配器与展示层，不拼文字、不判断规则。两页读取时一并读设置的 `lunarMarks`（今日页与历史页本来就读设置求“今天”，沿用那次读取）：关掉时 `dateLines` 设为 `null`，页头按原样显示 `dateText`／原标题，不调适配器。从设置页返回或切回标签时随现有重读刷新。

- [ ] **Step 1: 今日页**

导入：

```ts
import { lunarDayOf } from '../../infrastructure/LunarCalendar';
import { withLunar } from '../../presentation/LunarText';
import type { LunarLines } from '../../presentation/LunarText';
```

状态（放在 `@Local header` 下）：`@Local dateLines: LunarLines | null = null;`

在 `this.header = todayHeader(view, clockReading());` 之后加：

```ts
      this.dateLines = withLunar([this.header.dateText], lunarDayOf(view.date));
```

`pageHead` 里把 `Text(this.header.dateText).fontSize(FS_BODY).fontColor($r('app.color.muted'))` 换成：

```ts
          if (this.dateLines !== null) {
            Column() {
              if (stackedAt(textScaleSignal.fontScale)) {
                SegmentLine({ segments: this.dateLines.segments, fontSize: FS_BODY, fontColor: $r('app.color.muted') })
              } else {
                Text(this.dateLines.line).fontSize(FS_BODY).fontColor($r('app.color.muted'))
              }
              if (this.dateLines.marks !== null) {
                Text(this.dateLines.marks).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
              }
            }
            .alignItems(HorizontalAlign.Start)
            .accessibilityGroup(true).accessibilityText(this.dateLines.spoken)
          } else {
            Text(this.header.dateText).fontSize(FS_BODY).fontColor($r('app.color.muted'))
          }
```

开关关掉时（读到的设置 `lunarMarks` 为 `false`），`this.dateLines = null`，走上面的 `else`，和现在一样。历史页同理：`dateLines` 为 `null` 时保留原来按 `dayTitle`／`dayTitleSegments` 摆标题的两分支，所以历史页的 `dayTitle` 不删。

`TodayPage` 已导入 `stackedAt`、`SegmentLine` 与 `textScaleSignal`，页头的概览行也是这样判断大字号（约第 555 行），照它写。

- [ ] **Step 2: 历史页**

同样的三条导入。状态：`@Local dateLines: LunarLines | null = null;`。在 `apply` 里 `this.view = result.view;` 之后加：

```ts
        this.dateLines = withLunar(dayTitleSegments(result.view.date, result.today), lunarDayOf(result.view.date));
```

`dayContent` 里把标题两分支换成按 `this.dateLines` 摆放，保留 `history-day-title` 编号（设备用例按它与“以月日开头”的文字找标题），第二行紧跟标题：

```ts
      if (this.dateLines !== null) {
        Column() {
          if (stackedAt(this.textScale.fontScale)) {
            SegmentLine({ segments: this.dateLines.segments, fontSize: FS_SECTION,
              fontColor: $r('app.color.text'), fontFamily: this.fonts.title, firstSegmentId: 'history-day-title' })
          } else {
            Text(this.dateLines.line).fontFamily(this.fonts.title).fontSize(FS_SECTION)
              .id('history-day-title').fontColor($r('app.color.text'))
          }
          if (this.dateLines.marks !== null) {
            Text(this.dateLines.marks).fontSize(FS_NOTE).fontColor($r('app.color.muted')).margin({ top: SPACE_XS })
          }
        }
        .alignItems(HorizontalAlign.Start).margin({ top: SPACE_M, bottom: SPACE_S })
        .accessibilityGroup(true).accessibilityText(this.dateLines.spoken)
      }
```

开关关掉时仍用原来的两分支摆标题，所以 `dayTitle` 与 `dayTitleSegments` 都保留。

- [ ] **Step 3: 电脑端检查与编译**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Affected`，再 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/hvigor.ps1`
Expected: 全部通过、编译成功。记下判定脚本选出的设备用例与截图屏幕。

- [ ] **Step 4: 上机（需用户已授权安装）**

只跑判定脚本选出的用例（应含 `ShotsUi#today`、`ShotsUi#history` 与按 `history-day-title` 找标题的用例）：

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/device-test.ps1 -Target <设备标识> -Cases "<判定脚本给出的列表>"`
Expected: PASS。截图在 `entry/build/shots/`，人工核对默认与最大字号两张：日期行接农历、分隔点不落单；截图当天有标记时第二行在日期下、为灰色小字。截图当天恰好没有标记时，在报告里写明第二行未在截图里看到。

---

### Task 5: 文档与提交

- [ ] **Step 1: 更新文档**（按 AGENTS.md 的表）
  - `docs/technical-design.md`：模块地图“农历与斋日”改为“已实现”；平台待核验第 8 项写上机结论（日期、机型、对照了哪几类日子）。
  - `docs/quality.md`：AC-61 的“守护”改为 `observances`、`presentation-lunar`、设备 `Lunar.test.ets`（`LunarOnDevice`）、截图 `ShotsUi#today`／`#history`；写明读屏整句只断言了文字。
  - `docs/work.md`：删去第 14 项；未在真机看过的（如当天没标记的截图、深色、读屏朗读）写进“未验证的界面路径”。
  - `docs/design/README.md` 组件“页头”一条补一句：日期后接农历，有标记时下方一行 `FS_NOTE` `muted` 小字。
  - 本计划的纪念日名单表头注明“以 `domain/Observances.ts` 为准”（已写）。

- [ ] **Step 2: 提交**

先 `git status` 确认只有本计划涉及的文件有改动；有别的会话的未暂存修改时，提交钩子会拒绝，停下来告诉用户。

```bash
git add entry/src/main/ets/domain/Observances.ts entry/src/main/ets/infrastructure/LunarCalendar.ets entry/src/main/ets/presentation/LunarText.ts entry/src/main/ets/pages/today/TodayPage.ets entry/src/main/ets/pages/history/HistoryPage.ets entry/src/ohosTest/ets/test/Lunar.test.ets entry/src/ohosTest/ets/testability/TestAbility.ets scripts/impact-map.mjs tests/observances.test.mjs tests/presentation-lunar.test.mjs 品牌/字体子集.txt entry/src/main/resources/rawfile/fonts/LXGWWenKai-Subset.ttf docs/
git commit -m "农历与斋日：今日与历史页日期后接农历，十斋日与佛菩萨纪念日另起一行小字"
```
