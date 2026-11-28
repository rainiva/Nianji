import { expect } from '@ohos/hypium';
import { abilityDelegatorRegistry, Component, Driver, MatchPattern, ON, On } from '@kit.TestKit';
import { application, common, Want } from '@kit.AbilityKit';
import { fileIo } from '@kit.CoreFileKit';
import { KeyCode } from '@kit.InputKit';
import { UITEST_DATABASE_PARAM } from '../../../main/ets/application/DatabaseSetup';

const WAIT_MS: number = 5000;
/** 滚到顶或底只为定位，不看过程；默认 600 px/s 每次约 6.5 秒。 */
export const FAST_SCROLL: number = 20000;
let usingTestDatabase: boolean = false;
let checkedFile: string = '';
let initialization: Promise<string> | null = null;

export function requireTestDatabase(): void {
  if (!usingTestDatabase) throw new Error(`The app is not on the UI test database (checked ${checkedFile}); stopping before any write`);
}

/** 两套界面测试共用同一次冷启动；失败的 Promise 也保留，禁止后续套件换库重试。 */
export function initializeUiDatabase(context: common.UIAbilityContext): Promise<string> {
  if (initialization === null) initialization = startUiDatabase(context);
  return initialization;
}

async function startUiDatabase(context: common.UIAbilityContext): Promise<string> {
  const entryContext = await application.createModuleContext(context, 'entry');
  const name = `nianji-uitest-${Date.now()}.db`;
  // 设备测试上下文的 databaseDir 可能不带模块名；必须核实应用 entry/rdb 中的文件。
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
  checkedFile = `${directory}/${name}`;
  // 文件必须由本轮启动创建，不能把碰巧存在的文件当作选库成功。
  if (fileIo.accessSync(checkedFile)) throw new Error(`UI test database already exists: ${checkedFile}`);
  const parameters: Record<string, Object> = {};
  parameters[UITEST_DATABASE_PARAM] = name;
  const want: Want = { bundleName: 'com.app.nianji', moduleName: 'entry', abilityName: 'EntryAbility', parameters: parameters };
  // device-test.ps1 install -r 后应用尚未启动；选库只发生在 EntryAbility.onCreate。
  await abilityDelegatorRegistry.getAbilityDelegator().startAbility(want);
  await byId(Driver.create(), 'today-add');
  let fileExists = fileIo.accessSync(checkedFile);
  for (let attempt = 0; !fileExists && attempt < 150; attempt++) {
    await new Promise<void>((resolve: () => void): void => { setTimeout(resolve, 100); });
    fileExists = fileIo.accessSync(checkedFile);
  }
  usingTestDatabase = fileExists;
  requireTestDatabase();
  return name;
}

export async function byId(driver: Driver, id: string): Promise<Component> {
  const found = await driver.waitForComponent(ON.id(id), WAIT_MS);
  if (found === null || found === undefined) throw new Error(`No component with id ${id}`);
  return found;
}

export async function gone(driver: Driver, selector: On, label: string = ''): Promise<void> {
  for (let attempt = 0; attempt < 50; attempt++) {
    const found = await driver.findComponent(selector);
    if (found === null || found === undefined) return;
    await driver.delayMs(100);
  }
  throw new Error(label === '' ? 'Component remained visible after the operation' : `Component remained visible (${label})`);
}

/** 每轮重找组件；缺失会打断连续稳定判定，避免沿用动画或重排前的句柄。连续三次位置相同才算稳定，防止变化晚一帧开始被误判。 */
export async function settled(driver: Driver, selector: On, timeoutMs: number = 3000): Promise<void> {
  const deadline: number = Date.now() + timeoutMs;
  let previous: string = '';
  let same: number = 0;
  while (Date.now() < deadline) {
    const found = await driver.findComponent(selector);
    if (found !== null && found !== undefined) {
      try {
        const bounds: string = JSON.stringify(await found.getBounds());
        same = bounds === previous ? same + 1 : 0;
        if (same >= 2) return;
        previous = bounds;
      } catch {
        // 页面重建会使句柄失效，此时仍未稳定。
        previous = ''; same = 0;
      }
    } else { previous = ''; same = 0; }
    await driver.delayMs(100);
  }
  throw new Error(`Component did not settle within ${timeoutMs} ms: ${JSON.stringify(selector)}`);
}

export async function saveTask(driver: Driver, afterSaveId: string = 'today-add'): Promise<void> {
  await (await byId(driver, 'task-save')).click();
  // 表单退场前仍有自己的 Scroll；编辑也可能返回统计或管理页，须等原页恢复。
  await gone(driver, ON.id('task-form'));
  await byId(driver, afterSaveId);
}

// 表单或经典列表里的控件可能在屏幕外：先在所属滚动容器里滚到可见。
export async function formField(driver: Driver, id: string, container: string = 'task-form'): Promise<Component> {
  const form = await byId(driver, container);
  const found = await form.scrollSearch(ON.id(id));
  expect(found === null || found === undefined).assertFalse();
  return found;
}

/** 滚遍整张表单都找不到才算消失；只看当前屏幕会把滚出屏幕误当成已收回。重试等收回动画结束。 */
export async function goneFromForm(driver: Driver, id: string, container: string = 'task-form'): Promise<void> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const found = await (await byId(driver, container)).scrollSearch(ON.id(id));
    if (found === null || found === undefined) return;
    await driver.delayMs(200);
  }
  throw new Error(`${id} is still in ${container}`);
}

/** “按住删除”：先点一下确认没删（弹出约 1 秒轻提示且按钮仍在），再长按到进度走满才删。 */
export async function holdToDelete(driver: Driver, id: string, container: string = ''): Promise<void> {
  await settled(driver, ON.id(id));
  const target = container === '' ? await byId(driver, id) : await formField(driver, id, container);
  await target.click();
  // 要证明的是“点一下之后过了按住时长仍没删”，没有可等的界面变化，只能等过按住时长（HOLD_DELETE_MS）再看。
  await driver.delayMs(1300);
  await settled(driver, ON.id(id));
  const current = container === '' ? await byId(driver, id) : await formField(driver, id, container);
  const bounds = await current.getBounds();
  await driver.longClick(Math.round((bounds.left + bounds.right) / 2), Math.round((bounds.top + bounds.bottom) / 2));
}

export async function tapText(driver: Driver, text: string): Promise<void> {
  const found = await driver.waitForComponent(ON.text(text), WAIT_MS);
  if (found === null || found === undefined) throw new Error(`No component with text ${text}`);
  await found.click();
}

export async function type(found: Component, text: string): Promise<void> {
  // 覆盖模式直接替换原内容，省去单独清空。
  await found.inputText(text, { addition: false });
}

export async function shows(driver: Driver, text: string): Promise<boolean> {
  const found = await driver.waitForComponent(ON.text(text), WAIT_MS);
  return found !== null && found !== undefined;
}

// 回车结束输入，不使用可能退出页面的返回键；确认控件仍在当前页。
export async function closeKeyboard(driver: Driver, stayId: string): Promise<void> {
  await driver.triggerKey(KeyCode.KEYCODE_ENTER);
  await byId(driver, stayId);
}

// 等面板滑入和键盘避让完成，避免按旧坐标点击。
export async function openPanel(driver: Driver, rowId: string): Promise<void> {
  await (await byId(driver, rowId)).click();
  await settled(driver, ON.id('record-close'), 4500);
}

// 历史是主标签，返回键未必切回今日；先关面板/表单，再显式选择今日标签。
export async function backToToday(driver: Driver): Promise<void> {
  const today = await driver.findComponent(ON.id('today-add'));
  if (today !== null && today !== undefined) {
    const markers: On[] = [ON.id('today-menu-edit'),
      ON.text('起不再出现在今日页，历史与统计保留。', MatchPattern.ENDS_WITH), ON.id('record-close')];
    let covered: boolean = false;
    for (const marker of markers) {
      const found = await driver.findComponent(marker);
      if (found !== null && found !== undefined) { covered = true; break; }
    }
    if (!covered) return;
  }
  for (let attempt = 0; attempt <= 5; attempt++) {
    let pushedTop: Component | null = null;
    const layers: On[] = [
      ON.id('today-menu-edit'),
      ON.text('起不再出现在今日页，历史与统计保留。', MatchPattern.ENDS_WITH)
    ];
    let overlay: On | null = null;
    for (const selector of layers) {
      const found = await driver.findComponent(selector);
      if (found !== null && found !== undefined) {
        overlay = selector;
        break;
      }
    }
    // 仅菜单和归档弹窗会浮在仍可查到的今日入口上；导航页交给下方等待逻辑处理。
    if (overlay !== null) {
      if (attempt < 5) {
        await driver.triggerKey(KeyCode.KEYCODE_BACK);
        // 退场动画中仍可查到原层；等它消失或超时后才允许再次返回，避免弹出今日根页。
        for (let poll = 0; poll < 30; poll++) {
          const remaining = await driver.findComponent(overlay);
          if (remaining === null || remaining === undefined) break;
          await driver.delayMs(100);
        }
        continue;
      }
      break;
    }
    let sheetOpen: boolean = false;
    // 退场后目标页可能尚未出现；先等可识别标记，避免在今日根页误按返回退出应用。
    const settleUntil = Date.now() + 2500;
    while (true) {
      const sheet = await driver.findComponent(ON.id('record-close'));
      if (sheet !== null && sheet !== undefined) {
        sheetOpen = true;
        break;
      }
      const entry = await driver.findComponent(ON.id('today-add'));
      if (entry !== null && entry !== undefined) return;
      // 只能查到屏幕上那一层，层数不能反映栈深；按返回前记住顶层页面，句柄失效即已出栈。
      const pushed = await driver.findComponents(ON.type('NavDestination'));
      if (pushed !== null && pushed !== undefined && pushed.length > 0) {
        pushedTop = pushed[0];
        break;
      }
      // 统计页滚离页头时，通过任务节或已归档说明识别标签。
      const destinations: On[] = [
        ON.id('history-month'),
        ON.id('stats-days'),
        ON.id('stats-empty'),
        ON.id('stats-section-', MatchPattern.STARTS_WITH),
        ON.text('起归档 ·', MatchPattern.CONTAINS)
      ];
      for (const selector of destinations) {
        const found = await driver.findComponent(selector);
        if (found !== null && found !== undefined) {
          const today = await driver.findComponent(ON.text('今日'));
          if (today !== null && today !== undefined) {
            await today.click();
            await byId(driver, 'today-add');
            return;
          }
          // 标签栏被整页遮住时查不到“今日”：交给下方按返回，先退出该页。
          break;
        }
      }
      if (Date.now() >= settleUntil) break;
      await driver.delayMs(150);
    }
    if (attempt < 5) {
      await driver.triggerKey(KeyCode.KEYCODE_BACK);
      if (pushedTop !== null) {
        // 2 秒上限：返回键可能只收起了键盘或弹窗，页面不变时进入下一轮。
        const until = Date.now() + 2000;
        while (Date.now() < until) {
          try {
            await pushedTop.getBounds();
          } catch {
            break;
          }
          const remaining = await driver.findComponents(ON.type('NavDestination'));
          if (remaining === null || remaining === undefined || remaining.length === 0) break;
          await driver.delayMs(100);
        }
      } else if (sheetOpen) {
        // 面板也可能在首轮查询后才出现；同样等待其退场。
        for (let poll = 0; poll < 30; poll++) {
          const remaining = await driver.findComponent(ON.id('record-close'));
          if (remaining === null || remaining === undefined) break;
          await driver.delayMs(100);
        }
      } else {
        await driver.delayMs(300);
      }
    }
  }
  throw new Error('Could not return to today after five back presses');
}

// 每个调用方各自建经，不依赖别条用例；选择页负责保存后的自动选中或展开。
export async function createUiScripture(driver: Driver, title: string = '界面测试经', chapterPrefix: string = ''): Promise<void> {
  await (await formField(driver, 'scripture-new', 'scripture-list')).click();
  await type(await formField(driver, 'scripture-title', 'scripture-form'), title);
  await closeKeyboard(driver, 'scripture-save');
  await (await formField(driver, 'scripture-unit-0', 'scripture-form')).click();
  await type(await formField(driver, 'scripture-count', 'scripture-form'), '3');
  await closeKeyboard(driver, 'scripture-save');
  // inputText 多行粘贴可能丢换行，逐项输入并标记品名已手工编辑。
  await type(await formField(driver, 'chapter-title-0', 'scripture-form'), `${chapterPrefix}甲品`);
  await closeKeyboard(driver, 'scripture-save');
  await type(await formField(driver, 'chapter-title-1', 'scripture-form'), `${chapterPrefix}乙品`);
  await closeKeyboard(driver, 'scripture-save');
  await type(await formField(driver, 'chapter-title-2', 'scripture-form'), `${chapterPrefix}丙品`);
  await closeKeyboard(driver, 'scripture-save');
  expect(await (await formField(driver, 'chapter-title-1', 'scripture-form')).getText()).assertEqual(`${chapterPrefix}乙品`);
  await (await byId(driver, 'scripture-save')).click();
}

/** 读取历史页日期标题全文：带农历或大字号时由多段 Text 组成，按顺序拼回。 */
export async function historyDayTitle(driver: Driver): Promise<string> {
  const header = await driver.findComponent(ON.id('history-day-header'));
  if (header !== null && header !== undefined) {
    const parts = await driver.findComponents(ON.type('Text').within(ON.id('history-day-header')));
    if (parts !== null && parts !== undefined && parts.length > 0) {
      const texts: string[] = [];
      for (const part of parts) texts.push(await part.getText());
      return texts.join(' ');
    }
  }
  return (await byId(driver, 'history-day-title')).getText();
}
