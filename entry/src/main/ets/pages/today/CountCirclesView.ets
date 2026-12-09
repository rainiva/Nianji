import { LengthMetrics } from '@kit.ArkUI';
import type { CircleRow, RowCircles } from '../../presentation/TodayView';
import { circleGroupBefore } from '../../presentation/TodayView';
import {
  CIRCLE, CIRCLE_GAP, FS_NOTE, SPACE_XS
} from '../Theme';

const EMPTY: RowCircles = { segments: [], overflowText: null };

/** 一个圈：fill 可变，高度随它带动画变化；分段与序号在建出时定下。 */
@ObservedV2
class Dot {
  readonly key: string;
  readonly order: number;      // 在整组里的序号，填充动画按它错开
  readonly gapBefore: boolean; // 子任务新一段的第一圈，前面多留一段空隙
  readonly groupBefore: boolean; // 不分段的长行在第五圈后多留一个圈间距
  readonly target: number;     // 建出时应有的填充；从空开始的圈出现后再填到这里
  @Trace fill: number;

  constructor(key: string, order: number, gapBefore: boolean, groupBefore: boolean, target: number, startEmpty: boolean) {
    this.key = key;
    this.order = order;
    this.gapBefore = gapBefore;
    this.groupBefore = groupBefore;
    this.target = target;
    this.fill = startEmpty ? 0 : target;
  }
}

/**
 * 一组记数圈：每圈按填充比例自下而上填实（硬边，不是渐变）；纯空圈（未填任何进度）圈线柔化为 ink_border_btn（80% 柔灰绿），
 * 未达标时填满的圈为 ink 实心、只填一部分为 circle_partial 清晰液面（>= 3:1）且圈线提为 ink，已达标行整体柔化退后，满圈改用 ink_fill 实心与同色圈线，
 * 达标不转金；圈线一律 1、不随填充变粗细；段与段之间多留空隙；超出目标在末尾标“+N 声”。
 * 圈的分段不变时保留节点、只改各圈的 fill，高度变化带动画（animate 为真时依次填实，约 0.3 秒）；
 * 分段变了（如子任务改为直接填总量）整组重建：animate 为真时新圈从空出现，出现后（onAppear）再填到应有的值，同样依次填实。
 * 读屏不逐圈朗读，整句由外层的台账行给出。
 */
@ComponentV2
export struct CountCirclesView {
  @Param circles: RowCircles = EMPTY;
  @Param animate: boolean = false;
  @Param reached: boolean = false;
  @Local dots: Dot[] = [];
  private layout: string = '';
  private generation: number = 0;

  aboutToAppear(): void {
    this.sync();
  }

  @Monitor('circles')
  onCircles(): void {
    this.sync();
  }

  private sync(): void {
    const layout = this.circles.segments.map((segment: CircleRow): string => `${segment.fills.length}`).join('+');
    if (layout === this.layout) {
      let i = 0;
      this.circles.segments.forEach((segment: CircleRow): void => {
        segment.fills.forEach((fill: number): void => {
          this.dots[i].fill = fill;
          i++;
        });
      });
      return;
    }
    this.layout = layout;
    this.generation++;
    const dots: Dot[] = [];
    this.circles.segments.forEach((segment: CircleRow, segmentIndex: number): void => {
      segment.fills.forEach((fill: number, index: number): void => {
        const order = segment.startIndex + index;
        dots.push(new Dot(`${this.generation}-${order}`, order, segmentIndex > 0 && index === 0,
          circleGroupBefore(this.circles.segments, order), fill, this.animate));
      });
    });
    this.dots = dots;
  }

  build() {
    Flex({
      wrap: FlexWrap.Wrap,
      justifyContent: FlexAlign.Start,
      alignItems: ItemAlign.Center,
      space: { main: LengthMetrics.vp(CIRCLE_GAP), cross: LengthMetrics.vp(CIRCLE_GAP) },
    }) {
      ForEach(this.dots, (dot: Dot): void => {
        Stack({ alignContent: Alignment.Bottom }) {
          Column()
            .width('100%')
            .height(`${Math.round(dot.fill * 100)}%`)
            .backgroundColor(this.reached ? $r('app.color.ink_fill')
              : (dot.fill >= 1 ? $r('app.color.ink') : $r('app.color.circle_partial')))
            .animation({
              duration: this.animate ? 90 : 0,
              delay: this.animate ? dot.order * 25 : 0,
              curve: Curve.EaseOut,
            })
        }
        .width(CIRCLE)
        .height(CIRCLE)
        .borderRadius(CIRCLE / 2)
        .clip(true)
        .border({
          width: 1,
          color: dot.fill <= 0
            ? $r('app.color.ink_border_btn')
            : (this.reached && dot.fill >= 1 ? $r('app.color.ink_fill') : $r('app.color.ink')),
        })
        .margin({ left: dot.gapBefore ? CIRCLE_GAP * 2 : (dot.groupBefore ? CIRCLE_GAP : 0) })
        .onAppear((): void => {
          dot.fill = dot.target;
        })
      }, (dot: Dot): string => dot.key)
      if (this.circles.overflowText !== null) {
        Text(this.circles.overflowText).fontSize(FS_NOTE).fontColor($r('app.color.ink')).margin({ left: SPACE_XS })
      }
    }
    .accessibilityLevel('no-hide-descendants')
  }
}
