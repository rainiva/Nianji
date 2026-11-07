import { beforeAll, describe, expect, it } from '@ohos/hypium';
import { abilityDelegatorRegistry, Component, Driver, ON } from '@kit.TestKit';
import { application, common, Want } from '@kit.AbilityKit';
import { fileIo } from '@kit.CoreFileKit';
import { KeyCode } from '@kit.InputKit';
import { UITEST_DATABASE_PARAM } from '../../../main/ets/application/DatabaseSetup';

// 启动正式应用，但用独立的测试库（只接受 nianji-uitest 开头的名字），正式记录不受影响。
// 测试库只在应用冷启动（EntryAbility.onCreate）时选定；scripts/device-test.ps1 先 install -r，应用进程是新起的。
// 每次运行用新的测试库名，旧的测试库按名字前缀清理；新文件出现才证明应用用的是测试库。
const WAIT_MS: number = 5000;
let usingTestDatabase: boolean = false;
let checkedFile: string = '';

function requireTestDatabase(): void {
  if (!usingTestDatabase) throw new Error(`The app is not on the UI test database (checked ${checkedFile}); stopping before any write`);
}

async function byId(driver: Driver, id: string): Promise<Component> {
  const found = await driver.waitForComponent(ON.id(id), WAIT_MS);
  expect(found === null || found === undefined).assertFalse();
  return found;
}

// 新建页的表单在 Scroll 里，“更多设置”展开后的控件可能在屏幕外：先滚到可见。
async function formField(driver: Driver, id: string): Promise<Component> {
  const form = await byId(driver, 'task-form');
  const found = await form.scrollSearch(ON.id(id));
  expect(found === null || found === undefined).assertFalse();
  return found;
}

async function tapText(driver: Driver, text: string): Promise<void> {
  const found = await driver.waitForComponent(ON.text(text), WAIT_MS);
  expect(found === null || found === undefined).assertFalse();
  await found.click();
}

async function type(found: Component, text: string): Promise<void> {
  await found.clearText();
  await found.inputText(text);
}

async function shows(driver: Driver, text: string): Promise<boolean> {
  const found = await driver.waitForComponent(ON.text(text), WAIT_MS);
  return found !== null && found !== undefined;
}

// 输入后收起键盘，免得底部的保存按钮被挡住。用回车键：输入框按回车默认结束输入、收起键盘，
// 键盘没弹出时也不会离开当前页（返回键会退回上一页；输入法的 hideSoftKeyboard 只给系统应用用）。
// 按完确认 stayId 仍在，不在就让用例失败。
async function closeKeyboard(driver: Driver, stayId: string): Promise<void> {
  await driver.triggerKey(KeyCode.KEYCODE_ENTER);
  await byId(driver, stayId);
}

// 打开记录面板：点行后面板滑出、键盘弹出、面板再按键盘高度上移；等它停稳再找面板里的控件，否则点到旧位置。
async function openPanel(driver: Driver, rowId: string): Promise<void> {
  await (await byId(driver, rowId)).click();
  await driver.delayMs(1500);
}

export default function todayUiTests(context: common.UIAbilityContext): void {
  describe('TodayUi', (): void => {
    beforeAll(async (): Promise<void> => {
      const entryContext = await application.createModuleContext(context, 'entry');
      const name = `nianji-uitest-${Date.now()}.db`;
      // 2026-11-06 实测：测试进程里 createModuleContext(context, 'entry') 的 databaseDir 不带模块名（/data/storage/el2/database），
      // 应用的库在 entry 模块目录下（.../database/entry/rdb）。
      const base = entryContext.databaseDir;
      const directory = base.endsWith('/entry') ? `${base}/rdb` : `${base}/entry/rdb`;
      try {
        for (const oldName of fileIo.listFileSync(directory)) {
          if (!oldName.startsWith('nianji-uitest')) continue;
          try {
            fileIo.unlinkSync(`${directory}/${oldName}`);
          } catch {
            // 旧测试库清理失败不影响本轮使用新库，继续清理其余文件。
          }
        }
      } catch {
        // 首次运行目录可能尚未创建；清理失败不阻止应用新建测试库。
      }
      const file = `${directory}/${name}`;
      checkedFile = file;
      if (fileIo.accessSync(file)) return;
      const parameters: Record<string, Object> = {};
      parameters[UITEST_DATABASE_PARAM] = name;
      const want: Want = { bundleName: 'com.app.nianji', moduleName: 'entry', abilityName: 'EntryAbility', parameters: parameters };
      await abilityDelegatorRegistry.getAbilityDelegator().startAbility(want);
      // 页头出现说明服务已启动、数据库已打开。
      await Driver.create().waitForComponent(ON.text('今日日课'), WAIT_MS);
      let fileExists = fileIo.accessSync(file);
      for (let attempt = 0; !fileExists && attempt < 30; attempt++) {
        await new Promise<void>((resolve: () => void): void => { setTimeout(resolve, 500); });
        fileExists = fileIo.accessSync(file);
      }
      usingTestDatabase = fileExists;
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
      expect(await shows(driver, '10 圈，每圈 50 声')).assertTrue();
      await (await byId(driver, 'task-save')).click();
      await tapText(driver, '按目标记录 500 声');
      expect(await shows(driver, '500 声 · 已达标')).assertTrue();
      await openPanel(driver, 'today-row-0');
      await type(await byId(driver, 'record-input'), '700');
      await tapText(driver, '将今日设为 700 声');
      expect(await shows(driver, '+200 声')).assertTrue();
      expect(await shows(driver, '每圈 50 声')).assertTrue();
      await openPanel(driver, 'today-row-0');
      await (await byId(driver, 'record-input')).clearText();
      await (await byId(driver, 'record-save')).click();
      await (await byId(driver, 'record-delete-confirm')).click();
      expect(await shows(driver, '按目标记录 500 声')).assertTrue();
    });

    // AC-37 的界面路径：只记早课时晚课为“未填”；再用“全部按目标”记满。圈的分段由 presentation-today 守护。
    it('subtaskTaskRecordsOnePartThenEveryPartByItsGoal', 0, async (): Promise<void> => {
      requireTestDatabase();
      const driver = Driver.create();
      await (await byId(driver, 'today-add')).click();
      await tapText(driver, '新建日课');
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
      await (await byId(driver, 'task-save')).click();
      await openPanel(driver, 'today-row-1');
      await type(await byId(driver, 'record-subtask-0'), '150');
      await tapText(driver, '将今日设为 150 声');
      expect(await shows(driver, '早课 150 · 晚课 未填 · 每圈 50 声')).assertTrue();
      await openPanel(driver, 'today-row-1');
      await (await byId(driver, 'record-all-target')).click();
      await tapText(driver, '将今日设为 450 声');
      expect(await shows(driver, '450 声 · 已达标')).assertTrue();
    });
  });
}
