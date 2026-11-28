import type { LotusState } from '../../presentation/TodayView';
import {
  LOTUS_BOX_HEIGHT, LOTUS_BOX_WIDTH, LOTUS_CENTER, LOTUS_EMPTY_MAX_STROKE_VP, lotusEmptyStrokePx, lotusSeamPx, PETALS,
  scalePathCommands
} from '../../presentation/Lotus';

// 设备上 C 命令不随 Shape.viewPort 缩放（2026-11-07 实测），须将零原点路径预缩放为实际 px，视口保持 1:1。

/**
 * 三档莲花：未记录为空心描边；部分记录两侧灰绿、中瓣墨绿；全部达标为两侧半透明的金色。
 * 五瓣由后往前叠放：实心两态全站统一品牌宽中缝（lotusSeamPx），空心线描仅垫底色内遮罩使五瓣线条自然相接，
 * 大尺寸空态线宽封顶至 LOTUS_EMPTY_MAX_STROKE_VP（lotusEmptyStrokePx）避免底部汇交结块。
 */
@ComponentV2
export struct LotusMark {
  @Param state: LotusState = 'EMPTY';
  @Param label: string = '';
  @Param markSize: number = 26;
  /** 切缝衬底色，默认纸色；放在浅底书签条上时改为与条同色，避免透出底边。 */
  @Param seamColor: ResourceColor = $r('app.color.paper');

  private pixelSize(): number {
    return this.getUIContext().vp2px(this.markSize);
  }

  private pathScale(): number {
    const px = this.pixelSize();
    const k = px / LOTUS_BOX_WIDTH;
    return k;
  }

  private emptyStrokePx(): number {
    return lotusEmptyStrokePx(this.pathScale(), this.getUIContext().vp2px(LOTUS_EMPTY_MAX_STROKE_VP));
  }

  build() {
    Shape() {
      ForEach(PETALS, (petal: string, index: number): void => {
        Path()
          .commands(scalePathCommands(petal, this.pathScale()))
          .fill(this.seamColor)
          .stroke(this.state === 'EMPTY' ? Color.Transparent : this.seamColor)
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
    .accessibilityText(this.label)
  }
}
