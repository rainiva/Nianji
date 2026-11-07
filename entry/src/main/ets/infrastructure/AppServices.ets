import type { common } from '@kit.AbilityKit';
import { DailyRecordService } from '../application/DailyRecordService';
import { prepareDatabase } from '../application/DatabaseSetup';
import { DayQueryService } from '../application/DayQueryService';
import { FreeChapterService } from '../application/FreeChapterService';
import { ScriptureService } from '../application/ScriptureService';
import { SequenceService } from '../application/SequenceService';
import { SerialDatabase } from '../application/SerialDatabase';
import { SettingsService } from '../application/SettingsService';
import type { SqlDatabase } from '../application/SqlPort';
import { StatsService } from '../application/StatsService';
import { TaskService } from '../application/TaskService';
import { RdbDatabase } from './RdbDatabase';
import { SystemClock } from './SystemClock';
import { UuidGenerator } from './UuidGenerator';

/** 应用内唯一一套服务；全部经同一个排队的数据库（ADR-024）。 */
export class AppServices {
  readonly settings: SettingsService;
  readonly tasks: TaskService;
  readonly scriptures: ScriptureService;
  readonly sequences: SequenceService;
  readonly freeDays: FreeChapterService;
  readonly records: DailyRecordService;
  readonly days: DayQueryService;
  readonly stats: StatsService;

  constructor(db: SqlDatabase) {
    const ids = new UuidGenerator();
    const clock = new SystemClock();
    this.settings = new SettingsService(db, clock);
    this.tasks = new TaskService(db, ids, clock, this.settings);
    this.scriptures = new ScriptureService(db, ids, clock);
    this.sequences = new SequenceService(db, ids, clock, this.settings);
    this.freeDays = new FreeChapterService(db, ids, clock, this.settings);
    this.records = new DailyRecordService(db, ids, clock, this.settings);
    this.days = new DayQueryService(db, this.settings);
    this.stats = new StatsService(db, this.settings);
  }
}

let started: Promise<AppServices> | null = null;

async function open(context: common.Context, databaseName: string): Promise<AppServices> {
  const db = new SerialDatabase(await RdbDatabase.open(context, databaseName));
  await prepareDatabase(db, new UuidGenerator());
  return new AppServices(db);
}

/** 应用启动时调用一次。 */
export function startAppServices(context: common.Context, databaseName: string): void {
  started = open(context, databaseName);
}

/** 页面取用服务；启动失败时 reject，由首页显示失败页。 */
export function appServices(): Promise<AppServices> {
  if (started === null) return Promise.reject(new Error('App services were not started'));
  return started;
}

/** 应用回到前台的次数；今日页据此重读，跨过日界后显示新的一天。 */
@ObservedV2
export class AppSignals {
  @Trace foregrounds: number = 0;
}

export const appSignals: AppSignals = new AppSignals();
