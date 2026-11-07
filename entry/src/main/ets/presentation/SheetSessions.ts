/** 面板请求携带打开时的日期；页面整体替换请求，宿主不追踪请求内部的变化。 */
import type { DayTask } from '../application/DayQueryService';

export type SheetKind = 'TASK' | 'FREE';

export interface SheetRequest {
  id: number;
  kind: SheetKind;
  date: string;
  task: DayTask | null;
  scriptureId: string | null;
  dayScriptureIds: string[];
}

/** 唯一会话编号同时守护异步读取、保存回调与系统关闭回调。 */
export class SheetSessions {
  private serial: number = 0;
  current: number | null = null;
  pending: SheetRequest | null = null;
  shown: boolean = false;

  /** 已有面板时只暂存请求；旧面板完成清理之前不能分配下一会话。 */
  open(request: SheetRequest): number | null {
    if (this.current !== null) {
      this.pending = request;
      this.shown = false;
      return null;
    }
    this.current = ++this.serial;
    this.shown = true;
    return this.current;
  }

  close(session: number): boolean {
    if (this.current !== session) return false;
    this.shown = false;
    return true;
  }

  /** 必须先清理旧组件状态，再取走 pending；重复或迟到的回调没有副作用。 */
  disappear(session: number, cleanup: () => void): SheetRequest | null {
    if (this.current !== session) return null;
    cleanup();
    this.current = null;
    this.shown = false;
    const next = this.pending;
    this.pending = null;
    return next;
  }
}
