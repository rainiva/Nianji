// Only seed values the UI can produce: ordinary names, units, targets and dates no later than the app's today.
import { Driver, ON, On } from '@kit.TestKit';
import { appServices, appSignals } from '../../../main/ets/infrastructure/AppServices';
import { requireTestDatabase } from './UiHelpers';

export interface SeedSubtask {
  key: string | null;
  name: string;
  target: number;
}

export interface SeedFreeItem {
  ordinal: number;
  repeatCount: number;
}

interface ChapterValue {
  chapterId: string;
  repeatCount: number;
}

export async function seedToday(): Promise<string> {
  requireTestDatabase();
  return (await appServices()).settings.today();
}

export async function seedScripture(title: string = '界面测试经', chapterPrefix: string = ''): Promise<string> {
  requireTestDatabase();
  return (await appServices()).scriptures.createScripture({
    title: title, segmentUnit: '品',
    chapterTitles: [`${chapterPrefix}甲品`, `${chapterPrefix}乙品`, `${chapterPrefix}丙品`]
  });
}

export async function seedDefaultScripture(title: string, chapterCount: number = 3): Promise<string> {
  requireTestDatabase();
  const titles: string[] = [];
  for (let i: number = 1; i <= chapterCount; i++) titles.push(`第${i}品`);
  return (await appServices()).scriptures.createScripture({
    title: title, segmentUnit: '品', chapterTitles: titles
  });
}

export async function seedCountTask(name: string, target: number = 500, longGoal: number | null = null,
  baseline: number = 0, subtasks: SeedSubtask[] = [], activeFrom: string = ''): Promise<string> {
  requireTestDatabase();
  const services = await appServices();
  return services.tasks.createTask({
    definition: {
      kind: 'COUNT', name: name, unit: '声', scriptureId: null, fixedChapterId: null,
      baselineQuantity: baseline, baselineBooks: 0, baselineProgress: 0, longGoal: longGoal
    },
    activeFrom: activeFrom === '' ? await services.settings.today() : activeFrom,
    goal: { dailyTarget: target, subtasks: subtasks }, newScripture: null
  });
}

export async function seedSequenceTask(name: string, scriptureId: string, target: number = 2,
  activeFrom: string = ''): Promise<string> {
  requireTestDatabase();
  const services = await appServices();
  return services.tasks.createTask({
    definition: {
      kind: 'SEQUENTIAL', name: name, unit: null, scriptureId: scriptureId, fixedChapterId: null,
      baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null
    },
    activeFrom: activeFrom === '' ? await services.settings.today() : activeFrom,
    goal: { dailyTarget: target, subtasks: [] }, newScripture: null
  });
}

export async function seedFixedTask(name: string, scriptureId: string, ordinal: number = 2): Promise<string> {
  requireTestDatabase();
  const services = await appServices();
  const view = await services.scriptures.getScripture(scriptureId);
  return services.tasks.createTask({
    definition: {
      kind: 'COUNT', name: name, unit: '遍', scriptureId: scriptureId,
      fixedChapterId: view.scripture.chapters[ordinal - 1].id,
      baselineQuantity: 0, baselineBooks: 0, baselineProgress: 0, longGoal: null
    },
    activeFrom: await services.settings.today(), goal: { dailyTarget: 1, subtasks: [] }, newScripture: null
  });
}

export async function seedQuantity(taskId: string, date: string, quantity: number): Promise<void> {
  requireTestDatabase();
  const services = await appServices();
  const current = await services.records.getDailyRecord(taskId, date);
  await services.records.setDailyQuantity({
    taskId: taskId, date: date, expected: current === null ? null : current.version
  }, quantity);
}

export async function seedSequenceDay(taskId: string, date: string, quantity: number): Promise<void> {
  requireTestDatabase();
  const services = await appServices();
  // Setup is chronological; unexpected impact must fail rather than silently reaffirm later days.
  await services.sequences.confirmEdit(await services.sequences.previewDay(taskId, date, quantity), false);
}

export async function seedFreeDay(scriptureId: string, date: string, items: SeedFreeItem[]): Promise<void> {
  requireTestDatabase();
  const services = await appServices();
  const view = await services.scriptures.getScripture(scriptureId);
  const current = await services.freeDays.getFreeChapterDay(scriptureId, date);
  await services.freeDays.replaceFreeChapterDay({
    scriptureId: scriptureId, date: date, expected: current === null ? null : current.version
  }, items.map((item: SeedFreeItem): ChapterValue => {
    const value: ChapterValue = { chapterId: view.scripture.chapters[item.ordinal - 1].id, repeatCount: item.repeatCount };
    return value;
  }));
}

export async function seedArchivedTask(name: string): Promise<void> {
  requireTestDatabase();
  const id: string = await seedCountTask(name, 500, 10000);
  await (await appServices()).tasks.archiveTask(id, await seedToday());
}

/** 从 recordedOn 开始、那天有一条记录、archivedFrom 起归档的数量日课。 */
export async function seedArchivedRecordedTask(name: string, recordedOn: string, archivedFrom: string): Promise<string> {
  requireTestDatabase();
  const id: string = await seedCountTask(name, 500, null, 0, [], recordedOn);
  await seedQuantity(id, recordedOn, 3);
  await (await appServices()).tasks.archiveTask(id, archivedFrom);
  return id;
}

export async function seedArchive(taskId: string, archivedFrom: string): Promise<void> {
  requireTestDatabase();
  await (await appServices()).tasks.archiveTask(taskId, archivedFrom);
}

export async function refresh(driver: Driver, selector: On): Promise<void> {
  requireTestDatabase();
  appSignals.dataVersion++;
  // Shared suites leave long lists. Re-find after reload and search bounded visible windows.
  for (let attempt: number = 0; attempt < 30; attempt++) {
    const found = await driver.waitForComponent(selector, 300);
    if (found !== null && found !== undefined) return;
    const list = await driver.findComponent(ON.id('today-list'));
    if (list !== null && list !== undefined) {
      const rect = await list.getBounds();
      const x: number = Math.round((rect.left + rect.right) / 2);
      await driver.swipe(x, Math.round(rect.top + (rect.bottom - rect.top) * 0.8),
        x, Math.round(rect.top + (rect.bottom - rect.top) * 0.3), 600);
    }
  }
  throw new Error(`Seeded UI item did not appear: ${JSON.stringify(selector)}`);
}
