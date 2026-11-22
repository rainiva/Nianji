import type { common } from '@kit.AbilityKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { BackupService } from '../application/BackupService';
import { DailyRecordService } from '../application/DailyRecordService';
import { participatesInSystemBackup, prepareDatabase } from '../application/DatabaseSetup';
import { SystemBackup } from '../application/SystemBackup';
import { systemRestoreNoticeText } from '../presentation/BackupView';
import { SystemBackupDir } from './SystemBackupDir';
import { DayQueryService, type DayTask } from '../application/DayQueryService';
import type { RecordTarget } from '../application/DailyRecordService';
import { targetRecord, taskRow } from '../presentation/TodayView';
import { FreeChapterService } from '../application/FreeChapterService';
import { ScriptureService } from '../application/ScriptureService';
import { SequenceService } from '../application/SequenceService';
import { SerialDatabase } from '../application/SerialDatabase';
import { SettingsService } from '../application/SettingsService';
import { applyFontStyle } from './FontSignal';
import type { SqlDatabase } from '../application/SqlPort';
import { StatsService } from '../application/StatsService';
import { TaskService } from '../application/TaskService';
import { RdbDatabase } from './RdbDatabase';
import { SystemClock } from './SystemClock';
import { UuidGenerator } from './UuidGenerator';
import { DeviceDigest } from './DeviceDigest';
import { FileBackupStore } from './FileBackupStore';
import { WidgetPublisher } from './WidgetPublisher';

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
  readonly backups: BackupService;
  readonly backupStore: FileBackupStore;
  /** 桌面卡片推送；只在真实数据库上启用，测试库为 null。 */
  readonly widgets: WidgetPublisher | null;
  private readonly systemBackup: SystemBackup | null;
  private exportTimer: number | null = null;

  constructor(db: SqlDatabase, filesDir: string, systemFilesDir: string | null = null, publishWidgets: boolean = false) {
    const ids = new UuidGenerator();
    const clock = new SystemClock();
    this.settings = new SettingsService(db, clock, applyFontStyle);
    this.tasks = new TaskService(db, ids, clock, this.settings);
    this.scriptures = new ScriptureService(db, ids, clock);
    this.sequences = new SequenceService(db, ids, clock, this.settings);
    this.freeDays = new FreeChapterService(db, ids, clock, this.settings);
    this.records = new DailyRecordService(db, ids, clock, this.settings);
    this.days = new DayQueryService(db, this.settings);
    this.stats = new StatsService(db, this.settings);
    this.backupStore = new FileBackupStore(filesDir);
    this.backups = new BackupService(db, new DeviceDigest(), this.backupStore);
    this.widgets = publishWidgets ? new WidgetPublisher(db) : null;
    // 直接构造的测试服务默认不接触正式系统目录；只有正式启动路径显式启用。
    this.systemBackup = systemFilesDir === null ? null : new SystemBackup(this.backups,
      new SystemBackupDir(systemFilesDir), clock, systemRestoreNoticeText, logSystemBackupError);
  }

  async initializeBackup(): Promise<void> {
    try {
      if (this.systemBackup === null) await this.backups.settlePendingSnapshot();
      else await this.systemBackup.importIncoming();
    } catch (error) { logSystemBackupError(error as Error); }
    await this.refreshSystemExport();
  }

  /** 行上的“按目标记录”：今日页的按钮与桌面卡片的确认共用这一处，都走记录服务的规范用例。 */
  async recordTarget(task: DayTask, date: string): Promise<void> {
    const target: RecordTarget = { taskId: task.taskId, date: date, expected: task.version };
    const record = targetRecord(task);
    if (record.mode === 'SUBTASK') await this.records.replaceDailySubtasks(target, record.values);
    else await this.records.setDailyQuantity(target, record.quantity);
  }

  /**
   * 桌面卡片上点两下记目标（产品规划“桌面卡片”）。只在卡片显示的仍是今天、那项今天仍是“按目标记录”时写入；
   * 否则（刚过日界、已被记过、已归档）不写，只把最新内容推回卡片。写入后由写入通知推送卡片。
   */
  async recordTargetFromCard(taskId: string, date: string): Promise<void> {
    const today = await this.settings.today();
    const view = today === date ? await this.days.dayView(today) : null;
    const task = view === null ? undefined : view.tasks.find((item: DayTask): boolean => item.taskId === taskId);
    if (task === undefined || taskRow(task).primaryAction !== 'RECORD_TARGET') {
      hilog.info(0x0000, 'Nianji', 'card record skipped: today=%{public}s card=%{public}s found=%{public}s',
        today, date, task === undefined ? 'no' : 'not by goal');
      if (this.widgets !== null) await this.widgets.pushNow();
      return;
    }
    await this.recordTarget(task, today);
    // 写完立即推一次，不等合并的定时推送：卡片上点完马上看到当天数值。
    if (this.widgets !== null) await this.widgets.pushNow();
  }

  /** 写通知只重排计时器，避免在数据库排队回调中重新进入数据库。 */
  scheduleSystemExport(): void {
    if (this.systemBackup === null) return;
    if (this.exportTimer !== null) clearTimeout(this.exportTimer);
    this.exportTimer = setTimeout((): void => {
      this.exportTimer = null;
      this.refreshSystemExport();
    }, 5000);
  }

  /** 后台立即发布并取消尚未到期的合并任务；失败保留上一份完整快照。 */
  async refreshSystemExport(): Promise<void> {
    if (this.exportTimer !== null) { clearTimeout(this.exportTimer); this.exportTimer = null; }
    if (this.systemBackup === null) return;
    try { await this.systemBackup.refreshExport(); }
    catch (error) { logSystemBackupError(error as Error); }
  }
}

function logSystemBackupError(error: Error): void {
  hilog.error(0x0000, 'Nianji', 'system backup failed: %{public}s', error.message);
}

let started: Promise<AppServices> | null = null;

async function open(context: common.Context, databaseName: string): Promise<AppServices> {
  const db = new SerialDatabase(await RdbDatabase.open(context, databaseName));
  await prepareDatabase(db, new UuidGenerator());
  const real = participatesInSystemBackup(databaseName);
  const services = new AppServices(db, context.filesDir, real ? context.getApplicationContext().filesDir : null, real);
  // 启动导入和发布结束后才交给页面；监听也在此之后安装，不让恢复元数据写入触发自身发布。
  await services.initializeBackup();
  db.addWriteListener((): void => services.scheduleSystemExport());
  const widgets = services.widgets;
  if (widgets !== null) {
    db.addWriteListener((): void => widgets.schedule());
    widgets.pushNow();
  }
  return services;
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
  @Trace dataVersion: number = 0;
  /** 点桌面卡片打开念迹的次数；每次先切到今日页，widgetTaskId 不为 null 时再弹出那项的记录面板。 */
  @Trace widgetLaunches: number = 0;
  widgetTaskId: string | null = null;
}

export const appSignals: AppSignals = new AppSignals();
