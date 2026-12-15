import { formBindingData, FormExtensionAbility, formInfo } from '@kit.FormKit';
import type { Want } from '@kit.AbilityKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { systemLunarPort } from '../infrastructure/LunarCalendar';
import { clockReading } from '../infrastructure/SystemClock';
import { ReadOnlyRdbDatabase } from '../infrastructure/ReadOnlyRdbDatabase';
import { cardBinding, pushCards } from '../infrastructure/WidgetCards';
import { loadWidget, widgetCard, WIDGET_MIN_REFRESH_MINUTES, type WidgetSnapshot } from '../presentation/WidgetView';

/**
 * 桌面卡片扩展（ADR-032）：跑在单独的卡片进程里，用只读连接读念迹的数据库，与今日页走同一个查询。
 * 添加卡片与定时刷新（过日界）时自己读；记录变化与卡片上的记录、撤销都由应用处理并推送。只读、不建库、不迁移。
 */
export default class TodayFormAbility extends FormExtensionAbility {
  // 同一进程里的读取依次进行：每次新开、读完即关，不同时开两个连接。
  private tail: Promise<void> = Promise.resolve();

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
        return await loadWidget(db, clockReading(), systemLunarPort);
      } finally {
        await db.close();
      }
    });
    this.tail = result.then((): void => {}, (): void => {});
    return result;
  }

  // 读不到（应用还没建库、版本不符）时推“打开念迹”占位；读取出错同样占位并记日志，不让卡片停在旧内容上冒充最新。
  private async refresh(formIds: string[]): Promise<void> {
    let snapshot: WidgetSnapshot = { card: widgetCard(null), refreshMinutes: WIDGET_MIN_REFRESH_MINUTES };
    try {
      const read = await this.read();
      if (read !== null) snapshot = read;
    } catch (error) {
      hilog.error(0x0000, 'Nianji', 'card read failed: %{public}s', error instanceof Error ? error.message : String(error));
    }
    await pushCards(formIds, snapshot);
  }
}
