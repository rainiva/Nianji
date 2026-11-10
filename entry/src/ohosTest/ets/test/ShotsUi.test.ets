import { afterEach, beforeAll, describe, expect, it } from '@ohos/hypium';
import { common } from '@kit.AbilityKit';
import { fileIo } from '@kit.CoreFileKit';
import { Component, Driver, MatchPattern, ON, On, Point, Rect } from '@kit.TestKit';
import { appServices } from '../../../main/ets/infrastructure/AppServices';
import { monthDay } from '../../../main/ets/presentation/Format';
import {
  backToToday, byId, closeKeyboard, createUiScripture, formField, gone, initializeUiDatabase,
  openPanel, requireTestDatabase, saveTask, type
} from './UiHelpers';

const SHOTS_DIR: string = '/data/storage/el2/base/cache/shots';
const COUNT: string = '截图·每日念佛';
const SEQUENCE: string = '截图·顺序读经';
const FIXED: string = '截图·固定乙品';
const ARCHIVED: string = '截图·已归档日课';
const SCRIPTURE: string = '截图·三品经';
const TABLE_SCRIPTURE: string = '截图·固定品专用经';
const TABLE_FIXED: string = '截图·各品次数日课';

/** 每轮只持有当前窗口的句柄；找不到或始终被遮住必须失败，不能截到错误页面。 */
async function reachable(driver: Driver, selector: On, container: string): Promise<Component> {
  for (let attempt: number = 0; attempt < 30; attempt++) {
    // 三种记录面板的外层 Scroll 只在大字号下存在；普通字号用屏幕边界判断可达性。
    const scroll: Component | null = await driver.findComponent(ON.id(container));
    const size: Point = await driver.getDisplaySize();
    const viewport: Rect = scroll !== null && scroll !== undefined ? await scroll.getBounds()
      : { left: 0, top: 0, right: size.x, bottom: size.y };
    const found: Component | null = await driver.findComponent(selector);
    if (found !== null && found !== undefined) {
      const rect: Rect = await found.getBounds();
      if (rect.top >= viewport.top && rect.bottom <= viewport.bottom &&
        rect.left >= viewport.left && rect.right <= viewport.right &&
        rect.right > rect.left && rect.bottom > rect.top && await found.isEnabled()) return found;
    }
    if (attempt < 29) {
      const rect: Rect | null = found !== null && found !== undefined ? await found.getBounds() : null;
      const up: boolean = rect !== null && rect.top < viewport.top;
      const x: number = Math.round((viewport.left + viewport.right) / 2);
      const top: number = Math.round(viewport.top + (viewport.bottom - viewport.top) * 0.2);
      const bottom: number = Math.round(viewport.top + (viewport.bottom - viewport.top) * 0.8);
      await driver.swipe(x, up ? top : bottom, x, up ? bottom : top, 600);
      await driver.delayMs(300);
    }
  }
  throw new Error(`Screenshot navigation did not reach ${JSON.stringify(selector)} in ${container}`);
}

async function top(driver: Driver, container: string): Promise<void> {
  await (await byId(driver, container)).scrollToTop();
  await driver.delayMs(800);
}

async function newTask(driver: Driver): Promise<void> {
  await backToToday(driver);
  await (await byId(driver, 'today-add')).click();
  await (await byId(driver, 'today-add-task')).click();
  await byId(driver, 'task-form');
  await driver.delayMs(800);
}

async function openTask(driver: Driver, name: string): Promise<void> {
  await backToToday(driver);
  await top(driver, 'today-list');
  const id: string = await (await reachable(driver,
    ON.id('today-row-', MatchPattern.STARTS_WITH).text(name, MatchPattern.CONTAINS), 'today-list')).getId();
  await openPanel(driver, id);
}

async function saveSheet(driver: Driver, saveId: string, container: string): Promise<void> {
  await (await reachable(driver, ON.id(saveId), container)).click();
  await gone(driver, ON.id('record-close'));
  await driver.delayMs(800);
}

async function countTask(driver: Driver, name: string, withRecord: boolean = true): Promise<void> {
  await newTask(driver);
  await type(await formField(driver, 'task-name'), name);
  await closeKeyboard(driver, 'task-save');
  await (await formField(driver, 'task-unit-0')).click();
  await type(await formField(driver, 'task-target'), '500');
  await closeKeyboard(driver, 'task-save');
  await (await formField(driver, 'task-more')).click();
  await type(await formField(driver, 'task-long-goal'), '10000');
  await closeKeyboard(driver, 'task-save');
  await saveTask(driver);
  if (!withRecord) return;
  await openTask(driver, name);
  await type(await byId(driver, 'record-input'), '320');
  await closeKeyboard(driver, 'record-save');
  await saveSheet(driver, 'record-save', 'record-scroll');
}

async function openSettings(driver: Driver): Promise<void> {
  await backToToday(driver);
  await driver.delayMs(800);
  const button: Component | null = await driver.waitForComponent(ON.id('today-settings').enabled(true), 5000);
  if (button === null || button === undefined) throw new Error('Settings entry is not ready');
  await button.click();
  await top(driver, 'settings-list');
}

async function settingsPage(driver: Driver, entry: string, marker: string): Promise<void> {
  await openSettings(driver);
  await (await reachable(driver, ON.id(entry), 'settings-list')).click();
  await byId(driver, marker);
  await driver.delayMs(800);
}

async function history(driver: Driver): Promise<void> {
  await backToToday(driver);
  await (await byId(driver, 'tab-bar-item-1')).click();
  await byId(driver, 'history-month');
  // 其他套件可能留下昨天或展开的月历；按应用修习日选择，不猜设备日历日。
  const today: string = await (await appServices()).settings.today();
  for (let attempt: number = 0; attempt < 3; attempt++) {
    const cell: Component | null = await driver.findComponent(ON.id(`history-day-${today}`));
    if (cell !== null && cell !== undefined) break;
    const nextWeek: Component | null = await driver.findComponent(ON.id('history-next-week'));
    if (nextWeek !== null && nextWeek !== undefined) await nextWeek.click();
    else await (await byId(driver, 'history-next-month')).click();
    await driver.delayMs(800);
  }
  await (await byId(driver, `history-day-${today}`)).click();
  const title: Component | null = await driver.waitForComponent(
    ON.id('history-day-title').text(monthDay(today), MatchPattern.STARTS_WITH), 5000);
  if (title === null || title === undefined) throw new Error(`History did not select ${today}`);
  await gone(driver, ON.text('正在读取…'));
  const scroll: Component | null = await driver.waitForComponent(ON.type('Scroll'), 5000);
  if (scroll === null || scroll === undefined) throw new Error('No history scroll');
  await scroll.scrollToTop();
  await driver.delayMs(800);
}

async function stats(driver: Driver): Promise<void> {
  await backToToday(driver);
  await (await byId(driver, 'tab-bar-item-2')).click();
  await byId(driver, 'stats-days');
  await top(driver, 'stats-list-scroll');
}

async function statsDetail(driver: Driver, name: string): Promise<void> {
  await stats(driver);
  const titleId: string = await (await reachable(driver,
    ON.id('stats-row-name-', MatchPattern.STARTS_WITH).text(name), 'stats-list-scroll')).getId();
  const taskId: string = titleId.slice('stats-row-name-'.length);
  await (await reachable(driver, ON.id(`stats-row-${taskId}`), 'stats-list-scroll')).click();
  await top(driver, 'stats-detail-scroll');
  await byId(driver, `stats-section-${taskId}`);
}

async function openFree(driver: Driver): Promise<void> {
  await backToToday(driver);
  await top(driver, 'today-list');
  const id: string = await (await reachable(driver,
    ON.id('today-free-', MatchPattern.STARTS_WITH).text(SCRIPTURE, MatchPattern.CONTAINS), 'today-list')).getId();
  await openPanel(driver, id);
  await byId(driver, 'free-save');
}

async function seed(driver: Driver): Promise<void> {
  requireTestDatabase();
  await countTask(driver, COUNT);
  await newTask(driver);
  await (await formField(driver, 'task-kind-sequence')).click();
  await (await formField(driver, 'task-scripture')).click();
  await createUiScripture(driver, SCRIPTURE);
  await type(await formField(driver, 'task-name'), SEQUENCE);
  await closeKeyboard(driver, 'task-save');
  await type(await formField(driver, 'task-target'), '2');
  await closeKeyboard(driver, 'task-save');
  await saveTask(driver);
  await openTask(driver, SEQUENCE);
  await type(await byId(driver, 'sequence-input'), '2');
  await closeKeyboard(driver, 'sequence-save');
  await saveSheet(driver, 'sequence-save', 'sequence-scroll');

  await newTask(driver);
  await (await formField(driver, 'task-kind-fixed')).click();
  await (await formField(driver, 'task-scripture')).click();
  await top(driver, 'scripture-list');
  await (await reachable(driver, ON.text(SCRIPTURE), 'scripture-list')).click();
  await (await reachable(driver, ON.id('chapter-2'), 'scripture-list')).click();
  await type(await formField(driver, 'task-name'), FIXED);
  await closeKeyboard(driver, 'task-save');
  await saveTask(driver);
  await openTask(driver, FIXED);
  await type(await byId(driver, 'record-input'), '1');
  await closeKeyboard(driver, 'record-save');
  await saveSheet(driver, 'record-save', 'record-scroll');

  // 独立各品表只列出没有顺序日课的经；另建固定品专用经并登记一次，保留原经的混合来源。
  await newTask(driver);
  await (await formField(driver, 'task-kind-fixed')).click();
  await (await formField(driver, 'task-scripture')).click();
  await createUiScripture(driver, TABLE_SCRIPTURE);
  await (await formField(driver, 'chapter-2', 'scripture-list')).click();
  await type(await formField(driver, 'task-name'), TABLE_FIXED);
  await closeKeyboard(driver, 'task-save');
  await saveTask(driver);
  await openTask(driver, TABLE_FIXED);
  await type(await byId(driver, 'record-input'), '1');
  await closeKeyboard(driver, 'record-save');
  await saveSheet(driver, 'record-save', 'record-scroll');

  await backToToday(driver);
  await (await byId(driver, 'today-add')).click();
  await (await byId(driver, 'today-add-free')).click();
  // free-scroll 只在大字号存在；free-save 在经典加载后两档字号都有。
  await byId(driver, 'free-save');
  await driver.delayMs(800);
  // 横向快捷条也有其他套件的经；逐窗口重查，最多滑动 30 次。
  let selected: boolean = false;
  for (let attempt: number = 0; attempt < 30; attempt++) {
    const choice: Component | null = await driver.findComponent(
      ON.id('free-scripture-', MatchPattern.STARTS_WITH).text(SCRIPTURE));
    if (choice !== null && choice !== undefined) { await choice.click(); selected = true; break; }
    const choices: Component[] = await driver.findComponents(ON.id('free-scripture-', MatchPattern.STARTS_WITH));
    if (choices.length === 0) throw new Error('No free scripture choices');
    const rect: Rect = await choices[0].getBounds();
    const size: Point = await driver.getDisplaySize();
    const y: number = Math.round((rect.top + rect.bottom) / 2);
    await driver.swipe(Math.round(size.x * 0.85), y, Math.round(size.x * 0.15), y, 600);
    await driver.delayMs(300);
  }
  expect(selected).assertTrue();
  await (await reachable(driver, ON.id('free-chapter-1'), 'free-scroll')).click();
  await (await reachable(driver, ON.id('free-chapter-3'), 'free-scroll')).click();
  await (await reachable(driver, ON.id('free-plus-3'), 'free-scroll')).click();
  await saveSheet(driver, 'free-save', 'free-scroll');

  // 当天有记录会默认从明天归档；本例无记录，确保现在就能看到归档详情。
  await countTask(driver, ARCHIVED, false);
  await top(driver, 'today-list');
  const row: Component = await reachable(driver,
    ON.id('today-row-', MatchPattern.STARTS_WITH).text(ARCHIVED, MatchPattern.CONTAINS), 'today-list');
  const index: string = (await row.getId()).slice('today-row-'.length);
  const rect: Rect = await row.getBounds();
  const y: number = Math.round((rect.top + rect.bottom) / 2);
  await driver.swipe(Math.round(rect.left + (rect.right - rect.left) * 0.8), y,
    Math.round(rect.left + (rect.right - rect.left) * 0.2), y, 600);
  await (await byId(driver, `today-swipe-archive-${index}`)).click();
  const message: On = ON.text(`归档「${ARCHIVED}」？今天起不再出现，历史与统计保留。`);
  const dialog: Component | null = await driver.waitForComponent(message, 5000);
  if (dialog === null || dialog === undefined) throw new Error('No archive dialog');
  const confirm: Component | null = await driver.waitForComponent(ON.text('归档').type('Text'), 5000);
  if (confirm === null || confirm === undefined) throw new Error('No archive confirmation');
  await confirm.click();
  await gone(driver, ON.text(`归档「${ARCHIVED}」？今天起不再出现，历史与统计保留。`));
  await gone(driver, ON.id('today-row-', MatchPattern.STARTS_WITH).text(ARCHIVED, MatchPattern.CONTAINS));
  await backToToday(driver);
}

/** 沿用 AccessUi 的动态字号切换：页面先出现，切换后等一秒再重查并截图。 */
async function capturePair(context: common.UIAbilityContext, driver: Driver, screen: string,
  marker: string, anchorContainer: string = ''): Promise<void> {
  requireTestDatabase();
  context.getApplicationContext().setFontSizeScale(1);
  await driver.delayMs(1000);
  // 放大后标记可能尚未滚入视口，不能先用 byId 等它；有容器时直接有界滚动查找。
  if (anchorContainer !== '') await reachable(driver, ON.id(marker), anchorContainer);
  else await byId(driver, marker);
  expect(await driver.screenCap(`${SHOTS_DIR}/${screen}-default.png`)).assertTrue();
  context.getApplicationContext().setFontSizeScale(2);
  await driver.delayMs(1000);
  if (anchorContainer !== '') await reachable(driver, ON.id(marker), anchorContainer);
  else await byId(driver, marker);
  expect(await driver.screenCap(`${SHOTS_DIR}/${screen}-max.png`)).assertTrue();
}

export default function shotsUiTests(context: common.UIAbilityContext): void {
  describe('ShotsUi', (): void => {
    beforeAll(async (): Promise<void> => {
      await initializeUiDatabase(context);
      requireTestDatabase();
      // 只清截图目录里的旧文件；不通过 hdc shell 操作设备数据。
      if (!fileIo.accessSync(SHOTS_DIR)) fileIo.mkdirSync(SHOTS_DIR);
      const files: string[] = fileIo.listFileSync(SHOTS_DIR);
      for (let index: number = 0; index < files.length; index++) fileIo.unlinkSync(`${SHOTS_DIR}/${files[index]}`);
      context.getApplicationContext().setFontSizeScale(1);
      const driver: Driver = Driver.create();
      await driver.delayMs(1000);
      await seed(driver);
    });
    afterEach(async (): Promise<void> => {
      const driver: Driver = Driver.create();
      // 即使恢复字号失败也尝试退出当前页；清理失败仍由框架报告。
      try {
        context.getApplicationContext().setFontSizeScale(1);
        await driver.delayMs(1000);
      } finally {
        await backToToday(driver);
      }
    });

    it('today', 0, async (): Promise<void> => {
      const driver: Driver = Driver.create();
      await backToToday(driver);
      await top(driver, 'today-list');
      await capturePair(context, driver, 'today', 'today-list', 'today-list');
    });
    it('recordSheet', 0, async (): Promise<void> => {
      const driver: Driver = Driver.create();
      await openTask(driver, COUNT);
      await capturePair(context, driver, 'record-sheet', 'record-input', 'record-scroll');
    });
    it('freeSheet', 0, async (): Promise<void> => {
      const driver: Driver = Driver.create();
      await openFree(driver);
      // 已保存且没有改动时 free-save 会禁用；页头关闭按钮不依赖草稿，也不在滚动区内。
      await capturePair(context, driver, 'free-sheet', 'record-close');
    });
    it('sequenceSheet', 0, async (): Promise<void> => {
      const driver: Driver = Driver.create();
      await openTask(driver, SEQUENCE);
      await capturePair(context, driver, 'sequence-sheet', 'sequence-input', 'sequence-scroll');
    });
    it('history', 0, async (): Promise<void> => {
      const driver: Driver = Driver.create();
      await history(driver);
      await capturePair(context, driver, 'history', 'history-month');
    });
    it('statsList', 0, async (): Promise<void> => {
      const driver: Driver = Driver.create();
      await stats(driver);
      await capturePair(context, driver, 'stats-list', 'stats-list-scroll', 'stats-list-scroll');
    });
    it('statsDetail', 0, async (): Promise<void> => {
      const driver: Driver = Driver.create();
      await statsDetail(driver, SEQUENCE);
      await capturePair(context, driver, 'stats-detail', 'stats-detail-scroll', 'stats-detail-scroll');
    });
    it('statsTable', 0, async (): Promise<void> => {
      const driver: Driver = Driver.create();
      await stats(driver);
      await (await reachable(driver, ON.type('Text').text(`${TABLE_SCRIPTURE}各品次数`)
        .within(ON.id('stats-table-row-', MatchPattern.STARTS_WITH)), 'stats-list-scroll')).click();
      await top(driver, 'stats-detail-scroll');
      await capturePair(context, driver, 'stats-table', 'stats-detail-scroll', 'stats-detail-scroll');
    });
    it('statsArchived', 0, async (): Promise<void> => {
      const driver: Driver = Driver.create();
      await stats(driver);
      await (await reachable(driver, ON.id('stats-archived-row'), 'stats-list-scroll')).click();
      await top(driver, 'stats-detail-scroll');
      await reachable(driver, ON.type('Text').text(ARCHIVED), 'stats-detail-scroll');
      await capturePair(context, driver, 'stats-archived', 'stats-detail-scroll', 'stats-detail-scroll');
    });
    it('taskForm', 0, async (): Promise<void> => {
      const driver: Driver = Driver.create();
      await newTask(driver);
      await type(await formField(driver, 'task-name'), '截图·新建日课');
      await closeKeyboard(driver, 'task-save');
      await top(driver, 'task-form');
      await capturePair(context, driver, 'task-form', 'task-form', 'task-form');
    });
    it('taskManage', 0, async (): Promise<void> => {
      const driver: Driver = Driver.create();
      await settingsPage(driver, 'settings-tasks', 'task-manage-list');
      await top(driver, 'task-manage-list');
      await capturePair(context, driver, 'task-manage', 'task-manage-list', 'task-manage-list');
    });
    it('scripture', 0, async (): Promise<void> => {
      const driver: Driver = Driver.create();
      await settingsPage(driver, 'settings-scriptures', 'scripture-list');
      await (await reachable(driver, ON.text(SCRIPTURE), 'scripture-list')).click();
      await byId(driver, 'scripture-form');
      await capturePair(context, driver, 'scripture', 'scripture-form', 'scripture-form');
    });
    it('settings', 0, async (): Promise<void> => {
      const driver: Driver = Driver.create();
      await openSettings(driver);
      await capturePair(context, driver, 'settings', 'settings-list', 'settings-list');
    });
    it('settingsDayStart', 0, async (): Promise<void> => {
      const driver: Driver = Driver.create();
      await settingsPage(driver, 'settings-day-start', 'day-start-list');
      await capturePair(context, driver, 'settings-day-start', 'day-start-list', 'day-start-list');
    });
    it('settingsFont', 0, async (): Promise<void> => {
      const driver: Driver = Driver.create();
      await settingsPage(driver, 'settings-font', 'font-list');
      await capturePair(context, driver, 'settings-font', 'font-list', 'font-list');
    });
    it('feedback', 0, async (): Promise<void> => {
      const driver: Driver = Driver.create();
      await settingsPage(driver, 'settings-feedback', 'feedback-title');
      // 只截当前加载/失败/表单状态；不保证网络表单成功，不提交内容。
      await capturePair(context, driver, 'feedback', 'feedback-title');
    });
    it('about', 0, async (): Promise<void> => {
      const driver: Driver = Driver.create();
      await settingsPage(driver, 'settings-about', 'about-list');
      // 本屏代表关于与隐私；长篇许可证页仍需另行核对。
      await capturePair(context, driver, 'about', 'about-list', 'about-list');
    });
    it('backup', 0, async (): Promise<void> => {
      const driver: Driver = Driver.create();
      await openSettings(driver);
      // 恢复确认必须经过系统文件选择器；本例只截设置的数据区，不执行恢复。
      await capturePair(context, driver, 'backup', 'settings-restore', 'settings-list');
    });
    it('tabs', 0, async (): Promise<void> => {
      const driver: Driver = Driver.create();
      await history(driver);
      await byId(driver, 'tab-bar-item-1');
      await capturePair(context, driver, 'tabs', 'tab-label-1');
    });
  });
}
