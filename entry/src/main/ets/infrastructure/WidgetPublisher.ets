import { formProvider, formInfo } from '@kit.FormKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import type { SqlReadDatabase } from '../application/SqlPort';
import { loadWidget } from '../presentation/WidgetView';
import { clockReading } from './SystemClock';
import { pushCards } from './WidgetCards';

// 一次保存常连着几笔写入（如顺序修改、恢复），合并成一次推送。
const PUSH_DELAY_MS: number = 1000;

/**
 * 应用把最新内容推给桌面上的念迹卡片（ADR-032）：启动后、回到前台、写入提交后各推一次。
 * 只在用真实数据库时启用：卡片只读真实库，测试库的内容不能推上用户的桌面。
 */
export class WidgetPublisher {
  private readonly db: SqlReadDatabase;
  private timer: number | null = null;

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

  /** 桌面上没有念迹卡片时不读数据库；失败只记日志，卡片留待下次推送或定时刷新。 */
  async pushNow(): Promise<void> {
    try {
      const forms: formInfo.RunningFormInfo[] = await formProvider.getPublishedRunningFormInfos();
      if (forms.length === 0) return;
      const snapshot = await loadWidget(this.db, clockReading());
      await pushCards(forms.map((form: formInfo.RunningFormInfo): string => form.formId), snapshot);
    } catch (error) {
      hilog.error(0x0000, 'Nianji', 'cards not pushed: %{public}s', (error as Error).message);
    }
  }
}
