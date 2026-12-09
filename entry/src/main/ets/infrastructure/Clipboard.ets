/**
 * 系统剪贴板唯一适配器（ADR-034）：仅用于复制离线生成的报数纯文本，不联网、不申请网络权限。
 * 写入失败时向上抛错，由页面经 presentation/Errors 提示用户。
 */
import { pasteboard } from '@kit.BasicServicesKit';

export async function copyPlainText(text: string): Promise<void> {
  const data = pasteboard.createData(pasteboard.MIMETYPE_TEXT_PLAIN, text);
  const board = pasteboard.getSystemPasteboard();
  await board.setData(data);
}
