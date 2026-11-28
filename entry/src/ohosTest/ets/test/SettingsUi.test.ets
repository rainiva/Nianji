import { afterEach, beforeAll, describe, expect, it } from '@ohos/hypium';
import { bundleManager, common } from '@kit.AbilityKit';
import { KeyCode } from '@kit.InputKit';
import { Component, Driver, MatchPattern, ON, On, Rect } from '@kit.TestKit';
import { answerFeedbackLocally } from '../../../main/ets/infrastructure/FeedbackSender';
import { refresh, seedFreeDay, seedScripture, seedSequenceTask, seedToday } from './Seed';
import { DEFAULT_DAY_START_HOUR } from '../../../main/ets/domain/LocalDate';
import { dayStartExplanation, dayStartLabel } from '../../../main/ets/presentation/SettingsView';
import { BUILTIN_SCRIPTURES } from '../../../main/ets/domain/BuiltinScriptures';
import { builtinFilledHint, builtinSize } from '../../../main/ets/presentation/ScriptureForm';
import {
  backToToday, byId, closeKeyboard, createUiScripture, FAST_SCROLL, formField, gone, goneFromForm, initializeUiDatabase,
  holdToDelete, requireTestDatabase, settled, shows, tapText, type
} from './UiHelpers';

async function bySelector(driver: Driver, selector: On): Promise<Component> {
  const found = await driver.waitForComponent(selector, 5000);
  if (found === null || found === undefined) throw new Error('No matching visible component');
  return found;
}

// 用页面 ID 排除导航页下方的标签页 Scroll；仅搜索确定存在的入口，避免无界滚动。
// 行已完整落在列表视口内时直接返回，省去滚动搜索。
async function settingsField(driver: Driver, id: string): Promise<Component> {
  const list: Component = await byId(driver, 'settings-list');
  const fullyVisible = async (currentList: Component): Promise<Component | null> => {
    const bounds: Rect = await currentList.getBounds();
    const visible: Component | null = await driver.findComponent(ON.id(id));
    if (visible !== null && visible !== undefined) {
      const rect: Rect = await visible.getBounds();
      if (rect.top >= bounds.top && rect.bottom <= bounds.bottom && rect.bottom > rect.top) return visible;
    }
    return null;
  };
  try {
    let visible: Component | null = await fullyVisible(list);
    if (visible !== null) return visible;
    // 底部半露的入口先快速滚到完整可见，再重取句柄；仍不可见才滚动搜索。
    await list.scrollToBottom(FAST_SCROLL);
    visible = await fullyVisible(await byId(driver, 'settings-list'));
    if (visible !== null) return visible;
  } catch {
    // 页面重建可能使边界读取的句柄失效，交给下方滚动搜索重新定位。
  }
  const found = await (await byId(driver, 'settings-list')).scrollSearch(ON.id(id));
  if (found === null || found === undefined) throw new Error(`No settings field ${id}`);
  return found;
}

// 输入框聚焦时，第一下返回键只收起键盘；等不到目标再按一次，仍走页面的系统返回处理。
async function backUntilShown(driver: Driver, id: string): Promise<void> {
  await driver.triggerKey(KeyCode.KEYCODE_BACK);
  const shown = await driver.waitForComponent(ON.id(id), 1500);
  if (shown === null || shown === undefined) await driver.triggerKey(KeyCode.KEYCODE_BACK);
}

async function openSettings(driver: Driver): Promise<void> {
  await backToToday(driver);
  await (await byId(driver, 'today-settings')).click();
  await byId(driver, 'settings-follow-system');
  // 推入转场中今日页仍可查到：此时紧接着“返回今日”会以为已在今日页而不返回，设置页随后盖上留在栈顶。
  await gone(driver, ON.id('today-add'), 'openSettings:today-add');
}

async function appearanceState(driver: Driver, dark: boolean, followSystem: boolean, darkVisible: boolean): Promise<void> {
  // 每次重取：外观切换会重建原生 Toggle，旧句柄不能跨重读或切色使用。
  // 方案 B：跟随系统开启时收起深色模式行（不在视图树中）；关掉跟随系统后展开并可点。
  for (let attempt = 0; attempt < 20; attempt++) {
    const followNode = await byId(driver, 'settings-follow-system');
    const actualFollow = await followNode.isChecked();
    const enabled = await followNode.isEnabled();
    const darkNode = await driver.findComponent(ON.id('settings-dark'));
    if (!darkVisible) {
      if (actualFollow === followSystem && enabled && (darkNode === null || darkNode === undefined)) return;
    } else if (darkNode !== null && darkNode !== undefined) {
      const actualDark = await darkNode.isChecked();
      const actualDarkEnabled = await darkNode.isEnabled();
      if (actualDark === dark && actualFollow === followSystem && actualDarkEnabled && enabled) return;
    }
    await driver.delayMs(150);
  }
  expect(await (await byId(driver, 'settings-follow-system')).isChecked()).assertEqual(followSystem);
  expect(await (await byId(driver, 'settings-follow-system')).isEnabled()).assertTrue();
  if (!darkVisible) {
    const darkNode = await driver.findComponent(ON.id('settings-dark'));
    expect(darkNode === null || darkNode === undefined).assertTrue();
  } else {
    expect(await (await byId(driver, 'settings-dark')).isChecked()).assertEqual(dark);
    expect(await (await byId(driver, 'settings-dark')).isEnabled()).assertTrue();
  }
}

async function returnToSettings(driver: Driver, from: string): Promise<void> {
  await driver.triggerKey(KeyCode.KEYCODE_BACK);
  await gone(driver, ON.id(from));
  // 设置页保留滚动位置，外观开关可能不在屏幕里；重取当前所需的日界行。
  await settingsField(driver, 'settings-day-start');
}

async function selectDayStart(driver: Driver, hour: number): Promise<void> {
  const scroll = await byId(driver, 'day-start-list');
  const found = await scroll.scrollSearch(ON.id(`day-start-${hour}`));
  if (found === null || found === undefined) throw new Error(`No day-start field ${hour}`);
  await found.click();
  // 说明在服务保存成功后更新；不能只等原生点击或动画结束就离开页面。
  await scroll.scrollToTop(FAST_SCROLL);
  expect(await shows(driver, dayStartExplanation(hour))).assertTrue();
}

async function openScriptures(driver: Driver): Promise<void> {
  await openSettings(driver);
  await (await settingsField(driver, 'settings-scriptures')).click();
  await byId(driver, 'scripture-list');
}

async function scriptureListBottom(driver: Driver): Promise<void> {
  await (await byId(driver, 'scripture-list')).scrollToBottom(FAST_SCROLL);
  await settled(driver, ON.id('scripture-new'));
}

// 字号切换会重新排版；限定搜索次数，并在每次滑动后重取容器和控件。
async function fontField(driver: Driver, id: string, container: string = 'font-list'): Promise<Component> {
  // FontPage 仅在读取或保存完成后启用返回按钮；下一次操作不能抢在提交前发生。
  if (container === 'font-list') await bySelector(driver, ON.id('font-back').enabled(true));
  for (let attempt = 0; attempt < 10; attempt++) {
    const viewport = await (await byId(driver, container)).getBounds();
    const found = await driver.findComponent(ON.id(id));
    if (found !== null && found !== undefined) {
      const rect = await found.getBounds();
      if (rect.top >= viewport.top && rect.bottom <= viewport.bottom &&
        rect.right > rect.left && rect.bottom > rect.top && await found.isEnabled()) return found;
    }
    if (attempt < 9) {
      const rect = found !== null && found !== undefined ? await found.getBounds() : null;
      const upwards = rect !== null && rect.top < viewport.top;
      const x = Math.round((viewport.left + viewport.right) / 2);
      const top = Math.round(viewport.top + (viewport.bottom - viewport.top) * 0.2);
      const bottom = Math.round(viewport.top + (viewport.bottom - viewport.top) * 0.8);
      await driver.swipe(x, upwards ? top : bottom, x, upwards ? bottom : top, 600);
    }
  }
  throw new Error(`Font control was not reachable after bounded scrolling: ${id}`);
}

async function fontControl(driver: Driver, id: string): Promise<Component> {
  // FontPage 仅在读取或保存完成后启用返回按钮；底部操控台固定在屏内，无需滚动搜索。
  await bySelector(driver, ON.id('font-back').enabled(true));
  return await bySelector(driver, ON.id(id));
}

async function fontSummaryIs(driver: Driver, summary: string): Promise<void> {
  await fontField(driver, 'settings-font', 'settings-list');
  await bySelector(driver, ON.type('Text').text(summary).within(ON.id('settings-font')));
}

async function restoreFontDefaults(driver: Driver): Promise<void> {
  await (await fontField(driver, 'settings-font', 'settings-list')).click();
  await (await fontControl(driver, 'font-style-STANDARD-capsule')).click();
  await (await fontControl(driver, 'font-scale-system-capsule')).click();
  await (await bySelector(driver, ON.id('font-back').enabled(true))).click();
  await gone(driver, ON.id('font-list'));
  await fontSummaryIs(driver, '默认 · 跟随系统');
}

export default function settingsUiTests(context: common.UIAbilityContext): void {
  describe('SettingsUi', (): void => {
    let restoreAppearance: boolean = false;
    let restoreDayStart: boolean = false;
    let restoreFont: boolean = false;

    beforeAll(async (): Promise<void> => { await initializeUiDatabase(context); });
    afterEach(async (): Promise<void> => {
      const driver = Driver.create();
      await backToToday(driver);
      // 清理独立于用例断言执行；只捕获还原失败，保留用例原本的失败结果。
      try {
        if (restoreAppearance || restoreDayStart || restoreFont) {
          requireTestDatabase();
          await openSettings(driver);
          if (restoreFont) await restoreFontDefaults(driver);
          if (restoreAppearance) {
            if (!await (await byId(driver, 'settings-follow-system')).isChecked()) {
              await (await byId(driver, 'settings-follow-system')).click();
            }
            await appearanceState(driver, false, true, false);
          }
          if (restoreDayStart) {
            await (await settingsField(driver, 'settings-day-start')).click();
            await selectDayStart(driver, DEFAULT_DAY_START_HOUR);
            await returnToSettings(driver, `day-start-${DEFAULT_DAY_START_HOUR}`);
            await bySelector(driver, ON.type('Text').text(dayStartLabel(DEFAULT_DAY_START_HOUR))
              .within(ON.id('settings-day-start')));
          }
        }
      } catch (error) {
        console.error(`SettingsUi could not restore defaults: ${error}`);
      }
      restoreAppearance = false;
      restoreDayStart = false;
      restoreFont = false;
      await backToToday(driver);
    });

    it('settingsIsOnlyReachedFromTodayTab', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      await backToToday(driver);
      await tapText(driver, '今日');
      await (await byId(driver, 'today-settings')).click();
      await byId(driver, 'settings-follow-system');
      await driver.triggerKey(KeyCode.KEYCODE_BACK);
      await gone(driver, ON.id('settings-follow-system'));
      await byId(driver, 'today-settings');
      await tapText(driver, '历史');
      await gone(driver, ON.id('history-settings'));
      await tapText(driver, '统计');
      await gone(driver, ON.id('stats-settings'));
      await tapText(driver, '今日');
    });

    it('darkModeIsLockedWhileFollowingSystem', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      await openSettings(driver);
      restoreAppearance = true;
      if (!await (await byId(driver, 'settings-follow-system')).isChecked()) {
        await (await byId(driver, 'settings-follow-system')).click();
      }
      await appearanceState(driver, false, true, false);   // 默认跟随系统，深色模式行收起
      await (await byId(driver, 'settings-follow-system')).click();
      await appearanceState(driver, false, false, true);   // 关掉跟随后为浅色，深色行展开可选
      await (await byId(driver, 'settings-dark')).click();
      await appearanceState(driver, true, false, true);
      await openSettings(driver);
      await appearanceState(driver, true, false, true);    // 重进后保留
      await (await byId(driver, 'settings-follow-system')).click();
      await appearanceState(driver, false, true, false);   // 打开跟随，深色行再次收起
    });

    it('dayStartIsSavedFromItsPage', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      await openSettings(driver);
      await (await settingsField(driver, 'settings-day-start')).click();
      restoreDayStart = true;
      await selectDayStart(driver, 5);
      await returnToSettings(driver, 'day-start-5');
      await settingsField(driver, 'settings-day-start');
      await bySelector(driver, ON.type('Text').text('凌晨 5 点').within(ON.id('settings-day-start')));
      await (await settingsField(driver, 'settings-day-start')).click();
      await selectDayStart(driver, DEFAULT_DAY_START_HOUR);
      await returnToSettings(driver, `day-start-${DEFAULT_DAY_START_HOUR}`);
      await settingsField(driver, 'settings-day-start');
      await bySelector(driver, ON.type('Text').text(dayStartLabel(DEFAULT_DAY_START_HOUR))
        .within(ON.id('settings-day-start')));
    });

    it('fontStyleAndSliderSizeAreSavedFromTheirPage', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      await openSettings(driver);
      const initialIcon = await bySelector(driver, ON.type('Shape').within(ON.id('settings-tasks')));
      const initialIconRect = await initialIcon.getBounds();
      const initialIconWidth = initialIconRect.right - initialIconRect.left;
      restoreFont = true;
      await (await fontField(driver, 'settings-font', 'settings-list')).click();
      await (await fontControl(driver, 'font-style-SANS-capsule')).click();
      // 先点最大再切大，覆盖动态放大与切换流程。
      await (await fontControl(driver, 'font-scale-MAXIMUM-capsule')).click();
      await (await fontControl(driver, 'font-scale-LARGE-capsule')).click();
      await (await bySelector(driver, ON.id('font-back').enabled(true))).click();
      await gone(driver, ON.id('font-list'));
      await fontSummaryIs(driver, '黑体 · 大');
      await openSettings(driver);
      await fontSummaryIs(driver, '黑体 · 大');
      await restoreFontDefaults(driver);
      // 切回系统档返回设置页后，箭头图标必须跟着缩回初始尺寸，不得被迟到回调锁在放大态。
      const restoredIcon = await bySelector(driver, ON.type('Shape').within(ON.id('settings-tasks')));
      const restoredIconRect = await restoredIcon.getBounds();
      const restoredIconWidth = restoredIconRect.right - restoredIconRect.left;
      expect(Math.abs(restoredIconWidth - initialIconWidth) <= 2).assertTrue();
      // 切回系统档后在本次会话内展示重启生效说明。
      await (await fontField(driver, 'settings-font', 'settings-list')).click();
      await fontControl(driver, 'font-follow-restart-note');
      await (await bySelector(driver, ON.id('font-back').enabled(true))).click();
      await gone(driver, ON.id('font-list'));
      restoreFont = false;
    });

    it('scripturesWithoutTaskUseCanBeDeleted', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      const suffix = Date.now() % 100000;
      const removable = `设置删除经${suffix}`;
      const referenced = `设置引用经${suffix}`;
      await openScriptures(driver);
      await createUiScripture(driver, removable);
      await gone(driver, ON.id('scripture-form'), 'create-removable');
      await byId(driver, 'scripture-list');
      await scriptureListBottom(driver);
      await tapText(driver, removable);
      await (await formField(driver, 'scripture-delete', 'scripture-form')).click();
      await byId(driver, 'scripture-delete-confirm');
      expect(await (await byId(driver, 'scripture-delete-confirm')).getText()).assertEqual('确认删除');
      await (await byId(driver, 'scripture-delete-confirm')).click();
      await gone(driver, ON.id('scripture-form'), 'delete-removable');
      await byId(driver, 'scripture-list');
      await scriptureListBottom(driver);
      const deleted = await driver.findComponent(ON.type('Text').text(removable));
      expect(deleted === null || deleted === undefined).assertTrue();

      await backToToday(driver);
      const scriptureId: string = await seedScripture(referenced);
      await seedSequenceTask(referenced, scriptureId);
      await refresh(driver, ON.id('today-row-', MatchPattern.STARTS_WITH).text(referenced, MatchPattern.CONTAINS));
      await openScriptures(driver);
      await scriptureListBottom(driver);
      await tapText(driver, referenced);
      await byId(driver, 'scripture-form');
      // 保存按钮启用才表示经典与引用状态已加载，避免把加载中的隐藏删除按钮当作通过。
      await bySelector(driver, ON.id('scripture-save').enabled(true));
      await (await byId(driver, 'scripture-form')).scrollToBottom(FAST_SCROLL);
      await settled(driver, ON.id('scripture-save'));
      const remove = await driver.findComponent(ON.id('scripture-delete'));
      expect(remove === null || remove === undefined).assertTrue();
      expect(await (await byId(driver, 'scripture-delete-blocked')).getText())
        .assertEqual(`被「${referenced}」引用，归档并删除那项日课后才能删除这部经典`);

      // 只剩自由选品引用：有历史记录须在轻确认面板按住删除。
      const freeOnly = `设置自由选品经${suffix}`;
      await backToToday(driver);
      const freeId: string = await seedScripture(freeOnly);
      await seedFreeDay(freeId, await seedToday(), [{ ordinal: 1, repeatCount: 1 }]);
      await openScriptures(driver);
      await scriptureListBottom(driver);
      await tapText(driver, freeOnly);
      await bySelector(driver, ON.id('scripture-save').enabled(true));
      await (await formField(driver, 'scripture-delete', 'scripture-form')).click();
      expect(await shows(driver, '1 天的自由选品记录将一并删除，无法恢复')).assertTrue();
      expect(await shows(driver, '按住删除')).assertTrue();
      await holdToDelete(driver, 'scripture-delete-confirm');
      await gone(driver, ON.id('scripture-form'), 'delete-freeOnly');
      await byId(driver, 'scripture-list');
      await scriptureListBottom(driver);
      const removed = await driver.findComponent(ON.type('Text').text(freeOnly));
      expect(removed === null || removed === undefined).assertTrue();
    });

    it('scriptureDeleteConfirmFoldsWhenEditingStarts', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      const name = `设置确认收回经${Date.now() % 100000}`;
      await openScriptures(driver);
      await createUiScripture(driver, name);
      await gone(driver, ON.id('scripture-form'));
      await byId(driver, 'scripture-list');
      await scriptureListBottom(driver);
      await tapText(driver, name);
      await (await formField(driver, 'scripture-delete', 'scripture-form')).click();
      await byId(driver, 'scripture-delete-confirm');
      // 轻确认面板点取消即可收起，编辑页内容完好。
      await (await byId(driver, 'scripture-delete-cancel')).click();
      await gone(driver, ON.id('scripture-delete-confirm'));
      await byId(driver, 'scripture-form');
      await backToToday(driver);
    });

    it('newScriptureIsFilledFromTheBuiltinList', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      const name = `设置内置填入经${Date.now() % 100000}`;
      const fahuaJuan = BUILTIN_SCRIPTURES[3];
      await openScriptures(driver);
      await (await formField(driver, 'scripture-new', 'scripture-list')).click();
      // 先填一半、打开粘贴区，再从常用经典填入：原内容全部被替换，粘贴区一并收起。
      await type(await formField(driver, 'scripture-title', 'scripture-form'), '半填经');
      await closeKeyboard(driver, 'scripture-save');
      await type(await formField(driver, 'scripture-count', 'scripture-form'), '3');
      await closeKeyboard(driver, 'scripture-save');
      await type(await formField(driver, 'chapter-title-0', 'scripture-form'), '甲品');
      await closeKeyboard(driver, 'scripture-save');
      await (await formField(driver, 'scripture-paste', 'scripture-form')).click();
      await formField(driver, 'scripture-paste-input', 'scripture-form');
      await (await formField(driver, 'scripture-builtin', 'scripture-form')).click();
      await (await formField(driver, 'scripture-builtin-3', 'scripture-form')).click();
      await goneFromForm(driver, 'scripture-builtin-3', 'scripture-form');
      await goneFromForm(driver, 'scripture-paste-input', 'scripture-form');
      expect(await (await formField(driver, 'scripture-title', 'scripture-form')).getText()).assertEqual(fahuaJuan.title);
      expect(await (await formField(driver, 'scripture-builtin-hint', 'scripture-form')).getText())
        .assertEqual(builtinFilledHint(fahuaJuan));
      expect(await (await formField(driver, 'scripture-count', 'scripture-form')).getText()).assertEqual('7');
      expect(await (await formField(driver, 'chapter-title-0', 'scripture-form')).getText())
        .assertEqual(fahuaJuan.chapterTitles[0]);
      // 改了名称，提示消失；先滚回顶部让标题栏露出在悬浮页头下方，再用独有名称保存。
      await (await byId(driver, 'scripture-form')).scrollToTop(FAST_SCROLL);
      await settled(driver, ON.id('scripture-title'));
      await type(await byId(driver, 'scripture-title'), name);
      await closeKeyboard(driver, 'scripture-save');
      expect(await (await byId(driver, 'scripture-title')).getText()).assertEqual(name);
      await goneFromForm(driver, 'scripture-builtin-hint', 'scripture-form');
      await (await byId(driver, 'scripture-save')).click();
      await gone(driver, ON.id('scripture-form'));
      await byId(driver, 'scripture-list');
      await scriptureListBottom(driver);
      expect(await shows(driver, builtinSize(fahuaJuan))).assertTrue();
      await tapText(driver, name);
      await bySelector(driver, ON.id('scripture-save').enabled(true));
      expect(await (await formField(driver, 'scripture-count', 'scripture-form')).getText()).assertEqual('7');
      expect(await (await formField(driver, 'chapter-title-3', 'scripture-form')).getText())
        .assertEqual(fahuaJuan.chapterTitles[3]);
      // 编辑已有经典不显示入口。
      const entry = await driver.findComponent(ON.id('scripture-builtin'));
      expect(entry === null || entry === undefined).assertTrue();
      await backToToday(driver);
    });

    it('helpExpandsAndCollapsesFaq', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      await openSettings(driver);
      await (await settingsField(driver, 'settings-help')).click();
      expect(await (await byId(driver, 'help-title')).getText()).assertEqual('帮助与反馈');
      await (await formField(driver, 'help-q-1', 'help-list')).click();
      await formField(driver, 'help-a-1', 'help-list');
      await (await formField(driver, 'help-q-1', 'help-list')).click();
      await gone(driver, ON.id('help-a-1'));
      await backToToday(driver);
    });

    it('feedbackFormChecksTextAndAsksBeforeLeaving', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      await openSettings(driver);
      await (await settingsField(driver, 'settings-help')).click();
      await (await formField(driver, 'help-feedback', 'help-list')).click();
      expect(await (await byId(driver, 'feedback-title')).getText()).assertEqual('问题反馈');
      const versionText = await (await byId(driver, 'feedback-version')).getText();
      expect(versionText.startsWith('仅附带版本号 ') && versionText.endsWith('，不收集设备信息')).assertTrue();
      // 不联网、不发送：空文字点发送只提示。
      await (await byId(driver, 'feedback-send')).click();
      await bySelector(driver, ON.text('先写下反馈内容'));
      // 填了内容再返回：先确认；取消后内容仍在。
      await (await byId(driver, 'feedback-text')).inputText('测试');
      await backUntilShown(driver, 'feedback-leave-cancel');
      await (await byId(driver, 'feedback-leave-cancel')).click();
      expect(await (await byId(driver, 'feedback-text')).getText()).assertEqual('测试');
      // 确认放弃后回到帮助与反馈，再退回设置。
      await backUntilShown(driver, 'feedback-leave-confirm');
      await (await byId(driver, 'feedback-leave-confirm')).click();
      await gone(driver, ON.id('feedback-title'));
      await byId(driver, 'help-title');
      await backUntilShown(driver, 'settings-help');
      await settingsField(driver, 'settings-help');
    });

    // 发送不联网：测试与应用同进程，直接让发送器答 201。核对清空后成功提示仍在、在屏幕上，几秒后自己消失。
    it('feedbackSuccessShowsThanksAfterClearing', 0, async (): Promise<void> => {
      requireTestDatabase();
      answerFeedbackLocally(201);
      const driver = Driver.create();
      await openSettings(driver);
      await (await settingsField(driver, 'settings-help')).click();
      await (await formField(driver, 'help-feedback', 'help-list')).click();
      await (await byId(driver, 'feedback-text')).inputText('测试');
      await (await byId(driver, 'feedback-send')).click();
      expect(await (await byId(driver, 'feedback-done')).getText()).assertEqual('反馈已收到，谢谢');
      expect(await (await byId(driver, 'feedback-text')).getText()).assertEqual('');
      // 清空引起的重排之后提示仍在，并且整条在屏幕内。
      await settled(driver, ON.id('feedback-done'));
      const rect: Rect = await (await byId(driver, 'feedback-done')).getBounds();
      const size = await driver.getDisplaySize();
      expect(rect.top >= 0 && rect.bottom <= size.y && rect.bottom > rect.top).assertTrue();
      // 几秒后自己淡出，不常驻（2026-11-22 用户选定）。
      await gone(driver, ON.id('feedback-done'));
      // 已清空，返回不再确认放弃（键盘若还在，第一次返回只收起键盘），先回帮助页再回设置页。
      await backUntilShown(driver, 'help-title');
      await gone(driver, ON.id('feedback-title'));
      await backUntilShown(driver, 'settings-help');
      answerFeedbackLocally(null);
    });

    it('aboutShowsVersionAndLicense', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      await openSettings(driver);
      await (await settingsField(driver, 'settings-about')).click();
      const version = bundleManager.getBundleInfoForSelfSync(bundleManager.BundleFlag.GET_BUNDLE_INFO_DEFAULT).versionName;
      expect(await shows(driver, `版本 ${version}`)).assertTrue();
      await (await byId(driver, 'about-license')).click();
      const license = await byId(driver, 'license-text');
      expect((await license.getText()).includes('SIL OPEN FONT LICENSE')).assertTrue();
    });
  });
}
