import type { LotusState } from '../presentation/TodayView';
import {
  LOTUS_BOX_HEIGHT, LOTUS_BOX_WIDTH, LOTUS_CENTER, LOTUS_EMPTY_MAX_STROKE_VP, lotusEmptyStrokePx, lotusSeamPx, PETALS,
  scalePathCommands
} from '../presentation/Lotus';

/**
 * 卡片上的三档莲花，画法与今日页 LotusMark 相同（同一份花瓣、实心品牌宽中缝与空心自然搭接规则）。卡片在桌面进程里渲染、只能用卡片组件，
 * 拿不到 UIContext，所以用卡片可用的全局 vp2px 换算路径（C 命令不随 viewPort 缩放，须预缩放为 px）。
 */
@Component
export struct WidgetLotus {
  @Prop state: LotusState = 'EMPTY';
  @Prop markSize: number = 30;

  private pixelSize(): number {
    return vp2px(this.markSize);
  }

  private pathScale(): number {
    return this.pixelSize() / LOTUS_BOX_WIDTH;
  }

  private emptyStrokePx(): number {
    return lotusEmptyStrokePx(this.pathScale(), vp2px(LOTUS_EMPTY_MAX_STROKE_VP));
  }

  build() {
    Shape() {
      ForEach(PETALS, (petal: string, index: number) => {
        Path()
          .commands(scalePathCommands(petal, this.pathScale()))
          .fill($r('app.color.paper'))
          .stroke(this.state === 'EMPTY' ? Color.Transparent : $r('app.color.paper'))
          .strokeWidth(`${lotusSeamPx(this.state === 'EMPTY', index, this.pathScale())}px`)
          .strokeLineJoin(LineJoinStyle.Round)
        Path()
          .commands(scalePathCommands(petal, this.pathScale()))
          .fill(this.state === 'EMPTY' ? Color.Transparent
            : (this.state === 'FULL' ? $r('app.color.gold_fill')
              : (index === LOTUS_CENTER ? $r('app.color.ink') : $r('app.color.sage'))))
          .fillOpacity(this.state === 'FULL' && index !== LOTUS_CENTER ? 0.5 : 1)
          .stroke(this.state === 'EMPTY' ? $r('app.color.control') : Color.Transparent)
          .strokeWidth(`${this.emptyStrokePx()}px`)
          .strokeLineJoin(LineJoinStyle.Round)
      }, (petal: string, index: number): string => `${index}`)
    }
    .viewPort({ x: '0px', y: '0px', width: `${this.pixelSize()}px`,
      height: `${this.pixelSize() * LOTUS_BOX_HEIGHT / LOTUS_BOX_WIDTH}px` })
    .width(this.markSize)
    .height(this.markSize * LOTUS_BOX_HEIGHT / LOTUS_BOX_WIDTH)
    .accessibilityLevel('no')
  }
}
