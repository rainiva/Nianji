import { motionReduced } from '../infrastructure/Feedback';
import { FOG_FADE_MS, FOG_TAIL } from './Theme';

export type FogEdge = 'TOP' | 'BOTTOM';

/**
 * 方案 B 全面屏蝉翼润玉渐进羽化毛玻璃：静止时全透明（0 雾清透），滚动压入栏下时平滑起微透玉雾。
 * 在窗口级全屏下由父容器直接贴齐屏幕物理顶/底像素，单一柔顺模糊层（22）配合 24vp 宽幅四段柔坡宣纸渐变罩
 * （贴边稳托状态栏/手势条、栏体微透、尾段缓降），彻底消除安全区截断与高速甩滑边缘绿晕，不拦截触摸事件。
 */
@ComponentV2
export struct EdgeFog {
  @Require @Param edge: FogEdge;
  @Param active: boolean = false;

  build() {
    Stack({ alignContent: this.edge === 'TOP' ? Alignment.Top : Alignment.Bottom }) {
      Column()
        .width('100%')
        .height(`calc(100% - ${FOG_TAIL}vp)`)
        .backdropBlur(this.active ? 22 : 0)
      Column()
        .width('100%')
        .height('100%')
        .linearGradient({
          direction: this.edge === 'TOP' ? GradientDirection.Bottom : GradientDirection.Top,
          colors: [
            [$r('app.color.paper_fog_edge'), 0],
            [$r('app.color.paper_fog_hi'), 0.35],
            [$r('app.color.paper_fog_hi'), 0.62],
            [$r('app.color.paper_fog_mid'), 0.80],
            [$r('app.color.paper_fog_zero'), 1],
          ],
        })
    }
    .width('100%')
    .height('100%')
    .opacity(this.active ? 1 : 0)
    .animation({ duration: motionReduced() ? 0 : FOG_FADE_MS, curve: Curve.EaseOut })
    .hitTestBehavior(HitTestMode.None)
    .accessibilityLevel('no')
  }
}
