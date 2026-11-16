import { LengthMetrics } from '@kit.ArkUI';
import { CIRCLE_SMALL, CIRCLE_SMALL_COLUMN_GAP, CIRCLE_SMALL_ROW_GAP } from '../Theme';

/** 目标与本轮共用的小圈；读屏只读整组，不逐圈朗读。 */
@ComponentV2
export struct GoalCircles {
  @Param circles: number = 0;
  @Param filled: number = 0;
  @Param reached: boolean = false;
  @Param label: string = '';

  private indices(): number[] {
    const indices: number[] = [];
    for (let i: number = 0; i < this.circles; i++) indices.push(i);
    return indices;
  }

  build() {
    Flex({ wrap: FlexWrap.Wrap,
      space: { main: LengthMetrics.vp(CIRCLE_SMALL_COLUMN_GAP), cross: LengthMetrics.vp(CIRCLE_SMALL_ROW_GAP) } }) {
      ForEach(this.indices(), (index: number): void => {
        Circle().width(CIRCLE_SMALL).height(CIRCLE_SMALL)
          .fill(index < this.filled ? (this.reached ? $r('app.color.gold_fill') : $r('app.color.ink_fill')) : Color.Transparent)
          .stroke(index < this.filled ? (this.reached ? $r('app.color.gold_fill') : $r('app.color.ink')) : $r('app.color.control'))
          .strokeWidth(1.2).accessibilityLevel('no')
      }, (index: number): string => `${index}-${this.filled}-${this.reached}`)
    }
    .width(15 * CIRCLE_SMALL + 14 * CIRCLE_SMALL_COLUMN_GAP).constraintSize({ maxWidth: '100%' })
    .accessibilityGroup(true).accessibilityLevel('yes').accessibilityText(this.label)
  }
}
