import type { LotusState } from '../../presentation/TodayView';

// 标志的三片莲瓣（品牌/念迹-logo.svg，坐标系 1024，单位 px），两侧花瓣已按 ±40° 绕 (512, 600) 旋转。
const PETALS: string[] = [
  'M306.3 354.9 C397.9 382.4 566.8 420.3 512.0 600.0 C325.5 622.8 317.5 449.9 306.3 354.9 Z',
  'M717.7 354.9 C706.5 449.9 698.5 622.8 512.0 600.0 C457.2 420.3 626.1 382.4 717.7 354.9 Z',
  'M512 180 C564.5 285.0 669.5 465.6 512 600 C354.5 465.6 459.5 285.0 512 180 Z',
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
    .viewPort({ x: '290px', y: '170px', width: '444px', height: '460px' })
    .width(this.markSize)
    .height(this.markSize * 460 / 444)
    .accessibilityText(this.label)
  }
}
