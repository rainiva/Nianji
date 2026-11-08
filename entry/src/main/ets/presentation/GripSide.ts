/** 握持手到按钮摆放侧的判定（产品规划“单手操作”）：只认稳定的单手，其余保持原侧；冻结期间不换。 */
export type GripSide = 'LEFT' | 'RIGHT';
export const GRIP_STABLE_MS: number = 1000;
const LEFT_HELD: number = 1;
const RIGHT_HELD: number = 2;

export class GripSideRule {
  side: GripSide = 'RIGHT';
  private candidate: GripSide | null = null;
  private since: number = 0;
  private frozen: boolean = false;

  observe(status: number, nowMs: number): void {
    const hand: GripSide | null = status === LEFT_HELD ? 'LEFT' : (status === RIGHT_HELD ? 'RIGHT' : null);
    if (hand === null) { this.candidate = null; return; }
    if (hand !== this.candidate) { this.candidate = hand; this.since = nowMs; }
  }

  freeze(on: boolean): void { this.frozen = on; }

  tick(nowMs: number): GripSide {
    if (!this.frozen && this.candidate !== null && this.candidate !== this.side && nowMs - this.since >= GRIP_STABLE_MS) {
      this.side = this.candidate;
    }
    return this.side;
  }

  /** 待换的手何时稳定；没有待换的手时为 null。适配器据此定时，不依赖下一次系统事件。 */
  dueAt(): number | null {
    return this.candidate === null || this.candidate === this.side ? null : this.since + GRIP_STABLE_MS;
  }

  /** 停止订阅时回到右手；冻结由页面持有，不在这里清除。 */
  reset(): void { this.side = 'RIGHT'; this.candidate = null; }
}
