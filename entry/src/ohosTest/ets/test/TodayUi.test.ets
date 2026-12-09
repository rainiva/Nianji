import { beforeAll, describe, expect, it } from '@ohos/hypium';
import { abilityDelegatorRegistry, Component, Driver, ON } from '@kit.TestKit';
import { common, Want } from '@kit.AbilityKit';
import { widgetParams } from '../../../main/ets/presentation/WidgetView';
import { refresh, seedCountTask } from './Seed';
import {
  backToToday, byId, closeKeyboard, createUiScripture, formField, initializeUiDatabase,
  gone, openPanel, requireTestDatabase, saveTask, settled, shows, tapText, type
} from './UiHelpers';

export default function todayUiTests(context: common.UIAbilityContext): void {
  describe('TodayUi', (): void => {
    beforeAll(async (): Promise<void> => {
      await initializeUiDatabase(context);
    });

    it('quantityTaskIsCreatedRecordedChangedAndCleared', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      await (await byId(driver, 'today-create-first')).click();
      await type(await formField(driver, 'task-name'), '界面测试念佛');
      await closeKeyboard(driver, 'task-save');
      await (await formField(driver, 'task-unit-0')).click();
      await type(await formField(driver, 'task-target'), '500');
      await closeKeyboard(driver, 'task-save');
      expect(await shows(driver, '500 声 · 10 圈，每圈 50 声')).assertTrue();
      await saveTask(driver);
      await tapText(driver, '记 500 声');
      expect(await shows(driver, '500 声')).assertTrue();
      expect(await shows(driver, '· 已达标')).assertTrue();
      await settled(driver, ON.id('today-row-0'));
      await openPanel(driver, 'today-row-0');
      expect(await shows(driver, '已记 500 声')).assertTrue();
      await type(await byId(driver, 'record-input'), '700');
      await tapText(driver, '今日记为 700 声');
      expect(await shows(driver, '+200 声')).assertTrue();
      await openPanel(driver, 'today-row-0');
      await (await byId(driver, 'record-input')).clearText();
      expect(await (await byId(driver, 'record-save')).isEnabled()).assertFalse();
      await (await byId(driver, 'record-delete-trigger')).click();
      await (await byId(driver, 'record-delete-confirm')).click();
      expect(await shows(driver, '记 500 声')).assertTrue();
      await gone(driver, ON.id('record-close'));
      await settled(driver, ON.id('today-row-0'));
    });

    // AC-37 的界面路径：只记早课时晚课为“未填”；再用“全部按目标”记满。圈的分段由 presentation-today 守护。
    it('subtaskTaskRecordsOnePartThenEveryPartByItsGoal', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      await (await byId(driver, 'today-add')).click();
      await (await byId(driver, 'today-add-task')).click();
      await type(await formField(driver, 'task-name'), '界面测试分项');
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
      expect(await shows(driver, '子项合计 450，与每日目标一致')).assertTrue();
      await saveTask(driver);
      await openPanel(driver, 'today-row-1');
      await type(await byId(driver, 'record-subtask-0'), '150');
      await tapText(driver, '今日记为 150 声');
      expect(await shows(driver, '早课 150 · 晚课 未填')).assertTrue();
      expect(await shows(driver, '每圈 50 声')).assertTrue();
      await openPanel(driver, 'today-row-1');
      await (await byId(driver, 'record-all-target')).click();
      await tapText(driver, '今日记为 450 声');
      expect(await shows(driver, '450 声')).assertTrue();
      expect(await shows(driver, '· 已达标')).assertTrue();
    });

    it('sequentialTaskIsCreatedFromANewScriptureAndRecorded', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      await backToToday(driver);
      await (await byId(driver, 'today-add')).click();
      await (await byId(driver, 'today-add-task')).click();
      await (await formField(driver, 'task-kind-sequence')).click();
      await (await formField(driver, 'task-scripture')).click();
      await createUiScripture(driver);
      await type(await formField(driver, 'task-target'), '2');
      await closeKeyboard(driver, 'task-save');
      await saveTask(driver);
      // 未记录顺序卡第 2 行独享续读品目，底部进度轨同行显示紧凑部次坐标。
      expect(await shows(driver, '续读 第1品 甲品')).assertTrue();
      expect(await shows(driver, '第 1 部 0 / 3')).assertTrue();
      await tapText(driver, '记录品数');
      await settled(driver, ON.id('sequence-count'), 4500);
      expect(await shows(driver, '第 1～2 品')).assertTrue();
      expect(await shows(driver, '甲品 至 乙品')).assertTrue();
      await tapText(driver, '今日记为 2 品');
      expect(await shows(driver, '第1～2品')).assertTrue();
      expect(await shows(driver, '第 1 部 2 / 3')).assertTrue();
      // 等记录面板收起再点这一行，否则这一下落在正在收起的面板遮罩上。
      await gone(driver, ON.id('record-close'));
      await settled(driver, ON.text('第1～2品'));
      await tapText(driver, '第1～2品');
      await settled(driver, ON.id('sequence-count'), 4500);
      expect(await (await byId(driver, 'sequence-count')).getText()).assertEqual('2');
      await (await byId(driver, 'sequence-chapter-0-3')).click();
      expect(await (await byId(driver, 'sequence-count')).getText()).assertEqual('3');
      await tapText(driver, '今日记为 3 品');
      expect(await shows(driver, '第1～3品')).assertTrue();
      expect(await shows(driver, '读完一部')).assertTrue();
      expect(await shows(driver, '第 2 部 0 / 3')).assertTrue();
    });

    it('fixedChapterTaskDefaultsToItsChapterAndRecordsTheGoal', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      await backToToday(driver);
      await (await byId(driver, 'today-add')).click();
      await (await byId(driver, 'today-add-task')).click();
      await (await formField(driver, 'task-kind-fixed')).click();
      await (await formField(driver, 'task-scripture')).click();
      await createUiScripture(driver);
      await (await formField(driver, 'chapter-2', 'scripture-list')).click();
      expect(await (await formField(driver, 'task-name')).getText()).assertEqual('乙品');
      expect(await (await formField(driver, 'task-target')).getText()).assertEqual('1');
      await saveTask(driver);
      expect(await shows(driver, '界面测试经 第2品')).assertTrue();
      await tapText(driver, '记 1 遍');
      expect(await shows(driver, '1 遍')).assertTrue();
      expect(await shows(driver, '· 已达标')).assertTrue();
    });

    // 按目标记录后底部撤销条：点撤销删回未记录；再记一次后打开面板，撤销条立即收起、记录保留。
    it('quickTargetRecordCanBeUndoneFromTheFloatingBar', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      await backToToday(driver);
      await seedCountTask('撤销测试念佛', 777);
      await refresh(driver, ON.text('记 777 声'));
      await tapText(driver, '记 777 声');
      await byId(driver, 'today-undo-bar');
      expect(await shows(driver, '撤销测试念佛')).assertTrue();
      await (await byId(driver, 'today-undo-button')).click();
      await gone(driver, ON.id('today-undo-bar'), 'undo bar after undo');
      expect(await shows(driver, '记 777 声')).assertTrue();
      await tapText(driver, '记 777 声');
      const bar = await (await byId(driver, 'today-undo-bar')).getBounds();
      // 撤销条里也有日课名：点列表行里的那一个打开面板。
      let rowName: Component | null = null;
      for (const found of await driver.findComponents(ON.text('撤销测试念佛'))) {
        const bounds = await found.getBounds();
        if (bounds.bottom <= bar.top || bounds.top >= bar.bottom) rowName = found;
      }
      if (rowName === null) throw new Error('Task row name not found outside the undo bar');
      await rowName.click();
      await gone(driver, ON.id('today-undo-bar'), 'undo bar after opening the panel');
      await settled(driver, ON.id('record-close'), 4500);
      expect(await shows(driver, '已记 777 声')).assertTrue();
      await (await byId(driver, 'record-close')).click();
      await gone(driver, ON.id('record-close'));
    });

    // 与桌面卡片点一行、点页头发出的参数同形：JSON 字符串放在 want 的 params 里（卡片 router 事件）。
    it('cardTapOpensTheTaskPanelAndHeaderTapReturnsToToday', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      await backToToday(driver);
      const taskId = await seedCountTask('卡片测试念佛', 300);
      const launch = async (target: string | null): Promise<void> => {
        const parameters: Record<string, Object> = {};
        parameters['params'] = JSON.stringify(widgetParams(target));
        const want: Want = { bundleName: 'com.app.nianji', moduleName: 'entry', abilityName: 'EntryAbility', parameters: parameters };
        await abilityDelegatorRegistry.getAbilityDelegator().startAbility(want);
      };
      await launch(taskId);
      await byId(driver, 'record-input');
      expect(await shows(driver, '卡片测试念佛')).assertTrue();
      await (await byId(driver, 'record-close')).click();
      await gone(driver, ON.id('record-input'));
      await (await byId(driver, 'tab-bar-item-1')).click();
      await gone(driver, ON.id('today-add'));
      await launch(null);
      await byId(driver, 'today-add');
      expect(await driver.findComponent(ON.id('record-input'))).assertNull();
    });

    it('dailyNoteCanBeWrittenShownAndDeletedInPlace', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      await backToToday(driver);
      await (await byId(driver, 'today-add')).click();
      await (await byId(driver, 'today-add-note')).click();
      await settled(driver, ON.id('note-sheet-input'), 4500);
      await type(await byId(driver, 'note-sheet-input'), '愿以此功德普及于一切');
      await closeKeyboard(driver, 'note-sheet-save');
      await (await byId(driver, 'note-sheet-save')).click();
      await gone(driver, ON.id('note-sheet-save'));
      const list = await byId(driver, 'today-list');
      const strip = await list.scrollSearch(ON.id('today-daily-note'));
      expect(strip !== null && strip !== undefined).assertTrue();
      await (strip as Component).click();
      await settled(driver, ON.id('note-sheet-delete'), 4500);
      await (await byId(driver, 'note-sheet-delete')).click();
      await (await byId(driver, 'note-delete-confirm')).click();
      await gone(driver, ON.id('note-delete-confirm'));
      await gone(driver, ON.id('today-daily-note'));
    });
  });
}
