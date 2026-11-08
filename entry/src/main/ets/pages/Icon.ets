/**
 * 设计稿的线条图标：24 的视口、1.7 线宽、圆头圆角。只用绝对坐标命令（M、L、A、Z）；设备上 C 命令不随 viewPort 缩放，见 LotusMark。
 * Path 命令的单位是 px，视口与线宽也写 px，整体再缩放到 size（vp），各密度下比例一致。
 * 设备实测：Shape 内的 if 会使视口缩放失效；初始空命令的 Path 更新后须有显式尺寸才会重新测量。
 */
export const ICON_PLUS: string = 'M12 5 L12 19 M5 12 L19 12';
export const ICON_CHEVRON: string = 'M9 6 L15 12 L9 18';
export const ICON_CLOSE: string = 'M6 6 L18 18 M18 6 L6 18';
export const ICON_BACK: string = 'M15 5 L8 12 L15 19';
export const ICON_EXPAND: string = 'M6 9 L12 15 L18 9';
export const ICON_COLLAPSE: string = 'M6 15 L12 9 L18 15';
export const ICON_DRAG_HANDLE: string = 'M6 8 L18 8 M6 12 L18 12 M6 16 L18 16';
export const ICON_ALERT: string = 'M3 12 A9 9 0 1 0 21 12 A9 9 0 1 0 3 12 M12 7 L12 13 M12 16.5 L12 17';
export const ICON_TODAY: string = 'M5.4 8 A2.6 2.6 0 1 0 10.6 8 A2.6 2.6 0 1 0 5.4 8 '
  + 'M13.4 8 A2.6 2.6 0 1 0 18.6 8 A2.6 2.6 0 1 0 13.4 8 '
  + 'M5.4 16 A2.6 2.6 0 1 0 10.6 16 A2.6 2.6 0 1 0 5.4 16 '
  + 'M13.4 16 A2.6 2.6 0 1 0 18.6 16 A2.6 2.6 0 1 0 13.4 16';
export const ICON_HISTORY: string = 'M7 5 L17 5 A3 3 0 0 1 20 8 L20 17 A3 3 0 0 1 17 20 L7 20 A3 3 0 0 1 4 17 L4 8 A3 3 0 0 1 7 5 Z '
  + 'M4 10 L20 10 M9 3 L9 7 M15 3 L15 7';
export const ICON_STATS: string = 'M5 19 L5 11 M12 19 L12 5 M19 19 L19 13';

/** 页签选中态的三层几何；与普通图标共用 24px 视口。 */
export interface TabGlyph {
  stroke: string;
  fill: string;
  knock: string;
}

export const ICON_TODAY_SELECTED: TabGlyph = {
  stroke: ICON_TODAY,
  fill: 'M13.4 16 A2.6 2.6 0 1 0 18.6 16 A2.6 2.6 0 1 0 13.4 16 Z',
  knock: ''
};
export const ICON_HISTORY_SELECTED: TabGlyph = {
  stroke: 'M7 5 L17 5 A3 3 0 0 1 20 8 L20 17 A3 3 0 0 1 17 20 L7 20 A3 3 0 0 1 4 17 L4 8 A3 3 0 0 1 7 5 Z M4 10 L20 10 M9 3 L9 5 M15 3 L15 5',
  fill: 'M7 5 L17 5 A3 3 0 0 1 20 8 L20 10 L4 10 L4 8 A3 3 0 0 1 7 5 Z',
  knock: 'M9 5.6 L9 7.6 M15 5.6 L15 7.6'
};
export const ICON_STATS_SELECTED: TabGlyph = {
  stroke: 'M5 19 L5 13.5 M12 19 L12 8 M19 19 L19 15.5',
  fill: 'M2.7 11 A2.3 2.3 0 1 0 7.3 11 A2.3 2.3 0 1 0 2.7 11 Z M9.7 5.5 A2.3 2.3 0 1 0 14.3 5.5 A2.3 2.3 0 1 0 9.7 5.5 Z M16.7 13 A2.3 2.3 0 1 0 21.3 13 A2.3 2.3 0 1 0 16.7 13 Z',
  knock: ''
};

/** 装饰性图标，读屏不读；可点的图标由外层按钮给出读屏文字。 */
@ComponentV2
export struct Icon {
  @Require @Param path: string;
  @Param fillPath: string = '';
  @Param knockPath: string = '';
  @Param knockColor: ResourceColor = $r('app.color.on_ink');
  @Param iconSize: number = 24;
  @Param color: ResourceColor = $r('app.color.ink');

  build() {
    Shape() {
      Path()
        .commands(this.fillPath)
        .width('24px')
        .height('24px')
        .fill(this.color)
        .stroke(Color.Transparent)
      Path()
        .commands(this.path)
        .width('24px')
        .height('24px')
        .fill(Color.Transparent)
        .stroke(this.color)
        .strokeWidth('1.7px')
        .strokeLineCap(LineCapStyle.Round)
        .strokeLineJoin(LineJoinStyle.Round)
      // 镂空线最后绘制，避免被填充或轮廓覆盖。
      Path()
        .commands(this.knockPath)
        .width('24px')
        .height('24px')
        .fill(Color.Transparent)
        .stroke(this.knockColor)
        .strokeWidth('1.7px')
        .strokeLineCap(LineCapStyle.Round)
    }
    .viewPort({ x: '0px', y: '0px', width: '24px', height: '24px' })
    .width(this.iconSize)
    .height(this.iconSize)
    .accessibilityLevel('no')
  }
}
