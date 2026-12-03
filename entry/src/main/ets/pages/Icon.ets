/**
 * 设计稿的线条图标：24 的视口、1.7 线宽、圆头圆角。只用绝对坐标命令（M、L、A、Z）；设备上 C 命令不随 viewPort 缩放，见 LotusMark。
 * Path 命令的单位是 px，视口与线宽也写 px，整体再缩放到 size（vp），各密度下比例一致。
 * 设备实测：Shape 内的 if 会使视口缩放失效；初始空命令的 Path 更新后须有显式尺寸才会重新测量。
 */
import { TextScaleSignal, textScaleSignal } from '../infrastructure/TextScaleSignal';
import { iconSizeAt } from '../presentation/TextScale';

export const ICON_PLUS: string = 'M12 4.5 L12 19.5 M4.5 12 L19.5 12';
export const ICON_CHECK: string = 'M5 12 L10 17 L19 7';
// 平顶严格正六边形配中心圆（仅 2 笔）：上下平边落在 y=4.5/19.5，与左侧 ICON_PLUS 完全同高对齐。
export const ICON_SETTINGS: string = 'M7.67 4.5 L16.33 4.5 L20.66 12 L16.33 19.5 L7.67 19.5 L3.34 12 Z '
  + 'M9.1 12 A2.9 2.9 0 1 0 14.9 12 A2.9 2.9 0 1 0 9.1 12';
export const ICON_CHEVRON: string = 'M9 6 L15 12 L9 18';
export const ICON_CLOSE: string = 'M6 6 L18 18 M18 6 L6 18';
export const ICON_BACK: string = 'M15 5 L8 12 L15 19';
export const ICON_EXPAND: string = 'M6 9 L12 15 L18 9';
export const ICON_EXPAND_POND: string = 'M14 5 L19 5 L19 10 M19 5 L13.5 10.5 M10 19 L5 19 L5 14 M5 19 L10.5 13.5';
export const ICON_DRAG_HANDLE: string = 'M6 8 L18 8 M6 12 L18 12 M6 16 L18 16';
export const ICON_INFO: string = 'M3 12 A9 9 0 1 0 21 12 A9 9 0 1 0 3 12 M12 7 L12 7.5 M12 11 L12 17';
export const ICON_ALERT: string ='M3 12 A9 9 0 1 0 21 12 A9 9 0 1 0 3 12 M12 7 L12 13 M12 16.5 L12 17';
export const ICON_EDIT: string = 'M15.5 4.5 L19.5 8.5 L8.5 19.5 L4.5 19.5 L4.5 15.5 Z M13 7 L17 11';
export const ICON_ARCHIVE: string = 'M3.5 5.5 L20.5 5.5 L20.5 9 L3.5 9 Z '
  + 'M5 9 L5 18 A1.5 1.5 0 0 0 6.5 19.5 L17.5 19.5 A1.5 1.5 0 0 0 19 18 L19 9 M10 13.5 L14 13.5';
export const ICON_TRASH: string = 'M4.5 7 L19.5 7 M9 7 L9 5 A1 1 0 0 1 10 4 L14 4 A1 1 0 0 1 15 5 L15 7 '
  + 'M6.5 7 L7.5 18.5 A1.5 1.5 0 0 0 9 20 L15 20 A1.5 1.5 0 0 0 16.5 18.5 L17.5 7 M10 11 L10 16 M14 11 L14 16';
export const ICON_TODAY: string = 'M5.4 8 A2.6 2.6 0 1 0 10.6 8 A2.6 2.6 0 1 0 5.4 8 '
  + 'M13.4 8 A2.6 2.6 0 1 0 18.6 8 A2.6 2.6 0 1 0 13.4 8 '
  + 'M5.4 16 A2.6 2.6 0 1 0 10.6 16 A2.6 2.6 0 1 0 5.4 16 '
  + 'M13.4 16 A2.6 2.6 0 1 0 18.6 16 A2.6 2.6 0 1 0 13.4 16';
export const ICON_HISTORY: string = 'M7 5 L17 5 A3 3 0 0 1 20 8 L20 17 A3 3 0 0 1 17 20 L7 20 A3 3 0 0 1 4 17 L4 8 A3 3 0 0 1 7 5 Z '
  + 'M4 10 L20 10 M9 3 L9 7 M15 3 L15 7';
export const ICON_STATS: string = 'M4 19.5 L20 19.5 M6.5 19.5 L6.5 12 M12 19.5 L12 5.5 M17.5 19.5 L17.5 14';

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
  stroke: 'M4 19.5 L20 19.5 M6.5 19.5 L6.5 14 M12 19.5 L12 8.5 M17.5 19.5 L17.5 16',
  fill: 'M4.2 11.5 A2.3 2.3 0 1 0 8.8 11.5 A2.3 2.3 0 1 0 4.2 11.5 Z M9.7 6 A2.3 2.3 0 1 0 14.3 6 A2.3 2.3 0 1 0 9.7 6 Z M15.2 13.5 A2.3 2.3 0 1 0 19.8 13.5 A2.3 2.3 0 1 0 15.2 13.5 Z',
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

  private renderedSize(): number {
    return this.fixed ? this.iconSize : iconSizeAt(this.iconSize, this.textScale.fontScale);
  }

  build() {
    // 设备实测（2026-11-27）：ArkUI Shape 的 width/height 动态变化但 viewPort 不变时，底层不会重算缩放矩阵，
    // 导致字号放大或缩回后矢量笔画仍停在旧尺寸（画在左上角）。按最终尺寸作为 ForEach 键重建 Shape 彻底解决。
    Stack() {
      ForEach([this.renderedSize()], (size: number): void => {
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
        .width(size)
        .height(size)
      }, (size: number): string => String(size))
    }
    .width(this.renderedSize())
    .height(this.renderedSize())
    .flexShrink(0)
    .accessibilityLevel('no')
  }
}
