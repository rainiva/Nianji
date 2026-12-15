import { formProvider, formInfo } from '@kit.FormKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import type { SqlReadDatabase } from '../application/SqlPort';
import { QUICK_UNDO_MS, type QuickUndo } from '../presentation/TodayView';
import { loadWidget, WIDGET_MIN_REFRESH_MINUTES, withUndo, type WidgetSnapshot } from '../presentation/WidgetView';
import { systemLunarPort } from './LunarCalendar';
import { clockReading } from './SystemClock';
import { pushCards } from './WidgetCards';

// 一次保存常连着几笔写入（如顺序修改、恢复），合并成一次推送。
const PUSH_DELAY_MS: number = 1000;

/**
 * 应用把最新内容推给桌面上的念迹卡片（ADR-032）：启动后、回到前台、写入提交后各推一次。
 * 只在用真实数据库时启用：卡片只读真实库，测试库的内容不能推上用户的桌面。
 * 卡片上刚记下的一项先推“可撤销”的样子，约 4 秒后再推常规内容；期间任何一次常规推送都把撤销态收掉。
 */
export class WidgetPublisher {
  private readonly db: SqlReadDatabase;
  private timer: number | null = null;
  private undoTimer: number | null = null;

  constructor(db: SqlReadDatabase) {
    this.db = db;
  }

  /** 写入通知里调用：只重排计时器，不在数据库排队回调中进入数据库。 */
  schedule(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout((): void => {
      this.timer = null;
      this.pushNow();
    }, PUSH_DELAY_MS);
  }

  /** 推常规内容，并收掉尚未到期的撤销态。 */
  pushNow(): Promise<void> {
    this.clearUndoTimer();
    return this.push(null);
  }

  /**
   * 卡片上刚记下一项：取消写入通知排上的合并推送（否则 1 秒后把撤销态冲掉），推出带“撤销”的内容，
   * 到时调用 onExpired 并推常规内容。撤销态的下次定时刷新约在最短间隔：应用进程若被冻结、到时推不出去，
   * 卡片扩展自己的刷新不带撤销态，残留的“撤销”最多停到那时。
   */
  async pushUndo(undo: QuickUndo, onExpired: () => void): Promise<void> {
    if (this.timer !== null) { clearTimeout(this.timer); this.timer = null; }
    this.clearUndoTimer();
    this.undoTimer = setTimeout((): void => {
      this.undoTimer = null;
      onExpired();
      this.push(null);
    }, QUICK_UNDO_MS);
    await this.push(undo);
  }

  private clearUndoTimer(): void {
    if (this.undoTimer !== null) { clearTimeout(this.undoTimer); this.undoTimer = null; }
  }

  /** 桌面上没有念迹卡片时不读数据库；失败只记日志，卡片留待下次推送或定时刷新。 */
  private async push(undo: QuickUndo | null): Promise<void> {
    try {
      const forms: formInfo.RunningFormInfo[] = await formProvider.getPublishedRunningFormInfos();
      if (forms.length === 0) return;
      const snapshot = await loadWidget(this.db, clockReading(), systemLunarPort);
      const shown: WidgetSnapshot = undo === null ? snapshot
        : { card: withUndo(snapshot.card, undo), refreshMinutes: WIDGET_MIN_REFRESH_MINUTES };
      await pushCards(forms.map((form: formInfo.RunningFormInfo): string => form.formId), shown);
      hilog.info(0x0000, 'Nianji', 'cards pushed: count=%{public}d undo=%{public}s', forms.length, undo === null ? 'none' : undo.taskId);
    } catch (error) {
      hilog.error(0x0000, 'Nianji', 'cards not pushed: %{public}s', error instanceof Error ? error.message : String(error));
    }
  }
}
