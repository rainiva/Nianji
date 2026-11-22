import { formBindingData, FormExtensionAbility, formInfo } from '@kit.FormKit';
import type { Want } from '@kit.AbilityKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { clockReading } from '../infrastructure/SystemClock';
import { ReadOnlyRdbDatabase } from '../infrastructure/ReadOnlyRdbDatabase';
import { cardBinding, pushCards } from '../infrastructure/WidgetCards';
import {
  loadWidget, widgetCard, WIDGET_CONFIRM_MS, WIDGET_MIN_REFRESH_MINUTES, widgetConfirmRequest, withConfirm, type WidgetSnapshot
} from '../presentation/WidgetView';

/**
 * 桌面卡片扩展（ADR-032）：跑在单独的卡片进程里，用只读连接读念迹的数据库，与今日页走同一个查询。
 * 添加卡片与定时刷新（过日界）时自己读；记录变化由应用推送。只读、不建库、不迁移。
 */
export default class TodayFormAbility extends FormExtensionAbility {
  // 同一进程里的读取依次进行：每次新开、读完即关，不同时开两个连接。
  private tail: Promise<void> = Promise.resolve();
  private readonly confirmTimers: Map<string, number> = new Map<string, number>();

  onAddForm(want: Want): formBindingData.FormBindingData {
    const formId = want.parameters === undefined ? undefined : want.parameters[formInfo.FormParam.IDENTITY_KEY];
    if (typeof formId === 'string') this.refresh([formId as string]);
    const placeholder: WidgetSnapshot = { card: widgetCard(null), refreshMinutes: WIDGET_MIN_REFRESH_MINUTES };
    return cardBinding(placeholder);
  }

  onUpdateForm(formId: string): void {
    this.refresh([formId]);
  }

  onCastToNormalForm(formId: string): void {
    this.refresh([formId]);
  }

  // 中卡上点第一下“记 N”：该行变为“再点一下确认”，过确认时限后读一份新的推回、恢复原样（卡片扩展回调后约存活 10 秒）。
  onFormEvent(formId: string, message: string): void {
    const taskId = widgetConfirmRequest(message);
    if (taskId === null) return;
    this.confirm(formId, taskId);
  }

  onRemoveForm(formId: string): void {
    this.clearConfirmTimer(formId);
  }

  onAcquireFormState(want: Want): formInfo.FormState {
    return formInfo.FormState.READY;
  }

  /**
   * 每次读都新开只读连接、读完即关（2026-11-22 MIA-AL00 实测：一直开着的只读连接看不到应用之后的写入，
   * 卡上记录后被它推回旧内容）。还没有库或版本不符时返回 null。
   */
  private read(): Promise<WidgetSnapshot | null> {
    const result = this.tail.then(async (): Promise<WidgetSnapshot | null> => {
      const db = await ReadOnlyRdbDatabase.open(this.context);
      if (db === null) return null;
      try {
        return await loadWidget(db, clockReading());
      } finally {
        await db.close();
      }
    });
    this.tail = result.then((): void => {}, (): void => {});
    return result;
  }

  private clearConfirmTimer(formId: string): void {
    const timer = this.confirmTimers.get(formId);
    if (timer !== undefined) {
      clearTimeout(timer);
      this.confirmTimers.delete(formId);
    }
  }

  private async confirm(formId: string, taskId: string): Promise<void> {
    this.clearConfirmTimer(formId);
    try {
      const snapshot = await this.read();
      if (snapshot !== null) {
        const marked: WidgetSnapshot = { card: withConfirm(snapshot.card, taskId), refreshMinutes: snapshot.refreshMinutes };
        await pushCards([formId], marked);
      }
    } catch (error) {
      hilog.error(0x0000, 'Nianji', 'card confirm failed: %{public}s', (error as Error).message);
    }
    this.clearConfirmTimer(formId);
    const timer = setTimeout((): void => {
      this.confirmTimers.delete(formId);
      this.refresh([formId]);
    }, WIDGET_CONFIRM_MS);
    this.confirmTimers.set(formId, timer);
  }

  // 读不到（应用还没建库、版本不符）时推“打开念迹”占位；读取出错同样占位并记日志，不让卡片停在旧内容上冒充最新。
  private async refresh(formIds: string[]): Promise<void> {
    let snapshot: WidgetSnapshot = { card: widgetCard(null), refreshMinutes: WIDGET_MIN_REFRESH_MINUTES };
    try {
      const read = await this.read();
      if (read !== null) snapshot = read;
    } catch (error) {
      hilog.error(0x0000, 'Nianji', 'card read failed: %{public}s', (error as Error).message);
    }
    await pushCards(formIds, snapshot);
  }
}
