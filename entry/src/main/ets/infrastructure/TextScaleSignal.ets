/** 实际生效字号的唯一可观察信号；FontScaleAdapter 写入，环境监听由 EntryAbility 持有并释放。 */
@ObservedV2
export class TextScaleSignal {
  @Trace fontScale: number = 1;
}

export const textScaleSignal: TextScaleSignal = new TextScaleSignal();
