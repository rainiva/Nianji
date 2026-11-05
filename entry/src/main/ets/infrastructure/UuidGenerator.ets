import { util } from '@kit.ArkTS';
import type { IdGenerator } from '../application/Ids';

export class UuidGenerator implements IdGenerator {
  next(): string {
    return util.generateRandomUUID(false);
  }
}
