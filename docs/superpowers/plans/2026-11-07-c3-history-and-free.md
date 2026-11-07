# 计划 C3：历史与自由选品 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在真机上能补记与更正旧日子、记自由选品：历史页（周日期条、整月、某天的日课列表）、在历史某天打开与今日相同的记录面板、自由选品面板（今日与历史两个入口）、今日页的自由选品小结，以及影响预览里的“改用自由选品记录”。

**Architecture:** 写入与查询都已有：`DayQueryService.dayView(date)`、`recordedDates(from, to)`，`DailyRecordService`、`SequenceService`（`previewDay` → `confirmEdit`）、`FreeChapterService`（`getFreeChapterDay`、`replaceFreeChapterDay`、`deleteFreeChapterDay`）。数量面板 `RecordSheet` 与顺序面板 `SequenceSheet` 本来就按传入的 `date` 写、按 `today` 写出“今日/11月6日”，历史页直接复用。今日页与历史页打开面板、会话编号、保存后重读的逻辑抽成一个共用的面板宿主组件，两页只传日期与重读回调，不复制。要显示的文字与判断照旧写在 `presentation/`（纯 `.ts`，电脑上测试）；面板的异步与状态切换照 C2 的 `SequenceSheetFlow` 做法放进 presentation 的流程模块，页面只绑定与绘制。

**Tech Stack:** HarmonyOS SDK 26、ArkUI 状态管理 V2、`@ohos/hypium` 与 `@kit.TestKit` 的 `Driver`、DevEco 自带 Node 24、hvigor、hdc。

**范围：** 产品规划的 [P-07 自由选品](../../product.md#p-07-自由选品)、[P-08 历史补记与更正](../../product.md#p-08-历史补记与更正)、[历史页](../../product.md#历史页)（含影响预览里的“改用自由选品记录”）、[记录面板](../../product.md#记录面板)的自由选品面板、“＋”菜单的“自由选品”。不包含：统计页（C4）；编辑日课、改顺序基线、长按菜单、设置与经典列表（C5）；“从备份恢复”与影响预览异常表里的［从备份恢复］（B4）。

**取舍（2026-11-07 用户确认的三条标“已确认”）：**
- **今日页显示今天的自由选品小结**（已确认）：日课台账下方另起一小节“今天的自由选品”，每部经一行“法华经 · 4 品次 · 第2品 ×1 · 第16品 ×2 …”，点一行打开该经的自由选品面板修改；当天没有自由选品就不显示这一节。不计入今日概览（产品规定）。
- **从“＋”打开自由选品时日期固定为今天**（已确认）：补记别的日子从历史页那天的“补记自由选品”进入；面板不放日期选择器，标题写明日期（“11月6日 今天”）。
- **面板顶部横排经典快捷项**（已确认）：已有经典横排成可点的标签，当天已有自由选品的经与最近用过的经在前；一部经都没有时，面板说明“还没有经典。先在新建日课里建一部，或从选择经典页新建”，并给“新建经典”入口（关闭面板后进经典页）。
- 历史页默认选中今天；日期条按周（周一至周日，与设计稿“一…日”一致），左右滑动或两侧箭头换周；点月份标题展开整月网格，再点收起。未来日期没有记录的不可点；日界改晚后落在今天之后、已有记录的可以点进去修改或删除已有内容，不能新建（产品 P-08）。今日页与历史页从别的标签切回时都重读。有记录（日课或自由选品）的日期用墨色、没有的用浅灰，不画圆点（产品规定）。
- 历史某天的日课行与今日页同一显示模型，区别只在：未记录的行按钮写“补记”并打开面板（不在行上直接按目标保存，旧日子要先看一眼面板）；已归档的标“已归档”；目标写“当日目标 N 声”。
- 历史某天下方列出当天的自由选品（每经一行，点开修改）与“＋ 补记自由选品”。
- 影响预览里的“改用自由选品记录”（预填那天与那部经）：关掉顺序面板、打开同一天同一部经的自由选品面板；不保存顺序面板里的修改。
- 面板宿主组件统一管理三种面板（数量、顺序、自由选品）的打开、会话编号、保存后重读与“改用自由选品”切换；今日页与历史页各用一个。
- 自由选品面板沿用数量面板的做法：品目方块多选，选中项各有次数加减（默认 1）；底部“共 N 品次 · 不计入顺序通读”；同经同日再打开预填已有内容；全部取消后按钮变为“删除这天的自由记录”，面板内一行确认后删除（与“清空即删除”一致）。

**执行约定：**（同 C2）代码由 Codex 编写，主会话审查、编译、在真机测试库上核对（手动核对一律用 `--ps nianji.uitestDatabase nianji-uitest-manual*.db` 启动，不碰正式数据）；页面代码以编译通过为准；`Path` 只用 M、L、A、Z，`Shape` 里不用 `if`；滚动容器 `scrollBar(BarState.Off)`；带参数的 `@Builder` 只放不随状态变化的参数；面板的异步流程放进 presentation 的流程模块直接测试，不对 `.ets` 做文本改写式测试；`.ts` 写法贴近 ArkTS；提交前完整检查 `scripts/check.ps1`；设备测试每次改代码后重新签名两个目标。

---

## 文件结构

| 文件 | 职责 |
|---|---|
| `entry/src/main/ets/application/FreeChapterService.ts`（改） | 加 `scripturesByRecentUse()`：按最近一次自由选品日期排序的经典 id，供面板快捷项排序 |
| `entry/src/main/ets/presentation/HistoryView.ts`（新） | 周日期条与整月网格的显示模型（日期、星期、记录状态、可点与否）、换周换月、选中日期的标题与概览、历史日课行（在今日行模型上改“补记”、“已归档”、“当日目标”） |
| `entry/src/main/ets/presentation/FreePanel.ts`（新） | 自由选品面板：经典快捷项排序、品目方块与次数、合计文字、保存或删除按钮、预填；今日与历史的自由选品小结行 |
| `entry/src/main/ets/presentation/FreeSheetFlow.ts`（新） | 自由选品面板的流程：切换经典时读取已有内容、保存、删除确认、过期与失败；注入服务接口测试 |
| `entry/src/main/ets/presentation/SequencePanel.ts`、`SequenceSheetFlow.ts`（改） | 影响预览加“改用自由选品记录”动作 |
| `entry/src/main/ets/presentation/SheetSessions.ts`（新） | 面板宿主的会话编号与“关一个开一个”的待开请求，纯逻辑可测 |
| `entry/src/main/ets/pages/record/DaySheetHost.ets`（新） | 面板宿主：按日课类型打开数量或顺序面板、打开自由选品面板、会话编号、保存后通知页面重读、“改用自由选品”切换 |
| `entry/src/main/ets/pages/today/FreeSheet.ets`（新） | 自由选品面板 |
| `entry/src/main/ets/pages/today/TodayPage.ets`（改） | 改用面板宿主；台账下方的自由选品小结；“＋”菜单加“自由选品” |
| `entry/src/main/ets/pages/history/HistoryPage.ets`、`DateStrip.ets`（新） | 历史页与日期条（周、整月） |
| `entry/src/main/ets/pages/Index.ets`（改） | 历史标签放历史页 |
| `tests/free-chapter-service.test.mjs`、`tests/presentation-history.test.mjs`、`tests/presentation-free-panel.test.mjs`、`tests/presentation-free-sheet-flow.test.mjs`、`tests/sequence-sheet.test.mjs`（新或改） | 对应用例 |
| `entry/src/ohosTest/ets/test/UiHelpers.ets`（新） | 设备界面用例共用的查找、输入、回到今日页与测试库准备，从 `TodayUi.test.ets` 移出 |
| `entry/src/ohosTest/ets/test/HistoryUi.test.ets`（新）、`TestAbility` 用例注册、`scripts/device-test.ps1`（改） | 设备用例：历史补记数量、自由选品保存与清空、顺序通读改旧日子的影响预览确认与“改用自由选品” |
| `docs/design/history.html`、`history-month.html`、`sheet-free.html`、`today.html`（按成品对齐） | 设计稿 |

---

### Task 1: 经典按最近一次自由选品排序

**Files:**
- Modify: `entry/src/main/ets/application/FreeChapterRepository.ts`、`entry/src/main/ets/application/FreeChapterService.ts`
- Test: `tests/free-chapter-service.test.mjs`

- [ ] **Step 1: 写失败的测试**（文件末尾；工厂与 `scripture()` 辅助沿用文件里现有的）

```js
test('scriptures are ordered by their latest free-chapter day, unused ones left out', async () => {
  const services = await openServices();
  const lotus = await scripture(services, 2, '法华经');
  const diamond = await scripture(services, 2, '金刚经');
  await scripture(services, 1, '心经');
  const save = (s, date) => services.freeDays.replaceFreeChapterDay(on(s.id, date), [{ chapterId: s.chapters[0], repeatCount: 1 }]);
  await save(lotus, '2026-11-03');
  await save(diamond, '2026-11-04');
  await save(lotus, '2026-11-02');
  assert.deepEqual(await services.freeDays.scripturesByRecentUse(), [diamond.id, lotus.id]);
});
```

（服务在测试工具里叫 `services.freeDays`；`scripture(services, 品数, 经名)` 与 `on(...)` 是文件里现有的辅助函数。）

- [ ] **Step 2: 运行，确认失败**：`node --import ./tests/register-ets.mjs --test tests/free-chapter-service.test.mjs` → FAIL（方法不存在）

- [ ] **Step 3: 实现**

`FreeChapterRepository.ts`：

```ts
/** 有自由选品的经典，按最近一次的日期从新到旧；同一天按经典 id 排序保证稳定。 */
export async function scripturesByLatestFreeDay(sql: SqlExecutor): Promise<string[]> {
  const rows = await sql.query(
    'SELECT scripture_id, MAX(local_date) AS latest FROM free_chapter_day GROUP BY scripture_id ORDER BY latest DESC, scripture_id',
    []);
  return rows.map((row: SqlRow): string => row['scripture_id'] as string);
}
```

（`SqlRow` 从 `./SqlPort` 导入；按列名取值，见技术设计平台待核验第2项。）

`FreeChapterService.ts`：

```ts
  /** 自由选品面板的经典快捷项排序用：最近用过的在前。 */
  async scripturesByRecentUse(): Promise<string[]> {
    return this.db.transaction(async (tx): Promise<string[]> => scripturesByLatestFreeDay(tx));
  }
```

- [ ] **Step 4: 运行通过**；**Step 5: 提交** `git commit -m "自由选品：经典按最近一次使用排序"`

### Task 2: 历史页的显示模型

**Files:**
- Create: `entry/src/main/ets/presentation/HistoryView.ts`
- Test: `tests/presentation-history.test.mjs`

规则：周一至周日一周；日期条显示该周七天（星期“一…日”、日数）；状态 `RECORDED`（有日课记录或自由选品，墨色）、`EMPTY`（浅灰）、`FUTURE`（晚于今天且没有记录，不可点）、`FUTURE_RECORDED`（日界改晚后落在今天之后、已有记录：可点，只能修改或删除已有的，不能补记新的，产品 P-08）；换周时选中同一星期几，若落在今天之后则选今天；整月网格从该月 1 日所在周的周一起，前后补空位；标题“2026年11月”；选中日期标题“11月4日 周三”，是今天时加“ · 今天”。历史日课行：在 `taskRow` 结果上改——未记录的主按钮为“补记”、动作 `OPEN_PANEL`；已归档的 `archivedTag` 为“已归档”；有目标时小字以“当日目标 3,000 声”开头（代替今日的“每圈 …”之外的说明照常保留）。

- [ ] **Step 1: 写失败的测试**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dayTitle, historyRow, monthGrid, shiftWeek, weekRange, weekStrip
} from '../entry/src/main/ets/presentation/HistoryView.ts';

const T = '2026-11-07'; // 周六
const task = (changes = {}) => ({
  taskId: 't1', name: '念佛', kind: 'COUNT', unit: '声', archived: false, target: 3000, subtasks: [],
  mode: null, actual: null, status: 'NOT_RECORDED', version: null, scriptureId: null, fixedChapter: null, sequence: null, ...changes,
});

test('a week runs Monday to Sunday around the selected day', () => {
  assert.deepEqual(weekRange('2026-11-04'), { from: '2026-11-02', to: '2026-11-08' });
  assert.deepEqual(weekRange('2026-11-08'), { from: '2026-11-02', to: '2026-11-08' });
});

test('the strip marks recorded, empty and future days and the selection', () => {
  const strip = weekStrip('2026-11-04', T, ['2026-11-02', '2026-11-04']);
  assert.equal(strip.monthTitle, '2026年11月');
  assert.deepEqual(strip.days.map(d => [d.day, d.weekday, d.state, d.selected]), [
    ['2', '一', 'RECORDED', false], ['3', '二', 'EMPTY', false], ['4', '三', 'RECORDED', true], ['5', '四', 'EMPTY', false],
    ['6', '五', 'EMPTY', false], ['7', '六', 'EMPTY', false], ['8', '日', 'FUTURE', false],
  ]);
});

test('moving a week keeps the weekday but never passes today', () => {
  assert.equal(shiftWeek('2026-11-04', -1, T), '2026-10-28');
  assert.equal(shiftWeek('2026-10-30', 1, T), '2026-11-06');
  assert.equal(shiftWeek('2026-11-01', 1, T), T);
});

test('a future day is clickable only when it already holds a record', () => {
  const strip = weekStrip('2026-11-07', T, ['2026-11-08']);
  assert.equal(strip.days[6].state, 'FUTURE_RECORDED');
  assert.equal(weekStrip('2026-11-07', T, []).days[6].state, 'FUTURE');
});

test('a month grid pads to whole weeks starting on Monday', () => {
  const grid = monthGrid('2026-10-20', T, ['2026-10-20']);
  assert.equal(grid.title, '2026年10月');
  assert.equal(grid.weeks[0].slice(0, 3).every(cell => cell === null), true); // 10月1日是周四
  assert.equal(grid.weeks[0][3].day, '1');
  const twentieth = grid.weeks.flat().find(cell => cell !== null && cell.date === '2026-10-20');
  assert.deepEqual([twentieth.state, twentieth.selected], ['RECORDED', true]);
});

test('the selected day reads as month, day and weekday, marked when it is today', () => {
  assert.equal(dayTitle('2026-11-04', T), '11月4日 周三');
  assert.equal(dayTitle(T, T), '11月7日 周六 · 今天');
});

test('history rows offer back-filling and name the goal of that day', () => {
  const row = historyRow(task());
  assert.deepEqual([row.primaryLabel, row.primaryAction, row.archivedTag], ['补记', 'OPEN_PANEL', null]);
  assert.equal(row.note.startsWith('当日目标 3,000 声'), true);
  const archived = historyRow(task({ archived: true, actual: 3, status: 'RECORDED', target: null }));
  assert.deepEqual([archived.archivedTag, archived.accessibilityText.endsWith('，已归档')], ['已归档', true]);
  assert.equal(historyRow(task({ actual: 3200, status: 'REACHED' })).primaryLabel, null);
});
```

- [ ] **Step 2: 运行，确认失败**

- [ ] **Step 3: 实现**（`addDays`、`isValidLocalDate` 取自 `domain/LocalDate`；`monthDay`、`weekday` 取自 `presentation/Format`；`taskRow` 取自 `presentation/TodayView`）

```ts
/** 历史页：周日期条、整月网格、选中日期的标题，以及历史日课行（在今日行模型上改“补记”“已归档”“当日目标”）。 */
import type { DayTask } from '../application/DayQueryService';
import { addDays, type LocalDate } from '../domain/LocalDate';
import { amount, monthDay, weekday } from './Format';
import { taskRow, type TaskRowModel } from './TodayView';

export type DayState = 'RECORDED' | 'EMPTY' | 'FUTURE' | 'FUTURE_RECORDED';

export interface DateRange {
  from: LocalDate;
  to: LocalDate;
}

export interface DayCell {
  date: LocalDate;
  day: string;     // “4”
  weekday: string; // “三”
  state: DayState;
  selected: boolean;
}

export interface WeekStrip {
  monthTitle: string;
  days: DayCell[];
}

export interface MonthGrid {
  title: string;
  weeks: (DayCell | null)[][];
}

export interface HistoryRowModel extends TaskRowModel {
  archivedTag: string | null;
}

const WEEKDAY_NAMES: string[] = ['一', '二', '三', '四', '五', '六', '日'];

function parts(date: LocalDate): number[] {
  return date.split('-').map((part: string): number => Number(part));
}

/** 周一为 0，周日为 6。 */
function weekIndex(date: LocalDate): number {
  const p = parts(date);
  return (new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay() + 6) % 7;
}

function cell(date: LocalDate, selected: LocalDate, today: LocalDate, recorded: Set<string>): DayCell {
  let state: DayState = recorded.has(date) ? 'RECORDED' : 'EMPTY';
  // 日界改晚后“明天”可能已有记录：可以点进去改已有的，不能新建（产品 P-08）。
  if (date > today) state = recorded.has(date) ? 'FUTURE_RECORDED' : 'FUTURE';
  const result: DayCell = {
    date: date, day: String(parts(date)[2]), weekday: WEEKDAY_NAMES[weekIndex(date)], state: state, selected: date === selected,
  };
  return result;
}

function monthTitleOf(date: LocalDate): string {
  const p = parts(date);
  return `${p[0]}年${p[1]}月`;
}

export function weekRange(selected: LocalDate): DateRange {
  const from = addDays(selected, -weekIndex(selected));
  const range: DateRange = { from: from, to: addDays(from, 6) };
  return range;
}

export function weekStrip(selected: LocalDate, today: LocalDate, recordedDates: LocalDate[]): WeekStrip {
  const recorded = new Set<string>(recordedDates);
  const from = weekRange(selected).from;
  const days: DayCell[] = [];
  for (let i = 0; i < 7; i++) days.push(cell(addDays(from, i), selected, today, recorded));
  const strip: WeekStrip = { monthTitle: monthTitleOf(selected), days: days };
  return strip;
}

export function shiftWeek(selected: LocalDate, weeks: number, today: LocalDate): LocalDate {
  const moved = addDays(selected, weeks * 7);
  return moved > today ? today : moved;
}

export function monthGrid(selected: LocalDate, today: LocalDate, recordedDates: LocalDate[]): MonthGrid {
  const recorded = new Set<string>(recordedDates);
  const p = parts(selected);
  const first = `${p[0]}-${String(p[1]).padStart(2, '0')}-01`;
  const weeks: (DayCell | null)[][] = [];
  let row: (DayCell | null)[] = [];
  for (let i = 0; i < weekIndex(first); i++) row.push(null);
  for (let date = first; parts(date)[1] === p[1]; date = addDays(date, 1)) {
    row.push(cell(date, selected, today, recorded));
    if (row.length === 7) {
      weeks.push(row);
      row = [];
    }
  }
  if (row.length > 0) {
    while (row.length < 7) row.push(null);
    weeks.push(row);
  }
  const grid: MonthGrid = { title: monthTitleOf(selected), weeks: weeks };
  return grid;
}

export function dayTitle(date: LocalDate, today: LocalDate): string {
  const base = `${monthDay(date)} ${weekday(date)}`;
  return date === today ? `${base} · 今天` : base;
}

export function historyRow(task: DayTask): HistoryRowModel {
  const row = taskRow(task);
  const goal = task.target === null ? null : `当日目标 ${amount(task.target, task.unit)}`;
  const model: HistoryRowModel = {
    taskId: row.taskId, name: row.name, nameNote: row.nameNote, valueText: row.valueText, valueSuffix: row.valueSuffix,
    valueTone: row.valueTone, circles: row.circles,
    note: goal === null ? row.note : `${goal} · ${row.note}`,
    primaryLabel: task.actual === null ? '补记' : null,
    primaryAction: task.actual === null ? 'OPEN_PANEL' : null,
    accessibilityText: task.archived ? `${row.accessibilityText}，已归档` : row.accessibilityText,
    archivedTag: task.archived ? '已归档' : null,
  };
  return model;
}
```

（`Format.weekday()` 返回“周三”，`dayTitle` 直接拼。`HistoryRowModel extends TaskRowModel` 在 ArkTS 合法；字段逐个照抄 `taskRow` 的结果，只改 `note`、`primaryLabel`、`primaryAction`、`accessibilityText`。日期格的读屏文字由页面拼：“11月4日 周三，已记录，已选中”。）

- [ ] **Step 4: 运行通过**；**Step 5: 提交** `git commit -m "历史页的显示模型：周日期条、整月、选中日期标题与历史日课行"`

### Task 3: 自由选品面板与小结的文字

**Files:**
- Create: `entry/src/main/ets/presentation/FreePanel.ts`
- Test: `tests/presentation-free-panel.test.mjs`

- [ ] **Step 1: 写失败的测试**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  freeItems, freeSaveAction, freeSummaryLine, freeTotalText, orderScriptures, prefillCounts, stepCount, toggleChapter
} from '../entry/src/main/ets/presentation/FreePanel.ts';

const D = '2026-11-06';
const chapters = [{ id: 'c1', ordinal: 1, title: '序品' }, { id: 'c2', ordinal: 2, title: '方便品' }, { id: 'c3', ordinal: 3, title: '譬喻品' }];

test('scriptures of the day come first, then recently used, then the rest in creation order', () => {
  const all = [{ id: 'a', title: '甲' }, { id: 'b', title: '乙' }, { id: 'c', title: '丙' }, { id: 'd', title: '丁' }];
  assert.deepEqual(orderScriptures(all, ['c', 'b'], ['d']).map(s => s.id), ['d', 'c', 'b', 'a']);
});

test('chapters toggle on with one repeat and off again; counts never drop below one', () => {
  let counts = toggleChapter(new Map(), 'c2');
  assert.deepEqual([...counts], [['c2', 1]]);
  counts = stepCount(counts, 'c2', 1);
  assert.deepEqual([...counts], [['c2', 2]]);
  assert.deepEqual([...stepCount(new Map([['c2', 1]]), 'c2', -1)], [['c2', 1]]);
  assert.deepEqual([...toggleChapter(counts, 'c2')], []);
});

test('saved items follow chapter order and the total counts every repeat', () => {
  const counts = new Map([['c3', 1], ['c1', 2]]);
  assert.deepEqual(freeItems(chapters, counts), [{ chapterId: 'c1', repeatCount: 2 }, { chapterId: 'c3', repeatCount: 1 }]);
  assert.equal(freeTotalText(counts), '共 3 品次');
});

test('an existing day prefills its counts', () => {
  assert.deepEqual([...prefillCounts({ version: { id: 'f', revision: 1 }, items: [{ chapterId: 'c2', repeatCount: 2 }] })], [['c2', 2]]);
  assert.deepEqual([...prefillCounts(null)], []);
});

test('the button saves the day, deletes it when everything is cleared, or waits for a choice', () => {
  assert.deepEqual(freeSaveAction(D, D, 3, false), { label: '保存这天的自由选品', enabled: true, danger: false });
  assert.deepEqual(freeSaveAction(D, D, 0, true), { label: '删除这天的自由记录', enabled: true, danger: true });
  assert.deepEqual(freeSaveAction(D, D, 0, false), { label: '选择品目后保存', enabled: false, danger: false });
});

test('the day summary names the scripture, the total and each chapter', () => {
  const line = { scriptureId: 's', title: '法华经', segmentUnit: '品', version: { id: 'f', revision: 1 }, instances: 4, items: [
    { chapterId: 'c2', ordinal: 2, title: '方便品', repeatCount: 1 }, { chapterId: 'c16', ordinal: 16, title: '如来寿量品', repeatCount: 2 },
    { chapterId: 'c25', ordinal: 25, title: '观世音菩萨普门品', repeatCount: 1 }] };
  assert.equal(freeSummaryLine(line), '法华经 · 4 品次 · 第2品 ×1 · 第16品 ×2 · 第25品 ×1');
});
```

- [ ] **Step 2: 运行，确认失败**

- [ ] **Step 3: 实现**

```ts
/** 自由选品面板：经典快捷项排序、品目选择与次数、合计、保存或删除按钮、预填；当天的自由选品小结。 */
import type { FreeDayLine, FreeItemLine } from '../application/DayQueryService';
import type { FreeDayView, FreeItemInput } from '../application/FreeChapterService';
import type { LocalDate } from '../domain/LocalDate';
import type { SaveAction } from './RecordPanel';

export interface ScriptureChoice {
  id: string;
  title: string;
}

export interface ChapterChoice {
  id: string;
  ordinal: number;
  title: string;
}

/** 当天已有自由选品的经在最前，其次按最近使用，其余保持原顺序（创建先后）。 */
export function orderScriptures(all: ScriptureChoice[], recentIds: string[], dayIds: string[]): ScriptureChoice[] {
  const rank = (id: string): number => {
    const day = dayIds.indexOf(id);
    if (day >= 0) return day;
    const recent = recentIds.indexOf(id);
    if (recent >= 0) return dayIds.length + recent;
    return dayIds.length + recentIds.length + all.findIndex((s: ScriptureChoice): boolean => s.id === id);
  };
  return all.slice().sort((a: ScriptureChoice, b: ScriptureChoice): number => rank(a.id) - rank(b.id));
}

export function toggleChapter(counts: Map<string, number>, chapterId: string): Map<string, number> {
  const next = new Map<string, number>(counts);
  if (next.has(chapterId)) next.delete(chapterId);
  else next.set(chapterId, 1);
  return next;
}

export function stepCount(counts: Map<string, number>, chapterId: string, delta: number): Map<string, number> {
  const next = new Map<string, number>(counts);
  const current = next.get(chapterId);
  if (current !== undefined) next.set(chapterId, Math.max(1, current + delta));
  return next;
}

export function freeItems(chapters: ChapterChoice[], counts: Map<string, number>): FreeItemInput[] {
  const items: FreeItemInput[] = [];
  chapters.forEach((chapter: ChapterChoice): void => {
    const count = counts.get(chapter.id);
    if (count !== undefined) {
      const item: FreeItemInput = { chapterId: chapter.id, repeatCount: count };
      items.push(item);
    }
  });
  return items;
}

export function freeTotalText(counts: Map<string, number>): string {
  let total = 0;
  counts.forEach((count: number): void => { total += count; });
  return `共 ${total} 品次`;
}

export function prefillCounts(day: FreeDayView | null): Map<string, number> {
  const counts = new Map<string, number>();
  if (day !== null) day.items.forEach((item: FreeItemInput): void => { counts.set(item.chapterId, item.repeatCount); });
  return counts;
}

export function freeSaveAction(date: LocalDate, today: LocalDate, selected: number, hasRecord: boolean): SaveAction {
  let action: SaveAction = { label: '选择品目后保存', enabled: false, danger: false };
  if (selected > 0) action = { label: '保存这天的自由选品', enabled: true, danger: false };
  else if (hasRecord) action = { label: '删除这天的自由记录', enabled: true, danger: true };
  return action;
}

export function freeSummaryLine(line: FreeDayLine): string {
  const items = line.items.map((item: FreeItemLine): string => `第${item.ordinal}${line.segmentUnit} ×${item.repeatCount}`);
  return [`${line.title} · ${line.instances} 品次`].concat(items).join(' · ');
}
```

（“品次”是产品用语，与分段单位无关，照写。`freeSaveAction` 的 `date`/`today` 参数留着与另外两种面板一致，便于将来写出“将11月6日…”。）

- [ ] **Step 4: 运行通过**；**Step 5: 提交** `git commit -m "自由选品面板与小结的文字：经典排序、品目与次数、合计、保存或删除"`

### Task 4: 自由选品面板的流程，与“改用自由选品记录”

**Files:**
- Create: `entry/src/main/ets/presentation/FreeSheetFlow.ts`
- Modify: `entry/src/main/ets/presentation/SequenceSheetFlow.ts`、`entry/src/main/ets/presentation/SequencePanel.ts`（若影响预览的显示模型要加动作文字）
- Test: `tests/presentation-free-sheet-flow.test.mjs`、`tests/sequence-sheet.test.mjs`

照 `SequenceSheetFlow` 的写法（构造时注入服务与回调、`state` 每次发布新对象、请求序号丢弃过时结果、`close()` 后不再发布、`onDone(saved, session, …)`）：

```ts
export type FreeSheetView = 'EDIT' | 'CONFIRM_DELETE';

export interface FreeSheetServices {
  listScriptures(): Promise<ScriptureChoiceWithChapters[]>; // 经典与各品（页面用 ScriptureService.listScriptures 组装）
  scripturesByRecentUse(): Promise<string[]>;
  getFreeChapterDay(scriptureId: string, date: string): Promise<FreeDayView | null>;
  replaceFreeChapterDay(target: FreeDayTarget, items: FreeItemInput[]): Promise<void>;
  deleteFreeChapterDay(target: FreeDayTarget): Promise<void>;
}

export interface FreeSheetContext {
  date: string;
  today: string;
  dayScriptureIds: string[];       // 当天已有自由选品的经（来自 DayView.freeDays）
  initialScriptureId: string | null; // 从小结行或“改用自由选品记录”打开时预选
  session: number;
}

export interface ScriptureChoiceWithChapters { id: string; title: string; segmentUnit: string; chapters: ChapterChoice[]; }

export interface FreeSheetState {
  view: FreeSheetView;
  scriptures: ScriptureChoice[];   // 已排序
  scriptureId: string | null;
  chapters: ChapterChoice[];
  counts: Map<string, number>;     // 发布时复制
  existing: FreeDayView | null;    // 当前经当天已有的记录（带版本）
  totalText: string;
  action: SaveAction;
  busy: boolean;
  failure: string | null;
  canRetry: boolean;
  empty: boolean;                  // 一部经都没有
}
```

行为（每条都要有测试，写在 `tests/presentation-free-sheet-flow.test.mjs`，服务用内存假实现或 `openServices()`）：
- `start()`：读经典与最近使用，排序；选中 `initialScriptureId`，没有则选排序后的第一部；读该经当天已有记录并预填。没有经典时 `empty` 为真。
- `selectScripture(id)`：切换时丢弃未保存的选择，重新读取那部经当天的记录；切换期间迟到的上一次读取结果丢弃。
- `toggle(chapterId)`、`step(chapterId, delta)`：更新 `counts`、`totalText`、`action`。
- `primary()`：`action.danger` 为假时保存 `replaceFreeChapterDay({ scriptureId, date, expected: existing?.version ?? null }, freeItems(...))`，成功 `onDone(true, session)`；为真时进入 `CONFIRM_DELETE`。
- `confirmDelete()`：`deleteFreeChapterDay({ scriptureId, date, expected: existing.version })`，成功 `onDone(true, session)`；`cancelDelete()` 回到 `EDIT`。
- 失败：`errorMessage(error, 'RECORD')`，`retryable` 决定“重试”；`STALE_RECORD`（别处改过）提示后重新读取该经当天记录、保留不了的选择清空。
- `close()` 后：迟到的读取结果丢弃、不再发布状态；已经发出的保存或删除照常完成，成功后仍以原会话编号 `onDone(true, session)` 通知页面重读（与 `SequenceSheetFlow` 一致，会话编号保证不会关掉后来打开的面板）。测试“保存中关闭、再打开另一面板”：页面重读、新面板不被关掉。
- `STALE_RECORD` 的提示改为自动重读后的说法（“这一天的自由选品刚在别处改过，已重新读取，请核对后再保存”），写进 `Errors.ts` 或 `FreePanel.ts` 并测试，不沿用“请关闭面板重新打开”。

`SequenceSheetFlow` 加：`switchToFree()`——不保存，回调 `onSwitchToFree(date, scriptureId)`（构造参数新增此回调）；只在 `IMPACT` 视图且 `needsReaffirmation` 为真时提供（产品：“直达入口‘改用自由选品记录’，预填那天与那部经”）。`tests/sequence-sheet.test.mjs` 加一条：IMPACT 时调用 `switchToFree()` 不写入、回调带回日期与经典 id、之后迟到结果不发布。

- [ ] **Step 1**：按上面写失败的测试；**Step 2**：确认失败；**Step 3**：实现；**Step 4**：`scripts/check.ps1 -Quick` 通过；**Step 5**：提交 `git commit -m "自由选品面板的流程；影响预览加“改用自由选品记录”"`

### Task 5: 面板宿主组件，今日页改用它

把 `TodayPage.ets` 里打开面板的那部分原样移进共用组件，今日页行为不变；再加自由选品面板与“改用自由选品”切换。

**Files:**
- Create: `entry/src/main/ets/pages/record/DaySheetHost.ets`、`entry/src/main/ets/pages/today/FreeSheet.ets`
- Modify: `entry/src/main/ets/pages/today/TodayPage.ets`、`entry/src/main/ets/pages/today/SequenceSheet.ets`

**打开请求**（ArkTS 不支持匿名联合类型，用具名接口；每次打开都新建一个对象整体替换，宿主只监听整体替换）：

```ts
export type SheetKind = 'TASK' | 'FREE';

export interface SheetRequest {
  id: number;                 // 页面每次递增
  kind: SheetKind;
  date: string;               // 打开时那一刻要写的日期，之后不变（跨过日界、历史页换日期都不影响已打开的面板）
  task: DayTask | null;       // kind 为 TASK
  scriptureId: string | null; // kind 为 FREE 时预选的经
  dayScriptureIds: string[];  // 那天已有自由选品的经
}
```

**DaySheetHost**（`@ComponentV2`）：
- `@Param request: SheetRequest | null`、`@Param today: string`（只用于“今日/11月6日”的写法）、`@BuilderParam content: () => void`、`@Event onSaved: (taskId: string | null) => void`。`@Monitor('request')` 收到新请求时：在任何异步读取之前先记下 `request.date`，再读需要的数据（顺序任务读经名与品名、自由选品读经典列表），然后打开对应面板。
- **原样保留**今日页现有的：会话编号（`sheetSession`）与迟到结果不关后开的面板；`bindSheet` 的全部选项（`keyboardAvoidMode: SheetKeyboardAvoidMode.NONE`、颜色、`FIT_CONTENT`、拖动条）；保存成功后的处理由页面的 `onSaved` 做（记数圈动画 `animateTaskId`、`motionReduced`、`saveVibration` 都留在页面，宿主只回调）。
- **切换面板**（顺序面板的“改用自由选品记录”、以后任何“关一个开一个”）：把新请求存为 `pending`，先关当前面板；在 `bindSheet` 的 `onDisappear` 里先按会话编号清理旧面板（只清理与自己会话编号相同的状态，不无条件清空），清理完再取出 `pending` 打开。由此杜绝旧面板迟到的 `onDisappear` 清掉新面板。流程测试（presentation 里宿主的会话与待开请求逻辑写成纯函数或小类 `SheetSessions`，放 `presentation/SheetSessions.ts` 并测试）：顺序 → 自由选品、旧面板关闭回调迟到、新面板保持打开。
- 跨日界核对仍由**页面**在发请求前做：今日页现有的 `stillToday` 对**所有**入口都做（数量与顺序日课行、“＋”→“自由选品”、点今日自由选品小结），不只顺序日课；历史页不需要。

**FreeSheet**（设计稿 `sheet-free.html`、`sheet-free-clear.html`）：顶部与数量面板同样的行式（标题“自由选品”、日期“11月6日 今天”、右上“×”）；说明“临时诵读的品目，各填次数”；经典快捷项横排（横向 `Scroll`，`scrollBar(BarState.Off)`，选中墨绿，`id` `free-scripture-{index}`，读屏“法华经，已选中”）；没有经典时说明与“新建经典”（关闭面板后推 `scripture-edit`）；品目方块网格（每格显示序号，选中墨绿底，`id` `free-chapter-{ordinal}`，读屏“第2品 方便品，已选中/未选”，每格可点区域不小于 48vp）；选中项列表每行“第2品 方便品 − 1 ＋”（`free-minus-{ordinal}`、`free-count-{ordinal}`、`free-plus-{ordinal}`，“−/＋”读屏“第2品减少一次/增加一次”）；底部“共 4 品次 · 不计入顺序通读”；主按钮 `free-save`（`danger` 时红色描边），删除确认行同数量面板（`record-delete-confirm`）。状态全部来自 `FreeSheetFlow`。品目网格与选中项列表各自固定最大高度、在内部滚动，选品时面板高度不跳；固定高度只限滚动区，按钮与确认行不被裁掉。读取失败显示错误与“重试”。

**TodayPage**：改用 `DaySheetHost`；“＋”菜单加第一项“自由选品”（说明“临时诵读的品目，各填次数”）；“今天的自由选品”小节放在**日课分支之外**——今天没有任何日课、只有自由选品时也显示（空状态之下）；`view.freeDays` 非空时显示，小标题“今天的自由选品”，每行 `freeSummaryLine(line)`（`id` `today-free-{index}`），点一行发 `FREE` 请求并预选该经。从历史标签切回今日标签时重读（见 Task 6 的激活标志）。

- [ ] **Step 1**：`presentation/SheetSessions.ts` 与测试（会话编号、待开请求、迟到关闭回调）；只做搬移（宿主 + 今日页改用宿主），编译通过，C1/C2 设备用例 22 项全过。
- [ ] **Step 2**：加 `FreeSheet`、“＋”菜单项、今日小结（含没有日课时）与“改用自由选品”切换；编译通过。
- [ ] **Step 3**：真机测试库手动核对：“＋”→“自由选品”→选品、调次数、保存，今日小结出现；点小结修改、全部取消后删除并确认；只有自由选品、没有日课时小结仍显示；顺序面板“改用自由选品记录”切换顺畅、不残留。
- [ ] **Step 4**：提交 `git commit -m "面板宿主组件；自由选品面板；今日页自由选品小结与“＋”菜单入口"`

### Task 6: 历史页

**Files:**
- Create: `entry/src/main/ets/pages/history/HistoryPage.ets`、`entry/src/main/ets/pages/history/DateStrip.ets`
- Modify: `entry/src/main/ets/pages/Index.ets`（历史标签放 `HistoryPage`；向今日页与历史页传 `active: boolean`）、`entry/src/main/ets/pages/today/TaskRow.ets`（显示 `archivedTag`；行模型类型放宽为可接受 `HistoryRowModel`）

**HistoryPage**（设计稿 `history.html`、`history-month.html`）：
- 页头固定：标题“历史”（文楷，与今日页同级），右侧月份“2026年11月”（点击展开/收起整月，`id` `history-month`）；下面日期条（`DateStrip`）。只有下方列表滚动。
- 选中日期：默认今天。**重读时机**：选中日期变化、回到前台、本页保存成功、从别的标签切回历史（`active` 由 `Index` 的 `tab` 传入，`@Monitor('active')` 变为真时重读）。今日页同样在切回时重读。每次读取带递增编号，只接受最新一次、且日期仍是当前选中日期的结果（`SerialDatabase` 只保证不并发，不保证页面不接受过时结果）。读取顺序：`recordedDates(当前周或整月范围)`，再 `dayView(selected)`。
- 选中日期下：标题 `dayTitle(...)`，概览（同今日页的概览文字函数；没有日课不显示）；日课行用 `historyRow(task)` 与 `TaskRow`（`id` `history-row-{index}`）；未记录的点“补记”、已记录的点整行，都发 `TASK` 请求（`date` 为选中日期）。当天没有任何日课时显示“这一天还没有日课。”，**但不隐藏**下面的自由选品。
- 再下面：小标题“这一天的自由选品”，每行 `freeSummaryLine`（`id` `history-free-{index}`），点一行发 `FREE` 请求；“＋ 补记自由选品”（`id` `history-free-add`）。
- 选中的是 `FUTURE_RECORDED` 的日子（日界改晚后落在今天之后、已有记录）：只列已有记录的日课行与已有自由选品，可以点开修改或删除；不显示“补记”按钮与“补记自由选品”（产品 P-08：那天不能新建记录）。
- 读取失败：显示错误与“重试”，不清空日期条。
- 历史页包在 `DaySheetHost` 里（请求里的 `date` 为打开时的选中日期）。

**DateStrip**：
- 周模式：左箭头（`id` `history-prev-week`）、七格（`id` `history-day-{date}`，星期与日数；`RECORDED` 墨色、`EMPTY` 浅灰、`FUTURE` 更浅且不可点、`FUTURE_RECORDED` 可点，选中格墨绿圆角底；每格可点区域不小于 48vp）、右箭头（`history-next-week`，已到本周时不可点）；横向滑动也换周（`PanGesture` 水平，阈值 40vp）。
- 整月模式：七列网格，同样的格子与状态；点日期选中并收起回周模式。
- 读屏：每格读“11月4日 周三，已记录，已选中”/“没有记录”/“未来日期，不可选”。
- 大字号：日期条与行内数字按产品“状态与无障碍”在约 2 倍字号下不重叠（格子随字号增高，月份标题换行可接受）。

- [ ] **Step 1**：`TaskRow` 接受历史行（显示“已归档”小标签），编译通过、今日页不变。
- [ ] **Step 2**：写 `DateStrip` 与 `HistoryPage`，接入标签与 `active`；编译通过。
- [ ] **Step 3**：真机测试库手动核对：前一天补记一项数量日课（行变已记录、日期格变墨色）；在今日页记一笔后切回历史，今天的数据已刷新；整月展开与选择；没有日课但有自由选品的日子；在前一天补记自由选品；未来日期不可点。截图对照设计稿，浅色与深色各一组。
- [ ] **Step 4**：提交 `git commit -m "历史页：周日期条与整月、某天的日课列表与补记、这一天的自由选品；切换标签时重读"`

### Task 7: 设备用例

**Files:**
- Create: `entry/src/ohosTest/ets/test/UiHelpers.ets`、`entry/src/ohosTest/ets/test/HistoryUi.test.ets`
- Modify: `entry/src/ohosTest/ets/test/TodayUi.test.ets`（改用 `UiHelpers`）、测试入口的注册、`scripts/device-test.ps1`（`-Expected` 按新增条数；ASCII、CRLF）

**测试库**：应用只在冷启动时按启动参数选库（`EntryAbility.onCreate`）。`UiHelpers` 提供**一次性、可重复调用**的初始化：整个界面测试运行只生成一个测试库名、只清理一次旧库、只冷启动一次应用并核实库文件已建出；`TodayUi` 与 `HistoryUi` 两组都调用它，拿到同一个已核实的库名；任何一组都不得另起库名、切库或清理别组的库。`byId`、`formField`、`tapText`、`type`、`shows`、`closeKeyboard`、`backToToday`、`requireTestDatabase`、`openPanel`、`createUiScripture` 都移进 `UiHelpers` 导出。

**“昨天”的日课**：新建页的开始日期可以改为过去（`CountTaskFields` 的 `task-start` 打开 `TaskCreatePage` 的日期选择器，允许过去日期）。**先**调查并写好设备上操作这个日期选择器选昨天的步骤（`Driver` 对日期选择器的操作方式，必要时按控件结构点前一天）；用例 1、3 都用它建“开始日期为昨天”的日课。确实无法自动化时：在 `ohosTest` 里经同一个已核实的测试库路径（`entry` 模块的 `rdb` 目录）用现有业务服务建任务后关闭连接，再让应用重读——不得在测试进程里调用 `appServices()` 期待拿到应用进程的实例，不在应用里加测试后门。两条路都走不通时停下来报告，不把历史用例改成只测今天。

用例（每条开头 `backToToday`，再点“历史”标签）：
1. `historyBackfillsYesterdayAndMarksTheDay`：新建普通日课“历史补记测试”（声、目标 100、开始日期昨天）；历史页点昨天 → 行有“补记” → 面板填 80 → 保存 → 行显示“80”、昨天的日期格读屏为“已记录”。
2. `freeChaptersAreSavedFromTodayAndClearedFromHistory`：先建一部 3 品经（`createUiScripture`）；今日页“＋”→“自由选品”→ 选第1、第3品，第3品次数加到 2 → 保存 → 今日小结为“界面测试经 · 3 品次 · 第1品 ×1 · 第3品 ×2”；切到历史今天 → 同一行 → 点开 → 取消两品 → “删除这天的自由记录” → 确认 → 行消失。
3. `editingAnOldSequentialDayAsksToReaffirmAndCanSwitchToFree`：顺序通读日课（3 品经、开始日期昨天）；历史昨天记 2 品、今天记 1 品；回到昨天把 2 改为 1 → 进入影响预览（今天的起始品第3品 → 第2品）→“返回修改”回编辑 → 再保存进入预览 → “改用自由选品记录” → 自由选品面板打开、预选该经、日期为昨天 → 关闭；昨天仍是 2 品。
4. `confirmingTheImpactRewritesLaterStarts`：接 3 的数据（或同法新建），昨天 2 → 1，进入影响预览后点“确认调整记录” → 重开昨天显示 1 品；今天的行小字为“第2品 · 下次第3品 …”（起始品已改）。

- [ ] **Step 1**：`UiHelpers` 与日期选择器操作步骤（先在测试库上手动核实一次）；`TodayUi` 改用 `UiHelpers`，22 项仍全过。
- [ ] **Step 2**：写 4 条历史用例；完整检查、签名、设备测试全过。
- [ ] **Step 3**：提交 `git commit -m "设备用例：历史补记、自由选品保存与清空、改旧日子的影响预览（返回、改用自由选品、确认）"`

### Task 8: 文档与设计稿同步

- [ ] **产品规划**：历史页的日期条交互（按周、滑动与箭头、整月展开）；未来日期“没有记录的不可点、日界改晚后已有记录的可点进修改”（改正“未来日期不可点”的说法）；第 174 行附近“前一天／后一天”的说法改为周日期条；历史行“补记”打开面板、不在行上直接按目标保存；今日页的自由选品小结（没有日课时也显示）；“＋”菜单的“自由选品”；第 196 行附近自由选品面板的“选日期”改为“日期由入口决定：‘＋’为今天，历史页为所选那天”；经典快捷项排序。
- [ ] **技术设计**：面板宿主组件是三种面板唯一的打开入口（今日、历史共用），打开请求带日期快照；`SheetSessions`、`FreeSheetFlow` 的位置；`FreeChapterService.scripturesByRecentUse`；页面切回时重读与只接受最新读取。
- [ ] **质量与验收**：AC-15 补“界面：设备 `HistoryUi.test.ets`（返回、改用自由选品、确认）”；AC-12、AC-13 的界面行；新增历史补记、自由选品清空即删除、改用自由选品记录、日界改晚后“明天”已有记录可改的验收行（编号接 AC-52）；只登记实际覆盖的。
- [ ] **工作清单**：删除 C3 一条，以及 C2 留下的“未验证的界面路径”中已被 `HistoryUi` 覆盖的部分（“记录刚在别处更新过”“前后对不上”两种视图若仍未在设备上覆盖，保留并写明下一步）；现状改为 C1～C3 已完成；C4 标为下一个。
- [ ] **设计稿**：`history.html`、`history-month.html`、`sheet-free.html`、`sheet-free-clear.html`、`today.html`（自由选品小结、“＋”菜单）按成品对齐。
- [ ] 运行 `node --test tests/docs-maintenance.test.mjs`；完整检查；提交 `git commit -m "同步 C3 文档与设计稿"`
