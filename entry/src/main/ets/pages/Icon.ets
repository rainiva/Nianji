/**
 * 设计稿的线条图标：24 的视口、1.7 线宽、圆头圆角。只用绝对坐标命令（M、L、A、Z）；设备上 C 命令不随 viewPort 缩放，见 LotusMark。
 * Path 命令的单位是 px，视口与线宽也写 px，整体再缩放到 size（vp），各密度下比例一致。
 * 设备实测：Shape 内的 if 会使视口缩放失效；初始空命令的 Path 更新后须有显式尺寸才会重新测量。
 */
import { TextScaleSignal, textScaleSignal } from '../infrastructure/TextScaleSignal';
import { iconSizeAt } from '../presentation/TextScale';

export const ICON_PLUS: string = 'M12 5 L12 19 M5 12 L19 12';
export const ICON_CHECK: string = 'M5 12 L10 17 L19 7';
// 八个等角齿以 7.7px 齿根、10px 齿顶构造；仅用设备支持的绝对命令。
export const ICON_SETTINGS: string = 'M19.402 9.878 L21.848 10.264 L21.848 13.736 L19.402 14.122 L18.735 15.733 L20.192 17.736 L17.736 20.192 L15.733 18.735 '
  + 'L14.122 19.402 L13.736 21.848 L10.264 21.848 L9.878 19.402 L8.267 18.735 L6.264 20.192 L3.808 17.736 L5.265 15.733 '
  + 'L4.598 14.122 L2.152 13.736 L2.152 10.264 L4.598 9.878 L5.265 8.267 L3.808 6.264 L6.264 3.808 L8.267 5.265 '
  + 'L9.878 4.598 L10.264 2.152 L13.736 2.152 L14.122 4.598 L15.733 5.265 L17.736 3.808 L20.192 6.264 L18.735 8.267 Z '
  + 'M8.5 12 A3.5 3.5 0 1 0 15.5 12 A3.5 3.5 0 1 0 8.5 12';
export const ICON_CHEVRON: string = 'M9 6 L15 12 L9 18';
export const ICON_CLOSE: string = 'M6 6 L18 18 M18 6 L6 18';
export const ICON_BACK: string = 'M15 5 L8 12 L15 19';
export const ICON_EXPAND: string = 'M6 9 L12 15 L18 9';
export const ICON_DRAG_HANDLE: string = 'M6 8 L18 8 M6 12 L18 12 M6 16 L18 16';
export const ICON_INFO: string = 'M3 12 A9 9 0 1 0 21 12 A9 9 0 1 0 3 12 M12 7 L12 7.5 M12 11 L12 17';
export const ICON_ALERT: string ='M3 12 A9 9 0 1 0 21 12 A9 9 0 1 0 3 12 M12 7 L12 13 M12 16.5 L12 17';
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

/** 内容图标随字号放大；导航和面板关闭图标显式 fixed。读屏文字由外层按钮持有。 */
@ComponentV2
export struct Icon {
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Param fixed: boolean = false;
  @Require @Param path: string;
  @Param fillPath: string = '';
  @Param knockPath: string = '';
  @Param knockColor: ResourceColor = $r('app.color.paper');
  @Param iconSize: number = 24;
  @Param color: ResourceColor = $r('app.color.text'); // 页头与导航图标用正文色；主色只给主按钮、记数圈与选中态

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
    .width(this.fixed ? this.iconSize : iconSizeAt(this.iconSize, this.textScale.fontScale))
    .height(this.fixed ? this.iconSize : iconSizeAt(this.iconSize, this.textScale.fontScale))
    .flexShrink(0)
    .accessibilityLevel('no')
  }
}
