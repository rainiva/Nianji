import { afterEach, beforeAll, describe, expect, it } from '@ohos/hypium';
import { common } from '@kit.AbilityKit';
import { Component, Driver, MatchPattern, ON, On } from '@kit.TestKit';
import { monthDay } from '../../../main/ets/presentation/Format';
import { startDateText } from '../../../main/ets/presentation/TaskForm';
import { historyDates, HistoryDates } from './HistoryDates';
import {
  backToToday, byId, closeKeyboard, formField, gone, initializeUiDatabase, openPanel,
  requireTestDatabase, saveTask, shows, tapText, type
} from './UiHelpers';

async function pageScroll(driver: Driver): Promise<Component> {
  const scroll = await driver.waitForComponent(ON.type('Scroll'), 5000);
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
  const id = await (await scrollTo(driver, rowSelector(prefix, name))).getId();
  // scrollSearch 只让行顶入屏；滚到下一行（末行则到底）才读整行或操作行尾按钮。
  // 行号只用来找下一个滚动锚点，任务身份始终按本例专属名称确定。
  const next = `${prefix}${Number(id.slice(prefix.length)) + 1}`;
  // 先在列表底部识别末行，避免 scrollSearch 搜索不存在的下一行而长时间阻塞。
  await (await pageScroll(driver)).scrollToBottom();
  await driver.delayMs(300);
  const atBottom = await driver.findComponent(ON.id(id));
  const following = await driver.findComponent(ON.id(next));
  if (atBottom === null || atBottom === undefined || (following !== null && following !== undefined)) {
    await (await pageScroll(driver)).scrollSearch(ON.id(next));
  }
  return byId(driver, id);
}

async function countTask(driver: Driver, name: string, target: string = '500', goal: string = ''): Promise<void> {
  await backToToday(driver);
  await (await byId(driver, 'today-add')).click();
  await (await byId(driver, 'today-add-task')).click();
  await type(await formField(driver, 'task-name'), name);
  await closeKeyboard(driver, 'task-save');
  await (await formField(driver, 'task-unit-0')).click();
  await type(await formField(driver, 'task-target'), target);
  await closeKeyboard(driver, 'task-save');
  if (goal !== '') {
    await (await formField(driver, 'task-more')).click();
    await type(await formField(driver, 'task-long-goal'), goal);
    await closeKeyboard(driver, 'task-save');
  }
  await saveTask(driver);
  await taskRow(driver, 'today-row-', name);
}

async function longPress(driver: Driver, name: string): Promise<void> {
  await (await taskRow(driver, 'today-row-', name)).longClick();
  await byId(driver, 'today-menu-edit');
}

async function edit(driver: Driver, name: string): Promise<void> {
  await longPress(driver, name);
  await (await byId(driver, 'today-menu-edit')).click();
  await byId(driver, 'task-edit-archive');
  await byId(driver, 'task-form');
}

async function archive(driver: Driver, name: string): Promise<void> {
  await longPress(driver, name);
  await (await byId(driver, 'today-menu-archive')).click();
  const message = ON.text(`归档「${name}」？今天起不再出现，历史与统计保留。`);
  await bySelector(driver, message);
  // 长按菜单已关闭；AlertDialog 的确认入口在真机树中是 Text。
  await (await bySelector(driver, ON.text('归档').type('Text'))).click();
  await gone(driver, message);
  // 删除/归档后的旧行可能还留在重读前的模型中，先等当前位置的旧名称退场。
  await gone(driver, rowSelector('today-row-', name));
}

async function absentToday(driver: Driver, name: string): Promise<void> {
  // 本例新建任务排在末尾；真机长列表中 scrollSearch 搜索不存在的项会长时间阻塞。
  await (await pageScroll(driver)).scrollToBottom();
  await driver.delayMs(300);
  const found = await driver.findComponent(rowSelector('today-row-', name));
  expect(found === null || found === undefined).assertTrue();
}

async function record(driver: Driver, name: string, value: string): Promise<void> {
  const id = await (await taskRow(driver, 'today-row-', name)).getId();
  await openPanel(driver, id);
  await type(await byId(driver, 'record-input'), value);
  await closeKeyboard(driver, 'record-save');
  await (await byId(driver, 'record-save')).click();
  await gone(driver, ON.id('record-close'));
}

async function stats(driver: Driver): Promise<void> {
  await backToToday(driver);
  await tapText(driver, '统计');
  // 标签保留上次滚动位置，不能直接等屏幕外的 stats-days。
  await scrollTo(driver, ON.id('stats-days'));
}

async function sectionId(driver: Driver, name: string): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const title = await (await pageScroll(driver)).scrollSearch(
      ON.type('Text').text(name).within(ON.id('stats-section-', MatchPattern.STARTS_WITH)));
    if (title !== null && title !== undefined) {
      const sections = await driver.findComponents(ON.id('stats-section-', MatchPattern.STARTS_WITH));
      for (const section of sections) {
        try {
          const id = await section.getId();
          const found = await driver.findComponent(ON.type('Text').text(name).within(ON.id(id)));
          if (found !== null && found !== undefined) return id;
        } catch {
          // 同 StatsUi：滚出屏幕的节句柄会失效，下一轮重取当前节。
          continue;
        }
      }
    }
    await driver.delayMs(500);
  }
  throw new Error(`Statistics did not reload the section for ${name}`);
}

async function practiceDates(driver: Driver): Promise<HistoryDates> {
  await backToToday(driver);
  await tapText(driver, '历史');
  const title = await scrollTo(driver, ON.id('history-day-title'));
  return historyDates(await (await byId(driver, 'history-month-title')).getText(), await title.getText());
}

async function pickYesterday(driver: Driver, day: HistoryDates): Promise<void> {
  await (await formField(driver, 'task-more')).click();
  // 沿用 HistoryUi 的设备实测方式：开始日期可能被保存栏挡住，先把表单滚到底。
  await (await byId(driver, 'task-form')).scrollToBottom();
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
  await driver.delayMs(600);
}

export default function editUiTests(context: common.UIAbilityContext): void {
  describe('EditUi', (): void => {
    beforeAll(async (): Promise<void> => { await initializeUiDatabase(context); });
    afterEach(async (): Promise<void> => { await backToToday(Driver.create()); });

    it('editRenamesAndChangesGoalFromTomorrow', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      await countTask(driver, '编辑-改名用例');
      await edit(driver, '编辑-改名用例');
      await type(await formField(driver, 'task-name'), '编辑-改名后');
      await closeKeyboard(driver, 'task-save');
      await type(await formField(driver, 'task-target'), '800');
      await closeKeyboard(driver, 'task-save');
      expect(await (await byId(driver, 'task-goal-start-tomorrow')).getText()).assertEqual('新目标从明天起');
      expect(await (await byId(driver, 'task-goal-start-today')).getText()).assertEqual('从今天起');
      // 页面只用颜色表示选中；不点选项，靠保存后今天仍为 500 证明默认从明天生效。
      await saveTask(driver);
      const row = await taskRow(driver, 'today-row-', '编辑-改名后');
      expect((await row.getText()).includes('编辑-改名后')).assertTrue();
      const bounds = await row.getBounds();
      // 主按钮是行主体的兄弟节点，不能 within(row)；按行的纵向范围匹配，避免别条 500 日课误命中。
      const buttons = await driver.findComponents(ON.type('Button').text('按目标记录 500 声'));
      let matched: boolean = false;
      for (const button of buttons) {
        const rect = await button.getBounds();
        if (rect.top >= bounds.top && rect.bottom <= bounds.bottom) {
          expect(await button.getText()).assertEqual('按目标记录 500 声');
          matched = true;
        }
      }
      expect(matched).assertTrue();
      await absentToday(driver, '编辑-改名用例');
    });

    it('archiveFromLongPressHidesTheTaskAndShowsItInStats', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      const name = '编辑-归档用例';
      const day = await practiceDates(driver);
      await countTask(driver, name);
      await archive(driver, name);
      await absentToday(driver, name);
      await stats(driver);
      expect(await (await scrollTo(driver, ON.type('Text').text('已归档'))).getText()).assertEqual('已归档');
      await scrollTo(driver, ON.type('Text').text(name));
      // 新建日课排在末尾；归档行无 id，滚到底后重取名称与其下方的说明，避免仅看到了行顶。
      await (await pageScroll(driver)).scrollToBottom();
      const title = await byText(driver, name);
      const bounds = await title.getBounds();
      const noteText = `${monthDay(day.today)}起已归档 · 未设长期目标`;
      const notes = await driver.findComponents(ON.type('Text').text(noteText));
      let matched: boolean = false;
      for (const note of notes) {
        if ((await note.getBounds()).top >= bounds.bottom) {
          expect(await note.getText()).assertEqual(noteText);
          matched = true;
        }
      }
      expect(matched).assertTrue();
    });

    it('unarchiveFromTaskManage', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      const name = '编辑-取消归档用例';
      // 另建本例入口行；单独跑本例时归档后今日仍有一行可以长按。
      const anchor = '编辑-取消归档入口用例';
      await countTask(driver, anchor);
      await countTask(driver, name);
      await archive(driver, name);
      await absentToday(driver, name);
      await longPress(driver, anchor);
      await (await byId(driver, 'today-menu-order')).click();
      const list = await byId(driver, 'task-manage-list');
      const archived = await list.scrollSearch(ON.type('Text').text('已归档'));
      expect(archived === null || archived === undefined).assertFalse();
      await list.scrollSearch(ON.type('Text').text(name));
      await (await byId(driver, 'task-manage-list')).scrollToBottom();
      // 真机管理行容器没有文本；用名称 Text 的纵向范围匹配同一行的按钮。
      const bounds = await (await byText(driver, name)).getBounds();
      const buttons = await driver.findComponents(ON.id('task-manage-unarchive-', MatchPattern.STARTS_WITH));
      const matched: Component[] = [];
      for (const candidate of buttons) {
        const rect = await candidate.getBounds();
        if (rect.top < bounds.bottom && rect.bottom > bounds.top) matched.push(candidate);
      }
      expect(matched.length).assertEqual(1);
      const button = matched[0];
      expect(await button.getText()).assertEqual('取消归档');
      const buttonId = await button.getId();
      await button.click();
      await gone(driver, ON.id(buttonId));
      await backToToday(driver);
      expect((await (await taskRow(driver, 'today-row-', name)).getText()).includes(name)).assertTrue();
    });

    it('deleteOnlyForTasksWithoutRecords', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      const name = '编辑-删除用例';
      await countTask(driver, name);
      await edit(driver, name);
      expect(await (await byId(driver, 'task-edit-delete')).getText()).assertEqual('删除');
      await (await byId(driver, 'task-edit-delete')).click();
      expect(await shows(driver, `删除「${name}」？这项日课没有记录，删除后不能恢复。`)).assertTrue();
      expect(await (await byId(driver, 'task-edit-confirm')).getText()).assertEqual('确认');
      await (await byId(driver, 'task-edit-confirm')).click();
      await gone(driver, ON.id('task-form'));
      await byId(driver, 'today-add');
      await gone(driver, rowSelector('today-row-', name));
      await absentToday(driver, name);
      const recorded = '编辑-有记录不可删除用例';
      await countTask(driver, recorded);
      await record(driver, recorded, '1');
      await edit(driver, recorded);
      expect(await driver.findComponent(ON.id('task-edit-delete')) === null).assertTrue();
    });

    it('newGoalButtonOpensTheEditPage', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      const name = '编辑-设定新目标用例';
      await countTask(driver, name, '1', '5');
      await record(driver, name, '6');
      await stats(driver);
      const id = await sectionId(driver, name);
      const buttonId = `stats-new-goal-${id.slice('stats-section-'.length)}`;
      const button = await scrollTo(driver, ON.id(buttonId));
      expect(await button.getText()).assertEqual('设定新目标');
      await button.click();
      await byId(driver, 'task-edit-archive');
      expect(await shows(driver, '编辑日课')).assertTrue();
      // 不展开“更多设置”：从统计入口带入时应已经展开。
      await formField(driver, 'task-start');
      expect(await (await byId(driver, 'task-long-goal')).getText()).assertEqual('5');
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
      const row = await taskRow(driver, 'history-row-', name);
      expect((await row.getText()).includes(name)).assertTrue();
      expect((await row.getText()).includes('补记')).assertTrue();
      // 还原历史选择，避免本套件改变其他套件再次进入历史时的日期。
      await scrollTo(driver, ON.id('history-day-title'));
      if (await driver.findComponent(ON.id(`history-day-${day.today}`)) === null) {
        await (await byId(driver, 'history-next-week')).click();
      }
      await (await byId(driver, `history-day-${day.today}`)).click();
      const title = await scrollTo(driver, ON.id('history-day-title'));
      historyDates(await (await byId(driver, 'history-month-title')).getText(), await title.getText(), day.today);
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
