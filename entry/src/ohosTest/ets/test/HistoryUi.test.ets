import { afterEach, beforeAll, describe, expect, it } from '@ohos/hypium';
import { common } from '@kit.AbilityKit';
import { Component, Driver, MatchPattern, ON } from '@kit.TestKit';
import { addDays } from '../../../main/ets/domain/LocalDate';
import { monthDay } from '../../../main/ets/presentation/Format';
import { weekRange } from '../../../main/ets/presentation/HistoryView';
import { startDateText } from '../../../main/ets/presentation/TaskForm';
import { historyDates, HistoryDates } from './HistoryDates';
import {
  backToToday, byId, closeKeyboard, createUiScripture, formField, gone, initializeUiDatabase,
  openPanel, requireTestDatabase, saveTask, shows, tapText, type
} from './UiHelpers';

let practiceToday: string = '';

async function readPracticeDates(driver: Driver, expected: string = ''): Promise<HistoryDates> {
  const title = await scrolledTo(driver, 'history-day-title');
  return historyDates(await (await byId(driver, 'history-month-title')).getText(), await title.getText(), expected);
}

async function dates(driver: Driver): Promise<HistoryDates> {
  await history(driver);
  // 首次进入历史默认选中应用修习日；后续回到同一日核对“今天”，跨日必须明确失败。
  if (practiceToday !== '') await selectDayRaw(driver, practiceToday, practiceToday);
  const day = await readPracticeDates(driver, practiceToday);
  practiceToday = day.today;
  return day;
}

async function history(driver: Driver): Promise<void> {
  await backToToday(driver);
  await tapText(driver, '历史');
  await byId(driver, 'history-month');
}

async function selectDay(driver: Driver, date: string, today: string): Promise<void> {
  await selectDayRaw(driver, today, today);
  await readPracticeDates(driver, today);
  if (date !== today) await selectDayRaw(driver, date, today);
}

async function selectDayRaw(driver: Driver, date: string, today: string): Promise<void> {
  const id = `history-day-${date}`;
  const cell = await driver.waitForComponent(ON.id(id), 300);
  // 仅在今天/昨天间切换；周一的昨天在上一周，跨月/年仍按完整日期找格子。
  if (cell === null || cell === undefined) {
    await (await byId(driver, date === today ? 'history-next-week' : 'history-prev-week')).click();
  }
  await (await byId(driver, id)).click();
  // 日期格的文字只有日数，“已选中”只在读屏文字里；以下方日期标题换成这一天为准。
  const title = await driver.waitForComponent(ON.id('history-day-title').text(monthDay(date), MatchPattern.STARTS_WITH), 5000);
  if (title === null || title === undefined) throw new Error(`The page did not switch to ${date}`);
  await gone(driver, ON.text('正在读取…'));
}

// 所有用例共享库，行号会随 TodayUi 的日课数量变化；按名称定位并滚入视口。
async function taskRow(driver: Driver, prefix: string, name: string): Promise<Component> {
  const scroll = await driver.waitForComponent(ON.type('Scroll'), 5000);
  if (scroll === null || scroll === undefined) throw new Error('No task scroll container');
  const row = await scroll.scrollSearch(ON.id(prefix, MatchPattern.STARTS_WITH).text(name, MatchPattern.CONTAINS));
  if (row === null || row === undefined) throw new Error(`No ${prefix} row for ${name}`);
  return row;
}

/** 历史页列表里的控件可能在屏幕外：在页面的纵向滚动容器里滚到可见。 */
async function scrolledTo(driver: Driver, id: string): Promise<Component> {
  const scroll = await driver.waitForComponent(ON.type('Scroll'), 5000);
  if (scroll === null || scroll === undefined) throw new Error('No scroll container');
  const found = await scroll.scrollSearch(ON.id(id));
  if (found === null || found === undefined) throw new Error(`No component with id ${id} after scrolling`);
  return found;
}

async function openTask(driver: Driver, name: string): Promise<void> {
  const row = await taskRow(driver, 'history-row-', name);
  await openPanel(driver, await row.getId());
}

async function newTask(driver: Driver): Promise<void> {
  await backToToday(driver);
  await (await byId(driver, 'today-add')).click();
  await (await byId(driver, 'today-add-task')).click();
}

/**
 * TaskCreatePage.showDatePickerDialog: selected=今天、end=今天，SDK date_picker.d.ts 默认 lunar=false。
 * 中文竖屏系统滚轮按年/月/日排列。以 DatePicker 的实际像素边界定位列，慢滑一行后等吸附；
 * 不向只读滚轮 inputText（UiTest.d.ts 只支持可编辑文本），也不用固定屏幕坐标。
 * 普通日期只把日列向下滑一格；月首先选上一月，再从1日逐格向上选到月末，避免依赖跨月联动。
 * 年首先减一年，再把月列从1月加到12月。最终必须核对表单日期，手势未吸附到昨天就停止。
 * 滚轮的列顺序及五行高度属于待设备核实的系统外观假设，不是 d.ts 保证的布局契约。
 */
async function pickYesterday(driver: Driver, day: HistoryDates): Promise<void> {
  await (await formField(driver, 'task-more')).click();
  // scrollSearch 只把开始日期滚进视野几个像素（被底部保存栏挡住），点中心会点偏：先把表单滚到底。
  await (await byId(driver, 'task-form')).scrollToBottom();
  if (!(await shows(driver, startDateText(day.today, day.today)))) throw new Error('应用修习日发生变化：新建表单不再从预期今天开始');
  await (await formField(driver, 'task-start')).click();
  const picker = await driver.waitForComponent(ON.type('DatePicker'), 5000);
  if (picker === null || picker === undefined) throw new Error('System DatePicker not exposed to Driver');
  // 2026-11-07 设备实测：滚轮上相邻的那一格直接点就会选中（年、月、日三列，文字如“2026年”“11月”“6日”）。
  const current = day.today.split('-').map((part: string): number => Number(part));
  const previous = day.yesterday.split('-').map((part: string): number => Number(part));
  if (previous[0] !== current[0]) await tapPickerCell(driver, `${previous[0]}年`);
  if (previous[1] !== current[1]) await tapPickerCell(driver, `${previous[1]}月`);
  await tapPickerCell(driver, `${previous[2]}日`);
  await tapText(driver, '确定');
  await gone(driver, ON.type('DatePicker'));
  await formField(driver, 'task-start');
  if (!(await shows(driver, monthDay(day.yesterday)))) {
    const texts: string[] = [];
    for (const found of await driver.findComponents(ON.text('月', MatchPattern.CONTAINS))) texts.push(await found.getText());
    throw new Error(`Start date is not ${day.yesterday}; page shows: ${texts.join(' | ')}`);
  }
}

async function tapPickerCell(driver: Driver, text: string): Promise<void> {
  // 按完整文字匹配：“6日”“10月”“2025年”在弹出的选择器里是唯一的。
  const cell = await driver.waitForComponent(ON.text(text), 5000);
  if (cell === null || cell === undefined) throw new Error(`No picker cell ${text}`);
  await cell.click();
  await driver.delayMs(600);
}

async function saveSheet(driver: Driver, id: string): Promise<void> {
  const save = await byId(driver, id);
  expect(await save.isEnabled()).assertTrue();
  await save.click();
  await gone(driver, ON.id('record-close'));
}

async function prepareSequence(driver: Driver, day: HistoryDates, name: string): Promise<void> {
  await newTask(driver);
  await (await formField(driver, 'task-kind-sequence')).click();
  await (await formField(driver, 'task-scripture')).click();
  await createUiScripture(driver, name, name);
  await type(await formField(driver, 'task-target'), '2');
  await closeKeyboard(driver, 'task-save');
  await pickYesterday(driver, day);
  await saveTask(driver);
  await history(driver);
  await selectDay(driver, day.yesterday, day.today);
  await openTask(driver, name);
  expect(await (await byId(driver, 'sequence-count')).getText()).assertEqual('2');
  await saveSheet(driver, 'sequence-save');
  await selectDay(driver, day.today, day.today);
  await openTask(driver, name);
  await type(await byId(driver, 'sequence-count'), '1');
  await closeKeyboard(driver, 'sequence-save');
  await saveSheet(driver, 'sequence-save');
  await selectDay(driver, day.yesterday, day.today);
}

async function previewOldEdit(driver: Driver, name: string): Promise<void> {
  await openTask(driver, name);
  expect(await (await byId(driver, 'sequence-count')).getText()).assertEqual('2');
  await type(await byId(driver, 'sequence-count'), '1');
  await closeKeyboard(driver, 'sequence-save');
  expect(await (await byId(driver, 'sequence-count')).getText()).assertEqual('1');
  await (await byId(driver, 'sequence-save')).click();
  await byId(driver, 'impact-back');
  expect(await shows(driver, `第3品 ${name}丙品 → 第2品 ${name}乙品`)).assertTrue();
  expect(await shows(driver, '只有这些日子确实是按新的顺序读的，才确认。如果并非按顺序读，请返回修改。')).assertTrue();
  expect(await (await byId(driver, 'impact-confirm')).getText()).assertEqual('确认调整记录');
}

async function newestFreeChoice(driver: Driver, name: string = ''): Promise<Component> {
  // 本套此前没有保留自由记录，快捷项仍按创建顺序排列。横条可能裁掉最后一项，先滑到右端。
  const first = await byId(driver, 'free-scripture-0');
  const bounds = await first.getBounds();
  const content = await (await byId(driver, 'free-save')).getBounds();
  const y = Math.round((bounds.top + bounds.bottom) / 2);
  for (let attempt = 0; attempt < 2; attempt++) {
    await driver.swipe(content.right - 8, y, content.left + 8, y, 600);
    await driver.delayMs(300);
  }
  if (name !== '') {
    const named = await driver.waitForComponent(ON.id('free-scripture-', MatchPattern.STARTS_WITH).text(name), 5000);
    if (named === null || named === undefined) throw new Error(`No scripture choice ${name}`);
    return named;
  }
  const choices = await driver.findComponents(ON.id('free-scripture-', MatchPattern.STARTS_WITH));
  if (choices.length === 0) throw new Error('No scripture choices');
  return choices[choices.length - 1];
}

export default function historyUiTests(context: common.UIAbilityContext): void {
  describe('HistoryUi', (): void => {
    beforeAll(async (): Promise<void> => { await initializeUiDatabase(context); });
    afterEach(async (): Promise<void> => {
      if (practiceToday !== '') await dates(Driver.create());
    });

    it('recordDotsDistinguishAdjacentDaysInWeekAndMonth', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      const day = await dates(driver);
      const name = '历史日期圆点测试经';
      await newTask(driver);
      await (await formField(driver, 'task-kind-sequence')).click();
      await (await formField(driver, 'task-scripture')).click();
      await createUiScripture(driver, name, name);
      await history(driver);

      // 共享库的其他用例只写今天/昨天；退两周，并避开相邻两天跨月的周一。
      const monday = weekRange(addDays(day.today, -14)).from;
      const recorded = monday.slice(0, 7) === addDays(monday, 1).slice(0, 7) ? monday : addDays(monday, 1);
      const empty = addDays(recorded, 1);
      let shifted = 0;
      let expanded = false;
      let saved = false;
      try {
        for (let step = 1; step <= 2; step++) {
          await (await byId(driver, 'history-prev-week')).click();
          shifted++;
          await byId(driver, `history-day-${addDays(day.today, -7 * step)}`);
          await gone(driver, ON.text('正在读取…'));
        }
        // 先核对真实日内容为空，不能仅凭“没找到圆点”推断没有记录。
        for (const date of [empty, recorded]) {
          await (await byId(driver, `history-day-${date}`)).click();
          const title = await driver.waitForComponent(ON.id('history-day-title').text(monthDay(date), MatchPattern.STARTS_WITH), 5000);
          if (title === null || title === undefined) throw new Error(`The page did not switch to ${date}`);
          await gone(driver, ON.text('正在读取…'));
          for (const row of (await driver.findComponents(ON.id('history-row-', MatchPattern.STARTS_WITH))) ?? []) {
            expect((await row.getText()).includes('补记')).assertTrue();
          }
          expect(await driver.findComponent(ON.id('history-free-0')) === null).assertTrue();
        }
        await (await scrolledTo(driver, 'history-free-add')).click();
        await (await newestFreeChoice(driver, name)).click();
        await (await byId(driver, 'free-chapter-1')).click();
        expect(await shows(driver, `第1品 ${name}甲品`)).assertTrue();
        await saveSheet(driver, 'free-save');
        saved = true;
        const line = await scrolledTo(driver, 'history-free-0');
        expect(await line.getText()).assertEqual(`${name} · 1 品次 · 第1品 ×1`);
        await byId(driver, `history-day-${recorded}`);
        await byId(driver, `history-day-${empty}`);
        await byId(driver, `history-dot-${recorded}`);
        expect(await driver.findComponent(ON.id(`history-dot-${empty}`)) === null).assertTrue();

        await (await byId(driver, 'history-month')).click();
        expanded = true;
        await byId(driver, 'history-prev-month');
        await gone(driver, ON.text('正在读取…'));
        await byId(driver, `history-day-${recorded}`);
        await byId(driver, `history-day-${empty}`);
        await byId(driver, `history-dot-${recorded}`);
        expect(await driver.findComponent(ON.id(`history-dot-${empty}`)) === null).assertTrue();
      } finally {
        if (saved) {
          await scrolledTo(driver, 'history-free-0');
          await openPanel(driver, 'history-free-0');
          await (await byId(driver, 'free-chapter-1')).click();
          await (await byId(driver, 'free-save')).click();
          await saveSheet(driver, 'record-delete-confirm');
          await scrolledTo(driver, 'history-free-add');
          await gone(driver, ON.id('history-free-0'));
        }
        // 即使圆点断言失败，也恢复周视图与当前周，供共享的 afterEach 重新核对今天。
        if (expanded) {
          await (await byId(driver, 'history-month')).click();
          await byId(driver, 'history-prev-week');
          await gone(driver, ON.text('正在读取…'));
        }
        for (let step = 0; step < shifted; step++) {
          await (await byId(driver, 'history-next-week')).click();
          const targetWeek = weekRange(addDays(day.today, -7 * (shifted - step - 1))).from;
          await byId(driver, `history-day-${targetWeek}`);
          await gone(driver, ON.text('正在读取…'));
        }
        await selectDayRaw(driver, day.today, day.today);
      }
    });

    it('historyBackfillsYesterdayAndMarksTheDay', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      const day = await dates(driver);
      await history(driver);
      await newTask(driver);
      await type(await formField(driver, 'task-name'), '历史补记测试');
      await closeKeyboard(driver, 'task-save');
      await (await formField(driver, 'task-unit-0')).click();
      await type(await formField(driver, 'task-target'), '100');
      await closeKeyboard(driver, 'task-save');
      await pickYesterday(driver, day);
      await saveTask(driver);
      await history(driver);
      await selectDay(driver, day.yesterday, day.today);
      const row = await taskRow(driver, 'history-row-', '历史补记测试');
      // 补记是行内文字；点击整行进入原来的记录面板。
      expect((await row.getText()).includes('补记')).assertTrue();
      await openPanel(driver, await row.getId());
      await type(await byId(driver, 'record-input'), '80');
      await closeKeyboard(driver, 'record-save');
      await saveSheet(driver, 'record-save');
      const savedRow = await taskRow(driver, 'history-row-', '历史补记测试');
      const saved = await driver.waitForComponent(ON.id(await savedRow.getId()).text('80', MatchPattern.CONTAINS), 5000);
      expect(saved !== null && saved !== undefined).assertTrue();
      // 日期格“已记录”的样式由 presentation-history 守护；设备上的测试框架读不到读屏文字（2026-11-07 实测），这里不断言。
    });

    it('freeChaptersAreSavedFromTodayAndClearedFromHistory', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      const day = await dates(driver);
      await history(driver);
      await newTask(driver);
      await (await formField(driver, 'task-kind-sequence')).click();
      await (await formField(driver, 'task-scripture')).click();
      await createUiScripture(driver);
      await backToToday(driver);
      await (await byId(driver, 'today-add')).click();
      await (await byId(driver, 'today-add-free')).click();
      await byId(driver, 'free-save');
      // 尚无自由记录/最近使用，快捷项按创建顺序排列，新经在最后；不能误用 TodayUi 的同名经。
      await (await newestFreeChoice(driver)).click();
      await (await byId(driver, 'free-chapter-1')).click();
      await (await byId(driver, 'free-chapter-3')).click();
      await (await byId(driver, 'free-plus-3')).click();
      expect(await (await byId(driver, 'free-count-3')).getText()).assertEqual('2');
      await saveSheet(driver, 'free-save');
      const summary = '界面测试经 · 3 品次 · 第1品 ×1 · 第3品 ×2';
      const todayScroll = await driver.waitForComponent(ON.id('today-list'), 5000);
      if (todayScroll === null || todayScroll === undefined) throw new Error('No today scroll');
      const todayLine = await todayScroll.scrollSearch(ON.id('today-free-0'));
      expect(todayLine !== null && todayLine !== undefined).assertTrue();
      // 行为读屏整句，子文字不可单独查找；两行文字由 presentation-free-panel 守护.
      await history(driver);
      await selectDay(driver, day.today, day.today);
      const historyScroll = await driver.waitForComponent(ON.type('Scroll'), 5000);
      if (historyScroll === null || historyScroll === undefined) throw new Error('No history scroll');
      const line = await historyScroll.scrollSearch(ON.id('history-free-0'));
      expect(line !== null && line !== undefined).assertTrue();
      expect(await line.getText()).assertEqual(summary);
      await openPanel(driver, 'history-free-0');
      expect(await (await byId(driver, 'free-count-1')).getText()).assertEqual('1');
      expect(await (await byId(driver, 'free-count-3')).getText()).assertEqual('2');
      await (await byId(driver, 'free-chapter-1')).click();
      await (await byId(driver, 'free-chapter-3')).click();
      expect(await (await byId(driver, 'free-save')).getText()).assertEqual('删除这天的自由记录');
      await (await byId(driver, 'free-save')).click();
      await saveSheet(driver, 'record-delete-confirm');
      await scrolledTo(driver, 'history-free-add');
      await gone(driver, ON.id('history-free-0'));
      // 切走再重读，防止只删了界面上的行。
      await selectDay(driver, day.yesterday, day.today);
      await selectDay(driver, day.today, day.today);
      expect(await driver.findComponent(ON.id('history-free-0')) === null).assertTrue();
    });

    it('editingAnOldSequentialDayAsksToReaffirmAndCanSwitchToFree', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      const day = await dates(driver);
      const name = '历史顺序返回测试';
      await history(driver);
      await prepareSequence(driver, day, name);
      await previewOldEdit(driver, name);
      await (await byId(driver, 'impact-back')).click();
      expect(await (await byId(driver, 'sequence-count')).getText()).assertEqual('1');
      await (await byId(driver, 'sequence-save')).click();
      await byId(driver, 'impact-free');
      expect(await shows(driver, `第3品 ${name}丙品 → 第2品 ${name}乙品`)).assertTrue();
      await (await byId(driver, 'impact-free')).click();
      await byId(driver, 'free-save');
      expect(await shows(driver, monthDay(day.yesterday))).assertTrue();
      // 每部经的品名由经名派生，选错同样三品的经也会失败。
      // 网格只显示序号；选中后的明细才显示品名，逐项核对并最终只保留第一品。
      await (await byId(driver, 'free-chapter-1')).click();
      expect(await shows(driver, `第1品 ${name}甲品`)).assertTrue();
      await (await byId(driver, 'free-chapter-2')).click();
      expect(await shows(driver, `第2品 ${name}乙品`)).assertTrue();
      await (await byId(driver, 'free-chapter-2')).click();
      await (await byId(driver, 'free-chapter-3')).click();
      expect(await shows(driver, `第3品 ${name}丙品`)).assertTrue();
      await (await byId(driver, 'free-chapter-3')).click();
      expect(await driver.findComponent(ON.id('free-chapter-4')) === null).assertTrue();
      await saveSheet(driver, 'free-save');
      await selectDay(driver, day.yesterday, day.today);
      expect((await (await scrolledTo(driver, 'history-day-title')).getText()).startsWith(monthDay(day.yesterday))).assertTrue();
      const freeLine = await scrolledTo(driver, 'history-free-0');
      expect((await freeLine.getText()).startsWith(`${name} · `)).assertTrue();
      expect(await freeLine.getText()).assertEqual(`${name} · 1 品次 · 第1品 ×1`);
      await openTask(driver, name);
      expect(await (await byId(driver, 'sequence-count')).getText()).assertEqual('2');
      await (await byId(driver, 'record-close')).click();
      await gone(driver, ON.id('record-close'));
      // 清理自由记录，避免快捷项的最近使用顺序影响后续用例。
      await scrolledTo(driver, 'history-free-0');
      await openPanel(driver, 'history-free-0');
      await (await byId(driver, 'free-chapter-1')).click();
      await (await byId(driver, 'free-save')).click();
      await saveSheet(driver, 'record-delete-confirm');
      await scrolledTo(driver, 'history-free-add');
      await gone(driver, ON.id('history-free-0'));
      await selectDay(driver, day.today, day.today);
      await taskRow(driver, 'history-row-', name);
      // 顺序行的小字以部次说明开头，后接品目、下次位置与完成部数。
      const finished = await driver.waitForComponent(ON.text(`第3品 · 下次第1品 ${name}甲品 · 读完一部`, MatchPattern.CONTAINS), 5000);
      expect(finished !== null && finished !== undefined).assertTrue();
    });

    it('confirmingTheImpactRewritesLaterStarts', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      const day = await dates(driver);
      const name = '历史顺序确认测试';
      await history(driver);
      // 独立准备，上一条失败不会使本条变成没有后续记录的普通保存。
      await prepareSequence(driver, day, name);
      await previewOldEdit(driver, name);
      await saveSheet(driver, 'impact-confirm');
      await openTask(driver, name);
      expect(await (await byId(driver, 'sequence-count')).getText()).assertEqual('1');
      await (await byId(driver, 'record-close')).click();
      await gone(driver, ON.id('record-close'));
      await selectDay(driver, day.today, day.today);
      const row = await taskRow(driver, 'history-row-', name);
      const note = await driver.waitForComponent(
        ON.text(`第2品 · 下次第3品 ${name}丙品`, MatchPattern.CONTAINS), 5000);
      expect(note !== null && note !== undefined).assertTrue();
      await openTask(driver, name);
      expect(await (await byId(driver, 'sequence-count')).getText()).assertEqual('1');
      expect(await shows(driver, '第2品')).assertTrue();
      expect(await shows(driver, `${name}乙品 → ${name}乙品`)).assertTrue();
      await (await byId(driver, 'record-close')).click();
      await gone(driver, ON.id('record-close'));
    });
  });
}
