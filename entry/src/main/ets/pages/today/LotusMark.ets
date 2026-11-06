import type { LotusState } from '../../presentation/TodayView';

// 标志的三片莲瓣（品牌/念迹-logo.svg，坐标系 1024，单位 px），两侧花瓣已按 ±40° 绕 (512, 600) 旋转，整体平移 (-290, -170) 使视口从 0 开始（视口起点不为 0 时设备上不显示，2026-11-06 实测）。
const PETALS: string[] = [
  'M16.3 184.9 C107.9 212.4 276.8 250.3 222 430 C35.5 452.8 27.5 279.9 16.3 184.9 Z',
  'M427.7 184.9 C416.5 279.9 408.5 452.8 222 430 C167.2 250.3 336.1 212.4 427.7 184.9 Z',
  'M222 10 C274.5 115 379.5 295.6 222 430 C64.5 295.6 169.5 115 222 10 Z',
];

/** 三档莲花：未记录为空心描边（控件灰），部分记录为墨绿，有目标的日课全部达标为金色。 */
@ComponentV2
export struct LotusMark {
  @Param state: LotusState = 'EMPTY';
  @Param label: string = '';
  @Param markSize: number = 26;

  build() {
    Shape() {
      ForEach(PETALS, (petal: string): void => {
        Path()
          .commands(petal)
          .fill(this.state === 'EMPTY' ? Color.Transparent
            : (this.state === 'FULL' ? $r('app.color.gold_fill') : $r('app.color.ink')))
          .stroke(this.state === 'EMPTY' ? $r('app.color.control') : Color.Transparent)
          .strokeWidth('22px')
      }, (petal: string, index: number): string => `${index}`)
    }
    .viewPort({ x: '0px', y: '0px', width: '444px', height: '460px' })
    .width(this.markSize)
    .height(this.markSize * 460 / 444)
    .accessibilityText(this.label)
  }
}
