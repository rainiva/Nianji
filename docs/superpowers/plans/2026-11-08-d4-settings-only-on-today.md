# 设置入口只留在今日页 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 去掉历史页和统计页页头右上角的设置齿轮，设置入口只保留在今日页。

**Architecture:** 纯删除：两页各删一个齿轮按钮与对应 import；设置路由 `settings` 本来由今日页用同一方式推入，不动。历史、统计两页在切回标签（`active`）与数据变化（`signals.dataVersion`）时本就会重读，不依赖从设置页返回时的回调，删除后不丢刷新。

**Tech Stack:** ArkUI、`@ohos/hypium`。

---

**用户已确认（2026-11-08）：** 设置按钮只留在今日页。理由：设置是低频入口；历史页页头已经很挤（标题、上一月、月份、下一月再加齿轮），统计页的齿轮与内容无关；从其他页去设置只多一步（先回今日页）。

**不做：** 不加第四个标签，也不把设置放进今日页的“＋”菜单。

**已核实：** 代码里只有今日页（`TodayPage.ets:209` 恢复备份后的跳转、`:336` 齿轮）会推入设置页，历史、统计页的齿轮是仅有的另两处入口；其余页面不跳设置。

**执行约定：** 同 D1。设备测试安装到手机须用户授权。

## 文件结构

| 文件 | 职责 |
|---|---|
| `entry/src/main/ets/pages/history/HistoryPage.ets`（改） | 页头去掉齿轮 |
| `entry/src/main/ets/pages/stats/StatsPage.ets`（改） | 页头去掉齿轮 |
| `entry/src/ohosTest/ets/test/SettingsUi.test.ets`（改，第 109～123 行） | 守护“只有今日页有设置入口” |
| `docs/product.md`、`docs/design/README.md`、`docs/design/history*.html`、`stats*.html`（改） | 规则与设计稿同步 |

---

### Task 1: 删除两页的齿轮

**Files:**
- Modify: `entry/src/main/ets/pages/history/HistoryPage.ets:10,153-161`
- Modify: `entry/src/main/ets/pages/stats/StatsPage.ets:10,332-339`

- [ ] **Step 1: 先改设备测试（让它在旧代码上失败）**

`entry/src/ohosTest/ets/test/SettingsUi.test.ets` 把 `gearOpensSettingsFromEveryTab` 整个用例替换为：

```ts
    it('settingsIsOnlyReachedFromTodayTab', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      await backToToday(driver);
      await tapText(driver, '今日');
      await (await byId(driver, 'today-settings')).click();
      await byId(driver, 'settings-dark');
      await driver.triggerKey(KeyCode.KEYCODE_BACK);
      await gone(driver, ON.id('settings-dark'));
      await byId(driver, 'today-settings');
      await tapText(driver, '历史');
      await gone(driver, ON.id('history-settings'));
      await tapText(driver, '统计');
      await gone(driver, ON.id('stats-settings'));
      await tapText(driver, '今日');
    });
```

- [ ] **Step 2: 删除齿轮**

`HistoryPage.ets`：删除 `pageHead()` 里 `Button({ type: ButtonType.Circle }) { Icon({ path: ICON_SETTINGS ... }) } ... .onClick(... pushPathByName('settings' ...)` 整块（约第 153～161 行），并从第 10 行 import 去掉 `ICON_SETTINGS`。

`StatsPage.ets`：删除 `build()` 里同样的齿轮 Button 整块（约第 332～339 行），并从第 10 行 import 去掉 `ICON_SETTINGS`。标题 `Text('统计')` 已有 `layoutWeight(1)`，保持不变。

- [ ] **Step 3: 编译与完整检查**

Run: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`
Expected: 全部通过（含编译；若仍有对 `history-settings`、`stats-settings` 的引用，编译或测试会指出）

- [ ] **Step 4: 提交**

```bash
git add entry/src/main/ets/pages/history/HistoryPage.ets entry/src/main/ets/pages/stats/StatsPage.ets entry/src/ohosTest/ets/test/SettingsUi.test.ets
git commit -m "设置入口只留在今日页：去掉历史页与统计页的齿轮"
```

---

### Task 2: 设备验证

- [ ] **Step 1: 设备测试（先请用户授权安装）**

只跑 `SettingsUi` 套件，按汇总行判定。
- [ ] **Step 2: 真机看一眼**：历史页页头现在是标题、上一月、月份、下一月，是否仍对齐、月份标题有没有变宽或被挤；统计页标题单独一行。若历史页页头需要调整（如月份居中），记入工作清单，不在本计划里做。

---

### Task 3: 文档与设计稿

**Files:**
- Modify: `docs/product.md:169`
- Modify: `docs/design/README.md:42`
- Modify: `docs/design/history.html`、`history-month.html`、`stats.html`、`stats-empty.html`、`stats-more.html`

- [ ] **Step 1: 产品规划**

`docs/product.md` 第 169 行“设置入口在这三页页头的右上角，为墨绿色齿轮图标（读屏读作‘设置’）。”改为“设置入口只在今日页页头右上角，为墨绿色齿轮图标（读屏读作‘设置’）；历史、统计页没有。”

- [ ] **Step 2: 设计规范**

`docs/design/README.md` 第 42 行“右上角为‘＋’（仅今日）与墨绿齿轮”改为“今日页右上角为‘＋’与墨绿齿轮（历史、统计页没有）”。

- [ ] **Step 3: 设计稿**

在仓库根目录运行（一次性命令，不入库）：

```bash
node -e "
const fs=require('fs');
for (const f of ['history','history-month','stats','stats-empty','stats-more']) {
  const p='docs/design/'+f+'.html';
  const s=fs.readFileSync(p,'utf8');
  const t=s.replace(/<span class=\"icon-btn\" aria-label=\"设置\">.*?<\/svg><\/span>/s,'').replace('<div class=\"head-actions\"></div>','');
  if (s===t) throw new Error('no change: '+p);
  fs.writeFileSync(p,t);
}"
```
然后 `grep -c 'aria-label="设置"' docs/design/history.html docs/design/stats.html` 应为 0；在浏览器打开 `docs/design/history.html` 与 `stats.html`（README 里的本地服务器命令）看页头不乱。

- [ ] **Step 4: 文档检查**

Run: `node --test tests/docs-maintenance.test.mjs tests/design-colors.test.mjs`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add docs/product.md docs/design
git commit -m "文档与设计稿：设置入口只在今日页"
```

---

## 自查

- 覆盖：删除（Task 1）、设备守护“只有今日页有入口”（Task 1 Step 1）、真机观感（Task 2）、产品规划与设计稿（Task 3）。
- 不含：历史页页头的重新排版（看了真机再定）、其他入口。
- 与“顶底毛玻璃”（D8）互不依赖，但页头变简单后毛玻璃的页头更干净；两者都改 `HistoryPage.ets` 与 `StatsPage.ets` 的页头，先做本计划再做毛玻璃。
