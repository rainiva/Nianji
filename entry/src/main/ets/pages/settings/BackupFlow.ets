import type { common } from '@kit.AbilityKit';
import { picker } from '@kit.CoreFileKit';
import type { BackupSummary } from '../../application/BackupFormat';
import { appServices } from '../../infrastructure/AppServices';

export interface RestoreConfirmParam {
  text: string;
  summary: BackupSummary;
  title: string;
  revert: boolean;
}

/** 仅设置页与今日空态调用；进入确认页前完成读取校验，取消选择不导航。 */
export async function openBackupRestore(context: common.Context, stack: NavPathStack,
  onRestored: (note: string) => void, beforeRestore: boolean = false,
  isCurrent: () => boolean = (): boolean => true): Promise<void> {
  const origin = stack.getAllPathName().join('\n');
  const services = await appServices();
  let text: string;
  if (beforeRestore) {
    const saved = await services.backupStore.readBeforeRestore();
    if (saved === null) throw new Error('恢复前备份不存在');
    text = saved;
  } else {
    const options: picker.DocumentSelectOptions = { fileSuffixFilters: ['.json'], maxSelectNumber: 1 };
    const uris = await new picker.DocumentViewPicker(context).select(options);
    if (uris.length === 0) return;
    text = await services.backupStore.readUserFile(uris[0]);
  }
  const summary = await services.backups.inspect(text);
  // 校验会让出执行权；离开入口或已打开编辑页后，不能把确认页盖在旧表单上。
  if (!isCurrent() || stack.getAllPathName().join('\n') !== origin) return;
  const param: RestoreConfirmParam = {
    text: text, summary: summary, title: beforeRestore ? '还原到恢复前' : '从备份恢复', revert: beforeRestore
  };
  stack.pushPathByName('restore-confirm', param, (info: PopInfo): void => {
    if (typeof info.result === 'string' && info.result !== '') onRestored(info.result);
  });
}
