import { afterEach, beforeAll, describe, expect, it } from '@ohos/hypium';
import { common } from '@kit.AbilityKit';
import { Component, Driver, MatchPattern, ON, On } from '@kit.TestKit';
import {
  backToToday, byId, closeKeyboard, createUiScripture, formField, gone, initializeUiDatabase,
  openPanel, requireTestDatabase, saveTask, tapText, type
} from './UiHelpers';

async function scrollTo(driver: Driver, selector: On): Promise<Component> {
  const scroll = await driver.waitForComponent(ON.type('Scroll'), 5000);
  if (scroll === null || scroll === undefined) throw new Error('No page scroll container');
  const found = await scroll.scrollSearch(selector);
  if (found === null || found === undefined) throw new Error('No matching component after scrolling');
  return found;
}

async function stats(driver: Driver): Promise<void> {
  await backToToday(driver);
  // 从今日进入，统计页标题尚未显示，避免把同名标题当作标签点击。
  await tapText(driver, '统计');
  // Tabs 保留滚动位置；页头可能在屏幕外，先用当前可见的统计内容确认切页。
  let ready: boolean = false;
  for (let attempt = 0; attempt < 50; attempt++) {
    const days = await driver.findComponent(ON.id('stats-days'));
    const empty = await driver.findComponent(ON.id('stats-empty'));
    const section = await driver.findComponent(ON.id('stats-section-', MatchPattern.STARTS_WITH));
    if ((days !== null && days !== undefined) || (empty !== null && empty !== undefined) ||
      (section !== null && section !== undefined)) {
      ready = true;
      break;
    }
    await driver.delayMs(100);
  }
  if (!ready) throw new Error('Statistics page did not appear after tapping the tab');
  const scroll = await driver.waitForComponent(ON.type('Scroll'), 5000);
  if (scroll === null || scroll === undefined) throw new Error('No page scroll container');
  await scroll.scrollToTop();
  await byId(driver, 'stats-days');
}

async function recordedDays(driver: Driver): Promise<number> {
  await scrollTo(driver, ON.id('stats-days'));
  const texts = await driver.findComponents(ON.type('Text').within(ON.id('stats-days')));
  // stats-days 是分段 Text 的父 Row；空状态也有这行，不能用父组件 getText 推断为零。
  for (const text of texts) {
    const value = (await text.getText()).replace(/,/g, '');
    if (/^\d+$/.test(value)) return Number(value);
  }
  throw new Error('No recorded-day number in stats-days');
}

async function newTask(driver: Driver): Promise<void> {
  await backToToday(driver);
  await (await byId(driver, 'today-add')).click();
  await (await byId(driver, 'today-add-task')).click();
}

async function countTask(driver: Driver, name: string, goal: string, baseline: string): Promise<void> {
  await newTask(driver);
  await type(await formField(driver, 'task-name'), name);
  await closeKeyboard(driver, 'task-save');
  await (await formField(driver, 'task-unit-0')).click();
  await type(await formField(driver, 'task-target'), '1');
  await closeKeyboard(driver, 'task-save');
  await (await formField(driver, 'task-more')).click();
  await type(await formField(driver, 'task-long-goal'), goal);
  await closeKeyboard(driver, 'task-save');
  await type(await formField(driver, 'task-baseline'), baseline);
  await closeKeyboard(driver, 'task-save');
  await saveTask(driver);
}

async function record(driver: Driver, name: string, sequence: boolean, value: string): Promise<void> {
  const row = await scrollTo(driver, ON.id('today-row-', MatchPattern.STARTS_WITH).text(name, MatchPattern.CONTAINS));
  await openPanel(driver, await row.getId());
  const saveId = sequence ? 'sequence-save' : 'record-save';
  await type(await byId(driver, sequence ? 'sequence-input' : 'record-input'), value);
  await closeKeyboard(driver, saveId);
  await (await byId(driver, saveId)).click();
  await gone(driver, ON.id('record-close'));
}

async function sectionId(driver: Driver, name: string): Promise<string> {
  // 重读时旧模型仍在；允许新节尚未出现，并且每次重取滚动容器，不保留跨刷新的组件。
  let ready: boolean = false;
  for (let attempt = 0; attempt < 10; attempt++) {
    const scroll = await driver.findComponent(ON.type('Scroll'));
    if (scroll !== null && scroll !== undefined) {
      const nameText = await scroll.scrollSearch(
        ON.type('Text').text(name).within(ON.id('stats-section-', MatchPattern.STARTS_WITH)));
      if (nameText !== null && nameText !== undefined) {
        ready = true;
        break;
      }
    }
    await driver.delayMs(500);
  }
  if (!ready) throw new Error(`Statistics did not reload the new section for ${name}`);
  const sections = await driver.findComponents(ON.id('stats-section-', MatchPattern.STARTS_WITH));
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
      await countTask(driver, name, '1000', '100');
      await record(driver, name, false, '400');
      await stats(driver);
      const id = await sectionId(driver, name);
      const after = await recordedDays(driver);
      expect(after === before || after === before + 1).assertTrue();
      await sectionText(driver, id, '500');
      await sectionText(driver, id, '已填 54 / 108 瓣');
      await sectionText(driver, id, '含使用前 100 声');
      await scrollTo(driver, ON.id(`stats-lotus-${id.slice('stats-section-'.length)}`).within(ON.id(id)));
    });

    it('statsShowsSequentialRoundAndChapterTable', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      const name = '顺序-统计-本轮用例';
      const scripture = '统计经-本轮用例';
      await newTask(driver);
      await (await formField(driver, 'task-kind-sequence')).click();
      await (await formField(driver, 'task-scripture')).click();
      await createUiScripture(driver, scripture);
      await type(await formField(driver, 'task-name'), name);
      await closeKeyboard(driver, 'task-save');
      await type(await formField(driver, 'task-target'), '1');
      await closeKeyboard(driver, 'task-save');
      await saveTask(driver);
      await record(driver, name, true, '1');
      await stats(driver);
      const id = await sectionId(driver, name);
      await sectionText(driver, id, '本应用 0 部');
      await sectionText(driver, id, '第 1 部读到 1/3 品 · 下次第2品 乙品');
      const fold = await scrollTo(driver, ON.id('stats-fold-', MatchPattern.STARTS_WITH).within(ON.id(id)));
      const scriptureId = (await fold.getId()).slice('stats-fold-'.length);
      await fold.click();
      // scrollSearch 只把目标的上沿滚进屏幕；滚到第二行才能让第一行整行可见。
      await scrollTo(driver, ON.id(`stats-chapter-${scriptureId}-2`));
      // 按第一品的稳定 id 找数字列，最后一列才是合计，不能误认顺序列的 1。
      const cells = await driver.findComponents(ON.type('Text').within(ON.id(`stats-chapter-${scriptureId}-1`)));
      const values: string[] = [];
      for (const cell of cells) values.push(await cell.getText());
      expect(values.includes('第1品')).assertTrue();
      expect(values.includes('甲品')).assertTrue();
      expect(values.length).assertEqual(6);
      expect(values[values.length - 1]).assertEqual('1');
    });

    it('statsShowsGoldWhenTheGoalIsReached', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      const name = '念佛-统计-达标用例';
      await countTask(driver, name, '5', '0');
      await record(driver, name, false, '6');
      await stats(driver);
      const id = await sectionId(driver, name);
      await sectionText(driver, id, '已达长期目标，继续累计');
      await scrollTo(driver, ON.id(`stats-round-${id.slice('stats-section-'.length)}`).within(ON.id(id)));
      // 金色像素由真机截图核对；这里验证达到目标的文案和一排目标圈入口。
    });
  });
}
