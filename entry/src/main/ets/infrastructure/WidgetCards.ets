import { formBindingData, formProvider } from '@kit.FormKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { widgetBindingPayload, type WidgetSnapshot } from '../presentation/WidgetView';

let bindingSeq: number = 0;

/** 卡片页面经 LocalStorageProp 取内容与顶层非空撤销字段，避免嵌套 null 更新被忽略。 */
export function cardBinding(snapshot: WidgetSnapshot): formBindingData.FormBindingData {
  bindingSeq++;
  return formBindingData.createFormBindingData(widgetBindingPayload(snapshot.card, bindingSeq));
}

/**
 * 把同一份内容推给每张卡，并约好下一次换天刷新。应用与卡片扩展共用。
 * 某张卡已被移走等失败只记日志，不影响其余几张。
 */
export async function pushCards(formIds: string[], snapshot: WidgetSnapshot): Promise<void> {
  const binding = cardBinding(snapshot);
  for (const formId of formIds) {
    try {
      await formProvider.updateForm(formId, binding);
      await formProvider.setFormNextRefreshTime(formId, snapshot.refreshMinutes);
    } catch (error) {
      hilog.error(0x0000, 'Nianji', 'card %{public}s not updated: %{public}s', formId, error instanceof Error ? error.message : String(error));
    }
  }
}
