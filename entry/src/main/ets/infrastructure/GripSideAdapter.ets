import { BusinessError } from '@kit.BasicServicesKit';
import { motion } from '@kit.MultimodalAwarenessKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { GripSide, GripSideRule } from '../presentation/GripSide';
import { appServices } from './AppServices';
import { motionReduced } from './Feedback';

/** 握姿订阅的唯一所有者；页面只读摆放侧，通过令牌持有自己的冻结。 */
@ObservedV2
export class GripSideAdapter {
  @Trace side: GripSide = 'RIGHT';
  @Trace supported: boolean | null = null;
  foreground: boolean = false;
  private subscribed: boolean = false;
  private wanted: boolean = false;
  private generation: number = 0;
  private readonly rule: GripSideRule = new GripSideRule();
  private timer: number | null = null;
  private nextToken: number = 0;
  private readonly holds: Set<number> = new Set<number>();
  private readonly callback = (status: motion.HoldingHandStatus): void => {
    if (!this.subscribed || !this.foreground || !this.wanted) return;
    this.rule.observe(status, Date.now());
    this.schedule();
  };
  // 探测不复用正式回调，取消探测时绝不影响有效订阅。
  private readonly probeCallback = (_status: motion.HoldingHandStatus): void => {};

  /** 前后台与设置保存后的唯一启停入口；返回是否正常套用，旧读取不能在退后台后重新订阅。 */
  async sync(): Promise<boolean> {
    const generation = ++this.generation;
    if (!this.foreground) {
      return this.stop();
    }
    try {
      const services = await appServices();
      const settings = await services.settings.getSettings();
      // 被新请求取代或已经退后台不算套用失败；最新请求负责最终状态。
      if (generation !== this.generation || !this.foreground) return true;
      this.wanted = settings.oneHandMode === 'FOLLOW_GRIP';
      if (this.foreground && this.wanted) return this.start();
      return this.stop();
    } catch (error) {
      if (generation !== this.generation || !this.foreground) return true;
      this.wanted = false;
      this.stop();
      hilog.error(0x0000, 'Nianji', 'grip settings failed: %{public}s', (error as Error).message);
      return false;
    }
  }

  private start(): boolean {
    if (this.subscribed || this.supported === false) return true;
    try {
      motion.on('holdingHandChanged', this.callback);
      this.supported = true;
      this.subscribed = true;
      return true;
    } catch (error) {
      if ((error as BusinessError).code === 801) this.supported = false;
      else hilog.error(0x0000, 'Nianji', 'grip subscribe failed: %{public}s', (error as Error).message);
      this.rule.reset();
      this.applySide('RIGHT');
      this.clearTimer();
      // 不支持的设备使用右侧是正常降级；其他订阅错误需让恢复页提示设置尚未生效。
      return (error as BusinessError).code === 801;
    }
  }

  private stop(): boolean {
    let success: boolean = true;
    if (this.subscribed) {
      this.subscribed = false;
      try {
        motion.off('holdingHandChanged', this.callback);
      } catch (error) {
        success = (error as BusinessError).code === 801;
        hilog.error(0x0000, 'Nianji', 'grip unsubscribe failed: %{public}s', (error as Error).message);
      }
    }
    this.rule.reset();
    this.applySide('RIGHT');
    this.clearTimer();
    return success;
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  /** 统一在可观察侧写入时动画，所有页面共享一次换边事务。 */
  private applySide(side: GripSide): void {
    if (side === this.side) return;
    animateTo({ duration: motionReduced() ? 0 : 200 }, (): void => { this.side = side; });
  }

  private schedule(): void {
    this.clearTimer();
    const side = this.rule.tick(Date.now());
    this.applySide(side);
    // 冻结时保留候选与起始时刻，但不反复安排已到期的零延时定时器；解冻会重排。
    if (this.holds.size > 0) return;
    const dueAt = this.rule.dueAt();
    if (dueAt !== null) {
      this.timer = setTimeout((): void => {
        this.timer = null;
        this.schedule();
      }, Math.max(0, dueAt - Date.now()));
    }
  }

  /** 每个交互各持有一个令牌；停订阅与前后台切换不释放页面的令牌。 */
  hold(): number {
    const token = ++this.nextToken;
    this.holds.add(token);
    if (this.holds.size === 1) {
      this.rule.freeze(true);
      this.schedule();
    }
    return token;
  }

  release(token: number): void {
    if (!this.holds.delete(token)) return;
    if (this.holds.size === 0) {
      this.rule.freeze(false);
      this.schedule();
    }
  }

  /** 只在能力未知且没有正式订阅时探测；只有 801 能确认机型不支持。 */
  probe(): boolean | null {
    if (this.supported !== null || this.subscribed) return this.supported;
    let probing: boolean = false;
    try {
      motion.on('holdingHandChanged', this.probeCallback);
      probing = true;
      this.supported = true;
    } catch (error) {
      if ((error as BusinessError).code === 801) this.supported = false;
      else hilog.error(0x0000, 'Nianji', 'grip probe failed: %{public}s', (error as Error).message);
    } finally {
      if (probing) {
        try {
          motion.off('holdingHandChanged', this.probeCallback);
        } catch (error) {
          hilog.error(0x0000, 'Nianji', 'grip probe cleanup failed: %{public}s', (error as Error).message);
        }
      }
    }
    return this.supported;
  }
}

export const gripSideAdapter: GripSideAdapter = new GripSideAdapter();
