import { afterEach, beforeAll, describe, expect, it } from '@ohos/hypium';
import { common } from '@kit.AbilityKit';
import { Component, Driver, MatchPattern, ON, On } from '@kit.TestKit';
import { KeyCode } from '@kit.InputKit';
import {
  refresh, seedCountTask, seedDefaultScripture, seedFixedTask, seedFreeDay, seedQuantity, seedScripture,
  seedSequenceDay, seedSequenceTask, seedToday
} from './Seed';
import {
  backToToday, byId, closeKeyboard, FAST_SCROLL, formField, gone, initializeUiDatabase,
  requireTestDatabase, saveTask, shows, tapText, type
} from './UiHelpers';

async function scrollTo(driver: Driver, selector: On): Promise<Component> {
  // 详情覆盖列表时只滚当前页，不误操作导航栈后面的统计列表。
  const detail = await driver.findComponent(ON.id('stats-detail-scroll'));
  let scroll = detail;
  if (scroll === null || scroll === undefined) {
    scroll = await driver.findComponent(ON.id('stats-list-scroll'));
  }
  if (scroll === null || scroll === undefined) {
    scroll = await driver.findComponent(ON.id('today-list'));
  }
  if (scroll === null || scroll === undefined) throw new Error('No page scroll container');
  const found = await scroll.scrollSearch(selector);
  if (found === null || found === undefined) throw new Error('No matching component after scrolling');
  return found;
}

async function stats(driver: Driver): Promise<void> {
  await backToToday(driver);
  // 从今日进入，统计页标题尚未显示，避免把同名标题当作标签点击。
  await tapText(driver, '统计');
  // 页头固定，列表保留滚动位置；仍等实际统计内容出现再操作。
  let ready: boolean = false;
  for (let attempt = 0; attempt < 50; attempt++) {
    const days = await driver.findComponent(ON.id('stats-days'));
    const empty = await driver.findComponent(ON.id('stats-empty'));
    const section = await driver.findComponent(ON.id('stats-row-', MatchPattern.STARTS_WITH));
    if ((days !== null && days !== undefined) || (empty !== null && empty !== undefined) ||
      (section !== null && section !== undefined)) {
      ready = true;
      break;
    }
    await driver.delayMs(100);
  }
  if (!ready) throw new Error('Statistics page did not appear after tapping the tab');
  const scroll = await driver.waitForComponent(ON.id('stats-list-scroll'), 5000);
  if (scroll === null || scroll === undefined) throw new Error('No page scroll container');
  await scroll.scrollToTop(FAST_SCROLL);
  await byId(driver, 'stats-days');
}

async function recordedDays(driver: Driver): Promise<number> {
  let line: string = await (await byId(driver, 'stats-days')).getText();
  // 默认字号是带 Span 的 Text；大字号换行容器需按顺序拼接子 Text。
  if (line === '') {
    const texts = await driver.findComponents(ON.type('Text').within(ON.id('stats-days')));
    if (texts !== null && texts !== undefined) {
      for (const text of texts) line += await text.getText();
    }
  }
  const match = /记录\s*([\d,]+)\s*天/.exec(line);
  if (match === null) throw new Error(`No recorded-day number in stats-days: ${line}`);
  return Number(match[1].replace(/,/g, ''));
}

async function taskRowId(driver: Driver, name: string): Promise<string> {
  // 重读时旧模型仍在；允许新节尚未出现，并且每次重取滚动容器，不保留跨刷新的组件。
  let ready: boolean = false;
  for (let attempt = 0; attempt < 50; attempt++) {
    const scroll = await driver.findComponent(ON.id('stats-list-scroll'));
    if (scroll !== null && scroll !== undefined) {
      const nameText = await scroll.scrollSearch(
        ON.type('Text').text(name).within(ON.id('stats-row-', MatchPattern.STARTS_WITH)));
      if (nameText !== null && nameText !== undefined) {
        ready = true;
        break;
      }
    }
    await driver.delayMs(100);
  }
  if (!ready) throw new Error(`Statistics did not reload the new section for ${name}`);
  const sections = await driver.findComponents(ON.id('stats-row-', MatchPattern.STARTS_WITH));
  for (const section of sections) {
    try {
      const id = await section.getId();
      const title = await driver.findComponent(ON.type('Text').text(name).within(ON.id(id)));
      if (title !== null && title !== undefined) return id;
    } catch {
      // 滚出屏幕的节句柄会失效，跳过
      continue;
    }
  }
  throw new Error(`No statistics section for ${name}`);
}

async function sectionId(driver: Driver, name: string): Promise<string> {
  const rowId = await taskRowId(driver, name);
  await (await byId(driver, rowId)).click();
  await byId(driver, 'stats-detail-scroll');
  const id = `stats-section-${rowId.slice('stats-row-'.length)}`;
  await byId(driver, id);
  return id;
}

async function sectionText(driver: Driver, id: string, text: string): Promise<void> {
  const found = await scrollTo(driver, ON.type('Text').text(text).within(ON.id(id)));
  expect(await found.getText()).assertEqual(text);
}

export default function statsUiTests(context: common.UIAbilityContext): void {
  describe('StatsUi', (): void => {
    beforeAll(async (): Promise<void> => { await initializeUiDatabase(context); });
    afterEach(async (): Promise<void> => {
      const driver = Driver.create();
      await backToToday(driver);
    });

    it('statsShowsTotalsAndLongGoal', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      const name = '念佛-统计-累计用例';
      await stats(driver);
      const before = await recordedDays(driver);
      await backToToday(driver);
      const task: string = await seedCountTask(name, 1, 1000, 100);
      await seedQuantity(task, await seedToday(), 400);
      await refresh(driver, ON.id('today-row-', MatchPattern.STARTS_WITH).text(name, MatchPattern.CONTAINS));
      await stats(driver);
      const after = await recordedDays(driver);
      expect(after === before || after === before + 1).assertTrue();
      const rowId = await taskRowId(driver, name);
      const rowValue = await scrollTo(driver, ON.id(`stats-row-value-${rowId.slice('stats-row-'.length)}`));
      const value = await rowValue.getText();
      const id = await sectionId(driver, name);
      const taskId = rowId.slice('stats-row-'.length);
      const detailValue = await scrollTo(driver, ON.id(`stats-value-${taskId}`));
      const detailUnit = await byId(driver, `stats-unit-${taskId}`);
      expect(`${await detailValue.getText()} ${await detailUnit.getText()}`).assertEqual(value);
      await sectionText(driver, id, '目标 1,000 声 · 50%');
      // 新建的日课只有今天这一条记录：本年与本月润玉卡均为 400 声，不含使用前累计。
      const yearVal = await scrollTo(driver, ON.id(`stats-year-${taskId}`));
      const monthVal = await scrollTo(driver, ON.id(`stats-month-${taskId}`));
      expect(await yearVal.getText()).assertEqual('400 声');
      expect(await monthVal.getText()).assertEqual('400 声');
      await sectionText(driver, id, '已记录 1 天');
      await sectionText(driver, id, '总累计含使用前 100 声');
      await scrollTo(driver, ON.id(`stats-lotus-${taskId}`).within(ON.id(id)));
    });

    it('statsShowsSequentialRoundAndChapterTable', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      const name = '顺序-统计-本轮用例';
      const scripture = '统计经-本轮用例';
      await backToToday(driver);
      const seededScriptureId: string = await seedScripture(scripture);
      const task: string = await seedSequenceTask(name, seededScriptureId, 1);
      await seedSequenceDay(task, await seedToday(), 1);
      await refresh(driver, ON.id('today-row-', MatchPattern.STARTS_WITH).text(name, MatchPattern.CONTAINS));
      await stats(driver);
      const id = await sectionId(driver, name);
      await sectionText(driver, id, '本应用 0 部');
      await sectionText(driver, id, '第 1 部 · 本轮进度');
      await sectionText(driver, id, '1 / 3 品');
      await sectionText(driver, id, '续读 第2品 乙品');
      const chapter = await scrollTo(driver, ON.id('stats-chapter-', MatchPattern.STARTS_WITH).within(ON.id(id)));
      const chapterId = await chapter.getId();
      const scriptureId = chapterId.slice('stats-chapter-'.length, chapterId.lastIndexOf('-'));
      // 默认精简为品名与“N 次”两列（无表头与口径长注）；先确认紧凑态，再点击“展开详情”切换为四列。
      await scrollTo(driver, ON.id(`stats-chapter-${scriptureId}-2`));
      const compactCells = await driver.findComponents(ON.type('Text').within(ON.id(`stats-chapter-${scriptureId}-1`)));
      const compactValues: string[] = [];
      for (const cell of compactCells) compactValues.push(await cell.getText());
      expect(compactValues.includes('第1品')).assertTrue();
      expect(compactValues.includes('甲品')).assertTrue();
      expect(compactValues[compactValues.length - 1]).assertEqual('1 次');
      let toggle = await driver.findComponent(ON.id(`stats-sources-toggle-${scriptureId}`));
      if (toggle === null || toggle === undefined) {
        await (await byId(driver, 'stats-detail-scroll')).scrollToTop(FAST_SCROLL);
        toggle = await driver.findComponent(ON.id(`stats-sources-toggle-${scriptureId}`));
      }
      if (toggle === null || toggle === undefined) {
        toggle = await scrollTo(driver, ON.id(`stats-sources-toggle-${scriptureId}`));
      }
      await toggle.click();
      await driver.delayMs(300);
      let row1 = await driver.findComponent(ON.id(`stats-chapter-${scriptureId}-1`));
      if (row1 === null || row1 === undefined) {
        await scrollTo(driver, ON.id(`stats-chapter-${scriptureId}-2`));
      }
      const cells = await driver.findComponents(ON.type('Text').within(ON.id(`stats-chapter-${scriptureId}-1`)));
      const values: string[] = [];
      for (const cell of cells) values.push(await cell.getText());
      expect(values.includes('第1品')).assertTrue();
      expect(values.includes('甲品')).assertTrue();
      expect(values.length).assertEqual(6);
      expect(values[values.length - 1]).assertEqual('1');
    });

    it('fixedOnlyScriptureOpensItsChapterTableFromTheList', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      const scripture = `统计经-固定品${Date.now()}`;
      const name = `${scripture}-日课`;
      await backToToday(driver);
      const seededScriptureId: string = await seedScripture(scripture);
      const task: string = await seedFixedTask(name, seededScriptureId);
      await seedQuantity(task, await seedToday(), 1);
      await refresh(driver, ON.id('today-row-', MatchPattern.STARTS_WITH).text(name, MatchPattern.CONTAINS));
      await stats(driver);
      await scrollTo(driver, ON.type('Text').text(`${scripture}各品次数`)
        .within(ON.id('stats-table-row-', MatchPattern.STARTS_WITH)));
      const rows = await driver.findComponents(ON.id('stats-table-row-', MatchPattern.STARTS_WITH));
      let scriptureId: string = '';
      for (const row of rows) {
        const id = await row.getId();
        const title = await driver.findComponent(ON.type('Text').text(`${scripture}各品次数`).within(ON.id(id)));
        if (title !== null && title !== undefined) {
          scriptureId = id.slice('stats-table-row-'.length);
          await (await byId(driver, id)).click();
          break;
        }
      }
      expect(scriptureId !== '').assertTrue();
      await byId(driver, 'stats-detail-scroll');
      await scrollTo(driver, ON.id(`stats-chapter-${scriptureId}-2`));
      await sectionText(driver, `stats-chapter-${scriptureId}-2`, '乙品');
    });

    it('defaultNamedChaptersAllShowInTable', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      const scripture = `统计经-默认品名${Date.now()}`;
      await backToToday(driver);
      const seededScriptureId: string = await seedDefaultScripture(scripture, 3);
      await seedFreeDay(seededScriptureId, await seedToday(), [
        { ordinal: 1, repeatCount: 2 },
        { ordinal: 3, repeatCount: 1 }
      ]);
      await refresh(driver, ON.id('today-add'));
      await stats(driver);
      await scrollTo(driver, ON.type('Text').text(`${scripture}各品次数`)
        .within(ON.id('stats-table-row-', MatchPattern.STARTS_WITH)));
      const rows = await driver.findComponents(ON.id('stats-table-row-', MatchPattern.STARTS_WITH));
      let scriptureId: string = '';
      for (const row of rows) {
        const id = await row.getId();
        const title = await driver.findComponent(ON.type('Text').text(`${scripture}各品次数`).within(ON.id(id)));
        if (title !== null && title !== undefined) {
          scriptureId = id.slice('stats-table-row-'.length);
          await (await byId(driver, id)).click();
          break;
        }
      }
      expect(scriptureId !== '').assertTrue();
      await byId(driver, 'stats-detail-scroll');
      // 滚到最后一行，确保全部 3 行进入视口后再逐行核对。
      await scrollTo(driver, ON.id(`stats-chapter-${scriptureId}-3`));
      const expectedTotals: string[] = ['2 次', '0 次', '1 次'];
      for (let ordinal: number = 1; ordinal <= 3; ordinal++) {
        const rowId = `stats-chapter-${scriptureId}-${ordinal}`;
        await byId(driver, rowId);
        const cells = await driver.findComponents(ON.type('Text').within(ON.id(rowId)));
        const values: string[] = [];
        for (const cell of cells) values.push(await cell.getText());
        expect(values.includes(`第${ordinal}品`)).assertTrue();
        expect(values[values.length - 1]).assertEqual(expectedTotals[ordinal - 1]);
      }
    });

    it('newGoalRefreshesDetailAndListOnReturn', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      const name = `统计-目标刷新${Date.now()}`;
      const renamed = `${name}后`;
      await backToToday(driver);
      const task: string = await seedCountTask(name, 1, 5);
      await seedQuantity(task, await seedToday(), 6);
      await refresh(driver, ON.id('today-row-', MatchPattern.STARTS_WITH).text(name, MatchPattern.CONTAINS));
      await stats(driver);
      const id = await sectionId(driver, name);
      const taskId = id.slice('stats-section-'.length);
      await sectionText(driver, id, '目标 5 声 · 已达成');
      await scrollTo(driver, ON.id(`stats-lotus-${taskId}`).within(ON.id(id)));
      // 淡金圆满花冠像素由真机截图核对；这里验证达到目标的文案和莲花组件都在。
      const button = await scrollTo(driver, ON.id(`stats-new-goal-${taskId}`));
      expect(await button.getText()).assertEqual('设定新目标');
      await button.click();
      await byId(driver, 'task-form');
      expect(await shows(driver, '编辑日课')).assertTrue();
      // 不展开“更多设置”：从统计入口带入时应已经展开。
      await formField(driver, 'task-start');
      expect(await (await byId(driver, 'task-long-goal')).getText()).assertEqual('5');
      await type(await formField(driver, 'task-name'), renamed);
      await closeKeyboard(driver, 'task-save');
      await type(await formField(driver, 'task-long-goal'), '10');
      await closeKeyboard(driver, 'task-save');
      await saveTask(driver, 'stats-detail-scroll');
      // 旧详情保留到重读完成；等待新目标的事实，而不是仅等待页面容器。
      await (await byId(driver, 'stats-detail-scroll')).scrollToTop(FAST_SCROLL);
      const refreshedGoal = await driver.waitForComponent(
        ON.type('Text').text('目标 10 声 · 6 / 10').within(ON.id(id)), 5000);
      if (refreshedGoal === null || refreshedGoal === undefined) {
        throw new Error('Statistics detail did not reload the edited long goal');
      }
      await sectionText(driver, id, '目标 10 声 · 6 / 10');
      await sectionText(driver, id, '6');
      await driver.triggerKey(KeyCode.KEYCODE_BACK);
      await byId(driver, 'stats-days');
      const rowId = await taskRowId(driver, renamed);
      expect(rowId).assertEqual(`stats-row-${taskId}`);
      await sectionText(driver, rowId, '已完成 6 / 10 声');
      await sectionText(driver, rowId, '6 声');
    });

    it('statsPondOpensAndNavigatesToDetail', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      const name = `莲池-画卷用例${Date.now()}`;
      await backToToday(driver);
      const task: string = await seedCountTask(name, 1, 100);
      await seedQuantity(task, await seedToday(), 40);
      await refresh(driver, ON.id('today-row-', MatchPattern.STARTS_WITH).text(name, MatchPattern.CONTAINS));
      await stats(driver);
      await (await byId(driver, 'stats-pond-entry')).click();
      await byId(driver, 'pond-canvas-scroll');
      await gone(driver, ON.id('pond-selection-slip'));
      const flower = await driver.findComponent(ON.id(`pond-flower-${task}`));
      if (flower !== null && flower !== undefined) {
        await flower.click();
        await (await byId(driver, 'pond-selection-slip')).click();
        await byId(driver, `stats-section-${task}`);
      }
    });

    it('statsReviewOpensThreeTabsAndReportSheet', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      const name = `回顾测试念佛${Date.now()}`;
      await backToToday(driver);
      const task: string = await seedCountTask(name, 100);
      await seedQuantity(task, await seedToday(), 300);
      await refresh(driver, ON.id('today-row-', MatchPattern.STARTS_WITH).text(name, MatchPattern.CONTAINS));
      await stats(driver);
      await (await byId(driver, 'stats-review-entry')).click();
      await byId(driver, 'review-scroll');
      await byId(driver, 'review-recorded-days');
      await byId(driver, 'review-tasks-card');
      await (await byId(driver, 'review-tab-year')).click();
      await byId(driver, 'review-period-heading');
      await (await byId(driver, 'review-tab-custom')).click();
      await byId(driver, 'review-preset-7D');
      await (await byId(driver, 'review-generate-report')).click();
      await byId(driver, 'report-sheet-preview');
      const sheetScroll = await byId(driver, 'report-sheet-scroll');
      const taskRow = await sheetScroll.scrollSearch(ON.id(`report-task-${task}`));
      expect(taskRow !== null && taskRow !== undefined).assertTrue();
      await (taskRow as Component).click();
      await (await byId(driver, 'report-sheet-close')).click();
      await gone(driver, ON.id('report-sheet-preview'));
    });
  });
}
