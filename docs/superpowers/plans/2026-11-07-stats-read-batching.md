# 统计读取：分项明细按任务一次读完 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 多年数据下统计读取不超过 500 毫秒：带子任务的日课，其分项明细从“每天一次查询”改为“每项日课一次查询”。

**Architecture:** 只改 `application/DailyRecordRepository.ts` 的 `entriesFrom`：先按日期读出这项日课的日记录（原样一次查询），若其中有分项（SUBTASK）记录，再用一次带 `JOIN` 的查询读出这些记录的全部分项明细，按记录 id 分组后还原 `DailyEntry`。返回值与排序不变，求和仍由调用方走 `dayActual`。`findRecord` 只读一天，保持现状。`entriesFrom` 的两个调用方（`StatsService` 的统计、`TaskService.checkRecordsFit` 的改目标检查）都随之受益，不改调用方。

**Tech Stack:** HarmonyOS SDK 26、ArkData（设备）、`node:sqlite`（电脑端测试替身）、`@ohos/hypium`、DevEco 自带 Node 24、hvigor、hdc。

**依据（2026-11-07 在 MIA-AL00 上分段实测，临时用例未入库）：** 5 项数量日课各 5 年每日记录（9,730 条日记录，其中一项带 3 个子任务、1,826 条分项记录），一项顺序通读 600 天，305 天自由选品。`overview()` 三次为 1,546、1,472、1,267 毫秒。分段：

| 段 | 耗时 | 查询次数 |
|---|---|---|
| 带子任务那项日课的 `entriesFrom` | 905 ms | 1,827 |
| 其余 4 项数量日课的 `entriesFrom` | 95 / 51 / 37 / 31 ms | 各 1 |
| 顺序通读的 `entriesFrom` + `readSequence` | 28 + 36 ms | 1 + 3 |
| 目标版本、自由选品两项、经典 | 3 + 11 + 9 + 2 ms | 6 + 1 + 1 + 3 |

分项明细逐条查询占了约七成。其余各段相加约 340 毫秒，改完预计 400 毫秒上下；顺序通读的日记录被读两遍（28 毫秒）暂不处理，复测仍超线再说。

**执行约定：** 代码由 Codex 编写，主会话审查、跑检查与设备复测。`entry/src/ohosTest/ets/test/Services.test.ets` 里此刻有一段未提交的临时测量用例 `tempStatsSegments`（造同样的数据量、分段计时），Task 2 复测用它，复测后撤销，**不入库**。

---

## 文件结构

| 文件 | 职责 |
|---|---|
| `entry/src/main/ets/application/DailyRecordRepository.ts`（改） | `entriesFrom` 分项明细批量读取；单条还原逻辑拆成接收已读明细的纯函数 |
| `tests/daily-record-service.test.mjs`（改） | 查询次数不随分项记录天数增长、还原内容不变 |
| `docs/work.md`、`docs/technical-design.md`（改） | 关闭“统计读取偏慢”，统计计算一节按复测结果改写 |

---

### Task 1: 分项明细按任务一次读完

**Files:**
- Modify: `entry/src/main/ets/application/DailyRecordRepository.ts:33-60`
- Test: `tests/daily-record-service.test.mjs`（文件末尾追加；沿用文件里现有的 `subtaskTask`、`countTask`、`at`）

- [ ] **Step 1: 写失败的测试**

在文件顶部的 import 里加：

```js
import { entriesFrom } from '../entry/src/main/ets/application/DailyRecordRepository.ts';
```

文件末尾追加：

```js
// 只数查询次数，其余照常执行；用来守护“分项明细不逐天查询”。
function countingQueries(tx) {
  const counter = { queries: 0 };
  const sql = {
    run: (statement, args) => tx.run(statement, args),
    update: (statement, args) => tx.update(statement, args),
    query: (statement, args) => {
      counter.queries++;
      return tx.query(statement, args);
    },
  };
  return { counter, sql };
}

test('a task\'s subtask details are read in one query however many days hold them', async () => {
  const services = await openServices();
  const { records, db } = services;
  const { id, morning, evening } = await subtaskTask(services);
  await records.replaceDailySubtasks(at(id, '2026-11-02'), [{ key: morning, quantity: 200 }, { key: evening, quantity: 100 }]);
  await records.replaceDailySubtasks(at(id, '2026-11-03'), [{ key: morning, quantity: 150 }, { key: evening, quantity: 0 }]);
  await records.setDailyQuantity(at(id, '2026-11-04'), 420);
  await records.replaceDailySubtasks(at(id, '2026-11-05'), [{ key: morning, quantity: 50 }, { key: evening, quantity: 300 }]);
  const byKey = values => [...values].sort((a, b) => (a.key < b.key ? -1 : 1));

  let queries = 0;
  const entries = await db.transaction(async tx => {
    const counted = countingQueries(tx);
    const result = await entriesFrom(counted.sql, id, '2026-11-01');
    queries = counted.counter.queries;
    return result;
  });

  assert.equal(queries, 2);
  assert.deepEqual(entries, [
    { date: '2026-11-02', entry: { mode: 'SUBTASK', values: byKey([{ key: morning, quantity: 200 }, { key: evening, quantity: 100 }]) } },
    { date: '2026-11-03', entry: { mode: 'SUBTASK', values: byKey([{ key: morning, quantity: 150 }, { key: evening, quantity: 0 }]) } },
    { date: '2026-11-04', entry: { mode: 'DIRECT', quantity: 420 } },
    { date: '2026-11-05', entry: { mode: 'SUBTASK', values: byKey([{ key: morning, quantity: 50 }, { key: evening, quantity: 300 }]) } },
  ]);
});

test('a task without subtask records reads its days in a single query, from the given date', async () => {
  const services = await openServices();
  const { records, db } = services;
  const id = await countTask(services);
  await records.setDailyQuantity(at(id, '2026-11-02'), 300);
  await records.setDailyQuantity(at(id, '2026-11-04'), 500);
  let queries = 0;
  const entries = await db.transaction(async tx => {
    const counted = countingQueries(tx);
    const result = await entriesFrom(counted.sql, id, '2026-11-03');
    queries = counted.counter.queries;
    return result;
  });
  assert.equal(queries, 1);
  assert.deepEqual(entries, [{ date: '2026-11-04', entry: { mode: 'DIRECT', quantity: 500 } }]);
});
```

- [ ] **Step 2: 运行，确认第一个用例失败**

Run: `node --import ./tests/register-ets.mjs --test tests/daily-record-service.test.mjs`
Expected: 第一个新用例 FAIL，`queries` 实际为 4（1 次日记录 + 3 天分项各 1 次），期望 2；第二个新用例 PASS（现状已是 1 次）。

- [ ] **Step 3: 实现**

`DailyRecordRepository.ts` 中把 `entryOf` 与 `entriesFrom` 改为：

```ts
type SubtaskValues = { key: string; quantity: number }[];

// 按记录模式还原一条日记录；分项记录的明细由调用方预先读出（按子项键排序）。
function entryWith(row: SqlRow, values: SubtaskValues): DailyEntry {
  const mode = String(row['mode']);
  if (mode === 'SUBTASK') return { mode: 'SUBTASK', values: values };
  const quantity = Number(row['actual_quantity']);
  return mode === 'DIRECT' ? { mode: 'DIRECT', quantity: quantity } : { mode: 'SEQUENTIAL', quantity: quantity };
}

function detailValues(details: SqlRow[]): SubtaskValues {
  return details.map((detail: SqlRow) => ({ key: String(detail['subtask_key']), quantity: Number(detail['actual_quantity']) }));
}

// 单条记录（findRecord）仍按记录 id 读明细。
async function entryOf(sql: SqlExecutor, row: SqlRow): Promise<DailyEntry> {
  if (String(row['mode']) !== 'SUBTASK') return entryWith(row, []);
  const details = await sql.query(
    'SELECT subtask_key, actual_quantity FROM daily_subtask_detail WHERE record_id = ? ORDER BY subtask_key',
    [String(row['id'])]);
  return entryWith(row, detailValues(details));
}

/**
 * 某任务在 fromDate 及以后各日的记录内容，按日期升序。
 * 分项明细按任务一次读出再按记录分组，查询次数不随天数增长（多年数据下逐天查询会让统计慢到秒级）。
 */
export async function entriesFrom(sql: SqlExecutor, taskId: string, fromDate: LocalDate): Promise<DatedEntry[]> {
  const rows = await sql.query(
    'SELECT id, local_date, mode, actual_quantity FROM daily_record WHERE task_id = ? AND local_date >= ? ORDER BY local_date',
    [taskId, fromDate]);
  const details = new Map<string, SqlRow[]>();
  if (rows.some((row: SqlRow): boolean => String(row['mode']) === 'SUBTASK')) {
    const detailRows = await sql.query(
      'SELECT d.record_id, d.subtask_key, d.actual_quantity FROM daily_subtask_detail d ' +
      'JOIN daily_record r ON r.id = d.record_id WHERE r.task_id = ? AND r.local_date >= ? ' +
      'ORDER BY d.record_id, d.subtask_key',
      [taskId, fromDate]);
    for (const detail of detailRows) {
      const recordId = String(detail['record_id']);
      const list = details.get(recordId);
      if (list === undefined) details.set(recordId, [detail]);
      else list.push(detail);
    }
  }
  return rows.map((row: SqlRow): DatedEntry => {
    const found = details.get(String(row['id']));
    const dated: DatedEntry = { date: String(row['local_date']), entry: entryWith(row, detailValues(found === undefined ? [] : found)) };
    return dated;
  });
}
```

`findRecord` 继续调用 `entryOf`，不改。

- [ ] **Step 4: 运行，确认通过**

Run: `node --import ./tests/register-ets.mjs --test tests/daily-record-service.test.mjs tests/stats-service.test.mjs tests/task-service.test.mjs tests/day-query-service.test.mjs tests/layering.test.mjs`
Expected: 全部 PASS（统计与改目标检查的既有用例覆盖了 `entriesFrom` 的两个调用方）。

- [ ] **Step 5: 完整检查**

Run: `pwsh -File scripts/check.ps1`
Expected: `==> check.ps1 passed`（含两个包的编译与 `tsc`）。

---

### Task 2: 设备复测与回归

- [ ] **Step 1: 复测耗时**（工作区里未提交的 `tempStatsSegments` 用例）：签名两个目标并安装（命令见 README），运行
`hdc shell aa test -b com.app.nianji -m entry_test -s unittest NianjiTestRunner -s class ServicesOnArkData#tempStatsSegments -s timeout 1500000`，
再 `hdc shell "hilog -x" | Select-String "PERF "` 读结果。
Expected: `entries:4:COUNT:subtask` 的 `queries=2`；`PERF overview` 三次都不超过 500 毫秒。

- [ ] **Step 2: 超线时**：若仍超过 500 毫秒，再按分段数字处理下一大头（候选：顺序通读的日记录读两遍——统计改为从 `readSequence` 的结果取当日品数，省掉一次 `entriesFrom`），改后同样复测；不在没有数字支撑时追加其他优化。

- [ ] **Step 2a（Task 1 后复测仍超线，已执行）**：Task 1 后实测 `overview()` 为 758、786、797 毫秒；分段为带子任务那项 228 ms / 2 次查询，其余 4 项数量日课各 57～68 ms / 1 次查询，即每行约 0.03 ms，瓶颈转为逐行跨原生层取行。改设备端数据库端口的读取路径（`infrastructure/RdbDatabase.ets` 的 `query`，店面连接与事务连接两处）：查询改用 `querySqlWithoutRowCount`（不预先统计行数，返回 `LiteResultSet`），读取改为 `getRows(批量)` 循环到返回空数组，保留 bigint 转 number 与 `finally` 里 `close()`；`run`、`update` 不动。两接口分别自 API 23、18 起提供，应用最低兼容 SDK 26，无需兼容分支。临时用例改为 `overview()` 连读 5 次、按最大值判定。所有查询（含提交前的 `PRAGMA foreign_key_check`）都改走新路径，所以回归跑完整设备套件（`scripts/device-test.ps1`，29 例）。复测仍超线时，最多再按分段数字试一个手段（如 `getRowsData` 免逐行对象，或数据库以外的计算），之后如实记录，不再叠加。

- **Step 2a 结果**：同样数据量 `overview()` 连读 5 次为 1,110、1,125、976、1,099、1,159 毫秒，普通日课每项 107～127 毫秒，比逐行 `getRow` 慢近一倍，已撤回；按止损约定不再叠加手段，Task 1 单独提交，剩余差距记入工作清单待用户决定。

- [ ] **Step 3: 撤销临时用例**：`git checkout -- entry/src/ohosTest/ets/test/Services.test.ets`，`git status` 确认该文件无改动。

- [ ] **Step 4: 设备回归**：重新签名测试包并安装，运行 `-s class ServicesOnArkData`（读日记录的服务冒烟用例在这一套）。Expected: 9/9 通过。界面用例不受影响（界面不直接用 `entriesFrom`，统计页只是读得更快），不跑。

---

### Task 3: 文档与提交

- [ ] **工作清单**（`docs/work.md`）：达标时删除“统计读取偏慢”一条，后面各项序号顺延；未达标时把该条改为复测数字与下一步。
- [ ] **技术设计**（`docs/technical-design.md` 统计计算一节）：把“统计仍每次全量现算，不缓存；多年数据下的读取耗时已实测超线，改进见工作清单。”改为“统计每次全量现算、不缓存；日记录与分项明细按任务各一次查询读出（`entriesFrom`），查询次数不随天数增长。”（只写含义，不写耗时数值。）
- [ ] 运行 `node --test tests/docs-maintenance.test.mjs`，再 `pwsh -File scripts/check.ps1 -Quick`。
- [ ] **提交**（用户已授权本项改完直接提交）：提交说明写清改动、分段实测前后数字、数据量与设备。

```bash
git add entry/src/main/ets/application/DailyRecordRepository.ts tests/daily-record-service.test.mjs docs/work.md docs/technical-design.md docs/superpowers/plans/2026-11-07-stats-read-batching.md
git commit
```
