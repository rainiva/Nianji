import { afterEach, beforeAll, describe, expect, it } from '@ohos/hypium';
import { common } from '@kit.AbilityKit';
import { fileIo } from '@kit.CoreFileKit';
import { Component, Driver, MatchPattern, ON, On, Point, Rect } from '@kit.TestKit';
import { appServices } from '../../../main/ets/infrastructure/AppServices';
import type { ColorMode } from '../../../main/ets/application/SettingsService';
import { addDays } from '../../../main/ets/domain/LocalDate';
import { applyColorMode } from '../../../main/ets/infrastructure/Appearance';
import { POND_BLOOM_MS } from '../../../main/ets/pages/Theme';
import { monthDay } from '../../../main/ets/presentation/Format';
import { refresh, seedArchivedTask, seedCountTask, seedFixedTask, seedFreeDay, seedQuantity, seedScripture, seedSequenceDay, seedSequenceTask, seedToday } from './Seed';
import {
  backToToday, byId, closeKeyboard, FAST_SCROLL, formField, gone, initializeUiDatabase,
  openPanel, requireTestDatabase, settled, type
} from './UiHelpers';

const SHOTS_DIR: string = '/data/storage/el2/base/cache/shots';
const COUNT: string = '截图·每日念佛';
const GOLD: string = '截图·圆满念佛';
const SEQUENCE: string = '截图·顺序读经';
const FIXED: string = '截图·固定乙品';
const ARCHIVED: string = '截图·已归档日课';
const SCRIPTURE: string = '截图·三品经';
const TABLE_SCRIPTURE: string = '截图·固定品专用经';
const TABLE_FIXED: string = '截图·各品次数日课';
const IMPACT_SCRIPTURE: string = '截图·影响经';
const IMPACT_SEQUENCE: string = '截图·影响读经';

/** 每轮只持有当前窗口的句柄；找不到或始终被遮住必须失败，不能截到错误页面。 */
async function reachable(driver: Driver, selector: On, container: string): Promise<Component> {
  for (let attempt: number = 0; attempt < 30; attempt++) {
    // 三种记录面板的外层 Scroll 只在大字号下存在；普通字号用屏幕边界判断可达性。
    // 切字号后容器本身也可能出现或消失，不能在重排完成前缓存视口。
    const scroll: Component | null = await driver.findComponent(ON.id(container));
    const size: Point = await driver.getDisplaySize();
    const rawViewport: Rect = scroll !== null && scroll !== undefined ? await scroll.getBounds()
      : { left: 0, top: 0, right: size.x, bottom: size.y };
    const found: Component | null = await driver.findComponent(selector);
    if (found !== null && found !== undefined) {
      const foundId: string = await found.getId();
      // 三主屏采用 barOverlap(true) 通底滚动，查找子元素时扣出底栏（约占屏高 10.5%）避免误点到底栏，同时允许滚到底部最后一行可达；查容器本身时不扣。
      const tabBarInset: number = foundId !== container &&
        (container === 'stats-list-scroll' || container === 'today-list' || container === 'history-day-scroll')
        ? Math.round(size.y * 0.105) : 0;
      const viewportBottom: number = Math.max(rawViewport.top + 100, rawViewport.bottom - tabBarInset);
      const rect: Rect = await found.getBounds();
      if (rect.top >= rawViewport.top && rect.bottom <= viewportBottom &&
        rect.left >= rawViewport.left && rect.right <= rawViewport.right &&
        rect.right > rect.left && rect.bottom > rect.top && await found.isEnabled()) return found;
    }
    if (attempt < 29) {
      const rect: Rect | null = found !== null && found !== undefined ? await found.getBounds() : null;
      const up: boolean = rect !== null && rect.top < rawViewport.top;
      const x: number = Math.round((rawViewport.left + rawViewport.right) / 2);
      const topY: number = Math.round(rawViewport.top + (rawViewport.bottom - rawViewport.top) * 0.2);
      const bottomY: number = Math.round(rawViewport.top + (rawViewport.bottom - rawViewport.top) * 0.8);
      await driver.swipe(x, up ? topY : bottomY, x, up ? bottomY : topY, 600);
    }
  }
  throw new Error(`Screenshot navigation did not reach ${JSON.stringify(selector)} in ${container}`);
}

async function top(driver: Driver, container: string): Promise<void> {
  await (await byId(driver, container)).scrollToTop(FAST_SCROLL);
  await settled(driver, ON.id(container));
}

async function newTask(driver: Driver): Promise<void> {
  await backToToday(driver);
  await (await byId(driver, 'today-add')).click();
  await (await byId(driver, 'today-add-task')).click();
  await byId(driver, 'task-form');
  await settled(driver, ON.id('task-form'));
}

async function openTask(driver: Driver, name: string): Promise<void> {
  await backToToday(driver);
  await top(driver, 'today-list');
  const id: string = await (await reachable(driver,
    ON.id('today-row-', MatchPattern.STARTS_WITH).text(name, MatchPattern.CONTAINS), 'today-list')).getId();
  await openPanel(driver, id);
}

async function openSettings(driver: Driver): Promise<void> {
  await backToToday(driver);
  await settled(driver, ON.id('today-settings').enabled(true));
  const button: Component | null = await driver.waitForComponent(ON.id('today-settings').enabled(true), 5000);
  if (button === null || button === undefined) throw new Error('Settings entry is not ready');
  await button.click();
  await top(driver, 'settings-list');
}

async function settingsPage(driver: Driver, entry: string, marker: string): Promise<void> {
  await openSettings(driver);
  await (await reachable(driver, ON.id(entry), 'settings-list')).click();
  await byId(driver, marker);
  await settled(driver, ON.id(marker));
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
    await settled(driver, ON.id('history-month'));
  }
  await (await byId(driver, `history-day-${today}`)).click();
  const title: Component | null = await driver.waitForComponent(
    ON.id('history-day-title').text(monthDay(today), MatchPattern.STARTS_WITH), 5000);
  if (title === null || title === undefined) throw new Error(`History did not select ${today}`);
  await gone(driver, ON.text('正在读取…'));
  // 整月里选日不再自动收起；截周条视图前先收回。
  if (await driver.findComponent(ON.id('history-prev-month')) !== null) {
    await (await byId(driver, 'history-month')).click();
    await byId(driver, 'history-prev-week');
    await gone(driver, ON.text('正在读取…'));
  }
  const scroll: Component | null = await driver.waitForComponent(ON.type('Scroll'), 5000);
  if (scroll === null || scroll === undefined) throw new Error('No history scroll');
  await scroll.scrollToTop(FAST_SCROLL);
  await settled(driver, ON.id('history-day-title'));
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
  await backToToday(driver);
  const today: string = await seedToday();
  // 塔要看得出年层与沙粒：前年、去年与今天各有记录，累计 5,820 / 10,000（过半）。
  const year: number = Number(today.slice(0, 4));
  const count: string = await seedCountTask(COUNT, 500, 10000, 0, [], `${year - 2}-06-01`);
  await seedQuantity(count, `${year - 2}-06-15`, 3000);
  await seedQuantity(count, `${year - 1}-03-10`, 2500);
  await seedQuantity(count, today, 320);
  // 今天才达到长期目标的一项：进页先涨沙再转金，截图停在金塔。
  const gold: string = await seedCountTask(GOLD, 500, 1000, 0, [], `${year - 1}-01-01`);
  await seedQuantity(gold, `${year - 1}-09-01`, 600);
  await seedQuantity(gold, today, 500);
  const scripture: string = await seedScripture(SCRIPTURE);
  const sequence: string = await seedSequenceTask(SEQUENCE, scripture);
  await seedSequenceDay(sequence, today, 2);
  const fixed: string = await seedFixedTask(FIXED, scripture);
  await seedQuantity(fixed, today, 1);
  // A separate scripture keeps the standalone chapter table available alongside mixed sources.
  const tableScripture: string = await seedScripture(TABLE_SCRIPTURE);
  const tableFixed: string = await seedFixedTask(TABLE_FIXED, tableScripture);
  await seedQuantity(tableFixed, today, 1);
  await seedFreeDay(scripture, today, [
    { ordinal: 1, repeatCount: 1 }, { ordinal: 3, repeatCount: 2 }
  ]);
  await seedArchivedTask(ARCHIVED);
  await refresh(driver, ON.id('today-row-', MatchPattern.STARTS_WITH).text(COUNT, MatchPattern.CONTAINS));
}

// 莲池与详情页单莲在进页时播一次温润绽放动画；多留 200 ms 给最后一帧稳定。
const LOTUS_MOTION_MS: number = POND_BLOOM_MS + 200;

async function lotusSettled(driver: Driver): Promise<void> {
  await driver.delayMs(LOTUS_MOTION_MS);
}

/** 沿用 AccessUi 的动态字号切换：页面先出现，切换后等目标重排稳定再截图。 */
async function capturePair(context: common.UIAbilityContext, driver: Driver, screen: string,
  marker: string, anchorContainer: string = '', waitLotus: boolean = false): Promise<void> {
  requireTestDatabase();
  context.getApplicationContext().setFontSizeScale(1);
  // 放大后标记可能尚未滚入视口，不能先用 byId 等它；有容器时直接有界滚动查找。
  if (anchorContainer !== '') await reachable(driver, ON.id(marker), anchorContainer);
  else await byId(driver, marker);
  await settled(driver, ON.id(marker));
  if (waitLotus) await lotusSettled(driver);
  expect(await driver.screenCap(`${SHOTS_DIR}/${screen}-default.png`)).assertTrue();
  context.getApplicationContext().setFontSizeScale(2);
  if (anchorContainer !== '') await reachable(driver, ON.id(marker), anchorContainer);
  else await byId(driver, marker);
  await settled(driver, ON.id(marker));
  if (waitLotus) await lotusSettled(driver);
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
      await settled(driver, ON.id('today-add'));
      await seed(driver);
    });
    afterEach(async (): Promise<void> => {
      const driver: Driver = Driver.create();
      // 即使恢复字号失败也尝试退出当前页；清理失败仍由框架报告。
      try {
        context.getApplicationContext().setFontSizeScale(1);
      } finally {
        await backToToday(driver);
        await settled(driver, ON.id('today-settings'));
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
      await capturePair(context, driver, 'sequence-sheet', 'sequence-count', 'sequence-scroll');
    });
    it('history', 0, async (): Promise<void> => {
      const driver: Driver = Driver.create();
      await history(driver);
      await capturePair(context, driver, 'history', 'history-month');
    });
    it('statsList', 0, async (): Promise<void> => {
      const driver: Driver = Driver.create();
      await stats(driver);
      await capturePair(context, driver, 'stats-list', 'stats-list-scroll', 'stats-list-scroll', true);
      // 同步截取整屏「莲池画卷」及深色主页莲池
      context.getApplicationContext().setFontSizeScale(1);
      await top(driver, 'stats-list-scroll');
      await (await byId(driver, 'stats-pond-entry')).click();
      await byId(driver, 'pond-canvas-scroll');
      await lotusSettled(driver);
      expect(await driver.screenCap(`${SHOTS_DIR}/stats-pond-default.png`)).assertTrue();
      const firstFlower = await driver.findComponent(ON.id('pond-flower-', MatchPattern.STARTS_WITH));
      if (firstFlower !== null && firstFlower !== undefined) {
        await firstFlower.click();
        await byId(driver, 'pond-selection-slip');
        await driver.delayMs(250);
        expect(await driver.screenCap(`${SHOTS_DIR}/stats-pond-selected-default.png`)).assertTrue();
      }
      requireTestDatabase();
      const settings = (await appServices()).settings;
      const previous: ColorMode = (await settings.getSettings()).colorMode;
      try {
        await settings.setColorMode('DARK');
        applyColorMode(context, 'DARK');
        // 换色不移动任何控件且系统暗色背景淡入约 400ms，settled 等不到它；留足时间给主题过渡与画布重画。
        await driver.delayMs(550);
        expect(await driver.screenCap(`${SHOTS_DIR}/stats-pond-dark-default.png`)).assertTrue();
        await backToToday(driver);
        await stats(driver);
        await lotusSettled(driver);
        expect(await driver.screenCap(`${SHOTS_DIR}/stats-list-dark-default.png`)).assertTrue();
      } finally {
        await settings.setColorMode(previous);
        applyColorMode(context, previous);
      }
    });
    it('statsDetail', 0, async (): Promise<void> => {
      const driver: Driver = Driver.create();
      await statsDetail(driver, SEQUENCE);
      await capturePair(context, driver, 'stats-detail', 'stats-detail-scroll', 'stats-detail-scroll', true);
      await statsDetail(driver, COUNT);
      await capturePair(context, driver, 'stats-detail-lotus', 'stats-detail-scroll', 'stats-detail-scroll', true);
      // capturePair 停在最大字号；后面几张都截默认字号。
      context.getApplicationContext().setFontSizeScale(1);
      await statsDetail(driver, GOLD);
      await settled(driver, ON.id('stats-detail-scroll'));
      await lotusSettled(driver);
      expect(await driver.screenCap(`${SHOTS_DIR}/stats-detail-gold-default.png`)).assertTrue();
      // 深色只截默认字号。外观写在测试库里，结束后改回原值。
      requireTestDatabase();
      const settings = (await appServices()).settings;
      const previous: ColorMode = (await settings.getSettings()).colorMode;
      try {
        await statsDetail(driver, COUNT);
        await settled(driver, ON.id('stats-detail-scroll'));
        await lotusSettled(driver);
        await settings.setColorMode('DARK');
        applyColorMode(context, 'DARK');
        await settled(driver, ON.id('stats-detail-scroll'));
        await driver.delayMs(300);
        expect(await driver.screenCap(`${SHOTS_DIR}/stats-detail-lotus-dark-default.png`)).assertTrue();
        await statsDetail(driver, GOLD);
        await settled(driver, ON.id('stats-detail-scroll'));
        await lotusSettled(driver);
        expect(await driver.screenCap(`${SHOTS_DIR}/stats-detail-gold-dark-default.png`)).assertTrue();
      } finally {
        await settings.setColorMode(previous);
        applyColorMode(context, previous);
      }
    });
    it('statsTable', 0, async (): Promise<void> => {
      const driver: Driver = Driver.create();
      await stats(driver);
      await (await reachable(driver, ON.id('stats-table-row-', MatchPattern.STARTS_WITH), 'stats-list-scroll')).click();
      await top(driver, 'stats-detail-scroll');
      await capturePair(context, driver, 'stats-table', 'stats-detail-scroll', 'stats-detail-scroll');
    });
    it('statsArchived', 0, async (): Promise<void> => {
      const driver: Driver = Driver.create();
      await stats(driver);
      await reachable(driver, ON.id('stats-archived-row'), 'stats-list-scroll');
      await settled(driver, ON.id('stats-archived-row'));
      await (await byId(driver, 'stats-archived-row')).click();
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
      // 新建经典空白表单。
      await settingsPage(driver, 'settings-scriptures', 'scripture-list');
      await (await formField(driver, 'scripture-new', 'scripture-list')).click();
      await capturePair(context, driver, 'scripture-new', 'scripture-title', 'scripture-form');
      await backToToday(driver);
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
    it('help', 0, async (): Promise<void> => {
      const driver: Driver = Driver.create();
      await settingsPage(driver, 'settings-help', 'help-title');
      await (await formField(driver, 'help-q-1', 'help-list')).click();
      await capturePair(context, driver, 'help', 'help-a-1', 'help-list');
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
    it('memorials', 0, async (): Promise<void> => {
      const driver: Driver = Driver.create();
      await backToToday(driver);
      // 农历与斋日开关默认打开，日期行可点；名单 25 行，截第一屏。
      await (await byId(driver, 'today-lunar')).click();
      await capturePair(context, driver, 'memorials', 'memorial-0');
    });
    it('sequenceImpact', 0, async (): Promise<void> => {
      const driver: Driver = Driver.create();
      const today: string = await seedToday();
      const yesterday: string = addDays(today, -1);
      // 独立造一条连续两天的顺序记录，改前一天段数打开影响预览，不影响前面已截屏的样例数据。
      const scriptureId: string = await seedScripture(IMPACT_SCRIPTURE);
      const taskId: string = await seedSequenceTask(IMPACT_SEQUENCE, scriptureId, 2, yesterday);
      await seedSequenceDay(taskId, yesterday, 2);
      await seedSequenceDay(taskId, today, 1);
      await refresh(driver, ON.id('today-row-', MatchPattern.STARTS_WITH).text(IMPACT_SEQUENCE, MatchPattern.CONTAINS));
      await history(driver);
      if (await driver.findComponent(ON.id(`history-day-${yesterday}`)) === null) {
        await (await byId(driver, 'history-prev-week')).click();
        await settled(driver, ON.id('history-month'));
      }
      await (await byId(driver, `history-day-${yesterday}`)).click();
      const title: Component | null = await driver.waitForComponent(
        ON.id('history-day-title').text(monthDay(yesterday), MatchPattern.STARTS_WITH), 5000);
      if (title === null || title === undefined) throw new Error(`History did not select ${yesterday}`);
      await gone(driver, ON.text('正在读取…'));
      const rowId: string = await (await reachable(driver,
        ON.id('history-row-', MatchPattern.STARTS_WITH).text(IMPACT_SEQUENCE, MatchPattern.CONTAINS), 'history-day-scroll')).getId();
      await openPanel(driver, rowId);
      await type(await byId(driver, 'sequence-count'), '1');
      await closeKeyboard(driver, 'sequence-save');
      await (await byId(driver, 'sequence-save')).click();
      await byId(driver, 'impact-back');
      await capturePair(context, driver, 'sequence-impact', 'impact-back');
    });
  });
}
