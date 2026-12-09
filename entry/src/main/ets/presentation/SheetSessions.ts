/** 面板请求携带打开时的日期；页面整体替换请求，宿主不追踪请求内部的变化。 */
import type { DayTask } from '../application/DayQueryService';

export type SheetKind = 'TASK' | 'FREE' | 'NOTE';

export interface SheetRequest {
  id: number;
  kind: SheetKind;
  date: string;
  task: DayTask | null;
  scriptureId: string | null;
  dayScriptureIds: string[];
}

export interface SheetCloseDecision {
  open: SheetRequest | null;
  create: SheetRequest | null;
}

/** 新建返回只能重开原日期；取消或宿主已离场时不分配新请求。 */
export function reopenAfterCreate(origin: SheetRequest, result: Object | undefined | null, alive: boolean): SheetRequest | null {
  if (!alive || typeof result !== 'string' || result === '') return null;
  const request: SheetRequest = {
    id: origin.id + 1, kind: 'FREE', date: origin.date, task: null,
    scriptureId: result, dayScriptureIds: origin.dayScriptureIds,
  };
  return request;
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

  /** 清理先于导航；新打开请求优先于旧面板的新建意图。 */
  finishClose(session: number, alive: boolean, createSession: number | null, origin: SheetRequest | null,
    cleanup: () => void): SheetCloseDecision | null {
    if (!alive || this.current !== session) return null;
    const pending = this.disappear(session, cleanup);
    const decision: SheetCloseDecision = {
      open: pending, create: pending === null && createSession === session ? origin : null,
    };
    return decision;
  }
}
