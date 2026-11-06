/**
 * 设计稿的线条图标：24 的视口、1.7 线宽、圆头圆角。只用绝对坐标命令（M、L、A、Z）。
 * Path 命令的单位是 px，视口与线宽也写 px，整体再缩放到 size（vp），各密度下比例一致。
 */
export const ICON_PLUS: string = 'M12 5 L12 19 M5 12 L19 12';
export const ICON_CHEVRON: string = 'M9 6 L15 12 L9 18';
export const ICON_CLOSE: string = 'M6 6 L18 18 M18 6 L6 18';
export const ICON_BACK: string = 'M15 5 L8 12 L15 19';
export const ICON_EXPAND: string = 'M6 9 L12 15 L18 9';
export const ICON_COLLAPSE: string = 'M6 15 L12 9 L18 15';
export const ICON_ALERT: string = 'M3 12 A9 9 0 1 0 21 12 A9 9 0 1 0 3 12 M12 7 L12 13 M12 16.5 L12 17';
export const ICON_TODAY: string = 'M5.4 8 A2.6 2.6 0 1 0 10.6 8 A2.6 2.6 0 1 0 5.4 8 '
  + 'M13.4 8 A2.6 2.6 0 1 0 18.6 8 A2.6 2.6 0 1 0 13.4 8 '
  + 'M5.4 16 A2.6 2.6 0 1 0 10.6 16 A2.6 2.6 0 1 0 5.4 16 '
  + 'M13.4 16 A2.6 2.6 0 1 0 18.6 16 A2.6 2.6 0 1 0 13.4 16';
export const ICON_HISTORY: string = 'M7 5 L17 5 A3 3 0 0 1 20 8 L20 17 A3 3 0 0 1 17 20 L7 20 A3 3 0 0 1 4 17 L4 8 A3 3 0 0 1 7 5 Z '
  + 'M4 10 L20 10 M9 3 L9 7 M15 3 L15 7';
export const ICON_STATS: string = 'M5 19 L5 11 M12 19 L12 5 M19 19 L19 13';

/** 装饰性图标，读屏不读；可点的图标由外层按钮给出读屏文字。 */
@ComponentV2
export struct Icon {
  @Require @Param path: string;
  @Param iconSize: number = 24;
  @Param color: ResourceColor = $r('app.color.ink');

  build() {
    Shape() {
      Path()
        .commands(this.path)
        .fill(Color.Transparent)
        .stroke(this.color)
        .strokeWidth('1.7px')
        .strokeLineCap(LineCapStyle.Round)
        .strokeLineJoin(LineJoinStyle.Round)
    }
    .viewPort({ x: '0px', y: '0px', width: '24px', height: '24px' })
    .width(this.iconSize)
    .height(this.iconSize)
    .accessibilityLevel('no')
  }
}
