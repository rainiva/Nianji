import { describe, it, expect, beforeEach, afterEach } from '@ohos/hypium';
import { relationalStore } from '@kit.ArkData';
import type { common } from '@kit.AbilityKit';
import { RdbDatabase } from '../../../main/ets/infrastructure/RdbDatabase';
import { UuidGenerator } from '../../../main/ets/infrastructure/UuidGenerator';
import { prepareDatabase } from '../../../main/ets/application/DatabaseSetup';
import type { Clock } from '../../../main/ets/application/Clock';
import { SettingsService } from '../../../main/ets/application/SettingsService';
import { ScriptureService } from '../../../main/ets/application/ScriptureService';
import { TaskService } from '../../../main/ets/application/TaskService';
import type { NewTask, TaskView } from '../../../main/ets/application/TaskService';
import { RuleViolation } from '../../../main/ets/domain/DailyRecord';
import type { TaskKind } from '../../../main/ets/domain/DailyRecord';
import type { LocalClock } from '../../../main/ets/domain/LocalDate';
import { defaultChapterTitles } from '../../../main/ets/domain/Scripture';
import type { ScriptureSpec } from '../../../main/ets/domain/Scripture';
import type { TaskDefinition } from '../../../main/ets/domain/TaskRules';

const TEST_DB: string = 'nianji-services-test.db';

// 固定在 2026-11-05 10:00，使“今天”与断言中的日期一致。
class FixedClock implements Clock {
  localNow(): LocalClock {
    const now: LocalClock = { year: 2026, month: 11, day: 5, hour: 10 };
    return now;
  }

  epochMs(): number {
    return 1000;
  }
}

async function violationCode<T>(action: () => Promise<T>): Promise<string> {
  try {
    await action();
    return 'NONE';
  } catch (error) {
    if (error instanceof RuleViolation) return (error as RuleViolation).code;
    return `OTHER: ${(error as Error).message}`;
  }
}

function scriptureSpec(chapterCount: number): ScriptureSpec {
  const spec: ScriptureSpec = { title: '法华经', segmentUnit: '品', chapterTitles: defaultChapterTitles(chapterCount, '品') };
  return spec;
}

function definition(kind: TaskKind, baselineProgress: number): TaskDefinition {
  const value: TaskDefinition = {
    kind: kind,
    name: kind === 'COUNT' ? '念佛' : '法华经',
    unit: kind === 'COUNT' ? '声' : null,
    scriptureId: null,
    fixedChapterId: null,
    baselineQuantity: 0,
    baselineBooks: 0,
    baselineProgress: baselineProgress,
    longGoal: null,
  };
  return value;
}

function newTask(value: TaskDefinition, activeFrom: string, dailyTarget: number | null, newScripture: ScriptureSpec | null): NewTask {
  const task: NewTask = {
    definition: value,
    activeFrom: activeFrom,
    goal: { dailyTarget: dailyTarget, subtasks: [] },
    newScripture: newScripture,
  };
  return task;
}

export default function servicesTests(context: common.UIAbilityContext): void {
  describe('ServicesOnArkData', (): void => {
    let db: RdbDatabase | undefined;
    const clock: FixedClock = new FixedClock();

    // ArkTS 不支持嵌套函数声明，用箭头函数。
    const open = async (): Promise<RdbDatabase> => {
      const opened = await RdbDatabase.open(context, TEST_DB);
      db = opened;
      await prepareDatabase(opened, new UuidGenerator());
      return opened;
    };

    beforeEach(async (): Promise<void> => {
      await relationalStore.deleteRdbStore(context, TEST_DB);
    });

    afterEach(async (): Promise<void> => {
      if (db !== undefined) await db.close();
      db = undefined;
      await relationalStore.deleteRdbStore(context, TEST_DB);
    });

    it('settingsPersistAcrossReopen', 0, async (): Promise<void> => {
      const first = await open();
      const settings = new SettingsService(first, clock);
      await settings.setDayStartHour(5);
      await settings.setOneHandMode('FOLLOW_GRIP');
      await first.close();
      db = undefined;
      const reopened = await open();
      const stored = await new SettingsService(reopened, clock).getSettings();
      expect(stored.dayStartHour).assertEqual(5);
      expect(stored.oneHandMode).assertEqual('FOLLOW_GRIP');
    });

    it('taskWithNewScriptureIsAtomicAndLocksTheScripture', 0, async (): Promise<void> => {
      const opened = await open();
      const ids = new UuidGenerator();
      const settings = new SettingsService(opened, clock);
      const scriptures = new ScriptureService(opened, ids, clock);
      const tasks = new TaskService(opened, ids, clock, settings);
      const failed = await violationCode((): Promise<string> =>
        tasks.createTask(newTask(definition('SEQUENTIAL', 8), '2026-11-05', null, scriptureSpec(8))));
      expect(failed).assertEqual('BASELINE_PROGRESS_OUT_OF_RANGE');
      expect((await scriptures.listScriptures()).length).assertEqual(0);
      const taskId = await tasks.createTask(newTask(definition('SEQUENTIAL', 3), '2026-11-05', 2, scriptureSpec(8)));
      const listed = await scriptures.listScriptures();
      expect(listed.length).assertEqual(1);
      expect(listed[0].locked).assertTrue();
      const view: TaskView = await tasks.getTask(taskId);
      expect(view.task.definition.scriptureId).assertEqual(listed[0].scripture.id);
      const locked = await violationCode((): Promise<void> => scriptures.updateScripture(listed[0].scripture.id, scriptureSpec(7)));
      expect(locked).assertEqual('SCRIPTURE_LOCKED');
    });

    it('goalAndLifecycleChangesApply', 0, async (): Promise<void> => {
      const opened = await open();
      const settings = new SettingsService(opened, clock);
      const tasks = new TaskService(opened, new UuidGenerator(), clock, settings);
      const id = await tasks.createTask(newTask(definition('COUNT', 0), '2026-10-01', 300, null));
      await tasks.changeGoal(id, { dailyTarget: 500, subtasks: [] }, 'TOMORROW');
      await tasks.changeActiveFrom(id, '2026-09-20');
      await tasks.archiveTask(id, '2026-11-05');
      const view: TaskView = await tasks.getTask(id);
      expect(view.task.activeFrom).assertEqual('2026-09-20');
      expect(view.task.archivedFrom).assertEqual('2026-11-05');
      expect(view.goals.length).assertEqual(2);
      expect(view.goals[0].effectiveFrom).assertEqual('2026-09-20');
      expect(view.goals[1].effectiveFrom).assertEqual('2026-11-06');
      await tasks.unarchiveTask(id);
      await tasks.deleteTask(id);
      expect(await violationCode((): Promise<TaskView> => tasks.getTask(id))).assertEqual('TASK_NOT_FOUND');
    });
  });
}
