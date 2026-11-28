import { afterEach, beforeAll, describe, expect, it } from '@ohos/hypium';
import { common } from '@kit.AbilityKit';
import { KeyCode } from '@kit.InputKit';
import { Component, Driver, MatchPattern, ON, On } from '@kit.TestKit';
import { addDays } from '../../../main/ets/domain/LocalDate';
import { monthDay } from '../../../main/ets/presentation/Format';
import { startDateText } from '../../../main/ets/presentation/TaskForm';
import { historyDates, HistoryDates } from './HistoryDates';
import { refresh, seedArchive, seedArchivedRecordedTask, seedCountTask, seedQuantity, seedToday } from './Seed';
import {
  backToToday, byId, closeKeyboard, FAST_SCROLL, formField, gone, historyDayTitle, initializeUiDatabase,
  openPanel, holdToDelete, requireTestDatabase, saveTask, settled, shows, tapText, type
} from './UiHelpers';

async function pageScroll(driver: Driver): Promise<Component> {
  const detail = await driver.findComponent(ON.id('stats-detail-scroll'));
  const scroll = detail !== null && detail !== undefined ? detail
    : await driver.waitForComponent(ON.type('Scroll'), 5000);
  if (scroll === null || scroll === undefined) throw new Error('No page scroll container');
  return scroll;
}

async function scrollTo(driver: Driver, selector: On): Promise<Component> {
  const found = await (await pageScroll(driver)).scrollSearch(selector);
  if (found === null || found === undefined) throw new Error('No matching component after scrolling');
  return found;
}

function rowSelector(prefix: string, name: string): On {
  return ON.id(prefix, MatchPattern.STARTS_WITH).text(name, MatchPattern.CONTAINS);
}

async function taskRow(driver: Driver, prefix: string, name: string): Promise<Component> {
  if (prefix === 'today-row-') return todayRow(driver, name);
  const id = await (await scrollTo(driver, rowSelector(prefix, name))).getId();
  // scrollSearch 只让行顶入屏；滚到下一行（末行则到底）才读整行或操作行尾按钮。
  // 行号只用来找下一个滚动锚点，任务身份始终按本例专属名称确定。
  const next = `${prefix}${Number(id.slice(prefix.length)) + 1}`;
  // 先在列表底部识别末行，避免 scrollSearch 搜索不存在的下一行而长时间阻塞。
  await (await pageScroll(driver)).scrollToBottom(FAST_SCROLL);
  await settled(driver, ON.id('history-day-scroll'));
  const atBottom = await driver.findComponent(ON.id(id));
  const following = await driver.findComponent(ON.id(next));
  if (atBottom === null || atBottom === undefined || (following !== null && following !== undefined)) {
    await (await pageScroll(driver)).scrollSearch(ON.id(next));
  }
  return byId(driver, id);
}

/** List 只查询有限次可见窗口；扣除透明顶/底悬浮栏的安全视口，避免把压在底栏下的末行当成可滑行。 */
async function todayRow(driver: Driver, name: string): Promise<Component> {
  await (await byId(driver, 'today-list')).scrollToTop(FAST_SCROLL);
  await settled(driver, ON.id('today-list'));
  const viewport = await (await byId(driver, 'today-list')).getBounds();
  let safeTop = viewport.top;
  const settingsBtn = await driver.findComponent(ON.id('today-settings'));
  if (settingsBtn !== null && settingsBtn !== undefined) safeTop = Math.max(safeTop, (await settingsBtn.getBounds()).bottom);
  const lunarBtn = await driver.findComponent(ON.id('today-lunar'));
  if (lunarBtn !== null && lunarBtn !== undefined) safeTop = Math.max(safeTop, (await lunarBtn.getBounds()).bottom);
  let safeBottom = viewport.bottom;
  const tabBar = await driver.findComponent(ON.id('tab-bar-item-0'));
  if (tabBar !== null && tabBar !== undefined) safeBottom = Math.min(safeBottom, (await tabBar.getBounds()).top);
  for (let attempt: number = 0; attempt < 30; attempt++) {
    const row = await driver.findComponent(rowSelector('today-row-', name));
    if (row !== null && row !== undefined) {
      const rect = await row.getBounds();
      if (rect.top >= safeTop && rect.bottom <= safeBottom) return row;
    }
    const x = Math.round((viewport.left + viewport.right) / 2);
    const span = Math.max(100, safeBottom - safeTop);
    await driver.swipe(x, Math.round(safeTop + span * 0.78),
      x, Math.round(safeTop + span * 0.28), 600);
  }
  throw new Error(`Today row did not become reachable: ${name}`);
}

async function countTask(driver: Driver, name: string): Promise<void> {
  await backToToday(driver);
  await seedCountTask(name);
  await refresh(driver, rowSelector('today-row-', name));
  await taskRow(driver, 'today-row-', name);
}

async function swipeTask(driver: Driver, name: string): Promise<string> {
  const row = await todayRow(driver, name);
  const id = await row.getId();
  const rect = await row.getBounds();
  const y = Math.round((rect.top + rect.bottom) / 2);
  await driver.swipe(Math.round(rect.left + (rect.right - rect.left) * 0.8), y,
    Math.round(rect.left + (rect.right - rect.left) * 0.2), y, 600);
  return id.slice('today-row-'.length);
}

async function edit(driver: Driver, name: string): Promise<void> {
  const index = await swipeTask(driver, name);
  await (await byId(driver, `today-swipe-edit-${index}`)).click();
  await byId(driver, 'task-form');
}

async function archive(driver: Driver, name: string): Promise<void> {
  const index = await swipeTask(driver, name);
  await (await byId(driver, `today-swipe-archive-${index}`)).click();
  const message = ON.text(`归档「${name}」？今天起不再出现在今日页，历史与统计保留。`);
  await bySelector(driver, message);
  // AlertDialog 的确认入口在真机树中是 Text。
  await (await bySelector(driver, ON.text('归档').type('Text'))).click();
  await gone(driver, message);
  // 删除/归档后的旧行可能还留在重读前的模型中，先等当前位置的旧名称退场。
  await gone(driver, rowSelector('today-row-', name));
}

async function absentToday(driver: Driver, name: string): Promise<void> {
  // 本例新建任务排在末尾；真机长列表中 scrollSearch 搜索不存在的项会长时间阻塞。
  await (await byId(driver, 'today-list')).scrollToBottom(FAST_SCROLL);
  await settled(driver, ON.id('today-list'));
  const found = await driver.findComponent(rowSelector('today-row-', name));
  expect(found === null || found === undefined).assertTrue();
}

async function stats(driver: Driver): Promise<void> {
  await backToToday(driver);
  await tapText(driver, '统计');
  await byId(driver, 'stats-days');
}

async function practiceDates(driver: Driver): Promise<HistoryDates> {
  await backToToday(driver);
  await tapText(driver, '历史');
  await scrollTo(driver, ON.id('history-day-title'));
  return historyDates(await (await byId(driver, 'history-month-title')).getText(), await historyDayTitle(driver));
}

async function pickYesterday(driver: Driver, day: HistoryDates): Promise<void> {
  await (await formField(driver, 'task-more')).click();
  // 沿用 HistoryUi 的设备实测方式：开始日期可能被保存栏挡住，先把表单滚到底。
  await (await byId(driver, 'task-form')).scrollToBottom(FAST_SCROLL);
  expect(await shows(driver, startDateText(day.today, day.today))).assertTrue();
  await (await formField(driver, 'task-start')).click();
  await bySelector(driver, ON.type('DatePicker'));
  const current = day.today.split('-').map((part: string): number => Number(part));
  const previous = day.yesterday.split('-').map((part: string): number => Number(part));
  // 中文系统年/月/日列的相邻项可直接点击；月初、年初分别调整月份、年份。
  if (previous[0] !== current[0]) await pickerCell(driver, `${previous[0]}年`);
  if (previous[1] !== current[1]) await pickerCell(driver, `${previous[1]}月`);
  await pickerCell(driver, `${previous[2]}日`);
  await tapText(driver, '确定');
  await gone(driver, ON.type('DatePicker'));
  await formField(driver, 'task-start');
  expect(await shows(driver, monthDay(day.yesterday))).assertTrue();
}

async function pickerCell(driver: Driver, text: string): Promise<void> {
  await tapText(driver, text);
  await settled(driver, ON.text(text));
}

async function openTaskManage(driver: Driver): Promise<void> {
  await backToToday(driver);
  // 归档后的重读可能仍在进行；等齿轮恢复可点，避免点击被 busy 状态忽略。
  for (let attempt: number = 0; attempt < 20; attempt++) {
    if (await (await byId(driver, 'today-settings')).isEnabled()) break;
    await driver.delayMs(250);
  }
  expect(await (await byId(driver, 'today-settings')).isEnabled()).assertTrue();
  await (await byId(driver, 'today-settings')).click();
  await byId(driver, 'settings-list');
  await (await byId(driver, 'settings-tasks')).click();
  await byId(driver, 'task-manage-list');
}

async function rowName(driver: Driver, id: string): Promise<string> {
  return (await bySelector(driver, ON.type('Text').within(ON.id(id)))).getText();
}

/** 两类记录面板的标题均标注 record-title，不依赖坐标过滤，避免误读遮罩背后的今日行。 */
async function sheetTitle(driver: Driver): Promise<string> {
  return (await byId(driver, 'record-title')).getText();
}

/** 管理列表还含未开始的日课，不能把今日位置当成管理位置。 */
async function manageRowId(driver: Driver, name: string): Promise<string> {
  await (await byId(driver, 'task-manage-list')).scrollToTop(FAST_SCROLL);
  await settled(driver, ON.id('task-manage-row-0'));
  const rect = await (await byId(driver, 'task-manage-list')).getBounds();
  for (let attempt: number = 0; attempt < 30; attempt++) {
    const rows = await driver.findComponents(ON.id('task-manage-row-', MatchPattern.STARTS_WITH));
    for (const row of rows) {
      const id = await row.getId();
      const title = await driver.findComponent(ON.type('Text').text(name).within(ON.id(id)));
      if (title !== null && title !== undefined) return id;
    }
    const x = Math.round((rect.left + rect.right) / 2);
    const height = rect.bottom - rect.top;
    await driver.swipe(x, Math.round(rect.top + height * 0.75),
      x, Math.round(rect.top + height * 0.35), 600);
  }
  throw new Error(`Management row did not become reachable: ${name}`);
}

export default function editUiTests(context: common.UIAbilityContext): void {
  describe('EditUi', (): void => {
    beforeAll(async (): Promise<void> => { await initializeUiDatabase(context); });
    afterEach(async (): Promise<void> => { await backToToday(Driver.create()); });

    it('rowPickedUpAndReleasedInPlaceStaysTappable', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      await countTask(driver, `原地放下${Date.now()}`);
      await (await byId(driver, 'today-list')).scrollToTop(FAST_SCROLL);
      await settled(driver, ON.id('today-row-0'));
      const row = await (await byId(driver, 'today-row-0')).getBounds();
      const x = Math.round((row.left + row.right) / 2), y = Math.round((row.top + row.bottom) / 2);
      // 长按拿起后原地松手，以及拿起后只挪动几个像素仍落回原位：都不触发排序。
      await driver.longClick(x, y);
      await driver.delayMs(300);
      await openPanel(driver, 'today-row-0');
      await (await byId(driver, 'record-close')).click();
      await gone(driver, ON.id('record-close'));
      await driver.drag(x, y, x, y + 6, 600);
      await driver.delayMs(300);
      await openPanel(driver, 'today-row-0');
      await (await byId(driver, 'record-close')).click();
      await gone(driver, ON.id('record-close'));
    });

    it('dragTodayPersistsOrderAndKeepsRowIdentity', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      const suffix = Date.now();
      // 只保证有两项可拖动；共享数据库中真正的前两项按现场名称识别。
      await countTask(driver, `拖动甲${suffix}`);
      await countTask(driver, `拖动乙${suffix}`);
      await (await byId(driver, 'today-list')).scrollToTop(FAST_SCROLL);
      await settled(driver, ON.id('today-row-0'));
      const firstName = await rowName(driver, 'today-row-0');
      const secondName = await rowName(driver, 'today-row-1');
      expect(firstName !== secondName).assertTrue();
      // 顺序日课面板显示经名，数量日课显示任务名；先记录实际标题，不猜共享库里的任务种类。
      await openPanel(driver, 'today-row-1');
      const secondTitle = await sheetTitle(driver);
      await (await byId(driver, 'record-close')).click();
      await gone(driver, ON.id('record-close'));
      await backToToday(driver);
      const first = await (await byId(driver, 'today-row-0')).getBounds();
      const second = await (await byId(driver, 'today-row-1')).getBounds();
      const viewport = await (await byId(driver, 'today-list')).getBounds();
      // 拖动目标在第二行中点之后且留在 List 内，不能落进下一块内容或系统手势区。
      expect(second.bottom < viewport.bottom).assertTrue();
      const x = Math.round((first.left + first.right) / 2);
      await driver.drag(x, Math.round((first.top + first.bottom) / 2), x,
        Math.round(second.top + (second.bottom - second.top) * 0.8), 600);
      for (let attempt: number = 0; attempt < 20; attempt++) {
        if (await rowName(driver, 'today-row-0') === secondName &&
          await rowName(driver, 'today-row-1') === firstName) break;
        await driver.delayMs(300);
      }
      expect(await rowName(driver, 'today-row-0')).assertEqual(secondName);
      expect(await rowName(driver, 'today-row-1')).assertEqual(firstName);
      // 排列先乐观更新，保存结束才允许操作；不能把尚在 busy 的点击当成打开身份失败。
      for (let attempt: number = 0; attempt < 20; attempt++) {
        if (await (await byId(driver, 'today-settings')).isEnabled()) break;
        await driver.delayMs(300);
      }
      expect(await (await byId(driver, 'today-settings')).isEnabled()).assertTrue();
      await openPanel(driver, 'today-row-0');
      expect(await sheetTitle(driver)).assertEqual(secondTitle);
      await (await byId(driver, 'record-close')).click();
      await gone(driver, ON.id('record-close'));
      await backToToday(driver);
      await openTaskManage(driver);
      const secondId = await manageRowId(driver, secondName);
      const firstId = await manageRowId(driver, firstName);
      expect(Number(secondId.slice('task-manage-row-'.length)) <
        Number(firstId.slice('task-manage-row-'.length))).assertTrue();
      // 排序后从当前行打开，表单名称证明回调仍绑定该任务，而非旧位置的任务。
      const currentSecondId = await manageRowId(driver, secondName);
      await (await bySelector(driver,
        ON.type('Text').text(secondName).within(ON.id(currentSecondId)))).click();
      expect(await (await formField(driver, 'task-name')).getText()).assertEqual(secondName);
    });

    it('editRenamesAndChangesGoalFromTomorrow', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      await countTask(driver, '编辑-改名用例');
      await edit(driver, '编辑-改名用例');
      await type(await formField(driver, 'task-name'), '编辑-改名后');
      await closeKeyboard(driver, 'task-save');
      await type(await formField(driver, 'task-target'), '800');
      await closeKeyboard(driver, 'task-save');
      expect(await (await byId(driver, 'task-goal-start-tomorrow')).getText()).assertEqual('明天起');
      expect(await (await byId(driver, 'task-goal-start-today')).getText()).assertEqual('今天起');
      // 不点选项，靠保存后今天仍为 500 证明默认从明天生效。
      await saveTask(driver);
      const row = await taskRow(driver, 'today-row-', '编辑-改名后');
      expect((await row.getText()).includes('编辑-改名后')).assertTrue();
      const bounds = await row.getBounds();
      // 主按钮是行主体的兄弟节点，不能 within(row)；按行的纵向范围匹配，避免别条 500 日课误命中。
      const buttons = await driver.findComponents(ON.type('Button').text('记 500 声'));
      let matched: boolean = false;
      for (const button of buttons) {
        const rect = await button.getBounds();
        if (rect.top >= bounds.top && rect.bottom <= bounds.bottom) {
          expect(await button.getText()).assertEqual('记 500 声');
          matched = true;
        }
      }
      expect(matched).assertTrue();
      await absentToday(driver, '编辑-改名用例');
    });

    it('archiveShowsInStatsAndUnarchiveRestoresToday', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      const name = '编辑-归档用例';
      const day = await practiceDates(driver);
      await countTask(driver, name);
      await archive(driver, name);
      await absentToday(driver, name);
      await stats(driver);
      await (await scrollTo(driver, ON.id('stats-archived-row'))).click();
      await byId(driver, 'stats-detail-scroll');
      await scrollTo(driver, ON.type('Text').text(name));
      // 新建日课排在末尾；归档行无 id，滚到底后重取名称与其下方的说明，避免仅看到了行顶。
      await (await pageScroll(driver)).scrollToBottom(FAST_SCROLL);
      const title = await byText(driver, name);
      const bounds = await title.getBounds();
      const noteText = `${monthDay(day.today)}起归档 · 未设长期目标`;
      const notes = await driver.findComponents(ON.type('Text').text(noteText));
      let matched: boolean = false;
      for (const note of notes) {
        if ((await note.getBounds()).top >= bounds.bottom) {
          expect(await note.getText()).assertEqual(noteText);
          matched = true;
        }
      }
      expect(matched).assertTrue();
      await openTaskManage(driver);
      const list = await byId(driver, 'task-manage-list');
      const archived = await list.scrollSearch(ON.type('Text').text('已归档'));
      expect(archived === null || archived === undefined).assertFalse();
      await list.scrollSearch(ON.type('Text').text(name));
      await (await byId(driver, 'task-manage-list')).scrollToBottom(FAST_SCROLL);
      // 真机管理行容器没有文本；用名称 Text 的纵向范围匹配同一行的按钮。
      const manageBounds = await (await byText(driver, name)).getBounds();
      const buttons = await driver.findComponents(ON.id('task-manage-unarchive-', MatchPattern.STARTS_WITH));
      const matchedButtons: Component[] = [];
      for (const candidate of buttons) {
        const rect = await candidate.getBounds();
        if (rect.top < manageBounds.bottom && rect.bottom > manageBounds.top) matchedButtons.push(candidate);
      }
      expect(matchedButtons.length).assertEqual(1);
      const button = matchedButtons[0];
      expect(await button.getText()).assertEqual('取消归档');
      const buttonId = await button.getId();
      await button.click();
      await gone(driver, ON.id(buttonId));
      await backToToday(driver);
      expect((await (await taskRow(driver, 'today-row-', name)).getText()).includes(name)).assertTrue();
    });

    it('pendingConfirmFoldsWhenAnotherEditStarts', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      const name = '编辑-确认行收回用例';
      await countTask(driver, name);
      await edit(driver, name);
      // 归档/删除确认以底部轻确认面板承载：点取消与按返回键都先收起面板且留在编辑页。
      await (await formField(driver, 'task-edit-archive')).click();
      await byId(driver, 'task-edit-confirm');
      await (await byId(driver, 'task-edit-cancel')).click();
      await gone(driver, ON.id('task-edit-confirm'));
      await (await formField(driver, 'task-edit-archive')).click();
      await byId(driver, 'task-edit-confirm');
      await driver.triggerKey(KeyCode.KEYCODE_BACK);
      await gone(driver, ON.id('task-edit-confirm'));
      await byId(driver, 'task-form');
      // 不保存离开，日课保持原名。
      await backToToday(driver);
      await taskRow(driver, 'today-row-', name);
    });

    it('deleteUnrecordedOrArchivedTasks', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      const name = '编辑-删除用例';
      await countTask(driver, name);
      await edit(driver, name);
      await (await formField(driver, 'task-edit-delete')).click();
      await byId(driver, 'task-edit-confirm');
      expect(await shows(driver, '尚无记录，删除后无法恢复')).assertTrue();
      expect(await (await byId(driver, 'task-edit-confirm')).getText()).assertEqual('确认删除');
      await (await byId(driver, 'task-edit-confirm')).click();
      await gone(driver, ON.id('task-form'));
      await byId(driver, 'today-add');
      await gone(driver, rowSelector('today-row-', name));
      await absentToday(driver, name);
      const recorded = '编辑-有记录不可删除用例';
      await backToToday(driver);
      const recordedId: string = await seedCountTask(recorded);
      await seedQuantity(recordedId, await seedToday(), 1);
      await refresh(driver, rowSelector('today-row-', recorded));
      await edit(driver, recorded);
      await (await byId(driver, 'task-form')).scrollToBottom(FAST_SCROLL);
      expect(await driver.findComponent(ON.id('task-edit-delete')) === null).assertTrue();
      // 今天有记录时只能安排明天归档：今天仍出现，仍不能删。
      await backToToday(driver);
      const today = await seedToday();
      await seedArchive(recordedId, addDays(today, 1));
      await refresh(driver, rowSelector('today-row-', recorded));
      await edit(driver, recorded);
      await formField(driver, 'task-edit-unarchive');
      expect(await driver.findComponent(ON.id('task-edit-delete')) === null).assertTrue();
      // 归档已生效的：从日课管理页进入，有历史记录须在轻确认面板按住删除。
      await backToToday(driver);
      const archivedName = '编辑-已归档可删除用例';
      // 昨天记一条、今天起归档：归档已生效。
      await seedArchivedRecordedTask(archivedName, addDays(today, -1), today);
      await openTaskManage(driver);
      const found = await (await byId(driver, 'task-manage-list')).scrollSearch(ON.type('Text').text(archivedName));
      expect(found === null || found === undefined).assertFalse();
      await (found as Component).click();
      await byId(driver, 'task-form');
      // 归档已生效：只能改名称，其余为只读概要。
      expect(await shows(driver, '已归档的日课')).assertTrue();
      expect(await (await byId(driver, 'task-archived-summary')).getText())
        .assertEqual(`${monthDay(addDays(today, -1))}开始 · ${monthDay(today)}起归档 · 记录 1 天`);
      expect(await driver.findComponent(ON.id('task-more')) === null).assertTrue();
      await (await formField(driver, 'task-edit-delete')).click();
      expect(await shows(driver, '1 天的记录将一并删除，无法恢复')).assertTrue();
      expect(await shows(driver, '按住删除')).assertTrue();
      await holdToDelete(driver, 'task-edit-confirm');
      await gone(driver, ON.id('task-form'));
      await (await byId(driver, 'task-manage-list')).scrollToBottom(FAST_SCROLL);
      await settled(driver, ON.id('task-manage-list'));
      const left = await driver.findComponent(ON.type('Text').text(archivedName));
      expect(left === null || left === undefined).assertTrue();
      await backToToday(driver);
    });

    it('startDateEarlierAllowsBackfill', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      const day = await practiceDates(driver);
      const name = '编辑-开始日期用例';
      await countTask(driver, name);
      await edit(driver, name);
      await pickYesterday(driver, day);
      await saveTask(driver);
      await tapText(driver, '历史');
      await byId(driver, 'history-month');
      const yesterday = `history-day-${day.yesterday}`;
      if (await driver.findComponent(ON.id(yesterday)) === null) {
        await (await byId(driver, 'history-prev-week')).click();
      }
      await (await byId(driver, yesterday)).click();
      await bySelector(driver, ON.id('history-day-title').text(monthDay(day.yesterday), MatchPattern.STARTS_WITH));
      await gone(driver, ON.text('正在读取…'));
      // 历史页“未记录”默认收起（方案 1），先展开未记录折叠条再定位要补记的行。
      const toggle = await driver.findComponent(ON.id('history-unrecorded-toggle'));
      if (toggle !== null && toggle !== undefined && await driver.findComponent(rowSelector('history-row-', name)) === null) {
        await toggle.click();
      }
      const row = await taskRow(driver, 'history-row-', name);
      expect((await row.getText()).includes(name)).assertTrue();
      expect((await row.getText()).includes('补记')).assertTrue();
      await openPanel(driver, await row.getId());
      await type(await byId(driver, 'record-input'), '80');
      await closeKeyboard(driver, 'record-save');
      const save = await byId(driver, 'record-save');
      expect(await save.isEnabled()).assertTrue();
      await save.click();
      await gone(driver, ON.id('record-close'));
      const savedRow = await taskRow(driver, 'history-row-', name);
      const saved = await driver.waitForComponent(ON.id(await savedRow.getId()).text('80', MatchPattern.CONTAINS), 5000);
      expect(saved !== null && saved !== undefined).assertTrue();
      // 还原历史选择，避免本套件改变其他套件再次进入历史时的日期。
      await scrollTo(driver, ON.id('history-day-title'));
      if (await driver.findComponent(ON.id(`history-day-${day.today}`)) === null) {
        await (await byId(driver, 'history-next-week')).click();
      }
      await (await byId(driver, `history-day-${day.today}`)).click();
      await scrollTo(driver, ON.id('history-day-title'));
      historyDates(await (await byId(driver, 'history-month-title')).getText(), await historyDayTitle(driver), day.today);
    });
  });
}

async function bySelector(driver: Driver, selector: On): Promise<Component> {
  const found = await driver.waitForComponent(selector, 5000);
  if (found === null || found === undefined) throw new Error('No matching visible component');
  return found;
}

async function byText(driver: Driver, text: string): Promise<Component> {
  return bySelector(driver, ON.type('Text').text(text));
}
