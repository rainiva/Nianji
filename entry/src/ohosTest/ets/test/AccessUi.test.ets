import { afterEach, beforeAll, describe, expect, it } from '@ohos/hypium';
import { common } from '@kit.AbilityKit';
import { KeyCode } from '@kit.InputKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { Component, Driver, MatchPattern, ON, On } from '@kit.TestKit';
import { monthDay } from '../../../main/ets/presentation/Format';
import { startDateText } from '../../../main/ets/presentation/TaskForm';
import { historyDates, HistoryDates } from './HistoryDates';
import {
  backToToday, byId, closeKeyboard, createUiScripture, formField, gone, initializeUiDatabase,
  openPanel, requireTestDatabase, saveTask, shows, tapText, type
} from './UiHelpers';

async function settle(driver: Driver): Promise<void> { await driver.delayMs(800); }

async function swipeContent(driver: Driver, towardsTop: boolean = false): Promise<void> {
  const size = await driver.getDisplaySize();
  // 无指定容器时只滑页面内容区，避开页头、标签和底部系统手势区。
  await driver.swipe(Math.round(size.x * 0.5), Math.round(size.y * (towardsTop ? 0.48 : 0.78)),
    Math.round(size.x * 0.5), Math.round(size.y * (towardsTop ? 0.78 : 0.48)), 600);
  await driver.delayMs(300);
}

/** 屏外项只做有限次滑动；每轮重取句柄，不调用可能一直搜索的 scrollSearch。 */
async function reachable(driver: Driver, selector: On, container: string = '',
  towardsTop: boolean = false, description: string = JSON.stringify(selector)): Promise<Component> {
  let lastBounds: string = 'not found';
  let lastId: string = description;
  for (let attempt: number = 0; attempt < 10; attempt++) {
    const found = await driver.waitForComponent(selector, 300);
    if (found !== null && found !== undefined) {
      const rect = await found.getBounds();
      lastBounds = JSON.stringify(rect);
      lastId = await found.getId();
      const size = await driver.getDisplaySize();
      const viewport = container !== '' ? await (await byId(driver, container)).getBounds() : null;
      const inside = viewport === null || (rect.top >= viewport.top && rect.bottom <= viewport.bottom &&
        rect.left >= viewport.left && rect.right <= viewport.right);
      if (rect.left >= 0 && rect.top >= 0 && rect.right <= size.x && rect.bottom <= size.y &&
        rect.right > rect.left && rect.bottom > rect.top && inside) return found;
    }
    if (attempt < 9) {
      if (container !== '') {
        const viewport = await (await byId(driver, container)).getBounds();
        const rect = found !== null && found !== undefined ? await found.getBounds() : null;
        const up = rect !== null ? rect.top < viewport.top : towardsTop;
        const x = Math.round((viewport.left + viewport.right) / 2);
        const top = Math.round(viewport.top + (viewport.bottom - viewport.top) * 0.2);
        const bottom = Math.round(viewport.top + (viewport.bottom - viewport.top) * 0.8);
        await driver.swipe(x, up ? top : bottom, x, up ? bottom : top, 600);
        await driver.delayMs(300);
      } else await swipeContent(driver, towardsTop);
    }
  }
  hilog.error(0x0000, 'ACCESSUI', 'unreachable selector=%{public}s id=%{public}s bounds=%{public}s container=%{public}s',
    description, lastId, lastBounds, container);
  try {
    const saved = await driver.screenCap('/data/storage/el2/base/cache/size-unreachable.png');
    hilog.info(0x0000, 'ACCESSUI', 'size-unreachable.png saved=%{public}s', `${saved}`);
  } catch (error) {
    // 截图失败不能覆盖原始的可达性失败。
    hilog.error(0x0000, 'ACCESSUI', 'unreachable screenshot failed: %{public}s', `${error}`);
  }
  throw new Error(`Control did not become fully reachable after bounded scrolling: ${description} (id=${lastId})`);
}

async function assertOnScreen(driver: Driver, id: string, container: string = ''): Promise<void> {
  const component = await reachable(driver, ON.id(id), container, false, id);
  const rect = await component.getBounds();
  const size = await driver.getDisplaySize();
  expect(rect.left >= 0 && rect.top >= 0 && rect.right <= size.x && rect.bottom <= size.y &&
    rect.right > rect.left && rect.bottom > rect.top).assertTrue();
}

async function capture(driver: Driver, state: string): Promise<void> {
  // SDK UiTest.d.ts: screenCap(savePath: string): Promise<boolean>，只能写当前应用沙箱。
  const path = `/data/storage/el2/base/cache/size-${state}.png`;
  expect(await driver.screenCap(path)).assertTrue();
  hilog.info(0x0000, 'ACCESSUI', '%{public}s: %{public}s', state, path);
}

async function newTask(driver: Driver): Promise<void> {
  await backToToday(driver);
  await settle(driver);
  await (await byId(driver, 'today-add')).click();
  await (await byId(driver, 'today-add-task')).click();
  await byId(driver, 'task-form');
  await settle(driver);
}

function taskSelector(prefix: string, name: string): On {
  return ON.id(prefix, MatchPattern.STARTS_WITH).text(name, MatchPattern.CONTAINS);
}

async function openTask(driver: Driver, prefix: string, name: string): Promise<void> {
  const id = await (await reachable(driver, taskSelector(prefix, name))).getId();
  await openPanel(driver, id);
}

async function closeSheet(driver: Driver): Promise<void> {
  // 页头可能已经滚出屏幕；返回键关闭面板，并等待退场，不能沿用旧句柄。
  await driver.triggerKey(KeyCode.KEYCODE_BACK);
  await gone(driver, ON.id('record-close'));
  await settle(driver);
}

async function saveSheet(driver: Driver, id: string): Promise<void> {
  const save = await reachable(driver, ON.id(id));
  expect(await save.isEnabled()).assertTrue();
  await save.click();
  await gone(driver, ON.id('record-close'));
  await settle(driver);
}

async function history(driver: Driver): Promise<void> {
  await backToToday(driver);
  await tapText(driver, '历史');
  await byId(driver, 'history-month');
  await settle(driver);
}

async function selectDay(driver: Driver, date: string, today: string): Promise<void> {
  const id = `history-day-${date}`;
  if (await driver.findComponent(ON.id(id)) === null) {
    await (await byId(driver, date === today ? 'history-next-week' : 'history-prev-week')).click();
    await settle(driver);
  }
  await (await byId(driver, id)).click();
  await settle(driver);
  // 日期切换保留纵向位置；日期标题在列表顶部，要往回找，不能继续往底部滑。
  const title = await reachable(driver, ON.id('history-day-title'), '', true);
  expect((await title.getText()).startsWith(monthDay(date))).assertTrue();
  await gone(driver, ON.text('正在读取…'));
}

async function pickYesterday(driver: Driver, day: HistoryDates): Promise<void> {
  await (await formField(driver, 'task-more')).click();
  await (await byId(driver, 'task-form')).scrollToBottom();
  expect(await shows(driver, startDateText(day.today, day.today))).assertTrue();
  await (await formField(driver, 'task-start')).click();
  const picker = await driver.waitForComponent(ON.type('DatePicker'), 5000);
  if (picker === null || picker === undefined) throw new Error('No DatePicker');
  const current = day.today.split('-').map((part: string): number => Number(part));
  const previous = day.yesterday.split('-').map((part: string): number => Number(part));
  // 沿用 HistoryUi 的设备实测：相邻年月日文字可点击，月初与年初先换年月。
  if (previous[0] !== current[0]) { await tapText(driver, `${previous[0]}年`); await driver.delayMs(600); }
  if (previous[1] !== current[1]) { await tapText(driver, `${previous[1]}月`); await driver.delayMs(600); }
  await tapText(driver, `${previous[2]}日`);
  await driver.delayMs(600);
  await tapText(driver, '确定');
  await gone(driver, ON.type('DatePicker'));
  expect(await shows(driver, monthDay(day.yesterday))).assertTrue();
}

async function prepareCount(driver: Driver, name: string): Promise<void> {
  await newTask(driver);
  await type(await formField(driver, 'task-name'), name);
  await closeKeyboard(driver, 'task-save');
  await (await formField(driver, 'task-unit-0')).click();
  await type(await formField(driver, 'task-target'), '450');
  await closeKeyboard(driver, 'task-save');
  await (await formField(driver, 'task-more')).click();
  await (await formField(driver, 'subtask-add')).click();
  await (await formField(driver, 'subtask-add')).click();
  await type(await formField(driver, 'subtask-name-0'), '早课');
  await type(await formField(driver, 'subtask-target-0'), '150');
  await type(await formField(driver, 'subtask-name-1'), '晚课');
  await type(await formField(driver, 'subtask-target-1'), '300');
  await closeKeyboard(driver, 'task-save');
  await saveTask(driver);
  await settle(driver);
}

async function prepareSequence(driver: Driver, day: HistoryDates, name: string): Promise<void> {
  await newTask(driver);
  await (await byId(driver, 'task-kind-sequence')).click();
  await (await formField(driver, 'task-scripture')).click();
  await settle(driver);
  await createUiScripture(driver, name, name);
  await settle(driver);
  await type(await formField(driver, 'task-target'), '2');
  await closeKeyboard(driver, 'task-save');
  await pickYesterday(driver, day);
  await saveTask(driver);
  await history(driver);
  await selectDay(driver, day.yesterday, day.today);
  await openTask(driver, 'history-row-', name);
  await saveSheet(driver, 'sequence-save');
  await selectDay(driver, day.today, day.today);
  await openTask(driver, 'history-row-', name);
  await type(await byId(driver, 'sequence-input'), '1');
  await closeKeyboard(driver, 'sequence-save');
  await saveSheet(driver, 'sequence-save');
}

async function prepareFree(driver: Driver, name: string): Promise<void> {
  await backToToday(driver);
  await settle(driver);
  await (await byId(driver, 'today-add')).click();
  await (await byId(driver, 'today-add-free')).click();
  await settle(driver);
  // 快捷项可能在横条屏外；按本例独有经名定位，不依赖共享测试库的创建顺序。
  const selector = ON.id('free-scripture-', MatchPattern.STARTS_WITH).text(name);
  let selected: boolean = false;
  for (let attempt: number = 0; attempt < 16; attempt++) {
    const choice = await driver.findComponent(selector);
    if (choice !== null && choice !== undefined) { await choice.click(); selected = true; break; }
    const choices = await driver.findComponents(ON.id('free-scripture-', MatchPattern.STARTS_WITH));
    if (choices.length === 0) throw new Error('No visible scripture choices');
    const bounds = await choices[0].getBounds();
    const size = await driver.getDisplaySize();
    const y = Math.round((bounds.top + bounds.bottom) / 2);
    await driver.swipe(Math.round(size.x * 0.85), y, Math.round(size.x * 0.15), y, 600);
    await driver.delayMs(300);
  }
  expect(selected).assertTrue();
  await (await reachable(driver, ON.id('free-chapter-1'))).click();
  await (await reachable(driver, ON.id('free-chapter-3'))).click();
  await (await reachable(driver, ON.id('free-plus-3'))).click();
  await saveSheet(driver, 'free-save');
}

async function openSettings(driver: Driver): Promise<void> {
  await backToToday(driver);
  await settle(driver);
  await (await byId(driver, 'today-settings')).click();
  await byId(driver, 'settings-list');
  await settle(driver);
}

async function gripToggle(driver: Driver): Promise<Component> {
  await reachable(driver, ON.id('settings-grip'), 'settings-list');
  // settings-grip 在说明行上，开关是它的 Toggle 子节点；行本身没有 checked 状态。
  return reachable(driver, ON.type('Toggle').within(ON.id('settings-grip')), 'settings-list');
}

async function gripState(driver: Driver, on: boolean): Promise<void> {
  for (let attempt: number = 0; attempt < 20; attempt++) {
    const toggle = await gripToggle(driver);
    if (await toggle.isEnabled() && await toggle.isChecked() === on) return;
    await driver.delayMs(150);
  }
  throw new Error(`Grip switch did not settle to ${on}`);
}

export default function accessUiTests(context: common.UIAbilityContext): void {
  describe('AccessUi', (): void => {
    let restoreGrip: boolean = false;
    let caseFailed: boolean = false;
    beforeAll(async (): Promise<void> => { await initializeUiDatabase(context); });
    afterEach(async (): Promise<void> => {
      const driver = Driver.create();
      const failures: string[] = [];
      // 每步独立尝试；清理失败要报告，但不能覆盖用例自己的断言失败。
      try {
        context.getApplicationContext().setFontSizeScale(1);
        await driver.delayMs(1000);
      } catch (error) { failures.push(`font: ${error}`); }
      try {
        if (restoreGrip) {
          requireTestDatabase();
          await openSettings(driver);
          if (await (await gripToggle(driver)).isChecked()) await (await gripToggle(driver)).click();
          await gripState(driver, false);
          restoreGrip = false;
        }
      } catch (error) { failures.push(`grip: ${error}`); }
      try { await backToToday(driver); } catch (error) { failures.push(`today: ${error}`); }
      if (failures.length > 0) {
        const message = failures.join(' | ');
        hilog.error(0x0000, 'ACCESSUI', 'restore failed: %{public}s', message);
        if (!caseFailed) throw new Error(message);
      }
    });

    it('largeTextKeepsActionsReachable', 0, async (): Promise<void> => {
      requireTestDatabase();
      caseFailed = false;
      const driver = Driver.create();
      try {
        context.getApplicationContext().setFontSizeScale(1);
        await driver.delayMs(1000);
        await history(driver);
        const day = historyDates(await (await byId(driver, 'history-month-title')).getText(),
          await (await reachable(driver, ON.id('history-day-title'))).getText());
        const suffix = Date.now() % 100000;
        const count = `字号数量${suffix}`;
        const sequence = `字号顺序${suffix}`;
        await prepareCount(driver, count);
        await prepareSequence(driver, day, sequence);
        await prepareFree(driver, sequence);
        await backToToday(driver);
        await reachable(driver, taskSelector('today-row-', count));

        // 页面已经显示才切换，验证环境通知引发的动态重排；之后不沿用任何旧句柄。
        context.getApplicationContext().setFontSizeScale(2);
        await driver.delayMs(1000);
        await reachable(driver, taskSelector('today-row-', count));
        await capture(driver, 'today');
        await openTask(driver, 'today-row-', count);
        await assertOnScreen(driver, 'record-subtask-0', 'record-scroll');
        await assertOnScreen(driver, 'record-subtask-1', 'record-scroll');
        await assertOnScreen(driver, 'record-all-target', 'record-scroll');
        await assertOnScreen(driver, 'record-save', 'record-scroll');
        await capture(driver, 'subtasks');
        await closeSheet(driver);
        await openTask(driver, 'today-row-', count);
        await (await reachable(driver, ON.id('record-mode-direct'), 'record-scroll', false, 'record-mode-direct')).click();
        await assertOnScreen(driver, 'record-input', 'record-scroll');
        await assertOnScreen(driver, 'record-target', 'record-scroll');
        await assertOnScreen(driver, 'record-save', 'record-scroll');
        await capture(driver, 'count');
        await closeSheet(driver);

        await history(driver);
        await selectDay(driver, day.yesterday, day.today);
        await openTask(driver, 'history-row-', sequence);
        await (await reachable(driver, ON.id('sequence-minus'), 'sequence-scroll', false, 'sequence-minus')).click();
        await (await reachable(driver, ON.id('sequence-save'), 'sequence-scroll', false, 'sequence-save')).click();
        await assertOnScreen(driver, 'impact-confirm', 'sequence-scroll');
        await assertOnScreen(driver, 'impact-back', 'sequence-scroll');
        await capture(driver, 'impact');
        await closeSheet(driver);
        await selectDay(driver, day.today, day.today);
        await backToToday(driver);
        await settle(driver);
        await openTask(driver, 'today-row-', sequence);
        // 先保留结果区原貌，再滚到保存按钮；文字是否完整仍需截图核对。
        await capture(driver, 'sequence');
        await assertOnScreen(driver, 'sequence-save', 'sequence-scroll');
        await capture(driver, 'sequence-actions');
        await closeSheet(driver);

        const free = ON.id('today-free-', MatchPattern.STARTS_WITH).text(sequence, MatchPattern.CONTAINS);
        await openPanel(driver, await (await reachable(driver, free)).getId());
        await assertOnScreen(driver, 'free-save', 'free-scroll');
        await capture(driver, 'free');
        await closeSheet(driver);
        // 自由记录在台账底部，数量日课在它之前；回滚而不是从底部继续向下搜索。
        const row = await reachable(driver, taskSelector('today-row-', count), 'today-list', true);
        const index = (await row.getId()).slice('today-row-'.length);
        const rect = await row.getBounds();
        const y = Math.round((rect.top + rect.bottom) / 2);
        await driver.swipe(Math.round(rect.left + (rect.right - rect.left) * 0.8), y,
          Math.round(rect.left + (rect.right - rect.left) * 0.2), y, 600);
        await (await reachable(driver, ON.id(`today-swipe-edit-${index}`), 'today-list')).click();
        await byId(driver, 'task-form');
        await settle(driver);
        await assertOnScreen(driver, 'task-save');
        // 归档在表单末尾，须滚动到表单视口内；保存仍在固定页脚。
        await assertOnScreen(driver, 'task-edit-archive', 'task-form');
        await capture(driver, 'task');
        await openSettings(driver);
        await assertOnScreen(driver, 'settings-dark', 'settings-list');
        await capture(driver, 'settings');
        await assertOnScreen(driver, 'settings-grip', 'settings-list');
        await capture(driver, 'settings-grip');
      } catch (error) { caseFailed = true; throw error as Error; }
    });

    it('gripSwitchShowsWhenSupported', 0, async (): Promise<void> => {
      requireTestDatabase();
      caseFailed = false;
      const driver = Driver.create();
      try {
        await openSettings(driver);
        const toggle = await gripToggle(driver);
        expect(await toggle.isChecked()).assertFalse();
        // 点击前登记清理责任，保存或后续断言失败也必须经设置 UI 关回去。
        restoreGrip = true;
        await toggle.click();
        await gripState(driver, true);
        await openSettings(driver);
        await gripState(driver, true);
        expect(await (await gripToggle(driver)).isChecked()).assertTrue();
        await (await gripToggle(driver)).click();
        await gripState(driver, false);
        restoreGrip = false;
      } catch (error) { caseFailed = true; throw error as Error; }
    });
  });
}
