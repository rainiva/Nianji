import { lotusPaths, LotusPaths, LOTUS_SPAN } from '../../presentation/LotusLayout';

/** 曲线先换算为 px，视口保持 1:1，沿用 LotusMark 的设备缩放约束。 */
@ComponentV2
export struct LotusChart {
  @Param filled: number = 0;
  @Param reached: boolean = false;
  @Param label: string = '';
  @Param chartSize: number = 180;

  private pixelSize(): number {
    return this.getUIContext().vp2px(this.chartSize);
  }

  @Computed
  get paths(): LotusPaths {
    return lotusPaths(this.filled, this.pixelSize());
  }

  build() {
    Shape() {
      Path().commands(this.paths.empty).width(`${this.pixelSize()}px`).height(`${this.pixelSize()}px`)
        .fill(Color.Transparent).stroke($r('app.color.lotus_empty'))
        .strokeWidth(`${0.9 * this.pixelSize() / LOTUS_SPAN}px`).accessibilityLevel('no')
      Path().commands(this.paths.filled).width(`${this.pixelSize()}px`).height(`${this.pixelSize()}px`)
        .fill(this.reached ? $r('app.color.gold_fill') : $r('app.color.ink_fill'))
        .stroke(Color.Transparent).accessibilityLevel('no')
    }
    .viewPort({ x: '0px', y: '0px', width: `${this.pixelSize()}px`, height: `${this.pixelSize()}px` })
    .width(this.chartSize).height(this.chartSize)
    .accessibilityText(this.label).accessibilityLevel('yes')
  }
}
