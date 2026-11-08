import { cryptoFramework } from '@kit.CryptoArchitectureKit';
import { util } from '@kit.ArkTS';
import type { Digest } from '../application/BackupPorts';

/** 与电脑端一致：摘要针对 UTF-8 字节，而不是 UTF-16 字符码。 */
export class DeviceDigest implements Digest {
  async sha256Hex(text: string): Promise<string> {
    const md = cryptoFramework.createMd('SHA256');
    await md.update({ data: util.TextEncoder.create('utf-8').encodeInto(text) });
    const result = await md.digest();
    let hex: string = '';
    for (const byte of result.data) hex += byte.toString(16).padStart(2, '0');
    return hex;
  }
}
