import { afterEach, beforeAll, describe, expect, it } from '@ohos/hypium';
import { common } from '@kit.AbilityKit';
import { Component, Driver, MatchPattern, ON } from '@kit.TestKit';
import { addDays } from '../../../main/ets/domain/LocalDate';
import { monthDay } from '../../../main/ets/presentation/Format';
import { weekRange } from '../../../main/ets/presentation/HistoryView';
import { refresh, seedScripture, seedSequenceDay, seedSequenceTask } from './Seed';
import { historyDates, HistoryDates } from './HistoryDates';
import {
  backToToday, byId, closeKeyboard, gone, historyDayTitle, initializeUiDatabase,
  openPanel, requireTestDatabase, settled, shows, tapText, type
} from './UiHelpers';

let practiceToday: string = '';

async function readPracticeDates(driver: Driver, expected: string = ''): Promise<HistoryDates> {
  await scrolledTo(driver, 'history-day-title');
  return historyDates(await (await byId(driver, 'history-month-title')).getText(), await historyDayTitle(driver), expected);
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
  // 换周后日期条整条重建，刚取到的格子句柄可能失效：失效即重找再点。
  for (let attempt: number = 0; ; attempt++) {
    try {
      await (await byId(driver, id)).click();
      break;
    } catch (error) {
      if (attempt >= 4) throw error as Error;
    }
  }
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

async function saveSheet(driver: Driver, id: string): Promise<void> {
  const save = await byId(driver, id);
  expect(await save.isEnabled()).assertTrue();
  await save.click();
  await gone(driver, ON.id('record-close'));
}

async function prepareSequence(driver: Driver, day: HistoryDates, name: string): Promise<void> {
  await backToToday(driver);
  const scriptureId: string = await seedScripture(name, name);
  const taskId: string = await seedSequenceTask(name, scriptureId, 2, day.yesterday);
  await seedSequenceDay(taskId, day.yesterday, 2);
  await seedSequenceDay(taskId, day.today, 1);
  await refresh(driver, ON.id('today-row-', MatchPattern.STARTS_WITH).text(name, MatchPattern.CONTAINS));
  await history(driver);
  await selectDay(driver, day.yesterday, day.today);
  await taskRow(driver, 'history-row-', name);
}

async function previewOldEdit(driver: Driver, name: string): Promise<void> {
  await openTask(driver, name);
  expect(await (await byId(driver, 'sequence-count')).getText()).assertEqual('2');
  await type(await byId(driver, 'sequence-count'), '1');
  await closeKeyboard(driver, 'sequence-save');
  expect(await (await byId(driver, 'sequence-count')).getText()).assertEqual('1');
  await (await byId(driver, 'sequence-save')).click();
  await byId(driver, 'impact-back');
  expect(await shows(driver, '影响 1 天已有记录')).assertTrue();
  expect(await shows(driver, '第3品 → 第2品')).assertTrue();
  expect(await (await byId(driver, 'impact-confirm')).getText()).assertEqual('仍然保存');
}

async function newestFreeChoice(driver: Driver, name: string = ''): Promise<Component> {
  // 本套此前没有保留自由记录，快捷项仍按创建顺序排列。横条可能裁掉最后一项，先滑到右端。
  const first = await byId(driver, 'free-scripture-0');
  const bounds = await first.getBounds();
  const content = await (await byId(driver, 'free-save')).getBounds();
  const y = Math.round((bounds.top + bounds.bottom) / 2);
  const width = content.right - content.left;
  // 横滑留出左右安全内缩，避开全面屏侧滑返回手势热区。
  const fromX = Math.round(content.left + width * 0.8);
  const toX = Math.round(content.left + width * 0.2);
  for (let attempt = 0; attempt < 2; attempt++) {
    await driver.swipe(fromX, y, toX, y, 600);
  }
  if (name !== '') {
    const named = await driver.waitForComponent(ON.id('free-scripture-', MatchPattern.STARTS_WITH).text(name), 5000);
    if (named === null || named === undefined) throw new Error(`No scripture choice ${name}`);
    return named;
  }
  const choices = await driver.findComponents(ON.id('free-scripture-', MatchPattern.STARTS_WITH));
  if (choices === null || choices === undefined || choices.length === 0) throw new Error('No scripture choices');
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
      await seedScripture(name, name);
      await refresh(driver, ON.id('history-month'));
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
        // 长品名（>10 字）在已选列表采用上行“第1品”+ 下行品名两层排版。
        expect(await shows(driver, '第1品')).assertTrue();
        expect(await shows(driver, `${name}甲品`)).assertTrue();
        await saveSheet(driver, 'free-save');
        saved = true;
        const line = await scrolledTo(driver, 'history-free-0');
        expect(line !== null && line !== undefined).assertTrue();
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
        const openClose = await driver.findComponent(ON.id('record-close'));
        if (openClose !== null && openClose !== undefined) {
          await openClose.click();
          await gone(driver, ON.id('record-close'));
        }
        if (saved) {
          await scrolledTo(driver, 'history-free-0');
          await openPanel(driver, 'history-free-0');
          await (await byId(driver, 'record-delete-trigger')).click();
          await saveSheet(driver, 'record-delete-confirm');
          await scrolledTo(driver, 'history-free-add');
          await gone(driver, ON.id('history-free-0'));
        }
        // 即使圆点断言失败，也恢复周视图与当前周，供共享的 afterEach 重新核对今天。
        if (expanded && await driver.findComponent(ON.id('history-prev-month')) !== null) {
          await (await byId(driver, 'history-month')).click();
          await byId(driver, 'history-prev-week');
          await gone(driver, ON.text('正在读取…'));
          await settled(driver, ON.id('history-next-week'));
        }
        for (let step = 0; step < shifted; step++) {
          await (await byId(driver, 'history-next-week')).click();
          const targetWeek = weekRange(addDays(day.today, -7 * (shifted - step - 1))).from;
          await byId(driver, `history-day-${targetWeek}`);
          await gone(driver, ON.text('正在读取…'));
          await settled(driver, ON.id('history-next-week'));
        }
        await selectDayRaw(driver, day.today, day.today);
      }
    });

    it('monthStaysOpenAfterPickingADayAndFoldsOnSwipeUp', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      const day = await dates(driver);
      // 同月里的另一天：月初选次日，其余选前一天，避免换月。
      const other = day.today.slice(8) === '01' ? addDays(day.today, 1) : addDays(day.today, -1);
      let expanded = false;
      try {
        await (await byId(driver, 'history-month')).click();
        expanded = true;
        await byId(driver, 'history-prev-month');
        await gone(driver, ON.text('正在读取…'));
        await (await byId(driver, `history-day-${other}`)).click();
        const title = await driver.waitForComponent(ON.id('history-day-title').text(monthDay(other), MatchPattern.STARTS_WITH), 5000);
        if (title === null || title === undefined) throw new Error(`The page did not switch to ${other}`);
        await gone(driver, ON.text('正在读取…'));
        // 选了一天整月仍展开，可以接着点别的日子。
        await byId(driver, 'history-prev-month');
        expect(await driver.findComponent(ON.id('history-prev-week')) === null).assertTrue();
        // 在下方内容安全中部区域往上滑，避开顶部整月与底部透明导航/系统手势区，收回整月成周条。
        const area = await (await byId(driver, 'history-day-scroll')).getBounds();
        const x = Math.round((area.left + area.right) / 2);
        const height = area.bottom - area.top;
        await driver.swipe(x, Math.round(area.top + height * 0.72), x, Math.round(area.top + height * 0.45), 2000);
        await byId(driver, 'history-prev-week');
        expanded = false;
        expect(await driver.findComponent(ON.id('history-prev-month')) === null).assertTrue();
      } finally {
        if (expanded) {
          await (await byId(driver, 'history-month')).click();
          await byId(driver, 'history-prev-week');
        }
        await gone(driver, ON.text('正在读取…'));
        await selectDayRaw(driver, day.today, day.today);
      }
    });

    it('freeChaptersAreSavedFromTodayAndClearedFromHistory', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      const day = await dates(driver);
      await seedScripture();
      await refresh(driver, ON.id('history-month'));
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
      await openPanel(driver, 'history-free-0');
      expect(await (await byId(driver, 'free-count-1')).getText()).assertEqual('1');
      expect(await (await byId(driver, 'free-count-3')).getText()).assertEqual('2');
      await (await byId(driver, 'free-chapter-1')).click();
      await (await byId(driver, 'free-chapter-3')).click();
      expect(await (await byId(driver, 'free-save')).getText()).assertEqual('选择品目后保存');
      expect(await (await byId(driver, 'free-save')).isEnabled()).assertFalse();
      await (await byId(driver, 'record-delete-trigger')).click();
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
      expect(await shows(driver, '第3品 → 第2品')).assertTrue();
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
      expect(freeLine !== null && freeLine !== undefined).assertTrue();
      await openTask(driver, name);
      expect(await (await byId(driver, 'sequence-count')).getText()).assertEqual('2');
      await (await byId(driver, 'record-close')).click();
      await gone(driver, ON.id('record-close'));
      // 清理自由记录，避免快捷项的最近使用顺序影响后续用例。
      await scrolledTo(driver, 'history-free-0');
      await openPanel(driver, 'history-free-0');
      await (await byId(driver, 'record-delete-trigger')).click();
      await saveSheet(driver, 'record-delete-confirm');
      await scrolledTo(driver, 'history-free-add');
      await gone(driver, ON.id('history-free-0'));
      await selectDay(driver, day.today, day.today);
      await taskRow(driver, 'history-row-', name);
      // 顺序历史行左右分层：左为当日品目与深灰绿“读完一部”，右为紧凑部次坐标，不显示“下次”。
      expect(await driver.waitForComponent(ON.text('第3品', MatchPattern.CONTAINS), 5000) !== null).assertTrue();
      expect(await driver.waitForComponent(ON.text('读完一部', MatchPattern.CONTAINS), 5000) !== null).assertTrue();
      expect(await driver.waitForComponent(ON.text('第 2 部 0 / 3', MatchPattern.CONTAINS), 5000) !== null).assertTrue();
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
      expect(await driver.waitForComponent(ON.text('第2品', MatchPattern.CONTAINS), 5000) !== null).assertTrue();
      expect(await driver.waitForComponent(ON.text('第 1 部 2 / 3', MatchPattern.CONTAINS), 5000) !== null).assertTrue();
      await openTask(driver, name);
      expect(await (await byId(driver, 'sequence-count')).getText()).assertEqual('1');
      expect(await shows(driver, '第 2 品')).assertTrue();
      // 只读一品时品名只写一次，不写“乙品 至 乙品”。
      expect(await shows(driver, `${name}乙品`)).assertTrue();
      expect(await shows(driver, `${name}乙品 至 ${name}乙品`)).assertFalse();
      await (await byId(driver, 'record-close')).click();
      await gone(driver, ON.id('record-close'));
    });
  });
}
